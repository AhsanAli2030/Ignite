# Nested Writes and Computed Fields Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a def declare a parent's child rows and its server-computed fields, so an order and its lines are written in one transaction and the money is calculated on the server rather than posted by the client.

**Architecture:** All changes are in the generator (`tools/modctl/src/gen/**`) plus the `amazonstore` pilot def and its shipped defaults. `children[]`/`computed[]` are optional, so every existing def must generate byte-identically until it opts in.

**Tech Stack:** NestJS + Prisma (MySQL), zod, TypeScript, ts-morph.

**Spec:** `docs/superpowers/specs/2026-08-03-nested-writes-and-computed-fields-design.md`

## Global Constraints

- **No tests.** Per `CLAUDE.md`: no TDD, no per-step tests. Verification is `module:gen --check`, `tsc --noEmit`, `module:doctor`, and curl against seeded data.
- **Additive only.** A def that declares neither `children` nor `computed` must produce byte-identical output. Verify with `module:gen <mod> --check` reporting 0 changes on an untouched module.
- **Fail closed at generate time.** Every rule in spec §6 is an error except rule 8, which is a warning on `result.warned`.
- **An unimplemented compute seam throws.** Never emit a stub that returns `0` — silently writing zero into a money column is the failure this whole spec exists to prevent.
- **The client can never post a computed field.** It is stripped from `<Model>Create` and `<Model>Update`.
- **`items` is optional on create.** A required array would break every generated parent form (the known "`ui.form` must cover required fields" failure).
- **Verify sequentially, never concurrently.** gen-projects share one Prisma client.
- Seam stubs follow the existing convention exactly: `// TODO(seam): <intent>` then `throw new Error('unimplemented: <name>')`.

---

### Task 1: Vocabulary and validation

**Files:**
- Modify: `tools/modctl/src/gen/def.ts` — `EntityDef`, `EntityDefSchema`, `validateDef`; new `normalizeChildren` + `collectDefWarnings`
- Modify: `tools/modctl/src/gen/gen.ts:168-170` — push def warnings onto `result.warned`

**Interfaces:**
- Produces:
  - `EntityDef.children?: (string | { entity: string; via?: string; as?: string; childWrites?: 'nested-only' | 'independent' })[]`
  - `EntityDef.computed?: string[]`
  - `export interface ChildDef { entity: string; via: string; viaFk: string; as: string; childWrites: 'nested-only' | 'independent' }`
  - `export function normalizeChildren(entity: EntityDef, def: ModuleDef): ChildDef[]`
  - `export function childrenOf(def: ModuleDef): Map<string, ChildDef[]>` — parent model → its children
  - `export function isNestedOnlyChild(model: string, def: ModuleDef): boolean`
  - `export function collectDefWarnings(def: ModuleDef): string[]`

- [ ] **Step 1: Add the two authoring keys**

```ts
  /** Child rows written through this entity — an order's lines. See the
   *  nested-writes spec; `via`/`as` are derived when omitted. */
  children?: (string | {
    entity: string;
    via?: string;
    as?: string;
    childWrites?: 'nested-only' | 'independent';
  })[];
  /** Fields the SERVER fills from a compute seam. They stay real columns but
   *  are stripped from Create/Update, so a client can never post them. */
  computed?: string[];
```

Mirror in `EntityDefSchema`:

```ts
  children: z
    .array(
      z.union([
        z.string().min(1),
        z.strictObject({
          entity: z.string().min(1),
          via: z.string().min(1).optional(),
          as: z.string().min(1).optional(),
          childWrites: z.enum(['nested-only', 'independent']).optional(),
        }),
      ]),
    )
    .min(1)
    .optional(),
  computed: z.array(z.string().min(1)).min(1).optional(),
```

- [ ] **Step 2: Write `normalizeChildren`**

`via` is the child's single relation field targeting the parent. Zero or several is an error — never a guess.

