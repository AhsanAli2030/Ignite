# Storefront surface

**Date:** 2026-08-04
**Status:** approved (design)
**Scope:** the public half — catalog, product detail, cart, checkout. Customer accounts are the follow-on spec.
**Touches:** `tools/modctl/src/gen/{def,workflow,fields}.ts`, `emit/{api,web}.ts`, `template/web/src/components/shop/`, `template/modules/amazonstore.*`

## Problem

Everything generated so far is the operator's half. Every route lives under `(app)` behind `AuthGuard`; `@Public()` exists only on the API side and no generated route uses it. A generated app has a back office and no shop front.

That is not a missing screen. It is a missing *surface*: anonymous reads, a cart, and a write path that a stranger may call — none of which the current vocabulary can express.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Where it lives | A third route group, `(shop)` | `(app)` holds the guard; `(auth)` is already ungated. A sibling group is public by construction — no new auth machinery. |
| How it is described | **Role mapping**, not block vocabulary | catalog → detail → cart → checkout is one canonical shape. Declaring which entities *play* those roles beats inventing a compositional vocabulary for an arrangement that never varies. |
| Cart | Client-side, `{ variantId, qty }` only | A cart carrying prices is the client-posts-money hole we closed deliberately. |
| Checkout | A dedicated public endpoint | Making `Order.create` public would let a stranger POST arbitrary orders with arbitrary fields. |
| Public reads | `ui.public` projection | `ui.list` controls table columns, not the response. Without a projection, publishing an entity publishes every column it will ever have. |
| Shopper identity | `Customer` linked 1:1 to `User`, role `CUSTOMER` | One login, one session, one cookie. `identityPins` already wires an entity to the chassis `User`. |

## Non-goals (this spec)

- Registration, login, order history, saved addresses — the **customer accounts** spec.
- Payment capture. Checkout places an order; taking money is a separate integration.
- Search relevance, facets, recommendations. The catalog uses the `?q` already built.
- Inventory reservation. Stock is displayed, not held.

---

## 1. The declaration

A new top-level key in `<name>.workflow.json`, beside `views`:

```json
"storefront": {
  "product":  { "entity": "Product", "title": "title", "slug": "slug",
                "image": "image", "category": "category" },
  "variant":  { "entity": "ProductVariant", "price": "priceCents", "stock": "stock",
                "label": "variantName" },
  "checkout": { "order": "Order", "line": "OrderItem",
                "quantity": "quantity", "unitPrice": "unitPriceCents" }
}
```

It names which entities and fields play the shop's roles. Nothing here is guessed: `validateWorkflowDoc` errors if an entity is not a model of the def, if a named field is not a field of that entity, or if a field's type is wrong for its role (`price` must be `money`, `image` must be `image`, `stock` must be `int`).

## 2. Route group and shell

`web/src/app/(shop)/` — layout with a public navbar, cart button and footer; no `AuthProvider`, no `AuthGuard`. Generated pages:

| Route | Page |
|---|---|
| `/` | catalog — grid, `?q` search, category filter |
| `/p/[slug]` | product detail — image, description, variant picker, add to cart |
| `/cart` | lines, quantities, remove, order summary |
| `/checkout` | contact + address, place order, confirmation |

Four reviewed `.tsx` page components in a `shop` shared lib, exactly the pattern the view blocks and `LineItemsField` follow: the generator picks and passes props; the design lives in files a person reads.

> ⚠️ The root route `/` currently redirects signed-in users to `/home`. A def with a storefront makes `/` the catalog, so that redirect becomes conditional — a staff member landing on the shop is correct, not a bug.

## 3. Public reads

`EntityDef.ui` gains `public?: string[]`. When present, the generator emits a second, `@Public()` controller at `/<module>/shop/<entities>` whose service `select`s exactly those fields and whose DTO is narrowed to match.

> ⚠️ **A field is private unless named.** The projection is a whitelist, never a blacklist — a column added later is invisible to the public surface until someone deliberately adds it. This is the whole point: `ui.list` exists for staff convenience and must not silently decide what strangers can read.

Only `product`, `variant` and the product's category need it. The admin endpoints are untouched.

## 4. Cart

`useCartStore` (zustand + localStorage) holds `{ variantId, qty }[]` and nothing else — no price, no title, no image. Every surface that shows a cart resolves the current rows from the public API by id.

Consequences, all intended: a price change is reflected immediately rather than honouring a stale one; a deleted variant disappears from the cart instead of checking out; and the client has nothing worth tampering with.

## 5. Checkout

`POST /<module>/shop/checkout`, `@Public()`:

```
{ contact: { email, name }, address: {...}, items: [{ variantId, quantity }] }
```

The generated controller resolves each variant, then creates the order through the **nested-write path already built** — one transaction, server-computed money. It never accepts a price, a total, or an order number from the caller.

A `Customer` is found by email or created. When the caller is a signed-in `CUSTOMER`, their own record is used and the body's contact is ignored.

## 6. Compute seams receive the transaction

**This changes the shipped nested-writes contract.** A compute seam is currently a pure function of the payload:

```ts
computeOrderItemLineTotalCents(dto: OrderItemCreateNestedDto): number
```

Checkout must derive `unitPriceCents` from the variant's *current* price, which no payload can be trusted for and no pure function can read. The signature gains the transaction client:

```ts
computeOrderItemUnitPriceCents(dto, tx): Promise<number>
computeOrderItemLineTotalCents(dto, tx): Promise<number>
computeOrderTotalCents(dto, items, tx): Promise<number>
```

Seams become `async` and receive the same `tx` the write runs in, so a price cannot move between being read and the order being created.

> ⚠️ This is a breaking change to every existing compute seam. `amazonstore`'s two shipped defaults are the only implementations today and are updated with it. The alternative — resolving prices in the checkout controller — puts the pricing rule in two places that can disagree, which is worse than one signature change.

## 7. Pilot

`amazonstore`. `Product`/`ProductVariant`/`Category` gain `ui.public`; `OrderItem.unitPriceCents` becomes computed from the variant; the def declares `storefront`. Everything else it needs — nested writes, computed money, product images, `?q` search, real pagination — already exists.

## Verification

Sequential, per the shared Prisma client. Beyond `tsc` and `doctor`:

1. `/` renders a catalog **signed out**, and `/p/<slug>` renders one product.
2. `GET /amazonstore/shop/products` returns **only** the `ui.public` fields — confirm a non-listed column is absent from the JSON, not merely hidden in the UI.
3. The admin `GET /amazonstore/products` still returns the full DTO for an ADMIN and 401s signed out.
4. Adding to the cart, reloading the browser, and checking out places one order with correct lines.
5. `totalCents` and every `unitPriceCents` match the database's current prices — **not** anything the request supplied; posting a price in the checkout body changes nothing.
6. Changing a variant's price between adding to cart and checking out charges the **new** price.
7. Checkout with a `variantId` that does not exist fails with a 4xx and leaves no partial order.
8. The placed order appears in the ADMIN back office with its lines.

## Follow-on

**Customer accounts** — registration, login as `CUSTOMER`, order history, saved addresses. Its own spec, layered on this one: guest checkout upgrades to account checkout rather than being replaced.
