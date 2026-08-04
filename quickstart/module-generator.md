# Module generator — quickstart

Describe a feature once in a `.def.ts`, get the whole vertical slice: Prisma
models, NestJS controllers + services, React tables + forms, nav entries, and
route pages. ~40–50 files per module.

This covers the **generated** path (`<name>.def.ts`). For hand-authored modules
(`<name>.config.ts`) and the pin/manifest internals, see
[`tools/modctl/README.md`](../tools/modctl/README.md).

---

## The loop

```bash
# 1. write template/modules/<name>.def.ts   (see "Anatomy" below)

bun run module:install <name>                          # files + pins + schema + seed

# 2. fill in apps/api/prisma/seed-<name>.ts   (scaffolded empty on purpose)

bun --cwd apps/api prisma:seed                         # load fixtures
# restart the API server  ← required, see Gotchas
```

Removal is the inverse: `bun run module:remove <name>`.

Iterating on a def: edit it, re-run `module:gen <name>`. Regeneration is
byte-for-byte stable, so unchanged files report as `skipped (unchanged)` and
only real changes are written. Hand-edited generated files are detected via a
checksum and skipped with a warning rather than clobbered (`--force` overrides).

| Command | Does |
|---|---|
| `module:gen <name>` | Shared libs, files, **and pins**. No database. The inner loop. |
| `module:gen <name> --check` | Read-only: plans the files, describes the pins. |
| `module:install <name>` | Everything `gen` does, plus `prisma generate → push → seed`. |
| `module:remove <name>` | Reverts pins, deletes files. |
| `module:list` / `module:doctor <name>` | Catalog / validate a def. |

**Which one:** `install` the first time (it creates the tables), `gen` every
time after. The only thing `gen` withholds is the database, because that step
is the one that is not safe to repeat — `prisma:seed` re-runs its fixtures and
`prisma:generate` rewrites the single hoisted Prisma client that every
gen-project shares, breaking whichever project is currently running. Everything
else (shared libs, files, pins) is idempotent and runs on every `gen`.

A second `install` needs `--force`: `gen` marks the module installed, so a plain
re-`install` reports "already installed" and does nothing. Reach for it only
when the schema changed and the DB needs the push.

---

## Anatomy of a def

```ts
import type { ModuleDef } from '../../tools/modctl/src/gen/def';

export const shop: ModuleDef = {
  name: 'shop',                          // → routes, dir names, identifiers
  entities: [
    {
      model: 'Product',                  // PascalCase, globally unique
      expose: 'crud',                    // 'crud' | 'readonly' | 'none'
      audit: true,                       // adds createdById/updatedById
      fields: {
        name: 'string',
        description: 'text?',            // ? = nullable
        sku: 'string!unique',
        priceCents: 'money',
        stock: 'int=0',                  // = default
        status: { values: ['DRAFT', 'LIVE'] },              // enum
        category: { relation: 'Category', onDelete: 'Restrict' },
      },
      api: {                             // per-op access → guards
        list: 'public', detail: 'public',
        create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN',
      },
      ui: {
        list: ['name', 'sku', 'priceCents', 'category', 'status'],  // columns
        form: ['name', 'description', 'sku', 'priceCents', 'category'],
      },
      seams: ['priceLabel'],             // optional hand-written hooks
    },
  ],
  nav: {
    section: 'Shop',
    items: [{ label: 'Products', to: 'product', roles: ['ADMIN'] }],
  },
  seed: true,
};
```

Every `ui.list` column is click-to-sort and matched by the table's search box —
including relation columns, which sort and filter on their *displayed* text
(see below), not the underlying id.

**Field types.** `string` `text` `int` `money` `boolean` `date` `datetime`
`enum` `relation`.

Shorthand grammar, in this order: `<type>` `!unique` `?` `=<default>` —
e.g. `'string!unique'`, `'text?'`, `'int=0'`, `'datetime=now'`.
`enum` and `relation` need the object form (they carry extra data).

`money` is stored as an `Int` of cents and rendered as currency.

**`onDelete`** — `Cascade` (child dies with parent), `Restrict` (block the
delete), `SetNull` (null the FK; **makes the relation optional automatically**),
`NoAction`.

**`nav.items[].to`** must be the kebab-case model name: `MenuItem` →
`'menu-item'`. That's the route segment the generator emits.

