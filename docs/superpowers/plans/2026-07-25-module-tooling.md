# Module Tooling (`modctl`) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `modctl` — a CLI that installs/removes vertical-slice modules by reading a manifest, resolving shared-library deps, copying files, applying/reverting pins via codemod, and migrating the DB — turning the manual Task-10–12 drill into `bun run module:install ecommerce` / `module:remove ecommerce`.

**Architecture:** A Bun/TypeScript CLI at `tools/modctl/`. It reads module manifests (`template/modules/<name>.config.ts`) and shared-lib manifests (`template/shared/<lib>/shared.config.ts`), then mutates `apps/`: copy file globs (rsync), apply pins through a codemod layer (ts-morph for `.ts/.tsx`, surgical anchored edits for `.prisma`), and run Prisma migrate. All appliers are idempotent and exact inverses. State is scan-based (a module is installed iff its namespace exists in `apps/`).

**Tech Stack:** Bun + TypeScript (`tsx`), ts-morph, fast-glob, execa/child_process (rsync + prisma), the existing Prisma 7 setup.

## Global Constraints

- **No TDD / no test framework** (CLAUDE.md). Verify each piece by **running** it: appliers via a round-trip script (apply → revert → `git diff` empty), commands via the real eCommerce module. The acceptance gate (Task 11) reproduces the manual drill.
- **Branch:** continue on `codegen`.
- **Two roots:** `TEMPLATE = <repo>/template`, `APPS = <repo>/apps`. Never mutate `template/`.
- **Codemod invariants:** every applier is idempotent (adding an existing pin is a no-op) and has an exact inverse. TS edits via ts-morph; the two `.prisma` pins via surgical anchored insertion.
- **Safe-floor refresh:** commands do file/DB work then print "restart your dev servers" — no process management, no clearing `.next` under a live server.
- **Commit** at the end of every task with the message shown.
- **Spec:** `docs/superpowers/specs/2026-07-25-module-tooling-design.md`.

---

## Phase 1 — Manifests & catalog (metadata only)

### Task 1: Manifest types + tool scaffold

**Files:**
- Create: `tools/modctl/package.json`, `tools/modctl/src/types.ts`
- Modify: root `package.json` (workspace member + scripts), add dev deps

**Interfaces — Produces:** `ModuleManifest`, `SharedManifest`, `Pin*` types (consumed by every later task).

- [ ] **Step 1: Add the tool as a workspace package.** `tools/modctl/package.json`:
```json
{
  "name": "modctl",
  "private": true,
  "type": "module",
  "bin": { "modctl": "./src/cli.ts" },
  "dependencies": { "ts-morph": "^23", "fast-glob": "^3", "execa": "^9" }
}
```
Root `package.json`: add `"tools/*"` to `workspaces`, and scripts:
```json
"module:install": "bun tools/modctl/src/cli.ts install",
"module:remove":  "bun tools/modctl/src/cli.ts remove",
"module:list":    "bun tools/modctl/src/cli.ts list",
"module:doctor":  "bun tools/modctl/src/cli.ts doctor"
```

- [ ] **Step 2: Write `src/types.ts`** (verbatim — the whole contract):
```ts
export interface IdentityPin { schema: string; model: string; field: string; type: string; comment?: string }
export interface ApiModulePin { name: string; from: string }
export interface NavPin { export: string; from: string; into: 'moduleNav' | 'headerActions' }
export interface SeedPin { name: string; from: string; call: string }
export interface EnvPin { key: string; scope: 'api' | 'web' }

export interface ModulePins {
  identity?: IdentityPin[];
  apiModules?: ApiModulePin[];
  nav?: NavPin[];
  seed?: SeedPin[];
  prune?: string[];
  roles?: string[];
  env?: EnvPin[];
}
export interface ModuleManifest {
  name: string;
  description: string;
  uses: string[];
  files: string[];
  pins: ModulePins;
}
export interface SharedManifest { name: string; deps: string[]; files: string[] }
```

- [ ] **Step 3: Verify** — `bun install` resolves the new package; `bun -e "import('./tools/modctl/src/types.ts')"` loads without error.
- [ ] **Step 4: Commit**
```bash
git add tools/modctl package.json bun.lock
git commit -m "feat(modctl): tool scaffold + manifest types"
```

### Task 2: eCommerce + chassis manifests

**Files:** Create `template/modules/ecommerce.config.ts`, `template/modules/chassis.config.ts`

