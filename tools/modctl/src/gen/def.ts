/**
 * ModuleDef — the single declarative artifact a module author writes at
 * `template/modules/<name>.def.ts`. The generator (this directory,
 * `tools/modctl/src/gen/`) projects one `ModuleDef` through a field-type
 * registry into every boilerplate layer: Prisma schema, NestJS
 * controller/service/zod, Next UI, seed/seam scaffolds, and the modctl
 * manifest pins. See:
 *  - docs/superpowers/specs/2026-07-26-module-generator-design.md
 *    ("The definition — ModuleDef") for the authoritative shape + the
 *    field-type vocabulary table.
 *  - docs/superpowers/plans/2026-07-26-module-generator.md
 *    ("Shared type contract") for these exact signatures — every later task
 *    imports them, so they must not drift from that block.
 *
 * Deliberately standalone: this does NOT import the hand-written
 * `ModuleManifest` from `../types.ts` (the existing modctl manifest shape).
 * A later task (`defToManifest`) bridges the two.
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Shared type contract — later tasks (field registry, emitters, writer, CLI)
// import these. Keep identical to the plan's "Shared type contract" block.
// ---------------------------------------------------------------------------

/** A role name, `'public'`, or any other string — widened so the type still
 *  offers autocomplete on the well-known values without rejecting a future role. */
export type Access = 'ADMIN' | 'USER' | 'public' | (string & {});

/** The 12 field types the generator knows how to project (spec's field-type
 *  table, plus `time` — a time-of-day for shift-style schedules — and
 *  `image`/`file`, which are String columns holding a storage KEY, never the
 *  bytes: see the file-and-image spec). */
export type FieldType =
  | 'string'
  | 'text'
  | 'int'
  | 'money'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'time'
  | 'enum'
  | 'relation'
  | 'image'
  | 'file';

/**
 * A field after shorthand parsing (Task 2's `normalizeField`). Not part of
 * the authored `ModuleDef` — it's the shape every field-registry fragment
 * producer (`prisma`/`zod`/`tsType`/`formControl`/`column`) consumes.
 */
/**
 * How a *related* row is displayed wherever the generator only loads a stub of
 * it (the API's `select`, the response schema's nested object, a table cell, a
 * combobox option). Resolved per target model by `fields.ts`'s
 * `resolveRelationLabels` — never assumed, because not every model has a
 * `name` column (`Property` has `title`; `Student` has `firstName`/`lastName`).
 */
export interface RelationLabel {
  /** Columns to select/expose on the nested row, joined with a space to display. */
  fields: string[];
}

export interface NormalizedField {
  name: string;
  type: FieldType;
  unique: boolean;
  optional: boolean;
  default?: unknown;
  values?: string[]; // enum
  relation?: string; // relation
  onDelete?: 'Cascade' | 'Restrict' | 'SetNull' | 'NoAction'; // relation
  /** relation — the target model's display columns; attached by
   *  `normalizeEntityFields` (needs the whole def, so `normalizeField` alone
   *  can't resolve it). */
  relationLabel?: RelationLabel;
  /** relation — set when the target model lives OUTSIDE this def (another
   *  module's schema). Carries what the emitters can't introspect: the schema
   *  file the identity pin adds the back-reference to, the display column(s),
   *  and optionally an existing `{ label, value }[]` options endpoint. */
  external?: ExternalRelation;
}

/** Metadata for a relation whose target model is defined in another module's
 *  schema file (see `NormalizedField.external`). */
export interface ExternalRelation {
  /** apps/-relative schema path holding the target model, e.g.
   *  'api/prisma/schema/attendance.prisma'. */
  schema: string;
  /** The target's display column(s) — selected in the API include and shown
   *  in columns/combobox labels. */
  labelFields: string[];
  /** An existing endpoint returning `{ label, value }[]` for the form
   *  combobox; without it the form falls back to the conventional (likely
   *  404ing) same-module path, same as an `expose:'none'` internal target. */
  optionsPath?: string;
}