---

## Naming rules

The generator does not validate these. Each one has bitten:

| Rule | Why |
|---|---|
| **Module name: one lowercase word** | It becomes identifiers — `realtyNav`, `RealtyModule`, `seedRealty`. `real-estate` emits `real-estateNav`, a parse error. Use `realty`. |
| **Model names globally unique** | Prisma shares one model namespace across *all* installed modules. Two modules both defining `Client` collide. |
| **Avoid SQL keywords** | `Table`, `Order`, `Group`. Use `DiningTable`, `FoodOrder`. |
| **Watch the plural** | List headings pluralize the model label. `Staff` → "Staffs". Use `StaffMember` → "Staff Members". |
| **Don't repeat the model in a field name** | `appointmentType` on `Appointment` yields the enum `AppointmentAppointmentType`. Harmless, but ugly in the schema. |

Reserved words *are* handled where they'd break parsing: a `Class` model emits
`classService` / `classEntity` bindings rather than the illegal `class`.

---

## How a related row is displayed

Wherever only a stub of a related row is loaded — the API `select`, the response
schema, a table cell, a combobox option — the generator picks the target model's
display column(s) automatically, in this order:

1. a field named `name`, `title`, or `label`
2. `firstName` + `lastName` together → rendered `"Ada Lovelace"`
3. `code`
4. the first string/text field (so a `DiningTable` with `tableNumber` displays `T-04`)
5. `id` (only if the target has no string field, or isn't in this def)

All five call sites read the same resolution, so they can't drift. Nothing is
assumed to have a `name` column.

---

## Owned vs generated files

| | Regenerated? | Removed with the module? |
|---|---|---|
| `[gen]` — controllers, services, columns, forms, schema, nav | Yes, every `module:gen` | Yes |
| `[owned]` — `<name>.seams.ts`, `seed-<name>.ts` | **Never** overwritten | **Yes — deleted** |

> **Commit your seed fixtures and seam implementations.** `module:remove`
> deletes them, and `module:gen` re-scaffolds an empty stub. Recovering means
> `git show <commit>:apps/api/prisma/seed-<name>.ts`.

**Seeds should be idempotent.** Fixtures linked by generated ids need `create()`,
not `upsert()`, so clear the module's own tables first — children before parents:

```ts
export async function seedShop(prisma: PrismaClient) {
  await prisma.orderLine.deleteMany();   // child
  await prisma.product.deleteMany();     // parent
  // …creates
}
```

---

## Gotchas

**Restart the API after any schema change.** `nest start --watch` does not notice
new Prisma client types inside `node_modules`, so it reports a wave of
`Property 'x' does not exist on type 'PrismaService'` against code that is
actually fine. Stop and start the server; a watch reload is not enough.

**`prisma:seed` can fail once right after `prisma:generate`** with a client
error, then succeed unchanged on re-run. The client isn't fully settled when the
next process starts. Re-run before investigating.

**`module:remove` does not currently drop tables** — despite the README. It
reverts pins and deletes files, then aborts before the `prisma db push` step, so
the module's tables are left orphaned in the database. Clean them up with:

```bash
bun --cwd apps/api prisma:push        # shows exactly what would be dropped
# then, after reading that list:
PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION=1 bun --cwd apps/api prisma:push -- --accept-data-loss
```

*Cause:* `referencedLibs()` in `tools/modctl/src/shared.ts` walks every module
via `loadModule()`, which requires a `<name>.config.ts`. Any generated module
(`.def.ts` only) throws `module not found: <name>`, killing `remove` before it
reaches the DB step. Using `resolveManifest()` there — it already prefers
`.def.ts` — would fix it.

**Seams are stubs.** A declared seam scaffolds a function that throws
`unimplemented: <name>`. Nothing generated calls it until you wire it up, so it
is inert — but implement or drop it rather than leaving a live landmine.

---

## Reference

- Field/label resolution: `tools/modctl/src/gen/fields.ts`
- Emitters: `tools/modctl/src/gen/emit/{prisma,api,web,scaffold}.ts`
- Def schema + validation: `tools/modctl/src/gen/def.ts`
- Install/remove, pins, shared libs: `tools/modctl/README.md`
- Worked examples: `template/modules/*.def.ts`
