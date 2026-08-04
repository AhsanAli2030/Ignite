# Four-Zone Module Layout (Phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move each generated module's files into four ownership zones — `crud/` `workflows/` `seams/` `custom/` — so the `[gen]` / `[owned]` / never-touched boundary is a directory boundary rather than a banner comment.

**Architecture:** Emitters gain a zone segment in their output paths. Because a zone file sits exactly one level deeper than the module root, its emitted imports shift by one: chassis imports `../x` → `../../x`, module-root imports `./x` → `../x`, siblings unchanged. A tiny `gen/zones.ts` holds the zone names and the two prefix helpers so no emitter hand-counts `../`. Backend lands first and separately from web.

**Tech Stack:** TypeScript under Bun; no new dependencies.

**Spec:** `docs/superpowers/specs/2026-08-04-declarative-rules-and-module-layout-design.md`, section "Backend layout (per module) — Phase 2".

**Prerequisite:** Phase 1 (stale-output removal) — landed in `71a44a4`. Without it every moved file would leave its old copy behind and break `tsc`. This plan *depends* on that: each task's verification is that regen shows equal write and remove counts.

## Global Constraints

- **Two reconnaissance facts, already verified — do not re-litigate:**
  - `defToManifest`'s globs are `api/src/${name}/**` and `web/src/modules/${name}/**` (recursive) — **no manifest change is needed**, and nothing in `manifest.ts` may be edited by this plan.
  - All three pins target files that stay at the module root: `<mod>.module.ts` (apiModules), `<mod>.nav.ts` (nav), `seed-<mod>.ts` (seed). **No pin change is needed.**
- **These files stay at the module root, never in a zone:** api `<mod>.module.ts`, `<mod>.schema.ts`; web `<mod>.schema.ts`, `<mod>.api.ts`, `<mod>.hooks.ts`, `<mod>.nav.ts`, `<mod>.erd.ts`, `money.tsx`.
- **Route files under `web/src/app/` never move** — they are the URLs.
- **Shared files never move** — `api/src/common/**`, `web/src/components/**` are emitted with `shared: true` and are not module-scoped.
- **`custom/` is never scanned by the removal pass** (already implemented in `writer.ts`) and the generator never regenerates into it.
- **Deviation from spec, deliberate:** the spec listed a fifth web zone `system/` for `<mod>.erd.ts`. Dropped — the ERD const is module-level data like `<mod>.nav.ts`, so it stays at the root and web gets the same four zones as the API. One fewer concept.
- **Deviation from spec, deliberate:** the spec called for `gen/paths.ts` as "the single authority for every emitted path". Reduced to `gen/zones.ts` (~15 lines: zone names + two prefix helpers). Reconnaissance showed only 47 path literals in a clean one-function-one-path mapping, and every zone is exactly one level deep — a full path-authority module would be machinery for a problem that measures at two `../` rules. Revisit if a later layout change needs more.
- Gen-projects are verified **sequentially, never concurrently** (shared hoisted Prisma client).
- Commit style: Conventional Commits, subject ≤ 50 chars.

---

### Task 1: `gen/zones.ts`

**Files:**
- Create: `tools/modctl/src/gen/zones.ts`

**Interfaces:**
- Produces: `type Zone = 'crud' | 'workflows' | 'seams' | 'custom'`; `chassisUp(zone?: Zone): string`; `rootUp(zone?: Zone): string`. Tasks 2–7 import all three.

- [ ] **Step 1: Write the file**

