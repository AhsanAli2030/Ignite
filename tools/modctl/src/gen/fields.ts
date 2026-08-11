/**
 * Field-type registry — the core vocabulary of the module generator.
 *
 * Every emitter in later tasks (Prisma model, API zod, web zod, TS DTOs, React
 * Hook Form controls, DataTable columns) turns a `NormalizedField` into a
 * per-layer code fragment *through this registry* — it is the single place a
 * field type's cross-layer behavior is defined. See:
 *  - docs/superpowers/specs/2026-07-26-module-generator-design.md
 *    ("Field-type vocabulary — one type drives every layer" table, and the
 *    "Draft Prisma (pilot output)" block that `fieldRegistry.*.prisma`
 *    fragments must reproduce field-for-field).
 *  - docs/superpowers/plans/2026-07-26-module-generator.md (Task 2).
 *  - `./def.ts` (Task 1) for the `NormalizedField`/`FieldType` shapes this
 *    file consumes — deliberately not re-exported/duplicated here.
 *
 * Two entry points:
 *  - `normalizeField(name, raw)` — turns an authored `FieldDef` (the
 *    shorthand string or the relation/enum object form) into a
 *    `NormalizedField`. This is the *real* parser; `def.ts`'s `SHORTHAND_RE`
 *    is only a cheap fail-fast sanity check run during `validateDef` and is
 *    intentionally looser (see the "bare `!`" note below) — every string
 *    that actually appears in an authored def must parse here without
 *    throwing.
 *  - `fieldRegistry` — one entry per `FieldType`, each a `FieldFragments`
 *    (five pure `(NormalizedField) => string` producers).
 *
 * Shorthand grammar: `<type>` optionally followed, in this order, by
 * `!unique` (unique), `?` (optional/nullable), and `=<default>` (default
 * value) — e.g. `'string!unique'`, `'text?'`, `'boolean=true'`, bare
 * `'money'` / `'int'`. Only the *word* form `!unique` is recognized as the
 * uniqueness marker; a bare `!` does not parse (this is narrower than
 * `def.ts`'s sanity regex, which also accepts a bare `!` as a light
 * fail-fast check — no authored field in this codebase uses that form, and
 * this parser intentionally only accepts the spelled-out word so the shape
 * on disk is unambiguous to read). `relation` and `enum` fields have no
 * shorthand — they carry required extra data (`relation`+`onDelete`,
 * `values`) that a string can't hold, so they must use the object form,
 * which passes its keys straight onto `NormalizedField` (inferring `type`
 * as `'relation'`/`'enum'` when a `relation`/`values` key is present and no
 * explicit `type` is given, matching the pilot def's
 * `{ relation: 'Category', onDelete: 'SetNull' }` shape).
 *
 * Notable inference: a relation's FK is made `optional` by default when
 * `onDelete:'SetNull'` and the author didn't say otherwise — Prisma requires
 * a nullable scalar for that referential action (it has to be able to null
 * the column out on delete), and the pilot def's `category` relation relies
 * on exactly this to produce the spec's `categoryId String?` /
 * `category Category?` (see the draft Prisma).
 */
import type { EntityDef, ExternalRelation, FieldType, ModuleDef, NormalizedField, RelationLabel } from './def';

// ---------------------------------------------------------------------------
// label() / pascalCase() / safeIdent() — shared name-formatting helpers.
// ---------------------------------------------------------------------------

/** Words that can't be a *binding* (variable, parameter, destructured prop) in
 *  TS. Model names become identifiers all over the emitters (`Class` ->
 *  `class`), and a reserved one is a hard parse error, not a lint nit. Property
 *  *access* after a dot (`this.prisma.class`) is legal and deliberately not
 *  routed through `safeIdent`. */
const RESERVED_BINDINGS = new Set([
  'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
  'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'implements',
  'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'package', 'private', 'protected',
  'public', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var',
  'void', 'while', 'with', 'yield',
]);

/** `name` unless it's a reserved word, in which case it gains `roleSuffix` —
 *  a role-appropriate disambiguation (`class` -> `classService` for an injected
 *  service, `classEntity` for a form's record prop) rather than a generic
 *  mangle, so generated code still reads naturally. Non-reserved names are
 *  returned untouched, so this is a zero-diff no-op for every existing def. */
export function safeIdent(name: string, roleSuffix: string): string {
  return RESERVED_BINDINGS.has(name) ? `${name}${roleSuffix}` : name;
}