export interface EntityDef {
  model: string;
  expose: 'none' | 'readonly' | 'crud';
  audit?: boolean;
  /**
   * Shorthand string (`'<type>[!][?][=default]'`) or a loosely-typed object
   * (the relation/enum shape — `{ relation: 'Category', onDelete: 'SetNull' }`,
   * `{ values: [...] }`, etc.). Full shorthand parsing is Task 2's
   * `normalizeField`; this file only sanity-checks the string form.
   */
  fields: Record<string, string | Record<string, unknown>>;
  api?: { list?: Access; detail?: Access; create?: Access; update?: Access; delete?: Access };
  ui?: {
    list?: string[];
    form?: string[];
    /**
     * The field `?from`/`?to` and `/summary?period=` filter on. Defaults to
     * the first `date`/`datetime` in `list`, falling back to `createdAt`.
     * Must name a `date`/`datetime` field — declare it when the entity has
     * several and the first one in `list` isn't the meaningful one (a
     * booking's `scheduledAt` rather than its `remindedAt`).
     */
    dateField?: string;
    /**
     * Override for the `?q` field set. The default is every `string`/`text`
     * field in `list` plus each relation's display columns; name fields here
     * to narrow or widen that.
     */
    search?: string[];
    /**
     * Fields a PUBLIC (unauthenticated) caller may read. A whitelist, never a
     * blacklist: a column added later is invisible to the storefront until
     * someone deliberately names it here.
     *
     * Deliberately not derived from `list` — that exists for staff
     * convenience, and a column added for the back office must never become
     * world-readable as a side effect.
     */
    public?: string[];
  };
  seams?: string[];
  /**
   * Child rows written THROUGH this entity — an order's lines, an invoice's
   * items. The parent's create/update accept them nested and write everything
   * in one transaction, so a half-written parent is not reachable.
   *
   * `'OrderItem'` is shorthand for `{ entity: 'OrderItem' }`; `via` and `as`
   * are derived when omitted (see `normalizeChildren`).
   */
  children?: (string | {
    entity: string;
    /** The child's relation field pointing back here. Derived when the child
     *  has exactly one such relation; required when it has several. */
    via?: string;
    /** Key the nested array takes in the write payload. Defaults to the
     *  camelCase plural of the model (`OrderItem` -> `orderItems`). */
    as?: string;
    /** `'nested-only'` (default) drops the child's own write routes so its
     *  parent's computed totals can never disagree with its rows.
     *  `'independent'` leaves the child exactly as it is today. */
    childWrites?: 'nested-only' | 'independent';
    /**
     * Numeric fields the line-items form multiplies for a DISPLAY-ONLY row
     * figure (`['quantity', 'unitPriceCents']` -> "$20.00").
     *
     * Declared rather than guessed: the form is doing arithmetic on values the
     * user just typed, and must not be mistaken for the record's computed
     * column — that one comes from a server seam which may apply tax or tiered
     * pricing the browser cannot see. Omit it and no figure is shown.
     */
    rowTotal?: string[];
  })[];
  /**
   * Fields the SERVER fills, from a `compute<Model><Field>` seam.
   *
   * They stay real columns — so `?sort=` and `/summary`'s `sum`/`avg` keep
   * working — but are stripped from `<Model>Create`/`<Model>Update`, so a
   * client can never post one. Money belongs here: a total the caller supplies
   * is a trust boundary with nothing on it.
   */
  computed?: string[];
}

export interface ModuleDef {
  name: string;
  entities: EntityDef[];
  nav?: { section: string; items: { label: string; to: string; roles: string[] }[] };
  seed?: boolean | string;
}

/** One emitted file; `path` is `apps/`-relative. `owned` files (Task 3's
 *  writer) are scaffolded once and never overwritten on regen. */
export interface EmitFile {
  path: string;
  contents: string;
  owned?: boolean;
  /**
   * Module-independent: identical bytes whatever def produced it (the
   * `api/src/common/**` runtime helpers). Such a file gets a banner that
   * names no owning module — see `banner()` — so it neither goes stale when
   * a module is removed nor differs between defs.
   */
  shared?: boolean;
}