```ts
/**
 * zones.ts — the four ownership zones a generated module's files live in, and
 * the two import prefixes that follow from them.
 *
 *   <mod>/                  root: the module file, schema, and module-level
 *                           data (nav, erd, money) — pins point here
 *   <mod>/crud/       [gen] per-entity controllers/services, forms/lists/columns
 *   <mod>/workflows/  [gen] machine, rules, transition controller/service, dialogs
 *   <mod>/seams/    [owned] hand-/LLM-authored logic; scaffolded once
 *   <mod>/custom/   [owned] the generator never writes or reads this
 *
 * A zone file sits exactly one level deeper than the module root, so every
 * import it emits shifts by one segment. These two helpers are the only place
 * that arithmetic lives — no emitter counts `../` by hand.
 *
 * Spec: docs/superpowers/specs/2026-08-04-declarative-rules-and-module-layout-design.md
 */

export type Zone = 'crud' | 'workflows' | 'seams' | 'custom';

/** Prefix from a file in `zone` (or the module root, when omitted) out to a
 *  chassis dir — `api/src/common/…`, `api/src/prisma/…`, `api/src/auth/…`. */
export function chassisUp(zone?: Zone): string {
  return zone ? '../../' : '../';
}

/** Prefix from a file in `zone` (or the module root, when omitted) to a file
 *  at the MODULE root — `<mod>.schema`, `<mod>.hooks`, `money`. */
export function rootUp(zone?: Zone): string {
  return zone ? '../' : './';
}

/** The path segment a zone contributes, e.g. `crud/`. Empty at the root, so
 *  it can be interpolated unconditionally into a path template. */
export function seg(zone?: Zone): string {
  return zone ? `${zone}/` : '';
}
```

- [ ] **Step 2: Typecheck**

Run: `cd tools/modctl && bunx tsc --noEmit --target esnext --module esnext --moduleResolution bundler --strict --skipLibCheck src/gen/zones.ts > /tmp/z.out 2>&1; echo "exit=$?"; cat /tmp/z.out`
Expected: `exit=0`, no output.

- [ ] **Step 3: Commit**

```bash
git add tools/modctl/src/gen/zones.ts
git commit -m "feat(gen): module zone vocabulary"
```

---

### Task 2: Move API `crud/` files

**Files:**
- Modify: `tools/modctl/src/gen/emit/api.ts`

**Interfaces:**
- Consumes: `chassisUp`, `rootUp`, `seg` from `../zones` (Task 1).
- Produces: emitted paths `api/src/<mod>/crud/<base>.{controller,service}.ts`, `crud/<base>-public.{controller,service}.ts`, `crud/checkout.{controller,service}.ts`, `crud/shop-files.controller.ts`.

- [ ] **Step 1: Add the import**

At the top of `emit/api.ts`, alongside the existing relative imports:

```ts
import { chassisUp, rootUp } from '../zones';
```

- [ ] **Step 2: Move the six crud-producing functions' paths**

These functions each end in exactly one `return { path: … }` (verified line numbers from reconnaissance; re-confirm before editing, the file may have shifted):

| Function | Old path tail | New path tail |
|---|---|---|
| `emitPublicController` (~692) | `${def.name}/${fileBase}-public.controller.ts` | `${def.name}/crud/${fileBase}-public.controller.ts` |
| `emitPublicService` (~769) | `${def.name}/${fileBase}-public.service.ts` | `${def.name}/crud/${fileBase}-public.service.ts` |
| `emitController` (~849) | `${def.name}/${fileBase}.controller.ts` | `${def.name}/crud/${fileBase}.controller.ts` |
| `emitService` (~1605) | `${def.name}/${fileBase}.service.ts` | `${def.name}/crud/${fileBase}.service.ts` |
| `emitShopFiles` (~1978) | `${def.name}/shop-files.controller.ts` | `${def.name}/crud/shop-files.controller.ts` |
| `emitCheckout` (~2032) | `${def.name}/checkout.{controller,service}.ts` | `${def.name}/crud/checkout.{controller,service}.ts` |

- [ ] **Step 3: Shift the imports those six functions emit**

Inside those six functions only, apply the two mechanical rules — `chassisUp('crud')` is `'../../'`, `rootUp('crud')` is `'../'`:

```ts
// before
`import { PrismaService } from '../prisma/prisma.service';`
`import { Roles } from '../common/decorators/roles.decorator';`
`import { ... } from './${def.name}.schema';`
`import { CheckoutService } from './checkout.service';`

// after
`import { PrismaService } from '${chassisUp('crud')}prisma/prisma.service';`
`import { Roles } from '${chassisUp('crud')}common/decorators/roles.decorator';`
`import { ... } from '${rootUp('crud')}${def.name}.schema';`
`import { CheckoutService } from './checkout.service';`   // sibling in crud/ — UNCHANGED
```

