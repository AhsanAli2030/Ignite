# Nested writes and computed fields

**Date:** 2026-08-03
**Status:** approved (design)
**Touches:** `tools/modctl/src/gen/def.ts`, `tools/modctl/src/gen/emit/api.ts`, `tools/modctl/src/gen/emit/scaffold.ts`, `tools/modctl/src/commands/doctor.ts`, `template/modules/amazonstore.def.ts` + `.defaults/`

## Problem

A generated module can model a header-and-lines shape but cannot write one.

`amazonstore` declares `Order` and `OrderItem`, and `OrderItem` already carries `order` + `variant` relations. But `Order.create` writes scalars and FKs only, and `OrderItem` has its own endpoint. Placing a three-line order is four requests with no transaction — and a half-written order if the third fails. Every catalog module has this shape: invoice + items, RFQ + quotes, delivery order + items.

Worse, the money is wrong. `lineTotalCents` and `totalCents` are authored **input** fields, so the client posts its own totals. That is not a modelling wart; it is a trust boundary with nothing on it.

And there is nowhere to put the arithmetic. The API-side seams file exists but its own header states *"Nothing generated here imports from this file yet"* — no generated call site exists to hang a computation on.

## Not a problem (corrected)

**Many-to-many was wrongly listed as a blocker.** `OrderItem` is an explicit join entity — two relations plus payload — and it generates correctly today. Implicit m2m would be sugar over a pattern that already works, and the explicit form is strictly more capable since it can carry `position`/`addedAt`. Dropped from scope.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Computed storage | A real column, recomputed on every write | Keeps `?sort=totalCents` and `/summary`'s `sum.totalCents` working. Delivery's revenue KPI is literally that; the previous phase existed to make it honest. |
| Computation lives in | An `[owned]` seam function | Same refusal that shaped `/summary`: no expression language. Matches workflow guards and label seams. |
| Child endpoints | `childWrites` per entity, default `'nested-only'` | The safe setting is the default; opting out is deliberate. |
| Update semantics | Replace-all children | Diffing is a separate feature and ecommerce does not need it. |
| Line-items form | **Out of scope**, via `ui-prototyping` next | UI-bearing; `CLAUDE.md` requires a UI Contract first. |

## Non-goals

- No implicit many-to-many.
- No child diffing on update (replace-all only).
- No expression language for computed values.
- No `file`/`image` field type — its own spec.
- No line-items form control. This spec ends at the API.

---

## 1. Vocabulary

`EntityDef` gains two optional keys:

```ts
children?: (string | {
  entity: string;
  via?: string;
  as?: string;
  childWrites?: 'nested-only' | 'independent';
})[];
computed?: string[];
```

Authored:

```ts
{ model: 'Order',     children: [{ entity: 'OrderItem', as: 'items' }], computed: ['totalCents'] }
{ model: 'OrderItem', computed: ['lineTotalCents'] }
```

**Derivations**
- `via` — the child's single `relation` field whose target is this model. Zero or two or more such relations is a generate-time **error**, never a guess.
- `as` — camelCase plural of the child model (`OrderItem` → `orderItems`). `as: 'items'` is the nicer override. Predictable beats clever.
- `childWrites` — defaults to `'nested-only'`.

## 2. Computed fields

A computed field stays an ordinary Prisma column. What changes is who may write it:

- **stripped from `<Model>Create` and `<Model>Update`** — the client cannot post it;
- filled by the service from a seam call;
- `validateDef` errors if it appears in `ui.form`, since nothing could fill it.

### Seam contract

Two shapes, by whether the entity has children:

```ts
// leaf: pure function of the row's own input
export function computeOrderItemLineTotalCents(dto: OrderItemCreateNested): number

// parent: input plus its already-resolved children
export function computeOrderTotalCents(dto: OrderCreateDto, items: OrderItemResolved[]): number
```

`<Child>Resolved` is emitted alongside the schemas: `<Child>CreateNested` plus that child's own computed fields, so a parent aggregating `lineTotalCents` is reading a value the type system guarantees is present.

Stubs follow the existing convention exactly — `// TODO(seam): <intent>` and `throw new Error('unimplemented: <name>')`. **An unwritten money computation must fail loudly, never silently write `0`.** `doctor` treats compute seams like every other seam: a module is shippable only once its `.defaults/` ship implementations.

## 3. Schemas

- `<Child>CreateNested` — `<Child>Create` minus the `via` FK (the parent supplies it) and minus the child's computed fields.
- `<Parent>Create` gains `<as>: z.array(<Child>CreateNested).optional()`.

**Why optional, and this is deliberate:** a required array would break every generated parent form, which does not yet send one — the known "`ui.form` must cover required fields" failure. Optional means the existing form keeps compiling and the entity stays shippable while the editor is designed separately. Absent means "no children"; a domain that requires lines enforces it in a compute seam or workflow guard. When the line-items editor lands it simply starts sending the key.

`<Parent>Update` is `<Parent>Create.partial()` as today, which gives a clean rule: **`items` absent leaves children untouched; `items` present replaces them all.**

## 4. Service

```ts
async create(dto: OrderCreateDto, userId: string): Promise<OrderDto> {
  return this.prisma.$transaction(async (tx) => {
    const items = (dto.items ?? []).map((i) => ({ ...i, lineTotalCents: computeOrderItemLineTotalCents(i) }));
    return tx.order.create({
      data: {
        …scalars,
        totalCents: computeOrderTotalCents(dto, items),
        createdById: userId,
        items: { create: items },
      },
      include: …,
    });
  });
}
```

`update`, in one transaction:
1. if `dto.items` present → `deleteMany({ where: { orderId: id } })`, resolve and create the new set;
2. otherwise load the existing children — **the parent's computed values must be recomputed even when only its own scalars changed** (a shipping-fee edit moves `totalCents`);
3. recompute the parent's computed fields and update.