// ---------------------------------------------------------------------------
// zod meta-schema — mirrors the types above so an authored def gets a real
// runtime check (TS only verifies the literal object at the def's own call
// site; `loadDef` returns an `unknown`-shaped dynamic import at runtime).
// ---------------------------------------------------------------------------

// Must stay in sync with `FieldType` above AND with `fields.ts`'s own
// FIELD_TYPES — this copy only backs the fail-fast shorthand regex, so a stale
// one rejects a perfectly valid field with a confusing "not a valid shorthand".
const FIELD_TYPES = [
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
] as const;

const ON_DELETE_VALUES = ['Cascade', 'Restrict', 'SetNull', 'NoAction'] as const;

/** `Access` is a role name or `'public'`, but the type stays open to any
 *  string — the schema mirrors that widening rather than a closed enum. */
const AccessSchema = z.string();

/** Shorthand string, or the loosely-typed object form (`Record<string, unknown>`
 *  in the TS type — relation/enum shapes aren't given their own schema here,
 *  matching how loosely `EntityDef.fields` types them). */
const FieldDefSchema = z.union([z.string(), z.record(z.string(), z.unknown())]);

const EntityDefSchema = z.strictObject({
  model: z.string().min(1),
  expose: z.enum(['none', 'readonly', 'crud']),
  audit: z.boolean().optional(),
  fields: z.record(z.string(), FieldDefSchema),
  api: z
    .strictObject({
      list: AccessSchema.optional(),
      detail: AccessSchema.optional(),
      create: AccessSchema.optional(),
      update: AccessSchema.optional(),
      delete: AccessSchema.optional(),
    })
    .optional(),
  ui: z
    .strictObject({
      list: z.array(z.string()).optional(),
      form: z.array(z.string()).optional(),
      dateField: z.string().min(1).optional(),
      search: z.array(z.string().min(1)).min(1).optional(),
      public: z.array(z.string().min(1)).min(1).optional(),
    })
    .optional(),
  seams: z.array(z.string()).optional(),
  children: z
    .array(
      z.union([
        z.string().min(1),
        z.strictObject({
          entity: z.string().min(1),
          via: z.string().min(1).optional(),
          as: z.string().min(1).optional(),
          childWrites: z.enum(['nested-only', 'independent']).optional(),
          rowTotal: z.array(z.string().min(1)).min(1).optional(),
        }),
      ]),
    )
    .min(1)
    .optional(),
  computed: z.array(z.string().min(1)).min(1).optional(),
});

const NavDefSchema = z.strictObject({
  section: z.string(),
  items: z.array(
    z.strictObject({
      label: z.string(),
      to: z.string(),
      roles: z.array(z.string()),
    }),
  ),
});

/**
 * Mirrors `ModuleDef`, structurally. Cross-field rules — a `ui` name must
 * exist in that entity's `fields`, a relation must target a known model,
 * etc. — can't be expressed by zod alone (they reach across sibling fields)
 * and are checked separately by `validateDef`.
 */
export const ModuleDefSchema = z.strictObject({
  name: z.string().min(1),
  entities: z.array(EntityDefSchema).min(1),
  nav: NavDefSchema.optional(),
  seed: z.union([z.boolean(), z.string()]).optional(),
});

// ---------------------------------------------------------------------------
// loadDef — dynamic-imports the authored def
// ---------------------------------------------------------------------------

const HERE = dirname(fileURLToPath(import.meta.url)); // tools/modctl/src/gen
const REPO = join(HERE, '..', '..', '..', '..');
const TEMPLATE_MODULES = join(REPO, 'template', 'modules');

/**
 * Dynamic-imports `template/modules/<name>.def.ts` and returns its single
 * named export. Unlike the modctl manifest (a fixed `export const manifest`),
 * a def names its export after the module itself (e.g. `export const
 * ecommerce: ModuleDef = {...}`) — so this grabs whichever one export exists
 * and fails loudly if there isn't exactly one.
 */