Rule summary: `'../X'` → `` `${chassisUp('crud')}X` ``; `'./<mod>.schema'` → `` `${rootUp('crud')}${def.name}.schema` ``; imports of another **crud/** file (`./checkout.service`, `./<base>.service` from its controller) stay `./`.

- [ ] **Step 4: Update `emitModule`'s import paths for its children**

`emitModule` (~1892) stays at the module root and imports the controllers/services it registers. Every such import gains the `crud/` segment:

```ts
// before:  `import { ${cls} } from './${fileBase}.controller';`
// after:   `import { ${cls} } from './crud/${fileBase}.controller';`
```

Apply to every controller/service/checkout/shop-files import inside `emitModule`. Its chassis imports (`'../auth/auth.module'`) are **unchanged** — the module file did not move.

- [ ] **Step 5: Regenerate one project and confirm the move is clean**

```bash
cd tools/modctl
bun src/cli.ts gen gym --check --root=/Volumes/dev/chi/CodeCraftStarter/gen-projects/gym
```
Expected: the "would write" count equals the "would be removed" count (every moved file is one write plus one removal of its old path), and no file is both. Then run for real (drop `--check`) and:
```bash
cd /Volumes/dev/chi/CodeCraftStarter/gen-projects/gym/api && bunx tsc --noEmit
```
Expected: exit 0. A `Cannot find module '../common/…'` error means a `chassisUp` site was missed in Step 3; `Cannot find module './<mod>.schema'` means a `rootUp` site was missed.

- [ ] **Step 6: Commit**

```bash
git add tools/modctl/src/gen/emit/api.ts
git commit -m "refactor(gen): api controllers+services into crud/"
```

---

### Task 3: Move API `workflows/` files

**Files:**
- Modify: `tools/modctl/src/gen/emit/api.ts`

**Interfaces:**
- Consumes: `chassisUp`, `rootUp` (Task 1); the `crud/` layout from Task 2 (`emitModule` already imports through `./crud/`).
- Produces: `api/src/<mod>/workflows/<wf>.{machine,controller,service}.ts`.

- [ ] **Step 1: Move the three workflow functions' paths**

| Function | New path tail |
|---|---|
| `emitWorkflowMachine` (~1684) | `${def.name}/workflows/${kebabCase(wfPascal)}.machine.ts` |
| `emitWorkflowController` (~1761) | `${def.name}/workflows/${wfKebab}.controller.ts` |
| `emitWorkflowService` (~1882) | `${def.name}/workflows/${wfKebab}.service.ts` |

- [ ] **Step 2: Shift their emitted imports**

Same two rules with `'workflows'`:

```ts
// chassis
`import { AuthUser, CurrentUser } from '${chassisUp('workflows')}common/decorators/current-user.decorator';`
`import { PrismaService } from '${chassisUp('workflows')}prisma/prisma.service';`
`import { ZodValidationPipe } from '${chassisUp('workflows')}common/zod-validation.pipe';`
// module root
`import { ... } from '${rootUp('workflows')}${def.name}.schema';`
// siblings inside workflows/ — UNCHANGED
`import { ${machineVar} } from './${wfKebab}.machine';`
```

The seams import in `emitWorkflowService` (`'./${wfKebab}.seams'`) is handled in Task 4 — leave it for now; the project will not typecheck until then, which is why Steps 5 of this task and Task 4 share one verification.

- [ ] **Step 3: Update `emitModule`'s workflow imports**

```ts
// before:  `import { ${wfPascal}Controller } from './${wfKebab}.controller';`
// after:   `import { ${wfPascal}Controller } from './workflows/${wfKebab}.controller';`
```

- [ ] **Step 4: Commit (verification deferred to Task 4)**

```bash
git add tools/modctl/src/gen/emit/api.ts
git commit -m "refactor(gen): api workflow files into workflows/"
```

---

### Task 4: Move API `seams/`, scaffold `custom/<mod>.custom.module.ts`, update doctor

**Files:**
- Modify: `tools/modctl/src/gen/emit/scaffold.ts`
- Modify: `tools/modctl/src/gen/emit/api.ts` (`emitWorkflowService` seams import; `emitModule` custom-module import)
- Modify: `tools/modctl/src/commands/doctor.ts:59` (the `seamsPath` join)

**Interfaces:**
- Consumes: `rootUp` (Task 1).
- Produces: `api/src/<mod>/seams/<wf>.seams.ts`, `seams/<mod>.seams.ts`, `seams/<mod>.seams.contract.md`, and `custom/<mod>.custom.module.ts` (`owned: true`).

- [ ] **Step 1: Move the API scaffold paths in `emit/scaffold.ts`**

`api/src/${def.name}/${def.name}.seams.ts` → `api/src/${def.name}/seams/${def.name}.seams.ts`, and the per-workflow `${wfKebab}.seams.ts` / `${wfKebab}.seams.contract.md` likewise under `seams/`.

- [ ] **Step 2: Fix the seams import in `emitWorkflowService`**

The service is in `workflows/`, the seams file in `seams/` — siblings one level down from the module root, so it is `../seams/`:

```ts
// before: `import { ${seamImports.join(', ')} } from './${wfKebab}.seams';`
// after:  `import { ${seamImports.join(', ')} } from '../seams/${wfKebab}.seams';`
```

Do the same for any `<mod>.seams` import emitted from a `crud/` file (the compute seams used by services): `'../seams/${def.name}.seams'`.

- [ ] **Step 3: Scaffold the always-wired custom module**

In `emit/scaffold.ts`, add an emitter returning an `owned: true` file at `api/src/${def.name}/custom/${def.name}.custom.module.ts`:

```ts
const customModuleContents =
  `import { Module } from '@nestjs/common';\n\n` +
  `/**\n` +
  ` * [owned] Bespoke API code for the "${def.name}" module. The generator\n` +
  ` * NEVER writes into custom/ — this file is scaffolded once and is yours.\n` +
  ` *\n` +
  ` * ${pascalCase(def.name)}Module imports this unconditionally, so anything you\n` +
  ` * register here (controllers, providers) is wired from the first line you\n` +
  ` * write. Empty is the normal state.\n` +
  ` */\n` +
  `@Module({})\n` +
  `export class ${pascalCase(def.name)}CustomModule {}\n`;
```

