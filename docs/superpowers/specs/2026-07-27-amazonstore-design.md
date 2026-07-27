# Amazon Store module — design

**Date:** 2026-07-27
**Status:** approved
**Artifact:** `template/modules/amazonstore.def.ts` (a `ModuleDef` consumed by `modctl gen`/`install`)

## Purpose

A back-office store module: the data model an operator manages behind an
Amazon-style storefront — catalog, inventory, customers, orders, shipments,
reviews — as twelve generated CRUD slices.

## Scope

**In scope.** Twelve entities, each generating a Prisma model, a NestJS
controller/service/zod schema, and a Next list page + form, plus one nav
section, seam stubs, and seed fixtures.

**Explicitly out of scope.** Cart, checkout, payment capture, faceted search,
recommendations, buy-box, seller payouts, split fulfillment. A `ModuleDef`
projects a data model through a fixed field-type registry; it has no vocabulary
for behavior. Anything shopper-facing is hand-built on top of these tables,
the way `restaurant.seams.ts` holds hand-written logic — not generated.

This module is the foundation those flows would need: a cart writes into
`Order`/`OrderItem`, and search reads `Product`/`ProductVariant`.

## Generator constraints that shaped the model

Two limits were confirmed by reading the emitter, not assumed:

1. **One relation per model pair.** `backRelationFieldName()`
   (`tools/modctl/src/gen/emit/prisma.ts:108`) derives the back-relation array
   name from the *source model name alone*. Two relations from model A to model
   B emit the same back-relation field on B twice — invalid Prisma.
2. **No self-relations.** Same mechanism: `Category → Category` yields an
   ambiguous unnamed self-relation.

Consequences, both deliberate: categories are **flat** (no subcategory tree),
and `Order` cannot carry both a shipping and a billing address link.

A third constraint is structural: `validateDef` requires every relation target
to be present in `def.entities`, so relations cannot cross module boundaries.
This is why Amazon Store is one def rather than a catalog/sales pair — splitting it
would make `OrderItem → ProductVariant` and `ProductReview → Product`
impossible to express.

## Naming

Prisma shares one model namespace across all installed modules. Three intended
names are owned by other defs:

| Name | Owner | Decision |
|---|---|---|
| `Category`, `Product` | `ecommerce.def.ts` | **Reuse.** Both are store modules and would never be co-installed. |
| `OrderLine` | `restaurant.def.ts` | **Rename** to `OrderItem` — a restaurant could plausibly sit alongside a store. |
| `Review` | `airbnb.def.ts` | **Rename** to `ProductReview` — same reasoning. |

`ecommerce` and `amazonstore` are therefore mutually exclusive. The repo already
tolerates some overlap (`Invoice`, `Property`, `Booking` each appear in two
defs).

## Entities

### Catalog

- **Category** — `name`, `slug!unique`, `description?`, `displayOrder=0`, `isActive=true`
- **Brand** — `name!unique`, `slug!unique`, `logoUrl?`, `isActive=true`
- **Product** — `title`, `slug!unique`, `description?`, `bulletPoints?`,
  `status` (DRAFT/ACTIVE/ARCHIVED), `isFeatured=false`,
  → `category` (Restrict), → `brand` (SetNull)
- **ProductVariant** — `sku!unique`, `variantName`, `optionSize?`,
  `optionColor?`, `priceCents`, `compareAtPriceCents?`, `weightGrams?`,
  `stock=0`, `isDefault=false`, `isActive=true`, → `product` (Cascade)

`Product` is the parent listing; `ProductVariant` is the sellable unit that
orders reference. Option axes (`optionSize`, `optionColor`) are plain columns
rather than normalized `OptionType`/`OptionValue` tables — the normalized form
is more flexible but makes the generated CRUD forms tedious to use.

**No `averageRating` column.** It is derived from `ProductReview` and a stored
copy goes stale the moment a review lands. It is computed on read; see the
seam note under Wiring for why it cannot be a generated seam.

### Inventory

- **Warehouse** — `code!unique`, `name`, `city?`, `country?`, `isActive=true`
- **InventoryLevel** — `quantityOnHand=0`, `quantityReserved=0`,
  `reorderPoint=0`, → `variant` (Cascade), → `warehouse` (Cascade)

`ProductVariant.stock` remains the simple rollup; `InventoryLevel` is the
per-location breakdown. Keeping both means the two can disagree — reconciling
them is a `stockLabel` seam concern, not a schema one.

### Customers

- **Customer** — `firstName`, `lastName`, `email!unique`, `phone?`,
  `joinedAt` (date), `isMember=false`, `status` (ACTIVE/SUSPENDED/CLOSED)
- **Address** — `label` (HOME/WORK/OTHER), `recipient`, `line1`, `line2?`,
  `city`, `region?`, `postcode`, `country`, `isDefault=false`,
  → `customer` (Cascade)

`Customer` is **not** linked to the auth `User` — a def can only relate to
models inside its own def, and `User` lives in `auth.prisma`. Linking them
later means adding an `identity` pin by hand.

### Sales

- **Order** — `orderNumber!unique`, `placedAt` (datetime),
  `status` (PENDING/PAID/PACKING/SHIPPED/DELIVERED/CANCELLED/REFUNDED),
  `subtotalCents`, `shippingCents`, `taxCents`, `totalCents`, `currency='USD'`,
  `notes?`, → `customer` (Restrict)