export async function loadDef(name: string): Promise<ModuleDef> {
  const path = join(TEMPLATE_MODULES, `${name}.def.ts`);
  if (!existsSync(path)) throw new Error(`module def not found: ${name} (${path})`);

  const mod = (await import(path)) as Record<string, unknown>;
  const keys = Object.keys(mod);
  if (keys.length !== 1) {
    throw new Error(
      `template/modules/${name}.def.ts must have exactly one named export ` +
        `(found ${keys.length}${keys.length ? `: ${keys.join(', ')}` : ''})`,
    );
  }
  return mod[keys[0]] as ModuleDef;
}

// ---------------------------------------------------------------------------
// validateDef — zod structural parse + cross-field checks
// ---------------------------------------------------------------------------

function formatZodError(error: z.ZodError): string {
  const [first, ...rest] = error.issues;
  const path = first?.path?.length ? first.path.join('.') : '(root)';
  const more = rest.length ? ` (+${rest.length} more issue${rest.length === 1 ? '' : 's'})` : '';
  return `ModuleDef invalid at ${path}: ${first?.message ?? error.message}${more}`;
}

/** Is this raw field def the object form of a relation, i.e. does it declare
 *  a `relation` target (`{ relation: 'Category', onDelete: 'SetNull' }`)? */
function isRelationFieldDef(fieldDef: string | Record<string, unknown>): fieldDef is Record<string, unknown> {
  return typeof fieldDef === 'object' && fieldDef !== null && 'relation' in fieldDef;
}

/**
 * Lightweight sanity check for the field shorthand grammar
 * `<type>[!][?][=default]` (`!` = unique — the pilot def spells it `!unique`,
 * which this accepts too; `?` = optional; `=` = default value). Full parsing
 * into a `NormalizedField` is Task 2's `normalizeField`; this only rejects
 * strings that plainly couldn't parse (unknown type, garbage suffix) — a
 * sanity check, not a second parser.
 */
const SHORTHAND_RE = new RegExp(`^(?:${FIELD_TYPES.join('|')})(?:!(?:unique)?)?\\??(?:=.*)?$`);

// ---------------------------------------------------------------------------
// children — composition, normalized. The parent owns the write; the child is
// reachable only through it (unless the def opts out per entity).
// ---------------------------------------------------------------------------

/** One authored `children` entry after derivation. */
export interface ChildDef {
  entity: string;
  /** The child's relation field pointing at the parent. */
  via: string;
  /** That relation's FK column — what the nested payload must NOT carry, since
   *  the parent supplies it. */
  viaFk: string;
  /** Payload key for the nested array. */
  as: string;
  childWrites: 'nested-only' | 'independent';
  /** Display-only: numeric fields the form multiplies per row. */
  rowTotal?: string[];
}

/** `OrderItem` -> `orderItems`. Predictable beats clever; `as` overrides it. */
function defaultAs(model: string): string {
  const camel = model.charAt(0).toLowerCase() + model.slice(1);
  return camel.endsWith('s') ? `${camel}es` : `${camel}s`;
}

/** The raw field's relation target, or undefined for a non-relation. */
function relationTargetOf(raw: unknown): string | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const rel = (raw as { relation?: unknown }).relation;
  return typeof rel === 'string' ? rel : undefined;
}

/**
 * Resolves an entity's `children`. `via` is DERIVED from the child's single
 * relation back to the parent — zero or several is an error, never a guess:
 * picking the wrong edge would silently write rows onto the wrong parent.
 */