```ts
export interface ChildDef {
  entity: string;
  via: string;
  viaFk: string;
  as: string;
  childWrites: 'nested-only' | 'independent';
}

/** `OrderItem` -> `orderItems`. Predictable beats clever; `as` overrides. */
function defaultAs(model: string): string {
  const camel = model.charAt(0).toLowerCase() + model.slice(1);
  return camel.endsWith('s') ? `${camel}es` : `${camel}s`;
}

export function normalizeChildren(entity: EntityDef, def: ModuleDef): ChildDef[] {
  return (entity.children ?? []).map((raw) => {
    const c = typeof raw === 'string' ? { entity: raw } : raw;
    const child = def.entities.find((e) => e.model === c.entity);
    if (!child) throw new Error(`${entity.model}.children: "${c.entity}" is not a model of this def`);

    const backRefs = Object.entries(child.fields).filter(
      ([, f]) => typeof f === 'object' && f !== null && (f as { relation?: string }).relation === entity.model,
    );
    let via = c.via;
    if (via) {
      if (!backRefs.some(([name]) => name === via)) {
        throw new Error(`${entity.model}.children.${c.entity}: "${via}" is not a relation to ${entity.model}`);
      }
    } else {
      if (backRefs.length !== 1) {
        throw new Error(
          `${entity.model}.children.${c.entity}: ${backRefs.length === 0 ? 'no' : 'more than one'} relation to ` +
            `${entity.model} — name it explicitly with "via"`,
        );
      }
      via = backRefs[0][0];
    }
    return { entity: c.entity, via, viaFk: `${via}Id`, as: c.as ?? defaultAs(c.entity), childWrites: c.childWrites ?? 'nested-only' };
  });
}

export function childrenOf(def: ModuleDef): Map<string, ChildDef[]> {
  return new Map(def.entities.filter((e) => e.children?.length).map((e) => [e.model, normalizeChildren(e, def)]));
}

export function isNestedOnlyChild(model: string, def: ModuleDef): boolean {
  for (const kids of childrenOf(def).values()) {
    if (kids.some((k) => k.entity === model && k.childWrites === 'nested-only')) return true;
  }
  return false;
}
```

- [ ] **Step 3: Add the error rules to `validateDef`**

Inside the existing `def.entities.forEach` loop, after the `ui` checks:

```ts
    // computed names real fields, and nothing can fill them from a form
    for (const name of entity.computed ?? []) {
      if (!fieldNames.has(name)) {
        throw new Error(`${entityPath}.computed: "${name}" is not a field of ${entityPath} (model "${entity.model}")`);
      }
      if ((entity.ui?.form ?? []).includes(name)) {
        throw new Error(
          `${entityPath}.ui.form: "${name}" is computed — the server fills it, so a form field could never supply it`,
        );
      }
    }
```

And after the loop, over the whole def:

```ts
  const claimed = new Map<string, string>();
  for (const parent of def.entities) {
    for (const child of normalizeChildren(parent, def)) {
      const prior = claimed.get(child.entity);
      if (prior) throw new Error(`"${child.entity}" is claimed as a child by both ${prior} and ${parent.model}`);
      claimed.set(child.entity, parent.model);

      const childEntity = def.entities.find((e) => e.model === child.entity) as EntityDef;
      if (child.childWrites === 'nested-only') {
        const declared = (['create', 'update', 'delete'] as const).filter((op) => childEntity.api?.[op] !== undefined);
        if (declared.length > 0) {
          throw new Error(
            `${child.entity} declares api.${declared.join('/')} but is a nested-only child of ${parent.model} — ` +
              `remove them, or set childWrites:'independent'`,
          );
        }
        // Replace-all update recreates child rows, so their ids are not stable.
        for (const other of def.entities) {
          if (other.model === child.entity || other.model === parent.model) continue;
          for (const [fname, f] of Object.entries(other.fields)) {
            if (typeof f === 'object' && f !== null && (f as { relation?: string }).relation === child.entity) {
              throw new Error(
                `${other.model}.${fname} points at "${child.entity}", a nested-only child of ${parent.model}. ` +
                  `Its rows are deleted and recreated on every parent update, so the reference would break.`,
              );
            }
          }
        }
      }
    }
  }
```