- [ ] **Step 1:** Write `template/modules/ecommerce.config.ts` exporting `manifest: ModuleManifest` with the exact values from the spec (files globs, `uses: ['ui','data-table','charts']`, all pins incl. `prune`). Import the type from `../../tools/modctl/src/types`.
- [ ] **Step 2:** Write `template/modules/chassis.config.ts` — `uses: ['ui','data-table']`, and its own files/pins are minimal (the chassis has no install pins; `files` may be empty since the chassis is installed differently, or list its skeleton — for THIS spec chassis manifest is used only for its `uses` in GC).
- [ ] **Step 3: Verify** — both import + typecheck (`bunx tsc --noEmit -p tools/modctl` sees them if referenced, or `bun -e` import each).
- [ ] **Step 4: Commit** `git commit -m "feat(modctl): eCommerce + chassis manifests"`

### Task 3: Minimal shared catalog (metadata)

**Files:** Create `template/shared/{ui,data-table,forms,charts}/shared.config.ts`

- [ ] **Step 1:** Each file exports `manifest: SharedManifest` pointing at the **existing** template paths (no files move):
```ts
// template/shared/data-table/shared.config.ts
import type { SharedManifest } from '../../../tools/modctl/src/types';
export const manifest: SharedManifest = {
  name: 'data-table', deps: ['ui'],
  files: ['web/src/components/data-table/**', 'web/src/hooks/use-data-table.ts'],
};
```
(ui → `deps:[]`, `files:['web/src/components/ui/**']`; forms → `deps:['ui']`, `['web/src/components/form/**','web/src/lib/field-registry/**']`; charts → `deps:['ui']`, `['web/src/components/ui/chart.tsx']`.)
- [ ] **Step 2: Verify** — every listed glob matches ≥1 file under `template/` (a small `fast-glob` check script prints counts; all > 0). Template dev server unaffected (nothing moved).
- [ ] **Step 3: Commit** `git commit -m "feat(modctl): minimal shared catalog (ui/data-table/forms/charts)"`

---

## Phase 2 — Codemod layer

Each applier exports `{ apply(project/file, pin), revert(project/file, pin) }`, idempotent.

### Task 4: ts-morph appliers (apiModules, nav, seed)

**Files:** Create `tools/modctl/src/codemod/ts.ts`, `tools/modctl/src/codemod/apiModule.ts`, `nav.ts`, `seed.ts`

**Interfaces — Produces:** `withProject(paths, fn)` helper; `applyApiModule/revertApiModule`, `applyNav/revertNav`, `applySeed/revertSeed`.

- [ ] **Step 1:** `ts.ts` — a helper that opens a ts-morph `Project`, exposes a `SourceFile`, and saves. Utility `ensureImport(sf, {name, from})` (add named import if absent) and `removeImport`.
- [ ] **Step 2: `apiModule.ts`** (full — the representative pattern):
```ts
import { SourceFile } from 'ts-morph';
import { ensureImport, removeImport } from './ts';
import type { ApiModulePin } from '../types';

// app.module.ts: add import + append to the imports:[...] array of the @Module decorator
export function applyApiModule(sf: SourceFile, pin: ApiModulePin) {
  ensureImport(sf, pin);
  const arr = findModuleArray(sf, 'imports');       // decorator arg property 'imports'
  if (!arr.getElements().some(e => e.getText() === pin.name)) arr.addElement(pin.name);
}
export function revertApiModule(sf: SourceFile, pin: ApiModulePin) {
  const arr = findModuleArray(sf, 'imports');
  const el = arr.getElements().find(e => e.getText() === pin.name);
  el?.remove();
  removeImport(sf, pin.name);
}
```
`findModuleArray(sf, prop)` locates the `@Module({...})` object literal and returns the `ArrayLiteralExpression` for `prop`.
- [ ] **Step 3: `nav.ts`** — same shape, but the array is a top-level `export const moduleNav`/`headerActions` (by `pin.into`), and the appended element is `pin.export` (for nav sections) or the component name (for header actions). Add/remove the import from `pin.from`.
- [ ] **Step 4: `seed.ts`** — add import from `pin.from`; insert `pin.call` as the last statement inside `main()` (before its closing brace) if not present; revert removes that statement + import.
- [ ] **Step 5: Verify (round-trip)** — a script `bun tools/modctl/scripts/roundtrip.ts` that: copies the real `apps/api/src/app.module.ts` (already installed) to a temp, `revert` then `apply` the `EcommerceModule` pin, and asserts the file equals the original (idempotent + inverse). Repeat for nav (registry) and seed. All three: temp file identical to source after apply∘revert∘apply.
- [ ] **Step 6: Commit** `git commit -m "feat(modctl): ts-morph appliers (apiModule, nav, seed)"`

### Task 5: Surgical Prisma appliers (identity, roles)

**Files:** Create `tools/modctl/src/codemod/prisma.ts`

