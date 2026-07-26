# CodeCraft Module Generator — Implementation Plan (Pilot: Product walking skeleton)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `def → code` generator and prove it on the eCommerce **Product walking skeleton** — one `ModuleDef` drives a procedural generator that emits every boilerplate layer (Prisma, NestJS, Next UI, zod, seed/seam scaffolds, chassis wiring), with the one bespoke bit (`stockLabel`) living in a hand/AI-filled seam. Acceptance: `/ecommerce/product` renders a live, seeded, role-guarded slice in `apps/`.

**Architecture:** A generator under `tools/modctl/src/gen/`. A def loader+validator → a field-type registry (one type → fragments for every layer) → pure emitters (`(def) → EmitFile[]`) → a writer that overwrites `[gen]` files and scaffolds `[owned]` files once. Chassis wiring reuses modctl's existing ts-morph codemods, fed pins derived from the def in-memory (`defToManifest`). The generator emits into `apps/` (the real product app); `template/`'s reference modules are read-only style guides, never mutated.

**Tech Stack:** Bun + TypeScript (`tsx`), `zod` (both the def meta-schema and the emitted contracts), the existing `ts-morph` codemod layer, and the existing Prisma 7 / NestJS 10 / Next app-router / shadcn setup in `apps/`.

## Global Constraints

