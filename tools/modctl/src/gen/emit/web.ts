/**
 * Web emitter — turns a `ModuleDef` into the Next.js web layer: the shared
 * zod schema (byte-identical to the API's own copy), `apiClient` wrappers,
 * react-query hooks, per-entity `columns`/`form`/`list` components, the nav
 * section, and thin route wrappers under `app/(app)/` (spec's "Canonical
 * file layout", web rows).
 *
 * `emitWeb(def)` is a pure `(def) => EmitFile[]` — no filesystem access, no
 * timestamps, no randomness, stable ordering — so the same def always yields
 * byte-identical output (the "Round-trip & seams" zero-diff-regen
 * guarantee), matching `../emit/{prisma,api}.ts`'s contract exactly.
 *
 * **Must match `../emit/api.ts`'s contract, not just the spec:**
 *  - The REST base path (`<module>/<plural-kebab-model>`, e.g.
 *    `ecommerce/products`) is recomputed here with the identical
 *    `pluralize`/`kebabCase` rules `api.ts` uses for its `@Controller(...)`
 *    path, so every `apiClient` call in `<name>.api.ts` hits the exact route
 *    `api.ts` mounts.
 *  - `<name>.schema.ts` is produced by literally re-running `api.ts`'s own
 *    `renderEntitySchemaBlock`/`renderZodObject`/`emitSchema` algorithm
 *    (duplicated here, not imported — each emitter is a standalone pure
 *    module per the generator architecture, matching how `emit/prisma.ts`
 *    and `emit/api.ts` already duplicate each other's small string helpers
 *    rather than cross-importing). Given the same `def`, this reproduces
 *    `api.ts`'s `ecommerce.schema.ts` byte-for-byte (verified by diffing the
 *    two emitted files in this task's own verify run) — the spec's "api/web
 *    zod parity" risk note, satisfied by construction rather than by import.
 *  - The response shape's nested relation object (`category: { id, name }`)
 *    comes along for free since the schema-rendering algorithm is identical,
 *    which is exactly what `fieldRegistry.relation.column`'s
 *    `row.original.category?.name` access needs.
 *
 * **Adapting `fieldRegistry`'s fragments to the real components:**
 *  - `column` fragments (`fieldRegistry[type].column(nf)`) are already
 *    well-formed `ColumnDef` object-literal text using real, already-in-use
 *    primitives (`Badge`, `cn`, plain JSX) — these are spliced verbatim into
 *    the generated `columns.tsx`, exactly as `emit/prisma.ts` splices
 *    `fieldRegistry[type].prisma(nf)` verbatim into a model block. One
 *    exception: a field named by a `<field>Label` entry in `entity.seams`
 *    (e.g. the pilot's `stockLabel` -> `stock`) gets its column's `cell`
 *    replaced with a call to that seam instead (see `emitColumns`'s own
 *    header comment) — the seam, not the raw field value, decides what
 *    renders.
 *  - `formControl` fragments (`<Input name="x" label="y" />`,
 *    `<Combobox name="x" label="y" entity="Z" />`, ...) are NOT spliced
 *    verbatim — per the brief, they're "best-effort guesses" whose prop
 *    shapes (`name`/`label`/`entity`) don't match the real shadcn
 *    components' actual APIs (confirmed by reading `components/ui/{combobox,
 *    select,switch,input,textarea}.tsx` and the attendance form dialogs
 *    first). This file's own `renderFormFieldBlock` builds the real
 *    `<FormField control={form.control} name="..." render={({field}) => ...}
 *    />` wiring per type instead (react-hook-form `field` spread / `Select`
 *    compound API / `Switch checked+onCheckedChange` / `Combobox
 *    value+onValueChange+options`), modeled on
 *    `components/attendance/{employee-form-dialog,attendance-record-dialog}.tsx`.
 *
 * **The relation-options gap (flagged, not silently papered over):** a
 * `relation` field's form control needs a *list* of candidate options (not
 * just the one related row the API response nests), so this emitter adds a
 * `use<Model>Options()` hook per distinct relation target hitting the same
 * conventional list path `api.ts` would mount for that model
 * (`<module>/<plural-kebab-model>`). For a relation target that is itself
 * `expose:'crud'|'readonly'`, that route really exists. For a target that is
 * `expose:'none'` (the pilot's `Category`) — `emitApi`'s own `exposed` filter
 * means **no controller is emitted for it**, so this call 404s at runtime
 * until either the def exposes it (at least `readonly`) or a future fix adds
 * a dedicated options endpoint. This is a real, pre-existing tension between
 * "relations need a picker source" and "schema-only entities get no
 * controller/UI" (spec's "Entity surface" decision) — not something fixable
 * from this file alone (would mean editing `api.ts`, out of this task's
 * scope), so it's called out here and in the task report rather than
 * silently assumed away.
 *
 * See:
 *  - docs/superpowers/specs/2026-07-26-module-generator-design.md
 *    ("Canonical file layout", "Field-type vocabulary", web rows).
 *  - docs/superpowers/plans/2026-07-26-module-generator.md (Task 6).
 *  - `../def.ts` (`ModuleDef`/`EntityDef`/`EmitFile`/`NormalizedField`) and
 *    `../fields.ts` (`normalizeField`, `fieldRegistry`, `label`) — consumed,
 *    not duplicated (except the small name-formatting helpers, per the
 *    established per-emitter-file convention — see `emit/api.ts`'s own
 *    header note).
 *  - `../banner.ts` — emitters return plain, banner-less `contents`; only
 *    the writer stamps a `[gen]` file at write time. This file must never
 *    import `banner`/`stamp`.
 *
 * Every `EmitFile` returned here is `[gen]` (no `owned` key at all, matching
 * `emitPrisma`/`emitApi`'s convention of omitting rather than `owned: false`).
 */
import type { EntityDef, EmitFile, ModuleDef, NormalizedField } from '../def';
import {
  fieldRegistry,
  label,
  sortableHeader,
  labelFieldsOf,
  labelJoin,
  normalizeEntityFields,
  relationStubColumns,
  resolveRelationLabels,
  safeIdent,
} from '../fields';

// ---------------------------------------------------------------------------
// Name-formatting helpers — duplicated from `emit/api.ts` (not imported: see
// that file's own header note on why each emitter is a standalone module).
// Must stay algorithmically identical to `api.ts`'s copies so the REST paths
// this file builds always agree with the routes `api.ts` actually mounts.
// ---------------------------------------------------------------------------

function lowerFirst(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toLowerCase() + s.slice(1);
}

/** Minimal English pluralizer for a REST resource segment (`Product` ->
 *  `products`, `Category` -> `categories`) — model names are simple nouns,
 *  not arbitrary text, so this only needs the common suffix rules. Identical
 *  to `api.ts`'s copy (same rules, same input domain). */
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
 *  tsType fragments and `api.ts`'s identical helper. */
function dataFieldKey(nf: NormalizedField): string {
  return nf.type === 'relation' ? `${nf.name}Id` : nf.name;
}

/** The REST base path a module's entity is mounted at — must match
 *  `api.ts`'s `emitController`'s own `basePath` construction exactly
 *  (`<module>/<plural-kebab-model>`, e.g. `ecommerce/products`). */
function basePath(def: ModuleDef, model: string): string {
  return `${def.name}/${pluralize(kebabCase(model))}`;
}

// ---------------------------------------------------------------------------
// Entity normalization + op vocabulary — same shape as `api.ts`'s copies.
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