- [ ] **Step 4: Import it unconditionally from `emitModule`**

```ts
// import line
`import { ${pascalCase(def.name)}CustomModule } from './custom/${def.name}.custom.module';`
// and add `${pascalCase(def.name)}CustomModule` to the module's imports[] array
```

- [ ] **Step 5: Point doctor at the new seams path**

`tools/modctl/src/commands/doctor.ts:59`:

```ts
// before
const seamsPath = join(APPS, 'api', 'src', name, `${wfKebab(wf.name)}.seams.ts`);
// after
const seamsPath = join(APPS, 'api', 'src', name, 'seams', `${wfKebab(wf.name)}.seams.ts`);
```

- [ ] **Step 6: Move the shipped defaults trees to match**

Every `template/modules/<name>.defaults/api/src/<name>/*.seams.ts` moves into a `seams/` subdir. Their paths must equal the scaffold emitter's new paths exactly or `generate` throws the defaults/[gen] collision error.

```bash
cd /Volumes/dev/chi/CodeCraftStarter/template/modules
for d in *.defaults; do
  m="${d%.defaults}"
  [ -d "$d/api/src/$m" ] || continue
  mkdir -p "$d/api/src/$m/seams"
  find "$d/api/src/$m" -maxdepth 1 -name "*.seams.ts" -exec git mv {} "$d/api/src/$m/seams/" \;
done
git status --porcelain template/modules | head -30
```
Expected: only `R` (rename) lines.

- [ ] **Step 7: Verify — this covers Tasks 2, 3 and 4 together**

```bash
cd tools/modctl
bun src/cli.ts gen gym --check --root=/Volumes/dev/chi/CodeCraftStarter/gen-projects/gym
```
Expected: writes == removals; no path appears in both lists.