- **No TDD / no test framework** (CLAUDE.md). Verify each piece by **running** it: emit against the pilot def and inspect/assert the output; `prisma validate`; a full `tsc` once all layers exist; a live browser acceptance at the end (Task 11). Emitters are pure, so a re-`gen` on an unchanged def must be a **zero-diff no-op** (determinism check).
- **Branch:** continue on `codecraft`.
- **Roots:** defs live at `template/modules/<name>.def.ts`; the generator **emits into `apps/`**. Never mutate `template/`'s reference modules (attendance/ecommerce) — they are style references only.
- **Canonical output** matches the spec's "Canonical file layout" exactly. Every `[gen]` file opens with the banner (Task 3); exactly one `[owned]` `*.seams.ts` per side, scaffolded once and never overwritten; `seed-<name>.ts` is `[owned]`.
- **Style references:** model emitted code on the **attendance** module (the cleaner reference) adapted to the canonical decisions — zod (not class-validator), unified `web/src/modules/<name>/` layout, react-query, pagination, `@Roles` + nav from one input. Specific files named per task.
- **zod on the API** via a minimal custom `ZodValidationPipe` (the spec's risk-note fallback — dependency-free; `nestjs-zod` + Swagger DTOs deferred).
- **Conventions:** `money` = `Int` cents, field named with the `Cents` suffix (no auto-rename); `date` = `DateTime @db.Date` coerced; `createdAt`/`updatedAt` on every entity; `audit:true` adds `createdById`/`updatedById` (plain `String`); `onDelete` always explicit.
- **Commit** at the end of every task with the message shown.
- **Spec:** `docs/superpowers/specs/2026-07-26-module-generator-design.md` (authoritative for the `ModuleDef` shape, field-type table, and file layout — implementers read the relevant section, not guess).

## Shared type contract (used by every task)

```ts
// tools/modctl/src/gen/def.ts  (Task 1 — reproduced here so later tasks have the signatures)
export type Access = 'ADMIN' | 'USER' | 'public' | (string & {});
export type FieldType = 'string'|'text'|'int'|'money'|'boolean'|'date'|'datetime'|'enum'|'relation';

export interface NormalizedField {
  name: string; type: FieldType;
  unique: boolean; optional: boolean; default?: unknown;
  values?: string[];                                  // enum
  relation?: string; onDelete?: 'Cascade'|'Restrict'|'SetNull'|'NoAction';  // relation
}
export interface EntityDef {
  model: string;
  expose: 'none'|'readonly'|'crud';
  audit?: boolean;
  fields: Record<string, string | Record<string, unknown>>;
  api?: { list?: Access; detail?: Access; create?: Access; update?: Access; delete?: Access };
  ui?:  { list?: string[]; form?: string[] };
  seams?: string[];
}
export interface ModuleDef {
  name: string;
  entities: EntityDef[];
  nav?: { section: string; items: { label: string; to: string; roles: string[] }[] };
  seed?: boolean | string;
}
export interface EmitFile { path: string; contents: string; owned?: boolean }   // path is apps/-relative
```

---

## Phase 1 — Def model + field registry

### Task 1: `ModuleDef` types, validator, and the pilot def

**Files:**
- Create: `tools/modctl/src/gen/def.ts` (the types above + `loadDef` + `validateDef`)
- Create: `template/modules/ecommerce.def.ts` (the pilot def)

**Interfaces — Produces:** all types in the shared contract; `loadDef(name: string): Promise<ModuleDef>`; `validateDef(def: ModuleDef): void` (throws with a precise path on failure).

- [ ] **Step 1:** Write `def.ts` with the shared-contract types plus a `zod` meta-schema that mirrors them (`ModuleDefSchema`). `loadDef(name)` dynamic-imports `template/modules/${name}.def.ts` and returns its single named export. `validateDef` runs `ModuleDefSchema.parse` **and** these cross-field checks (each throwing `Error` with the offending path):
  - every `ui.list`/`ui.form` field name exists in that entity's `fields`;
  - every `relation` field names a model present in `def.entities` and has an explicit `onDelete`;
  - no `api` op on an `expose:'none'` entity;
  - field shorthand strings parse (see grammar in Task 2).
- [ ] **Step 2:** Write `template/modules/ecommerce.def.ts` — copy the **pilot def verbatim from the spec** ("The pilot def" block): `Category` (`expose:'none'`) + `Product` (`expose:'crud'`, `audit:true`, fields incl. `priceCents:'money'`, `category` relation `onDelete:'SetNull'`), `api` (list/detail public, create/update/delete ADMIN), `ui`, `seams:['stockLabel']`, `nav`, `seed:true`. Import `ModuleDef` from `../../tools/modctl/src/gen/def`.
- [ ] **Step 3: Verify** — a scratch script (`bun -e`) calls `validateDef(await loadDef('ecommerce'))` → resolves with no throw; then mutate a copy (e.g. add `ui.list:['nope']`) → throws naming the bad path.
- [ ] **Step 4: Commit** — `git commit -m "feat(gen): ModuleDef types, validator + pilot ecommerce def"`

### Task 2: Field-type registry

**Files:** Create `tools/modctl/src/gen/fields.ts`

**Interfaces — Consumes:** `NormalizedField`, `FieldType`. **Produces:** `normalizeField(name, raw): NormalizedField`; `fieldRegistry: Record<FieldType, FieldFragments>` where `FieldFragments = { prisma(nf), zod(nf), tsType(nf), formControl(nf), column(nf) }` (each returns a string fragment).

- [ ] **Step 1:** `normalizeField` — parse shorthand `'<type>[!][?][=default]'` (`!`=unique, `?`=optional, `=`=default) into a `NormalizedField`; pass object form through. Reject unknown types.
- [ ] **Step 2:** Implement `fieldRegistry`. Representative entries (implement all 9 from the spec's field-type table):
```ts
const money = {
  prisma: (f) => `${f.name}  Int${f.optional ? '?' : ''}`,
  zod:    (f) => `${f.name}: z.number().int()${f.optional ? '.nullish()' : ''}`,
  tsType: (f) => `${f.name}: number${f.optional ? ' | null' : ''}`,
  formControl: (f) => `<MoneyInput name="${f.name}" label="${label(f.name)}" />`,
  column: (f) => `{ accessorKey: '${f.name}', header: '${label(f.name)}', cell: ({row}) => formatCents(row.original.${f.name}) }`,
};
const relation = {
  prisma: (f) => // two lines: `${f.name}Id String${opt}` + `${f.name} ${f.relation}${opt} @relation(fields:[${f.name}Id], references:[id], onDelete:${f.onDelete})`
  zod:    (f) => `${f.name}Id: z.string()${opt}`,
  // formControl → <Combobox> of the related entity; column → related label
};
```
Model `string/text/int/boolean/date/datetime/enum` on the same shape; `date` → `@db.Date` + `z.coerce.date()`; `enum` → Prisma enum ref + `z.enum([...])` + `<Select>` + colored badge. `label()` is a shared `camel→Title` helper.
- [ ] **Step 3: Verify** — scratch script prints `prisma/zod/tsType/column` for each `Product` field of the pilot def → eyeball against the spec's draft Prisma + field-type table (e.g. `priceCents` → `priceCents  Int`, `formatCents` cell; `category` → the two-line relation with `onDelete:SetNull`).
- [ ] **Step 4: Commit** — `git commit -m "feat(gen): field-type registry (9 types → per-layer fragments)"`

---

## Phase 2 — Writer + emitters

Every emitter is a pure `(def) → EmitFile[]` (per-entity emitters take `(def, entity)`), returns `apps/`-relative paths, and prepends the banner to `[gen]` files. Full typecheck is deferred to Task 10 (imports/prisma-client/seams aren't all present until then); per-emitter verification asserts the emitted **content** is structurally correct.

### Task 3: Banner + writer

**Files:** Create `tools/modctl/src/gen/banner.ts`, `tools/modctl/src/gen/writer.ts`

**Interfaces — Produces:** `banner(): string`; `stamp(contents): string` (banner + a content checksum comment); `isStale(path): boolean` (banner checksum vs. file body); `writeOutputs(files: EmitFile[], opts: { root: string; check?: boolean; force?: boolean }): { written; skipped; scaffolded; warned }`.

- [ ] **Step 1:** `banner.ts` — `// GENERATED by codecraft — do not edit. Logic → <module>.seams.ts` plus a `// codecraft:sha <hash>` line over the post-banner body. `isStale` recomputes the hash and compares (detects hand edits).
- [ ] **Step 2:** `writer.ts` — for each `EmitFile`: `[owned]` (`owned:true`) → write **only if absent** (scaffold once), else skip; `[gen]` → if the existing file is stale (hand-edited) and not `force`, **warn and skip**, else overwrite with `stamp(contents)`. `check:true` writes nothing and reports the diff set. Create parent dirs.
- [ ] **Step 3: Verify** — scratch: write two fake `[gen]` + one `[owned]` into a temp root → re-run = all `written`/`skipped` (zero changes); hand-edit a `[gen]` file → next run reports it `warned` (skipped); delete the `[owned]` → next run `scaffolded` it.
- [ ] **Step 4: Commit** — `git commit -m "feat(gen): writer with [gen] overwrite + [owned] scaffold-once + checksum guard"`

### Task 4: Prisma emitter

**Files:** Create `tools/modctl/src/gen/emit/prisma.ts`

**Interfaces — Consumes:** `fieldRegistry`, `normalizeField`. **Produces:** `emitPrisma(def): EmitFile` (path `api/prisma/schema/<name>.prisma`).

- [ ] **Step 1:** For each entity emit a `model` block: `id String @id @default(cuid())`, each field via `fieldRegistry[type].prisma`, back-relations for any relation targeting it, `createdAt`/`updatedAt` always, `createdById`/`updatedById` when `audit`, and `@@index([<fk>Id])` for each relation. Stable field order = declaration order. Emit any `enum` blocks used.
- [ ] **Step 2: Verify** — `emitPrisma(pilot)` output **equals the spec's draft Prisma** (Category + Product, incl. `priceCents Int`, `onDelete: SetNull`, audit cols, `@@index([categoryId])`). Write it into `apps/api/prisma/schema/ecommerce.prisma` and run `bun --cwd apps/api prisma validate` → passes.
- [ ] **Step 3: Commit** — `git commit -m "feat(gen): Prisma emitter"`

### Task 5: API emitters + zod validation pipe

**Files:** Create `tools/modctl/src/gen/emit/api.ts` (module + controller + service + zod schema); Create (emitted, `[gen]`) target `apps/api/src/common/zod-validation.pipe.ts` via a small static-asset emitter or copy.

**Interfaces — Produces:** `emitApi(def): EmitFile[]` → `<name>.module.ts`, `<name>.schema.ts` (zod), and per `expose!=='none'` entity `<entity>.controller.ts` + `<entity>.service.ts`, under `api/src/<name>/`.

- [ ] **Step 1:** `ZodValidationPipe` — a ~15-line `PipeTransform` that `.parse`es the body against a zod schema and throws `BadRequestException` on failure. Emit once (module-level `[gen]`).
- [ ] **Step 2:** **Controller** (model on `attendance/employees/employees.controller.ts`, adapted): routes present per `entity.api` (`list`→`GET /`, `detail`→`GET /:id`, `create`→`POST`, `update`→`PATCH /:id`, `delete`→`DELETE /:id`); each op annotated from its `Access` — `'public'`→`@Public()`, a role→`@Roles(role)`; write bodies validated with `new ZodValidationPipe(<schema>)`; list is paginated (reuse `common/pagination.ts`). Representative:
```ts
@Post() @Roles('ADMIN')
create(@Body(new ZodValidationPipe(ProductCreate)) dto: ProductCreateDto, @CurrentUser() u: AuthUser) {
  return this.svc.create(dto, u.id);
}
```
- [ ] **Step 3:** **Service** — Prisma CRUD (`findMany` paginated / `findUnique` / `create` / `update` / `delete`), `audit` writes stamp `createdById`/`updatedById`, DTO mapping. Delete-related bespoke stays a seam if declared; plain CRUD is generated.
- [ ] **Step 4:** **zod schema** (`<name>.schema.ts`) — per entity a `XCreate`/`XUpdate`/`X` zod object from `fieldRegistry[type].zod`; export inferred types. This same file is emitted to web in Task 6.
- [ ] **Step 5:** **module** — registers the emitted controllers/services.
- [ ] **Step 6: Verify** — emit into `apps/api/src/ecommerce/**`; structural asserts (script greps the output): `POST/PATCH/DELETE` carry `@Roles('ADMIN')`, `GET`s carry `@Public()`, create/update bind `ZodValidationPipe`, service has all five methods + stamps audit cols. (Full `tsc` deferred to Task 10.)
- [ ] **Step 7: Commit** — `git commit -m "feat(gen): API emitters (module/controller/service/zod) + ZodValidationPipe"`

### Task 6: Web emitters

**Files:** Create `tools/modctl/src/gen/emit/web.ts`

**Interfaces — Produces:** `emitWeb(def): EmitFile[]` → under `web/src/modules/<name>/`: `<name>.schema.ts` (same zod as API), `<name>.api.ts`, `<name>.hooks.ts`, and per `crud`/`readonly` entity `<entity>.columns.tsx`, `<entity>-form.tsx`, `<entity>-list.tsx`, plus `<name>.nav.ts`; and thin route wrappers `web/src/app/(app)/<name>/<entity>/page.tsx`.

- [ ] **Step 1:** `<name>.api.ts` — `apiClient` wrappers 1:1 with the controller routes (model on `attendance.service.ts`). `<name>.hooks.ts` — react-query list/detail/create/update/delete hooks with a `['<name>','<entity>', ...]` key scheme + invalidation on mutate (model on `use-attendance.ts`).
- [ ] **Step 2:** `<entity>.columns.tsx` from `ui.list` via `fieldRegistry[type].column`; `<entity>-form.tsx` from `ui.form` via `fieldRegistry[type].formControl`, react-hook-form + `zodResolver(<XCreate>)` (model on the attendance dialogs, minus the bespoke bits); `<entity>-list.tsx` = `PageHeader` + `DataTable` wired to the list hook (model on `employees-content.tsx` shell only).
- [ ] **Step 3:** `<name>.nav.ts` from `def.nav` — items with `roles` (the same roles that gate the controller). Route wrappers are 5-line `[gen]` files rendering the list component.
- [ ] **Step 4:** Emit `MoneyInput` + `formatCents` into `web/src/modules/<name>/` support (or reuse the shared `common` helper if present) so the `money` fragments resolve.
- [ ] **Step 5: Verify** — emit into `apps/web/src/modules/ecommerce/**` + the route wrapper; structural asserts: columns list matches `ui.list`, form fields match `ui.form`, hooks reference the right keys, nav roles match `api` roles. (Full `tsc` deferred to Task 10.)
- [ ] **Step 6: Commit** — `git commit -m "feat(gen): Web emitters (schema/api/hooks/columns/form/list/nav/route)"`

### Task 7: `[owned]` scaffolds + `defToManifest`

**Files:** Create `tools/modctl/src/gen/emit/scaffold.ts`, `tools/modctl/src/gen/manifest.ts`

**Interfaces — Produces:** `emitScaffolds(def): EmitFile[]` (all `owned:true`) → `api/prisma/seed-<name>.ts`, `api/src/<name>/<name>.seams.ts`, `web/src/modules/<name>/<name>.seams.ts`, `<name>.seams.contract.md`; `defToManifest(def): ModuleManifest` (the existing type from `tools/modctl/src/types.ts`).

- [ ] **Step 1:** **Seam scaffolds** — for each entity `seam` name, a typed stub (inferred signature from the seam's use site; for `stockLabel`: `export function stockLabel(p: { stock: number }): 'in'|'low'|'out' { throw new Error('unimplemented: stockLabel') }`) + a one-line entry in `<name>.seams.contract.md` describing intent. All `owned:true` (scaffold once).
- [ ] **Step 2:** **Seed scaffold** — `export async function seed<Name>(prisma: PrismaClient) { /* TODO: fixtures */ }` (owned). **Do not** invent fixtures here.
- [ ] **Step 3:** `defToManifest` — compute the modctl `ModuleManifest` from the def: `apiModules:[{name:'<Name>Module', from:'./<name>/<name>.module'}]`, `nav:[{export:'<name>Nav', from:'@/modules/<name>/<name>.nav', into:'moduleNav'}]`, `seed:[{name:'seed<Name>', from:'./seed-<name>', call:'await seed<Name>(prisma);'}]`, `identity` from any entity field that is a relation to `User` (none in the pilot), `files` = the emitted globs. Returned in-memory (no file needed) for Task 9.
- [ ] **Step 4: Verify** — emit scaffolds into an empty temp → stubs + contract created; re-emit → **not** overwritten. `defToManifest(pilot)` returns a manifest whose `apiModules/nav/seed` match the emitted paths.
- [ ] **Step 5: Commit** — `git commit -m "feat(gen): owned seam/seed scaffolds + defToManifest"`

### Task 8: `gen` orchestrator + `module:gen` CLI

**Files:** Create `tools/modctl/src/gen/gen.ts`; Modify `tools/modctl/src/cli.ts`, root `package.json`

**Interfaces — Produces:** `generate(name, opts): Promise<Result>` = `loadDef → validateDef → [emitPrisma, emitApi, emitWeb, emitScaffolds] → writeOutputs(root=apps/)`.

- [ ] **Step 1:** `generate` collects every emitter's `EmitFile[]`, dedups, and calls `writeOutputs` with `root=<repo>/apps`. Supports `--check` (diff-only) and `--force`.
- [ ] **Step 2:** Wire `cli.ts` `gen` subcommand + root script `"module:gen": "bun tools/modctl/src/cli.ts gen"`.
- [ ] **Step 3: Verify** — `bun run module:gen ecommerce --check` prints the full file plan; `bun run module:gen ecommerce` writes the tree into `apps/`; **re-run → zero new writes** (determinism); the two `[owned]` seam files + seed exist as stubs.
- [ ] **Step 4: Commit** — `git commit -m "feat(gen): generate orchestrator + module:gen CLI"`

---

## Phase 3 — Install wiring + acceptance

### Task 9: `module:install` for generated modules

**Files:** Modify `tools/modctl/src/cli.ts` (+ the install command module)

**Interfaces — Consumes:** `generate`, `defToManifest`, the existing codemod appliers (`applyApiModule/applyNav/applySeed`).

- [ ] **Step 1:** `install <name>` = `generate(name)` → `defToManifest(def)` → apply the `apiModules`/`nav`/`seed` pins via the **existing** ts-morph appliers against `apps/` → `bun --cwd apps/api prisma:generate && prisma:push && prisma:seed`. Preserve modctl's clean-tree guard + safe-floor "restart your dev servers" message.
- [ ] **Step 2: Verify** — `bun run module:install ecommerce` → `apps/api/src/app.module.ts` imports `EcommerceModule`; `apps/web/src/config/modules.registry.ts` includes `ecommerceNav`; `seed.ts` calls `seedEcommerce`; `prisma:push` creates the `Category`/`Product` tables. Hitting `GET /apis/v1/products` returns `200` (public); `POST /products` without an admin session returns `401/403`.
- [ ] **Step 3: Commit** — `git commit -m "feat(gen): module:install wires generated module via modctl codemods"`

### Task 10: Fill the pilot's `[owned]` files + full typecheck

**Files:** Modify `apps/api/src/ecommerce/ecommerce.seams.ts`, `apps/web/src/modules/ecommerce/ecommerce.seams.ts`, `apps/api/prisma/seed-ecommerce.ts`

- [ ] **Step 1:** Fill the **`stockLabel` seam** (both sides or a shared one) against its contract: `stock <= 0 → 'out'`, `stock <= 5 → 'low'`, else `'in'`. This is the AI/hand "surgical strike" — one function, known signature.
- [ ] **Step 2:** Fill `seed-ecommerce.ts` with a small fixture set — ~2 categories, ~6 products spanning out/low/in stock — idempotent upserts by `slug`/`sku` (model on the existing `seed-ecommerce.ts` upsert style, Product+Category only).
- [ ] **Step 3: Verify** — full typecheck now that every layer + seam exists: `bun --cwd apps/api tsc --noEmit` **and** `bun --cwd apps/api run typecheck:seed` **and** `bun --cwd apps/web tsc --noEmit` all pass. `bun --cwd apps/api run prisma:seed` inserts the fixtures.
- [ ] **Step 4: Commit** — `git commit -m "feat(ecommerce): fill stockLabel seam + Product/Category seed"`

### Task 11: End-to-end live acceptance (the walking-skeleton gate)

**Files:** none (verification + the ledger)

- [ ] **Step 1:** Clean round-trip: from a clean tree, `bun run module:gen ecommerce` then `bun run module:install ecommerce`; restart dev servers (`bun run dev`).
- [ ] **Step 2: Acceptance (browser).** At `/ecommerce/product`: the **DataTable list** renders the seeded products (paginated), the **stock column** shows the `stockLabel` badge (out/low/in), and the **create/edit form** opens with the right controls (`money` input for `priceCents`, `Combobox` for `category`). As a non-admin the list loads (public) but create/update/delete are blocked (guard); as admin, creating a product persists and appears in the list.
- [ ] **Step 3: Determinism + cleanliness.** Re-run `module:gen ecommerce` → **zero diff**. Confirm the only hand-edited files are the two `[owned]` seam files + the seed (everything else carries the banner).
- [ ] **Step 4:** Record the outcome in `.superpowers/sdd/progress.md` and note the **comparative result** (was generating + filling the seam faster than vibe-coding the same slice, at template quality?) — the pilot's success criterion.
- [ ] **Step 5: Commit** — `git commit -m "test(gen): Product walking-skeleton end-to-end acceptance"`

---

## Self-review notes (for the executor)

- **Type consistency:** `EmitFile`, `NormalizedField`, and `fieldRegistry`'s five producers are the load-bearing interfaces — every emitter consumes them; keep signatures identical to the shared contract above.
- **Determinism is a gate, not a nicety** (Tasks 8 & 11): any nondeterminism (map iteration order, timestamps, `Math.random`) breaks the zero-diff re-`gen` and must be fixed, not tolerated.
- **The seam boundary is the whole thesis:** only `stockLabel` + the seed are hand-written; if an implementer finds themselves hand-editing a `[gen]` file to make the pilot work, that's a generator bug to fix in the emitter, not a file to edit.
- **Out of scope (do not build):** Customer/Order/Payment/Cart entities, order totals / status machine, client cart, dashboards, attendance re-gen, `nestjs-zod`/Swagger DTOs, a shared contracts package. Pilot = Category + Product only.