- [ ] **Step 4: Add the non-throwing warning collector**

`validateDef` throws and returns void; the drift warning must not fail the run, so it gets its own collector:

```ts
/** Non-fatal def warnings, for `gen`'s existing `warned` channel. */
export function collectDefWarnings(def: ModuleDef): string[] {
  const out: string[] = [];
  for (const parent of def.entities) {
    for (const child of normalizeChildren(parent, def)) {
      if (child.childWrites !== 'independent') continue;
      if (!(parent.computed ?? []).length) continue;
      out.push(
        `${child.entity} is childWrites:'independent' while ${parent.model} has computed field(s) ` +
          `${(parent.computed ?? []).join(', ')} — writing a ${child.entity} directly leaves them stale`,
      );
    }
  }
  return out;
}
```

- [ ] **Step 5: Route it through `gen.ts`**

At `gen.ts:168-170`, beside the workflow warnings:

```ts
  result.warned.unshift(...collectDefWarnings(def).map((w) => `def: ${w}`));
```

- [ ] **Step 6: Verify nothing changed for existing defs**

```bash
for m in todo clinic delivery amazonstore storeb2b; do printf "%-14s " $m; bun run module:gen $m --check 2>&1 | tail -1; done
```
Expected: identical counts to before this task — no def declares the new keys yet.

- [ ] **Step 7: Commit**

```bash
git add tools/modctl/src/gen/def.ts tools/modctl/src/gen/gen.ts
git commit -m "feat(gen): children[] and computed[] vocabulary with fail-closed validation"
```

---

### Task 2: Schemas

**Files:**
- Modify: `tools/modctl/src/gen/emit/api.ts` — `renderEntitySchemaBlock`, `emitSchema`
- Modify: `tools/modctl/src/gen/emit/web.ts` — the mirrored `renderEntitySchemaBlock`/`emitSchema`

**Interfaces:**
- Consumes: `ChildDef`, `childrenOf`, `normalizeChildren` (Task 1).
- Produces, per child entity `X` with computed fields `C` and parent link `via`:
  - `XCreateNested` / `XCreateNestedDto` — `XCreate` minus `viaFk` minus `C`
  - `XResolved` — `XCreateNestedDto & { [c in C]: <tsType> }`
  - parent `PCreate` gains `<as>: z.array(XCreateNested).optional()`, and omits its own computed fields

- [ ] **Step 1: Strip computed fields from the write schemas**

In `renderEntitySchemaBlock`, `createLines` is built from `fields`. Filter first:

```ts
  const computed = new Set(entity.computed ?? []);
  const writable = fields.filter((nf) => !computed.has(nf.name));
```

Build `createLines` from `writable` instead of `fields`. `fieldLines` (the response schema) keeps using `fields` — a computed column is still returned, just never accepted.

- [ ] **Step 2: Emit `XCreateNested` and `XResolved` for each nested child**

`renderEntitySchemaBlock` gains a `nestedVia?: string` parameter. When set, additionally emit:

```ts
export const OrderItemCreateNested = OrderItemCreate.omit({ orderId: true });
export type OrderItemCreateNestedDto = z.infer<typeof OrderItemCreateNested>;
export type OrderItemResolved = OrderItemCreateNestedDto & { lineTotalCents: number };
```

The `Resolved` members come from the child's own `computed` list, typed via `fieldRegistry[nf.type].tsType(nf)`.

`emitSchema` passes `nestedVia` by looking the child up in `childrenOf(def)`.

- [ ] **Step 3: Add the children array to the parent's create schema**

For each `ChildDef` of the parent, append to `createLines`:

```ts
`${child.as}: z.array(${child.entity}CreateNested).optional()`
```

⚠️ **Ordering:** `<Child>CreateNested` must be *declared before* the parent references it. `emitSchema` maps over `entities` in def order, so sort so every nested child's block precedes its parent's. A def listing `Order` before `OrderItem` (amazonstore does) would otherwise emit a use-before-declaration `const`.

- [ ] **Step 4: Mirror both in `emit/web.ts`**