- **OrderItem** — `quantity=1`, `unitPriceCents`, `lineTotalCents`,
  `status` (PENDING/FULFILLED/CANCELLED/RETURNED), → `order` (Cascade),
  → `variant` (Restrict)
- **ProductReview** — `rating` (int, 1–5, enforced in the seam not the schema),
  `title?`, `body?`, `isVerifiedPurchase=false`,
  `status` (PENDING/PUBLISHED/REJECTED), `helpfulVotes=0`,
  `submittedAt` (datetime),
  → `product` (Cascade), → `customer` (SetNull)
- **Shipment** — `trackingNumber!unique`, `carrier` (UPS/FEDEX/USPS/DHL/OTHER),
  `status` (LABEL_CREATED/IN_TRANSIT/OUT_FOR_DELIVERY/DELIVERED/EXCEPTION),
  `shippedAt?`, `deliveredAt?`, `shipToName`, `shipToLine1`, `shipToCity`,
  `shipToPostcode`, `shipToCountry`, → `order` (Cascade), → `warehouse` (SetNull)

**Address handling.** `Address` links to `Customer` only; `Order` carries no
address relation. The consequence is that an order alone cannot say where it
shipped. `Shipment`'s `shipTo*` snapshot columns close that gap and are the
correct place for it regardless — a shipment is the thing that physically goes
somewhere, and the destination must freeze at ship time.

**Price snapshots.** `OrderItem.unitPriceCents` and `lineTotalCents` are
recorded values, never lookups through `ProductVariant`. A price change must not
rewrite past order totals.

**Delete semantics.** `Cascade` where a child is meaningless without its parent
(variants and reviews under a product, items under an order, addresses under a
customer). `Restrict` where history must survive (an order's customer, an order
item's variant). `SetNull` where the link is informational (a product's brand, a
review's customer, a shipment's warehouse).

## Relation graph

Thirteen relations. Verified against both generator constraints: no model
relates twice to the same target, and there are no self-relations.

```
Product        → Category (Restrict), Brand (SetNull)
ProductVariant → Product (Cascade)
InventoryLevel → ProductVariant (Cascade), Warehouse (Cascade)
Address        → Customer (Cascade)
Order          → Customer (Restrict)
OrderItem      → Order (Cascade), ProductVariant (Restrict)
ProductReview  → Product (Cascade), Customer (SetNull)
Shipment       → Order (Cascade), Warehouse (SetNull)
```

Back-relations by target — every group has distinct source models, so the
emitted array names do not collide:

| Target | Back-relations from |
|---|---|
| `Product` | ProductVariant, ProductReview |
| `ProductVariant` | InventoryLevel, OrderItem |
| `Customer` | Address, Order, ProductReview |
| `Warehouse` | InventoryLevel, Shipment |
| `Order` | OrderItem, Shipment |
| `Category`, `Brand` | Product |

## Wiring

**Access.** `list` and `detail` at `ADMIN|USER` for the four catalog entities, so
a future storefront has a read seam without a schema change. Every other entity
and every write op is `ADMIN`. `public` is available if unauthenticated
browsing is wanted later; it is not used here because no storefront exists yet.

**Roles are a flat set, not a hierarchy.** `RolesGuard` tests
`roles.includes(user.role)`, so `@Roles('USER')` *excludes* an ADMIN. A route
meant for both must name both — hence `ADMIN|USER` rather than `USER`. The
pipe-separated form was added to the generator during implementation
(`emit/api.ts`'s `accessDecorator`); before that, `Access` could only carry one
role and every catalog route 403'd for admins.

**Nav.** One `Amazon Store` section, twelve items, ordered: Products, Variants,
Categories, Brands, Inventory, Warehouses, Orders, Order Items, Shipments,
Customers, Addresses, Reviews.

**Seams.** A seam is only wired if it is named `<field>Label` *and* `<field>`
appears in that entity's `ui.list` (`tools/modctl/src/gen/emit/web.ts:548`);
anything else is scaffolded but never called. So:

- `ProductVariant` — `priceCentsLabel`, `stockLabel`
- `Product`, `Order`, `OrderItem`, `ProductReview`, `Customer`, `Shipment` — `statusLabel`
  (one shared, structurally-typed function; every one of these has a `status` enum
  in its `ui.list`)

A seam returns `{ text, tone }`, where `tone` is a `Badge` variant — so the label
and its colour are independent. Tone is spent only where it carries information:
`destructive` for a dead end (cancelled, refunded, returned, rejected, exception,
suspended), `secondary` for inactive or in-progress, default for proceeding
normally. Prices are never coloured — every row has one, so a tone there would be
decoration.

A derived rating summary is **not** expressible as a seam (it names no column),
so `Product.averageRating` stays uncomputed in the generated UI; a hand-written
column would be needed.

**Seed.** `seed: true`. The generator scaffolds an owned stub containing
`// TODO: fixtures`; fixtures are written by hand afterward. Without them all
twelve pages render empty — the same gap that made the restaurant module look
broken on first install.

## Acceptance

1. `bun run module:doctor amazonstore` exits 0.
2. `bun run module:install amazonstore --dry` lists the expected files and pins.
3. After install, `prisma db push` succeeds and `prisma:seed` populates all
   twelve tables.
4. All twelve pages render real rows with correct relation labels and money
   formatting, with no console or server errors.
5. `bun run module:remove amazonstore` reverts the three pins byte-clean
   (`git diff` against the pre-install commit is empty) and drops the twelve
   tables.

## Open items

None.
