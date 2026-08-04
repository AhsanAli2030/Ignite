# Storefront Surface Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate the public half of a shop — catalog, product detail, cart and checkout — from a role mapping the def declares, with anonymous reads narrowed by a whitelist and every price resolved server-side.

**Architecture:** A `storefront` block in `<name>.workflow.json` names which entities play product/variant/order/line. From it the generator emits an ungated `(shop)` route group, a narrowed `@Public()` read controller per published entity, and one checkout endpoint that reuses the nested-write path already built. Pages are reviewed `.tsx` in a `shop` shared lib.

**Tech Stack:** NestJS + Prisma, Next app router, zustand, react-hook-form, zod.

**Spec:** `docs/superpowers/specs/2026-08-04-storefront-surface-design.md`

## Global Constraints

- **No tests.** Per `CLAUDE.md`. Verification is `module:gen --check`, `tsc --noEmit`, `module:doctor`, and curl/browser against seeded data.
- **Additive only.** A def declaring no `storefront` and no `ui.public` must generate byte-identically — verify **0 files written** into an existing gen-project.
- **`ui.public` is a whitelist.** A field is private unless named. Never derive it from `ui.list`.
- **The cart holds `{ variantId, qty }` only.** No price, no title, no image — ever.
- **Checkout accepts no money.** No price, total, or order number from the caller; the server resolves every figure.
- **Public writes go through the checkout endpoint only.** `Order.create` is never made public.
- **Compute seams become `async` and take `tx`.** Breaking change; `amazonstore`'s defaults are updated with it.
- Verify sequentially — gen-projects share one Prisma client.

---

### Task 1: The `storefront` declaration

**Files:** `tools/modctl/src/gen/workflow.ts`

**Produces:** `StorefrontDef`/`Storefront` types, `StorefrontSchema`, validation, and `WorkflowDoc.storefront`. `normalizePresentation` returns it alongside `ui`/`views`.

- [ ] **Step 1: Type and schema**

```ts
export interface StorefrontDef {
  product: { entity: string; title: string; slug: string; image?: string; category?: string; description?: string };
  variant: { entity: string; price: string; stock?: string; label?: string };
  checkout: { order: string; line: string; quantity: string; unitPrice: string };
}
```

zod mirror with `z.strictObject`, all three sub-objects required.

- [ ] **Step 2: Validate against the def — fail closed**

Every `entity` must be a model of the def; every named field must be a field of *that* entity; and the type must suit the role: `price`/`unitPrice` → `money`, `stock`/`quantity` → `int`, `image` → `image`, `title`/`slug`/`label` → `string`. A wrong type here produces a shop that renders a price as a date, so it is an error, not a warning.

Also: the `variant` entity must hold a relation to the `product` entity, and the `line` entity must be a declared child of the `order` entity (`children`) — the checkout writes through that path, so its absence is a generate-time error with that exact wording.

- [ ] **Step 3: Verify + commit**

```bash
for p in shop:amazonstore clinic:clinic; do bun run module:gen ${p##*:} --root=gen-projects/${p%%:*} | tail -1; done
git commit -m "feat(gen): storefront role-mapping declaration"
```
Expected: `0 file(s) written` — nothing declares `storefront` yet.

---

### Task 2: `ui.public` and the narrowed read controller

**Files:** `tools/modctl/src/gen/def.ts`, `tools/modctl/src/gen/emit/api.ts`

**Produces:** `EntityDef.ui.public?: string[]`; per published entity a `@Public()` controller at `/<module>/shop/<entities>` with `list` + `detail`, and `<Model>PublicDto`.

- [ ] **Step 1: Vocabulary + validation**

Add `public?: string[]` to `ui`, mirror in zod, and extend the existing `(['list','form','search'] as const)` loop to include `'public'` so every name is checked against the entity's fields.

- [ ] **Step 2: The public DTO**

In the schema emitters, for an entity with `ui.public`:

```ts
export const ProductPublic = Product.pick({ id: true, title: true, slug: true, image: true, description: true });
export type ProductPublicDto = z.infer<typeof ProductPublic>;
```

Derived from the response schema by `pick`, so it cannot drift from the real shape.

- [ ] **Step 3: The controller and service**

A second controller class `<Model>PublicController` at `<module>/shop/<entities>`, `@Public()` on both routes, whose service methods `select` exactly the public fields plus `id`.

⚠️ **The `select` is what actually protects the data.** Narrowing only the DTO type would still ship every column over the wire — TypeScript is not a runtime filter.

Reuse the existing list machinery for `?q`, `?page`, `?limit` and the relation filter, so catalog search and pagination work without new code.

- [ ] **Step 4: Verify + commit**

```bash
bun run module:gen amazonstore --check   # still unchanged
git commit -m "feat(gen): ui.public projection and narrowed public read routes"
```

---

### Task 3: Compute seams receive the transaction

**Files:** `tools/modctl/src/gen/emit/{api,scaffold}.ts`, `template/modules/amazonstore.defaults/api/src/amazonstore/amazonstore.seams.ts`

**Breaking change**, taken deliberately (spec §6).

- [ ] **Step 1: New signature**

```ts
export async function computeOrderItemLineTotalCents(dto: OrderItemCreateNestedDto, tx: TxClient): Promise<number>
export async function computeOrderTotalCents(dto: OrderCreateDto, items: OrderItemResolved[], tx: TxClient): Promise<number>
```

`TxClient` is emitted into `common/storage.ts`'s sibling — put it in `common/tx.ts`:

```ts
import type { PrismaClient } from '@prisma/client';
export type TxClient = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;
```

- [ ] **Step 2: Call sites become awaited**

`renderChildResolve` maps rows with `await`, so it becomes a `for` loop (`Array.map` with `async` yields promises, which would silently store `[object Promise]`):