Then for real, and typecheck:
```bash
bun src/cli.ts gen gym --root=/Volumes/dev/chi/CodeCraftStarter/gen-projects/gym
cd /Volumes/dev/chi/CodeCraftStarter/gen-projects/gym/api && bunx tsc --noEmit
```
Expected: exit 0, and on disk `api/src/gym/` shows `crud/`, `workflows/`, `seams/`, `custom/` plus `gym.module.ts` and `gym.schema.ts`.

Then confirm idempotence:
```bash
cd tools/modctl && bun src/cli.ts gen gym --check --root=/Volumes/dev/chi/CodeCraftStarter/gen-projects/gym
```
Expected: `0 file(s) would change; 0 would be removed`.

- [ ] **Step 8: Commit**

```bash
git add tools/modctl/src/gen/emit/scaffold.ts tools/modctl/src/gen/emit/api.ts tools/modctl/src/commands/doctor.ts template/modules
git commit -m "refactor(gen): api seams/ + wired custom/ zone"
```

---

### Task 5: Sweep every project through the backend layout

**Files:** none edited — runs the tool.

- [ ] **Step 1: Regenerate all 14 gen-projects, sequentially**

Project → module map (verified): airbnb→airbnb, b2b→storeb2b, clinic→clinic, cloud→cloud, delivery→delivery, ecommerce→ecommerce, events→events, gym→gym, market→storemarket, realty→realty, restaurant→restaurant, school→school, shop→amazonstore, uber→uber.

For each, one at a time:
```bash
cd /Volumes/dev/chi/CodeCraftStarter/tools/modctl
bun src/cli.ts gen <module> --root=/Volumes/dev/chi/CodeCraftStarter/gen-projects/<proj>
cd /Volumes/dev/chi/CodeCraftStarter/gen-projects/<proj>/api && bunx tsc --noEmit || echo "FAILED: <proj>"
```
Expected: every project exits 0. `shop` is the hardest (storefront + checkout + uploads) — if only it fails, the miss is in `emitCheckout`/`emitShopFiles`.

- [ ] **Step 2: Regenerate the installed modules in `apps/`**

`apps/` also carries pre-existing drift recorded in the Phase 1 plan (factory 27, todo 28, workforce 14 files). This regen corrects it and does the move at once — expected and fine, but note it in the commit message so the diff size is not a surprise.

```bash
cd /Volumes/dev/chi/CodeCraftStarter/tools/modctl
for m in factory todo workforce; do bun src/cli.ts gen $m; done
cd /Volumes/dev/chi/CodeCraftStarter/apps/api && bunx tsc --noEmit
```
Expected: exit 0.

- [ ] **Step 3: Doctor across the catalog**

```bash
cd /Volumes/dev/chi/CodeCraftStarter/tools/modctl
for m in airbnb amazonstore clinic cloud delivery ecommerce events factory gym realty restaurant school storeb2b storemarket todo uber workforce; do
  printf "%-12s " "$m"; bun src/cli.ts doctor $m 2>&1 | tail -1
done
```
Expected: every line `OK`. A `workflow seam missing` failure means Task 4 Step 5's doctor path or Step 6's defaults move is wrong for that module.

- [ ] **Step 4: Commit**

```bash
cd /Volumes/dev/chi/CodeCraftStarter
git add -A apps/
git commit -m "chore(apps): regen into four-zone backend layout"
```

---

### Task 6: Move web `crud/` and `workflows/` files

**Files:**
- Modify: `tools/modctl/src/gen/emit/web.ts`

**Interfaces:**
- Consumes: `rootUp` from `../zones` (Task 1).
- Produces: `web/src/modules/<mod>/crud/<x>.{columns.tsx,-form.tsx,-list.tsx}` and `workflows/<wf>.{machine.ts,-actions.tsx,-transition-dialog.tsx,-history-dialog.tsx}`.

- [ ] **Step 1: Move the paths**

| Function | Zone |
|---|---|
| `emitColumns` (~1113), `emitForm` (~1568), `emitList` (~1878) | `crud/` |
| `emitWorkflowMachineWeb` (~1944), `emitWorkflowActions` (~2021), `emitWorkflowTransitionDialog` (~2087), `emitWorkflowHistoryDialog` (~2145) | `workflows/` |