export function normalizeChildren(entity: EntityDef, def: ModuleDef): ChildDef[] {
  return (entity.children ?? []).map((raw) => {
    const authored = typeof raw === 'string' ? { entity: raw } : raw;
    const child = def.entities.find((e) => e.model === authored.entity);
    if (!child) {
      throw new Error(`${entity.model}.children: "${authored.entity}" is not a model of this def`);
    }

    const backRefs = Object.entries(child.fields)
      .filter(([, f]) => relationTargetOf(f) === entity.model)
      .map(([name]) => name);

    let via = authored.via;
    if (via) {
      if (!backRefs.includes(via)) {
        throw new Error(
          `${entity.model}.children."${authored.entity}".via: "${via}" is not a relation from ` +
            `${authored.entity} to ${entity.model} (has: ${backRefs.join(', ') || 'none'})`,
        );
      }
    } else if (backRefs.length === 1) {
      via = backRefs[0];
    } else {
      throw new Error(
        `${entity.model}.children."${authored.entity}": ${backRefs.length === 0 ? 'no' : `${backRefs.length}`} ` +
          `relation(s) from ${authored.entity} to ${entity.model} — ` +
          (backRefs.length === 0
            ? `add one, or this is not a child`
            : `name the right one with "via" (${backRefs.join(', ')})`),
      );
    }

    return {
      entity: authored.entity,
      via,
      viaFk: `${via}Id`,
      as: authored.as ?? defaultAs(authored.entity),
      childWrites: authored.childWrites ?? 'nested-only',
      rowTotal: authored.rowTotal,
    };
  });
}

/** Parent model -> its resolved children, for every entity declaring any. */
export function childrenOf(def: ModuleDef): Map<string, ChildDef[]> {
  return new Map(
    def.entities.filter((e) => (e.children ?? []).length > 0).map((e) => [e.model, normalizeChildren(e, def)]),
  );
}

/** Is this model written only through a parent? Its own write routes are then
 *  not emitted, so the parent's computed totals cannot drift from its rows. */
export function isNestedOnlyChild(model: string, def: ModuleDef): boolean {
  for (const kids of childrenOf(def).values()) {
    if (kids.some((k) => k.entity === model && k.childWrites === 'nested-only')) return true;
  }
  return false;
}

/**
 * Non-fatal def warnings, for `gen`'s existing `warned` channel.
 *
 * `validateDef` throws, and this case must not fail the run: the def asked for
 * `'independent'` deliberately. It still gets said out loud on every generate,
 * because the failure it invites is silent.
 */
export function collectDefWarnings(def: ModuleDef): string[] {
  const out: string[] = [];

  // An external relation in `ui.form` needs a combobox options source, and this
  // module cannot mount one — the target model belongs to another schema. The
  // emitted fetcher falls back to the conventional same-module path, which
  // always 404s. It compiles (web.ts types that row inline), so nothing else
  // says this out loud.
  for (const entity of def.entities) {
    if (entity.expose === 'none') continue;
    for (const name of entity.ui?.form ?? []) {
      const fieldDef = entity.fields[name];
      if (fieldDef === undefined || !isRelationFieldDef(fieldDef)) continue;
      const external = fieldDef.external as { optionsPath?: unknown } | undefined;
      if (external === undefined || external.optionsPath !== undefined) continue;
      out.push(
        `${entity.model}.${name} is an external relation to ${String(fieldDef.relation)} in ui.form ` +
          `without external.optionsPath — its combobox will 404 (point optionsPath at an endpoint ` +
          `returning { label, value }[], or drop ${name} from ui.form)`,
      );
    }
  }

  for (const parent of def.entities) {
    const computed = parent.computed ?? [];
    if (computed.length === 0) continue;
    for (const child of normalizeChildren(parent, def)) {
      if (child.childWrites !== 'independent') continue;
      out.push(
        `${child.entity} is childWrites:'independent' while ${parent.model} computes ${computed.join(', ')} — ` +
          `writing a ${child.entity} directly leaves those values stale`,
      );
    }
  }
  return out;
}

/**
 * `ModuleDefSchema.parse` (structural) plus the cross-field checks the
 * schema can't express on its own:
 *  - every `ui.list`/`ui.form`/`ui.search` name exists in that entity's
 *    `fields`, and `ui.dateField` names one that is a date/datetime;
 *  - every relation field names a model present in `def.entities` and
 *    carries an explicit `onDelete`;
 *  - no `api` op on an `expose:'none'` entity;
 *  - every field shorthand string parses.
 *
 * Throws `Error` naming the offending path on the first failure found.
 * Pure validation — never writes anything.
 */