`web.ts` has its own `renderEntitySchemaBlock`/`emitSchema`. Apply the identical changes so the client's `OrderCreateDto` carries `items?: OrderItemCreateNestedDto[]` and omits `totalCents`.

- [ ] **Step 5: Verify**

```bash
bun run module:gen amazonstore --check
```
Expected: unchanged for now (amazonstore declares no `children` until Task 6).

- [ ] **Step 6: Commit**

```bash
git add tools/modctl/src/gen/emit/api.ts tools/modctl/src/gen/emit/web.ts
git commit -m "feat(gen): nested-child write schemas; computed fields stripped from Create/Update"
```

---

### Task 3: Transactional create and update

**Files:**
- Modify: `tools/modctl/src/gen/emit/api.ts` — `renderServiceMethod` (`create`, `update`), `emitService` imports

**Interfaces:**
- Consumes: `ChildDef` (Task 1), `XCreateNested`/`XResolved` (Task 2).
- Produces: seam call sites named `compute<Model><PascalField>` — Task 5 scaffolds matching stubs. **These names must match exactly.**

- [ ] **Step 1: Emit the compute-call helper**

```ts
/** `Order` + `totalCents` -> `computeOrderTotalCents`. The single source for
 *  this name — emit/scaffold.ts derives its stub from the same helper. */
export function computeSeamName(model: string, field: string): string {
  return `compute${model}${pascalCase(field)}`;
}
```

Put it in `gen/fields.ts` (already exports `pascalCase`) so both emitters import one implementation rather than each deriving the name.

- [ ] **Step 2: Emit `create`**

When the entity has children or computed fields, `create` becomes a transaction. Children are resolved first because the parent's compute reads them:

```ts
  async create(dto: OrderCreateDto, userId: string): Promise<OrderDto> {
    return this.prisma.$transaction(async (tx) => {
      const items: OrderItemResolved[] = (dto.items ?? []).map((row) => ({
        ...row,
        lineTotalCents: computeOrderItemLineTotalCents(row),
      }));
      const created = await tx.order.create({
        data: {
          orderNumber: dto.orderNumber,
          // …the existing scalar/FK lines, minus computed fields…
          totalCents: computeOrderTotalCents(dto, items),
          createdById: userId,
          updatedById: userId,
          items: { create: items },
        },
        include: { … },
      });
      return created;
    });
  }
```

An entity with computed fields but no children keeps its plain (non-transactional) `create` and simply adds the compute call — a leaf like `OrderItem` needs no transaction.

- [ ] **Step 3: Emit `update`**

```ts
  async update(id: string, dto: OrderUpdateDto, userId: string): Promise<OrderDto> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.order.findUnique({ where: { id }, include: { items: true } });
      if (!existing) throw new NotFoundException('Order not found');

      // `items` absent leaves the children alone; present replaces them all.
      let items: OrderItemResolved[];
      if (dto.items) {
        await tx.orderItem.deleteMany({ where: { orderId: id } });
        items = dto.items.map((row) => ({ ...row, lineTotalCents: computeOrderItemLineTotalCents(row) }));
      } else {
        items = existing.items as unknown as OrderItemResolved[];
      }

      return tx.order.update({
        where: { id },
        data: {
          // …the existing scalar/FK lines, minus computed fields…
          totalCents: computeOrderTotalCents({ ...existing, ...dto } as OrderCreateDto, items),
          updatedById: userId,
          ...(dto.items ? { items: { create: items } } : {}),
        },
        include: { … },
      });
    });
  }
```

⚠️ **The parent recomputes even when `items` is absent** — editing `shippingCents` alone must move `totalCents`. That is why `existing` is loaded rather than short-circuiting.

- [ ] **Step 4: Import the seams in the service**

```ts
import { computeOrderTotalCents } from './amazonstore.seams';
```
One import line naming every compute seam the service calls, sorted.

- [ ] **Step 5: Verify + commit**

