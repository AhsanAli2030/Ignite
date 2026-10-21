/**
 * API emitter — turns a `ModuleDef` into the NestJS API surface: one module
 * file, one shared zod schema file, and a controller+service pair per
 * `expose !== 'none'` entity, plus the one shared `ZodValidationPipe` every
 * write route binds against (spec's "Canonical file layout", API rows).
 *
 * `emitApi(def)` is a pure `(def) => EmitFile[]` — no filesystem access, no
 * timestamps, no randomness, stable ordering — so the same def always yields
 * byte-identical output (the "Round-trip & seams" zero-diff-regen
 * guarantee), matching `../emit/prisma.ts`'s contract exactly.
 *
 * Style: modeled on `template/api/src/attendance/employees/{employees.controller,employees.service}.ts`
 * (controller -> service layering, `@Roles`/`@CurrentUser` usage, the
 * findUnique-then-NotFoundException-then-mutate shape, conditional-spread
 * `update()`), adapted per the design's locked decisions: zod instead of
 * class-validator DTOs, and authorization/validation driven by the def
 * rather than hand-written. Import paths (`@Public`/`@Roles`/`@CurrentUser`,
 * `PrismaService`, `common/pagination`) are copied from how an *installed*
 * module resolves them — see `apps/api/src/attendance/**` and
 * `apps/api/src/common/**` — not the (identical, same-depth) `template/api`
 * copies, since those are the paths this emitter's own output must match.
 *
 * See:
 *  - docs/superpowers/specs/2026-07-26-module-generator-design.md
 *    ("Canonical file layout", "Field-type vocabulary", "Testing /
 *    acceptance" — GET list/detail public, write ops ADMIN-guarded).
 *  - docs/superpowers/plans/2026-07-26-module-generator.md (Task 5).
 *  - `../def.ts` (`ModuleDef`/`EntityDef`/`Access`/`EmitFile`/`NormalizedField`)
 *    and `../fields.ts` (`normalizeField`, `fieldRegistry`, `pascalCase`) —
 *    consumed, not duplicated.
 *  - `../banner.ts` — emitters return plain, banner-less `contents`; only
 *    the writer stamps a `[gen]` file at write time. This file must never
 *    import `banner`/`stamp`.
 *
 * Every `EmitFile` returned here is `[gen]` (no `owned` key at all, matching
 * `emitPrisma`'s convention of omitting rather than `owned: false`).
 */
import type { Access, ChildDef, EntityDef, EmitFile, ModuleDef, NormalizedField } from '../def';
import { childrenOf, isNestedOnlyChild } from '../def';
import {
  computeSeamName,
  fieldRegistry,
  label,
  labelFieldsOf,
  normalizeEntityFields,
  pascalCase,
  relationStubColumns,
  resolveRelationLabels,
  safeIdent,
  writeZodLine,
} from '../fields';
import type { ListFilters, SummaryShape } from '../list-query';
import { facetConstName, listFiltersFor, summaryShapeFor } from '../list-query';
import type { OptionTarget } from '../options';
import { mountedOptionTargets } from '../options';
import type { Scope, StorefrontDef, Workflow, WorkflowTransition } from '../workflow';
import { ruleSummary, transitionFormFields } from '../workflow';
import { chassisUp, rootUp } from '../zones';

// ---------------------------------------------------------------------------
// Name-formatting helpers — local to this emitter (not shared with
// `emit/prisma.ts`'s own `pluralize`/back-relation helpers: each emitter is a
// standalone pure module per the generator architecture, so a few
// small-string utilities are intentionally duplicated rather than imported
// across emitter files).
// ---------------------------------------------------------------------------

function lowerFirst(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toLowerCase() + s.slice(1);
}

/** Minimal English pluralizer for a REST resource segment (`Product` ->
 *  `products`, `Category` -> `categories`) — model names are simple nouns,
 *  not arbitrary text, so this only needs the common suffix rules. */
function pluralize(word: string): string {
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}

/** PascalCase model name -> kebab-case file/route segment (`OrderItem` ->
 *  `order-item`); a single-word model like `Product` just lowercases. */
