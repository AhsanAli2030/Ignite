# Plug-and-Play Modules — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `template/` into a catalog of copyable parts (a module-agnostic chassis + a self-contained eCommerce module), then rebuild `apps/` from scratch by copying the chassis in, running it, then installing eCommerce via its checklist.

**Architecture:** `template/` is refactored so its shared shell is module-agnostic (nav + header driven by a registry, no eCommerce imports) and eCommerce lives under one `ecommerce/` namespace. `apps/` is deleted and reassembled: copy the chassis skeleton (auth + shell + empty registry) → run → copy eCommerce + connect three pins (identity FK, API mount, nav) → migrate → run. Removal is the reverse.

**Tech Stack:** Bun workspace monorepo; Next.js 16 (app router, Turbopack); NestJS 11 + Prisma 7 (multi-file schema, MariaDB adapter); MySQL (`app_db`, `template_db`); shadcn/ui, TanStack Table/Query, Zustand, Zod.

## Global Constraints

- **No TDD / no unit tests** (per CLAUDE.md). Each task is verified by **running it**: build passes, dev server serves, `curl` returns expected status/JSON, browser renders, `prisma db push` succeeds. Never claim done without the command output.
- **Branch:** all work on `codegen` (already checked out).
- **Ports/DBs:** template web `:3100`, api `:3101`, `template_db`; apps web `:3000`, api `:3001`, `app_db`. Both pairs can run at once.
- **Prisma multi-file schema:** one `*.prisma` file per module in `prisma/schema/`.
- **Identity pin = tight FK:** a module relates to `User`; installing adds a back-relation to the `User` model in `auth.prisma`.
- **Dependency rule:** a module imports ONLY from `components/ui`, `components/data-table`, `hooks`, `lib/utils`, `lib/services/api-client`, and the auth pins — NEVER from a sibling module.
- **Module-owned code** (service, store, nav, components, routes) lives under the module's namespace, not shared `lib/`.
- **Commit** at the end of every task with the message shown.
- **Spec:** `docs/superpowers/specs/2026-07-25-plug-and-play-modules-design.md`.

---

## Phase 1 — Template: make the chassis module-agnostic

Goal: after Phase 1 the template still runs on `:3100`, but its shared shell no longer imports any eCommerce code and its nav/header come from a **registry**. This is what makes the chassis copyable.

### Task 1: Nav + header-action registry

**Files:**
- Create: `template/web/src/config/nav.types.ts`
- Create: `template/web/src/config/modules.registry.ts`
- Modify: `template/web/src/config/index.ts` (export the registry)

**Interfaces — Produces:**
- `type NavSection = { id: string; label: string; icon: LucideIcon; items: NavItem[] }`
- `type NavItem = { id: string; label: string; icon: LucideIcon; path: string; roles: string[] }`
- `moduleNav: NavSection[]`, `headerActions: React.ComponentType[]`
- `getSectionsForRoles(nav: NavSection[], roles: string[]): NavSection[]`

- [ ] **Step 1: Create the nav types** (`nav.types.ts`) — reuse the existing `MenuSection`/`MenuItem` shape:

```ts
import type { LucideIcon } from 'lucide-react';

export interface NavItem { id: string; label: string; icon: LucideIcon; path: string; roles: string[] }
export interface NavSection { id: string; label: string; icon: LucideIcon; items: NavItem[] }

export function getSectionsForRoles(nav: NavSection[], roles: string[]): NavSection[] {
  return nav
    .map((s) => ({ ...s, items: s.items.filter((i) => i.roles.some((r) => roles.includes(r))) }))
    .filter((s) => s.items.length > 0);
}
```

- [ ] **Step 2: Create the registry** (`modules.registry.ts`). In the template it re-exports the existing full showcase nav so template nav is unchanged; `headerActions` starts empty:

```ts
import type { ComponentType } from 'react';
import { menuConfig } from './menu.config';
import type { NavSection } from './nav.types';

// Template catalog shows every section. In apps/, this file is replaced with a
// minimal registry that modules append to (see template/modules/chassis.md).
export const moduleNav: NavSection[] = menuConfig.sections as unknown as NavSection[];
export const headerActions: ComponentType[] = [];
```

- [ ] **Step 3: Export from the config barrel** — add to `config/index.ts`:

```ts
export { moduleNav, headerActions } from './modules.registry';
export { getSectionsForRoles, type NavSection, type NavItem } from './nav.types';
```

- [ ] **Step 4: Verify** — `bun --cwd template/web build` (or the running dev server) compiles with no errors. `bunx tsc --noEmit` in `template/web` shows no new errors in these files.

- [ ] **Step 5: Commit**

```bash
git add template/web/src/config/nav.types.ts template/web/src/config/modules.registry.ts template/web/src/config/index.ts
git commit -m "feat(template): nav + header-action registry"
```

### Task 2: Point AppShell at the registry + remove the eCommerce (cart) coupling

**Files:**
- Modify: `template/web/src/components/shell/app-shell.tsx`

**Interfaces — Consumes:** `moduleNav`, `headerActions`, `getSectionsForRoles` (Task 1).

- [ ] **Step 1: Nav from the registry** — in `NavLinks`, replace `const sections = React.useMemo(() => getMenuSectionsForRoles(['ADMIN','USER']), [])` with the live role from the store:

```ts
import { getSectionsForRoles, moduleNav, headerActions } from '@/config';
import { useAuthStore } from '@/lib/stores';
// inside NavLinks:
const roles = useAuthStore((s) => s.user?.roles ?? ['ADMIN', 'USER']);
const sections = React.useMemo(() => getSectionsForRoles(moduleNav, roles), [roles]);
```

- [ ] **Step 2: Remove the cart import + render** — delete `import { CartSheet } from './cart-sheet'` and the `<CartSheet … />` in the header. In its place render registered header actions:

```tsx
{headerActions.map((Action, i) => <Action key={i} />)}
```

- [ ] **Step 3: Verify** — restart `bun run dev:template`; `curl -s -o /dev/null -w '%{http_code}' http://localhost:3100/template/dashboard` → `200`; browser shows the sidebar (all sections) and header with NO cart button; no console/build errors. (Cart is still reachable via the Cart nav item.)

- [ ] **Step 4: Commit**

```bash
git add template/web/src/components/shell/app-shell.tsx
git commit -m "refactor(template): AppShell reads nav/header from the registry (decouple cart)"
```

### Task 3: Port the launcher into the chassis shell

**Files:**
- Create: `template/web/src/components/shell/app-launcher.tsx` (port of `apps/web/src/components/home/app-launcher.tsx`)
- Modify: `template/web/src/components/shell/app-shell.tsx` (render `<AppLauncher />` in the brand)

- [ ] **Step 1: Copy the launcher** and adjust the import namespace:

```bash
cp apps/web/src/components/home/app-launcher.tsx template/web/src/components/shell/app-launcher.tsx
```
Keep its logic; `TEMPLATE_URL` default stays `http://localhost:3100/template/dashboard` (the catalog).

- [ ] **Step 2: Mount it** in the AppShell brand area (replace the static `</>` brand mark with `<AppLauncher />`, keeping the wordmark a link).

- [ ] **Step 3: Verify** — browser: clicking the `</>` mark opens the Template/Specs chooser; Template opens the full-screen iframe. No console errors.

- [ ] **Step 4: Commit**

```bash
git add template/web/src/components/shell/app-launcher.tsx template/web/src/components/shell/app-shell.tsx
git commit -m "feat(template): launcher lives in the chassis shell"
```

### Task 4: Admin/Users built-in + its nav section (chassis content)

**Files:**
- Create: `template/web/src/components/admin/users-table.tsx` (from `components/home/users-table.tsx`)
- Create: `template/web/src/components/admin/admin.nav.ts`
- Create: `template/web/src/app/(app)/layout.tsx`, `template/web/src/app/(app)/admin/users/page.tsx`

