# Module Tooling — `modctl` (manifest + install + remove) — Design Spec

**Date:** 2026-07-25
**Status:** Approved (design) — pending implementation plan
**Builds on:** `docs/superpowers/specs/2026-07-25-plug-and-play-modules-design.md`

## Context & Goal

We built the plug-and-play module system by hand (chassis + eCommerce module, install
via copy + 3 pins + migrate). The design conversation is judgment work; everything
after it was **mechanical plumbing** — and that plumbing is where the time and the
only real errors went (`sed` import-rewrites, Turbopack stale-cache restarts,
hand-editing pins, manual `curl` verification).

Goal: a **package manager for vertical-slice modules** — a CLI (`modctl`) that turns
the manual drill into `bun run module:install ecommerce` / `module:remove ecommerce`.
`template/` is the registry, `apps/` is the assembled app, module manifests are the
package metadata, pins are install hooks, and shared UI libraries are reference-counted
dependencies.

This first spec covers the **manifest schema**, **`module:install`** (full-auto),
**`module:remove`** (its inverse), and the **shared-library catalog** with dependency
resolution + garbage collection.

## Decisions (locked)

| Decision | Choice |
|---|---|
| Install automation | **Full auto** — copy + apply pins (codemod) + `prisma generate/push/seed` + refresh dev servers, one command |
| Scope | **manifest + `install` + `remove`** (no `recipe.json` / `app:assemble` yet) |
| Shared libraries | **Full model** — classified named catalog + `uses` deps + install resolves/copies + remove reference-counts & GCs |
| Codemod engine | **ts-morph** for `.ts/.tsx`; **surgical anchored insertion** for `.prisma` (2 simple edits — avoids AST-printer reflow/comment loss) |
| Installed-state source | **Scan-based** — a module is installed iff its namespace exists in `apps/` (no lockfile) |
| Pin vocabulary | **Closed set** — `identity`, `apiModules`, `nav`, `seed`, `prune`, `roles`, `env`; each maps to one built-in applier |

## Architecture

`modctl` is a Bun/TypeScript CLI at `tools/modctl/`, wired to root `package.json`
scripts:
- `bun run module:install <name>`
- `bun run module:remove <name>`
- `bun run module:list`
- `bun run module:doctor <name>` (validate a manifest against its files)

It operates on two trees: `template/` (registry — read-only source) and `apps/`
(the assembled app — the mutation target). All structural edits go through a codemod
layer so they are AST-correct, idempotent, and reversible.

## The module manifest — `template/modules/<name>.config.ts`

Machine-readable source of truth; the human `INTEGRATION.md` becomes a rendered view.

```ts
export interface ModuleManifest {
  name: string;
  description: string;
  /** Named shared libraries this module depends on (see the shared catalog). */
  uses: string[];
  /** Files copied verbatim to the identical path in apps/ (template-relative globs). */
  files: string[];
  pins: {
    identity?: { schema: string; model: string; field: string; type: string; comment?: string }[];
    apiModules?: { name: string; from: string }[];
    nav?: { export: string; from: string; into: 'moduleNav' | 'headerActions' }[];
    seed?: { name: string; from: string; call: string }[];
    /** SQL run on remove to clean rows the seed inserted into shared tables. */
    prune?: string[];
    roles?: string[];
    env?: { key: string; scope: 'api' | 'web' }[];
  };
}
```

**eCommerce manifest** (exactly what we edited by hand in Tasks 11–12):
```ts
export const manifest: ModuleManifest = {
  name: 'ecommerce',
  description: 'Catalog, customers, carts, orders, payments.',
  uses: ['ui', 'data-table', 'charts'],
  files: [
    'web/src/app/(app)/ecommerce/**',
    'web/src/components/ecommerce/**',
    'api/src/ecommerce/**',
    'api/prisma/schema/ecommerce.prisma',
    'api/prisma/seed-ecommerce.ts',
  ],
  pins: {
    identity: [{ schema: 'api/prisma/schema/auth.prisma', model: 'User', field: 'customer', type: 'Customer?', comment: 'storefront profile' }],
    apiModules: [{ name: 'EcommerceModule', from: './ecommerce/ecommerce.module' }],
    nav: [
      { export: 'ecommerceNav', from: '@/components/ecommerce/ecommerce.nav', into: 'moduleNav' },
      { export: 'CartAction',   from: '@/components/ecommerce/cart-action',  into: 'headerActions' },
    ],
    seed: [{ name: 'seedEcommerce', from: './seed-ecommerce', call: 'await seedEcommerce(prisma);' }],
    prune: ["DELETE FROM User WHERE email NOT IN ('admin@codecraft.dev','sam@codecraft.dev')"],
    roles: [],
    env: [],
  },
};
```

## The shared catalog — `template/shared/<lib>/shared.config.ts`

Generic components live as **named libraries**; module-specific components stay in the
module namespace (this is the dependency rule, made concrete).

```ts
export interface SharedManifest { name: string; deps: string[]; files: string[]; }
```

Catalog built in this spec (the libs eCommerce + chassis actually use):
```
ui/          { name:'ui',         deps:[],       files:['web/src/components/ui/**'] }
data-table/  { name:'data-table', deps:['ui'],   files:['web/src/components/data-table/**','web/src/hooks/use-data-table.ts'] }
forms/       { name:'forms',      deps:['ui'],   files:['web/src/components/form/**','web/src/lib/field-registry/**'] }
charts/      { name:'charts',     deps:['ui'],   files:['web/src/components/ui/chart.tsx'] }
# deferred to a follow-up (unused by eCommerce): kanban/, gantt/, calendar/
```