/** camelCase (or snake/kebab-case) field name -> "Title Case" for headers/labels. */
export function label(name: string): string {
  const spaced = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ');
  return spaced
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** camelCase field name -> PascalCase identifier (e.g. the Prisma type name an
 *  `enum` field's own values are declared under: field `status` -> `Status`). */
export function pascalCase(name: string): string {
  return label(name).replace(/\s+/g, '');
}

/**
 * The `[owned]` seam that fills one computed field: `Order` + `totalCents` ->
 * `computeOrderTotalCents`.
 *
 * The single source for this name. `emit/api.ts` emits the call and
 * `emit/scaffold.ts` emits the stub; if they derived it separately, a rename
 * would produce a service importing a function nobody wrote.
 */
export function computeSeamName(model: string, field: string): string {
  return `compute${model}${pascalCase(field)}`;
}

// ---------------------------------------------------------------------------
// normalizeField
// ---------------------------------------------------------------------------

/** Mirrors `FieldType` from `./def.ts` — kept as a literal array because a TS
 *  union type has no runtime form; must stay in sync with that type. */
const FIELD_TYPES: readonly FieldType[] = [
  'string',
  'text',
  'int',
  'money',
  'boolean',
  'date',
  'datetime',
  'time',
  'enum',
  'relation',
  'image',
  'file',
];

const ON_DELETE_VALUES = ['Cascade', 'Restrict', 'SetNull', 'NoAction'] as const;

function isFieldType(value: string): value is FieldType {
  return (FIELD_TYPES as readonly string[]).includes(value);
}

/** `<type>` then, in this fixed order, optional `!unique`, `?`, `=<default>`. */
const SHORTHAND_RE = new RegExp(`^(${FIELD_TYPES.join('|')})(!unique)?(\\?)?(?:=(.*))?$`);

function coerceDefault(name: string, type: FieldType, raw: string): unknown {
  switch (type) {
    case 'int':
    case 'money': {
      const n = Number(raw);
      if (Number.isNaN(n)) throw new Error(`field "${name}": default "${raw}" is not a valid number for ${type}`);
      return n;
    }
    case 'boolean':
      if (raw === 'true') return true;
      if (raw === 'false') return false;
      throw new Error(`field "${name}": default "${raw}" is not a valid boolean (expected "true" or "false")`);
    case 'time':
      // A time default would need @default on a DateTime @db.Time column —
      // Prisma has no literal for that. No def needs one; fail loudly.
      throw new Error(`field "${name}": time fields do not support defaults`);
    case 'image':
    case 'file':
      // There is no literal for "a file". A default could only be a storage
      // key pointing at bytes nobody uploaded.
      throw new Error(`field "${name}": ${type} fields do not support defaults`);
    default:
      // string/text/date/datetime — kept as the raw shorthand text; enum/relation
      // never reach here (normalizeShorthand rejects them before parsing a default).
      return raw;
  }
}

function normalizeShorthand(name: string, raw: string): NormalizedField {
  const m = SHORTHAND_RE.exec(raw);
  if (!m) {
    throw new Error(
      `field "${name}": "${raw}" is not a valid field shorthand ` +
        `(expected "<type>[!unique][?][=default]", type one of ${FIELD_TYPES.join('|')})`,
    );
  }
  const [, rawType, uniqueMark, optionalMark, defaultStr] = m;
  const type = rawType as FieldType;

  if (type === 'relation' || type === 'enum') {
    throw new Error(
      `field "${name}": "${type}" has no shorthand form — it needs the object form ` +
        `(relation: { relation: '<Model>', onDelete: 'Cascade'|'Restrict'|'SetNull'|'NoAction' }; ` +
        `enum: { values: [...] }) because the shorthand string can't carry that data`,
    );
  }

  const nf: NormalizedField = {
    name,
    type,
    unique: uniqueMark !== undefined,
    optional: optionalMark !== undefined,
  };
  if (defaultStr !== undefined) nf.default = coerceDefault(name, type, defaultStr);
  return nf;
}

function normalizeObject(name: string, raw: Record<string, unknown>): NormalizedField {
  const hasRelation = typeof raw.relation === 'string' && raw.relation.length > 0;
  const hasValues = Array.isArray(raw.values);
  const rawType = typeof raw.type === 'string' ? raw.type : hasRelation ? 'relation' : hasValues ? 'enum' : undefined;

  if (!rawType || !isFieldType(rawType)) {
    throw new Error(
      `field "${name}": object field def has no resolvable type — set "type" to one of ` +
        `${FIELD_TYPES.join('|')}, or provide a "relation" key (relation field) / "values" key ` +
        `(enum field) so it can be inferred; got ${JSON.stringify(raw)}`,
    );
  }
  const type = rawType;

  let relation: string | undefined;
  let onDelete: NormalizedField['onDelete'] | undefined;
  let external: ExternalRelation | undefined;
  if (type === 'relation') {
    if (typeof raw.relation !== 'string' || raw.relation.length === 0) {
      throw new Error(`field "${name}": relation field must set "relation" to the target model name`);
    }
    relation = raw.relation;
    if (typeof raw.onDelete !== 'string' || !(ON_DELETE_VALUES as readonly string[]).includes(raw.onDelete)) {
      throw new Error(
        `field "${name}": relation field must set an explicit "onDelete" (one of ${ON_DELETE_VALUES.join(', ')})`,
      );
    }
    onDelete = raw.onDelete as NormalizedField['onDelete'];
    // Structural shape was already validated by validateDef; this is just the
    // typed pass-through for the emitters.
    if (raw.external !== undefined) external = raw.external as ExternalRelation;
  }

  let values: string[] | undefined;
  if (type === 'enum') {
    const ok = Array.isArray(raw.values) && raw.values.length > 0 && raw.values.every((v) => typeof v === 'string');
    if (!ok) throw new Error(`field "${name}": enum field must set a non-empty "values" array of strings`);
    values = raw.values as string[];
  }

  const explicitOptional = typeof raw.optional === 'boolean' ? raw.optional : undefined;
  // See the file-header note: Prisma requires a nullable FK for onDelete:SetNull.
  const inferredOptional = type === 'relation' && onDelete === 'SetNull';

  return {
    name,
    type,
    unique: raw.unique === true,
    optional: explicitOptional ?? inferredOptional,
    default: raw.default,
    values,
    relation,
    onDelete,
    external,
  };
}

/** Parses an authored `FieldDef` (shorthand string or relation/enum object) into
 *  the normalized shape every `fieldRegistry` fragment producer consumes. */
export function normalizeField(name: string, raw: string | Record<string, unknown>): NormalizedField {
  return typeof raw === 'string' ? normalizeShorthand(name, raw) : normalizeObject(name, raw);
}

// ---------------------------------------------------------------------------
// Relation labels — which column(s) stand in for a related row.
// ---------------------------------------------------------------------------

/** Single-column display names, in preference order. Checked before the
 *  `firstName`+`lastName` pair so an explicit `name`/`title` always wins. */
const LABEL_FIELD_PREFERENCE = ['name', 'title', 'label'];

/** Resolves, per model in `def`, the column(s) that stand in for a whole row
 *  wherever only a stub is loaded. Order: `name`/`title`/`label`, then a
 *  `firstName`+`lastName` pair, then `code`, then the first string-ish field.
 *
 *  A target model that isn't in this def falls back to `id` — unknowable here,
 *  and `id` is the one column guaranteed to exist and compile (a wrong guess
 *  like `name` is a build error, which is exactly what this replaces). */
export function resolveRelationLabels(def: ModuleDef): Map<string, RelationLabel> {
  const labels = new Map<string, RelationLabel>();
  for (const entity of def.entities) {
    const stringish = Object.entries(entity.fields)
      .map(([name, raw]) => normalizeField(name, raw))
      .filter((nf) => nf.type === 'string' || nf.type === 'text');
    const names = new Set(stringish.map((nf) => nf.name));

    const preferred = LABEL_FIELD_PREFERENCE.find((candidate) => names.has(candidate));
    const fields = preferred
      ? [preferred]
      : names.has('firstName') && names.has('lastName')
        ? ['firstName', 'lastName']
        : names.has('code')
          ? ['code']
          : stringish.length > 0
            ? [stringish[0].name]
            : ['id'];

    labels.set(entity.model, { fields });
  }
  return labels;
}

/** The label columns of `nf`'s target, defaulting to `id` for a field that
 *  never went through `normalizeEntityFields`. */
export function labelFieldsOf(nf: NormalizedField): string[] {
  return nf.relationLabel?.fields ?? ['id'];
}

/** Every column of the related row the API loads and the response type
 *  declares: always `id`, plus the label columns — deduped, so a target whose
 *  label *is* `id` doesn't emit `{ id, id }`. */
export function relationStubColumns(nf: NormalizedField): string[] {
  return ['id', ...labelFieldsOf(nf).filter((f) => f !== 'id')];
}

/** `a.firstName + ' ' + a.lastName` (or just `a.name`) — the display expression
 *  for a *non-null* related row held in `target`. */
export function labelJoin(fields: string[], target: string): string {
  return fields.map((f) => `${target}.${f}`).join(" + ' ' + ");
}

/** Same, for a target that may be null/undefined — falls back to `fallback`. */
export function labelJoinNullable(fields: string[], target: string, fallback = "'—'"): string {
  return fields.length === 1
    ? `${target}?.${fields[0]} ?? ${fallback}`
    : `${target} ? ${labelJoin(fields, target)} : ${fallback}`;
}

/**
 * The zod line for a field in a WRITE schema (create/update, and a workflow
 * transition's body) — as distinct from a response schema.
 *
 * date/datetime/time travel as strings on the wire: that is what a native
 * `<input type="date">` yields, and it keeps react-hook-form's resolver
 * generics unified (`z.coerce.date`'s input type ≠ its output type otherwise
 * breaks them). Everything else is the registry's own line.
 */
export function writeZodLine(nf: NormalizedField): string {
  if (nf.type === 'time') {
    return `${nf.name}: z.string().regex(/^([01]\\d|2[0-3]):[0-5]\\d$/)${nf.optional ? '.nullish()' : ''}`;
  }
  if (nf.type === 'date' || nf.type === 'datetime') {
    return `${nf.name}: z.string()${nf.optional ? '.nullish()' : ''}`;
  }
  return fieldRegistry[nf.type].zod(nf);
}

/** `normalizeField` over an entity's whole field map, with each relation
 *  field's `relationLabel` resolved against the rest of the def — the entry
 *  point every emitter uses (they must all agree on the label, or the API's
 *  `select`, the response schema and the table cell drift apart). */
export function normalizeEntityFields(entity: EntityDef, labels: Map<string, RelationLabel>): NormalizedField[] {
  return Object.entries(entity.fields).map(([name, raw]) => {
    const nf = normalizeField(name, raw);
    if (nf.type === 'relation' && nf.relation) {
      // An external target can't be introspected — its authored labelFields
      // ARE the label. Internal targets resolve against the def as before.
      nf.relationLabel = nf.external
        ? { fields: nf.external.labelFields }
        : labels.get(nf.relation) ?? { fields: ['id'] };
    }
    return nf;
  });
}

// ---------------------------------------------------------------------------
// fieldRegistry
// ---------------------------------------------------------------------------

/** Per-type fragment producers. Each returns one string:
 *  - `prisma`: a full schema field line (relation returns two, `\n`-joined).
 *  - `zod` / `tsType`: a `"<propName>: <expr>"` line for a `z.object({...})` /
 *    `interface {...}` block (relation uses `<name>Id`).
 *  - `formControl`: one self-closing JSX element for a generated form.
 *  - `column`: one `ColumnDef`-shaped object-literal expression for a
 *    generated `columns.tsx` (tanstack-table `accessorKey`/`header`/`cell`).
 *  `formControl`/`column` are optional/unique/default-agnostic, matching the
 *  spec's field-type table (only `prisma`/`zod`/`tsType` vary on those). */
export interface FieldFragments {
  prisma(nf: NormalizedField): string;
  zod(nf: NormalizedField): string;
  tsType(nf: NormalizedField): string;
  formControl(nf: NormalizedField): string;
  column(nf: NormalizedField): string;
}

const opt = (nf: NormalizedField): string => (nf.optional ? '?' : '');
const zopt = (nf: NormalizedField): string => (nf.optional ? '.nullish()' : '');
const topt = (nf: NormalizedField): string => (nf.optional ? ' | null' : '');

/** Trailing `@unique`/`@default(...)` Prisma attributes, shared by every scalar type. */
function attrs(nf: NormalizedField): string {
  return `${nf.unique ? ' @unique' : ''}${prismaDefault(nf)}`;
}

function prismaDefault(nf: NormalizedField): string {
  if (nf.default === undefined) return '';
  switch (nf.type) {
    case 'boolean':
      return ` @default(${nf.default ? 'true' : 'false'})`;
    case 'int':
    case 'money':
      return ` @default(${Number(nf.default)})`;
    case 'enum':
      // Bare enum member identifier — not quoted.
      return ` @default(${String(nf.default)})`;
    case 'date':
    case 'datetime':
      return String(nf.default).toLowerCase() === 'now'
        ? ' @default(now())'
        : ` @default(${JSON.stringify(String(nf.default))})`;
    case 'time':
      throw new Error(`field "${nf.name}": time fields do not support defaults`);
    default:
      return ` @default(${JSON.stringify(String(nf.default))})`;
  }
}

/** Soft-token badge colors (matches the existing `orderStatusVariant` convention
 *  in `template/web/src/app/(app)/ecommerce/orders/order-status.ts`), cycled by
 *  the enum member's position in `values` so every generated enum column gets a
 *  distinct, deterministic color without hand-authoring a variant map. */
const ENUM_BADGE_COLORS = [
  'bg-primary-soft text-primary',
  'bg-info-soft text-info',
  'bg-success-soft text-success',
  'bg-warning-soft text-warning',
  'bg-danger-soft text-danger',
];

export function enumColorMapLiteral(values: string[]): string {
  const entries = values.map((v, i) => `${JSON.stringify(v)}: '${ENUM_BADGE_COLORS[i % ENUM_BADGE_COLORS.length]}'`);
  return `{ ${entries.join(', ')} }`;
}

/** A sortable column header: a `DataTableColumnHeader` render fn rather than a
 *  plain string, so every generated column gets a click-to-sort toggle. The
 *  emitted `columns.tsx` imports that component unconditionally. */
export function sortableHeader(nf: NormalizedField): string {
  return `header: ({ column }) => <DataTableColumnHeader column={column} title=${JSON.stringify(label(nf.name))} />`;
}

/**
 * `image` and `file` — a String column holding a storage KEY (see
 * `common/storage.ts`), never the bytes and never a URL. One shape serves
 * both; they differ only in accepted mime and in how `emit/web.ts` renders
 * them (thumbnail vs download link), which is hand-built there rather than
 * spliced from these fragments.
 */
const fileLikeField: FieldFragments = {
  prisma: (nf) => `${nf.name}  String${opt(nf)}${attrs(nf)}`,
  zod: (nf) => `${nf.name}: z.string()${zopt(nf)}`,
  tsType: (nf) => `${nf.name}: string${topt(nf)}`,
  formControl: (nf) => `<Input name="${nf.name}" label="${label(nf.name)}" />`,
  column: (nf) => `{ accessorKey: '${nf.name}', ${sortableHeader(nf)} }`,
};

const stringField: FieldFragments = {
  prisma: (nf) => `${nf.name}  String${opt(nf)}${attrs(nf)}`,
  zod: (nf) => `${nf.name}: z.string()${zopt(nf)}`,
  tsType: (nf) => `${nf.name}: string${topt(nf)}`,
  formControl: (nf) => `<Input name="${nf.name}" label="${label(nf.name)}" />`,
  column: (nf) =>
    `{ accessorKey: '${nf.name}', ${sortableHeader(nf)}, cell: ({ row }) => row.original.${nf.name} }`,
};

const textField: FieldFragments = {
  prisma: (nf) => `${nf.name}  String${opt(nf)} @db.Text${attrs(nf)}`,
  zod: (nf) => `${nf.name}: z.string()${zopt(nf)}`,
  tsType: (nf) => `${nf.name}: string${topt(nf)}`,
  formControl: (nf) => `<Textarea name="${nf.name}" label="${label(nf.name)}" />`,
  column: (nf) =>
    `{ accessorKey: '${nf.name}', ${sortableHeader(nf)}, cell: ({ row }) => ` +
    `<span className="truncate block max-w-xs text-muted-foreground">{row.original.${nf.name}}</span> }`,
};

const intField: FieldFragments = {
  prisma: (nf) => `${nf.name}  Int${opt(nf)}${attrs(nf)}`,
  zod: (nf) => `${nf.name}: z.number().int()${zopt(nf)}`,
  tsType: (nf) => `${nf.name}: number${topt(nf)}`,
  formControl: (nf) => `<Input type="number" name="${nf.name}" label="${label(nf.name)}" />`,
  column: (nf) =>
    `{ accessorKey: '${nf.name}', ${sortableHeader(nf)}, cell: ({ row }) => ` +
    `<span className="tabular-nums">{row.original.${nf.name}}</span> }`,
};

/** money = Int cents; the field keeps its own `Cents`-suffixed name (e.g. `priceCents`) — the
 *  registry never renames it. Column/form fragments are the ones representative in the brief. */
const moneyField: FieldFragments = {
  prisma: (nf) => `${nf.name}  Int${opt(nf)}${attrs(nf)}`,
  zod: (nf) => `${nf.name}: z.number().int()${zopt(nf)}`,
  tsType: (nf) => `${nf.name}: number${topt(nf)}`,
  formControl: (nf) => `<MoneyInput name="${nf.name}" label="${label(nf.name)}" />`,
  column: (nf) =>
    `{ accessorKey: '${nf.name}', ${sortableHeader(nf)}, cell: ({ row }) => formatCents(row.original.${nf.name}) }`,
};

const booleanField: FieldFragments = {
  prisma: (nf) => `${nf.name}  Boolean${opt(nf)}${attrs(nf)}`,
  zod: (nf) => `${nf.name}: z.boolean()${zopt(nf)}`,
  tsType: (nf) => `${nf.name}: boolean${topt(nf)}`,
  formControl: (nf) => `<Switch name="${nf.name}" label="${label(nf.name)}" />`,
  column: (nf) =>
    `{ accessorKey: '${nf.name}', ${sortableHeader(nf)}, cell: ({ row }) => ` +
    `<Badge variant={row.original.${nf.name} ? 'default' : 'secondary'}>{row.original.${nf.name} ? 'Yes' : 'No'}</Badge> }`,
};

/**
 * A date/datetime column's cell expression. An **optional** date arrives as
 * `Date | null | undefined`, which `new Date(...)` does not accept — emitting
 * the bare call makes the generated column fail `tsc` (first hit by
 * amazonstore's `Shipment.shippedAt`). Optional fields therefore render an em
 * dash when absent, matching how the relation column handles a missing row.
 */
function dateCell(nf: NormalizedField, method: 'toLocaleDateString' | 'toLocaleString'): string {
  const value = `row.original.${nf.name}`;
  return nf.optional
    ? `${value} ? new Date(${value}).${method}() : '—'`
    : `new Date(${value}).${method}()`;
}

const dateField: FieldFragments = {
  prisma: (nf) => `${nf.name}  DateTime${opt(nf)} @db.Date${attrs(nf)}`,
  zod: (nf) => `${nf.name}: z.coerce.date()${zopt(nf)}`,
  tsType: (nf) => `${nf.name}: Date${topt(nf)}`,
  formControl: (nf) => `<DatePicker name="${nf.name}" label="${label(nf.name)}" />`,
  column: (nf) =>
    `{ accessorKey: '${nf.name}', ${sortableHeader(nf)}, cell: ({ row }) => ` +
    `${dateCell(nf, 'toLocaleDateString')} }`,
};

const datetimeField: FieldFragments = {
  prisma: (nf) => `${nf.name}  DateTime${opt(nf)}${attrs(nf)}`,
  zod: (nf) => `${nf.name}: z.coerce.date()${zopt(nf)}`,
  tsType: (nf) => `${nf.name}: Date${topt(nf)}`,
  formControl: (nf) => `<DateTimePicker name="${nf.name}" label="${label(nf.name)}" />`,
  column: (nf) =>
    `{ accessorKey: '${nf.name}', ${sortableHeader(nf)}, cell: ({ row }) => ` +
    `${dateCell(nf, 'toLocaleString')} }`,
};

/** A time column's cell: the response holds a Date (Prisma `@db.Time(0)`)
 *  whose date part is a dummy — display only the HH:mm slice. Optional
 *  fields render an em dash when absent, matching `dateCell`. */
function timeCell(nf: NormalizedField): string {
  const value = `row.original.${nf.name}`;
  return nf.optional
    ? `${value} ? new Date(${value}).toISOString().slice(11, 16) : '—'`
    : `new Date(${value}).toISOString().slice(11, 16)`;
}

/** time = time-of-day. DB: `DateTime @db.Time(0)`; write wire: "HH:mm" string
 *  (the schema emitters' createLines override); response: a Date whose date
 *  part is a dummy 1970-01-01 (the service's dataValueExpr conversion). */
const timeField: FieldFragments = {
  prisma: (nf) => `${nf.name}  DateTime${opt(nf)} @db.Time(0)${attrs(nf)}`,
  zod: (nf) => `${nf.name}: z.coerce.date()${zopt(nf)}`,
  tsType: (nf) => `${nf.name}: Date${topt(nf)}`,
  formControl: (nf) => `<Input type="time" name="${nf.name}" label="${label(nf.name)}" />`,
  column: (nf) =>
    `{ accessorKey: '${nf.name}', ${sortableHeader(nf)}, cell: ({ row }) => ${timeCell(nf)} }`,
};

function assertEnum(nf: NormalizedField): asserts nf is NormalizedField & { values: string[] } {
  if (!nf.values || nf.values.length === 0) {
    throw new Error(`field "${nf.name}": enum fragment requires "values" — did it skip normalizeField?`);
  }
}

const enumField: FieldFragments = {
  prisma: (nf) => {
    assertEnum(nf);
    return `${nf.name}  ${pascalCase(nf.name)}${opt(nf)}${attrs(nf)}`;
  },
  zod: (nf) => {
    assertEnum(nf);
    return `${nf.name}: z.enum(${JSON.stringify(nf.values)})${zopt(nf)}`;
  },
  tsType: (nf) => {
    assertEnum(nf);
    return `${nf.name}: ${nf.values.map((v) => JSON.stringify(v)).join(' | ')}${topt(nf)}`;
  },
  formControl: (nf) => {
    assertEnum(nf);
    return `<Select name="${nf.name}" label="${label(nf.name)}" options={${JSON.stringify(nf.values)}} />`;
  },
  column: (nf) => {
    assertEnum(nf);
    return (
      `{ accessorKey: '${nf.name}', ${sortableHeader(nf)}, cell: ({ row }) => ` +
      `<Badge className={cn('border-transparent', (${enumColorMapLiteral(nf.values)} as Record<string, string>)[row.original.${nf.name}])}>` +
      `{row.original.${nf.name}}</Badge> }`
    );
  },
};

function assertRelation(nf: NormalizedField): asserts nf is NormalizedField & { relation: string; onDelete: string } {
  if (!nf.relation || !nf.onDelete) {
    throw new Error(`field "${nf.name}": relation fragment requires "relation"+"onDelete" — did it skip normalizeField?`);
  }
}

/** Two Prisma lines: the FK scalar (`<name>Id`) + the relation field itself. zod/tsType
 *  validate the FK id string; formControl/column operate on the loaded related entity. */
const relationField: FieldFragments = {
  prisma: (nf) => {
    assertRelation(nf);
    const fk = `${nf.name}Id  String${opt(nf)}${nf.unique ? ' @unique' : ''}`;
    const rel = `${nf.name}  ${nf.relation}${opt(nf)} @relation(fields: [${nf.name}Id], references: [id], onDelete: ${nf.onDelete})`;
    return `${fk}\n${rel}`;
  },
  zod: (nf) => `${nf.name}Id: z.string()${zopt(nf)}`,
  tsType: (nf) => `${nf.name}Id: string${topt(nf)}`,
  formControl: (nf) => {
    assertRelation(nf);
    return `<Combobox name="${nf.name}Id" label="${label(nf.name)}" entity="${nf.relation}" />`;
  },
  // The API nests the loaded related row under the relation's own field name
  // (Prisma `include: { category: { select: … } }`); which column(s) display it
  // comes from `relationLabel` — resolved per target model, never assumed.
  //
  // `accessorFn` (not `accessorKey`) so the column's *value* is the display
  // string rather than the nested object. Sorting and the global filter both
  // read the accessor, so keying it would sort by object identity and make the
  // column unsearchable — the visible text would never match a query.
  column: (nf) => {
    const labelFields = labelFieldsOf(nf);
    return (
      `{ id: '${nf.name}', ` +
      `accessorFn: (row) => ${labelJoinNullable(labelFields, `row.${nf.name}`, `''`)}, ` +
      `${sortableHeader(nf)}, ` +
      `cell: ({ row }) => ${labelJoinNullable(labelFields, `row.original.${nf.name}`)} }`
    );
  },
};

export const fieldRegistry: Record<FieldType, FieldFragments> = {
  string: stringField,
  text: textField,
  int: intField,
  money: moneyField,
  boolean: booleanField,
  date: dateField,
  datetime: datetimeField,
  time: timeField,
  enum: enumField,
  relation: relationField,
  image: fileLikeField,
  file: fileLikeField,
};