**Interfaces — Produces:** `ADMIN_SECTION: NavSection` (Users, roles `['ADMIN']`), a route at `/(app)/admin/users`.

- [ ] **Step 1:** Copy the DataTable-based users table to `components/admin/users-table.tsx` (it fetches `GET /users`; unchanged).

- [ ] **Step 2:** Create `components/admin/admin.nav.ts`:

```ts
import { Users } from 'lucide-react';
import type { NavSection } from '@/config/nav.types';

export const ADMIN_SECTION: NavSection = {
  id: 'admin', label: 'Admin', icon: Users,
  items: [{ id: 'users', label: 'Users', icon: Users, path: '/admin/users', roles: ['ADMIN'] }],
};
```

- [ ] **Step 3:** Create `app/(app)/layout.tsx` wrapping children in `AuthProvider` + `AuthGuard` + `<AppShell>` (mirror the template's existing `/template/layout.tsx` shell wiring, but gated). Create `app/(app)/admin/users/page.tsx` rendering `<UsersTable/>`.

- [ ] **Step 4: Verify** — `curl` `http://localhost:3100/admin/users` → `200`; logged-in admin sees the Users table under the rich shell. (This route coexists with the template's `/template/*` catalog.)

- [ ] **Step 5: Commit**

```bash
git add template/web/src/components/admin template/web/src/app/\(app\)
git commit -m "feat(template): admin Users built-in under the (app) chassis frame"
```

---

## Phase 2 — Template: consolidate eCommerce into a module

Goal: gather every eCommerce file under an `ecommerce/` namespace, wrap the backend in `EcommerceModule`, register its nav section + cart header action, move its identity back-relation out of `auth.prisma`, and write `template/modules/ecommerce.md`. Template still runs.

### Task 5: Backend — wrap eCommerce in `EcommerceModule`

**Files:**
- Create: `template/api/src/ecommerce/ecommerce.module.ts`
- Move: `template/api/src/{products,orders,customers}/` → `template/api/src/ecommerce/{products,orders,customers}/`
- Modify: `template/api/src/app.module.ts`

- [ ] **Step 1:** `git mv` the three controller folders under `src/ecommerce/` and fix their relative imports (`../prisma/...` → `../../prisma/...`, `../common/...` → `../../common/...`).

- [ ] **Step 2:** Create `ecommerce.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { ProductsController } from './products/products.controller';
import { OrdersController } from './orders/orders.controller';
import { CustomersController } from './customers/customers.controller';

@Module({ controllers: [ProductsController, OrdersController, CustomersController] })
export class EcommerceModule {}
```

- [ ] **Step 3:** In `app.module.ts` remove the three controller imports/entries and add `imports: [..., EcommerceModule]`.

- [ ] **Step 4: Verify** — `bun --cwd template/api build`; restart api; `curl -s -o /dev/null -w '%{http_code}' http://localhost:3101/apis/v1/products` → `200`.

- [ ] **Step 5: Commit**

```bash
git add template/api/src
git commit -m "refactor(template): wrap eCommerce controllers in EcommerceModule"
```

### Task 6: Backend — move the identity back-relation into the pin

**Files:**
- Modify: `template/api/prisma/schema/auth.prisma` (remove `customer Customer?`)
- Modify: `template/api/prisma/schema/ecommerce.prisma` (add a header comment documenting the pin)

- [ ] **Step 1:** Delete the `customer Customer?` line from the `User` model in `auth.prisma`. This will make the schema invalid on its own — the back-relation now belongs to the eCommerce install (recorded in `ecommerce.md`).
- [ ] **Step 2:** Because template must still run with eCommerce present, keep the back-relation applied in the *template's* running schema by re-adding it — BUT record it as the pin. Concretely: leave `auth.prisma` clean, and in `ecommerce.prisma` add a comment block with the exact snippet to paste into `User`. For the template to validate, the snippet is applied in template's `auth.prisma` too (template = auth + eCommerce installed). Net: template keeps the line, `ecommerce.md` documents it as the pin, `apps/` chassis ships without it.

*(Rationale: the clean, decoupled `auth.prisma` is what the chassis skeleton copies; the template — which has eCommerce installed — keeps the pin applied. `ecommerce.md`'s identity-pin step is the single source of truth for the snippet.)*

- [ ] **Step 3: Verify** — `bunx --cwd template/api prisma validate` → valid.
- [ ] **Step 4: Commit**

```bash
git add template/api/prisma/schema
git commit -m "refactor(template): document the eCommerce identity pin (User back-relation)"
```

### Task 7: Frontend — consolidate eCommerce under one namespace

**Files (moves):**
- `app/template/apps/products/*`, `app/template/apps/orders/*`, `app/template/apps/customers/*`, `app/template/apps/cart/*`, `app/template/dashboards/ecommerce/*` → `app/(app)/ecommerce/{products,orders,customers,cart,dashboard}/`
- `components/basket/*`, `components/shell/cart-sheet.tsx` → `components/ecommerce/`
- `lib/services/ecommerce.service.ts` → `components/ecommerce/ecommerce.service.ts`
- `lib/stores/cart.store.ts`, `lib/stores/basket.store.ts`, `lib/plugins/basket-plugin.ts` → `components/ecommerce/`
- The per-page components (`product-detail-sheet.tsx`, `order.columns.tsx`, `order-detail-sheet.tsx`, `order-status.ts`, `customer.columns.tsx`, `customer-detail-sheet.tsx`) → `components/ecommerce/`

- [ ] **Step 1:** `git mv` the files to the namespaced locations above.
- [ ] **Step 2:** Fix imports: update every moved file's imports to the new paths; update route `page.tsx` imports to `@/components/ecommerce/*`; ensure NO import reaches a sibling module (dependency rule). Update internal route links (e.g. `/template/apps/products` → `/ecommerce/products`).
- [ ] **Step 3:** Update the template's own `menu.config.ts` eCommerce section paths to the new `/ecommerce/*` routes so the catalog nav still works.
- [ ] **Step 4: Verify** — `curl` each: `/ecommerce/products`, `/ecommerce/orders`, `/ecommerce/customers`, `/ecommerce/cart`, `/ecommerce/dashboard` → `200`; browser: pages render with data from `:3101`; no console errors; `bunx tsc --noEmit` clean.
- [ ] **Step 5: Commit**

```bash
git add -A template/web
git commit -m "refactor(template): consolidate eCommerce under the ecommerce/ namespace"
```

### Task 8: Frontend — eCommerce nav section + cart header action

**Files:**
- Create: `components/ecommerce/ecommerce.nav.ts`
- Create: `components/ecommerce/cart-action.tsx` (the header cart button → opens the module's cart sheet)

- [ ] **Step 1:** `ecommerce.nav.ts` exports the section:

```ts
import { ShoppingCart, Package, ClipboardList, ShoppingBag, Users, Store } from 'lucide-react';
import type { NavSection } from '@/config/nav.types';

export const ecommerceNav: NavSection = {
  id: 'ecommerce', label: 'eCommerce', icon: Store,
  items: [
    { id: 'ecomm-dashboard', label: 'Dashboard', icon: ShoppingCart, path: '/ecommerce/dashboard', roles: ['ADMIN','USER'] },
    { id: 'products', label: 'Products', icon: Package, path: '/ecommerce/products', roles: ['ADMIN','USER'] },
    { id: 'orders', label: 'Orders', icon: ClipboardList, path: '/ecommerce/orders', roles: ['ADMIN','USER'] },
    { id: 'cart', label: 'Cart', icon: ShoppingBag, path: '/ecommerce/cart', roles: ['ADMIN','USER'] },
    { id: 'customers', label: 'Customers', icon: Users, path: '/ecommerce/customers', roles: ['ADMIN'] },
  ],
};
```

- [ ] **Step 2:** `cart-action.tsx` = the header cart button (wraps the moved cart sheet). This is what the eCommerce install registers into `headerActions`.

- [ ] **Step 3:** In the template (which has eCommerce installed), register both: append `ecommerceNav` to `moduleNav` and `CartAction` to `headerActions` in `modules.registry.ts`. *(Template already showed these via `menu.config`; this makes them registry-driven and proves the pins.)*

- [ ] **Step 4: Verify** — template sidebar shows the eCommerce section; header shows the cart button; cart opens; all pages work.

- [ ] **Step 5: Commit**

```bash
git add template/web/src/components/ecommerce template/web/src/config/modules.registry.ts
git commit -m "feat(template): eCommerce nav section + cart header action (registry-driven)"
```

### Task 9: Write the INTEGRATION docs

**Files:**
- Create: `template/modules/chassis.md`
- Create: `template/modules/ecommerce.md`

- [ ] **Step 1:** `chassis.md` — **Copy** (exact file/dir list for the skeleton: base app config, providers, `components/{ui,data-table,shell,admin,auth,theme}`, `hooks`, `lib/{utils,services/{api-client,base.service,auth.service,auth.types}}`, `config/{nav.types,fonts,theme-presets}`, `app/(app)/layout.tsx` + `admin/users`, `(auth)/login`, `app/layout.tsx`, `globals.css`; api: `src/{auth,common,prisma,health,main,app.module}` (auth-only), `prisma/schema/{schema,auth}.prisma`, `prisma.config.ts`, `seed.ts` users-only). **Create-fresh** (full contents in the doc): the empty `modules.registry.ts` (only `ADMIN_SECTION`), auth-only `app.module.ts`, clean `auth.prisma`, users-only `seed.ts`, `.env` files, root `package.json` scripts/workspaces. **Pins:** none (chassis is the host). **Verify/Remove.**

- [ ] **Step 2:** `ecommerce.md` — **Copy** (source→dest for the `ecommerce/` frontend namespace + `api/src/ecommerce` + `prisma/schema/ecommerce.prisma`). **Connect pins:** (1) Identity — paste the `customer Customer?` back-relation snippet into `User` in `apps/api/prisma/schema/auth.prisma`; (2) API — `imports: [EcommerceModule]` in `app.module.ts`; (3) Nav — append `ecommerceNav` + `CartAction` in `apps/web/src/config/modules.registry.ts`. **Migrate:** `prisma:generate && prisma:push && prisma:seed`. **Verify:** pages render, data from `app_db`. **Remove:** delete the `ecommerce/` dirs + `ecommerce.prisma`, revert the 3 pin edits, `prisma db push` (drops tables), prune non-demo users.

- [ ] **Step 3: Verify** — both docs list real, existing source paths (spot-check a few with `ls`).

- [ ] **Step 4: Commit**

```bash
git add template/modules
git commit -m "docs(template): chassis + eCommerce INTEGRATION checklists"
```

---

## Phase 3 — Assemble `apps/` from `template/` (ground zero)

Goal: delete `apps/`, copy the chassis in and run it, then install eCommerce by following `ecommerce.md`, then prove removal.

### Task 10: Delete `apps/` and copy the chassis skeleton in

**Files:** deletes `apps/`; creates `apps/{web,api}` from the chassis manifest.

- [ ] **Step 1:** `rm -rf apps/web apps/api` (recoverable via git; we're on `codegen`).
- [ ] **Step 2:** Following `template/modules/chassis.md`: `rsync` the copy-list files from `template/{web,api}` → `apps/{web,api}`; then create the fresh wiring files (empty registry, auth-only `app.module`, clean `auth.prisma`, users-only `seed`, `.env`s). Point `apps/web` env → `:3001`; `apps/api` env → `app_db` + `:3001`.
- [ ] **Step 3:** `bun install` (workspace); `bun --cwd apps/api prisma:generate`.
- [ ] **Step 4: Verify** — `bun run dev`; `curl` `:3000/login` → `200`, `:3000/app/admin/users` (or the chassis home) → `200`; `:3001/apis/v1/health` → `200`; login as admin → the rich shell renders with ONLY the Admin/Users section (empty registry otherwise); `:3001/apis/v1/products` → `404` (no eCommerce yet).
- [ ] **Step 5: Commit**

```bash
git add -A apps
git commit -m "feat(apps): rebuild from chassis skeleton (auth + shell, no modules)"
```

### Task 11: Install eCommerce into `apps/` (the drill)

**Files:** creates the `ecommerce/` namespace in `apps/{web,api}`; modifies 3 pin files.

- [ ] **Step 1:** Following `template/modules/ecommerce.md` **Copy** section, `rsync` the eCommerce slice from `template/` → `apps/`.
- [ ] **Step 2:** Connect the **3 pins**: identity back-relation in `apps/api/prisma/schema/auth.prisma`; `imports: [EcommerceModule]` in `apps/api/src/app.module.ts`; append `ecommerceNav` + `CartAction` in `apps/web/src/config/modules.registry.ts`.
- [ ] **Step 3:** `bun --cwd apps/api prisma:generate && prisma:push && prisma:seed`.
- [ ] **Step 4: Verify (acceptance)** — `:3001/apis/v1/products` → `200` (12); browser at `:3000`: eCommerce section appears in the sidebar, cart button in the header, `/app/ecommerce/{products,orders,customers,cart,dashboard}` all render with data from `app_db`; order/customer detail sheets work; no console errors. Confirm the whole install was **copy + 3 pins + migrate**.
- [ ] **Step 5: Commit**

```bash
git add -A apps
git commit -m "feat(apps): install eCommerce module (copy + identity/API/nav pins + migrate)"
```

### Task 12: Prove Remove (reversibility)

- [ ] **Step 1:** Follow `ecommerce.md` **Remove**: delete `apps/**/ecommerce/*` + `ecommerce.prisma`, revert the 3 pin edits, `prisma db push` (drops eCommerce tables), prune non-demo users.
- [ ] **Step 2: Verify** — `apps/` is back to chassis-only: `:3000` runs, Admin/Users works, `:3001/apis/v1/products` → `404`, `app_db` = `User`+`RefreshToken`, no dangling imports (`tsc --noEmit` clean).
- [ ] **Step 3:** Restore eCommerce (re-run Task 11) so the working tree ends installed. Commit the final installed state.

```bash
git add -A apps
git commit -m "chore(apps): verify eCommerce uninstall is clean; reinstall"
```

---

## Self-Review

- **Spec coverage:** chassis (module zero) → Phase 1 + Task 10; nav registry → Task 1–2; launcher relocation → Task 3; Users built-in → Task 4; eCommerce module (namespace, EcommerceModule, nav, module-owned service/store) → Phase 2; tight-FK identity pin decouple → Task 6; INTEGRATION.md → Task 9; delete-and-rebuild apps → Task 10; install → Task 11; reversible remove → Task 12; lifecycle (iterate/add-another) → enabled by the contract, no build. ✔ all covered.
- **No TDD:** intentional — CLAUDE.md forbids it; every task verifies by running (build/curl/browser/prisma). ✔
- **Type consistency:** `NavSection`/`NavItem`/`getSectionsForRoles`/`moduleNav`/`headerActions`/`ecommerceNav`/`ADMIN_SECTION`/`EcommerceModule` used consistently across tasks. ✔
- **Known finalize-at-execution spots (not placeholders):** exact relative-import fixups (Tasks 5, 7) and the precise chassis copy-list (Task 9/10) are enumerated by path but finalized against live files during execution — inherent to consolidating an existing monolith.