The **chassis** declares its own `uses` (e.g. `['ui','data-table']` — the shell + Users
built-in) so those libs are never GC'd while the chassis exists.

## `module:install <name>`

1. **Load** `template/modules/<name>.config.ts`. Preflight: refuse if already installed
   (namespace exists in `apps/`) unless `--force`; refuse if the target paths have
   uncommitted git changes; `--dry` prints the full plan and exits.
2. **Resolve shared deps** — transitive closure of `manifest.uses` ∪ chassis `uses` via
   the `shared/*` manifests; **copy any missing** `template/shared/<lib>` → `apps/`
   (deduped — never overwrite an already-present lib).
3. **Copy** the module's `files` globs → identical paths in `apps/`.
4. **Apply pins** via codemod (see below): identity, apiModules, nav, seed, roles, env.
5. **Migrate** — `prisma generate && prisma db push && prisma:seed` in `apps/api`.
6. **Refresh (safe floor)** — print "restart your dev servers." A restart rebuilds
   `.next` and picks up the new routes, fixing the Turbopack stale-route bug without
   fighting a live process (we hit "permission denied" clearing `.next` under a running
   server). A `--restart` flag for opt-in orchestration is a later add.
7. **Report** — copied files, shared libs pulled in, pins applied, migration result.

## `module:remove <name>`

1. **Revert pins** — each applier's inverse removes exactly what it added (idempotent).
2. **Delete** the module's `files` from `apps/`.
3. **GC shared deps** — enumerate still-installed modules (scan `apps/`) + chassis; for
   each lib the removed module used, delete it iff **no remaining dependent** references
   it. `ui` survives via the chassis.
4. **Migrate** — `prisma generate && prisma db push --accept-data-loss` (drops the
   module's tables) then run each `prune` SQL statement.
5. **Refresh (safe floor)** — print "restart your dev servers" (same as install).
   **Report** the reverse plan.

## Codemod appliers (per pin type)

| Pin | Apply (install) | Revert (remove) | Backend |
|---|---|---|---|
| `identity` | insert `field type` line into `model` block | remove that line | surgical (prisma) |
| `apiModules` | add `import` + append to `imports[]` in `app.module.ts` | remove both | ts-morph |
| `nav` | add `import` + append `export`/component to `into` array in `modules.registry.ts` | remove both | ts-morph |
| `seed` | add `import` + insert `call` before the end of `main()` in `seed.ts` | remove both | ts-morph |
| `roles` | insert member into `enum Role` block | remove member | surgical (prisma) |
| `env` | append `KEY=` to the scope's `.env.example` (+ warn to set real value) | remove the line | line edit |

Appliers are **idempotent** (adding an existing pin is a no-op) and **exact inverses**,
which is what makes install/remove a clean round-trip.

## Safety & state

- **`--dry`** on both commands prints the plan (files, shared libs, pins, migration) and
  makes no changes.
- **Idempotency** — re-running install detects present files/pins and skips them.
- **Clean-tree guard** — install/remove refuse if the target `apps/` paths have
  uncommitted edits (avoid clobbering hand changes); overridable with `--force`.
- **State is scan-based** — no lockfile; "installed" = namespace dir present. `remove`'s
  GC computes references by reading installed modules' manifests.
- **DB pushes** on remove use the existing `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION`
  path since they drop tables.

## Classification pass — minimal (prerequisite, in this spec)

Reorganize only the shared kit that eCommerce + the chassis actually `use`:
`components/{ui,data-table,form}` + `lib/field-registry` + the `charts` primitives →
`template/shared/{ui,data-table,forms,charts}/` with `shared.config.ts` manifests
declaring deps; add `uses` to the eCommerce and chassis manifests. Verify the template
still runs. Classifying the **unused** showcases (`kanban`/`gantt`/`calendar`) is deferred
to a follow-up — they aren't needed to install eCommerce.

## Scope

**In scope:** `module.config` manifest schema; `shared.config` catalog + the **minimal**
classification pass (`ui`/`data-table`/`forms`/`charts`); `module:install` (full-auto with
shared-dep resolution); `module:remove` (inverse with GC + prune); the ts-morph
(+ surgical Prisma) codemod layer; `module:list` + `module:doctor`.

**Out of scope (later tools):** classifying the unused showcases (`kanban`/`gantt`/
`calendar`); `recipe.json` lockfile + `app:assemble` (reproducible whole-app build);
`module:new` (scaffold) / `module:extract` (consolidation codemod); `module:verify`
(headless acceptance checks); `--restart` dev-server orchestration; ESLint boundary
enforcement; publishing modules across repos.

## Risks / open items

- **Surgical Prisma edits** — anchored insertion into the `User` model / `enum Role`
  block must handle block boundaries and comments robustly; `module:doctor` sanity-checks
  the schema (`prisma validate`) after applying.
- **`app.module` / `registry` shape assumptions** — appliers assume the array-append
  convention we established; `module:doctor` validates the manifest matches reality.
- **Dev-server refresh** — resolved as a safe floor: install/remove instruct a restart
  rather than managing processes (a restart rebuilds `.next`); `--restart` orchestration
  is a later opt-in.
- **Classification churn** — moving the shared kit into `template/shared/*` touches many
  imports; done via codemod, verified by running the template.