```ts
const items: OrderItemResolved[] = [];
for (const row of dto.items ?? []) {
  items.push({ ...row, lineTotalCents: await computeOrderItemLineTotalCents(row, tx) });
}
```

The parent's own computed fields likewise become `await computeOrderTotalCents(dto, items, tx)`.

⚠️ An entity with computed fields but **no** children previously had a non-transactional `create`. It now needs one, because the seam wants a `tx`. Wrap it.

- [ ] **Step 3: Scaffold stubs and update amazonstore's defaults**

Stub signature gains `tx: TxClient` and `async`/`Promise<T>`. `amazonstore`'s two defaults become `async` and gain the parameter; their bodies are unchanged apart from that.

- [ ] **Step 4: Verify + commit**

```bash
bun run module:gen amazonstore --root=gen-projects/shop
bun --cwd gen-projects/shop/api prisma:generate && cd gen-projects/shop/api && bunx tsc --noEmit
git commit -m "feat(gen): compute seams are async and receive the write transaction"
```

---

### Task 4: Checkout

**Files:** `tools/modctl/src/gen/emit/api.ts`

**Produces:** `POST /<module>/shop/checkout`, `@Public()`.

- [ ] **Step 1: Emit the controller**

Body zod: `{ contact: { email, name }, address: {...}, items: [{ variantId, quantity }] }` — **no price field exists in the schema**, so one cannot be supplied.

- [ ] **Step 2: Emit the service**

In one transaction: resolve each variant (404 if missing, 4xx if inactive), find-or-create the `Customer` by email, then create the order through the existing nested-write path so money is computed exactly as it is for an admin-created order.

`unitPriceCents` becomes a computed field on the line entity, its seam reading the variant price via `tx` — which is what Task 3 exists for.

- [ ] **Step 3: Verify + commit**

```bash
bun run module:gen amazonstore --check
git commit -m "feat(gen): public checkout endpoint"
```

---

### Task 5: The shop shared lib and route group

**Files:** `template/shared/shop/shared.config.ts`, `template/web/src/components/shop/*`, `tools/modctl/src/gen/emit/web.ts`, `tools/modctl/src/gen/manifest.ts`

**Produces:** `useCartStore`, `ShopShell`, `ProductGrid`, `ProductDetail`, `CartPanel`, `CheckoutForm`; generated pages under `web/src/app/(shop)/`.

- [ ] **Step 1: The cart store**

```ts
interface CartLine { variantId: string; qty: number }
```
zustand + `persist`. Nothing else is stored. Actions: `add`, `setQty`, `remove`, `clear`.

- [ ] **Step 2: The page components**

Four reviewed `.tsx`, responsive, with loading and empty states. `ProductGrid` takes rows + a search value; `ProductDetail` takes a product with variants; `CartPanel` resolves its lines from the API by id; `CheckoutForm` posts to the checkout endpoint.

- [ ] **Step 3: Emit the routes**

`(shop)/layout.tsx` (no `AuthProvider`, no `AuthGuard`), `(shop)/page.tsx`, `(shop)/p/[slug]/page.tsx`, `(shop)/cart/page.tsx`, `(shop)/checkout/page.tsx`.

⚠️ The root `/` currently redirects a signed-in user to `/home`. With a storefront, `/` is the catalog and that redirect must become conditional — otherwise staff can never see the shop.

- [ ] **Step 4: Manifest**

`defToManifest` adds `'shop'` to `uses` when the doc declares `storefront`.

- [ ] **Step 5: Verify + commit**

```bash
bun run module:gen amazonstore --check
git commit -m "feat(shop): cart store, storefront components and public route group"
```

---

### Task 6: Pilot and prove it

**Files:** `template/modules/amazonstore.def.ts`, `template/modules/amazonstore.workflow.json`

- [ ] **Step 1: Declare it**

`ui.public` on `Product`, `ProductVariant`, `Category`; `OrderItem.computed` gains `unitPriceCents` (and it leaves `ui.form`); the `storefront` block per the spec.

- [ ] **Step 2: Regenerate, sync, push, type-check**

```bash
bun run module:gen amazonstore --root=gen-projects/shop
bun run project:sync shop --force
bun --cwd gen-projects/shop/api prisma:generate && bun --cwd gen-projects/shop/api prisma:push
cd gen-projects/shop/api && bunx tsc --noEmit && cd ../web && bunx tsc --noEmit
bun run module:doctor amazonstore
```

- [ ] **Step 3: Run the spec's eight checks**

Signed-out catalog and PDP render; the public JSON contains **only** `ui.public` fields; the admin route still returns the full DTO and 401s signed out; add-to-cart survives a reload and checks out; totals match the database, not the request; a price changed mid-session charges the new price; a bad `variantId` leaves no partial order; the order appears in the back office with its lines.

- [ ] **Step 4: Confirm the other 15 defs are untouched, then commit**

---

## Self-Review

**Spec coverage:** §1 → Task 1. §2 → Task 5. §3 → Task 2. §4 → Task 5 Step 1. §5 → Task 4. §6 → Task 3. §7–verification → Task 6.

**Known risks:**
- Task 3 is breaking and touches every existing compute seam; it lands before checkout depends on it so the tree is never half-migrated.
- The `select`-vs-DTO distinction in Task 2 Step 3 is the one place a mistake leaks data rather than breaking a build.
- `Array.map` with an async callback (Task 3 Step 2) stores promises silently — the loop is not stylistic.

**Type consistency:** `TxClient` (Task 3) is the type Task 4's seam signature uses. `<Model>PublicDto` (Task 2) is what Task 5's components consume. `CartLine` (Task 5) is `{ variantId, qty }`, matching the checkout body in Task 4.