type Op = 'list' | 'detail' | 'create' | 'update' | 'delete';

/** Does this entity declare the given op in its `api`? (`api.ts`'s
 *  `declaredOps` full-list-in-canonical-order isn't needed here — the web
 *  side only ever needs a yes/no per op to decide which hook/button/column
 *  to emit, never a controller method order.) */
function hasOp(entity: EntityDef, op: Op): boolean {
  return entity.api?.[op] !== undefined;
}

// ---------------------------------------------------------------------------
// <name>.schema.ts — byte-identical to `api.ts`'s own `emitSchema` output.
// Re-runs the exact same algorithm (not imported — see file header) so a
// diff between the api and web emitted schema files is empty.
// ---------------------------------------------------------------------------

function renderZodObject(lines: string[]): string {
  if (lines.length === 0) return 'z.object({})';
  const body = lines.map((l) => `  ${l},`).join('\n');
  return `z.object({\n${body}\n})`;
}

function renderEntitySchemaBlock(entity: EntityDef, fields: NormalizedField[]): string {
  const model = entity.model;
  const fieldLines = fields.map((nf) => fieldRegistry[nf.type].zod(nf));
  // Write schemas (Create/Update) represent date/datetime as ISO strings — what a
  // native <input type="date"> yields, and it keeps react-hook-form's resolver
  // generics unified (z.coerce.date's input≠output type otherwise breaks them).
  // The response schema (fullLines below) keeps z.coerce.date() → a real Date.
  const createLines = fields.map((nf) =>
    nf.type === 'time'
      ? `${nf.name}: z.string().regex(/^([01]\\d|2[0-3]):[0-5]\\d$/)${nf.optional ? '.nullish()' : ''}`
      : nf.type === 'date' || nf.type === 'datetime'
        ? `${nf.name}: z.string()${nf.optional ? '.nullish()' : ''}`
        : fieldRegistry[nf.type].zod(nf),
  );

  const relationLines = fields
    .filter((nf) => nf.type === 'relation')
    .map((nf) => {
      const cols = relationStubColumns(nf)
        .map((f) => `${f}: z.string()`)
        .join(', ');
      return `${nf.name}: z.object({ ${cols} }).nullish()`;
    });

  const fullLines = [
    'id: z.string()',
    ...fieldLines,
    ...relationLines,
    ...(entity.audit ? ['createdById: z.string().nullish()', 'updatedById: z.string().nullish()'] : []),
    'createdAt: z.coerce.date()',
    'updatedAt: z.coerce.date()',
  ];

  return (
    `export const ${model}Create = ${renderZodObject(createLines)};\n` +
    `export type ${model}CreateDto = z.infer<typeof ${model}Create>;\n\n` +
    `export const ${model}Update = ${model}Create.partial();\n` +
    `export type ${model}UpdateDto = z.infer<typeof ${model}Update>;\n\n` +
    `export const ${model} = ${renderZodObject(fullLines)};\n` +
    `export type ${model}Dto = z.infer<typeof ${model}>;`
  );
}

function emitSchema(def: ModuleDef, entities: NormalizedEntity[]): EmitFile {
  const blocks = entities.map(({ entity, fields }) => renderEntitySchemaBlock(entity, fields));
  const contents = `import { z } from 'zod';\n\n${blocks.join('\n\n')}\n`;
  return { path: `web/src/modules/${def.name}/${def.name}.schema.ts`, contents };
}

// ---------------------------------------------------------------------------
// Relation option targets — every distinct model a `ui.form`-listed relation
// field points at, across every exposed entity. Backs the `use<Model>Options`
// hook + `<model>OptionsApi` fetcher (see file header's "relation-options
// gap" note for the `expose:'none'` caveat).
// ---------------------------------------------------------------------------

interface RelationOptionTarget {
  model: string;
  varName: string;
  /** The target's display column(s) — what a combobox option's `label` shows. */
  labelFields: string[];
  /** External target: an existing endpoint already returning `{ label, value }[]`
   *  (the documented contract for `external.optionsPath`) — fetched as-is, no
   *  list-endpoint mapping. Unset for internal targets. */
  optionsPath?: string;
}

function collectRelationOptionTargets(entities: NormalizedEntity[]): RelationOptionTarget[] {
  const seen = new Map<string, RelationOptionTarget>();
  for (const { entity, fields } of entities) {
    if (entity.expose === 'none') continue;
    const formNames = new Set(entity.ui?.form ?? []);
    for (const nf of fields) {
      if (nf.type !== 'relation' || !nf.relation) continue;
      if (!formNames.has(nf.name)) continue;
      if (!seen.has(nf.relation)) {
        seen.set(nf.relation, {
          model: nf.relation,
          varName: lowerFirst(nf.relation),
          labelFields: labelFieldsOf(nf),
          optionsPath: nf.external?.optionsPath,
        });
      }
    }
  }
  return [...seen.values()];
}

// ---------------------------------------------------------------------------
// <name>.api.ts — apiClient wrappers, 1:1 with `api.ts`'s controller routes.
// Modeled on `components/attendance/attendance.service.ts` (plain object of
// arrow functions per entity, a local `strParams` helper, `PaginatedResponse`
// from `@/lib/services`).
// ---------------------------------------------------------------------------

function emitApiClient(def: ModuleDef, entities: NormalizedEntity[]): EmitFile {
  const exposed = entities.filter(({ entity }) => entity.expose !== 'none');
  const relationTargets = collectRelationOptionTargets(entities);

  const schemaTypes = new Set<string>();
  const blocks: string[] = [];

  for (const { entity } of exposed) {
    const model = entity.model;
    const varName = lowerFirst(model);
    const path = `/${basePath(def, model)}`;
    const lines: string[] = [];

    if (hasOp(entity, 'list')) {
      schemaTypes.add(`${model}Dto`);
      lines.push(
        `  list: (params: { page?: number; limit?: number } = {}) =>\n` +
          `    apiClient.get<PaginatedResponse<${model}Dto>>('${path}', { params: strParams(params) }),`,
      );
    }
    if (hasOp(entity, 'detail')) {
      schemaTypes.add(`${model}Dto`);
      // Needs a literal `${id}` in the OUTPUT (resolved at the emitted code's
      // runtime, not at generation time) — built via concatenation rather
      // than a backtick template literal, which would try to evaluate it now.
      lines.push('  detail: (id: string) => apiClient.get<' + model + 'Dto>(`' + path + '/${id}`),');
    }
    if (hasOp(entity, 'create')) {
      schemaTypes.add(`${model}CreateDto`);
      schemaTypes.add(`${model}Dto`);
      lines.push(
        `  create: (data: ${model}CreateDto) => apiClient.post<${model}Dto>('${path}', data),`,
      );
    }
    if (hasOp(entity, 'update')) {
      schemaTypes.add(`${model}UpdateDto`);
      schemaTypes.add(`${model}Dto`);
      lines.push(
        '  update: (id: string, data: ' +
          model +
          'UpdateDto) => apiClient.patch<' +
          model +
          'Dto>(`' +
          path +
          '/${id}`, data),',
      );
    }
    if (hasOp(entity, 'delete')) {
      lines.push('  remove: (id: string) => apiClient.delete<void>(`' + path + '/${id}`),');
    }

    blocks.push(`export const ${varName}Api = {\n${lines.join('\n')}\n};`);
  }

  for (const target of relationTargets) {
    if (target.optionsPath) {
      // External target with a dedicated options endpoint: already returns
      // `{ label, value }[]` (the documented external.optionsPath contract) —
      // fetched verbatim, no schema type and no mapping involved.
      blocks.push(
        `/** Options source for the ${target.model} combobox — an external module's dedicated\n` +
          ` *  options endpoint (returns \`{ label, value }[]\` directly). */\n` +
          `export const ${target.varName}OptionsApi = () =>\n` +
          `  apiClient.get<{ label: string; value: string }[]>('${target.optionsPath}');`,
      );
      continue;
    }
    schemaTypes.add(`${target.model}Dto`);
    const path = `/${basePath(def, target.model)}`;
    blocks.push(
      `/**\n` +
        ` * Options source for the ${target.model} combobox — the generic list endpoint at the\n` +
        ` * conventional path. NOTE: if ${target.model} is \`expose:'none'\` it has no controller\n` +
        ` * (see \`api.ts\`'s \`emitApi\`'s own \`exposed\` filter), so this 404s until it's exposed\n` +
        ` * (at least \`readonly\`) or a dedicated options endpoint is added — see this task's\n` +
        ` * report for the full note.\n` +
        ` */\n` +
        `export const ${target.varName}OptionsApi = (params: { page?: number; limit?: number } = {}) =>\n` +
        `  apiClient.get<PaginatedResponse<${target.model}Dto>>('${path}', { params: strParams(params) });`,
    );
  }

  const contents =
    `import { apiClient } from '@/lib/services/api-client';\n` +
    `import type { PaginatedResponse } from '@/lib/services';\n` +
    `import type { ${[...schemaTypes].sort().join(', ')} } from './${def.name}.schema';\n\n` +
    `/** Stringify defined filter values for apiClient's \`params\` option (Record<string, string>). */\n` +
    `function strParams(params: object): Record<string, string> {\n` +
    `  const out: Record<string, string> = {};\n` +
    `  for (const [k, v] of Object.entries(params)) {\n` +
    `    if (v !== undefined && v !== null) out[k] = String(v);\n` +
    `  }\n` +
    `  return out;\n` +
    `}\n\n` +
    `${blocks.join('\n\n')}\n`;

  return { path: `web/src/modules/${def.name}/${def.name}.api.ts`, contents };
}