```bash
bun run module:gen amazonstore --check   # still unchanged; amazonstore opts in at Task 6
git add tools/modctl/src/gen/emit/api.ts tools/modctl/src/gen/fields.ts
git commit -m "feat(gen): transactional nested create/update with server-computed fields"
```

---

### Task 4: Endpoint narrowing

**Files:**
- Modify: `tools/modctl/src/gen/emit/api.ts` — `declaredOps` / `emitController` / `emitApi`

**Interfaces:**
- Consumes: `isNestedOnlyChild` (Task 1).

- [ ] **Step 1: Drop write ops for a nested-only child**

Task 1 already *errors* if such a child declares `api.create`/`update`/`delete`, so by the time this runs there is nothing to strip — but the guard belongs here too, because a def could gain the keys in either order and the controller must never expose a write route for a nested-only child:

```ts
const ops = declaredOps(entity).filter(
  ({ op }) => !(isNestedOnlyChild(entity.model, def) && (op === 'create' || op === 'update' || op === 'delete')),
);
```

Apply in both `emitController` and `emitService` so the service grows no orphan methods.

- [ ] **Step 2: Verify + commit**

```bash
bun run module:gen amazonstore --check
git add tools/modctl/src/gen/emit/api.ts
git commit -m "feat(gen): nested-only children expose reads, not writes"
```

---

### Task 5: Compute seam stubs, contract and doctor

**Files:**
- Modify: `tools/modctl/src/gen/emit/scaffold.ts` — `emitApiSeamsPlaceholder` becomes a real seam file
- Modify: `tools/modctl/src/commands/doctor.ts` — count compute seams in the shippable check

**Interfaces:**
- Consumes: `computeSeamName` (Task 3), `ChildDef` (Task 1).

- [ ] **Step 1: Emit typed compute stubs into the API seams file**

Replace the placeholder body. For each entity with `computed`, one stub per field. Parents (entities with children) take the resolved children as a second parameter:

```ts
// TODO(seam): computeOrderItemLineTotalCents(dto) -> the line's own money, e.g. unitPriceCents * quantity.
export function computeOrderItemLineTotalCents(dto: OrderItemCreateNestedDto): number {
  throw new Error('unimplemented: computeOrderItemLineTotalCents');
}

// TODO(seam): computeOrderTotalCents(dto, items) -> the order's money from its resolved lines.
export function computeOrderTotalCents(dto: OrderCreateDto, items: OrderItemResolved[]): number {
  throw new Error('unimplemented: computeOrderTotalCents');
}
```

Return type comes from `fieldRegistry[nf.type].tsType(nf)`.

**The stub must throw.** A stub returning `0` would silently write zero into a money column — the exact failure this spec exists to prevent.

The file stays `owned: true` (scaffolded once, never overwritten), and its header note *"Nothing generated here imports from this file yet"* must be rewritten — as of this task the service does import it.

- [ ] **Step 2: List compute seams in the contract file**

`emitSeamsContract` currently covers web seams only. Append a line per compute seam so the brief covers everything a human must fill in.

- [ ] **Step 3: Teach `doctor` about them**

The shippable check counts declared web seams against shipped defaults. Extend it so a module with `computed` fields is shippable only when its `.defaults/` supply the compute implementations — same rule, wider net.

- [ ] **Step 4: Verify + commit**

```bash
bun run module:gen amazonstore --check
git add tools/modctl/src/gen/emit/scaffold.ts tools/modctl/src/commands/doctor.ts
git commit -m "feat(gen): compute seam stubs, contract lines and doctor coverage"
```

---

### Task 6: Pilot amazonstore end to end

**Files:**
- Modify: `template/modules/amazonstore.def.ts`
- Create: `template/modules/amazonstore.defaults/api/src/amazonstore/amazonstore.seams.ts`

- [ ] **Step 1: Opt the def in**

```ts
// Order
children: [{ entity: 'OrderItem', as: 'items' }],
computed: ['totalCents'],
// and remove 'totalCents' from Order.ui.form

// OrderItem
computed: ['lineTotalCents'],
// remove 'lineTotalCents' from OrderItem.ui.form,
// and remove api.create / api.update / api.delete (nested-only)
```

