# CodeCraft Module Generator — `def` → code + AI seams — Design Spec

**Date:** 2026-07-26
**Status:** Approved (design) — pending implementation plan
**Builds on:** `docs/superpowers/specs/2026-07-25-module-tooling-design.md` (reuses the modctl codemod layer), and the layer-by-layer map of the `attendance` + `ecommerce` reference modules.

## Context & Goal

Building a module by hand — or by unstructured "vibe" prompting — is slow, and the map of the two reference modules quantified why: **~65% (attendance) / ~85% (ecommerce) of a module is mechanically-derivable boilerplate** — a pure function of an entity/field/role definition. That boilerplate is the slow, repetitive part, and it's where drift bugs breed (nav role vs. server guard, `stockLabel` duplicated in two files, entity shapes defined twice as class-validator DTOs *and* zod).

Goal: a **module generator**. You author one declarative `ModuleDef`; a procedural generator emits all the boilerplate — Prisma, NestJS, Next UI, zod, seed skeleton, nav, and the modctl manifest — in one canonical style. The bespoke 15–35% lives in named **seams**: typed stub functions the generator scaffolds once and never touches again, filled by an AI surgical strike or by hand. Generated code is disposable (regenerate freely); seam files are yours forever. It is Prisma's own model applied to a whole module — the `def` is `schema.prisma`, the seam file is your hand-written queries.

The canonical style is **not a copy of attendance**; it is the cleaner template that fixing both modules' smells produces (see Decisions).

This spec covers the canonical template, the `ModuleDef` schema + field-type vocabulary, the generator architecture, and the round-trip/seam mechanism. It scopes the **first implementation to a walking skeleton**: the eCommerce `Product` slice, end-to-end, plus one seam.

Non-goals: not a runtime platform, not a low-code tool. It emits plain, owned code and gets out of the way.

## Decisions (locked)

