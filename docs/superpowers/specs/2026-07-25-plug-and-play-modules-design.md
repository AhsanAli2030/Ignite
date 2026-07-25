# Plug-and-Play Modules — Design Spec

**Date:** 2026-07-25
**Status:** Approved (design) — pending implementation plan

## Context & Goal

`apps/{web,api}` is the real product (auth only, after the template extraction).
`template/{web,api}` is a standalone catalog of pre-built features. We want a
**build-time, plug-and-play module system**: to add a feature to the product you
**copy its slice** from `template/` into `apps/`, connect a few well-defined
"pins," run one migration, and it works. No runtime graph, no code generation —
copy + minor rewire.

The DirectShow analogy holds for wiring (typed connection points = "pins"), but
connections are satisfied at **assembly time**, not negotiated at runtime.

Goal of THIS spec: define the **module contract** (anatomy, pins, dependency
rules, integration doc) and prove it by **modularizing the existing eCommerce
showcase** into the first installable module and installing it into `apps/`.

## Decisions (locked)

| Decision | Choice | Why |
|---|---|---|
| Model | **Copy from `template/` + rewire** (not regenerate, not runtime) | Production app lives in `apps/`; modules are real code, copied in |
| Identity pin | **Always tight FK** — module relates to `User`; install adds a back-relation to the `User` model | Referential integrity; one consistent pattern |
| Wiring | **Human `INTEGRATION.md` per module** (no generator/CLI yet) | Prove the drill by hand first; YAGNI on tooling |
| Product frame | **Bring the template's rich `AppShell`** into `apps/` as the one frame; **retire `/home`** | One nav/UX; the whole point of the rich shell |
| Nav | **Nav registry** modules append to (replaces static `menu.config`) | Nav becomes a pin: one line per module |
| Pilot | **Modularize eCommerce** (multi-entity + real `Customer↔User` link) | Exercises every pin for real |
| Chassis | **"Module zero"** — its own install step + `INTEGRATION.md` | Reusable shell installed once; keeps feature installs clean |

## Architecture — chassis + drop-in modules

Two kinds of installable units:

- **Chassis (module zero)** — installed once. The template's `AppShell` mounted
  in `apps/web` at `app/(app)/*` (gated by the existing `AuthProvider`/`AuthGuard`),
  with a **nav registry** in place of the static `menu.config`. Ships the
  **Admin/Users** built-in and the relocated **template-launcher**. `/home`
  retires (login/root redirect to the new frame).
- **Feature modules** — copied from `template/` into `apps/`; each mounts into
  the chassis by connecting pins.

**Auth is the root node** (already in `apps/`): provides the identity pin —
`@CurrentUser()` (API), `useAuthStore` (web), and the `User` model every module
FKs to.

Assembly order:
```
apps/ (auth)  →  install chassis (shell + empty nav registry + Users built-in)
              →  install eCommerce (nav section + routes + endpoints + tables)
              →  …future modules
```

## Module contract

### Anatomy — fixed, identical paths in `template/` and `apps/`

Backend (`…/api`):
```
prisma/schema/<module>.prisma        # module models (multi-file schema)
src/<module>/                        # <Module>Module (NestJS) + controllers + services + dto
```
`<Module>Module` bundles the module's controllers/providers, so the API-mount
pin is a single `imports: [<Module>Module]` line (not N controllers in AppModule).

Frontend (`…/web`):
```
src/app/(app)/<module>/…             # route pages, under the chassis frame
src/components/<module>/             # components, columns, detail sheets, nav, service, store
```

### Very-modular rules (invariants)

1. **All module-specific code lives under the module's namespace** — including
   its API-client service and any Zustand store. Shared `lib/` holds ONLY
   cross-cutting infra (`api-client`, `base.service`, auth, layout).
2. **Dependency rule:** a module may import ONLY from the shared foundation —
   `components/ui`, `components/data-table`, `hooks`, `lib/utils`,
   `lib/services/api-client`, and the auth pins — and **NEVER** from a sibling
   module. This is what keeps modules independently installable/removable.
   (Optional future enforcement: an ESLint `no-restricted-imports`/boundary rule.)
3. **Reversible integration:** every `INTEGRATION.md` documents install AND
   uninstall (disconnect pins, drop tables), so modules remove cleanly.

### Pin taxonomy