export function validateDef(def: ModuleDef): void {
  try {
    ModuleDefSchema.parse(def);
  } catch (err) {
    if (err instanceof z.ZodError) throw new Error(formatZodError(err));
    throw err;
  }

  const modelNames = new Set(def.entities.map((e) => e.model));

  def.entities.forEach((entity, entityIndex) => {
    const entityPath = `entities[${entityIndex}]`;
    const fieldNames = new Set(Object.keys(entity.fields));

    // every ui.list / ui.form / ui.search name exists in this entity's fields
    (['list', 'form', 'search', 'public'] as const).forEach((uiKey) => {
      const names = entity.ui?.[uiKey];
      if (!names) return;
      names.forEach((fieldName, i) => {
        if (!fieldNames.has(fieldName)) {
          throw new Error(
            `${entityPath}.ui.${uiKey}[${i}]: "${fieldName}" is not a field of ${entityPath} ` +
              `(model "${entity.model}"); known fields: ${[...fieldNames].join(', ') || '(none)'}`,
          );
        }
      });
    });

    // A computed field must exist, and must not be asked of a form: the
    // server fills it, so a form control could never supply one.
    for (const name of entity.computed ?? []) {
      if (!fieldNames.has(name)) {
        throw new Error(
          `${entityPath}.computed: "${name}" is not a field of ${entityPath} (model "${entity.model}"); ` +
            `known fields: ${[...fieldNames].join(', ') || '(none)'}`,
        );
      }
      if ((entity.ui?.form ?? []).includes(name)) {
        throw new Error(
          `${entityPath}.ui.form: "${name}" is computed — the server fills it, so a form field could never supply it`,
        );
      }
    }

    // ui.dateField names a real date/datetime field — a `?from`/`?to` range
    // over anything else compiles and then filters on the wrong column.
    const dateField = entity.ui?.dateField;
    if (dateField) {
      if (!fieldNames.has(dateField)) {
        throw new Error(
          `${entityPath}.ui.dateField: "${dateField}" is not a field of ${entityPath} ` +
            `(model "${entity.model}"); known fields: ${[...fieldNames].join(', ') || '(none)'}`,
        );
      }
      const raw = entity.fields[dateField];
      // Only the shorthand string form can be a date; the object form is
      // reserved for relations and enums.
      const type = typeof raw === 'string' ? /^[a-z]+/.exec(raw)?.[0] : undefined;
      if (type !== 'date' && type !== 'datetime') {
        throw new Error(
          `${entityPath}.ui.dateField: "${dateField}" is ${type ?? 'not a scalar'}, not a date/datetime`,
        );
      }
    }

    for (const [fieldName, fieldDef] of Object.entries(entity.fields)) {
      const fieldPath = `${entityPath}.fields.${fieldName}`;

      // field shorthand strings parse
      if (typeof fieldDef === 'string') {
        if (!SHORTHAND_RE.test(fieldDef)) {
          throw new Error(
            `${fieldPath}: "${fieldDef}" is not a valid field shorthand ` +
              `(expected "<type>[!][?][=default]", type one of ${FIELD_TYPES.join('|')})`,
          );
        }
        continue;
      }

      // every relation names a known model and has an explicit onDelete.
      // EXCEPTION: an `external` relation targets a model living OUTSIDE this
      // def (another module's schema file — e.g. attendance's `Employee`).
      // It must carry enough metadata for the emitters to work without
      // introspecting the target: the schema file that holds it (where the
      // identity pin adds the back-reference), the label column(s) to display,
      // and optionally an existing options endpoint (must return
      // `{ label, value }[]`) for the form combobox.
      if (isRelationFieldDef(fieldDef)) {
        const target = fieldDef.relation;
        const external = fieldDef.external as
          | { schema?: unknown; labelFields?: unknown; optionsPath?: unknown }
          | undefined;
        if (external !== undefined) {
          if (typeof external !== 'object' || external === null) {
            throw new Error(`${fieldPath}.external: must be an object ({ schema, labelFields, optionsPath? })`);
          }
          if (typeof external.schema !== 'string' || external.schema.length === 0) {
            throw new Error(`${fieldPath}.external.schema: required — the apps/-relative schema file holding "${String(target)}"`);
          }
          const lf = external.labelFields;
          if (!Array.isArray(lf) || lf.length === 0 || !lf.every((f) => typeof f === 'string' && f.length > 0)) {
            throw new Error(`${fieldPath}.external.labelFields: required — non-empty string[] of the target's display column(s)`);
          }
          if (external.optionsPath !== undefined && typeof external.optionsPath !== 'string') {
            throw new Error(`${fieldPath}.external.optionsPath: must be a string path when present`);
          }
          if (modelNames.has(String(target))) {
            throw new Error(
              `${fieldPath}.external: "${String(target)}" IS a model of this def — drop the external marker`,
            );
          }
        } else if (typeof target !== 'string' || !modelNames.has(target)) {
          throw new Error(
            `${fieldPath}.relation: "${String(target)}" is not a model defined in def.entities ` +
              `(known models: ${[...modelNames].join(', ') || '(none)'}). ` +
              `A model from another module needs the external marker: ` +
              `{ relation: '${String(target)}', external: { schema: '<apps-relative .prisma path>', labelFields: ['<col>'] }, onDelete: ... }`,
          );
        }
        const onDelete = fieldDef.onDelete;
        if (typeof onDelete !== 'string' || onDelete.length === 0) {
          throw new Error(
            `${fieldPath}.onDelete: relation "${fieldName}" -> "${target}" must declare an explicit onDelete`,
          );
        }
        if (!(ON_DELETE_VALUES as readonly string[]).includes(onDelete)) {
          throw new Error(`${fieldPath}.onDelete: "${onDelete}" is not one of ${ON_DELETE_VALUES.join(', ')}`);
        }
      }
    }

    // no api op on an expose:'none' entity
    if (entity.expose === 'none' && entity.api) {
      const declaredOps = Object.entries(entity.api).filter(([, access]) => access !== undefined);
      if (declaredOps.length > 0) {
        throw new Error(
          `${entityPath}.api: entity "${entity.model}" has expose:'none' and must not declare api ops ` +
            `(found: ${declaredOps.map(([op]) => op).join(', ')})`,
        );
      }
    }
  });

  validateChildren(def);
}