`delete` is unchanged; the child's existing `onDelete: Cascade` already covers it.

## 5. Endpoints

`childWrites: 'nested-only'` (default) removes the child's `create`/`update`/`delete` routes and keeps `list`/`detail`. A line is writable only through its parent, so the parent's total can never disagree with its lines — the invariant holds by construction rather than by everyone remembering.

If a def declares `api.create` on a `nested-only` child, that is an **error**, not a silent drop: *"OrderItem declares api.create but is a nested-only child of Order — remove it, or set childWrites:'independent'."*

`childWrites: 'independent'` keeps the child exactly as it is today.

> ⚠️ **Recorded concern, not re-argued.** `'independent'` combined with a parent computed field that aggregates that child is the silent-drift case: a line written directly leaves the parent's stored total stale. The knob is per the decision; the generator emits a **warning on every generate** for that specific combination through the existing `warnings` channel. Visible, not blocking.

## 6. Validation (all fail-closed at generate time)

1. `children[].entity` is a model of this def.
2. `via` resolves to exactly one relation from child to parent.
3. A child is claimed by at most one parent.
4. `computed[]` names real fields of the entity.
5. A computed field does not appear in `ui.form`.
6. A `nested-only` child declares no write ops.
7. **No entity outside the parent holds a relation to a `nested-only` child.** Replace-all update destroys and recreates child rows, so their ids are not stable; an outside FK would be broken by a routine parent edit. (Verified safe for `amazonstore` — nothing references `OrderItem`.)
8. Warning, not error: `childWrites: 'independent'` on a child whose parent has a computed field aggregating it (the drift case in §5).

## 7. Rollout

`amazonstore` is the pilot — it already has `Order`/`OrderItem` with the exact money fields. Its `.defaults/` gain the two compute seams. No other module changes; `children`/`computed` are optional, so every existing def generates byte-identically except where authored.

## Verification

Per `CLAUDE.md`, no test suite — verified against real seeded data, sequentially (gen-projects share one Prisma client):

```
bun run module:gen amazonstore --root=gen-projects/shop
bun run project:sync shop --force
bun --cwd gen-projects/shop/api prisma:generate && prisma:push && prisma:seed
bunx tsc --noEmit          # api and web
bun run module:doctor amazonstore
```

Then against the running API:

- `POST /amazonstore/orders` with two `items` returns one order with both lines, and `totalCents` equals what the seam computes — **not** anything the request supplied.
- Posting `totalCents` in the body has no effect (stripped by zod).
- `PATCH` with a different `items` array replaces the lines and moves `totalCents`.
- `PATCH` **without** `items` still recomputes `totalCents` after a `shippingCents` change.
- `POST /amazonstore/order-items` is `404` (nested-only), while `GET /amazonstore/order-items` still lists.
- A failing line rolls the whole order back — no orphaned parent.
- `?sort=totalCents:desc` and `/amazonstore/orders/summary`'s `sum.totalCents` reflect computed values.

## Follow-on (not this spec)

1. ~~**Line-items editor**~~ — done; see the UI Contract below.
2. **`file`/`image` field type** — independent; storage adapter, upload endpoint, image control.

---

## UI Contract: line-items editor

UI approved: pending user review (prototyped 2026-08-03 against the real API in `gen-projects/shop`)

| Screen | Route | Key components |
|--------|-------|----------------|
| Order create/edit dialog | `/(app)/amazonstore/order` (dialog) | `OrderForm` → `LineItemsField` → per-row `FormField` (`Combobox`, `Input`, `MoneyInput`, `Select`) |

### Component

`LineItemsField` (`components/form/line-items-field.tsx`, the `forms` shared lib) owns the repeater — add, remove, empty state, row figure. The **per-row fields come from the generator** via `renderRow(index)`, because only it knows a child's field types. Same split as the view blocks: reviewed `.tsx` owns the shape, generated code owns the field wiring.

Props: `control`, `name`, `label`, `addLabel`, `emptyMessage`, `newRow`, `rowTotal?`, `formatTotal?`, `renderRow`.

### Money on screen

The row figure is `rowTotal`'s fields multiplied — arithmetic on values the user just typed, and **declared in the def, never guessed**:

```ts
children: [{ entity: 'OrderItem', as: 'items', rowTotal: ['quantity', 'unitPriceCents'] }]
```

It is deliberately **not** the record's `lineTotalCents`, and there is **no order-level total in the form**, because those come from server seams that may apply tax, tiers or discounts the browser cannot see. The block carries the line "Totals are calculated on save."

Verified live: 4 × $12.25 → **$49.00**, 2 × $8.00 → **$16.00**, updating as typed.

### Data contracts

The real API must satisfy — and, as of this branch, does:

| Need | Endpoint | Shape |
|---|---|---|
| Submit lines with the parent | `POST /amazonstore/orders` | `OrderCreate` with `items?: OrderItemCreateNested[]`; `totalCents` absent (stripped) |
| Replace lines | `PATCH /amazonstore/orders/:id` | `items` present replaces all; absent leaves them untouched |
| **Prefill on edit** | `GET /amazonstore/orders/:id` **and** the list | response includes `items: OrderItem[]` |
| Row relation options | `GET /amazonstore/product-variants` | via `useProductVariantOptions` |

> ⚠️ The prefill row is not optional. `useFieldArray` submits the array it holds, and the parent's write is replace-all — so a form that opened with an empty array would **delete every stored line on save**. The parent's reads were extended to include its children specifically to close that.

### Known rough edge

The generated label for `unitPriceCents` reads "Unit Price Cents" beside a `$`-prefixed money input. Pre-existing `label()` behaviour for `*Cents` fields across every generated form, not introduced here.