- [ ] **Step 1:** `applyIdentity(text, pin)` — find the `model <pin.model> {` block, and if no line already declares `pin.field`, insert `  <field> <type>` (+ `// comment`) as the last line before the block's closing `}`. `revertIdentity` removes that line. Block-boundary via brace matching from the `model X {` header.
- [ ] **Step 2:** `applyRole(text, member)` / `revertRole` — same against the `enum Role {` block.
- [ ] **Step 3:** Guard with an existence check (regex for the field/member within the block) so apply/revert are idempotent.
- [ ] **Step 4: Verify (round-trip)** — script: take the installed `apps/api/prisma/schema/auth.prisma`, `revert` then `apply` the `customer Customer?` identity pin; assert equality with the original (comments/formatting preserved). `bunx prisma validate` passes after apply.
- [ ] **Step 5: Commit** `git commit -m "feat(modctl): surgical Prisma appliers (identity, roles)"`

### Task 6: env applier + applier registry

**Files:** Create `tools/modctl/src/codemod/env.ts`, `tools/modctl/src/codemod/index.ts`

- [ ] **Step 1:** `env.ts` — append `KEY=` to `apps/<scope>/.env.example` if absent (+ collect a warning to surface); revert removes the line.
- [ ] **Step 2:** `index.ts` — `applyPins(pins, roots)` / `revertPins(pins, roots)` that dispatch each pin type to its applier, opening the right target files (app.module, registry, seed via one ts-morph Project; the two `.prisma` files via read/write text; env files). Returns a summary (what changed).
- [ ] **Step 3: Verify** — `applyPins`∘`revertPins` on the installed apps leaves `git diff` empty for the pinned files.
- [ ] **Step 4: Commit** `git commit -m "feat(modctl): env applier + pin dispatch"`

---

## Phase 3 — Resolver, commands, CLI

### Task 7: Manifest loader + `module:list` + `module:doctor`

**Files:** Create `tools/modctl/src/manifests.ts`, `tools/modctl/src/commands/list.ts`, `doctor.ts`, `tools/modctl/src/cli.ts`