- [ ] **Step 2: Ship the seam defaults**

```ts
export function computeOrderItemLineTotalCents(dto: OrderItemCreateNestedDto): number {
  return dto.unitPriceCents * dto.quantity;
}

export function computeOrderTotalCents(dto: OrderCreateDto, items: OrderItemResolved[]): number {
  const subtotal = items.reduce((sum, i) => sum + i.lineTotalCents, 0);
  return subtotal + (dto.shippingCents ?? 0) + (dto.taxCents ?? 0);
}
```

`subtotalCents` stays authored for now — only the two fields the spec names become computed.

- [ ] **Step 3: Regenerate and type-check**

```bash
bun run module:gen amazonstore --root=gen-projects/shop
bun run project:sync shop --force
bun --cwd gen-projects/shop/api prisma:generate
bun --cwd gen-projects/shop/api prisma:push && bun --cwd gen-projects/shop/api prisma:seed
cd gen-projects/shop/api && bunx tsc --noEmit
cd ../web && bunx tsc --noEmit
bun run module:doctor amazonstore
```

- [ ] **Step 4: Prove it against the running API**

Start the API on a free port (`PORT=3299 bun run start` from `gen-projects/shop/api` — do not reuse a port another project already holds), log in as `admin@codecraft.dev` / `admin123`, then confirm each of:

1. `POST /apis/v1/amazonstore/orders` with two `items` returns one order with both lines.
2. `totalCents` equals `sum(unitPrice*qty) + shipping + tax` — **not** anything the request supplied.
3. Sending `totalCents: 999999` in the body changes nothing (stripped by zod).
4. `PATCH` with a different `items` array replaces the lines and moves `totalCents`.
5. `PATCH` with **no** `items` but a changed `shippingCents` still moves `totalCents`.
6. `POST /apis/v1/amazonstore/order-items` is 404; `GET` still lists.
7. A line referencing a non-existent `variantId` rolls the whole order back — no orphaned parent.
8. `?sort=totalCents:desc` orders correctly and `/amazonstore/orders/summary`'s `sum.totalCents` matches.

- [ ] **Step 5: Check the other 13 projects still generate**

```bash
for m in todo clinic delivery gym school realty restaurant uber cloud airbnb events ecommerce storeb2b storemarket; do
  printf "%-14s " $m; bun run module:gen $m --check 2>&1 | tail -1
done
```
Expected: 0 warnings, no errors. None declares the new keys, so output must be unchanged.

- [ ] **Step 6: Commit**

```bash
git add template/modules/amazonstore.def.ts template/modules/amazonstore.defaults
git commit -m "feat(modules): amazonstore writes orders and lines in one transaction"
```

---

## Self-Review

**Spec coverage:** §1 vocabulary → Task 1. §2 computed + seam contract → Tasks 2, 3, 5. §3 schemas → Task 2. §4 service → Task 3. §5 endpoints → Tasks 1 (error) + 4 (emit). §6 validation rules 1–7 → Task 1 Step 3; rule 8 warning → Task 1 Step 4. §7 rollout → Task 6. Verification list → Task 6 Step 4.

**Known risks:**
- Schema declaration order (Task 2 Step 3) is the one place a working def could emit invalid TS. Verified relevant: `amazonstore.def.ts` lists `Order` before `OrderItem`.
- `update`'s `{ ...existing, ...dto }` cast to `OrderCreateDto` is deliberate — the seam wants a whole record, and `Update` is `Create.partial()`. If the merged shape proves awkward in practice, change the parent seam signature rather than weakening the type.

**Type consistency:** `ChildDef`/`normalizeChildren`/`childrenOf`/`isNestedOnlyChild`/`collectDefWarnings` (Task 1) are used by Tasks 2–4. `XCreateNested`/`XCreateNestedDto`/`XResolved` (Task 2) are exactly the names Tasks 3 and 5 emit. `computeSeamName` (Task 3, in `fields.ts`) is the single source for the names Task 5 scaffolds and Task 6 implements.