/**
 * Cross-entity composition rules. Separate from the per-entity loop above
 * because every one of these needs the whole def in view.
 */
function validateChildren(def: ModuleDef): void {
  const claimedBy = new Map<string, string>();

  for (const parent of def.entities) {
    // Resolves `via`/`as` and throws on an unresolvable or ambiguous edge.
    for (const child of normalizeChildren(parent, def)) {
      const prior = claimedBy.get(child.entity);
      if (prior) {
        throw new Error(
          `"${child.entity}" is claimed as a child by both ${prior} and ${parent.model} — a row belongs to one parent`,
        );
      }
      claimedBy.set(child.entity, parent.model);

      if (child.childWrites !== 'nested-only') continue;

      const childEntity = def.entities.find((e) => e.model === child.entity) as EntityDef;
      const writeOps = (['create', 'update', 'delete'] as const).filter((op) => childEntity.api?.[op] !== undefined);
      if (writeOps.length > 0) {
        throw new Error(
          `"${child.entity}" declares api.${writeOps.join('/')} but is a nested-only child of ${parent.model} — ` +
            `remove them, or set childWrites:'independent'`,
        );
      }

      // Replace-all update deletes and recreates the child rows, so their ids
      // are not stable. An FK from anywhere else would break on a routine
      // parent edit — with referential actions deciding how loudly.
      for (const other of def.entities) {
        if (other.model === child.entity) continue;
        for (const [fieldName, raw] of Object.entries(other.fields)) {
          if (relationTargetOf(raw) !== child.entity) continue;
          throw new Error(
            `${other.model}.${fieldName} points at "${child.entity}", a nested-only child of ${parent.model}. ` +
              `Its rows are deleted and recreated on every parent update, so that reference would break. ` +
              `Point at ${parent.model} instead, or set childWrites:'independent'`,
          );
        }
      }
    }
  }
}