- [ ] **Step 1:** `manifests.ts` — `loadModule(name)` (import `template/modules/<name>.config.ts`), `loadShared(name)`, `listModules()` (scan `template/modules/*.config.ts`), `installedModules()` (a module is installed iff its primary namespace dir exists in `apps/` — derive from the manifest's first `web` files glob).
- [ ] **Step 2:** `list` — print catalog modules + shared libs + which are installed. `doctor <name>` — load the manifest, assert every `files` glob matches ≥1 file, every `uses` lib exists, and the pin targets exist in `apps/` (or template). Exit non-zero on problems.
- [ ] **Step 3:** `cli.ts` — arg parse (`install|remove|list|doctor <name> [--dry] [--force]`), dispatch to command modules.
- [ ] **Step 4: Verify** — `bun run module:list` shows `ecommerce` (installed) + the 4 shared libs; `bun run module:doctor ecommerce` exits 0.
- [ ] **Step 5: Commit** `git commit -m "feat(modctl): manifest loader + list + doctor + cli"`

### Task 8: Shared-dep resolver + GC + copy

**Files:** Create `tools/modctl/src/shared.ts`, `tools/modctl/src/copy.ts`

- [ ] **Step 1:** `copy.ts` — `copyFiles(globs, from, to, {dry})` that expands each glob under `from` and rsyncs the matching dir/file to the identical path under `to`. (Use `execa('rsync', ['-a', src+'/', dst+'/'])` per dir-glob; `fs.cp` per file. Handles the literal `(app)` parens.)
- [ ] **Step 2:** `shared.ts` — `resolve(uses)` returns the transitive closure of shared libs (DFS over `deps`); `ensureShared(uses, {dry})` copies any lib whose target isn't already present in `apps/`; `gc(removedUses, {dry})` computes the reference set from `installedModules()` + chassis `uses`, and deletes any lib in `removedUses` with zero remaining references.
- [ ] **Step 3: Verify** — with eCommerce installed, `resolve(['ui','data-table','charts'])` returns exactly those (+ their deps, dedup). A dry `gc(['charts'])` reports charts collectible only if no other installed module uses it.
- [ ] **Step 4: Commit** `git commit -m "feat(modctl): shared-dep resolver + GC + copy"`

### Task 9: `module:install`

**Files:** Create `tools/modctl/src/commands/install.ts`

- [ ] **Step 1:** Orchestrate per spec: preflight (already-installed? clean-tree guard unless `--force`; `--dry` prints plan and exits) → `ensureShared(manifest.uses)` → `copyFiles(manifest.files, TEMPLATE, APPS)` → `applyPins(manifest.pins, roots)` → run `prisma generate && db push && prisma:seed` (execa in `apps/api`) → print the safe-floor "restart your dev servers" + a summary.
- [ ] **Step 2: Verify** — see Task 11 (end-to-end). Here: `bun run module:install ecommerce --dry` prints the correct plan (files, shared libs, pins, migrate) and changes nothing.
- [ ] **Step 3: Commit** `git commit -m "feat(modctl): module:install"`

### Task 10: `module:remove`

**Files:** Create `tools/modctl/src/commands/remove.ts`

- [ ] **Step 1:** Orchestrate: `revertPins(manifest.pins, roots)` → delete `manifest.files` from `apps/` → `gc(manifest.uses)` → `prisma generate && db push --accept-data-loss` → run each `prune` SQL (via `prisma db execute` or the mysql client) → safe-floor refresh + summary.
- [ ] **Step 2: Verify** — `bun run module:remove ecommerce --dry` prints the reverse plan, changes nothing.
- [ ] **Step 3: Commit** `git commit -m "feat(modctl): module:remove"`

---

## Phase 4 — Acceptance (reproduce the manual drill with the tool)

### Task 11: End-to-end round-trip on eCommerce

- [ ] **Step 1: Remove via the tool** — `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION=... bun run module:remove ecommerce`. Rebuild/restart api; restart web.
- [ ] **Step 2: Verify chassis-only** — `:3001/apis/v1/products` → 404; `apps/web/src/components/ecommerce` gone; `charts` GC'd iff unreferenced; `app_db` back to `User`+`RefreshToken`; `git diff` on the pin files shows them reverted to chassis state; `tsc --noEmit` clean.
- [ ] **Step 3: Install via the tool** — `bun run module:install ecommerce`; restart servers.
- [ ] **Step 4: Verify installed (acceptance)** — matches the manual Task-11 result: `:3001/apis/v1/products` → 200 (12); browser `:3000` shows the ECOMMERCE nav section + cart header action; `/ecommerce/*` render with `app_db` data; console clean. The whole install was one command.
- [ ] **Step 5: Commit** `git commit -m "test(modctl): eCommerce install/remove round-trip via the tool"`

---

## Self-Review

- **Spec coverage:** manifest schema → Task 1–2; shared catalog + minimal classification → Task 3; ts-morph pins → Task 4; surgical Prisma pins → Task 5; env + dispatch → Task 6; list/doctor → Task 7; resolve + GC → Task 8; install → Task 9; remove → Task 10; safe-floor refresh → Tasks 9/10; `--dry`/`--force`/clean-tree/scan-state → Tasks 7–10; acceptance → Task 11. ✔
- **No TDD:** intentional (CLAUDE.md). Appliers verified by apply∘revert round-trip scripts (git-diff-empty), commands by `--dry` plans + the Task-11 end-to-end. ✔
- **Type consistency:** `ModuleManifest`/`SharedManifest`/`applyPins`/`ensureShared`/`gc`/`copyFiles`/`installedModules` used consistently across tasks. ✔
- **Known finalize-at-execution spots (not placeholders):** the exact ts-morph node-navigation in `findModuleArray` and the Prisma block-brace matching are specified by behavior; final API calls settle against ts-morph's version during Task 4–5. The chassis manifest's `files` shape (Task 2) is used only for `uses`/GC in this spec.

---

## Acceptance — PASSED (2026-07-25)

The full remove → install round-trip was run against the live `apps/` + `app_db`, reproducing the manual Task-10–12 drill as two commands.

**`module:remove ecommerce`** → reverted all 5 pins, deleted 23 files + 11 empty dirs, GC-collected `charts` (`chart.tsx`), dropped the 6 eCommerce tables (`--accept-data-loss`), pruned guest users. Verified chassis-only:
- `api` `tsc --noEmit`: 0 errors; nest booted "Found 0 errors".
- `:3001/products` → 404, `:3001/customers` → 404 (routes gone); `/health` → 200, `/users` → 401 (chassis intact).
- `app_db` tables = `User`, `RefreshToken` only; `User` rows = 2 (demo accounts).
- All eCommerce namespaces + `chart.tsx` gone; pins absent from the 4 target files.

**`module:install ecommerce`** (`--force`, over the uncommitted chassis state) → copied `charts` + 23 files, applied 5 pins, `prisma generate`/`db push`/`seed` (5 categories, 12 products, 12 customers, 12 orders). Verified installed:
- `:3001/products` → 200 (12 products), `:3001/customers` → 200; browser `:3000` shows the ECOMMERCE nav section + cart header action, `/ecommerce/products` renders `app_db` data; console clean.
- Round-trip returned all 24 deleted files; the pins reduced to the tool's canonical form — the `EcommerceModule` import moved to the end of the block and the `User.customer` comment shortened — both semantically identical. Those two files were committed in canonical form (and the manifest's identity comment enriched to match), so future remove→install round-trips are byte-clean.

One bug surfaced and was fixed: `deleteFiles` pruned empty dirs with `rmSync({recursive:false})`, which raises `EFAULT` on a directory under Bun — switched to `rmdirSync`.