// ---------------------------------------------------------------------------
// <name>.hooks.ts — react-query list/detail/mutations per exposed entity,
// plus a relation-options hook per distinct relation target. Key scheme:
// `['<name>', '<entity>', ...]` (brief's exact scheme); mutations invalidate
// the whole `['<name>', '<entity>']` prefix (covers list + detail at once).
// Modeled on `components/attendance/use-attendance.ts`.
// ---------------------------------------------------------------------------

function emitHooks(def: ModuleDef, entities: NormalizedEntity[]): EmitFile {
  const exposed = entities.filter(({ entity }) => entity.expose !== 'none');
  const relationTargets = collectRelationOptionTargets(entities);

  const apiNames = new Set<string>();
  const schemaTypes = new Set<string>();
  const blocks: string[] = [];

  for (const { entity } of exposed) {
    const model = entity.model;
    const varName = lowerFirst(model);
    const keyBase = `'${def.name}', '${varName}'`;

    if (hasOp(entity, 'list')) {
      apiNames.add(`${varName}Api`);
      blocks.push(
        `export function use${model}List(params: { page?: number; limit?: number } = {}) {\n` +
          `  return useQuery({ queryKey: [${keyBase}, 'list', params], queryFn: () => ${varName}Api.list(params) });\n` +
          `}`,
      );
    }
    if (hasOp(entity, 'detail')) {
      apiNames.add(`${varName}Api`);
      blocks.push(
        `export function use${model}Detail(id: string) {\n` +
          `  return useQuery({\n` +
          `    queryKey: [${keyBase}, 'detail', id],\n` +
          `    queryFn: () => ${varName}Api.detail(id),\n` +
          `    enabled: !!id,\n` +
          `  });\n` +
          `}`,
      );
    }

    const canCreate = hasOp(entity, 'create');
    const canUpdate = hasOp(entity, 'update');
    const canDelete = hasOp(entity, 'delete');

    if (canCreate || canUpdate || canDelete) {
      if (canCreate) {
        apiNames.add(`${varName}Api`);
        schemaTypes.add(`${model}CreateDto`);
      }
      if (canUpdate) {
        apiNames.add(`${varName}Api`);
        schemaTypes.add(`${model}UpdateDto`);
      }
      if (canDelete) apiNames.add(`${varName}Api`);

      const mutLines: string[] = [];
      if (canCreate) {
        mutLines.push(
          `    create: useMutation({ mutationFn: (data: ${model}CreateDto) => ${varName}Api.create(data), onSuccess }),`,
        );
      }
      if (canUpdate) {
        mutLines.push(
          `    update: useMutation({\n` +
            `      mutationFn: (v: { id: string; data: ${model}UpdateDto }) => ${varName}Api.update(v.id, v.data),\n` +
            `      onSuccess,\n` +
            `    }),`,
        );
      }
      if (canDelete) {
        mutLines.push(`    remove: useMutation({ mutationFn: (id: string) => ${varName}Api.remove(id), onSuccess }),`);
      }

      blocks.push(
        `export function use${model}Mutations() {\n` +
          `  const qc = useQueryClient();\n` +
          `  const onSuccess = () => qc.invalidateQueries({ queryKey: [${keyBase}] });\n` +
          `  return {\n${mutLines.join('\n')}\n  };\n` +
          `}`,
      );
    }
  }

  for (const target of relationTargets) {
    apiNames.add(`${target.varName}OptionsApi`);
    blocks.push(
      target.optionsPath
        ? // External options endpoint already returns `{ label, value }[]`.
          `export function use${target.model}Options() {\n` +
            `  return useQuery({\n` +
            `    queryKey: ['${def.name}', '${target.varName}', 'options'],\n` +
            `    queryFn: () => ${target.varName}OptionsApi(),\n` +
            `    staleTime: 60_000,\n` +
            `  });\n` +
            `}`
        : `export function use${target.model}Options() {\n` +
            `  return useQuery({\n` +
            `    queryKey: ['${def.name}', '${target.varName}', 'options'],\n` +
            `    queryFn: async () => {\n` +
            `      const res = await ${target.varName}OptionsApi({ limit: 100 });\n` +
            `      return res.data.map((row) => ({ value: row.id, label: ${labelJoin(target.labelFields, 'row')} }));\n` +
            `    },\n` +
            `    staleTime: 60_000,\n` +
            `  });\n` +
            `}`,
    );
  }

  const importLines = [`import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';`];
  importLines.push(`import { ${[...apiNames].sort().join(', ')} } from './${def.name}.api';`);
  if (schemaTypes.size > 0) {
    importLines.push(`import type { ${[...schemaTypes].sort().join(', ')} } from './${def.name}.schema';`);
  }

  const contents = `'use client';\n\n${importLines.join('\n')}\n\n${blocks.join('\n\n')}\n`;
  return { path: `web/src/modules/${def.name}/${def.name}.hooks.ts`, contents };
}

// ---------------------------------------------------------------------------
// money.tsx — `MoneyInput` + `formatCents` support, emitted only when some
// exposed entity's `ui.list`/`ui.form` actually references a `money` field
// (checked: no shared `common` helper provides either today — see the task
// report). Colocated per-module (matches the unified `modules/<name>/`
// layout; no cross-module import, consistent with each emitter file
// duplicating rather than sharing small helpers).
// ---------------------------------------------------------------------------