Unchanged at the module root: `emitSchema`, `emitApiClient`, `emitHooks`, `emitMoney`, `emitModuleErd`, `emitNav`. Unchanged entirely: every `emit*Page`, `emitRouteWrapper`, `emitShopPages` (routes), `emitWorkflowDiagramShared`, `emitErdShared`, `emitUseDebounced` (shared).

- [ ] **Step 2: Shift relative imports inside the moved functions only**

Web's cross-module imports already use the `@/` alias and are unaffected. Only same-module relative ones shift:

```ts
// before                              // after
`from './${def.name}.hooks'`     →     `from '${rootUp('crud')}${def.name}.hooks'`
`from './${def.name}.schema'`    →     `from '${rootUp('crud')}${def.name}.schema'`
`from './money'`                 →     `from '${rootUp('crud')}money'`
```

Cross-zone: a `crud/` columns file importing a workflow actions component becomes `'../workflows/<wf>-actions'`; a `workflows/` file importing `<mod>.hooks` uses `rootUp('workflows')`.

- [ ] **Step 3: Update `@/modules/<mod>/…` alias imports that now point into a zone**

16 sites emit `@/modules/${def.name}/…`. Any naming a moved file gains its zone segment — chiefly the route wrappers and view pages importing lists/forms:

```ts
// before: `from '@/modules/${def.name}/${kebab}-list'`
// after:  `from '@/modules/${def.name}/crud/${kebab}-list'`
// before: `from '@/modules/${def.name}/${wfKebab}.machine'`
// after:  `from '@/modules/${def.name}/workflows/${wfKebab}.machine'`
```
Sites naming a root file (`@/modules/<mod>/<mod>.nav`, `.hooks`, `.api`, `.erd`, `shop.api`) are **unchanged**.

- [ ] **Step 4: Verify on gym**

```bash
cd /Volumes/dev/chi/CodeCraftStarter/tools/modctl
bun src/cli.ts gen gym --check --root=/Volumes/dev/chi/CodeCraftStarter/gen-projects/gym   # writes == removals
bun src/cli.ts gen gym --root=/Volumes/dev/chi/CodeCraftStarter/gen-projects/gym
cd /Volumes/dev/chi/CodeCraftStarter/gen-projects/gym/web && bunx tsc --noEmit
```
Expected: exit 0. `Cannot find module '@/modules/gym/…'` means a Step 3 alias site was missed.

- [ ] **Step 5: Commit**

```bash
git add tools/modctl/src/gen/emit/web.ts
git commit -m "refactor(gen): web files into crud/ + workflows/"
```

---

### Task 7: Web `seams/` + `custom/`, then sweep

**Files:**
- Modify: `tools/modctl/src/gen/emit/scaffold.ts`
- Modify: `tools/modctl/src/gen/emit/web.ts` (imports of the seams file)

- [ ] **Step 1: Move the web scaffold paths**

`web/src/modules/${def.name}/${def.name}.seams.ts` and `.seams.contract.md` → under `seams/`. The existing `web/src/modules/${def.name}/custom/${c}.tsx` custom-component placeholder is **already** in a `custom/` dir — leave it exactly as is.

- [ ] **Step 2: Fix seam imports from the moved columns files**

`emitColumns` is in `crud/` and imports the seams file:
```ts
// before: `from './${def.name}.seams'`
// after:  `from '../seams/${def.name}.seams'`
```

- [ ] **Step 3: Move the shipped web defaults**

```bash
cd /Volumes/dev/chi/CodeCraftStarter/template/modules
for d in *.defaults; do
  m="${d%.defaults}"
  [ -d "$d/web/src/modules/$m" ] || continue
  mkdir -p "$d/web/src/modules/$m/seams"
  find "$d/web/src/modules/$m" -maxdepth 1 -name "*.seams.ts" -exec git mv {} "$d/web/src/modules/$m/seams/" \;
done
git status --porcelain template/modules | head -20
```
Expected: only `R` lines.

- [ ] **Step 4: Full catalog sweep**