| Pin | Connects by | Edit cost (eCommerce) |
|---|---|---|
| **Identity** | `.prisma` declares `userId` + `user User @relation`; add back-relation to `User` in `auth.prisma` | 1 line in auth.prisma |
| **API mount** | `app.module.ts` → `imports: [EcommerceModule]` | 1 line |
| **Nav mount** | register the module's nav section in `modules.registry.ts` | 1 import + 1 line |
| **Roles** | add member to `enum Role` if needed | 0 (uses ADMIN/USER) |
| **Config** | env vars | 0 (payments would need Stripe keys) |
| **Cross-module relation** | optional FK to another module's table | 0 (self-contained but the User link) |

An eCommerce install = **copy slice + connect identity/API/nav + one migrate**.

## The chassis (module zero)

Brought from the template's `AppShell`, with these adaptations:

- **Nav registry** — `apps/web/src/config/modules.registry.ts` exports
  `moduleNav: NavSection[]`, starting with the built-in Admin/Users section.
  `AppShell` renders `getSectionsForRoles(moduleNav, roles)` (reuse the
  template's role-filter logic, pointed at the registry). Each module ships a
  nav section (e.g. `ecommerce.nav.ts`); the nav pin appends it.
- **Users built-in** — the admin Users view (currently `components/home/users-table`)
  moves into the chassis as its first built-in content (backed by `GET /users`).
- **Launcher** — the "open template/specs" launcher moves from `home-shell` into
  the `AppShell` header.
- **Retire `/home`** — login and `/` redirect to the new frame; remove
  `home-shell`, its now-redundant sidebar toggle (the AppShell has its own),
  and the `/home/*` routes.

Chassis `INTEGRATION.md` covers: copy shell files, wire `AppShell` into
`app/(app)/layout.tsx`, create the registry, move Users + launcher, repoint
redirects.

## eCommerce pilot — consolidation boundary

Today eCommerce is scattered (`app/template/apps/{products,orders,customers,cart}`,
`dashboards/ecommerce`, `components/basket`, `lib/stores/cart.store`,
`lib/services/ecommerce.service`, `lib/plugins/basket-plugin`). Modularizing
gathers it under one namespace so it copies as a unit:

| Layer | Consolidated location |
|---|---|
| Prisma | `api/prisma/schema/ecommerce.prisma` |
| API | `api/src/ecommerce/` (`EcommerceModule` + products/orders/customers) |
| Routes | `web/src/app/(app)/ecommerce/{dashboard,products,orders,customers,cart}/` |
| Components | `web/src/components/ecommerce/` (columns, detail sheets, cart sheet, status) |
| Service | `web/src/components/ecommerce/ecommerce.service.ts` (module-owned) |
| State | `web/src/components/ecommerce/cart.store.ts` (module-owned) |
| Nav | `web/src/components/ecommerce/ecommerce.nav.ts` |
| Install doc | `template/modules/ecommerce.md` |

The consolidation is done in the **`template/`** copy (the catalog). Exact
file-by-file inventory is a plan detail; the invariant is: everything eCommerce
touches lives under an `ecommerce/` namespace and obeys the dependency rule.

## INTEGRATION.md format

Per module (`template/modules/<name>.md`), four sections:

1. **Copy** — `source → dest` path pairs (the rsync manifest).
2. **Connect pins** — identity (back-relation snippet), API (`imports` line),
   nav (register call); roles/config as needed.
3. **Migrate** — `bun --cwd apps/api prisma:generate && prisma:push && prisma:seed`.
4. **Verify / Remove** — what to check; and the reverse steps to uninstall.

## Install workflow & validation

**Workflow:** ensure chassis installed → `rsync` the module slice → connect the
pins → migrate+seed → run.

**Acceptance (proves the spec):**
1. Chassis installed in `apps/` — rich shell at `app/(app)/*`, Users built-in,
   launcher relocated, `/home` retired, login/root redirect correctly.
2. eCommerce installed by **hand-following** `template/modules/ecommerce.md`.
3. eCommerce pages render in `apps/` under the rich shell, backed by `app_db`
   (products / orders / customers / cart all functional), and the eCommerce nav
   section appears for the right roles.
4. The eCommerce install was only *copy + 3 pins + migrate*.
5. Following the **Remove** checklist leaves `apps/` clean (back to chassis + auth).

## Module lifecycle

The contract supports the full lifecycle; each operation is just the pins applied
forward or backward — no bespoke machinery per operation:

- **Install** — copy the slice + connect pins + migrate (per `INTEGRATION.md`).
- **Iterate** — after install, the module's code in `apps/` is ordinary product
  code; edit it in place with the normal dev loop. Schema changes = edit the
  module's `.prisma` + `prisma:push`. No re-copy needed.
- **Add another** — repeat Install for module B. The dependency rule guarantees B
  cannot entangle with A, so installs and removals stay independent.
- **Remove** — follow the `INTEGRATION.md` reverse steps: delete the module's
  namespace, disconnect its pins (auth back-relation, `AppModule` import, nav
  registry line), drop its tables. Leaves `apps/` at chassis + auth.

**template ↔ apps relationship — snapshot, not a live link.** Copy is a one-time
snapshot. After install, the `apps/` copy is the **source of truth for the
product** and evolves freely; `template/` stays the pristine catalog reference.
The two are **not auto-synced** — promoting an `apps/` improvement back into the
catalog, or pulling a catalog update into an already-installed module, is a
manual backport (out of scope here). This is deliberate: `apps/` is the
production app, not a regenerated artifact.

Only two lifecycle operations require build work in this spec: **Install** and
**Remove** (both proven on eCommerce). *Iterate* is the normal dev loop; *add
another module* is repeating Install (each new module is its own later spec).

## Build approach — assemble `apps/` from `template/` (ground zero)

`apps/` is rebuilt as a pure assembly of `template/` parts, not adapted in place.
All work on branch `codegen`.

**Prep the source (`template/`):**
1. Extract a clean **chassis skeleton** in `template/` = base app scaffold +
   providers/config + **decoupled auth** + `AppShell` (nav registry, empty) +
   login + relocated **launcher** + Users built-in → `template/modules/chassis.md`.
2. Consolidate **eCommerce** into an installable module in `template/` (namespace,
   `EcommerceModule`, nav section, module-owned service/store) and **move the
   `customer` back-relation out of `auth.prisma` into the eCommerce identity pin**
   → `template/modules/ecommerce.md`.

**Assemble `apps/` (ground zero):**
3. Delete `apps/`.
4. Copy the chassis skeleton → `apps/`; run (login + empty shell).
5. Copy eCommerce → `apps/`; connect pins; migrate+seed; run.
6. Prove **Remove** leaves `apps/` at chassis-only.

**Preserve before deleting `apps/`** (verified via diff — things `apps/` has that
`template/` lacks or has cleaner):
- The **launcher** (`app-launcher.tsx`) → port into the template chassis.
- The **decoupled auth** — `apps/` already has the clean auth (`auth.prisma` with
  no `customer` back-relation, users-only seed, auth-only `app.module`); the
  template chassis must adopt this, with the eCommerce back-relation becoming an
  install-time pin rather than baked in.

Everything else apps-only (`home-shell`, trimmed barrels, `AuthGuard` redirect) is
superseded by the chassis.

## Scope

**In scope:** the module contract; the chassis (module zero) built in `apps/`;
consolidating eCommerce into an installable module in `template/`; installing
eCommerce into `apps/`; `INTEGRATION.md` for both.

**Out of scope (documented seams):**
- Generator/CLI (`module:install`) — revisit once the hand-drill is proven.
- Loose (non-FK) identity pin — rejected; tight FK everywhere.
- Runtime module graph / dynamic loading — not this model.
- Modularizing the *other* template showcases (calendar, kanban, ERD, …) — each
  a later spec once the pattern is proven on eCommerce.
- ESLint boundary enforcement of the dependency rule — optional follow-up.

## Risks / open items

- **`template/` is currently a monolith showcase.** Consolidating eCommerce
  cleanly (untangling shared components from feature code) is the real lift and
  where the dependency rule gets tested.
- **Chassis churn in `apps/`.** Retiring `/home` touches redirects, auth mounting,
  and moves the launcher/Users — a one-time consolidation.
- **The identity pin edits `auth.prisma`.** Accepted coupling for integrity; it's
  the only spot a module reaches into another module's schema.
- **Route paths change** when eCommerce moves from `/template/apps/*` to
  `/(app)/ecommerce/*` — internal links/nav must be updated during consolidation.