| Decision | Choice |
|---|---|
| Authoring artifact | a single **`ModuleDef` TS object**; it **supersedes the hand-written modctl manifest** (nav/identity/seed/apiModule pins are computed from the def) |
| Canonical API layering | **controller → service → seams, always** — even trivial CRUD gets a service (kills eCommerce's inline-in-controller logic) |
| Validation contract | **zod, authored once** in the def, projected to both API (via `nestjs-zod`) and web (react-hook-form) — **drops class-validator** and attendance's double-definition |
| Web layout | **unified `web/src/modules/<name>/`** colocation (replaces the `app/` + `components/` + `lib/` split); routes stay thin wrappers under `app/(app)/` |
| Data fetching | **react-query hooks + paginated lists, always** (kills eCommerce's `useEffect`-on-mount + unpaginated lists) |
| Authorization | declared **once per op** (`api.<op>` = a role or `'public'`) → generates the controller `@Roles` guard **and** the nav visibility, so they cannot drift |
| Entity surface | **`expose: 'none' \| 'readonly' \| 'crud'`** — schema-only entities get a table but no controller/UI (kills eCommerce's dead Cart/Address endpoints) |
| Round-trip | **`[gen]` files are disposable + banner-marked**; exactly one **`[owned]` `*.seams.ts`** per side, scaffolded once, never overwritten |
| `onDelete` | **always explicit** in the def; the delete-confirmation copy is generated *from* it (kills the attendance schema-vs-UI disagreement) |
| Money / dates | first-class **`money`** (Int cents) and **`date`** (`@db.Date`, coerced) field types — fixes the cents convention and the seed `new Date()` bug class |
| Install | **reuse modctl's codemods** to wire the generated module into the chassis; `gen` **replaces** modctl's copy/sync half |
| Pilot scope | **walking skeleton** — `Category` (`expose:'none'`) + `Product` (`crud`), end-to-end, plus the `stockLabel` seam |

## The definition — `ModuleDef`

The single authored artifact, at `template/modules/<name>.def.ts`. TS for type-safety and familiarity (same spirit as today's `*.config.ts` manifest).

```ts
type Access = 'ADMIN' | 'USER' | 'public' | string;

interface ModuleDef {
  name: string;                    // module namespace, e.g. 'ecommerce'
  entities: EntityDef[];
  nav?: NavDef;
  seed?: boolean | string;         // true → scaffold an [owned] seed-<name>.ts
}

interface EntityDef {
  model: string;                   // PascalCase Prisma model
  expose: 'none' | 'readonly' | 'crud';
  audit?: boolean;                 // adds createdById / updatedById (String columns)
  fields: Record<string, FieldDef>;
  api?: { list?: Access; detail?: Access; create?: Access; update?: Access; delete?: Access };
  ui?:  { list?: string[]; form?: string[] };   // field names (must exist in `fields`)
  seams?: string[];                // named bespoke functions
}

// Shorthand string ('string!unique', 'text?', 'boolean=true') or object for relations/enums.
type FieldDef = string | FieldObj;
interface FieldObj {
  type?: 'string'|'text'|'int'|'money'|'boolean'|'date'|'datetime'|'enum'|'relation';
  unique?: boolean; optional?: boolean; default?: unknown;
  values?: string[];                                       // enum members
  relation?: string;                                       // target model
  onDelete?: 'Cascade' | 'Restrict' | 'SetNull' | 'NoAction';   // required on relations
}
```

`createdAt`/`updatedAt` are emitted on **every** entity; `audit: true` adds the actor columns. Shorthand grammar: `<type>` + `!` (unique) + `?` (optional) + `=<default>`.

**The pilot def** (`template/modules/ecommerce.def.ts`):
```ts
export const ecommerce: ModuleDef = {
  name: 'ecommerce',
  entities: [
    { model: 'Category', expose: 'none',
      fields: { name: 'string', slug: 'string!unique', isActive: 'boolean=true' } },

    { model: 'Product', expose: 'crud', audit: true,
      fields: {
        sku:         'string!unique',
        name:        'string',
        description: 'text?',
        priceCents:  'money',                                   // money = Int cents; name it yourself (Cents convention)
        stock:       'int',
        isActive:    'boolean=true',
        category:    { relation: 'Category', onDelete: 'SetNull' },
      },
      api:   { list: 'public', detail: 'public', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' },
      ui:    { list: ['name','sku','priceCents','stock','category'],
               form: ['name','sku','description','priceCents','stock','category','isActive'] },
      seams: ['stockLabel'],
    },
  ],
  nav:  { section: 'Catalog', items: [{ label: 'Products', to: 'product', roles: ['ADMIN','USER'] }] },
  seed: true,
};
```

### Field-type vocabulary — one type drives every layer

| def type | Prisma | zod | form control | column render |
|---|---|---|---|---|
| `string` | `String` | `z.string()` | text | text |
| `text` | `String @db.Text` | `z.string()` | textarea | truncated |
| `int` | `Int` | `z.number().int()` | number | numeric |
| `money` | `Int` (cents) | `z.number().int()` | money input | `formatCents` |
| `boolean` | `Boolean` | `z.boolean()` | switch | badge |
| `date` | `DateTime @db.Date` | `z.coerce.date()` | date picker | date |
| `datetime` | `DateTime` | `z.coerce.date()` | datetime | datetime |
| `enum(values)` | `enum` | `z.enum(...)` | select | colored badge |
| `relation(X)` | relation + FK | `z.string()` (id) | combobox | related label |

## Projection — one fact, every layer

The def is loaded, validated, then each fact is projected (never re-authored) through the field-type registry:

```
field    ─► Prisma column
         ─► zod validator            (emitted to BOTH api and web)
         ─► TS type
         ─► form control
         ─► table column
api.<op> ─► @Roles guard (controller) AND nav visibility        (single source → no drift)
expose   ─► which controller / service / page files exist
onDelete ─► relation rule AND the delete-confirmation copy
```

The zod schema is emitted **identically into api and web** from the one def (single source of truth = the def; a shared `packages/contracts` import is a future refinement, out of pilot scope).

## Canonical file layout (`[gen]` = disposable, `[owned]` = yours)

```
api/prisma/schema/ecommerce.prisma            [gen]
api/prisma/seed-ecommerce.ts                  [owned]   fixtures are bespoke
api/src/ecommerce/
  ecommerce.module.ts                         [gen]
  ecommerce.schema.ts                         [gen]     zod; validated via nestjs-zod
  product.controller.ts                       [gen]     HTTP + guards + validation only
  product.service.ts                          [gen]     persistence + orchestration
  ecommerce.seams.ts                          [owned]   ← bespoke fns (server-side)

web/src/app/(app)/ecommerce/product/page.tsx  [gen]     thin route wrapper (must live under app/)
web/src/modules/ecommerce/
  ecommerce.schema.ts                         [gen]     same zod, same source def
  ecommerce.api.ts   ecommerce.hooks.ts       [gen]     apiClient + react-query
  product.columns.tsx  product-form.tsx  product-list.tsx   [gen]
  ecommerce.nav.ts                            [gen]
  ecommerce.seams.ts                          [owned]   ← stockLabel lives here, once

template/modules/ecommerce.config.ts          [gen]     modctl manifest, emitted from the def
```

Every `[gen]` file opens with `// GENERATED by codecraft — do not edit. Logic → <name>.seams.ts` plus a content checksum; a lint rule rejects hand edits to banner'd files.

## Round-trip & seams

- **Generated = disposable.** Emitters are pure `(def) → string`, with stable ordering and no timestamps/randomness, so the same def yields **byte-identical** output — regeneration diffs are meaningful, and a re-`gen` on an unchanged def is a zero-diff no-op.
- **Seams = owned.** The def's `seams: [...]` name functions. On `gen`, if `<name>.seams.ts` is absent, the generator scaffolds it with a **typed stub** per seam (inferred signature + `// TODO(seam): <intent>` + `throw new Error('unimplemented: <seam>')`) and emits a one-line `*.seams.contract.md` describing each. If the file already exists, it is **never touched**. Generated code imports and calls the seams.
- **AI surgical strike.** The AI fills exactly the stub bodies, against the emitted contract — one function, known signature, bounded. Pilot seam: `stockLabel(product) → 'in' | 'low' | 'out'` (`≤0` Out / `≤5` Low / else In) — today copy-pasted in two files, now authored once.

## Generator architecture (components)

Lives under `tools/modctl/` (extends the existing CLI; thematically `craft`).

- **Def loader + validator** — imports `<name>.def.ts` and validates it against a zod meta-schema. Fails fast (no partial emit) on: unknown field type; relation to an undefined model; `ui` referencing a field absent from `fields`; a relation missing `onDelete`; an `api` op declared on an `expose:'none'` entity.
- **Field-type registry** — one entry per type, each a set of pure fragment producers: `prisma(f)`, `zod(f)`, `tsType(f)`, `formControl(f)`, `column(f)`. The single place a type's cross-layer behavior is defined.
- **Emitters** — pure `(def) → { path, contents }[]`, one per output kind (prisma model, api module, controller, service, api zod, web zod, api-client, hooks, columns, form, list content, route wrapper, nav, seed scaffold, seam scaffold, manifest).
- **Writer** — writes `[gen]` files (overwrite), scaffolds `[owned]` seam/seed files only if absent, supports `--check` (diff-only). Refuses to overwrite a `[gen]` file whose checksum shows manual edits unless `--force`.
- **Install** — reuses modctl's codemod appliers to wire the generated module into the chassis (`app.module.ts`, `modules.registry.ts`, `seed.ts`) + `prisma generate/push/seed`. `gen` replaces modctl's copy/sync; the codemods survive as the wiring step, consuming the emitted manifest.
- **CLI** — `module:gen <name>` (emit), `module:install <name>` (gen + wire + migrate), `module:remove <name>` (modctl inverse, unchanged).

## Draft Prisma (pilot output)

```prisma
model Category {
  id        String    @id @default(cuid())
  name      String
  slug      String    @unique
  isActive  Boolean   @default(true)
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
  products  Product[]
}

model Product {
  id          String    @id @default(cuid())
  sku         String    @unique
  name        String
  description String?   @db.Text
  priceCents  Int
  stock       Int
  isActive    Boolean   @default(true)
  categoryId  String?
  category    Category? @relation(fields: [categoryId], references: [id], onDelete: SetNull)
  createdById String?
  updatedById String?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@index([categoryId])
}
```

## Error handling

- **Def validation** → fail fast with the offending path in the def and a precise message; nothing is written on a validation failure.
- **Regen safety** → never overwrite `[owned]` files; warn + require `--force` on a `[gen]` file whose banner checksum shows manual edits (so an accidental edit isn't silently reverted).
- **Install idempotency + clean-tree guard** inherited from modctl; destructive `db push` on remove keeps the `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` gate.

## Testing / acceptance

No per-step TDD (per process rules — behavior is validated live, not via unit scaffolding). The pilot is judged by a real end-to-end acceptance:

1. `module:gen ecommerce` (pilot def) → **api + web typecheck pass**, including `tsconfig.seed`.
2. `module:install ecommerce` → wires the chassis, migrates, seeds.
3. `/ecommerce/product` renders a **paginated DataTable list** + a working **create/edit form** from seeded data.
4. `GET` list/detail are **public**; **create/update/delete are ADMIN-guarded** (verified: 401/403 without an admin session).
5. The **`stockLabel` seam** is AI-filled from its contract and drives the stock column badge.
6. **Determinism**: re-running `module:gen` on the unchanged def is a zero-diff no-op.

Comparative success test (the reason for the pilot): generating the slice + filling the seam **beats vibe-coding the same slice**, at template quality — and the generated eCommerce is **cleaner** than today's (server-enforced roles, zod, no dead entities).

## Scope

**In scope:** the canonical template; the `ModuleDef` schema + field-type registry; emitters for the Product slice (`Category` `expose:'none'` + `Product` `crud`); zod-on-both-sides via `nestjs-zod`; the unified web layout; the round-trip/seam mechanism + one AI seam; `module:gen` + reuse of modctl install/remove wiring; manifest emission from the def.

**Out of scope (later):** the remaining eCommerce entities (`Customer`/`Order`/`Payment`/`Cart`) and their bespoke logic (order totals, status state machine, client-side cart); regenerating `attendance` (timezone-heavy seams — `buildTimes`/`wallClock`, row-level scoping); dashboards (bespoke, never templated like CRUD); a shared `packages/contracts` for a single-import zod; `module:new` interactive scaffold; enum bucket/grouping taxonomies; a row-level-scoping policy DSL (stays a seam); cross-repo publishing.

## Risks / open items

- **`nestjs-zod` fit** — validate it composes with Nest 10, the global auth guard, and Swagger; fallback is a small custom `ZodValidationPipe`.
- **Seam signature inference** — the generator must emit a correct typed stub + contract so each AI strike is truly bounded. `stockLabel` is trivial; the mechanism must generalize to seams that take args and return DTOs (order totals).
- **The expressiveness line** — the first time a field or behavior doesn't fit the def, the rule is **add a seam, don't grow the def language** (the guardrail against the inner-platform trap). Documented, enforced by taste.
- **Banner/edit enforcement** — checksum-in-banner + lint rule is the safe version; without it, a hand edit to a `[gen]` file is silently reverted on the next `gen`.
- **api/web zod parity** — both are projected from the one def but emitted as two files in the pilot; they can only drift if hand-edited, and since both are `[gen]`, a re-`gen` re-syncs them.