function kebabCase(pascal: string): string {
  return pascal.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/** The `data`/zod property key a field is addressed by: a relation's is its
 *  FK scalar (`categoryId`), matching `fieldRegistry.relation`'s own zod/
 *  tsType fragments (which validate/type the id, not the related object). */
function dataFieldKey(nf: NormalizedField): string {
  return nf.type === 'relation' ? `${nf.name}Id` : nf.name;
}

/** The Prisma `data:` value expression for one field. Dates arrive on the
 *  wire as ISO strings (see the schema emitters' createLines override) and
 *  must be wrapped in `new Date(...)` — but an OPTIONAL date can also arrive
 *  null/undefined (`.nullish()`), and `new Date(null)` is epoch while
 *  `new Date(undefined)` is Invalid Date (a Prisma 500 at runtime, first hit
 *  live by todo's `dueDate`). Optional dates therefore null-guard. */
function dataValueExpr(nf: NormalizedField, key: string, src = 'dto'): string {
  if (nf.type === 'time') {
    // "HH:mm" wire string -> a Date on a dummy 1970-01-01, matching what
    // Prisma's `@db.Time(0)` stores/returns (only the time part persists).
    const wrap = 'new Date(`1970-01-01T${' + src + '.' + key + '}:00.000Z`)';
    return nf.optional ? `${src}.${key} != null ? ${wrap} : null` : wrap;
  }
  if (nf.type !== 'date' && nf.type !== 'datetime') return `${src}.${key}`;
  return nf.optional ? `${src}.${key} != null ? new Date(${src}.${key}) : null` : `new Date(${src}.${key})`;
}

// ---------------------------------------------------------------------------
// Entity normalization — shared by the schema/controller/service emitters.
// ---------------------------------------------------------------------------

interface NormalizedEntity {
  entity: EntityDef;
  fields: NormalizedField[];
}

function normalizeEntities(def: ModuleDef): NormalizedEntity[] {
  const labels = resolveRelationLabels(def);
  return def.entities.map((entity) => ({
    entity,
    fields: normalizeEntityFields(entity, labels),
  }));
}

// ---------------------------------------------------------------------------
// Op vocabulary — the five REST ops a def's `EntityDef.api` can declare,
// in a fixed canonical order so emitted routes/methods are deterministic
// regardless of the order the author happened to write the `api` object's
// keys in (JS preserves insertion order; we deliberately don't rely on it).
// ---------------------------------------------------------------------------

const CANONICAL_OPS = ['list', 'detail', 'create', 'update', 'delete'] as const;
type Op = (typeof CANONICAL_OPS)[number];

const HTTP_DECORATOR: Record<Op, string> = {
  list: 'Get',
  detail: 'Get',
  create: 'Post',
  update: 'Patch',
  delete: 'Delete',
};

const ROUTE_PATH: Record<Op, string> = { list: '', detail: ':id', create: '', update: ':id', delete: ':id' };

/** The ops this entity actually declares (`entity.api`), in canonical order —
 *  not every entity declares all five (a `readonly` entity typically only
 *  declares `list`/`detail`). Returns `[]` when `entity.api` is absent. */
function declaredOps(entity: EntityDef): { op: Op; access: Access }[] {
  const api = entity.api;
  if (!api) return [];
  return CANONICAL_OPS.filter((op) => api[op] !== undefined).map((op) => ({ op, access: api[op] as Access }));
}

/**
 * The ops this entity actually exposes. A nested-only child's writes are
 * dropped: it is reachable for writing only through its parent, so its
 * parent's computed totals cannot disagree with its rows.
 *
 * `validateDef` already errors if such a child DECLARES a write op, so in
 * practice this filters nothing — it lives here so the controller and service
 * can never grow a write route for a nested-only child regardless of how the
 * def evolves.
 */
function exposedOps(entity: EntityDef, def: ModuleDef): { op: Op; access: Access }[] {
  const nestedOnly = isNestedOnlyChild(entity.model, def);
  return declaredOps(entity).filter(
    ({ op }) => !(nestedOnly && (op === 'create' || op === 'update' || op === 'delete')),
  );
}

/** `'public'` -> `@Public()`; any role string -> `@Roles('<role>')` — the
 *  single place `Access` is projected onto a guard decorator (spec:
 *  "api.<op> -> @Roles guard ... single source -> no drift"). Single-quoted
 *  to match the codebase's own convention (`@Roles('ADMIN')` throughout
 *  `apps/api/src/**`), not `JSON.stringify`'s double quotes.
 *
 *  **Multiple roles** are written pipe-separated (`'ADMIN|USER'`) and emit
 *  `@Roles('ADMIN', 'USER')`. Roles are a flat set, not a hierarchy — the
 *  guard tests `roles.includes(user.role)` (`common/guards/roles.guard.ts`),
 *  so `@Roles('USER')` alone *excludes* an ADMIN. Any route meant for both
 *  must name both. */
function accessDecorator(access: Access): string {
  if (access === 'public') return '@Public()';
  const roles = access
    .split('|')
    .map((r) => r.trim())
    .filter(Boolean);
  return `@Roles(${roles.map((r) => `'${r}'`).join(', ')})`;
}

// ---------------------------------------------------------------------------
// ZodValidationPipe — emitted once, module-independent (Task 5 Step 1).
// ---------------------------------------------------------------------------

function emitZodValidationPipe(): EmitFile {
  const contents =
    `import { BadRequestException, PipeTransform } from '@nestjs/common';\n` +
    `import { z } from 'zod';\n\n` +
    `/** Validates a value against a zod schema; used as \`new ZodValidationPipe(XCreate)\`\n` +
    ` *  on a write route's \`@Body()\`. Throws a 400 with zod's own issue list on failure. */\n` +
    `export class ZodValidationPipe implements PipeTransform {\n` +
    `  constructor(private readonly schema: z.ZodType) {}\n\n` +
    `  transform(value: unknown) {\n` +
    `    const result = this.schema.safeParse(value);\n` +
    `    if (!result.success) throw new BadRequestException(result.error.issues);\n` +
    `    return result.data;\n` +
    `  }\n` +
    `}\n`;
  return { path: 'api/src/common/zod-validation.pipe.ts', contents, shared: true };
}

// ---------------------------------------------------------------------------
// common/pagination.ts — emitted once, module-independent, for the same reason
// as the pipe above: every generated `list` service imports it. It used to be
// shipped only by the hand-written attendance module, so removing that module
// broke every *generated* module's build. Owning it here makes the generated
// API self-contained.
//
// Holds the four query-shape helpers every service shares: `positiveOr`
// (clamping), `paginated` (the page envelope), and `periodSince`/`tally` (the
// `/summary` window and its groupBy projection).
// ---------------------------------------------------------------------------

/** The transaction client a compute seam receives — Prisma's client minus the
 *  methods that make no sense inside a transaction. Emitted once, shared. */
function emitTxType(): EmitFile {
  const contents =
    `import type { PrismaClient } from '@prisma/client';\n\n` +
    `/**\n` +
    ` * What a compute seam is handed alongside its dto: the SAME transaction the\n` +
    ` * write runs in, so a value it reads cannot move between being read and the\n` +
    ` * row being written.\n` +
    ` */\n` +
    `export type TxClient = Omit<\n` +
    `  PrismaClient,\n` +
    `  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'\n` +
    `>;\n`;
  return { path: 'api/src/common/tx.ts', contents, shared: true };
}

function emitPagination(): EmitFile {
  const contents =
    `export interface PaginatedResponse<T> {\n` +
    `  data: T[];\n` +
    `  pagination: { page: number; limit: number; total: number; totalPages: number };\n` +
    `}\n\n` +
    `/** A query-string number, or the fallback when it is absent or unusable.\n` +
    ` *  \`?page=abc\` reaches the controller as NaN, which would otherwise make\n` +
    ` *  \`start\` NaN — an empty page and a \`pagination.page\` of null on the wire.\n` +
    ` *  Values below 1 are clamped rather than rejected: a page index is\n` +
    ` *  1-based, and \`?limit=0\` would divide by zero in \`totalPages\`. */\n` +
    `export function positiveOr(value: number | undefined, fallback: number): number {\n` +
    `  return Number.isFinite(value) && (value as number) >= 1 ? Math.floor(value as number) : fallback;\n` +
    `}\n\n` +
    `/** Builds the envelope around one ALREADY-NARROWED page. \`rows\` is the page\n` +
    ` *  itself (the query's \`take\` limited it) and \`total\` the matching row count\n` +
    ` *  from a sibling \`count()\` — nothing is sliced here, because nothing beyond\n` +
    ` *  the page was ever loaded. */\n` +
    `export function paginated<T>(rows: T[], total: number, rawPage?: number, rawLimit?: number): PaginatedResponse<T> {\n` +
    `  const page = positiveOr(rawPage, 1);\n` +
    `  const limit = positiveOr(rawLimit, 10);\n` +
    `  return { data: rows, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };\n` +
    `}\n\n` +
    `/** The \`?period=\` window shared by every generated \`/summary\` endpoint —\n` +
    ` *  midnight-aligned so \`today\` means the calendar day, not the last 24h.\n` +
    ` *  \`all\` (or an unrecognised value) means no date clause at all. */\n` +
    `export function periodSince(period?: string): Date | undefined {\n` +
    `  const days = period === 'today' ? 0 : period === '7d' ? 7 : period === '30d' ? 30 : undefined;\n` +
    `  if (days === undefined) return undefined;\n` +
    `  const d = new Date();\n` +
    `  d.setHours(0, 0, 0, 0);\n` +
    `  d.setDate(d.getDate() - days);\n` +
    `  return d;\n` +
    `}\n\n` +
    `/** Prisma \`groupBy\` rows -> \`{ value: count }\`, for a \`/summary\` \`by\` map. */\n` +
    `export function tally<K extends string>(\n` +
    `  rows: ({ _count: { _all: number } } & Record<K, string>)[],\n` +
    `  key: K,\n` +
    `): Record<string, number> {\n` +
    `  return Object.fromEntries(rows.map((r) => [r[key], r._count._all]));\n` +
    `}\n`;
  return { path: 'api/src/common/pagination.ts', contents, shared: true };
}

// ---------------------------------------------------------------------------
// <name>.schema.ts — per entity XCreate / XUpdate / X, projected from
// `fieldRegistry[type].zod`. Emitted for every entity (not just exposed
// ones) — schema-only entities (e.g. `expose:'none'`) still get a shape,
// since the same file is re-emitted verbatim to the web side (Task 6) where
// it may back a combobox or other read-only usage. Self-contained: imports
// only 'zod', per the brief.
// ---------------------------------------------------------------------------

/** Wraps already-formatted `"name: z.something()"` fragments into a
 *  `z.object({...})` literal, one per line, 2-space indented. */
function renderZodObject(lines: string[]): string {
  if (lines.length === 0) return 'z.object({})';
  const body = lines.map((l) => `  ${l},`).join('\n');
  return `z.object({\n${body}\n})`;
}

/** One entity's `XCreate` / `XUpdate` / `X` schema block + their `z.infer`
 *  types. The const names match the entity model exactly (`ProductCreate`,
 *  `ProductUpdate`, `Product`) — verified by the brief's structural check;
 *  the *type* names carry a `Dto` suffix (`ProductCreateDto`, ...,
 *  `ProductDto`) so they never collide with the identically-named zod
 *  consts (legal in TS — value and type live in separate namespaces — but a
 *  distinct name reads clearer at every call site) nor with `@prisma/client`'s
 *  own generated `Product` model type, which service.ts also has in scope. */
function renderEntitySchemaBlock(
  entity: EntityDef,
  fields: NormalizedField[],
  workflowStates?: string[],
  scopeFk?: string,
  children: ChildDef[] = [],
  nestedVia?: string,
): string {
  const model = entity.model;
  const fieldLines = fields.map((nf) => fieldRegistry[nf.type].zod(nf));
  // Write schemas (Create/Update) represent date/datetime as ISO strings — what a
  // native <input type="date"> yields, and it keeps react-hook-form's resolver
  // generics unified (z.coerce.date's input≠output type otherwise breaks them).
  // `time` is an "HH:mm" string (what <input type="time"> yields), regex-guarded.
  // The response schema (fullLines below) keeps z.coerce.date() → a real Date.
  // A field with a DB default is OPTIONAL on create: the form may legitimately
  // omit it (it isn't in `ui.form`), and Prisma fills it. Emitting it as
  // required made zodResolver fail on a field with no visible input — the
  // submit button silently did nothing.
  const optionalOnCreate = (nf: NormalizedField): string =>
    // Defaulted fields are filled by the database; a scoped entity's owner FK
    // is stamped from the caller's identity and must NOT be demanded of (or
    // trusted from) the client.
    (nf.default !== undefined && !nf.optional) || dataFieldKey(nf) === scopeFk ? '.optional()' : '';
  // A computed field is filled by the server from a seam, so it must not be
  // acceptable on the wire — a client that could post `totalCents` makes the
  // whole computation decorative. It stays in `fieldLines` (the RESPONSE
  // schema) because it is still a real column that is still returned.
  const computed = new Set(entity.computed ?? []);
  const createLines = fields
    .filter((nf) => !computed.has(nf.name))
    // `writeZodLine` is shared with the workflow transition bodies, so a
    // column's wire shape is the same whichever form sends it.
    .map((nf) => `${writeZodLine(nf)}${optionalOnCreate(nf)}`);

  // A parent accepts its children inline. OPTIONAL by design: a required array
  // would break every generated form, which does not send one yet. Absent
  // means "no children"; a domain that demands lines enforces it in a compute
  // seam or a workflow guard.
  for (const child of children) {
    createLines.push(`${child.as}: z.array(${child.entity}CreateNested).optional()`);
  }

  // Response-only: alongside each relation's `<name>Id` FK line already in
  // `fieldLines`, the full/response object also gets the loaded related row
  // nested under the relation's own field name — the service's `include`
  // (see `emitService`'s `includeExpr`) always populates it, so the response
  // type should say so too (`fieldRegistry.relation.column`, Task 6, reads
  // `row.original.<name>?.name`). `XCreate`/`XUpdate` are built from
  // `fieldLines` alone and intentionally stay FK-only: a write payload
  // supplies `categoryId`, never a nested `category` object.
  const relationLines = fields
    .filter((nf) => nf.type === 'relation')
    .map((nf) => {
      const cols = relationStubColumns(nf)
        .map((f) => `${f}: z.string()`)
        .join(', ');
      return `${nf.name}: z.object({ ${cols} }).nullish()`;
    });

  // Response-only, like the relation lines: a workflow subject's generated
  // `state` column (same position as the Prisma model — after the declared
  // fields, before audit). Create/Update stay untouched — state is only ever
  // written through the workflow's transition endpoints (Prisma's @default
  // seeds it on create).
  const workflowLines = workflowStates ? [`state: z.enum(${JSON.stringify(workflowStates)})`] : [];

  // Response-only: a parent returns its children, so an edit form can render
  // what a replace-all write is about to replace.
  const childLines = children.map((c) => `${c.as}: z.array(${c.entity}).optional()`);

  const fullLines = [
    'id: z.string()',
    ...fieldLines,
    ...relationLines,
    ...childLines,
    ...workflowLines,
    ...(entity.audit ? ['createdById: z.string().nullish()', 'updatedById: z.string().nullish()'] : []),
    'createdAt: z.coerce.date()',
    'updatedAt: z.coerce.date()',
  ];

  // A nested child's write shape: its own Create minus the parent FK (the
  // parent supplies it). `<Model>Resolved` is that plus the child's computed
  // fields — what the parent's own compute seam receives, so an aggregate over
  // `lineTotalCents` is reading a value the type system guarantees is there.
  const nestedBlocks =
    nestedVia === undefined
      ? ''
      : `\n\n` +
        `export const ${model}CreateNested = ${model}Create.omit({ ${nestedVia}: true });\n` +
        `export type ${model}CreateNestedDto = z.infer<typeof ${model}CreateNested>;\n` +
        `export type ${model}Resolved = ${model}CreateNestedDto` +
        // `tsType` already yields the whole `name: type` pair.
        ([...computed].length === 0
          ? ';'
          : ` & {\n` +
            [...computed]
              .map((name) => {
                const nf = fields.find((f) => f.name === name) as NormalizedField;
                return `  ${fieldRegistry[nf.type].tsType(nf)};`;
              })
              .join('\n') +
            `\n};`);

  // Derived from the RESPONSE schema by `.pick`, so it cannot drift from the
  // real shape as fields come and go.
  const publicBlock =
    (entity.ui?.public ?? []).length > 0
      ? `\n\nexport const ${model}Public = ${model}.pick({ ` +
        ['id', ...(entity.ui?.public ?? [])].map((f) => `${f}: true`).join(', ') +
        ` });\n` +
        `export type ${model}PublicDto = z.infer<typeof ${model}Public>;`
      : '';

  return (
    `export const ${model}Create = ${renderZodObject(createLines)};\n` +
    `export type ${model}CreateDto = z.infer<typeof ${model}Create>;` +
    nestedBlocks +
    `\n\n` +
    `export const ${model}Update = ${model}Create.partial();\n` +
    `export type ${model}UpdateDto = z.infer<typeof ${model}Update>;\n\n` +
    `export const ${model} = ${renderZodObject(fullLines)};\n` +
    `export type ${model}Dto = z.infer<typeof ${model}>;` +
    publicBlock
  );
}

/** The `<Model>Summary` response type. Emitted for every listable entity —
 *  including one with nothing to tally, whose maps are simply empty — so the
 *  shape a view block consumes never varies by module. */
function renderSummaryType(model: string): string {
  return (
    `/** \`GET /<entities>/summary?period=today|7d|30d|all\` — see SummaryShape. */\n` +
    `export interface ${model}Summary {\n` +
    `  total: number;\n` +
    `  by: Record<string, Record<string, number>>;\n` +
    `  sum: Record<string, number>;\n` +
    `  avg: Record<string, number>;\n` +
    `}`
  );
}

/** The checkout request. Note what is ABSENT: no price, no total, no order
 *  number. A field that does not exist cannot be supplied. */
function renderCheckoutRequest(): string {
  return (
    `export const CheckoutRequest = z.object({\n` +
    `  contact: z.object({ email: z.string().email(), name: z.string().min(1) }),\n` +
    `  address: z\n` +
    `    .object({\n` +
    `      line1: z.string().min(1),\n` +
    `      line2: z.string().nullish(),\n` +
    `      city: z.string().min(1),\n` +
    `      postcode: z.string().min(1),\n` +
    `      country: z.string().min(1),\n` +
    `    })\n` +
    `    .optional(),\n` +
    `  items: z.array(z.object({ variantId: z.string().min(1), quantity: z.number().int().positive() })).min(1),\n` +
    `});\n` +
    `export type CheckoutRequestDto = z.infer<typeof CheckoutRequest>;\n\n` +
    `/** Registration. The role is NOT a field — a caller does not get to pick\n` +
    ` *  what they are; the server assigns CUSTOMER. */\n` +
    `export const RegisterRequest = z.object({\n` +
    `  email: z.string().email(),\n` +
    `  password: z.string().min(8),\n` +
    `  name: z.string().min(1),\n` +
    `});\n` +
    `export type RegisterRequestDto = z.infer<typeof RegisterRequest>;`
  );
}

function emitSchema(
  def: ModuleDef,
  entities: NormalizedEntity[],
  workflows: Workflow[],
  scopes: Scope[] = [],
  hasStorefront = false,
): EmitFile {
  const statesBySubject = new Map(workflows.map((wf) => [wf.subject, wf.states]));
  const scopeFkByEntity = new Map(scopes.flatMap((s) => s.entities.map((e) => [e.entity, e.fk] as const)));
  const kids = childrenOf(def);
  const viaByChild = new Map([...kids.values()].flat().map((c) => [c.entity, c.viaFk] as const));

  // A parent's Create references `<Child>CreateNested`, a `const` — so every
  // nested child's block must be DECLARED FIRST. `amazonstore` lists Order
  // before OrderItem, which would emit a use-before-declaration TDZ error.
  const ordered = [...entities].sort((a, b) => {
    const aChild = viaByChild.has(a.entity.model) ? 0 : 1;
    const bChild = viaByChild.has(b.entity.model) ? 0 : 1;
    return aChild - bChild;
  });

  const blocks = ordered.flatMap(({ entity, fields }) => [
    renderEntitySchemaBlock(
      entity,
      fields,
      statesBySubject.get(entity.model),
      scopeFkByEntity.get(entity.model),
      kids.get(entity.model) ?? [],
      viaByChild.get(entity.model),
    ),
    ...(entity.api?.list !== undefined ? [renderSummaryType(entity.model)] : []),
  ]);
  if (hasStorefront) blocks.push(renderCheckoutRequest());
  const contents = `import { z } from 'zod';\n\n${blocks.join('\n\n')}\n`;
  return { path: `api/src/${def.name}/${def.name}.schema.ts`, contents };
}

// ---------------------------------------------------------------------------
// <entity>.controller.ts — one per `expose !== 'none'` entity.
// ---------------------------------------------------------------------------

// `ListFilters` / `listFiltersFor` / `SummaryShape` / `summaryShapeFor` live in
// `../list-query.ts` — the web emitter derives its params type from the same
// values, and a client/server split of that derivation drifts silently.

function renderControllerMethod(
  op: Op,
  access: Access,
  model: string,
  varName: string,
  audited: boolean,
  listFilters: ListFilters = {},
  scoped = false,
): string {
  const decorator = accessDecorator(access);
  const routeArg = ROUTE_PATH[op] ? `'${ROUTE_PATH[op]}'` : '';
  const httpDecorator = `@${HTTP_DECORATOR[op]}(${routeArg})`;

  switch (op) {
    case 'list': {
      // `user` is decorator-injected and required (the `own` filter and row
      // scoping are only offered on non-public list routes), so it leads — a
      // required parameter can't follow the optional query ones.
      const params = listFilters.own || scoped ? [`@CurrentUser() user: AuthUser`] : [];
      params.push(`@Query('page') page?: string`, `@Query('limit') limit?: string`);
      const args = ['page ? Number(page) : undefined', 'limit ? Number(limit) : undefined'];
      const filterEntries: string[] = [];
      if (listFilters.states) {
        params.push(`@Query('state') state?: string`);
        filterEntries.push(`states: state ? state.split(',') : undefined`);
      }
      if (listFilters.own) {
        params.push(`@Query('own') own?: string`);
        // A repeated ?own=1&own=1 reaches us as '1,1' (the global transform
        // pipe joins arrays) — take the first value so the scope can't be
        // silently switched off by duplicating the param.
        filterEntries.push(`ownerId: own?.split(',')[0] === '1' ? user.id : undefined`);
      }
      // The remaining filters are plain scalars. Each takes `.split(',')[0]`
      // for the same reason `own` does: a repeated param arrives joined, and
      // `?sort=a:asc,b:desc` must not reach the whitelist check as one string.
      if (listFilters.search?.length) {
        params.push(`@Query('q') q?: string`);
        filterEntries.push(`q: q?.split(',')[0] || undefined`);
      }
      if (listFilters.sortable?.length) {
        params.push(`@Query('sort') sort?: string`);
        filterEntries.push(`sort: sort?.split(',')[0] || undefined`);
      }
      if (listFilters.dateField) {
        params.push(`@Query('from') from?: string`, `@Query('to') to?: string`);
        filterEntries.push(`from: from?.split(',')[0] || undefined`, `to: to?.split(',')[0] || undefined`);
      }
      for (const rel of listFilters.relations ?? []) {
        params.push(`@Query('${rel.param}') ${rel.param}?: string`);
        filterEntries.push(`${rel.param}: ${rel.param}?.split(',')[0] || undefined`);
      }
      // Facets are genuinely multi-valued ("show CHECKUP and FOLLOW_UP"), so
      // unlike the scalars above they keep the whole comma-separated string.
      for (const facet of listFilters.facets ?? []) {
        params.push(`@Query('${facet.field}') ${facet.field}?: string`);
        filterEntries.push(`${facet.field}: ${facet.field} || undefined`);
      }
      if (filterEntries.length > 0 || scoped) args.push(`{ ${filterEntries.join(', ')} }`);
      if (scoped) args.unshift('user');
      const sig = params.length > 2 ? `\n    ${params.join(',\n    ')},\n  ` : params.join(', ');
      return (
        `  ${decorator}\n  ${httpDecorator}\n` +
        `  list(${sig}) {\n` +
        `    return this.${varName}.list(${args.join(', ')});\n` +
        `  }`
      );
    }
    case 'detail':
      return (
        `  ${decorator}\n  ${httpDecorator}\n` +
        `  detail(@Param('id') id: string${scoped ? ', @CurrentUser() user: AuthUser' : ''}) {\n` +
        `    return this.${varName}.detail(id${scoped ? ', user' : ''});\n` +
        `  }`
      );
    case 'create': {
      const userParam = audited || scoped ? ', @CurrentUser() user: AuthUser' : '';
      const call = [audited ? 'dto, user.id' : 'dto', ...(scoped ? ['user'] : [])].join(', ');
      return (
        `  ${decorator}\n  ${httpDecorator}\n` +
        `  create(@Body(new ZodValidationPipe(${model}Create)) dto: ${model}CreateDto${userParam}) {\n` +
        `    return this.${varName}.create(${call});\n` +
        `  }`
      );
    }
    case 'update': {
      const userParam = audited || scoped ? ', @CurrentUser() user: AuthUser' : '';
      const call = [audited ? 'id, dto, user.id' : 'id, dto', ...(scoped ? ['user'] : [])].join(', ');
      return (
        `  ${decorator}\n  ${httpDecorator}\n` +
        `  update(@Param('id') id: string, @Body(new ZodValidationPipe(${model}Update)) dto: ${model}UpdateDto${userParam}) {\n` +
        `    return this.${varName}.update(${call});\n` +
        `  }`
      );
    }
    case 'delete':
      return (
        `  ${decorator}\n  ${httpDecorator}\n  @HttpCode(204)\n` +
        `  remove(@Param('id') id: string${scoped ? ', @CurrentUser() user: AuthUser' : ''}) {\n` +
        `    return this.${varName}.delete(id${scoped ? ', user' : ''});\n` +
        `  }`
      );
  }
}

/** The scope covering this entity, if any (one role per entity — the
 *  validator rejects duplicates). */
function scopeFor(model: string, scopes: Scope[]): { role: string; principal: string; userFk: string; fk: string } | undefined {
  for (const s of scopes) {
    const hit = s.entities.find((e) => e.entity === model);
    if (hit) return { role: s.role, principal: s.principal, userFk: s.userFk, fk: hit.fk };
  }
  return undefined;
}

/** The `/summary` route. Access mirrors the entity's `list` — a summary must
 *  never be readable by someone who cannot read the rows it counts. */
function renderSummaryControllerMethod(access: Access, varName: string, scoped: boolean): string {
  const params = [`@Query('period') period?: string`, ...(scoped ? [`@CurrentUser() user?: AuthUser`] : [])];
  return (
    `  ${accessDecorator(access)}\n  @Get('summary')\n` +
    `  summary(${params.join(', ')}) {\n` +
    `    return this.${varName}.summary(period${scoped ? ', user' : ''});\n` +
    `  }`
  );
}

/**
 * The PUBLIC read surface for one entity — an unauthenticated catalog.
 *
 * A separate controller and service rather than a flag on the admin ones,
 * because the two differ in the only way that matters: what comes back. The
 * admin route returns the full DTO; this one returns exactly `ui.public`.
 *
 * ⚠️ The protection is the Prisma `select`, NOT the DTO type. Narrowing only
 * the type would still put every column on the wire — TypeScript is not a
 * runtime filter.
 */
function emitPublicController(def: ModuleDef, entity: EntityDef): EmitFile {
  const model = entity.model;
  const varName = safeIdent(lowerFirst(model), 'Service');
  const fileBase = kebabCase(model);
  const basePath = `${def.name}/shop/${pluralize(kebabCase(model))}`;
  const contents =
    `import { Controller, Get, Param, Query } from '@nestjs/common';\n` +
    `import { Public } from '${chassisUp('crud')}common/decorators/public.decorator';\n` +
    `import { ${model}PublicService } from './${fileBase}-public.service';\n\n` +
    `@Controller('${basePath}')\n` +
    `export class ${model}PublicController {\n` +
    `  constructor(private ${varName}: ${model}PublicService) {}\n\n` +
    `  @Public()\n  @Get()\n` +
    `  list(\n` +
    `    @Query('page') page?: string,\n` +
    `    @Query('limit') limit?: string,\n` +
    `    @Query('q') q?: string,\n` +
    `  ) {\n` +
    `    return this.${varName}.list(page ? Number(page) : undefined, limit ? Number(limit) : undefined, {\n` +
    `      q: q?.split(',')[0] || undefined,\n` +
    `    });\n` +
    `  }\n\n` +
    `  @Public()\n  @Get(':slugOrId')\n` +
    `  detail(@Param('slugOrId') slugOrId: string) {\n` +
    `    return this.${varName}.detail(slugOrId);\n` +
    `  }\n` +
    `}\n`;
  return { path: `api/src/${def.name}/crud/${fileBase}-public.controller.ts`, contents };
}

function emitPublicService(
  def: ModuleDef,
  entity: EntityDef,
  fields: NormalizedField[],
  listFilters: ListFilters,
  childSelect: string | null,
): EmitFile {
  const model = entity.model;
  const accessor = lowerFirst(model);
  const fileBase = kebabCase(model);
  const publicFields = entity.ui?.public ?? [];
  const byName = new Map(fields.map((nf) => [nf.name, nf]));

  // Relations in the projection are selected as their label stub, matching
  // how the admin `include` exposes them.
  const selectEntries = ['id: true'];
  for (const name of publicFields) {
    const nf = byName.get(name);
    if (nf?.type === 'relation') {
      selectEntries.push(
        `${name}: { select: { ${relationStubColumns(nf).map((c) => `${c}: true`).join(', ')} } }`,
      );
    } else {
      selectEntries.push(`${name}: true`);
    }
  }
  if (childSelect) selectEntries.push(childSelect);
  const select = `{ ${selectEntries.join(', ')} }`;

  // Search reuses the admin derivation, narrowed to fields this surface
  // actually exposes — searching a column the caller cannot see would leak it
  // one query at a time.
  const searchPaths = (listFilters.search ?? []).filter((p) => publicFields.includes(p.split('.')[0]));
  const slugField = publicFields.find((f) => f === 'slug');

  const contents =
    `import { Injectable, NotFoundException } from '@nestjs/common';\n` +
    `import type { Prisma } from '@prisma/client';\n` +
    `import { PrismaService } from '${chassisUp('crud')}prisma/prisma.service';\n` +
    `import { paginated, PaginatedResponse, positiveOr } from '${chassisUp('crud')}common/pagination';\n` +
    `import { ${model}PublicDto } from '${rootUp('crud')}${def.name}.schema';\n\n` +
    `/** Public reads. The \`select\` below IS the access control — the DTO type\n` +
    ` *  narrows what callers see in TypeScript, this narrows what leaves the\n` +
    ` *  database. */\n` +
    `@Injectable()\n` +
    `export class ${model}PublicService {\n` +
    `  constructor(private prisma: PrismaService) {}\n\n` +
    `  async list(page?: number, limit?: number, filters: { q?: string } = {}): Promise<PaginatedResponse<${model}PublicDto>> {\n` +
    `    const where: Prisma.${model}WhereInput = {};\n` +
    (searchPaths.length > 0
      ? `    if (filters.q) {\n      where.OR = [\n` +
        searchPaths.map((p) => `        ${searchClause(p)},`).join('\n') +
        `\n      ];\n    }\n`
      : '') +
    `    const take = positiveOr(limit, 24);\n` +
    `    const [rows, total] = await this.prisma.$transaction([\n` +
    `      this.prisma.${accessor}.findMany({\n` +
    `        where,\n        select: ${select},\n` +
    `        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],\n` +
    `        skip: (positiveOr(page, 1) - 1) * take,\n        take,\n      }),\n` +
    `      this.prisma.${accessor}.count({ where }),\n` +
    `    ]);\n` +
    `    return paginated(rows, total, page, limit);\n` +
    `  }\n\n` +
    `  async detail(slugOrId: string): Promise<${model}PublicDto> {\n` +
    (slugField
      ? `    // Addressable by slug — a shop URL should read /p/blue-widget.\n` +
        `    const found = await this.prisma.${accessor}.findFirst({\n` +
        `      where: { OR: [{ id: slugOrId }, { slug: slugOrId }] },\n      select: ${select},\n    });\n`
      : `    const found = await this.prisma.${accessor}.findUnique({ where: { id: slugOrId }, select: ${select} });\n`) +
    `    if (!found) throw new NotFoundException('${model} not found');\n` +
    `    return found;\n` +
    `  }\n` +
    `}\n`;
  return { path: `api/src/${def.name}/crud/${fileBase}-public.service.ts`, contents };
}

function emitController(
  def: ModuleDef,
  entity: EntityDef,
  fields: NormalizedField[],
  workflow?: Workflow,
  scopes: Scope[] = [],
): EmitFile {
  const model = entity.model;
  const listFilters = listFiltersFor(entity, fields, workflow);
  const scope = scopeFor(model, scopes);
  // Injected-service binding. `Class` -> `class` is a reserved word and a hard
  // parse error as a constructor parameter, so it becomes `classService`.
  const varName = safeIdent(lowerFirst(model), 'Service');
  const fileBase = kebabCase(model);
  const basePath = `${def.name}/${pluralize(kebabCase(model))}`;
  const ops = exposedOps(entity, def);
  const audited = !!entity.audit;

  const nestImports = new Set<string>(['Controller']);
  let needsPublic = false;
  let needsRoles = false;
  let needsCurrentUser = false;
  let needsZodPipe = false;
  const schemaImports = new Set<string>();

  for (const { op, access } of ops) {
    nestImports.add(HTTP_DECORATOR[op]);
    if (access === 'public') needsPublic = true;
    else needsRoles = true;

    if (op === 'list') nestImports.add('Query');
    if (op === 'detail' || op === 'update' || op === 'delete') nestImports.add('Param');
    if (op === 'delete') nestImports.add('HttpCode');

    if (op === 'create' || op === 'update') {
      nestImports.add('Body');
      needsZodPipe = true;
      const suffix = op === 'create' ? 'Create' : 'Update';
      schemaImports.add(`${model}${suffix}`);
      schemaImports.add(`${model}${suffix}Dto`);
      if (audited) needsCurrentUser = true;
    }
    // The `own` filter and row scoping both need the caller.
    if (op === 'list' && (listFilters.own || scope)) needsCurrentUser = true;
    if (scope && (op === 'detail' || op === 'delete')) needsCurrentUser = true;
    if (scope && (op === 'create' || op === 'update')) needsCurrentUser = true;
  }

  const importLines: string[] = [`import { ${[...nestImports].sort().join(', ')} } from '@nestjs/common';`];
  if (needsPublic) importLines.push(`import { Public } from '${chassisUp('crud')}common/decorators/public.decorator';`);
  if (needsRoles) importLines.push(`import { Roles } from '${chassisUp('crud')}common/decorators/roles.decorator';`);
  if (needsCurrentUser) {
    importLines.push(`import { AuthUser, CurrentUser } from '${chassisUp('crud')}common/decorators/current-user.decorator';`);
  }
  if (needsZodPipe) importLines.push(`import { ZodValidationPipe } from '${chassisUp('crud')}common/zod-validation.pipe';`);
  importLines.push(`import { ${model}Service } from './${fileBase}.service';`);
  if (schemaImports.size > 0) {
    importLines.push(`import { ${[...schemaImports].sort().join(', ')} } from '${rootUp('crud')}${def.name}.schema';`);
  }

  // `summary` is spliced in directly AFTER `list` and before anything else.
  // `ROUTE_PATH.detail` is ':id', and Nest matches in declaration order, so a
  // `@Get('summary')` declared after it resolves as `detail('summary')` —
  // a 404-or-worse that no type check catches.
  const methodBlocks = ops.flatMap(({ op, access }) => [
    renderControllerMethod(op, access, model, varName, audited, listFilters, !!scope),
    ...(op === 'list' ? [renderSummaryControllerMethod(access, varName, !!scope)] : []),
  ]);

  const contents =
    `${importLines.join('\n')}\n\n` +
    `@Controller('${basePath}')\n` +
    `export class ${model}Controller {\n` +
    `  constructor(private ${varName}: ${model}Service) {}\n\n` +
    `${methodBlocks.join('\n\n')}\n` +
    `}\n`;

  return { path: `api/src/${def.name}/crud/${fileBase}.controller.ts`, contents };
}

// ---------------------------------------------------------------------------
// <entity>.service.ts — Prisma CRUD + audit stamping + DTO return typing.
// ---------------------------------------------------------------------------

/** The generated ownership guard for a scoped entity. `scopeWhere` resolves
 *  the caller's principal record and returns a Prisma filter; every read and
 *  write funnels through it, so a scoped role can neither see nor touch a row
 *  it does not own. Roles outside the scope are unaffected (empty filter). */
function renderScopeHelper(model: string, scope: { role: string; principal: string; userFk: string; fk: string }): string {
  const principalAccessor = lowerFirst(scope.principal);
  return (
    `  /** Rows the caller owns. A ${scope.role} without a ${scope.principal} record
` +
    `   *  gets 403 rather than an unscoped view — failing closed. */
` +
    `  private async scopeWhere(actor: AuthUser): Promise<Prisma.${model}WhereInput> {
` +
    `    if (actor.role !== '${scope.role}') return {};
` +
    `    const principal = await this.prisma.${principalAccessor}.findFirst({
` +
    `      where: { ${scope.userFk}: actor.id },
` +
    `      select: { id: true },
` +
    `    });
` +
    `    if (!principal) throw new ForbiddenException('No ${scope.principal} record for this account');
` +
    `    return { ${scope.fk}: principal.id };
` +
    `  }

` +
    `  /** The owner id to stamp on create — undefined for unscoped roles. */
` +
    `  private async scopeOwnerId(actor: AuthUser): Promise<string | undefined> {
` +
    `    const where = await this.scopeWhere(actor);
` +
    `    return (where as { ${scope.fk}?: string }).${scope.fk};
` +
    `  }`
  );
}

/**
 * The service's `summary` method — one `count`, one `groupBy` per grouped
 * field and (when there is anything numeric) one `aggregate`, all in a single
 * `$transaction` so every number in a dashboard describes the same instant.
 *
 * A scoped entity narrows by `scopeWhere` exactly as `list` does: a role that
 * can only see its own rows must not be able to count everyone else's.
 */
function renderSummaryServiceMethod(
  model: string,
  accessor: string,
  shape: SummaryShape,
  dateField: string,
  scoped: boolean,
): string {
  // The INTERACTIVE `$transaction(async (tx) => …)`, not the array form.
  // Prisma's `groupBy` generic cannot resolve `GetHavingFields` when the call
  // sits inside a `$transaction([...])` array literal — every one fails to
  // compile with "Type of property 'AND' circularly references itself". Awaited
  // one at a time against `tx`, each call infers on its own, and the queries
  // still share a single snapshot so every number describes the same instant.
  //
  // `orderBy` on each groupBy also makes the tally order deterministic.
  const queries = [
    `      const total = await tx.${accessor}.count({ where });`,
    ...shape.grouped.map(
      (f) =>
        `      const by${f.charAt(0).toUpperCase()}${f.slice(1)} = await tx.${accessor}.groupBy({\n` +
        `        by: ['${f}'],\n` +
        `        where,\n` +
        `        _count: { _all: true },\n` +
        `        orderBy: { ${f}: 'asc' },\n` +
        `      });`,
    ),
    ...(shape.numeric.length > 0
      ? [
          `      const agg = await tx.${accessor}.aggregate({\n` +
            `        where,\n` +
            `        _sum: { ${shape.numeric.map((f) => `${f}: true`).join(', ')} },\n` +
            `        _avg: { ${shape.numeric.map((f) => `${f}: true`).join(', ')} },\n` +
            `      });`,
        ]
      : []),
  ];
  const byEntries = shape.grouped
    .map((f) => `${f}: tally(by${f.charAt(0).toUpperCase()}${f.slice(1)}, '${f}')`)
    .join(', ');
  // `_avg` comes back as a Decimal-ish number or null; `?? 0` keeps the
  // response shape total so a tile never renders "null".
  const sumEntries = shape.numeric.map((f) => `${f}: agg._sum.${f} ?? 0`).join(', ');
  const avgEntries = shape.numeric.map((f) => `${f}: agg._avg.${f} ?? 0`).join(', ');

  return (
    `  async summary(period?: string${scoped ? ', actor?: AuthUser' : ''}): Promise<${model}Summary> {\n` +
    `    const where: Prisma.${model}WhereInput = {};\n` +
    `    const since = periodSince(period);\n` +
    `    if (since) where.${dateField} = { gte: since };\n` +
    (scoped ? `    if (actor) Object.assign(where, await this.scopeWhere(actor));\n` : '') +
    `    return this.prisma.$transaction(async (tx) => {\n` +
    `${queries.join('\n')}\n` +
    `      return {\n` +
    `        total,\n` +
    `        by: { ${byEntries} },\n` +
    `        sum: { ${sumEntries} },\n` +
    `        avg: { ${avgEntries} },\n` +
    `      };\n` +
    `    });\n` +
    `  }`
  );
}

/** One `?q` path -> its Prisma `contains` clause. `title` becomes
 *  `{ title: { contains: filters.q } }`; the nested `patient.lastName` becomes
 *  `{ patient: { lastName: { contains: filters.q } } }`. */
function searchClause(path: string): string {
  const parts = path.split('.');
  return parts.reduceRight((inner, part) => `{ ${part}: ${inner} }`, `{ contains: filters.q }`);
}

/** A parent's child, with everything the write path needs about it. */
export interface NestedChild {
  child: ChildDef;
  /** Prisma delegate for the child model (`orderItem`). */
  accessor: string;
  /** The parent's Prisma relation field (`orderItems`). */
  relationField: string;
  fields: NormalizedField[];
  computed: string[];
}

/**
 * The "resolve then compute" preamble for one child collection: the nested
 * rows as sent, each carrying its own computed values, typed `<Child>Resolved`
 * so the parent's seam receives something the type system vouches for.
 *
 * `src` is the expression yielding the raw rows. `declare: false` assigns to
 * an already-declared binding (update's `let`, set on either branch).
 */
function renderChildResolve(
  nested: NestedChild,
  src: string,
  opts: { pad: string; declare: boolean },
): string {
  const { child, computed } = nested;
  const { pad, declare } = opts;
  // A `for` loop, not `.map` — the seams are async, and `Array.map` with an
  // async callback yields promises, which would be stored as [object Promise].
  const decl = declare ? `${pad}const ${child.as}: ${child.entity}Resolved[] = [];\n` : `${pad}${child.as} = [];\n`;
  return (
    decl +
    `${pad}for (const row of ${src}) {\n` +
    `${pad}  ${child.as}.push({\n` +
    `${pad}    ...row,\n` +
    computed.map((f) => `${pad}    ${f}: await ${computeSeamName(child.entity, f)}(row, tx),\n`).join('') +
    `${pad}  });\n` +
    `${pad}}`
  );
}

/** The Prisma `create:` payload for a resolved child array — each row mapped
 *  through the CHILD's own value expressions, because a nested date arrives as
 *  an ISO string exactly like a top-level one does. The parent FK is omitted:
 *  Prisma sets it from the relation. */
function renderChildCreateData(nested: NestedChild, pad: string): string {
  const rowLines = nested.fields
    .filter((nf) => dataFieldKey(nf) !== nested.child.viaFk)
    .map((nf) => `${pad}    ${dataFieldKey(nf)}: ${dataValueExpr(nf, dataFieldKey(nf), 'row')},`)
    .join('\n');
  return (
    `{\n` +
    `${pad}  create: ${nested.child.as}.map((row) => ({\n` +
    `${rowLines}\n` +
    `${pad}  })),\n` +
    `${pad}}`
  );
}

function renderServiceMethod(
  op: Op,
  model: string,
  accessor: string,
  audited: boolean,
  includeExpr: string | null,
  fields: NormalizedField[],
  listFilters: ListFilters = {},
  scopedFk?: string,
  computed: string[] = [],
  nested: NestedChild[] = [],
): string {
  const includeArg = includeExpr ? `, include: ${includeExpr}` : '';
  const computedSet = new Set(computed);

  /**
   * Unlink a replaced file AFTER the database write commits — never inside a
   * transaction. A filesystem delete cannot be rolled back, so an unlink in an
   * aborting transaction destroys a file the database still points at.
   * `deleteUpload` swallows its own failures: a missing file must not fail a
   * legitimate write.
   */
  const fileFields = fields.filter((nf) => nf.type === 'image' || nf.type === 'file');
  const unlinkReplaced = (pad: string): string =>
    fileFields
      .map(
        (nf) =>
          `${pad}if (dto.${nf.name} !== undefined && existing.${nf.name} && existing.${nf.name} !== dto.${nf.name}) {\n` +
          `${pad}  await deleteUpload(existing.${nf.name});\n` +
          `${pad}}\n`,
      )
      .join('');
  const unlinkAll = (pad: string, src: string): string =>
    fileFields.map((nf) => `${pad}await deleteUpload(${src}.${nf.name});\n`).join('');

  switch (op) {
    case 'list': {
      const whereLines = [
        ...(listFilters.states
          ? [
              `    if (filters.states?.length) {\n` +
                `      // Reject unknown states with a 400 — passing them through to\n` +
                `      // Prisma raises an enum error, i.e. a 500 on user input.\n` +
                `      const unknown = filters.states.filter((s) => !LIST_STATES.includes(s as ${model}State));\n` +
                `      if (unknown.length > 0) {\n` +
                '        throw new BadRequestException(`unknown state(s): ${unknown.join(", ")}`);\n' +
                `      }\n` +
                `      where.state = { in: filters.states as ${model}State[] };\n` +
                `    }`,
            ]
          : []),
        ...(listFilters.own ? [`    if (filters.ownerId) where.createdById = filters.ownerId;`] : []),
        // ?q — one `contains` per searchable path, OR'd together. `where.OR`
        // ANDs with the other keys, so a search narrows WITHIN the current
        // state/own filter rather than replacing it.
        //
        // No `mode: 'insensitive'`: Prisma rejects it on MySQL, whose default
        // utf8mb4_0900_ai_ci collation already compares case-insensitively.
        ...(listFilters.search?.length
          ? [
              `    if (filters.q) {\n` +
                `      where.OR = [\n` +
                listFilters.search.map((p) => `        ${searchClause(p)},`).join('\n') +
                `\n      ];\n` +
                `    }`,
            ]
          : []),
        ...(listFilters.dateField
          ? [
              `    if (filters.from || filters.to) {\n` +
                `      const range: { gte?: Date; lte?: Date } = {};\n` +
                `      for (const [param, raw] of [['from', filters.from], ['to', filters.to]] as const) {\n` +
                `        if (!raw) continue;\n` +
                `        const parsed = new Date(raw);\n` +
                `        if (Number.isNaN(parsed.getTime())) {\n` +
                '          throw new BadRequestException(`invalid ${param} date: ${raw}`);\n' +
                `        }\n` +
                `        if (param === 'from') range.gte = parsed;\n` +
                `        else range.lte = parsed;\n` +
                `      }\n` +
                `      where.${listFilters.dateField} = range;\n` +
                `    }`,
            ]
          : []),
        ...(listFilters.relations ?? []).map(
          (rel) => `    if (filters.${rel.param}) where.${rel.fk} = filters.${rel.param};`,
        ),
        ...(listFilters.facets ?? []).map((facet) =>
          facet.type === 'boolean'
            ? `    if (filters.${facet.field}) {\n` +
              `      // Selecting both options narrows nothing — leave the column alone.\n` +
              `      const values = filters.${facet.field}.split(',');\n` +
              `      if (values.length === 1) where.${facet.field} = values[0] === 'true';\n` +
              `    }`
            : `    if (filters.${facet.field}) {\n` +
              `      const values = filters.${facet.field}.split(',');\n` +
              `      const unknown = values.filter((v) => !(${facetConstName(facet.field)} as readonly string[]).includes(v));\n` +
              `      if (unknown.length > 0) {\n` +
              '        throw new BadRequestException(`unknown ' +
              facet.field +
              ': ${unknown.join(", ")}`);\n' +
              `      }\n` +
              `      where.${facet.field} = { in: values as (typeof ${facetConstName(facet.field)})[number][] };\n` +
              `    }`,
        ),
      ].join('\n');
      const filterProps = [
        ...(listFilters.states ? ['states?: string[]'] : []),
        ...(listFilters.own ? ['ownerId?: string'] : []),
        ...(listFilters.search?.length ? ['q?: string'] : []),
        ...(listFilters.sortable?.length ? ['sort?: string'] : []),
        ...(listFilters.dateField ? ['from?: string', 'to?: string'] : []),
        ...(listFilters.relations ?? []).map((rel) => `${rel.param}?: string`),
        ...(listFilters.facets ?? []).map((facet) => `${facet.field}?: string`),
      ];
      // ?sort=field:dir against a whitelist. An unknown field is a 400, not a
      // silent fallback to createdAt — a typo that quietly sorts by the wrong
      // column is the failure nobody notices.
      // `id` is the tiebreaker on EVERY sort, and it is not decoration.
      // OFFSET pagination runs one query per page, so any two rows tied on the
      // sort column can swap between those queries — the same row comes back
      // on two pages while another is never returned at all. `createdAt` ties
      // constantly (anything bulk-inserted shares a timestamp), so without a
      // unique final key the page boundaries are simply unsound.
      const orderByLines = listFilters.sortable?.length
        ? `    let orderBy: Prisma.${model}OrderByWithRelationInput[] = [{ createdAt: 'desc' }, { id: 'asc' }];\n` +
          `    if (filters.sort) {\n` +
          `      const [field, dir] = filters.sort.split(':');\n` +
          `      if (!(SORTABLE as readonly string[]).includes(field)) {\n` +
          '        throw new BadRequestException(`unknown sort field: ${field}`);\n' +
          `      }\n` +
          `      orderBy = [\n` +
          `        { [field]: dir === 'asc' ? 'asc' : 'desc' } as Prisma.${model}OrderByWithRelationInput,\n` +
          `        { id: 'asc' },\n` +
          `      ];\n` +
          `    }\n`
        : '';
      // `orderBy` (shorthand) when the whitelist made it a local, else the
      // literal — `orderBy: orderBy` would be a lint-flagged redundancy.
      const orderByLine = orderByLines
        ? `        orderBy,\n`
        : `        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],\n`;
      // An entity with no filters still takes the argument (as an empty object
      // type) so the controller's call shape is identical either way.
      const filterType = filterProps.length > 0 ? `{ ${filterProps.join('; ')} }` : 'Record<string, never>';
      const actorParam = scopedFk ? `    actor: AuthUser,\n` : '';
      const scopeLine = scopedFk ? `    Object.assign(where, await this.scopeWhere(actor));\n` : '';
      // The page is narrowed by the QUERY (skip/take + a sibling count), not by
      // slicing a fully-loaded table in Node — the latter reads every row on
      // every request and makes ?limit a response-size knob rather than a
      // query one. Filters are likewise applied in the query: the client-side
      // equivalent silently drops matches past the page limit.
      return (
        `  async list(\n` +
        actorParam +
        `    page?: number,\n` +
        `    limit?: number,\n` +
        `    filters: ${filterType} = {},\n` +
        `  ): Promise<PaginatedResponse<${model}Dto>> {\n` +
        `    const where: Prisma.${model}WhereInput = {};\n` +
        (whereLines ? `${whereLines}\n` : '') +
        scopeLine +
        orderByLines +
        `    const take = positiveOr(limit, 10);\n` +
        `    const [rows, total] = await this.prisma.$transaction([\n` +
        `      this.prisma.${accessor}.findMany({\n` +
        `        where,\n` +
        (includeExpr ? `        include: ${includeExpr},\n` : '') +
        orderByLine +
        `        skip: (positiveOr(page, 1) - 1) * take,\n` +
        `        take,\n` +
        `      }),\n` +
        `      this.prisma.${accessor}.count({ where }),\n` +
        `    ]);\n` +
        `    return paginated(rows, total, page, limit);\n` +
        `  }`
      );
    }

    case 'detail':
      if (!scopedFk) {
        return (
          `  async detail(id: string): Promise<${model}Dto> {\n` +
          `    const found = await this.prisma.${accessor}.findUnique({ where: { id }${includeArg} });\n` +
          `    if (!found) throw new NotFoundException('${model} not found');\n` +
          `    return found;\n` +
          `  }`
        );
      }
      return (
        `  async detail(id: string, actor: AuthUser): Promise<${model}Dto> {\n` +
        `    // findFirst + scope, not findUnique: a row owned by someone else\n` +
        `    // must read as absent, never as forbidden — 403 would confirm it exists.\n` +
        `    const found = await this.prisma.${accessor}.findFirst({\n` +
        `      where: { id, ...(await this.scopeWhere(actor)) }${includeArg ? `,\n      include: ${includeExpr}` : ''},\n` +
        `    });\n` +
        `    if (!found) throw new NotFoundException('${model} not found');\n` +
        `    return found;\n` +
        `  }`
      );

    case 'create': {
      const params = [
        audited ? `dto: ${model}CreateDto, userId: string | null` : `dto: ${model}CreateDto`,
        ...(scopedFk ? ['actor: AuthUser | null'] : []),
      ].join(', ');

      // Every `data:` line, built at whatever indent the caller needs — the
      // nested form sits two levels deeper inside the transaction callback.
      // A computed field is never read from the payload: the schema strips it
      // from the DTO entirely, and its value comes from the seam call below.
      const dataBody = (pad: string): string =>
        [
          ...fields
            .filter((nf) => !computedSet.has(nf.name))
            .map((nf) => `${pad}${dataFieldKey(nf)}: ${dataValueExpr(nf, dataFieldKey(nf))},`),
          ...computed.map(
            (f) =>
              `${pad}${f}: await ${computeSeamName(model, f)}(dto` +
              `${nested.length ? `, ${nested.map((n) => n.child.as).join(', ')}` : ''}, tx),`,
          ),
          ...(audited ? [`${pad}createdById: userId,`, `${pad}updatedById: userId,`] : []),
          // The owner comes from the caller, never the payload — otherwise a
          // scoped role could create rows under someone else's ownership.
          ...(scopedFk ? [`${pad}...(ownerId ? { ${scopedFk}: ownerId } : {}),`] : []),
          ...nested.map((n) => `${pad}${n.relationField}: ${renderChildCreateData(n, pad)},`),
        ].join('\n');

      // A null actor (a public checkout) is unscoped: the caller supplied the
      // owner explicitly and there is no session to derive one from.
      const ownerLine = scopedFk ? `    const ownerId = actor ? await this.scopeOwnerId(actor) : undefined;\n` : '';

      // Plain path — no children, so nothing to keep consistent across rows
      // and no transaction to justify.
      if (nested.length === 0 && computed.length === 0) {
        return (
          `  async create(${params}): Promise<${model}Dto> {\n` +
          ownerLine +
          `    const created = await this.prisma.${accessor}.create({\n` +
          `      data: {\n${dataBody('        ')}\n      },\n` +
          (includeExpr ? `      include: ${includeExpr},\n` : '') +
          `    });\n` +
          `    return created;\n` +
          `  }`
        );
      }

      // Computed fields but no children: still a transaction, because the
      // seam is handed `tx` so it can read a current value (a variant's price)
      // in the same transaction that writes the row.
      if (nested.length === 0) {
        return (
          `  async create(${params}): Promise<${model}Dto> {\n` +
          ownerLine +
          `    return this.prisma.$transaction(async (tx) => {\n` +
          `      return tx.${accessor}.create({\n` +
          `        data: {\n${dataBody('          ')}\n        },\n` +
          (includeExpr ? `        include: ${includeExpr},\n` : '') +
          `      });\n` +
          `    });\n` +
          `  }`
        );
      }

      // Parent + lines in ONE transaction: a rejected line must not be able to
      // leave a half-written parent behind. Children resolve first, because
      // the parent's own compute reads them.
      return (
        `  async create(${params}): Promise<${model}Dto> {\n` +
        ownerLine +
        `    return this.prisma.$transaction(async (tx) => {\n` +
        `${nested.map((n) => renderChildResolve(n, `(dto.${n.child.as} ?? [])`, { pad: '      ', declare: true })).join('\n')}\n` +
        `      return tx.${accessor}.create({\n` +
        `        data: {\n${dataBody('          ')}\n        },\n` +
        (includeExpr ? `        include: ${includeExpr},\n` : '') +
        `      });\n` +
        `    });\n` +
        `  }`
      );
    }

    case 'update': {
      const params = [
        audited ? `id: string, dto: ${model}UpdateDto, userId: string` : `id: string, dto: ${model}UpdateDto`,
        ...(scopedFk ? ['actor: AuthUser'] : []),
      ].join(', ');
      const dataBody = (pad: string): string =>
        [
          ...fields
            .filter((nf) => !computedSet.has(nf.name))
            .map(
              (nf) =>
                `${pad}...(dto.${dataFieldKey(nf)} !== undefined && ` +
                `{ ${dataFieldKey(nf)}: ${dataValueExpr(nf, dataFieldKey(nf))} }),`,
            ),
          // Recomputed unconditionally, NOT only when children were sent:
          // changing shippingCents alone must move the total.
          ...computed.map(
            (f) =>
              `${pad}${f}: await ${computeSeamName(model, f)}(merged` +
              `${nested.length ? `, ${nested.map((n) => n.child.as).join(', ')}` : ''}, tx),`,
          ),
          ...(audited ? [`${pad}updatedById: userId,`] : []),
          ...nested.map(
            (n) => `${pad}...(dto.${n.child.as} ? { ${n.relationField}: ${renderChildCreateData(n, pad)} } : {}),`,
          ),
        ].join('\n');

      const scopeWhere = scopedFk ? `, ...(await this.scopeWhere(actor))` : '';
      const finder = scopedFk ? 'findFirst' : 'findUnique';
      const childInclude = nested.length > 0 ? `, include: { ${nested.map((n) => `${n.relationField}: true`).join(', ')} }` : '';
      // The seam wants a whole record; `dto` is partial on update. Merging the
      // stored row under it gives "the record as it will be" — a coercion,
      // because `existing` holds Dates where the DTO holds ISO strings, and
      // the seam only ever reads the scalars it names.
      const mergedLine =
        computed.length > 0
          ? `      const merged = { ...existing, ...dto } as unknown as ${model}CreateDto;\n`
          : '';

      if (nested.length === 0 && computed.length === 0) {
        return (
          `  async update(${params}): Promise<${model}Dto> {\n` +
          `    const existing = await this.prisma.${accessor}.${finder}({ where: { id${scopeWhere} } });\n` +
          `    if (!existing) throw new NotFoundException('${model} not found');\n` +
          `    const updated = await this.prisma.${accessor}.update({\n` +
          `      where: { id },\n` +
          `      data: {\n${dataBody('        ')}\n      },\n` +
          (includeExpr ? `      include: ${includeExpr},\n` : '') +
          `    });\n` +
          unlinkReplaced('    ') +
          `    return updated;\n` +
          `  }`
        );
      }

      // Computed but childless — same reason as create: the seam needs `tx`.
      // The unlink stays OUTSIDE the transaction; a filesystem delete cannot
      // be rolled back.
      if (nested.length === 0) {
        return (
          `  async update(${params}): Promise<${model}Dto> {\n` +
          `    const existing = await this.prisma.${accessor}.${finder}({ where: { id${scopeWhere} } });\n` +
          `    if (!existing) throw new NotFoundException('${model} not found');\n` +
          `    const updated = await this.prisma.$transaction(async (tx) => {\n` +
          (mergedLine ? mergedLine : '') +
          `      return tx.${accessor}.update({\n` +
          `        where: { id },\n` +
          `        data: {\n${dataBody('          ')}\n        },\n` +
          (includeExpr ? `        include: ${includeExpr},\n` : '') +
          `      });\n` +
          `    });\n` +
          unlinkReplaced('    ') +
          `    return updated;\n` +
          `  }`
        );
      }

      // `dto.<children>` absent leaves the rows alone; present replaces them
      // all. Either way the parent's computed values are recomputed from
      // whichever set is now current.
      const resolves = nested
        .map(
          (n) =>
            `      let ${n.child.as}: ${n.child.entity}Resolved[];\n` +
            `      if (dto.${n.child.as}) {\n` +
            `        await tx.${n.accessor}.deleteMany({ where: { ${n.child.viaFk}: id } });\n` +
            `${renderChildResolve(n, `dto.${n.child.as}`, { pad: '        ', declare: false })}\n` +
            `      } else {\n` +
            `        // Already-stored rows; their computed columns are current.\n` +
            `        ${n.child.as} = existing.${n.relationField} as unknown as ${n.child.entity}Resolved[];\n` +
            `      }`,
        )
        .join('\n');

      return (
        `  async update(${params}): Promise<${model}Dto> {\n` +
        `    return this.prisma.$transaction(async (tx) => {\n` +
        `      const existing = await tx.${accessor}.${finder}({ where: { id${scopeWhere} }${childInclude} });\n` +
        `      if (!existing) throw new NotFoundException('${model} not found');\n` +
        `${resolves}\n` +
        mergedLine +
        `      return tx.${accessor}.update({\n` +
        `        where: { id },\n` +
        `        data: {\n${dataBody('          ')}\n        },\n` +
        (includeExpr ? `        include: ${includeExpr},\n` : '') +
        `      });\n` +
        `    });\n` +
        `  }`
      );
    }

    case 'delete':
      return (
        `  async delete(id: string${scopedFk ? ', actor: AuthUser' : ''}): Promise<void> {\n` +
        (scopedFk
          ? `    const existing = await this.prisma.${accessor}.findFirst({ where: { id, ...(await this.scopeWhere(actor)) } });\n`
          : `    const existing = await this.prisma.${accessor}.findUnique({ where: { id } });\n`) +
        `    if (!existing) throw new NotFoundException('${model} not found');\n` +
        `    await this.prisma.${accessor}.delete({ where: { id } });\n` +
        unlinkAll('    ', 'existing') +
        `  }`
      );
  }
}

function emitService(
  def: ModuleDef,
  entity: EntityDef,
  fields: NormalizedField[],
  workflow?: Workflow,
  scopes: Scope[] = [],
): EmitFile {
  const model = entity.model;
  const listFilters = listFiltersFor(entity, fields, workflow);
  const scope = scopeFor(model, scopes);
  const accessor = lowerFirst(model); // Prisma Client's model delegate, e.g. `this.prisma.product`
  const fileBase = kebabCase(model);
  const ops = exposedOps(entity, def);
  const audited = !!entity.audit;

  const relations = fields.filter((f) => f.type === 'relation');
  // Select only the id + the target's label columns — matches the response
  // schema's nested relation shape (`renderEntitySchemaBlock`'s
  // `relationLines`, built from the same `relationStubColumns`) instead of
  // loading (and typing) the full related row.
  const opSet = new Set(ops.map((o) => o.op));
  const needsNotFound = opSet.has('detail') || opSet.has('update') || opSet.has('delete');

  // This entity's children, with everything the write path needs about each.
  const nested: NestedChild[] = (childrenOf(def).get(model) ?? []).map((child) => {
    const childEntity = def.entities.find((e) => e.model === child.entity) as EntityDef;
    return {
      child,
      accessor: lowerFirst(child.entity),
      // emit/prisma.ts names the back-relation from `as`, so one word
      // serves the payload, the include and the response alike.
      relationField: child.as,
      fields: normalizeEntityFields(childEntity, resolveRelationLabels(def)),
      computed: childEntity.computed ?? [],
    };
  });
  const computed = entity.computed ?? [];

  // A parent RETURNS its children. Without this an edit form renders zero
  // rows, and since the client submits the array it holds, saving would wipe
  // every existing line — replace-all is only safe if the client was shown
  // what it is replacing.
  const includeParts = [
    ...relations.map(
      (r) => `${r.name}: { select: { ${relationStubColumns(r).map((c) => `${c}: true`).join(', ')} } }`,
    ),
    ...nested.map((n) => `${n.relationField}: true`),
  ];
  const includeExpr = includeParts.length > 0 ? `{ ${includeParts.join(', ')} }` : null;

  const schemaTypes = new Set<string>();
  if (opSet.has('create')) schemaTypes.add(`${model}CreateDto`);
  if (opSet.has('update')) schemaTypes.add(`${model}UpdateDto`);
  if (opSet.has('list')) schemaTypes.add(`${model}Summary`);
  // `update` merges the stored row into a CreateDto for the seam, so it needs
  // that type even when it doesn't otherwise.
  if (computed.length > 0) schemaTypes.add(`${model}CreateDto`);
  for (const n of nested) schemaTypes.add(`${n.child.entity}Resolved`);
  schemaTypes.add(`${model}Dto`);

  const listValidatesStates = opSet.has('list') && !!listFilters.states;
  // A 400 can come from three places now: an unknown state, an unknown sort
  // field, or an unparseable from/to date.
  const listRejectsInput =
    opSet.has('list') &&
    (listValidatesStates ||
      !!listFilters.sortable?.length ||
      !!listFilters.dateField ||
      (listFilters.facets ?? []).some((f) => f.type === 'enum'));
  const nestSvcImports = [
    'Injectable',
    ...(listRejectsInput ? ['BadRequestException'] : []),
    ...(scope ? ['ForbiddenException'] : []),
    ...(needsNotFound ? ['NotFoundException'] : []),
  ].sort();
  const importLines: string[] = [`import { ${nestSvcImports.join(', ')} } from '@nestjs/common';`];
  if (opSet.has('list') || scope) {
    // `list` always declares `where: Prisma.<M>WhereInput` now (the unfiltered
    // fork is gone), so Prisma's types are needed whenever a list exists — not
    // only when a filter narrows it. A state filter additionally casts to the
    // generated enum.
    const prismaTypes = [...(listFilters.states ? [`${model}State`] : []), 'Prisma'];
    importLines.push(`import type { ${prismaTypes.join(', ')} } from '@prisma/client';`);
  }
  if (scope) importLines.push(`import type { AuthUser } from '${chassisUp('crud')}common/decorators/current-user.decorator';`);
  importLines.push(`import { PrismaService } from '${chassisUp('crud')}prisma/prisma.service';`);
  if (opSet.has('list')) {
    importLines.push(
      `import { paginated, PaginatedResponse, periodSince, positiveOr, tally } from '${chassisUp('crud')}common/pagination';`,
    );
  }
  // Orphan cleanup for image/file columns.
  if (fields.some((nf) => nf.type === 'image' || nf.type === 'file') && (opSet.has('update') || opSet.has('delete'))) {
    importLines.push(`import { deleteUpload } from '${chassisUp('crud')}common/storage';`);
  }
  importLines.push(`import { ${[...schemaTypes].sort().join(', ')} } from '${rootUp('crud')}${def.name}.schema';`);

  // Compute seams — this entity's own, plus each child's (the parent resolves
  // its lines before computing over them). The `[owned]` seams file finally
  // has generated importers.
  const seamNames = [
    ...computed.map((f) => computeSeamName(model, f)),
    ...nested.flatMap((n) => n.computed.map((f) => computeSeamName(n.child.entity, f))),
  ].sort();
  if (seamNames.length > 0) {
    importLines.push(`import { ${seamNames.join(', ')} } from '../seams/${def.name}.seams';`);
  }

  const summaryShape = summaryShapeFor(fields, workflow);
  const methodBlocks = ops.flatMap(({ op }) => [
    renderServiceMethod(op, model, accessor, audited, includeExpr, fields, listFilters, scope?.fk, computed, nested),
    // `summary` rides with `list`: same access, same scoping, same date column.
    ...(op === 'list'
      ? [
          renderSummaryServiceMethod(
            model,
            accessor,
            summaryShape,
            listFilters.dateField ?? 'createdAt',
            !!scope,
          ),
        ]
      : []),
  ]);
  if (scope) methodBlocks.unshift(renderScopeHelper(model, scope));

  const statesConst = listValidatesStates
    ? `/** The subject's workflow states — the only values ?state= accepts. */\n` +
      `const LIST_STATES: ${model}State[] = [${(listFilters.states ?? []).map((s) => `'${s}'`).join(', ')}];\n\n`
    : '';

  const sortableConst =
    opSet.has('list') && listFilters.sortable?.length
      ? `/** The only columns ?sort= accepts — the list's own scalars, plus\n` +
        ` *  createdAt. Relations are absent by design (see the spec's\n` +
        ` *  Limitations: sorting by a relation's label needs a nested orderBy). */\n` +
        `const SORTABLE = [${listFilters.sortable.map((s) => `'${s}'`).join(', ')}] as const;\n\n`
      : '';

  // One whitelist per enum facet, same role as LIST_STATES: an unrecognised
  // value must be a 400, not a Prisma enum error surfacing as a 500.
  const facetConsts =
    opSet.has('list')
      ? (listFilters.facets ?? [])
          .filter((f) => f.type === 'enum')
          .map(
            (f) =>
              `/** The only values ?${f.field}= accepts. */\n` +
              `const ${facetConstName(f.field)} = [${f.values.map((v) => `'${v}'`).join(', ')}] as const;\n\n`,
          )
          .join('')
      : '';

  const contents =
    `${importLines.join('\n')}\n\n` +
    statesConst +
    sortableConst +
    facetConsts +
    `@Injectable()\n` +
    `export class ${model}Service {\n` +
    `  constructor(private prisma: PrismaService) {}\n\n` +
    `${methodBlocks.join('\n\n')}\n` +
    `}\n`;

  return { path: `api/src/${def.name}/crud/${fileBase}.service.ts`, contents };
}

// ---------------------------------------------------------------------------
// Workflow emitters — the state-machine surface per workflow (spec:
// docs/superpowers/specs/2026-07-30-workflow-codegen-design.md): a machine
// const (the JSON embedded as `as const` — single source for the service,
// the web copy, and the diagram), a controller mounted on the SUBJECT's base
// path (Nest happily mounts two controllers on one prefix), and a service
// whose `apply` runs the whole transition in one $transaction.
// ---------------------------------------------------------------------------

/** `guard<PascalAction>` / `effect<PascalAction>` — the `[owned]` seam stub
 *  names a workflow's NL annotations scaffold (emit/scaffold.ts) and the
 *  service's dispatch maps import. Kept here as the naming source of truth
 *  for this emitter; scaffold.ts mirrors it (per-file helper convention). */
function seamStubName(kind: 'guard' | 'effect', action: string): string {
  return `${kind}${action.charAt(0).toUpperCase()}${action.slice(1)}`;
}

/** Renders the machine object literal — states/roles as single-quoted
 *  identifiers (codebase convention), NL guard/effect strings JSON-quoted
 *  (they contain arbitrary prose). */
function renderMachineLiteral(wf: Workflow): string {
  const q = (s: string) => `'${s}'`;
  const list = (xs: string[]) => `[${xs.map(q).join(', ')}]`;
  const transitions = wf.transitions
    .map((t) => {
      const parts = [
        `action: ${q(t.action)}`,
        `from: ${list(t.from)}`,
        `to: ${q(t.to)}`,
        `roles: ${list(t.roles)}`,
      ];
      if (t.guard) parts.push(`guard: ${JSON.stringify(t.guard)}`);
      if (t.effect) parts.push(`effect: ${JSON.stringify(t.effect)}`);
      // Compiled rule keys, phrased once at generate time — the diagram reads
      // these rather than re-deriving them, so it can never disagree with
      // what rules.ts enforces.
      const rules = ruleSummary(t);
      if (rules.length > 0) parts.push(`rules: ${JSON.stringify(rules)}`);
      return `    { ${parts.join(', ')} },`;
    })
    .join('\n');
  return (
    `{\n` +
    `  name: ${q(wf.name)},\n` +
    `  subject: ${q(wf.subject)},\n` +
    `  initial: ${q(wf.initial)},\n` +
    `  states: ${list(wf.states)},\n` +
    `  final: ${list(wf.final)},\n` +
    `  transitions: [\n${transitions}\n  ],\n` +
    `}`
  );
}

/**
 * `<Wf><Action>Body` — the wire shape of a transition that needs values, one
 * per action whose `pre.requireFields` names any.
 *
 * The fields are REQUIRED here even when the column itself is nullable: the
 * transition rejects an empty one anyway, so demanding it in the schema turns a
 * server round-trip into an inline form error. Same lines the create schema
 * uses (`writeZodLine`), so the dialog and the record editor send the same
 * shapes for the same columns.
 */
function renderTransitionBodies(wfPascal: string, wf: Workflow, subjectFields: NormalizedField[]): string[] {
  return wf.transitions.flatMap((t) => {
    const fields = transitionFormFields(t, subjectFields);
    if (fields.length === 0) return [];
    const cls = `${wfPascal}${pascalCase(t.action)}Body`;
    const lines = fields.map((nf) => `    ${writeZodLine({ ...nf, optional: false })},`);
    return [
      `/** ${t.action} — pre.requireFields: ${fields.map((f) => f.name).join(', ')}. */\n` +
        `export const ${cls} = ${wfPascal}TransitionBody.extend({\n` +
        `  fields: z.object({\n${lines.join('\n')}\n  }),\n` +
        `});\n` +
        `export type ${cls}Dto = z.infer<typeof ${cls}>;`,
    ];
  });
}

function emitWorkflowMachine(def: ModuleDef, wf: Workflow, subjectFields: NormalizedField[]): EmitFile {
  const wfPascal = pascalCase(wf.name);
  const machineVar = `${wf.name}Machine`;
  const bodies = renderTransitionBodies(wfPascal, wf, subjectFields);

  const contents =
    `import { z } from 'zod';\n` +
    `import type { ${wf.subject}, Prisma } from '@prisma/client';\n` +
    `import type { AuthUser } from '${chassisUp('workflows')}common/decorators/current-user.decorator';\n\n` +
    `/** The ${wf.name} state machine — generated from template/modules/${def.name}.workflow.json.\n` +
    ` *  Single source for the transition service, the web copy, and the diagram page. */\n` +
    `export const ${machineVar} = ${renderMachineLiteral(wf)} as const;\n\n` +
    `export type ${wfPascal}State = (typeof ${machineVar}.states)[number];\n` +
    `export type ${wfPascal}Action = (typeof ${machineVar}.transitions)[number]['action'];\n\n` +
    `export const ${wfPascal}TransitionBody = z.object({ note: z.string().nullish() });\n` +
    `export type ${wfPascal}TransitionBodyDto = z.infer<typeof ${wfPascal}TransitionBody>;\n\n` +
    (bodies.length > 0 ? `${bodies.join('\n\n')}\n\n` : '') +
    `/** Guard/effect context — guards see the pre-transition row, effects the\n` +
    ` *  post-transition row; both run inside apply's $transaction (use ctx.tx\n` +
    ` *  for any reads/writes that must be atomic with the transition). */\n` +
    `export interface ${wfPascal}Ctx {\n` +
    `  tx: Prisma.TransactionClient;\n` +
    `  row: ${wf.subject};\n` +
    `  from: ${wfPascal}State;\n` +
    `  to: ${wfPascal}State;\n` +
    `  action: ${wfPascal}Action;\n` +
    `  actor: AuthUser;\n` +
    `  note?: string | null;\n` +
    `}\n`;

  return { path: `api/src/${def.name}/workflows/${kebabCase(wfPascal)}.machine.ts`, contents };
}

// ---------------------------------------------------------------------------
// <wf>.rules.ts — the [gen] half of a transition's behaviour
// ---------------------------------------------------------------------------

/**
 * `requireNote` — 21 uses across the catalog, the single most repeated rule.
 * `true` takes the derived message; a string is the message verbatim.
 */
function renderRequireNote(t: WorkflowTransition): string[] {
  const rule = t.pre?.requireNote;
  if (rule === undefined) return [];
  const message = typeof rule === 'string' ? rule : `A note is required to ${t.action} this record`;
  return [
    `    if (!ctx.note?.trim()) {`,
    `      throw new BadRequestException(${JSON.stringify(message)});`,
    `    }`,
  ];
}

/**
 * `requireFields` — the subject field must be set and non-empty.
 *
 * A relation is named by its RELATION field (`driver`), not its FK column:
 * that is what the def declares and what the author reads. The row Prisma
 * hands back carries the FK, so the emitted check reads `driverId`.
 */
function renderRequireFields(wf: Workflow, t: WorkflowTransition, subjectFields: NormalizedField[]): string[] {
  const out: string[] = [];
  for (const name of t.pre?.requireFields ?? []) {
    const nf = subjectFields.find((f) => f.name === name);
    const col = nf?.type === 'relation' ? `${name}Id` : name;
    // The empty-string arm only type-checks on a string column — comparing a
    // number or a date to '' is a TS2367, not a runtime nicety.
    const stringy = nf === undefined || nf.type === 'relation' || nf.type === 'string' || nf.type === 'text';
    const checks = [`ctx.row.${col} === null`, `ctx.row.${col} === undefined`];
    if (stringy) checks.push(`ctx.row.${col} === ''`);
    const msg = `${label(name)} is required before you can ${t.action} this ${label(wf.subject).toLowerCase()}`;
    out.push(
      `    if (${checks.join(' || ')}) {`,
      `      throw new BadRequestException(${JSON.stringify(msg)});`,
      `    }`,
    );
  }
  return out;
}

/** `range` — numeric bounds on an int/money column of the subject. */
function renderRange(t: WorkflowTransition): string[] {
  const out: string[] = [];
  for (const r of t.pre?.range ?? []) {
    const bounds: string[] = [];
    if (r.min !== undefined) bounds.push(`ctx.row.${r.field} < ${r.min}`);
    if (r.max !== undefined) bounds.push(`ctx.row.${r.field} > ${r.max}`);
    const range =
      r.min !== undefined && r.max !== undefined
        ? `between ${r.min} and ${r.max}`
        : r.min !== undefined
          ? `at least ${r.min}`
          : `at most ${r.max}`;
    const msg = r.message ?? `${label(r.field)} must be ${range}`;
    out.push(
      `    if (${bounds.join(' || ')}) {`,
      `      throw new BadRequestException(${JSON.stringify(msg)});`,
      `    }`,
    );
  }
  return out;
}

/**
 * `relatedState` — the only precondition that reads the database, so it is
 * emitted last (cheap in-memory checks reject first).
 *
 * The read goes through `ctx.tx`, which is what makes it atomic with the
 * transition: a related row changed by a concurrent transaction between the
 * check and the write cannot slip through. The derived message selects the
 * target's own label columns, so it names the row ("Marcus Bell is SUSPENDED")
 * rather than printing an id — matching the hand-written messages it replaces.
 */
function renderRelatedState(
  def: ModuleDef,
  t: WorkflowTransition,
  subjectFields: NormalizedField[],
  workflows: Workflow[],
): string[] {
  const out: string[] = [];
  for (const r of t.pre?.relatedState ?? []) {
    const nf = subjectFields.find((f) => f.name === r.relation)!;
    const target = def.entities.find((e) => e.model === nf.relation)!;
    const accessor = lowerFirst(target.model);
    // A workflow subject's state lives in the generated `state` column; any
    // other model's in its authored `status` enum. validateRules already
    // proved every named value is legal for whichever this is.
    const col = workflows.some((w) => w.subject === target.model) ? 'state' : 'status';
    const labels = labelFieldsOf(nf).filter((f) => f !== 'id');
    const select = [...new Set([...labels, col])].map((f) => `${f}: true`).join(', ');
    const naming = labels.map((f) => '${related.' + f + '}').join(' ');
    const subject = naming ? naming : label(r.relation);
    const msg = r.message
      ? JSON.stringify(r.message)
      : '`' + `${subject} is ` + '${related.' + col + '}' + ` — must be ${r.in.join(' or ')}` + '`';
    out.push(
      `    {`,
      `      const related = ctx.row.${r.relation}Id`,
      `        ? await ctx.tx.${accessor}.findUnique({ where: { id: ctx.row.${r.relation}Id }, select: { ${select} } })`,
      `        : null;`,
      `      if (!related) {`,
      `        throw new BadRequestException(${JSON.stringify(`This record has no ${label(r.relation).toLowerCase()}`)});`,
      `      }`,
      `      if (!${JSON.stringify(r.in)}.includes(related.${col})) {`,
      `        throw new ConflictException(${msg});`,
      `      }`,
      `    }`,
    );
  }
  return out;
}

/** `stamp` — set datetime columns on the subject to now. */
function renderStamp(wf: Workflow, t: WorkflowTransition): string[] {
  const names = t.post?.stamp ?? [];
  if (names.length === 0) return [];
  const data = names.map((n) => `${n}: new Date()`).join(', ');
  return [
    `    await ctx.tx.${lowerFirst(wf.subject)}.update({ where: { id: ctx.row.id }, data: { ${data} } });`,
  ];
}

/**
 * `cascade` — bulk-settle related rows, and when they belong to another
 * workflow, write that workflow's history rows too.
 *
 * The history insert is not optional: `validateCascade` refuses a cascade onto
 * a workflow subject that names no `action`, and proves the triple is a legal
 * transition of that machine. Settling in bulk rather than calling the other
 * workflow's service is deliberate — a nested apply() would open a second
 * transaction and re-check guards that do not apply to a bulk settle.
 */
function renderCascade(def: ModuleDef, wf: Workflow, t: WorkflowTransition, workflows: Workflow[]): string[] {
  const out: string[] = [];
  for (const c of t.post?.cascade ?? []) {
    const target = def.entities.find((e) => e.model === c.entity)!;
    const targetWf = workflows.find((w) => w.subject === c.entity);
    const accessor = lowerFirst(target.model);
    const fk = `${c.via ?? lowerFirst(wf.subject)}Id`;
    const col = targetWf ? 'state' : (c.field ?? 'status');
    const where = `{ ${fk}: ctx.row.id, ${col}: { in: ${JSON.stringify(c.from)} } }`;

    if (!targetWf) {
      out.push(
        `    await ctx.tx.${accessor}.updateMany({ where: ${where}, data: { ${col}: ${JSON.stringify(c.to)} } });`,
      );
      continue;
    }

    const historyAccessor = lowerFirst(`${pascalCase(targetWf.name)}Transition`);
    const note = c.note
      ? '`' +
        c.note.replace(/\{note\}/g, '${ctx.note?.trim() ?? \'\'}').replace(/\{subject\}/g, wf.subject) +
        '`'
      : 'null';
    out.push(
      `    {`,
      `      const settled = await ctx.tx.${accessor}.findMany({ where: ${where}, select: { id: true, ${col}: true } });`,
      `      if (settled.length > 0) {`,
      `        await ctx.tx.${accessor}.updateMany({ where: ${where}, data: { ${col}: ${JSON.stringify(c.to)} } });`,
      `        await ctx.tx.${historyAccessor}.createMany({`,
      `          data: settled.map((settledRow) => ({`,
      `            ${accessor}Id: settledRow.id,`,
      `            from: settledRow.${col},`,
      `            to: ${JSON.stringify(c.to)},`,
      `            action: ${JSON.stringify(c.action)},`,
      `            actorId: ctx.actor.id,`,
      `            note: ${note},`,
      `          })),`,
      `        });`,
      `      }`,
      `    }`,
    );
  }
  return out;
}

/**
 * Compiles a workflow's `pre`/`post` keys into named dispatch maps.
 *
 * `[gen]`: regenerated every run and never hand-edited — the English half
 * lives in `../seams/<wf>.guards.ts` and is dispatched separately. Emitted for
 * every workflow, with empty maps when the JSON declares no keys, so the
 * service's shape never varies between modules.
 */
function emitWorkflowRules(def: ModuleDef, wf: Workflow, workflows: Workflow[]): EmitFile {
  const wfPascal = pascalCase(wf.name);
  const wfKebab = kebabCase(wfPascal);
  const subjectEntity = def.entities.find((e) => e.model === wf.subject)!;
  const subjectFields = normalizeEntityFields(subjectEntity, resolveRelationLabels(def));

  const exceptions = new Set<string>();
  const preBodies: string[] = [];
  const postBodies: string[] = [];
  for (const t of wf.transitions) {
    // Order within a transition: no-DB checks first, the one that reads last.
    const preLines = [
      ...renderRequireNote(t),
      ...renderRequireFields(wf, t, subjectFields),
      ...renderRange(t),
      ...renderRelatedState(def, t, subjectFields, workflows),
    ];
    if (preLines.length > 0) {
      preBodies.push(`  ${t.action}: async (ctx: ${wfPascal}Ctx): Promise<void> => {\n${preLines.join('\n')}\n  },`);
      exceptions.add('BadRequestException');
      if ((t.pre?.relatedState ?? []).length > 0) exceptions.add('ConflictException');
    }
    const postLines = [...renderStamp(wf, t), ...renderCascade(def, wf, t, workflows)];
    if (postLines.length > 0) {
      postBodies.push(`  ${t.action}: async (ctx: ${wfPascal}Ctx): Promise<void> => {\n${postLines.join('\n')}\n  },`);
    }
  }

  const dispatchType = `Partial<Record<${wfPascal}Action, (ctx: ${wfPascal}Ctx) => Promise<void>>>`;
  const map = (entries: string[]) => (entries.length > 0 ? `{\n${entries.join('\n')}\n}` : '{}');

  const contents =
    (exceptions.size > 0 ? `import { ${[...exceptions].sort().join(', ')} } from '@nestjs/common';\n` : '') +
    `import type { ${wfPascal}Action, ${wfPascal}Ctx } from './${wfKebab}.machine';\n\n` +
    `/** Compiled from the "pre"/"post" keys in template/modules/${def.name}.workflow.json.\n` +
    ` *  Deterministic and regenerated every run — hand-written logic belongs in\n` +
    ` *  ../seams/${wfKebab}.guards.ts, which runs immediately after each map here. */\n` +
    `export const preRules: ${dispatchType} = ${map(preBodies)};\n\n` +
    `export const postRules: ${dispatchType} = ${map(postBodies)};\n`;

  return { path: `api/src/${def.name}/workflows/${wfKebab}.rules.ts`, contents };
}

function emitWorkflowController(
  def: ModuleDef,
  wf: Workflow,
  subjectEntity: EntityDef,
  subjectFields: NormalizedField[],
  scopes: Scope[] = [],
): EmitFile {
  const wfPascal = pascalCase(wf.name);
  const wfKebab = kebabCase(wfPascal);
  const serviceVar = wf.name;
  // A scoped subject's counts and history are per-caller reads, so they take
  // the signed-in user — the service narrows them to the rows it owns.
  const scoped = scopeFor(wf.subject, scopes) !== undefined;
  const basePath = `${def.name}/${pluralize(kebabCase(wf.subject))}`;

  // Deterministic access rules: each transition guards with its own roles;
  // the legal-transitions GET with the sorted union of every transition's
  // roles (anyone who can ever act may ask what they can do now); history
  // with the subject's own api.detail access, falling back to that union.
  const allRoles = [...new Set(wf.transitions.flatMap((t) => t.roles))].sort();
  // History inherits the subject's own detail access — EXCEPT `public`. A
  // subject may legitimately be world-readable (a published event) while its
  // audit trail is not: every history row carries the `actorId` who acted and
  // the free-text `note` they left. A public subject therefore falls back to
  // the transition-role union — "anyone who could ever act here may read what
  // was done". This also keeps every route on this controller role-gated, so
  // the emitted imports never need `Public`.
  const detailAccess = subjectEntity.api?.detail;
  const historyDecorator =
    detailAccess !== undefined && detailAccess !== 'public'
      ? accessDecorator(detailAccess)
      : accessDecorator(allRoles.join('|'));

  // A transition whose `pre.requireFields` names anything takes those values in
  // its body and writes them inside `apply`'s transaction — so the dialog that
  // asks for them is the same call that satisfies the rule demanding them. The
  // per-action zod object IS the allowlist: no other column is reachable here.
  const bodySchemas = new Map(
    wf.transitions
      .map((t) => [t, transitionFormFields(t, subjectFields)] as const)
      .filter(([, fields]) => fields.length > 0)
      .map(([t, fields]) => [t.action, { cls: `${wfPascal}${pascalCase(t.action)}Body`, fields }]),
  );

  const transitionMethods = wf.transitions.map((t) => {
    const body = bodySchemas.get(t.action);
    const schema = body ? body.cls : `${wfPascal}TransitionBody`;
    const patch = body
      ? `, {\n` +
        body.fields
          .map((nf) => `      ${dataFieldKey(nf)}: ${dataValueExpr(nf, dataFieldKey(nf), 'dto.fields')},`)
          .join('\n') +
        `\n    }`
      : '';
    return (
      `  ${accessDecorator(t.roles.join('|'))}\n` +
      `  @Post(':id/transition/${t.action}')\n` +
      `  ${t.action}(\n` +
      `    @Param('id') id: string,\n` +
      `    @Body(new ZodValidationPipe(${schema})) dto: ${schema}Dto,\n` +
      `    @CurrentUser() user: AuthUser,\n` +
      `  ) {\n` +
      `    return this.${serviceVar}.apply(id, '${t.action}', user, dto.note${patch});\n` +
      `  }`
    );
  });

  const machineImports = [
    `${wfPascal}TransitionBody`,
    `${wfPascal}TransitionBodyDto`,
    ...[...bodySchemas.values()].flatMap((b) => [b.cls, `${b.cls}Dto`]),
  ].sort();

  const legalMethod =
    `  ${accessDecorator(allRoles.join('|'))}\n` +
    `  @Get(':id/transitions')\n` +
    `  legal(@Param('id') id: string, @CurrentUser() user: AuthUser) {\n` +
    `    return this.${serviceVar}.legal(id, user);\n` +
    `  }`;

  // Two literal segments so it can never collide with the subject
  // controller's single-segment ':id' route on the same base path.
  const countsMethod =
    `  ${accessDecorator(allRoles.join('|'))}\n` +
    `  @Get('workflow/counts')\n` +
    (scoped
      ? `  counts(@CurrentUser() user: AuthUser) {\n` + `    return this.${serviceVar}.counts(user);\n`
      : `  counts() {\n` + `    return this.${serviceVar}.counts();\n`) +
    `  }`;

  const historyMethod =
    `  ${historyDecorator}\n` +
    `  @Get(':id/history')\n` +
    (scoped
      ? `  history(@Param('id') id: string, @CurrentUser() user: AuthUser) {\n` +
        `    return this.${serviceVar}.history(id, user);\n`
      : `  history(@Param('id') id: string) {\n` + `    return this.${serviceVar}.history(id);\n`) +
    `  }`;

  const contents =
    `import { Body, Controller, Get, Param, Post } from '@nestjs/common';\n` +
    `import { AuthUser, CurrentUser } from '${chassisUp('workflows')}common/decorators/current-user.decorator';\n` +
    `import { Roles } from '${chassisUp('workflows')}common/decorators/roles.decorator';\n` +
    `import { ZodValidationPipe } from '${chassisUp('workflows')}common/zod-validation.pipe';\n` +
    `import { ${machineImports.join(', ')} } from './${wfKebab}.machine';\n` +
    `import { ${wfPascal}Service } from './${wfKebab}.service';\n\n` +
    `@Controller('${basePath}')\n` +
    `export class ${wfPascal}Controller {\n` +
    `  constructor(private ${serviceVar}: ${wfPascal}Service) {}\n\n` +
    `${[...transitionMethods, legalMethod, countsMethod, historyMethod].join('\n\n')}\n` +
    `}\n`;

  return { path: `api/src/${def.name}/workflows/${wfKebab}.controller.ts`, contents };
}

function emitWorkflowService(
  def: ModuleDef,
  wf: Workflow,
  scopes: Scope[] = [],
  subjectFields: NormalizedField[] = [],
): EmitFile {
  // `Prisma` is only referenced by apply's `fields` param, which only exists
  // when some transition collects values.
  const takesFields = wf.transitions.some((t) => transitionFormFields(t, subjectFields).length > 0);
  const scope = scopeFor(wf.subject, scopes);
  const wfPascal = pascalCase(wf.name);
  const wfKebab = kebabCase(wfPascal);
  const machineVar = `${wf.name}Machine`;
  const accessor = lowerFirst(wf.subject); // Prisma delegate, e.g. `leaveRequest`
  const transitionAccessor = lowerFirst(`${wfPascal}Transition`);

  const guarded = wf.transitions.filter((t) => t.guard);
  const effectful = wf.transitions.filter((t) => t.effect);
  const seamImports = [
    ...guarded.map((t) => seamStubName('guard', t.action)),
    ...effectful.map((t) => seamStubName('effect', t.action)),
  ].sort();

  const dispatchType = `Partial<Record<${wfPascal}Action, (ctx: ${wfPascal}Ctx) => void | Promise<void>>>`;
  const mapLiteral = (entries: string[]) => (entries.length > 0 ? `{\n${entries.join('\n')}\n}` : '{}');
  const guardsLiteral = mapLiteral(guarded.map((t) => `  ${t.action}: ${seamStubName('guard', t.action)},`));
  const effectsLiteral = mapLiteral(effectful.map((t) => `  ${t.action}: ${seamStubName('effect', t.action)},`));
  const seamsDoc =
    seamImports.length > 0
      ? `/** NL-annotated transitions dispatch to their [owned] seam stubs\n` +
        ` *  (./${wfKebab}.seams.ts) — see ./${wfKebab}.seams.contract.md. */\n`
      : `/** No NL guard/effect annotations on this workflow — empty dispatch maps. */\n`;

  const importLines = [
    `import { ConflictException, ${scope ? 'ForbiddenException, ' : ''}Injectable, NotFoundException } from '@nestjs/common';`,
    `import type { ${wf.subject}${takesFields ? ', Prisma' : ''} } from '@prisma/client';`,
    `import type { AuthUser } from '${chassisUp('workflows')}common/decorators/current-user.decorator';`,
    `import { PrismaService } from '${chassisUp('workflows')}prisma/prisma.service';`,
    `import { ${machineVar} } from './${wfKebab}.machine';`,
    `import type { ${wfPascal}Action, ${wfPascal}Ctx, ${wfPascal}State } from './${wfKebab}.machine';`,
    `import { preRules, postRules } from './${wfKebab}.rules';`,
  ];
  if (seamImports.length > 0) {
    importLines.push(`import { ${seamImports.join(', ')} } from '../seams/${wfKebab}.guards';`);
  }

  const contents =
    `${importLines.join('\n')}\n\n` +
    seamsDoc +
    `const guards: ${dispatchType} = ${guardsLiteral};\n\n` +
    `const effects: ${dispatchType} = ${effectsLiteral};\n\n` +
    `@Injectable()\n` +
    `export class ${wfPascal}Service {\n` +
    `  constructor(private prisma: PrismaService) {}\n\n` +
    (scope
      ? `  /** A ${scope.role} may only drive the workflow on rows it owns.\n` +
        `   *  Mismatch reads as absent, matching the CRUD routes' 404. */\n` +
        `  private async assertOwned(row: { ${scope.fk}: string }, actor: AuthUser): Promise<void> {\n` +
        `    if (actor.role !== '${scope.role}') return;\n` +
        `    const principal = await this.prisma.${lowerFirst(scope.principal)}.findFirst({\n` +
        `      where: { ${scope.userFk}: actor.id },\n` +
        `      select: { id: true },\n` +
        `    });\n` +
        `    if (!principal) throw new ForbiddenException('No ${scope.principal} record for this account');\n` +
        `    if (row.${scope.fk} !== principal.id) throw new NotFoundException('${wf.subject} not found');\n` +
        `  }\n\n` +
        `  /** Narrows a ${scope.role}'s aggregate reads to the rows it owns; other roles see all. */\n` +
        `  private async ownerWhere(actor: AuthUser): Promise<{ ${scope.fk}?: string }> {\n` +
        `    if (actor.role !== '${scope.role}') return {};\n` +
        `    const principal = await this.prisma.${lowerFirst(scope.principal)}.findFirst({\n` +
        `      where: { ${scope.userFk}: actor.id },\n` +
        `      select: { id: true },\n` +
        `    });\n` +
        `    if (!principal) throw new ForbiddenException('No ${scope.principal} record for this account');\n` +
        `    return { ${scope.fk}: principal.id };\n` +
        `  }\n\n`
      : '') +
    `  /** \`fields\` are the values a transition's own dialog collected — see the\n` +
    `   *  controller's per-action body schema, which is their allowlist. Written\n` +
    `   *  INSIDE this transaction and before the pre-rules, so a rule that demands\n` +
    `   *  a value is satisfied by the same call that supplies it. */\n` +
    `  async apply(\n` +
    `    id: string,\n` +
    `    action: ${wfPascal}Action,\n` +
    `    actor: AuthUser,\n` +
    `    note?: string | null,\n` +
    (takesFields ? `    fields?: Prisma.${wf.subject}UncheckedUpdateInput,\n` : '') +
    `  ): Promise<${wf.subject}> {\n` +
    `    const t = ${machineVar}.transitions.find((x) => x.action === action)!;\n` +
    `    return this.prisma.$transaction(async (tx) => {\n` +
    `      ${takesFields ? 'let' : 'const'} row = await tx.${accessor}.findUnique({ where: { id } });\n` +
    `      if (!row) throw new NotFoundException('${wf.subject} not found');\n` +
    (scope
      ? `      // Ownership is re-checked here, not just on the CRUD routes: a\n` +
        `      // transition mutates the row, so a scoped role must own it.\n` +
        `      await this.assertOwned(row, actor);\n`
      : '') +
    `      if (!(t.from as readonly string[]).includes(row.state)) {\n` +
    '        throw new ConflictException(`Cannot ${action} a ${row.state} ' +
    wf.subject +
    '`);\n' +
    `      }\n` +
    (takesFields
      ? `      if (fields) {\n` +
        `        await tx.${accessor}.update({ where: { id }, data: fields });\n` +
        `        row = (await tx.${accessor}.findUnique({ where: { id } }))!;\n` +
        `      }\n`
      : '') +
    `      const ctx: ${wfPascal}Ctx = { tx, row, from: row.state, to: t.to, action, actor, note };\n` +
    `      // Fixed order: compiled rules, then the [owned] English half.\n` +
    `      await preRules[action]?.(ctx);\n` +
    `      await guards[action]?.(ctx);\n` +
    `      // Race-proof: the state is part of the update predicate, not just pre-checked —\n` +
    `      // a concurrent transition between the read and this write makes count 0.\n` +
    `      const { count } = await tx.${accessor}.updateMany({ where: { id, state: row.state }, data: { state: t.to } });\n` +
    '      if (count === 0) throw new ConflictException(`' +
    wf.subject +
    ' changed state concurrently`);\n' +
    `      await tx.${transitionAccessor}.create({\n` +
    `        data: { ${accessor}Id: id, from: row.state, to: t.to, action, actorId: actor.id, note },\n` +
    `      });\n` +
    `      const updated = (await tx.${accessor}.findUnique({ where: { id } }))!;\n` +
    `      await postRules[action]?.({ ...ctx, row: updated });\n` +
    `      await effects[action]?.({ ...ctx, row: updated });\n` +
    `      // Re-read when anything ran after the state write: a rule or an\n` +
    `      // effect may have written to this row (a stamp, a commission), and\n` +
    `      // the caller should receive the final state, not the snapshot.\n` +
    `      return postRules[action] || effects[action]\n` +
    `        ? (await tx.${accessor}.findUnique({ where: { id } }))!\n` +
    `        : updated;\n` +
    `    });\n` +
    `  }\n\n` +
    `  /** The transitions legal RIGHT NOW for this record and this caller —\n` +
    `   *  state- and role-filtered. The client's row menu computes the same\n` +
    `   *  thing locally; this endpoint is the API contract's authoritative copy. */\n` +
    `  async legal(id: string, actor: AuthUser): Promise<{ action: ${wfPascal}Action; to: ${wfPascal}State }[]> {\n` +
    `    const row = await this.prisma.${accessor}.findUnique({ where: { id } });\n` +
    `    if (!row) throw new NotFoundException('${wf.subject} not found');\n` +
    (scope ? `    await this.assertOwned(row, actor);\n` : '') +
    `    return ${machineVar}.transitions\n` +
    `      .filter((t) => (t.from as readonly string[]).includes(row.state) && (t.roles as readonly string[]).includes(actor.role))\n` +
    `      .map((t) => ({ action: t.action, to: t.to }));\n` +
    `  }\n\n` +
    `  /** Live record count per state — the diagram's per-state badges. */\n` +
    (scope
      ? `  async counts(actor: AuthUser): Promise<Record<${wfPascal}State, number>> {\n` +
        `    const rows = await this.prisma.${accessor}.groupBy({ by: ['state'], where: await this.ownerWhere(actor), _count: { _all: true } });\n`
      : `  async counts(): Promise<Record<${wfPascal}State, number>> {\n` +
        `    const rows = await this.prisma.${accessor}.groupBy({ by: ['state'], _count: { _all: true } });\n`) +
    `    const out = Object.fromEntries(${machineVar}.states.map((s) => [s, 0])) as Record<${wfPascal}State, number>;\n` +
    `    for (const r of rows) out[r.state] += r._count._all;\n` +
    `    return out;\n` +
    `  }\n\n` +
    (scope
      ? `  async history(id: string, actor: AuthUser) {\n` +
        `    const row = await this.prisma.${accessor}.findUnique({ where: { id }, select: { ${scope.fk}: true } });\n` +
        `    if (!row) throw new NotFoundException('${wf.subject} not found');\n` +
        `    await this.assertOwned(row, actor);\n`
      : `  history(id: string) {\n`) +
    `    return this.prisma.${transitionAccessor}.findMany({\n` +
    `      where: { ${accessor}Id: id },\n` +
    `      orderBy: { createdAt: 'desc' },\n` +
    `    });\n` +
    `  }\n` +
    `}\n`;

  return { path: `api/src/${def.name}/workflows/${wfKebab}.service.ts`, contents };
}

// ---------------------------------------------------------------------------
// <name>.module.ts — registers every emitted controller/service. No
// `imports` needed: `PrismaModule` is `@Global()` (see
// `apps/api/src/prisma/prisma.module.ts`), matching `AttendanceModule`'s
// own import-free `@Module({...})`.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// <module>-options.controller.ts — the combobox option sources.
// One route per model this module's forms pick from, mounted regardless of the
// target's `expose` and regardless of which schema it lives in. See
// `../options.ts` for why this is not the target's own list route.
// ---------------------------------------------------------------------------

/** The shared query, emitted once per module as a file-local helper rather
 *  than inlined per route — the route bodies are then one line each. */
function renderOptionPicker(): string {
  return (
    `/** Structural view of a Prisma delegate — the one call this file makes.\n` +
    ` *  \`any\` is deliberate: every delegate's \`findMany\` is generically typed to\n` +
    ` *  its own model, and no shared nominal type spans them. */\n` +
    `type OptionDelegate = { findMany: (args: any) => Promise<any[]> };\n\n` +
    `const TAKE = 20;\n\n` +
    `async function pick(\n` +
    `  delegate: OptionDelegate,\n` +
    `  labelFields: string[],\n` +
    `  q?: string,\n` +
    `  ids?: string,\n` +
    `): Promise<{ value: string; label: string }[]> {\n` +
    `  const select = Object.fromEntries([['id', true], ...labelFields.map((f) => [f, true])]);\n` +
    `  const rows: Record<string, unknown>[] = await delegate.findMany({\n` +
    `    where: q ? { OR: labelFields.map((f) => ({ [f]: { contains: q } })) } : {},\n` +
    `    select,\n` +
    `    orderBy: { [labelFields[0]]: 'asc' },\n` +
    `    take: TAKE,\n` +
    `  });\n` +
    `  // Rows the caller already holds that this page did not reach. Without them a\n` +
    `  // picker reads as unset the moment its own value sorts past TAKE — and an\n` +
    `  // edit form that looks empty is an edit form that gets cleared.\n` +
    `  const pinned = (ids ?? '')\n` +
    `    .split(',')\n` +
    `    .map((s) => s.trim())\n` +
    `    .filter(Boolean)\n` +
    `    .filter((id) => !rows.some((r) => r.id === id));\n` +
    `  if (pinned.length > 0) {\n` +
    `    rows.unshift(...(await delegate.findMany({ where: { id: { in: pinned } }, select })));\n` +
    `  }\n` +
    `  return rows.map((r) => ({\n` +
    `    value: String(r.id),\n` +
    `    label: labelFields.map((f) => r[f]).filter((v) => v != null && v !== '').join(' ') || String(r.id),\n` +
    `  }));\n` +
    `}`
  );
}

function emitOptionsController(def: ModuleDef, targets: OptionTarget[]): EmitFile {
  const cls = `${pascalCase(def.name)}OptionsController`;
  const needsPublic = targets.some((t) => t.access === 'public');
  const needsRoles = targets.some((t) => t.access !== 'public');

  const importLines = [`import { Controller, Get, Query } from '@nestjs/common';`];
  if (needsPublic) importLines.push(`import { Public } from '${chassisUp()}common/decorators/public.decorator';`);
  if (needsRoles) importLines.push(`import { Roles } from '${chassisUp()}common/decorators/roles.decorator';`);
  importLines.push(`import { PrismaService } from '${chassisUp()}prisma/prisma.service';`);

  const methods = targets.map((t) => {
    const labels = `[${t.labelFields.map((f) => `'${f}'`).join(', ')}]`;
    return (
      `  /** ${t.model} picker — labelled by ${t.labelFields.join(' + ')}. */\n` +
      `  ${accessDecorator(t.access)}\n` +
      `  @Get('${t.segment}')\n` +
      `  ${t.varName}(@Query('q') q?: string, @Query('ids') ids?: string) {\n` +
      `    return pick(this.prisma.${t.varName}, ${labels}, q, ids);\n` +
      `  }`
    );
  });

  const contents =
    `${importLines.join('\n')}\n\n` +
    `${renderOptionPicker()}\n\n` +
    `/**\n` +
    ` * Combobox option sources for this module's forms — \`{ value, label }[]\` and\n` +
    ` * nothing else. \`?q=\` searches the label columns server-side (so a picker can\n` +
    ` * reach past the first page); \`?ids=\` pins rows the caller already selected.\n` +
    ` *\n` +
    ` * Mounted for EVERY target, including \`expose:'none'\` models and models from\n` +
    ` * another module's schema — a form needs candidates whether or not the target\n` +
    ` * has CRUD of its own.\n` +
    ` */\n` +
    `@Controller('${def.name}/options')\n` +
    `export class ${cls} {\n` +
    `  constructor(private prisma: PrismaService) {}\n\n` +
    `${methods.join('\n\n')}\n` +
    `}\n`;

  return { path: `api/src/${def.name}/${def.name}-options.controller.ts`, contents };
}

function emitModule(
  def: ModuleDef,
  exposedEntities: EntityDef[],
  workflows: Workflow[],
  hasStorefront = false,
  hasOptions = false,
): EmitFile {
  const importLines = exposedEntities.flatMap((entity) => {
    const model = entity.model;
    const fileBase = kebabCase(model);
    return [
      `import { ${model}Controller } from './crud/${fileBase}.controller';`,
      `import { ${model}Service } from './crud/${fileBase}.service';`,
    ];
  });
  for (const wf of workflows) {
    const wfPascal = pascalCase(wf.name);
    const fileBase = kebabCase(wfPascal);
    importLines.push(`import { ${wfPascal}Controller } from './workflows/${fileBase}.controller';`);
    importLines.push(`import { ${wfPascal}Service } from './workflows/${fileBase}.service';`);
  }

  // A published entity also gets its narrowed public pair.
  const publicEntities = exposedEntities.filter((e) => (e.ui?.public ?? []).length > 0);
  for (const entity of publicEntities) {
    const fileBase = kebabCase(entity.model);
    importLines.push(`import { ${entity.model}PublicController } from './crud/${fileBase}-public.controller';`);
    importLines.push(`import { ${entity.model}PublicService } from './crud/${fileBase}-public.service';`);
  }

  if (hasStorefront) {
    importLines.push(`import { CheckoutController } from './crud/checkout.controller';`);
    importLines.push(`import { CheckoutService } from './crud/checkout.service';`);
    importLines.push(`import { ShopFilesController } from './crud/shop-files.controller';`);
    // AuthService is injected by the checkout service (registration).
    importLines.push(`import { AuthModule } from '../auth/auth.module';`);
  }
  const optionsCls = `${pascalCase(def.name)}OptionsController`;
  if (hasOptions) importLines.push(`import { ${optionsCls} } from './${def.name}-options.controller';`);

  // The [owned] custom/ module is always present and always imported, so
  // bespoke controllers/providers are wired the moment they're written.
  const customModuleCls = `${pascalCase(def.name)}CustomModule`;
  importLines.push(`import { ${customModuleCls} } from './custom/${def.name}.custom.module';`);

  const classNames = [...exposedEntities.map((e) => e.model), ...workflows.map((wf) => pascalCase(wf.name))];
  const publicNames = publicEntities.map((e) => `${e.model}Public`);
  const all = [...classNames, ...publicNames, ...(hasStorefront ? ['Checkout'] : [])];
  const controllers = [
    ...all.map((n) => `${n}Controller`),
    ...(hasStorefront ? ['ShopFilesController'] : []),
    ...(hasOptions ? [optionsCls] : []),
  ].join(', ');
  const providers = all.map((n) => `${n}Service`).join(', ');
  const moduleClass = `${pascalCase(def.name)}Module`;

  const contents =
    `import { Module } from '@nestjs/common';\n` +
    `${importLines.join('\n')}\n\n` +
    `@Module({\n` +
    `  imports: [${[...(hasStorefront ? ['AuthModule'] : []), customModuleCls].join(', ')}],\n` +
    `  controllers: [${controllers}],\n` +
    `  providers: [${providers}],\n` +
    `})\n` +
    `export class ${moduleClass} {}\n`;

  return { path: `api/src/${def.name}/${def.name}.module.ts`, contents };
}

// ---------------------------------------------------------------------------
// emitApi
// ---------------------------------------------------------------------------

/**
 * Projects a `ModuleDef` into its NestJS API surface. Pure: assumes `def`
 * already passed `validateDef` and performs no filesystem I/O and no
 * validation of its own (mirrors `emitPrisma`'s contract).
 *
 * Returns, in order: the shared `ZodValidationPipe` (module-independent —
 * identical bytes regardless of `def`, so re-emitting it for a different
 * module is a zero-diff no-op), the `<name>.module.ts`, the `<name>.schema.ts`
 * (every entity), then a `<entity>.controller.ts` + `<entity>.service.ts`
 * pair per `expose !== 'none'` entity, in `def.entities` declaration order.
 */
/**
 * `GET /<module>/shop/files/:key` — public bytes, but only for a key a
 * PUBLISHED record actually points at.
 *
 * A storefront's product photographs are public content by nature, and the
 * authenticated proxy the back office uses cannot serve them: a shopper has no
 * session, so every image 401s. But the answer is not a blanket public uploads
 * route — that would mint a permanent unauthenticated URL for every file the
 * app ever stores, including invoices and scans.
 *
 * So the route checks. One indexed lookup per request confirms the key is the
 * value of a published image column on a published row; anything else is a
 * 404. Public exposure follows `ui.public`, exactly like every other field.
 */
function emitShopFiles(def: ModuleDef, sf: StorefrontDef, publishedImages: { model: string; field: string }[]): EmitFile[] {
  const checks = publishedImages
    .map(
      ({ model, field }) =>
        `      (await tx.${lowerFirst(model)}.count({ where: { ${field}: key } })) > 0`,
    )
    .join(' ||\n');

  const controller =
    `import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';\n` +
    `import type { Response } from 'express';\n` +
    `import { createReadStream, existsSync } from 'node:fs';\n` +
    `import { extname } from 'node:path';\n` +
    `import { Public } from '${chassisUp('crud')}common/decorators/public.decorator';\n` +
    `import { resolveUpload } from '${chassisUp('crud')}common/storage';\n` +
    `import { PrismaService } from '${chassisUp('crud')}prisma/prisma.service';\n\n` +
    `const CONTENT_TYPES: Record<string, string> = {\n` +
    `  '.png': 'image/png',\n  '.jpg': 'image/jpeg',\n  '.jpeg': 'image/jpeg',\n` +
    `  '.gif': 'image/gif',\n  '.webp': 'image/webp',\n  '.svg': 'image/svg+xml',\n};\n\n` +
    `@Controller('${def.name}/shop/files')\n` +
    `export class ShopFilesController {\n` +
    `  constructor(private prisma: PrismaService) {}\n\n` +
    `  /** Public, but never blanket: the key must be referenced by a published\n` +
    `   *  image column. An unreferenced key is a 404, not a download. */\n` +
    `  @Public()\n` +
    `  @Get(':key')\n` +
    `  async serve(@Param('key') key: string, @Res() res: Response) {\n` +
    `    const path = resolveUpload(key);\n` +
    `    const referenced = await this.prisma.$transaction(async (tx) =>\n` +
    `${checks || '      false'}\n` +
    `    );\n` +
    `    if (!referenced || !existsSync(path)) throw new NotFoundException('file not found');\n` +
    `    res.setHeader('Content-Type', CONTENT_TYPES[extname(key).toLowerCase()] ?? 'application/octet-stream');\n` +
    `    res.setHeader('Cache-Control', 'public, max-age=3600');\n` +
    `    createReadStream(path).pipe(res);\n` +
    `  }\n` +
    `}\n`;

  return [{ path: `api/src/${def.name}/crud/shop-files.controller.ts`, contents: controller }];
}

/**
 * `POST /<module>/shop/checkout` — the only public WRITE a storefront has.
 *
 * Deliberately not the admin `create` made public: that would let a stranger
 * POST arbitrary orders with arbitrary fields. The request body has no price,
 * no total and no order number — those fields do not exist in its schema, so
 * they cannot be supplied.
 *
 * The order itself is built by an `[owned]` seam, because only the module
 * knows what its order requires: a reference format, a currency, whether tax
 * applies. The generator owns the plumbing (validate, resolve the customer,
 * write through the nested path); the module owns the domain.
 */
function emitCheckout(def: ModuleDef, sf: StorefrontDef): EmitFile[] {
  const order = sf.checkout.order;
  const orderService = `${order}Service`;

  const controller =
    `import { Body, Controller, Post, Res } from '@nestjs/common';\n` +
    `import type { Response } from 'express';\n` +
    `import { Public } from '${chassisUp('crud')}common/decorators/public.decorator';\n` +
    `import { AuthUser, CurrentUser } from '${chassisUp('crud')}common/decorators/current-user.decorator';\n` +
    `import { ZodValidationPipe } from '${chassisUp('crud')}common/zod-validation.pipe';\n` +
    `import { CheckoutRequest, RegisterRequest } from '${rootUp('crud')}${def.name}.schema';\n` +
    `import type { CheckoutRequestDto, RegisterRequestDto } from '${rootUp('crud')}${def.name}.schema';\n` +
    `import { CheckoutService } from './checkout.service';\n\n` +
    `@Controller('${def.name}/shop')\n` +
    `export class CheckoutController {\n` +
    `  constructor(private checkout: CheckoutService) {}\n\n` +
    `  /** Public on purpose — a shopper has no session. The body carries no\n` +
    `   *  money; every figure is resolved server-side. */\n` +
    `  @Public()\n` +
    `  @Post('checkout')\n` +
    `  place(\n` +
    `    @Body(new ZodValidationPipe(CheckoutRequest)) dto: CheckoutRequestDto,\n` +
    `    // The route is public, but a SIGNED-IN shopper's order goes on their\n` +
    `    // own account regardless of what the body's contact block says.\n` +
    `    @CurrentUser() user?: AuthUser,\n` +
    `  ) {\n` +
    `    return this.checkout.place(dto, user);\n` +
    `  }\n\n` +
    `  /** Register and sign in. Public by necessity — it is how a shopper gets\n` +
    `   *  an account in the first place. */\n` +
    `  @Public()\n` +
    `  @Post('register')\n` +
    `  register(\n` +
    `    @Body(new ZodValidationPipe(RegisterRequest)) dto: RegisterRequestDto,\n` +
    `    @Res({ passthrough: true }) res: Response,\n` +
    `  ) {\n` +
    `    return this.checkout.register(dto, res);\n` +
    `  }\n` +
    `}\n`;

  const service =
    `import { BadRequestException, Injectable } from '@nestjs/common';\n` +
    `import type { Response } from 'express';\n` +
    `import { AuthService } from '${chassisUp('crud')}auth/auth.service';\n` +
    `import { setAuthCookies } from '${chassisUp('crud')}auth/auth.cookies';\n` +
    `import { ConfigService } from '@nestjs/config';\n` +
    `import type { AuthUser } from '${chassisUp('crud')}common/decorators/current-user.decorator';\n` +
    `import { PrismaService } from '${chassisUp('crud')}prisma/prisma.service';\n` +
    `import { ${orderService} } from './${kebabCase(order)}.service';\n` +
    `import type { CheckoutRequestDto, RegisterRequestDto } from '${rootUp('crud')}${def.name}.schema';\n` +
    `import { buildCheckoutOrder, findOrCreateShopCustomer, registerShopCustomer } from '../seams/${def.name}.seams';\n\n` +
    `@Injectable()\n` +
    `export class CheckoutService {\n` +
    `  constructor(\n` +
    `    private prisma: PrismaService,\n` +
    `    private ${lowerFirst(order)}: ${orderService},\n` +
    `    private auth: AuthService,\n` +
    `    private config: ConfigService,\n` +
    `  ) {}\n\n` +
    `  /**\n` +
    `   * Resolve the shopper, build the order, and write it through the SAME\n` +
    `   * nested path an admin uses — so line totals and the order total come\n` +
    `   * from the same seams, computed inside the write transaction. Checkout\n` +
    `   * never prices anything itself.\n` +
    `   */\n` +
    `  async place(dto: CheckoutRequestDto, user?: AuthUser) {\n` +
    `    if (dto.items.length === 0) throw new BadRequestException('cart is empty');\n` +
    `    // A signed-in shopper's order goes on THEIR account. The body's contact\n` +
    `    // block is ignored, so a different email cannot redirect the order.\n` +
    `    const owned = user ? await this.prisma.customer.findFirst({ where: { userId: user.id }, select: { id: true } }) : null;\n` +
    `    const customerId = owned?.id ?? (await findOrCreateShopCustomer(dto, this.prisma));\n` +
    `    // No userId: a guest has no account, and the audit columns are nullable.\n` +
    `    return this.${lowerFirst(order)}.create(buildCheckoutOrder(dto, customerId), user?.id ?? null, user ?? null);\n` +
    `  }\n\n` +
    `  /**\n` +
    `   * Register, then sign in. One transaction so a half-made account is not\n` +
    `   * reachable, and the password is hashed by the chassis AuthService —\n` +
    `   * never here.\n` +
    `   */\n` +
    `  async register(dto: RegisterRequestDto, res: Response) {\n` +
    `    const email = dto.email.trim().toLowerCase();\n` +
    `    await this.prisma.$transaction(async (tx) => {\n` +
    `      if (await tx.user.findUnique({ where: { email }, select: { id: true } })) {\n` +
    `        throw new BadRequestException('an account with that email already exists');\n` +
    `      }\n` +
    `      const existing = await tx.customer.findUnique({\n` +
    `        where: { email },\n` +
    `        select: { id: true, userId: true },\n` +
    `      });\n` +
    `      // THE guard: a customer already spoken for must never be re-pointed,\n` +
    `      // or a second registration inherits someone else's order history.\n` +
    `      if (existing?.userId) throw new BadRequestException('an account with that email already exists');\n` +
    `      await registerShopCustomer(dto, email, existing?.id ?? null, tx, this.auth);\n` +
    `    });\n` +
    `    const session = await this.auth.login(email, dto.password);\n` +
    `    setAuthCookies(res, { ...session, secure: this.config.get<string>('COOKIE_SECURE') === 'true' });\n` +
    `    return { user: session.user, expiresAt: session.accessExpiresAt };\n` +
    `  }\n` +
    `}\n`;

  return [
    { path: `api/src/${def.name}/crud/checkout.controller.ts`, contents: controller },
    { path: `api/src/${def.name}/crud/checkout.service.ts`, contents: service },
  ];
}

export function emitApi(
  def: ModuleDef,
  workflows: Workflow[] = [],
  scopes: Scope[] = [],
  storefront?: StorefrontDef,
): EmitFile[] {
  const entities = normalizeEntities(def);
  const exposed = entities.filter(({ entity }) => entity.expose !== 'none');
  const optionTargets = mountedOptionTargets(def, workflows);

  const files: EmitFile[] = [
    emitZodValidationPipe(),
    emitPagination(),
    emitTxType(),
    emitModule(def, exposed.map(({ entity }) => entity), workflows, !!storefront, optionTargets.length > 0),
    emitSchema(def, entities, workflows, scopes, !!storefront),
  ];
  if (optionTargets.length > 0) files.push(emitOptionsController(def, optionTargets));

  if (storefront) {
    files.push(...emitCheckout(def, storefront));
    // Image columns that are actually published — the only keys the public
    // file route will serve.
    const publishedImages = entities.flatMap(({ entity, fields }) =>
      (entity.ui?.public ?? [])
        .filter((name) => fields.find((nf) => nf.name === name)?.type === 'image')
        .map((field) => ({ model: entity.model, field })),
    );
    files.push(...emitShopFiles(def, storefront, publishedImages));
  }

  const workflowBySubject = new Map(workflows.map((wf) => [wf.subject, wf]));
  for (const { entity, fields } of exposed) {
    const wf = workflowBySubject.get(entity.model);
    files.push(emitController(def, entity, fields, wf, scopes));
    files.push(emitService(def, entity, fields, wf, scopes));
    if ((entity.ui?.public ?? []).length > 0) {
      // A published parent also publishes its children in the same narrowed
      // select. Two sources: declared `children`, and — for the storefront's
      // product — its variants, which are an ordinary relation rather than a
      // child. Without the latter a product detail page has nothing to add to
      // a cart, which is the whole point of the page.
      const kids = childrenOf(def).get(entity.model) ?? [];
      const selects = kids.map((c) => {
        const childEntity = def.entities.find((e) => e.model === c.entity) as EntityDef;
        const cf = ['id', ...(childEntity.ui?.public ?? [])];
        return `${c.as}: { select: { ${cf.map((f) => `${f}: true`).join(', ')} } }`;
      });

      // The variant publishes a stub of its PARENT, so a cart line can name
      // what it holds. Without it the cart shows a variant label where a
      // product title belongs.
      if (storefront && entity.model === storefront.variant.entity) {
        const productEntity = def.entities.find((e) => e.model === storefront.product.entity) as EntityDef;
        const pf = ['id', ...(productEntity.ui?.public ?? [])];
        const rel = fields.find((nf) => nf.type === 'relation' && nf.relation === storefront.product.entity);
        if (rel) selects.push(`${rel.name}: { select: { ${pf.map((f) => `${f}: true`).join(', ')} } }`);
      }

      if (storefront && entity.model === storefront.product.entity) {
        const variantEntity = def.entities.find((e) => e.model === storefront.variant.entity) as EntityDef;
        const vf = ['id', ...(variantEntity.ui?.public ?? [])];
        // The Prisma back-relation from product to variant, named the way
        // emit/prisma.ts names one that no `children` alias renamed.
        const backRef = pluralize(lowerFirst(storefront.variant.entity));
        selects.push(`${backRef}: { select: { ${vf.map((f) => `${f}: true`).join(', ')} } }`);
      }

      const childSelect = selects.length > 0 ? selects.join(', ') : null;
      files.push(emitPublicController(def, entity));
      files.push(
        emitPublicService(def, entity, fields, listFiltersFor(entity, fields, wf), childSelect),
      );
    }
  }

  // Workflow surface, after the entity pairs, in declaration order.
  for (const wf of workflows) {
    const subjectEntity = def.entities.find((e) => e.model === wf.subject)!;
    const subjectFields = entities.find(({ entity }) => entity.model === wf.subject)!.fields;
    files.push(emitWorkflowMachine(def, wf, subjectFields));
    files.push(emitWorkflowRules(def, wf, workflows));
    files.push(emitWorkflowController(def, wf, subjectEntity, subjectFields, scopes));
    files.push(emitWorkflowService(def, wf, scopes, subjectFields));
  }

  return files;
}