function anyMoneyFieldInUi(entities: NormalizedEntity[]): boolean {
  return entities.some(({ entity, fields }) => {
    if (entity.expose === 'none') return false;
    const names = new Set([...(entity.ui?.list ?? []), ...(entity.ui?.form ?? [])]);
    return fields.some((f) => f.type === 'money' && names.has(f.name));
  });
}

function emitMoney(def: ModuleDef): EmitFile {
  const contents =
    `'use client';\n\n` +
    `import * as React from 'react';\n` +
    `import { Input } from '@/components/ui/input';\n` +
    `import { cn } from '@/lib/utils';\n\n` +
    `/** Cents -> "$1,234.00" — the \`money\` field type's column/display formatter\n` +
    ` *  (spec's field-type table: money -> Int cents, rendered via \`formatCents\`).\n` +
    ` *  Nullish-safe: an optional \`money?\` field/column reads a null/undefined\n` +
    ` *  cents value, rendered as an em dash rather than \`NaN\`. */\n` +
    `export function formatCents(cents: number | null | undefined): string {\n` +
    `  if (cents === null || cents === undefined) return '—';\n` +
    "  return `$" +
    "${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;\n" +
    `}\n\n` +
    `interface MoneyInputProps {\n` +
    `  value: number;\n` +
    `  onChange: (cents: number) => void;\n` +
    `  onBlur?: () => void;\n` +
    `  name?: string;\n` +
    `  placeholder?: string;\n` +
    `  className?: string;\n` +
    `}\n\n` +
    `/** Dollars-and-cents text input that stores/emits an integer number of cents —\n` +
    ` *  the \`money\` field type's form control. Displays \`value\` (cents) as a\n` +
    ` *  "12.34" dollar string; parses keystrokes back to the nearest cent so the\n` +
    ` *  underlying form value always stays an integer. */\n` +
    `export function MoneyInput({ value, onChange, onBlur, name, placeholder, className }: MoneyInputProps) {\n` +
    `  const [text, setText] = React.useState(() => (value / 100).toFixed(2));\n\n` +
    `  React.useEffect(() => {\n` +
    `    setText((value / 100).toFixed(2));\n` +
    `  }, [value]);\n\n` +
    `  return (\n` +
    `    <div className={cn('relative', className)}>\n` +
    `      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>\n` +
    `      <Input\n` +
    `        type="number"\n` +
    `        step="0.01"\n` +
    `        min="0"\n` +
    `        name={name}\n` +
    `        placeholder={placeholder}\n` +
    `        className="pl-6"\n` +
    `        value={text}\n` +
    `        onChange={(e) => {\n` +
    `          setText(e.target.value);\n` +
    `          const dollars = Number(e.target.value);\n` +
    `          onChange(Number.isFinite(dollars) ? Math.round(dollars * 100) : 0);\n` +
    `        }}\n` +
    `        onBlur={onBlur}\n` +
    `      />\n` +
    `    </div>\n` +
    `  );\n` +
    `}\n`;
  return { path: `web/src/modules/${def.name}/money.tsx`, contents };
}

// ---------------------------------------------------------------------------
// <entity>.columns.tsx — `ui.list` projected via `fieldRegistry[type].column`
// (spliced verbatim — see file header), plus a generic actions column when
// the entity declares `update`/`delete`. Modeled on
// `components/attendance/employee.columns.tsx`.
//
// **The `<field>Label` seam convention:** a seam named `<field>Label` in
// `entity.seams` (e.g. the pilot's `stockLabel`) overrides that one column —
// *if* `<field>` (the seam name minus the `Label` suffix, lower-first) is a
// field actually rendered in `ui.list` — rendering its cell by calling the
// seam with `row.original` and wrapping the result in a `Badge`, instead of
// `fieldRegistry[type].column`'s plain fragment. Seam names not matching this
// pattern, or naming a field not in `ui.list`, are left alone (wired
// elsewhere, per the brief).
//
// **Return shape.** A seam returns either `{ text, tone }` — where `tone` is a
// `Badge` variant (`'default' | 'secondary' | 'destructive' | 'outline'`) — or
// a bare string, which renders with the neutral tone. The object form exists
// because text and colour are independent decisions: the original contract
// used the returned string as BOTH the label and the colour selector, with a
// hardcoded `'in' | 'low' | 'out'` vocabulary, so any seam wanting readable
// text ("Out of stock") had to give up its colour. The string form is still
// accepted so older seams keep working.
// ---------------------------------------------------------------------------

/** `entity.seams` entries of the form `<field>Label` that name a field
 *  actually rendered in `ui.list` -> that field's seam name (`'stock'` ->
 *  `'stockLabel'` for the pilot). Everything else in `entity.seams` (a
 *  differently-shaped name, or a `<field>Label` whose `<field>` isn't
 *  listed) is ignored here — not this emitter's concern. */
// ---------------------------------------------------------------------------
// Faceted filters — inferred, never authored.
//
// `DataTableFacetedFilter` needs a title and a list of options, and for an
// enum or boolean column the def already carries both: `values` for an enum,
// and yes/no for a boolean. So a filter is derived rather than declared —
// adding a `ui.filters` key would make authors restate what the field already
// says. Other types are skipped: free text is served by the existing global
// search, and relations would need their target's rows fetched.
//
// Filtering is client-side (`getFilteredRowModel`), so it applies to the rows
// the list has loaded, not the whole table.
// ---------------------------------------------------------------------------

/** The `ui.list` fields that get a faceted filter: enums and booleans. */
function filterableFields(listFields: NormalizedField[]): NormalizedField[] {
  return listFields.filter((nf) => nf.type === 'enum' || nf.type === 'boolean');
}

/** SCREAMING_SNAKE enum value -> "Title Case" option label. `label()` alone
 *  would leave `OUT_FOR_DELIVERY` as "OUT FOR DELIVERY" (it title-cases the
 *  first letter but keeps the rest), so lowercase first. */