Repeat Task 5 Steps 1–3 verbatim, but typecheck **both** sides per project:
```bash
cd /Volumes/dev/chi/CodeCraftStarter/gen-projects/<proj>/api && bunx tsc --noEmit
cd ../web && bunx tsc --noEmit
```
Every project must exit 0 on both, every doctor must print `OK`, and a second `--check` per project must report `0 file(s) would change; 0 would be removed`.

- [ ] **Step 5: Commit**

```bash
cd /Volumes/dev/chi/CodeCraftStarter
git add tools/modctl/src/gen/emit/scaffold.ts tools/modctl/src/gen/emit/web.ts template/modules
git commit -m "refactor(gen): web seams/ zone"
git add -A apps/
git commit -m "chore(apps): regen into four-zone web layout"
```

---

## Execution record (2026-08-04)

Executed inline. Commits: `b934a34` (zones.ts), `3dbf918` (api crud/),
`9fd7e85` (api workflows/), `0124c01` (api seams/ + custom/), `ade2206`
(apps backend regen), `67e4ba9` (web crud/ + workflows/), `29cda45`
(web seams/), `f89bfe5` (apps web regen).

**Result: green everywhere.** 14 gen-projects × both sides = 28 `tsc` runs,
all exit 0, zero errors, **zero TS2307** (no import path broke). `apps/api`
and `apps/web` exit 0. All 17 modules `doctor` OK. All 5 modctl proof
scripts exit 0. Every project's second `--check` reports
`0 file(s) would change; 0 would be removed`.

**Four corrections found during execution:**

1. **Stale `[owned]` seams files had to be deleted by hand, per project.**
   The removal pass correctly *refuses* to delete them (they may hold work) and
   warns instead — but the old copies import `./<wf>.machine`, which moved to
   `workflows/`, so they break `tsc` if left. Safe to delete because the real
   content lives in `template/modules/*.defaults/` and is re-scaffolded at the
   new path. Added to the sweep as a `find -maxdepth 1 -name '*.seams.ts'
   -delete` between two `gen` runs. Not anticipated by the plan.
2. **The shipped `.defaults/` seam files needed their own import shift** —
   23 api files: `./<wf>.machine` → `../workflows/<wf>.machine`, chassis
   `../X` → `../../X`, `./<mod>.schema` → `../<mod>.schema`. The 14 web seam
   defaults needed nothing (no relative imports). Not anticipated by the plan.
3. **`tsc` in a gen-project needs `bun run prisma:generate` first** — the
   shared hoisted client otherwise yields ~100 phantom errors. Diagnostic:
   real path breakage is TS2307; everything else property/export-shaped is the
   shared-client artifact. gym went 103 → 0 errors with no code change.
4. **`apps/` regen surfaced two pre-existing breakages** (flagged as expected
   in the Phase 1 record, now fixed): `common/pagination.ts`'s `paginate()`
   became `paginated()` — envelope-only, no slicing — so attendance's single
   caller now slices explicitly; and todo's stale `[owned]` web seam still read
   the pre-workflow `status` field instead of the generated `state` column.

Both planned spec deviations held up: `zones.ts` (~15 lines) was sufficient —
no path-authority module needed — and dropping the web `system/` zone kept both
sides on the same four zones.

## Self-review record

- **Spec coverage:** four zones both sides ✓ (Tasks 2,3,4,6,7); root-file list ✓ (Global Constraints); always-wired custom module ✓ (Task 4 Steps 3–4); routes excluded ✓; doctor path ✓ (Task 4 Step 5); defaults trees moved ✓ (Tasks 4/7); import treaty enforced by construction — `crud/`+`workflows/` reach `seams/` by `../seams/`, nothing imports `custom/` but the one module line ✓.
- **Two deliberate spec deviations, both stated in Global Constraints with reasons:** `system/` zone dropped; `paths.ts` reduced to `zones.ts`.
- **Type consistency:** `chassisUp` / `rootUp` / `seg` / `Zone` used identically in Tasks 1–7.
- **Phase-1 dependency is load-bearing and stated:** every move relies on removal; each task verifies writes == removals.