function enumOptionLabel(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** The `options` array literal for one filterable field. */
function filterOptions(nf: NormalizedField): string {
  if (nf.type === 'boolean') {
    return `[{ label: 'Yes', value: 'true' }, { label: 'No', value: 'false' }]`;
  }
  const opts = (nf.values ?? []).map((v) => `{ label: '${enumOptionLabel(v)}', value: '${v}' }`);
  return `[${opts.join(', ')}]`;
}

/**
 * Adds the `filterFn` a faceted filter needs to a already-rendered column
 * literal, for filterable fields only. The faceted filter sets the column's
 * filter value to a `string[]`; TanStack's default `auto` resolution does not
 * match that against a raw enum or boolean cell, so the comparison is explicit.
 * `String(...)` is what lets one function serve both — a boolean cell becomes
 * `'true'`/`'false'`, matching the option values from `filterOptions`.
 *
 * The literal always ends `}` + optional `,`, so the clause is spliced in
 * before that closing brace rather than re-rendering the column here.
 */
function withFilterFn(column: string, nf: NormalizedField): string {
  if (nf.type !== 'enum' && nf.type !== 'boolean') return column;
  // `meta.filterOptions` is what turns on the header's filter control
  // (`DataTableColumnHeader`); `filterFn` is what makes the resulting
  // `string[]` match the cell.
  const clauses = [
    `meta: { filterOptions: ${filterOptions(nf)} }`,
    `filterFn: (row, id, value) => (value as string[]).includes(String(row.getValue(id)))`,
  ];
  const close = column.lastIndexOf('}');
  const multiline = column.includes('\n');
  const insert = multiline
    ? clauses.map((c) => `      ${c},\n`).join('')
    : `, ${clauses.join(', ')} `;
  return `${column.slice(0, close)}${insert}${column.slice(close)}`;
}

function labelSeamsByField(entity: EntityDef, listFields: NormalizedField[]): Map<string, string> {
  const listNames = new Set(listFields.map((nf) => nf.name));
  const byField = new Map<string, string>();
  for (const seamName of entity.seams ?? []) {
    if (!seamName.endsWith('Label')) continue;
    const fieldName = lowerFirst(seamName.slice(0, -'Label'.length));
    if (listNames.has(fieldName)) byField.set(fieldName, seamName);
  }
  return byField;
}

/** A `<field>Label` seam's column entry: the cell calls the seam with the
 *  row and renders the result as a `Badge`. The seam's return-value
 *  vocabulary (`'in' | 'low' | 'out'` — the only one this convention has
 *  today; see the `stockLabel` contract Task 7 scaffolds) drives the badge
 *  variant. Deterministic: purely a function of `nf`/`seamName`. */
function renderLabelSeamColumn(nf: NormalizedField, seamName: string): string {
  return (
    `    {\n` +
    `      accessorKey: '${nf.name}',\n` +
    `      ${sortableHeader(nf)},\n` +
    `      cell: ({ row }) => {\n` +
    `        const s = ${seamName}(row.original);\n` +
    `        const b = typeof s === 'string' ? { text: s, tone: 'default' as const } : s;\n` +
    `        return <Badge variant={b.tone}>{b.text}</Badge>;\n` +
    `      },\n` +
    `    },`
  );
}

function emitColumns(def: ModuleDef, entity: EntityDef, fields: NormalizedField[]): EmitFile {
  const model = entity.model;
  const byName = new Map(fields.map((nf) => [nf.name, nf]));
  const listFields = (entity.ui?.list ?? [])
    .map((n) => byName.get(n))
    .filter((nf): nf is NormalizedField => !!nf);

  const labelSeams = labelSeamsByField(entity, listFields);

  const canUpdate = hasOp(entity, 'update');
  const canDelete = hasOp(entity, 'delete');
  const hasActions = canUpdate || canDelete;
  const actionParamNames = [...(canUpdate ? ['onEdit'] : []), ...(canDelete ? ['onDelete'] : [])];

  const usesBadge =
    labelSeams.size > 0 || listFields.some((nf) => nf.type === 'boolean' || nf.type === 'enum');
  const usesCn = listFields.some((nf) => !labelSeams.has(nf.name) && nf.type === 'enum');
  const usesFormatCents = listFields.some((nf) => !labelSeams.has(nf.name) && nf.type === 'money');
  const usedSeamNames = [...new Set(labelSeams.values())].sort();

  const columnLines = listFields
    .map((nf) => {
      const seamName = labelSeams.get(nf.name);
      const column = seamName ? renderLabelSeamColumn(nf, seamName) : `    ${fieldRegistry[nf.type].column(nf)},`;
      return withFilterFn(column, nf);
    })
    .join('\n');

  const actionsBlock = hasActions
    ? `    {\n` +
      `      id: 'actions',\n` +
      `      cell: ({ row }) => (\n` +
      `        <DataTableRowActions\n` +
      `          row={row.original}\n` +
      actionParamNames.map((n) => `          ${n}={${n}}`).join('\n') +
      `\n        />\n` +
      `      ),\n` +
      `      enableSorting: false,\n` +
      `      enableHiding: false,\n` +
      `    },`
    : '';

  const importLines: string[] = [`'use client';`, ``, `import { ColumnDef } from '@tanstack/react-table';`];
  importLines.push(
    hasActions
      ? `import { DataTableColumnHeader, DataTableRowActions } from '@/components/data-table';`
      : `import { DataTableColumnHeader } from '@/components/data-table';`,
  );
  if (usesBadge) importLines.push(`import { Badge } from '@/components/ui/badge';`);
  if (usesCn) importLines.push(`import { cn } from '@/lib/utils';`);
  if (usesFormatCents) importLines.push(`import { formatCents } from './money';`);
  if (usedSeamNames.length > 0) {
    importLines.push(`import { ${usedSeamNames.join(', ')} } from './${def.name}.seams';`);
  }
  importLines.push(`import type { ${model}Dto } from './${def.name}.schema';`);

  const interfaceBlock = hasActions
    ? `interface ${model}ColumnsActions {\n` +
      actionParamNames.map((n) => `  ${n}: (row: ${model}Dto) => void;`).join('\n') +
      `\n}\n\n`
    : '';

  const fnSignature = hasActions
    ? `export function get${model}Columns({ ${actionParamNames.join(', ')} }: ${model}ColumnsActions): ColumnDef<${model}Dto>[] {`
    : `export function get${model}Columns(): ColumnDef<${model}Dto>[] {`;

  const bodyLines = [columnLines, actionsBlock].filter(Boolean).join('\n');

  const contents =
    `${importLines.join('\n')}\n\n` +
    interfaceBlock +
    `${fnSignature}\n` +
    `  return [\n${bodyLines}\n  ];\n` +
    `}\n`;

  return { path: `web/src/modules/${def.name}/${kebabCase(model)}.columns.tsx`, contents };
}

// ---------------------------------------------------------------------------
// <entity>-form.tsx — `ui.form` projected into a real react-hook-form dialog
// (react-hook-form + `zodResolver(<Model>Create)`), one `<FormField>` block
// per field via `renderFormFieldBlock` (the real-component adaptation — see
// file header). Modeled on `components/attendance/employee-form-dialog.tsx`.
// ---------------------------------------------------------------------------

/** Generation-time default literal (TS source text) for a field with no
 *  loaded entity to fall back to (create mode) — respects the field's own
 *  `default` (e.g. `isActive` -> `true`) before falling back to an
 *  empty/zero value per type. */
function defaultLiteral(nf: NormalizedField): string {
  switch (nf.type) {
    case 'string':
    case 'text':
    case 'date':
    case 'datetime':
    case 'time':
      return nf.default !== undefined ? JSON.stringify(String(nf.default)) : `''`;
    case 'int':
    case 'money':
      return nf.default !== undefined ? String(Number(nf.default)) : '0';
    case 'boolean':
      return nf.default !== undefined ? String(!!nf.default) : 'false';
    case 'enum':
      return JSON.stringify(nf.default !== undefined ? String(nf.default) : nf.values?.[0] ?? '');
    case 'relation':
      return `''`;
  }
}

/** One `<FormField>` block per field type, wired to the *real* shadcn
 *  components (not `fieldRegistry[type].formControl`'s literal fragment —
 *  see file header). */
function renderFormFieldBlock(nf: NormalizedField): string {
  const fieldLabel = label(nf.name);

  switch (nf.type) {
    case 'string':
      return (
        `              <FormField control={form.control} name="${nf.name}" render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${fieldLabel}</FormLabel>\n` +
        `                  <FormControl><Input {...field} value={field.value ?? ''} /></FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'text':
      return (
        `              <FormField control={form.control} name="${nf.name}" render={({ field }) => (\n` +
        `                <FormItem className="col-span-2">\n` +
        `                  <FormLabel>${fieldLabel}</FormLabel>\n` +
        `                  <FormControl><Textarea {...field} value={field.value ?? ''} /></FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'int':
      return (
        `              <FormField control={form.control} name="${nf.name}" render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${fieldLabel}</FormLabel>\n` +
        `                  <FormControl>\n` +
        `                    <Input type="number" {...field} value={field.value ?? ''} onChange={(e) => field.onChange(Number(e.target.value))} />\n` +
        `                  </FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'money':
      return (
        `              <FormField control={form.control} name="${nf.name}" render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${fieldLabel}</FormLabel>\n` +
        `                  <FormControl>\n` +
        `                    <MoneyInput value={field.value ?? 0} onChange={field.onChange} onBlur={field.onBlur} name={field.name} />\n` +
        `                  </FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'boolean':
      return (
        `              <FormField control={form.control} name="${nf.name}" render={({ field }) => (\n` +
        `                <FormItem className="col-span-2 flex flex-row items-center justify-between rounded-md border p-3">\n` +
        `                  <FormLabel className="!mt-0">${fieldLabel}</FormLabel>\n` +
        `                  <FormControl><Switch checked={field.value ?? false} onCheckedChange={field.onChange} /></FormControl>\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'date':
      return (
        `              <FormField control={form.control} name="${nf.name}" render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${fieldLabel}</FormLabel>\n` +
        `                  <FormControl><Input type="date" {...field} value={field.value ?? ''} /></FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'datetime':
      return (
        `              <FormField control={form.control} name="${nf.name}" render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${fieldLabel}</FormLabel>\n` +
        `                  <FormControl><Input type="datetime-local" {...field} value={field.value ?? ''} /></FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'time':
      return (
        `              <FormField control={form.control} name="${nf.name}" render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${fieldLabel}</FormLabel>\n` +
        `                  <FormControl><Input type="time" {...field} value={field.value ?? ''} /></FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'enum': {
      const values = nf.values ?? [];
      const items = values
        .map(
          (v) =>
            `                    <SelectItem key={${JSON.stringify(v)}} value={${JSON.stringify(v)}}>${v}</SelectItem>`,
        )
        .join('\n');
      return (
        `              <FormField control={form.control} name="${nf.name}" render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${fieldLabel}</FormLabel>\n` +
        `                  <Select onValueChange={field.onChange} value={field.value}>\n` +
        `                    <FormControl><SelectTrigger><SelectValue placeholder="Select ${fieldLabel.toLowerCase()}…" /></SelectTrigger></FormControl>\n` +
        `                    <SelectContent>\n${items}\n                    </SelectContent>\n` +
        `                  </Select>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    }
    case 'relation': {
      const optionsVar = `${lowerFirst(nf.relation ?? '')}Options`;
      return (
        `              <FormField control={form.control} name="${nf.name}Id" render={({ field }) => (\n` +
        `                <FormItem className="col-span-2">\n` +
        `                  <FormLabel>${fieldLabel}</FormLabel>\n` +
        `                  <Combobox\n` +
        `                    className="w-full"\n` +
        `                    value={field.value ?? ''}\n` +
        `                    onValueChange={field.onChange}\n` +
        `                    options={${optionsVar}}\n` +
        `                    placeholder="Select ${fieldLabel.toLowerCase()}…"\n` +
        `                  />\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    }
  }
}

function emitForm(def: ModuleDef, entity: EntityDef, fields: NormalizedField[]): EmitFile {
  const model = entity.model;
  // The edited record's prop/param name. `Class` -> `class` is reserved and
  // can't be a binding, so it becomes `classEntity`.
  const entityVar = safeIdent(lowerFirst(model), 'Entity');
  const kebab = kebabCase(model);
  const displayNoun = label(model).toLowerCase();

  const byName = new Map(fields.map((nf) => [nf.name, nf]));
  const formFields = (entity.ui?.form ?? [])
    .map((n) => byName.get(n))
    .filter((nf): nf is NormalizedField => !!nf);
  const relationFields = formFields.filter((nf) => nf.type === 'relation' && nf.relation);

  const usesInput = formFields.some((nf) => (['string', 'int', 'date', 'datetime', 'time'] as const).includes(nf.type as never));
  const usesTextarea = formFields.some((nf) => nf.type === 'text');
  const usesMoney = formFields.some((nf) => nf.type === 'money');
  const usesSwitch = formFields.some((nf) => nf.type === 'boolean');
  const usesSelect = formFields.some((nf) => nf.type === 'enum');
  const usesCombobox = relationFields.length > 0;

  const fieldBlocks = formFields.map((nf) => renderFormFieldBlock(nf)).join('\n\n');

  const optionHookLines = relationFields.map(
    (nf) => `  const { data: ${lowerFirst(nf.relation as string)}Options = [] } = use${nf.relation}Options();`,
  );

  const toFormLines = formFields.map((nf) => {
    const key = dataFieldKey(nf);
    if (nf.type === 'date' || nf.type === 'datetime') {
      // response holds a Date; the create schema holds a string (write-schema
      // note in renderEntitySchemaBlock) — convert to YYYY-MM-DD for the input.
      return `    ${key}: ${entityVar}?.${key} ? new Date(${entityVar}.${key}).toISOString().slice(0, 10) : '',`;
    }
    if (nf.type === 'time') {
      // response holds a Date on a dummy 1970-01-01 — the HH:mm slice is what
      // <input type="time"> expects.
      return `    ${key}: ${entityVar}?.${key} ? new Date(${entityVar}.${key}).toISOString().slice(11, 16) : '',`;
    }
    return `    ${key}: ${entityVar}?.${key} ?? ${defaultLiteral(nf)},`;
  });

  const importLines: string[] = [
    `'use client';`,
    ``,
    `import { useForm } from 'react-hook-form';`,
    `import { zodResolver } from '@hookform/resolvers/zod';`,
    `import {\n  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,\n} from '@/components/ui/dialog';`,
    `import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';`,
    `import { Button } from '@/components/ui/button';`,
  ];
  if (usesInput) importLines.push(`import { Input } from '@/components/ui/input';`);
  if (usesTextarea) importLines.push(`import { Textarea } from '@/components/ui/textarea';`);
  if (usesSwitch) importLines.push(`import { Switch } from '@/components/ui/switch';`);
  if (usesSelect) {
    importLines.push(
      `import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';`,
    );
  }
  if (usesCombobox) importLines.push(`import { Combobox } from '@/components/ui/combobox';`);
  if (usesMoney) importLines.push(`import { MoneyInput } from './money';`);
  if (usesCombobox) {
    const hookNames = [...new Set(relationFields.map((nf) => `use${nf.relation}Options`))].sort();
    importLines.push(`import { ${hookNames.join(', ')} } from './${def.name}.hooks';`);
  }
  importLines.push(`import { ${model}Create } from './${def.name}.schema';`);
  importLines.push(`import type { ${model}CreateDto, ${model}Dto } from './${def.name}.schema';`);

  const contents =
    `${importLines.join('\n')}\n\n` +
    `interface ${model}FormProps {\n` +
    `  open: boolean;\n` +
    `  onOpenChange: (open: boolean) => void;\n` +
    `  ${entityVar}?: ${model}Dto | null;\n` +
    `  onSubmit: (data: ${model}CreateDto) => Promise<void>;\n` +
    `}\n\n` +
    `export function ${model}Form({ open, onOpenChange, ${entityVar}, onSubmit }: ${model}FormProps) {\n` +
    (optionHookLines.length ? `${optionHookLines.join('\n')}\n\n` : '') +
    `  const form = useForm<${model}CreateDto>({\n` +
    `    resolver: zodResolver(${model}Create),\n` +
    `    defaultValues: toForm(${entityVar}),\n` +
    `  });\n\n` +
    `  const submit = async (values: ${model}CreateDto) => {\n` +
    `    await onSubmit(values);\n` +
    `    onOpenChange(false);\n` +
    `  };\n\n` +
    `  return (\n` +
    `    <Dialog open={open} onOpenChange={onOpenChange}>\n` +
    `      <DialogContent className="sm:max-w-[560px]">\n` +
    `        <DialogHeader>\n` +
    `          <DialogTitle>{${entityVar} ? 'Edit ${displayNoun}' : 'Add ${displayNoun}'}</DialogTitle>\n` +
    `          <DialogDescription>\n` +
    `            {${entityVar} ? 'Update the ${displayNoun} details.' : 'Fill in the ${displayNoun} details.'}\n` +
    `          </DialogDescription>\n` +
    `        </DialogHeader>\n\n` +
    `        <Form {...form}>\n` +
    `          <form onSubmit={form.handleSubmit(submit)}>\n` +
    `            <div className="grid max-h-[60vh] grid-cols-2 gap-4 overflow-y-auto p-1">\n${fieldBlocks}\n            </div>\n\n` +
    `            <DialogFooter className="mt-4">\n` +
    `              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>\n` +
    `              <Button type="submit" disabled={form.formState.isSubmitting}>\n` +
    `                {form.formState.isSubmitting ? 'Saving…' : ${entityVar} ? 'Save changes' : 'Add ${displayNoun}'}\n` +
    `              </Button>\n` +
    `            </DialogFooter>\n` +
    `          </form>\n` +
    `        </Form>\n` +
    `      </DialogContent>\n` +
    `    </Dialog>\n` +
    `  );\n` +
    `}\n\n` +
    `function toForm(${entityVar}?: ${model}Dto | null): ${model}CreateDto {\n` +
    `  return {\n${toFormLines.join('\n')}\n  };\n` +
    `}\n`;

  return { path: `web/src/modules/${def.name}/${kebab}-form.tsx`, contents };
}

// ---------------------------------------------------------------------------
// <entity>-list.tsx — `PageHeader` + `DataTable` wired to the list hook,
// create/edit dialog, delete confirmation. Modeled on the shell of
// `components/attendance/employees-content.tsx` (stats/charts intentionally
// left out per the brief — "shell only").
// ---------------------------------------------------------------------------

/** A sensible field to name in the delete-confirmation copy — prefers an
 *  actual `name`/`title` field, else the first plain string field, else none
 *  (falls back to generic copy with no interpolated value). */
function pickDisplayField(fields: NormalizedField[]): NormalizedField | undefined {
  return (
    fields.find((f) => f.name === 'name') ??
    fields.find((f) => f.name === 'title') ??
    fields.find((f) => f.type === 'string')
  );
}

function emitList(def: ModuleDef, entity: EntityDef, fields: NormalizedField[]): EmitFile {
  const model = entity.model;
  // Must match `emitForm`'s prop name — it's passed straight through as one.
  const entityVar = safeIdent(lowerFirst(model), 'Entity');
  const kebab = kebabCase(model);
  const displayNoun = label(model).toLowerCase();
  const pluralNoun = pluralize(displayNoun);
  const displayField = pickDisplayField(fields);

  const canList = hasOp(entity, 'list');
  const canCreate = hasOp(entity, 'create');
  const canUpdate = hasOp(entity, 'update');
  const canDelete = hasOp(entity, 'delete');
  const hasForm = canCreate || canUpdate;

  // Mirrors `emitHooks`'s own gating: `use<Model>List` only exists there (and
  // is only imported here) when the entity actually declares a `list` op.
  const hookImports = [
    ...(canList ? [`use${model}List`] : []),
    ...(canCreate || canUpdate || canDelete ? [`use${model}Mutations`] : []),
  ];

  const importLines: string[] = [
    `'use client';`,
    ``,
    `import { useMemo } from 'react';`,
    `import { toast } from 'sonner';`,
    `import { PageHeader${canDelete ? ', ConfirmDialog' : ''} } from '@/components/common';`,
    `import { DataTable } from '@/components/data-table';`,
    `import { Button } from '@/components/ui/button';`,
    `import { useModal${canDelete ? ', useConfirmModal' : ''} } from '@/hooks';`,
  ];
  if (hookImports.length > 0) {
    importLines.push(`import { ${hookImports.join(', ')} } from './${def.name}.hooks';`);
  }
  importLines.push(`import { get${model}Columns } from './${kebab}.columns';`);
  if (hasForm) importLines.push(`import { ${model}Form } from './${kebab}-form';`);
  const schemaTypeImports = [...(hasForm ? [`${model}CreateDto`] : []), `${model}Dto`];
  importLines.push(`import type { ${schemaTypeImports.join(', ')} } from './${def.name}.schema';`);

  const columnsArgEntries = [
    ...(canUpdate ? ['onEdit: formModal.openEdit'] : []),
    ...(canDelete ? ['onDelete: deleteModal.open'] : []),
  ];
  const columnsCallArgs = columnsArgEntries.length ? `{ ${columnsArgEntries.join(', ')} }` : '';
  const columnsDeps = [...(canUpdate ? ['formModal.openEdit'] : []), ...(canDelete ? ['deleteModal.open'] : [])];

  const body: string[] = [];
  body.push(`export function ${model}List() {`);
  if (canList) {
    body.push(`  const { data: page, isLoading } = use${model}List({ limit: 100 });`);
    body.push(`  const rows = useMemo(() => page?.data ?? [], [page]);`);
  } else {
    body.push(`  const rows: ${model}Dto[] = [];`);
    body.push(`  const isLoading = false;`);
  }
  if (canCreate || canUpdate || canDelete) {
    const destructure = [...(canCreate ? ['create'] : []), ...(canUpdate ? ['update'] : []), ...(canDelete ? ['remove'] : [])];
    body.push(`  const { ${destructure.join(', ')} } = use${model}Mutations();`);
  }
  body.push('');
  if (hasForm) body.push(`  const formModal = useModal<${model}Dto>();`);
  if (canDelete) body.push(`  const deleteModal = useConfirmModal<${model}Dto>();`);
  body.push('');
  body.push(
    `  const columns = useMemo(\n` +
      `    () => get${model}Columns(${columnsCallArgs}),\n` +
      `    [${columnsDeps.join(', ')}],\n` +
      `  );`,
  );

  if (hasForm) {
    body.push('');
    body.push(`  const handleSubmit = async (data: ${model}CreateDto) => {`);
    body.push(`    try {`);
    if (canUpdate) {
      body.push(`      if (formModal.mode === 'edit' && formModal.data) {`);
      body.push(`        await update.mutateAsync({ id: formModal.data.id, data });`);
      body.push(`        toast.success('${model} updated');`);
      body.push(canCreate ? `      } else {` : `      }`);
    }
    if (canCreate) {
      body.push(`        await create.mutateAsync(data);`);
      body.push(`        toast.success('${model} created');`);
      if (canUpdate) body.push(`      }`);
    }
    body.push(`    } catch {`);
    body.push(`      toast.error('Could not save ${displayNoun}');`);
    body.push(`    }`);
    body.push(`  };`);
  }

  if (canDelete) {
    body.push('');
    body.push(`  const handleDelete = async () => {`);
    body.push(`    if (!deleteModal.data) return;`);
    body.push(`    try {`);
    body.push(`      await remove.mutateAsync(deleteModal.data.id);`);
    body.push(`      toast.success('${model} removed');`);
    body.push(`    } catch {`);
    body.push(`      toast.error('Could not remove ${displayNoun}');`);
    body.push(`    }`);
    body.push(`    deleteModal.close();`);
    body.push(`  };`);
  }

  body.push('');
  body.push(`  return (`);
  body.push(`    <div className="flex h-full flex-col">`);
  body.push(`      <PageHeader`);
  // Pluralize the *label*, not the raw model — `GymClass` must read
  // "Gym Classes", matching the description/button built from `label()` just
  // below. Single-word models are unaffected (`label('Student')` === 'Student').
  body.push(`        title="${pluralize(label(model))}"`);
  body.push(`        description="Manage ${pluralNoun}."`);
  if (canCreate) body.push(`        actions={<Button onClick={formModal.openCreate}>Add ${displayNoun}</Button>}`);
  body.push(`      />`);
  body.push('');
  body.push(`      <div className="space-y-6 p-6">`);
  // No filter wiring here: a filterable column carries its own options in
  // `meta.filterOptions` (see `withFilterFn`), and `DataTableColumnHeader`
  // renders the control. The list stays the same shape whether or not the
  // entity has filterable fields.
  body.push(
    `        <DataTable columns={columns} data={rows} loading={isLoading} searchPlaceholder="Search ${pluralNoun}…" />`,
  );
  body.push(`      </div>`);

  if (hasForm) {
    body.push('');
    body.push(`      {formModal.isOpen && (`);
    body.push(`        <${model}Form`);
    body.push(`          key={formModal.mode === 'edit' ? formModal.data?.id : 'create'}`);
    body.push(`          open`);
    body.push(`          onOpenChange={(o) => !o && formModal.close()}`);
    body.push(`          ${entityVar}={formModal.mode === 'edit' ? formModal.data : null}`);
    body.push(`          onSubmit={handleSubmit}`);
    body.push(`        />`);
    body.push(`      )}`);
  }

  if (canDelete) {
    const desc = displayField
      ? `Remove \${deleteModal.data?.${displayField.name}}? This can't be undone.`
      : `This can't be undone.`;
    body.push('');
    body.push(`      <ConfirmDialog`);
    body.push(`        open={deleteModal.isOpen}`);
    body.push(`        onOpenChange={(o) => !o && deleteModal.close()}`);
    body.push(`        title="Remove ${displayNoun}"`);
    body.push('        description={`' + desc + '`}');
    body.push(`        confirmLabel="Remove"`);
    body.push(`        onConfirm={handleDelete}`);
    body.push(`      />`);
  }

  body.push(`    </div>`);
  body.push(`  );`);
  body.push(`}`);

  const contents = `${importLines.join('\n')}\n\n${body.join('\n')}\n`;
  return { path: `web/src/modules/${def.name}/${kebab}-list.tsx`, contents };
}

// ---------------------------------------------------------------------------
// <name>.nav.ts — from `def.nav`, passed through as-authored (the def's own
// `roles` per item is the single source — this emitter doesn't recompute it
// from `entity.api`; it's the def author's job to keep them aligned, exactly
// as the pilot def does). `NavDef`/`NavItem` (`../def.ts`) carry no icon, so
// a single generic icon is used for the section and every item — a
// placeholder a module author may want to hand-pick later (flagged in the
// task report; regenerating this `[gen]` file would reset any hand edit).
// ---------------------------------------------------------------------------

const NAV_ICON = 'Layers';

function emitNav(def: ModuleDef): EmitFile | null {
  if (!def.nav) return null;

  const items = def.nav.items
    .map(
      (item) =>
        `    { id: '${item.to}', label: '${item.label}', icon: ${NAV_ICON}, path: '/${def.name}/${item.to}', roles: [${item.roles
          .map((r) => `'${r}'`)
          .join(', ')}] },`,
    )
    .join('\n');

  const contents =
    `import { ${NAV_ICON} } from 'lucide-react';\n` +
    `import type { NavSection } from '@/config/nav.types';\n\n` +
    `/** The ${def.name} module's sidebar section — the nav pin, projected from \`def.nav\`.\n` +
    ` *  Installing the module appends this to the chassis nav registry (modules.registry.ts). */\n` +
    `export const ${def.name}Nav: NavSection = {\n` +
    `  id: '${def.name}',\n` +
    `  label: '${def.nav.section}',\n` +
    `  icon: ${NAV_ICON},\n` +
    `  items: [\n${items}\n  ],\n` +
    `};\n`;

  return { path: `web/src/modules/${def.name}/${def.name}.nav.ts`, contents };
}

// ---------------------------------------------------------------------------
// Route wrapper — thin `[gen]` page rendering the list component, one per
// exposed entity (spec: `web/src/app/(app)/<name>/<entity>/page.tsx`, kebab
// singular model — matching the pilot def's own nav `to: 'product'`).
// Modeled on the already-installed `apps/web/src/app/(app)/attendance/page.tsx`.
// ---------------------------------------------------------------------------

function emitRouteWrapper(def: ModuleDef, entity: EntityDef): EmitFile {
  const model = entity.model;
  const kebab = kebabCase(model);
  const contents =
    `import { ${model}List } from '@/modules/${def.name}/${kebab}-list';\n\n` +
    `export default function Page() {\n` +
    `  return <${model}List />;\n` +
    `}\n`;
  return { path: `web/src/app/(app)/${def.name}/${kebab}/page.tsx`, contents };
}

// ---------------------------------------------------------------------------
// emitWeb
// ---------------------------------------------------------------------------

/**
 * Projects a `ModuleDef` into its Next.js web surface. Pure: assumes `def`
 * already passed `validateDef` and performs no filesystem I/O and no
 * validation of its own (mirrors `emitPrisma`/`emitApi`'s contract).
 *
 * Returns, in order: `<name>.schema.ts` (every entity, matching `api.ts`),
 * `<name>.api.ts`, `<name>.hooks.ts`, `money.tsx` (only if some exposed
 * entity's `ui` actually references a `money` field), then per
 * `expose !== 'none'` entity (in `def.entities` declaration order):
 * `<entity>.columns.tsx`, `<entity>-form.tsx` (only when the entity declares
 * a `create` or `update` op — a `readonly` entity gets no form and no
 * create/edit wiring at all), `<entity>-list.tsx`, the route wrapper — and
 * finally `<name>.nav.ts` (only if `def.nav` is set).
 */
export function emitWeb(def: ModuleDef): EmitFile[] {
  const entities = normalizeEntities(def);
  const exposed = entities.filter(({ entity }) => entity.expose !== 'none');

  const files: EmitFile[] = [emitSchema(def, entities), emitApiClient(def, entities), emitHooks(def, entities)];

  if (anyMoneyFieldInUi(entities)) files.push(emitMoney(def));

  for (const { entity, fields } of exposed) {
    files.push(emitColumns(def, entity, fields));
    // A `readonly` entity (no `create`/`update` op) gets no form: nothing to
    // submit, and its `ui.form` is typically empty/absent (the pilot's
    // `Category`), which would otherwise emit a form whose `toForm()` can't
    // satisfy the entity's full `<Model>CreateDto` shape.
    if (hasOp(entity, 'create') || hasOp(entity, 'update')) {
      files.push(emitForm(def, entity, fields));
    }
    files.push(emitList(def, entity, fields));
    files.push(emitRouteWrapper(def, entity));
  }

  const nav = emitNav(def);
  if (nav) files.push(nav);

  return files;
}
