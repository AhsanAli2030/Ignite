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
import type { Access, ChildDef, EntityDef, EmitFile, ModuleDef, NormalizedField, RelationLabel } from '../def';
import { childrenOf } from '../def';
import {
  enumColorMapLiteral,
  fieldRegistry,
  label,
  sortableHeader,
  labelFieldsOf,
  labelJoin,
  labelJoinNullable,
  normalizeEntityFields,
  pascalCase,
  relationStubColumns,
  resolveRelationLabels,
  safeIdent,
  writeZodLine,
} from '../fields';
import { listFiltersFor, listParamProps } from '../list-query';
import { optionsRoute, optionTargetsFor } from '../options';
import type { LabelRule, ModulePresentation, Scope, StorefrontDef, UiVariant, View, Workflow } from '../workflow';
import { machineWrittenFormFields, ruleSummary, transitionFieldRange, transitionFormFields } from '../workflow';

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
  // Mirrors the API schema exactly (emit/api.ts's own block): a computed field
  // is server-filled, so it is absent from the write shape and present in the
  // response one.
  const computed = new Set(entity.computed ?? []);
  const createLines = fields
    .filter((nf) => !computed.has(nf.name))
    // `writeZodLine` is shared with the workflow transition bodies, so a
    // column's wire shape is the same whichever form sends it.
    .map((nf) => `${writeZodLine(nf)}${optionalOnCreate(nf)}`);
  for (const child of children) {
    createLines.push(`${child.as}: z.array(${child.entity}CreateNested).optional()`);
  }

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

function emitSchema(
  def: ModuleDef,
  entities: NormalizedEntity[],
  workflows: Workflow[],
  scopes: Scope[] = [],
): EmitFile {
  const statesBySubject = new Map(workflows.map((wf) => [wf.subject, wf.states]));
  const scopeFkByEntity = new Map(scopes.flatMap((s) => s.entities.map((e) => [e.entity, e.fk] as const)));
  const kids = childrenOf(def);
  const viaByChild = new Map([...kids.values()].flat().map((c) => [c.entity, c.viaFk] as const));
  // Children first — a parent's Create references `<Child>CreateNested`, a
  // `const`, so declaring the parent earlier would be a TDZ error.
  const ordered = [...entities].sort(
    (a, b) => (viaByChild.has(a.entity.model) ? 0 : 1) - (viaByChild.has(b.entity.model) ? 0 : 1),
  );

  const blocks = ordered.flatMap(({ entity, fields }) => [
    renderEntitySchemaBlock(
      entity,
      fields,
      statesBySubject.get(entity.model),
      scopeFkByEntity.get(entity.model),
      kids.get(entity.model) ?? [],
      viaByChild.get(entity.model),
    ),
    // Mirrors the API's own `<Model>Summary` (emit/api.ts's `renderSummaryType`)
    // — the `/summary` response has no zod schema because nothing validates it
    // client-side; it's a read-only shape the tiles project.
    ...(hasOp(entity, 'list')
      ? [
          `/** \`GET /<entities>/summary?period=today|7d|30d|all\`. */\n` +
            `export interface ${entity.model}Summary {\n` +
            `  total: number;\n` +
            `  by: Record<string, Record<string, number>>;\n` +
            `  sum: Record<string, number>;\n` +
            `  avg: Record<string, number>;\n` +
            `}`,
        ]
      : []),
  ]);
  const contents = `import { z } from 'zod';\n\n${blocks.join('\n\n')}\n`;
  return { path: `web/src/modules/${def.name}/${def.name}.schema.ts`, contents };
}

// ---------------------------------------------------------------------------
// Relation option targets — resolved by `../options.ts`, the contract this
// emitter SHARES with `emit/api.ts` (which mounts the routes fetched here).
// Deriving the route twice is what used to put a picker on a path nobody
// served; there is deliberately no local copy of that derivation.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// <name>.api.ts — apiClient wrappers, 1:1 with `api.ts`'s controller routes.
// Modeled on `components/attendance/attendance.service.ts` (plain object of
// arrow functions per entity, a local `strParams` helper, `PaginatedResponse`
// from `@/lib/services`).
// ---------------------------------------------------------------------------

function emitApiClient(def: ModuleDef, entities: NormalizedEntity[], workflows: Workflow[]): EmitFile {
  const exposed = entities.filter(({ entity }) => entity.expose !== 'none');
  const relationTargets = optionTargetsFor(def, workflows);
  const workflowBySubject = new Map(workflows.map((wf) => [wf.subject, wf]));

  const schemaTypes = new Set<string>();
  const blocks: string[] = [];

  for (const { entity, fields } of exposed) {
    const model = entity.model;
    const varName = lowerFirst(model);
    const path = `/${basePath(def, model)}`;
    const lines: string[] = [];

    if (hasOp(entity, 'list')) {
      schemaTypes.add(`${model}Dto`);
      schemaTypes.add(`${model}Summary`);
      // Every filter is a server query param — `listParamProps` is the same
      // derivation the controller's `@Query()` set comes from, so the two
      // cannot drift into a param one side sends and the other ignores.
      const paramsType = [
        `page?: number`,
        `limit?: number`,
        ...listParamProps(listFiltersFor(entity, fields, workflowBySubject.get(model))),
      ].join('; ');
      lines.push(
        `  list: (params: { ${paramsType} } = {}) =>\n` +
          `    apiClient.get<PaginatedResponse<${model}Dto>>('${path}', { params: strParams(params) }),`,
      );
      lines.push(
        `  summary: (params: { period?: string } = {}) =>\n` +
          `    apiClient.get<${model}Summary>('${path}/summary', { params: strParams(params) }),`,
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
    const path = optionsRoute(def, target);
    const source = target.optionsPath
      ? `an authored module's own options endpoint (\`external.optionsPath\`)`
      : `this module's generated options route`;
    blocks.push(
      `/**\n` +
        ` * Options source for the ${target.model} combobox — ${source},\n` +
        ` * returning \`{ value, label }[]\` directly. \`q\` searches the label column(s)\n` +
        ` * server-side; \`ids\` pins rows the form already holds so an edit dialog can\n` +
        ` * always resolve its current selection.\n` +
        ` */\n` +
        `export const ${target.varName}OptionsApi = (params: { q?: string; ids?: string } = {}) =>\n` +
        `  apiClient.get<{ value: string; label: string }[]>('${path}', { params: strParams(params) });`,
    );
  }

  // Workflow endpoints — 1:1 with the generated `<wf>.controller.ts` routes.
  for (const wf of workflows) {
    const wfPascal = pascalCase(wf.name);
    const path = `/${basePath(def, wf.subject)}`;
    schemaTypes.add(`${wf.subject}Dto`);
    blocks.push(
      `/** ${wf.name} workflow — transition/legal/history endpoints (generated ${wfPascal}Controller). */\n` +
        `export const ${wf.name}Api = {\n` +
        `  /** \`fields\` are the values the transition's own dialog collected; the\n` +
        `   *  API's per-action body schema is what limits which are accepted. */\n` +
        `  transition: (\n` +
        `    id: string,\n` +
        `    action: ${wfPascal}Action,\n` +
        `    body: { note?: string | null; fields?: Record<string, unknown> } = {},\n` +
        `  ) =>\n` +
        '    apiClient.post<' + wf.subject + 'Dto>(`' + path + '/${id}/transition/${action}`, body),\n' +
        `  legal: (id: string) =>\n` +
        '    apiClient.get<{ action: ' + wfPascal + 'Action; to: ' + wfPascal + 'State }[]>(`' + path + '/${id}/transitions`),\n' +
        `  counts: () => apiClient.get<Record<${wfPascal}State, number>>('${path}/workflow/counts'),\n` +
        '  history: (id: string) => apiClient.get<' + wfPascal + 'HistoryEntry[]>(`' + path + '/${id}/history`),\n' +
        `};`,
    );
  }

  const machineImports = workflows.map((wf) => {
    const wfPascal = pascalCase(wf.name);
    const types = [`${wfPascal}Action`, `${wfPascal}HistoryEntry`, `${wfPascal}State`];
    return `import type { ${types.join(', ')} } from './workflows/${kebabCase(wfPascal)}.machine';`;
  });

  const contents =
    `import { apiClient } from '@/lib/services/api-client';\n` +
    `import type { PaginatedResponse } from '@/lib/services';\n` +
    `import type { ${[...schemaTypes].sort().join(', ')} } from './${def.name}.schema';\n` +
    `${machineImports.length > 0 ? `${machineImports.join('\n')}\n` : ''}\n` +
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

function emitHooks(def: ModuleDef, entities: NormalizedEntity[], workflows: Workflow[]): EmitFile {
  const exposed = entities.filter(({ entity }) => entity.expose !== 'none');
  const relationTargets = optionTargetsFor(def, workflows);
  const workflowBySubject = new Map(workflows.map((wf) => [wf.subject, wf]));

  const apiNames = new Set<string>();
  const schemaTypes = new Set<string>();
  const blocks: string[] = [];

  for (const { entity, fields } of exposed) {
    const model = entity.model;
    const varName = lowerFirst(model);
    const keyBase = `'${def.name}', '${varName}'`;

    if (hasOp(entity, 'list')) {
      apiNames.add(`${varName}Api`);
      const paramsType = [
        `page?: number`,
        `limit?: number`,
        ...listParamProps(listFiltersFor(entity, fields, workflowBySubject.get(model))),
      ].join('; ');
      blocks.push(
        // `placeholderData: keepPreviousData` — paging and typing in the search
        // box both change `params`, i.e. the query key. Without it the table
        // empties to a spinner on every keystroke and every page step.
        `export function use${model}List(params: { ${paramsType} } = {}) {\n` +
          `  return useQuery({\n` +
          `    queryKey: [${keyBase}, 'list', params],\n` +
          `    queryFn: () => ${varName}Api.list(params),\n` +
          `    placeholderData: keepPreviousData,\n` +
          `  });\n` +
          `}`,
      );
      blocks.push(
        `export function use${model}Summary(period?: string) {\n` +
          `  return useQuery({\n` +
          `    queryKey: [${keyBase}, 'summary', period ?? 'all'],\n` +
          `    queryFn: () => ${varName}Api.summary({ period }),\n` +
          `    staleTime: 30_000,\n` +
          `  });\n` +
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
      `/** ${target.model} combobox options. \`q\` is the picker's search box (already\n` +
        ` *  debounced by the caller); \`ids\` is the value the form currently holds, so\n` +
        ` *  the selected row comes back even when it sorts outside the first page. */\n` +
        `export function use${target.model}Options(q = '', ids = '') {\n` +
        `  return useQuery({\n` +
        `    queryKey: ['${def.name}', '${target.varName}', 'options', q, ids],\n` +
        `    queryFn: () => ${target.varName}OptionsApi({ q, ids }),\n` +
        `    placeholderData: keepPreviousData,\n` +
        `    staleTime: 60_000,\n` +
        `  });\n` +
        `}`,
    );
  }

  // Workflow hooks: one mutation (any transition) + the history query. The
  // mutation invalidates both the subject's prefix (its state changed) and
  // the workflow's own prefix (history for that row is now stale).
  for (const wf of workflows) {
    const wfPascal = pascalCase(wf.name);
    apiNames.add(`${wf.name}Api`);
    blocks.push(
      `export function use${wfPascal}Transition() {\n` +
        `  const qc = useQueryClient();\n` +
        `  return useMutation({\n` +
        `    mutationFn: (v: {\n` +
        `      id: string;\n` +
        `      action: ${wfPascal}Action;\n` +
        `      note?: string | null;\n` +
        `      fields?: Record<string, unknown>;\n` +
        `    }) => ${wf.name}Api.transition(v.id, v.action, { note: v.note, fields: v.fields }),\n` +
        `    onSuccess: () => {\n` +
        `      qc.invalidateQueries({ queryKey: ['${def.name}', '${lowerFirst(wf.subject)}'] });\n` +
        `      qc.invalidateQueries({ queryKey: ['${def.name}', '${wf.name}'] });\n` +
        `    },\n` +
        `  });\n` +
        `}`,
    );
    blocks.push(
      `export function use${wfPascal}History(id: string, enabled = true) {\n` +
        `  return useQuery({\n` +
        `    queryKey: ['${def.name}', '${wf.name}', 'history', id],\n` +
        `    queryFn: () => ${wf.name}Api.history(id),\n` +
        `    enabled: enabled && !!id,\n` +
        `  });\n` +
        `}`,
    );
    blocks.push(
      `export function use${wfPascal}Counts() {\n` +
        `  return useQuery({\n` +
        `    queryKey: ['${def.name}', '${wf.name}', 'counts'],\n` +
        `    queryFn: () => ${wf.name}Api.counts(),\n` +
        `    staleTime: 30_000,\n` +
        `  });\n` +
        `}`,
    );
  }

  // Option hooks keep the previous page while a search is in flight, so the
  // picker's list doesn't blank out between keystrokes.
  const anyList = exposed.some(({ entity }) => hasOp(entity, 'list')) || relationTargets.length > 0;
  const rqImports = [...(anyList ? ['keepPreviousData'] : []), 'useMutation', 'useQuery', 'useQueryClient'];
  const importLines = [`import { ${rqImports.join(', ')} } from '@tanstack/react-query';`];
  importLines.push(`import { ${[...apiNames].sort().join(', ')} } from './${def.name}.api';`);
  if (schemaTypes.size > 0) {
    importLines.push(`import type { ${[...schemaTypes].sort().join(', ')} } from './${def.name}.schema';`);
  }
  for (const wf of workflows) {
    const wfPascal = pascalCase(wf.name);
    importLines.push(`import type { ${wfPascal}Action } from './workflows/${kebabCase(wfPascal)}.machine';`);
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

function anyMoneyFieldInUi(entities: NormalizedEntity[], workflows: Workflow[] = []): boolean {
  const inEntityUi = entities.some(({ entity, fields }) => {
    if (entity.expose === 'none') return false;
    const names = new Set([...(entity.ui?.list ?? []), ...(entity.ui?.form ?? [])]);
    return fields.some((f) => f.type === 'money' && names.has(f.name));
  });
  if (inEntityUi) return true;
  // A transition dialog renders controls too — uber collects `actualFareCents`
  // on `complete`. Without this a module whose only money control is a
  // transition field would import a `../money` nobody emitted.
  return workflows.some((wf) => {
    const subject = entities.find(({ entity }) => entity.model === wf.subject);
    if (!subject) return false;
    return wf.transitions.some((t) =>
      transitionFormFields(t, subject.fields).some((nf) => nf.type === 'money'),
    );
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
  const opts = (nf.values ?? []).map((v) => `{ label: ${JSON.stringify(enumOptionLabel(v))}, value: '${v}' }`);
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

/**
 * A declarative `labels` rule rendered straight into the `[gen]` columns file
 * — no seam import, no `[owned]` file. Names and literals only, so the whole
 * rule is knowable at generate time (spec: 2026-08-04 declarative-rules).
 */
function labelRuleColumn(nf: NormalizedField, rule: LabelRule): string {
  const head = `{\n    accessorKey: '${nf.name}',\n    ${sortableHeader(nf)},\n`;

  if (rule.bands) {
    // Ordered thresholds, first match wins; the entry without `lt` is the
    // fallback (validation guarantees the author wrote one or the chain simply
    // falls through to the raw value).
    const arms = rule.bands.map((b) => {
      const text = '`' + b.text.replace(/\{value\}/g, '${value}') + '`';
      const ret = `return <Badge variant="${b.tone}">{${text}}</Badge>;`;
      return b.lt === undefined ? `      ${ret}\n` : `      if (value < ${b.lt}) ${ret}\n`;
    });
    // Only emit the raw-value fallback when the author left no catch-all band
    // (every band carries an `lt`), so the arm chain never ends in dead code.
    const hasCatchAll = rule.bands.some((b) => b.lt === undefined);
    return (
      head +
      `    cell: ({ row }) => {\n` +
      `      const value = row.original.${nf.name} ?? 0;\n` +
      arms.join('') +
      (hasCatchAll ? '' : `      return <span>{value}</span>;\n`) +
      `    },\n  }`
    );
  }

  if (rule.money) {
    const symbol = { GBP: '£', EUR: '€', USD: '$' }[rule.money.currency ?? 'USD'] ?? '$';
    const precision = rule.money.precision ?? 2;
    return (
      head +
      `    cell: ({ row }) => (\n` +
      `      <span className="tabular-nums">{\`${symbol}\${((row.original.${nf.name} ?? 0) / 100).toFixed(${precision})}\`}</span>\n` +
      `    ),\n  }`
    );
  }

  // tone / text on an enum or the generated state column.
  const tones = Object.entries(rule.tone ?? {}).filter(([k]) => k !== '*');
  const fallback = rule.tone?.['*'] ?? 'secondary';
  const toneMap = `{ ${tones.map(([k, v]) => `${JSON.stringify(k)}: '${v}'`).join(', ')} }`;
  const textMap = `{ ${Object.entries(rule.text ?? {}).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')} }`;
  return (
    head +
    `    cell: ({ row }) => {\n` +
    `      const value = String(row.original.${nf.name} ?? '');\n` +
    `      const TONES: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = ${toneMap};\n` +
    `      const TEXTS: Record<string, string> = ${textMap};\n` +
    `      const text =\n` +
    `        TEXTS[value] ??\n` +
    `        value\n` +
    `          .toLowerCase()\n` +
    `          .split('_')\n` +
    `          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))\n` +
    `          .join(' ');\n` +
    `      return <Badge variant={TONES[value] ?? '${fallback}'}>{text}</Badge>;\n` +
    `    },\n  }`
  );
}

function emitColumns(
  def: ModuleDef,
  entity: EntityDef,
  fields: NormalizedField[],
  workflow?: Workflow,
  listVariants: UiVariant[] = [],
  labelRules: Record<string, LabelRule | string> = {},
): EmitFile {
  const model = entity.model;

  // Every field gets a map entry (not just ui.list) — role variants and view
  // table blocks may name any declared field.
  const labelSeams = labelSeamsByField(entity, fields);
  // A structured `labels` rule is compiled inline and REPLACES any seam for
  // that field — the seam would be dead code with no call site.
  const structuredLabels = new Map<string, LabelRule>(
    Object.entries(labelRules).filter((e): e is [string, LabelRule] => typeof e[1] !== 'string'),
  );
  for (const name of structuredLabels.keys()) labelSeams.delete(name);

  const canUpdate = hasOp(entity, 'update');
  const canDelete = hasOp(entity, 'delete');
  const hasActions = canUpdate || canDelete;
  const actionParamNames = [...(canUpdate ? ['onEdit'] : []), ...(canDelete ? ['onDelete'] : [])];

  // A workflow subject gains a `state` badge column — rendered through the
  // exact enum-field machinery (Badge + color cycle + faceted filter), so the
  // list and the diagram agree on colors by construction.
  const stateField: NormalizedField | null = workflow
    ? { name: 'state', type: 'enum', unique: false, optional: false, values: workflow.states }
    : null;

  const usesBadge =
    labelSeams.size > 0 || !!stateField || fields.some((nf) => nf.type === 'boolean' || nf.type === 'enum');
  const usesCn = !!stateField || fields.some((nf) => !labelSeams.has(nf.name) && nf.type === 'enum');
  const usesFormatCents = fields.some((nf) => !labelSeams.has(nf.name) && nf.type === 'money');
  const usedSeamNames = [...new Set(labelSeams.values())].sort();

  /** One field's ColumnDef literal (seam-overridden, filterFn-spliced). */
  const fieldColumnExpr = (nf: NormalizedField): string => {
    const rule = structuredLabels.get(nf.name);
    if (rule) return labelRuleColumn(nf, rule);
    const seamName = labelSeams.get(nf.name);
    const literal = seamName
      ? `{\n` +
        `    accessorKey: '${nf.name}',\n` +
        `    ${sortableHeader(nf)},\n` +
        `    cell: ({ row }) => {\n` +
        `      const s = ${seamName}(row.original);\n` +
        `      const b = typeof s === 'string' ? { text: s, tone: 'default' as const } : s;\n` +
        `      return <Badge variant={b.tone}>{b.text}</Badge>;\n` +
        `    },\n` +
        `  }`
      : nf.type === 'image'
        ? // A thumbnail through the web app's own proxy — never a direct API
          // URL, which would be cross-origin and drop the session cookie.
          `{\n` +
          `    accessorKey: '${nf.name}',\n` +
          `    header: '${label(nf.name)}',\n` +
          `    enableSorting: false,\n` +
          `    cell: ({ row }) =>\n` +
          `      row.original.${nf.name} ? (\n` +
          `        // eslint-disable-next-line @next/next/no-img-element -- proxied, non-static\n` +
          `        <img\n` +
          `          src={uploadUrl(row.original.${nf.name})}\n` +
          `          alt={uploadFilename(row.original.${nf.name})}\n` +
          `          className="h-8 w-8 rounded object-cover"\n` +
          `        />\n` +
          `      ) : (\n` +
          `        <span className="text-muted-foreground">—</span>\n` +
          `      ),\n` +
          `  }`
        : nf.type === 'file'
          ? `{\n` +
            `    accessorKey: '${nf.name}',\n` +
            `    header: '${label(nf.name)}',\n` +
            `    enableSorting: false,\n` +
            `    cell: ({ row }) =>\n` +
            `      row.original.${nf.name} ? (\n` +
            `        <a href={uploadUrl(row.original.${nf.name})} target="_blank" rel="noreferrer" className="text-primary hover:underline">\n` +
            `          {uploadFilename(row.original.${nf.name})}\n` +
            `        </a>\n` +
            `      ) : (\n` +
            `        <span className="text-muted-foreground">—</span>\n` +
            `      ),\n` +
            `  }`
          : fieldRegistry[nf.type].column(nf);
    return withFilterFn(literal, nf);
  };

  const fieldEntries = fields.map((nf) => `  ${nf.name}: ${fieldColumnExpr(nf)},`).join('\n');

  const defaultFields = `[${(entity.ui?.list ?? []).map((n) => `'${n}'`).join(', ')}]`;

  const variantsConst =
    listVariants.length > 0
      ? `/** Per-role list variants from the module JSON — first match wins;\n` +
        ` *  DEFAULT_FIELDS (the def's ui.list) is the fallback. */\n` +
        `const LIST_VARIANTS: { roles: string[]; fields: string[] }[] = [\n` +
        listVariants
          .map(
            (v) =>
              `  { roles: [${v.roles.map((r) => `'${r}'`).join(', ')}], fields: [${(v.list ?? []).map((n) => `'${n}'`).join(', ')}] },`,
          )
          .join('\n') +
        `\n];\n\n`
      : '';

  const stateColumnConst = stateField
    ? `const STATE_COLUMN: ColumnDef<${model}Dto> = ${withFilterFn(fieldRegistry.enum.column(stateField), stateField)};\n\n`
    : '';

  const workflowColumn = workflow
    ? `    {\n` +
      `      id: '${workflow.name}',\n` +
      `      cell: ({ row }) => <${pascalCase(workflow.name)}RowActions row={row.original} />,\n` +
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
  if (usesFormatCents) importLines.push(`import { formatCents } from '../money';`);
  // A file/image column renders through the web app's own proxy.
  if (fields.some((nf) => nf.type === 'image' || nf.type === 'file')) {
    importLines.push(`import { uploadFilename, uploadUrl } from '@/components/form';`);
  }
  if (usedSeamNames.length > 0) {
    importLines.push(`import { ${usedSeamNames.join(', ')} } from '../seams/${def.name}.seams';`);
  }
  if (workflow) {
    const wfPascal = pascalCase(workflow.name);
    importLines.push(`import { ${wfPascal}RowActions } from '../workflows/${kebabCase(wfPascal)}-actions';`);
  }
  importLines.push(`import type { ${model}Dto } from '../${def.name}.schema';`);

  // Options are all optional: an absent onEdit/onDelete hides that menu item
  // (capability gating — the list passes a handler only when the signed-in
  // role may perform the op); `fields` (view table blocks) beats a matching
  // role variant, which beats the def's ui.list.
  const optionLines = [
    ...actionParamNames.map((n) => `  ${n}?: (row: ${model}Dto) => void;`),
    ...(listVariants.length > 0 ? [`  roles?: string[];`] : []),
    `  fields?: string[];`,
  ].join('\n');

  const destructure = [
    ...actionParamNames,
    ...(listVariants.length > 0 ? ['roles = []'] : []),
    'fields',
  ].join(', ');

  const namesExpr =
    listVariants.length > 0
      ? `fields ?? LIST_VARIANTS.find((v) => v.roles.some((r) => roles.includes(r)))?.fields ?? DEFAULT_FIELDS`
      : `fields ?? DEFAULT_FIELDS`;

  const actionsConst = hasActions
    ? `  const actionsColumn: ColumnDef<${model}Dto> = {\n` +
      `    id: 'actions',\n` +
      `    cell: ({ row }) => (\n` +
      `      <DataTableRowActions\n` +
      `        row={row.original}\n` +
      actionParamNames.map((n) => `        ${n}={${n}}`).join('\n') +
      `\n      />\n` +
      `    ),\n` +
      `    enableSorting: false,\n` +
      `    enableHiding: false,\n` +
      `  };\n`
    : '';

  const returnLines = [
    `    ...columns,`,
    ...(workflow ? [`    STATE_COLUMN,`] : []),
    ...(workflow ? [workflowColumn] : []),
    ...(hasActions ? [`    ...(${actionParamNames.join(' || ')} ? [actionsColumn] : []),`] : []),
  ].join('\n');

  const contents =
    `${importLines.join('\n')}\n\n` +
    `/** One ColumnDef per declared field — assembled by get${model}Columns\n` +
    ` *  (explicit \`fields\`, a matching role variant, or the def's ui.list). */\n` +
    `const FIELD_COLUMNS: Record<string, ColumnDef<${model}Dto>> = {\n` +
    `${fieldEntries}\n` +
    `};\n\n` +
    `/** The def's ui.list — the fallback data-column set. */\n` +
    `const DEFAULT_FIELDS = ${defaultFields};\n\n` +
    variantsConst +
    stateColumnConst +
    `interface ${model}ColumnsOptions {\n${optionLines}\n}\n\n` +
    `export function get${model}Columns({ ${destructure} }: ${model}ColumnsOptions = {}): ColumnDef<${model}Dto>[] {\n` +
    `  const names = ${namesExpr};\n` +
    `  const columns = names.map((n) => FIELD_COLUMNS[n]).filter(Boolean) as ColumnDef<${model}Dto>[];\n` +
    actionsConst +
    `  return [\n${returnLines}\n  ];\n` +
    `}\n`;

  return { path: `web/src/modules/${def.name}/crud/${kebabCase(model)}.columns.tsx`, contents };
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
    // A file field's form value is its storage key; empty means "none yet".
    case 'image':
    case 'file':
      return `''`;
  }
}

/** One `<FormField>` block per field type, wired to the *real* shadcn
 *  components (not `fieldRegistry[type].formControl`'s literal fragment —
 *  see file header). */
/**
 * The `name=` a `<FormField>` binds to. A row inside a field array addresses
 * `items.0.quantity`, which must be an emitted TEMPLATE LITERAL because the
 * index is a runtime value: `name={`items.${index}.quantity`}`.
 */
function formFieldName(nf: NormalizedField, arrayName?: string, namePrefix = ''): string {
  const key = dataFieldKey(nf);
  return arrayName === undefined ? `"${namePrefix}${key}"` : '{`' + arrayName + '.${index}.' + key + '`}';
}

/** The knobs a control needs beyond its field. All optional; the entity form
 *  passes `fallbackExpr`, a repeater row passes `arrayName`, and a workflow
 *  transition dialog passes `namePrefix` (its values live under `fields.`). */
interface ControlOpts {
  /** Repeater path — makes the name a runtime template `rows.${index}.key`. */
  arrayName?: string;
  /** Relations: expression for the current row's display label. */
  fallbackExpr?: string;
  /** Literal prefix on the react-hook-form path, e.g. `fields.`. */
  namePrefix?: string;
  /** `int` only: an expression yielding `{ min?, max? }`, spread onto the input
   *  so a `pre.range` bound is enforced by the control, not only by the API. */
  rangeExpr?: string;
  /** Override the derived requiredness — a transition field is required by the
   *  transition even when the column itself is nullable. */
  required?: boolean;
}

/** The expression for a relation control's `fallbackLabel`: the display name
 *  off the relation stub the response already nests (`review?.reviewer?.name`).
 *  Undefined for anything that isn't a relation. */
function relationFallbackExpr(nf: NormalizedField, entityVar: string): string | undefined {
  if (nf.type !== 'relation' || !nf.relation) return undefined;
  return labelJoinNullable(labelFieldsOf(nf), `${entityVar}?.${nf.name}`, "''");
}

/**
 * One control. `fallbackExpr` (relations only) is an expression yielding the
 * CURRENT row's display label — the relation stub the response already nests.
 * The picker shows it while its options are in flight, so an edit dialog never
 * renders a populated field as "Select …".
 */
function renderFormFieldBlock(nf: NormalizedField, opts: ControlOpts = {}): string {
  const { arrayName, fallbackExpr, namePrefix = '', rangeExpr } = opts;
  const fieldLabel = label(nf.name);
  // A field the schema will reject as empty says so BEFORE it is submitted. A
  // DB default doesn't count: the column fills itself when the form omits it.
  // (A boolean's own label is left alone — a switch is answered either way.)
  const required = opts.required ?? (!nf.optional && nf.default === undefined);
  const labelMarkup = required
    ? `${fieldLabel}<span className="text-destructive ml-1">*</span>`
    : fieldLabel;

  switch (nf.type) {
    case 'string':
      return (
        `              <FormField control={form.control} name=${formFieldName(nf, arrayName, namePrefix)} render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${labelMarkup}</FormLabel>\n` +
        `                  <FormControl><Input {...field} value={field.value ?? ''} /></FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'text':
      return (
        `              <FormField control={form.control} name=${formFieldName(nf, arrayName, namePrefix)} render={({ field }) => (\n` +
        `                <FormItem className="col-span-2">\n` +
        `                  <FormLabel>${labelMarkup}</FormLabel>\n` +
        `                  <FormControl><Textarea {...field} value={field.value ?? ''} /></FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'int':
      return (
        `              <FormField control={form.control} name=${formFieldName(nf, arrayName, namePrefix)} render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${labelMarkup}</FormLabel>\n` +
        `                  <FormControl>\n` +
        `                    <Input type="number"${rangeExpr ? ` {...(${rangeExpr})}` : ''} {...field} value={field.value ?? ''} onChange={(e) => field.onChange(Number(e.target.value))} />\n` +
        `                  </FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'money':
      return (
        `              <FormField control={form.control} name=${formFieldName(nf, arrayName, namePrefix)} render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${labelMarkup}</FormLabel>\n` +
        `                  <FormControl>\n` +
        `                    <MoneyInput value={field.value ?? 0} onChange={field.onChange} onBlur={field.onBlur} name={field.name} />\n` +
        `                  </FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'boolean':
      return (
        `              <FormField control={form.control} name=${formFieldName(nf, arrayName, namePrefix)} render={({ field }) => (\n` +
        `                <FormItem className="col-span-2 flex flex-row items-center justify-between rounded-md border p-3">\n` +
        `                  <FormLabel className="!mt-0">${fieldLabel}</FormLabel>\n` +
        `                  <FormControl><Switch checked={field.value ?? false} onCheckedChange={field.onChange} /></FormControl>\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'date':
      return (
        `              <FormField control={form.control} name=${formFieldName(nf, arrayName, namePrefix)} render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${labelMarkup}</FormLabel>\n` +
        `                  <FormControl><Input type="date" {...field} value={field.value ?? ''} /></FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'datetime':
      return (
        `              <FormField control={form.control} name=${formFieldName(nf, arrayName, namePrefix)} render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${labelMarkup}</FormLabel>\n` +
        `                  <FormControl><Input type="datetime-local" {...field} value={field.value ?? ''} /></FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    case 'time':
      return (
        `              <FormField control={form.control} name=${formFieldName(nf, arrayName, namePrefix)} render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${labelMarkup}</FormLabel>\n` +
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
        `              <FormField control={form.control} name=${formFieldName(nf, arrayName, namePrefix)} render={({ field }) => (\n` +
        `                <FormItem>\n` +
        `                  <FormLabel>${labelMarkup}</FormLabel>\n` +
        // `?? undefined`, not a bare pass-through: a nullish enum (a transition
        // field, which is optional in the shared body shape) would otherwise
        // hand `null` to a `value: string | undefined` prop.
        `                  <Select onValueChange={field.onChange} value={field.value ?? undefined}>\n` +
        `                    <FormControl><SelectTrigger><SelectValue placeholder="Select ${fieldLabel.toLowerCase()}…" /></SelectTrigger></FormControl>\n` +
        `                    <SelectContent>\n${items}\n                    </SelectContent>\n` +
        `                  </Select>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    }
    case 'relation': {
      const stem = lowerFirst(nf.relation ?? '');
      // A row inside a repeater shares the parent's one option query — a search
      // box per row would mean a query per row, all fetching the same list.
      const fallback = arrayName === undefined && fallbackExpr ? `\n                    fallbackLabel={${fallbackExpr}}` : '';
      return (
        `              <FormField control={form.control} name=${formFieldName(nf, arrayName, namePrefix)} render={({ field }) => (\n` +
        `                <FormItem className="col-span-2">\n` +
        `                  <FormLabel>${labelMarkup}</FormLabel>\n` +
        `                  <Combobox\n` +
        `                    className="w-full"\n` +
        `                    value={field.value ?? ''}\n` +
        `                    onValueChange={field.onChange}\n` +
        `                    options={${stem}Options}\n` +
        `                    onSearchChange={set${nf.relation}Query}\n` +
        `                    loading={${stem}Loading}${fallback}\n` +
        `                    placeholder="Select ${fieldLabel.toLowerCase()}…"\n` +
        `                  />\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    }
    case 'image':
    case 'file': {
      // The form value is the storage KEY; the control does the upload and
      // hands back a key, so the entity's write payload stays ordinary JSON.
      const control = nf.type === 'image' ? 'ImageField' : 'FileField';
      return (
        `              <FormField control={form.control} name=${formFieldName(nf, arrayName, namePrefix)} render={({ field }) => (\n` +
        `                <FormItem className="col-span-2">\n` +
        `                  <FormLabel>${labelMarkup}</FormLabel>\n` +
        `                  <FormControl>\n` +
        `                    <${control} value={field.value ?? ''} onChange={field.onChange} />\n` +
        `                  </FormControl>\n` +
        `                  <FormMessage />\n` +
        `                </FormItem>\n` +
        `              )} />`
      );
    }
  }
}

/**
 * One `<LineItemsField>` per declared child: the repeater comes from the
 * reviewed chassis component, the per-row FIELDS from this emitter (only it
 * knows the child's field types). The child's own parent-FK is excluded —
 * the nested payload omits it, since the parent supplies it.
 */
function renderLineItemsBlock(def: ModuleDef, child: ChildDef, labels: Map<string, RelationLabel>): string {
  const childEntity = def.entities.find((e) => e.model === child.entity) as EntityDef;
  const childFields = normalizeEntityFields(childEntity, labels);
  const byName = new Map(childFields.map((nf) => [nf.name, nf]));
  const computed = new Set(childEntity.computed ?? []);
  const rowFields = (childEntity.ui?.form ?? [])
    .map((n) => byName.get(n))
    .filter((nf): nf is NormalizedField => !!nf && nf.name !== child.via && !computed.has(nf.name));

  const newRow = `{ ${rowFields.map((nf) => `${dataFieldKey(nf)}: ${defaultLiteral(nf)}`).join(', ')} }`;
  const rowBlocks = rowFields.map((nf) => renderLineRowField(nf, child.as)).join('\n');

  return (
    `              <LineItemsField\n` +
    `                control={form.control}\n` +
    `                name="${child.as}"\n` +
    `                label="${pluralize(label(child.entity))}"\n` +
    `                addLabel="Add ${label(child.entity).toLowerCase()}"\n` +
    `                emptyMessage="No ${pluralize(label(child.entity).toLowerCase())} yet."\n` +
    `                newRow={${newRow}}\n` +
    (child.rowTotal?.length ? `                rowTotal={[${child.rowTotal.map((f) => `'${f}'`).join(', ')}]}\n` : '') +
    `                renderRow={(index) => (\n` +
    `                  <>\n` +
    `${rowBlocks}\n` +
    `                  </>\n` +
    `                )}\n` +
    `              />`
  );
}

/** A row field is the standard block, re-indented for its deeper nesting. */
function renderLineRowField(nf: NormalizedField, arrayName: string): string {
  return renderFormFieldBlock(nf, { arrayName })
    .split('\n')
    .map((line) => `      ${line}`)
    .join('\n');
}

function emitForm(
  def: ModuleDef,
  entity: EntityDef,
  fields: NormalizedField[],
  formVariants: UiVariant[] = [],
  children: ChildDef[] = [],
  machineWritten: Set<string> = new Set(),
): EmitFile {
  const model = entity.model;
  const hasFormVariants = formVariants.length > 0;
  // The edited record's prop/param name. `Class` -> `class` is reserved and
  // can't be a binding, so it becomes `classEntity`.
  const entityVar = safeIdent(lowerFirst(model), 'Entity');
  const kebab = kebabCase(model);
  const displayNoun = label(model).toLowerCase();

  const byName = new Map(fields.map((nf) => [nf.name, nf]));
  // `machineWritten` is dropped even when `ui.form` lists it: a column a
  // transition stamps, or a scope's owner FK stamped from the caller's own
  // identity, is not the user's to type. Leaving the control there offers an
  // edit the next transition silently overwrites (delivery's `pickedUpAt`,
  // todo's `completedAt`) or invites a client to claim someone else's row.
  const formFields = (entity.ui?.form ?? [])
    .filter((n) => !machineWritten.has(n))
    .map((n) => byName.get(n))
    .filter((nf): nf is NormalizedField => !!nf);
  const relationFields = formFields.filter((nf) => nf.type === 'relation' && nf.relation);

  // The children's row fields render inside this same form, so they decide
  // which controls and which relation-option hooks it needs just as much as
  // the parent's own fields do.
  const childRowFields = children.flatMap((c) => {
    const childEntity = def.entities.find((e) => e.model === c.entity) as EntityDef;
    const cf = normalizeEntityFields(childEntity, resolveRelationLabels(def));
    const cByName = new Map(cf.map((nf) => [nf.name, nf]));
    const computedSet = new Set(childEntity.computed ?? []);
    return (childEntity.ui?.form ?? [])
      .map((n) => cByName.get(n))
      .filter((nf): nf is NormalizedField => !!nf && nf.name !== c.via && !computedSet.has(nf.name));
  });
  const childRelationTargets = [
    ...new Set(childRowFields.filter((nf) => nf.type === 'relation' && nf.relation).map((nf) => nf.relation as string)),
  ].sort();
  const allFormFields = [...formFields, ...childRowFields];

  const usesInput = allFormFields.some((nf) => (['string', 'int', 'date', 'datetime', 'time'] as const).includes(nf.type as never));
  const usesTextarea = allFormFields.some((nf) => nf.type === 'text');
  const usesMoney = allFormFields.some((nf) => nf.type === 'money');
  const usesSwitch = allFormFields.some((nf) => nf.type === 'boolean');
  const usesSelect = allFormFields.some((nf) => nf.type === 'enum');
  const usesCombobox = relationFields.length > 0 || childRelationTargets.length > 0;

  // With form variants, every field wraps in a visibility test — hidden
  // fields still submit their toForm defaults, so the write contract holds.
  const fieldBlocks = formFields
    .map((nf) => {
      const block = renderFormFieldBlock(nf, { fallbackExpr: relationFallbackExpr(nf, entityVar) });
      return hasFormVariants
        ? `              {visibleFields.has('${nf.name}') && (\n${block}\n              )}`
        : block;
    })
    .join('\n\n');

  const labels = resolveRelationLabels(def);
  const childBlocks = children.map((c) => renderLineItemsBlock(def, c, labels)).join('\n\n');
  const allBlocks = [fieldBlocks, childBlocks].filter(Boolean).join('\n\n');

  // One search-backed option query per target, shared by every control that
  // picks from it. `ids` names the values this record already holds — its own
  // FKs plus its child rows' — so the server returns them however they sort.
  const optionTargets = [
    ...new Set([...relationFields.map((nf) => nf.relation as string), ...childRelationTargets]),
  ].sort();
  const optionHookLines = optionTargets.flatMap((target) => {
    const stem = lowerFirst(target);
    const held = [
      ...formFields
        .filter((nf) => nf.type === 'relation' && nf.relation === target)
        .map((nf) => `${entityVar}?.${dataFieldKey(nf)}`),
      ...children.flatMap((c) => {
        const childEntity = def.entities.find((e) => e.model === c.entity) as EntityDef;
        return normalizeEntityFields(childEntity, labels)
          .filter((nf) => nf.type === 'relation' && nf.relation === target && nf.name !== c.via)
          .map((nf) => `...(${entityVar}?.${c.as} ?? []).map((r) => r.${dataFieldKey(nf)})`);
      }),
    ];
    return [
      `  const [${stem}Query, set${target}Query] = useState('');`,
      `  const { data: ${stem}Options = [], isFetching: ${stem}Loading } = use${target}Options(`,
      `    useDebounced(${stem}Query, 250),`,
      `    [${held.join(', ')}].filter(Boolean).join(','),`,
      `  );`,
    ];
  });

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

  // The rows the record already has. Without this the array starts empty and
  // a save would REPLACE every stored line with nothing — the parent's write
  // is replace-all, so the form must be shown what it is about to replace.
  for (const c of children) {
    const childEntity = def.entities.find((e) => e.model === c.entity) as EntityDef;
    const cf = normalizeEntityFields(childEntity, resolveRelationLabels(def));
    const cByName = new Map(cf.map((nf) => [nf.name, nf]));
    const computedSet = new Set(childEntity.computed ?? []);
    const rowFields = (childEntity.ui?.form ?? [])
      .map((n) => cByName.get(n))
      .filter((nf): nf is NormalizedField => !!nf && nf.name !== c.via && !computedSet.has(nf.name));
    const picks = rowFields.map((nf) => `${dataFieldKey(nf)}: row.${dataFieldKey(nf)}`).join(', ');
    toFormLines.push(`    ${c.as}: (${entityVar}?.${c.as} ?? []).map((row) => ({ ${picks} })),`);
  }

  const reactImports = [...(hasFormVariants ? ['useMemo'] : []), ...(usesCombobox ? ['useState'] : [])];
  const importLines: string[] = [
    `'use client';`,
    ``,
    ...(reactImports.length > 0 ? [`import { ${reactImports.join(', ')} } from 'react';`] : []),
    `import { useForm } from 'react-hook-form';`,
    `import { zodResolver } from '@hookform/resolvers/zod';`,
    `import {\n  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,\n} from '@/components/ui/dialog';`,
    `import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';`,
    `import { Button } from '@/components/ui/button';`,
  ];
  if (hasFormVariants) importLines.push(`import { useAuthStore } from '@/lib/stores';`);
  if (usesInput) importLines.push(`import { Input } from '@/components/ui/input';`);
  if (usesTextarea) importLines.push(`import { Textarea } from '@/components/ui/textarea';`);
  if (usesSwitch) importLines.push(`import { Switch } from '@/components/ui/switch';`);
  if (usesSelect) {
    importLines.push(
      `import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';`,
    );
  }
  if (usesCombobox) {
    importLines.push(`import { Combobox } from '@/components/ui/combobox';`);
    importLines.push(`import { useDebounced } from '@/lib/use-debounced';`);
  }
  if (usesMoney) importLines.push(`import { MoneyInput } from '../money';`);
  const uploadControls = [
    ...new Set(
      allFormFields
        .filter((nf) => nf.type === 'image' || nf.type === 'file')
        .map((nf) => (nf.type === 'image' ? 'ImageField' : 'FileField')),
    ),
  ].sort();
  const formLibImports = [...(children.length > 0 ? ['LineItemsField'] : []), ...uploadControls];
  if (formLibImports.length > 0) {
    importLines.push(`import { ${formLibImports.join(', ')} } from '@/components/form';`);
  }
  if (usesCombobox || childRelationTargets.length > 0) {
    const hookNames = [
      ...new Set([
        ...relationFields.map((nf) => `use${nf.relation}Options`),
        ...childRelationTargets.map((t) => `use${t}Options`),
      ]),
    ].sort();
    importLines.push(`import { ${hookNames.join(', ')} } from '../${def.name}.hooks';`);
  }
  importLines.push(`import { ${model}Create } from '../${def.name}.schema';`);
  importLines.push(`import type { ${model}CreateDto, ${model}Dto } from '../${def.name}.schema';`);

  const variantConsts = hasFormVariants
    ? `const NO_ROLES: string[] = [];\n\n` +
      `/** Per-role form fieldsets from the module JSON — first match wins;\n` +
      ` *  DEFAULT_FORM_FIELDS (the def's ui.form) is the fallback. Hidden\n` +
      ` *  fields still submit their toForm defaults. */\n` +
      `const FORM_VARIANTS: { roles: string[]; fields: string[] }[] = [\n` +
      formVariants
        .map(
          (v) =>
            `  { roles: [${v.roles.map((r) => `'${r}'`).join(', ')}], fields: [${(v.form ?? []).filter((n) => !machineWritten.has(n)).map((n) => `'${n}'`).join(', ')}] },`,
        )
        .join('\n') +
      `\n];\n\n` +
      `const DEFAULT_FORM_FIELDS = [${(entity.ui?.form ?? []).filter((n) => !machineWritten.has(n)).map((n) => `'${n}'`).join(', ')}];\n\n`
    : '';

  const variantBody = hasFormVariants
    ? `  const roles = useAuthStore((s) => s.user?.roles ?? NO_ROLES);\n` +
      `  const visibleFields = useMemo(\n` +
      `    () => new Set(FORM_VARIANTS.find((v) => v.roles.some((r) => roles.includes(r)))?.fields ?? DEFAULT_FORM_FIELDS),\n` +
      `    [roles],\n` +
      `  );\n\n`
    : '';

  const contents =
    `${importLines.join('\n')}\n\n` +
    variantConsts +
    `interface ${model}FormProps {\n` +
    `  open: boolean;\n` +
    `  onOpenChange: (open: boolean) => void;\n` +
    `  ${entityVar}?: ${model}Dto | null;\n` +
    `  onSubmit: (data: ${model}CreateDto) => Promise<void>;\n` +
    `}\n\n` +
    `export function ${model}Form({ open, onOpenChange, ${entityVar}, onSubmit }: ${model}FormProps) {\n` +
    variantBody +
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
    `            <div className="grid max-h-[60vh] grid-cols-2 gap-4 overflow-y-auto p-1">\n${allBlocks}\n            </div>\n\n` +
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

  return { path: `web/src/modules/${def.name}/crud/${kebab}-form.tsx`, contents };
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

/** `'public'` -> `true`; a role string -> a runtime intersection test against
 *  the signed-in `roles` var — the single place an `Access` string becomes a
 *  client-side capability expression (UX only; the server guard is the
 *  boundary). */
function capabilityExpr(access: Access): string {
  if (access === 'public') return 'true';
  const allowed = access
    .split('|')
    .map((r) => r.trim())
    .filter(Boolean);
  return `[${allowed.map((r) => `'${r}'`).join(', ')}].some((r) => roles.includes(r))`;
}

/**
 * `useDebounced` — emitted once, module-independent, for the same reason as
 * the API's `common/pagination.ts`: every generated list page imports it.
 *
 * It is NOT added to `@/lib/hooks`'s barrel: that file is chassis, so writing
 * to it would need a codemod and a `project:sync` before any module could
 * build. A standalone module lives at a path the generator owns outright.
 */
function emitUseDebounced(): EmitFile {
  const contents =
    `'use client';\n\n` +
    `import { useEffect, useState } from 'react';\n\n` +
    `/** Trails \`value\` by \`ms\`. Used for the list search box: every keystroke\n` +
    ` *  changes the query key, and an undebounced one would fire a request per\n` +
    ` *  character. */\n` +
    `export function useDebounced<T>(value: T, ms: number): T {\n` +
    `  const [debounced, setDebounced] = useState(value);\n` +
    `  useEffect(() => {\n` +
    `    const timer = setTimeout(() => setDebounced(value), ms);\n` +
    `    return () => clearTimeout(timer);\n` +
    `  }, [value, ms]);\n` +
    `  return debounced;\n` +
    `}\n`;
  return { path: 'web/src/lib/use-debounced.ts', contents, shared: true };
}

function emitList(
  def: ModuleDef,
  entity: EntityDef,
  fields: NormalizedField[],
  hasListVariants = false,
  workflow?: Workflow,
): EmitFile {
  const model = entity.model;
  const listFilters = listFiltersFor(entity, fields, workflow);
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

  // Capability gating needs the signed-in roles; a pure-readonly entity with
  // no list variants renders identically for everyone and skips the store.
  const needsRoles = canCreate || canUpdate || canDelete || hasListVariants;

  const reactImports = ['useMemo', ...(canList ? ['useEffect', 'useState'] : [])].sort();
  const importLines: string[] = [
    `'use client';`,
    ``,
    `import { ${reactImports.join(', ')} } from 'react';`,
    ...(canList ? [`import type { ColumnFiltersState, SortingState } from '@tanstack/react-table';`] : []),
    `import { toast } from 'sonner';`,
    `import { PageHeader${canDelete ? ', ConfirmDialog' : ''} } from '@/components/common';`,
    `import { DataTable } from '@/components/data-table';`,
    `import { Button } from '@/components/ui/button';`,
    `import { useModal${canDelete ? ', useConfirmModal' : ''} } from '@/hooks';`,
    ...(canList ? [`import { useDebounced } from '@/lib/use-debounced';`] : []),
  ];
  if (needsRoles) importLines.push(`import { useAuthStore } from '@/lib/stores';`);
  if (hookImports.length > 0) {
    importLines.push(`import { ${hookImports.join(', ')} } from '../${def.name}.hooks';`);
  }
  importLines.push(`import { get${model}Columns } from './${kebab}.columns';`);
  if (hasForm) importLines.push(`import { ${model}Form } from './${kebab}-form';`);
  const schemaTypeImports = [...(hasForm ? [`${model}CreateDto`] : []), `${model}Dto`];
  importLines.push(`import type { ${schemaTypeImports.join(', ')} } from '../${def.name}.schema';`);

  // Handlers are passed only when the signed-in role may perform the op —
  // an absent handler hides that row-menu item (see get<Model>Columns).
  const columnsArgEntries = [
    ...(canUpdate ? ['onEdit: canUpdate ? formModal.openEdit : undefined'] : []),
    ...(canDelete ? ['onDelete: canDelete ? deleteModal.open : undefined'] : []),
    ...(hasListVariants ? ['roles'] : []),
  ];
  const columnsCallArgs = columnsArgEntries.length ? `{ ${columnsArgEntries.join(', ')} }` : '';
  const columnsDeps = [
    ...(canUpdate ? ['canUpdate', 'formModal.openEdit'] : []),
    ...(canDelete ? ['canDelete', 'deleteModal.open'] : []),
    ...(hasListVariants ? ['roles'] : []),
  ];

  const body: string[] = [];
  if (needsRoles) {
    body.push(`const NO_ROLES: string[] = [];`);
    body.push('');
  }
  body.push(`export function ${model}List() {`);
  if (needsRoles) body.push(`  const roles = useAuthStore((s) => s.user?.roles ?? NO_ROLES);`);
  if (canCreate) body.push(`  const canCreate = ${capabilityExpr(entity.api!.create as Access)};`);
  if (canUpdate) body.push(`  const canUpdate = ${capabilityExpr(entity.api!.update as Access)};`);
  if (canDelete) body.push(`  const canDelete = ${capabilityExpr(entity.api!.delete as Access)};`);
  if (canList) {
    // Server-driven table. `DataTable` already declares every controlled prop
    // and flips to manualPagination/Sorting/Filtering on their presence — the
    // component needs no change, only state to drive it.
    body.push(`  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });`);
    body.push(`  const [sorting, setSorting] = useState<SortingState>([]);`);
    body.push(`  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);`);
    body.push(`  const [globalFilter, setGlobalFilter] = useState('');`);
    body.push(`  const q = useDebounced(globalFilter, 300);`);
    body.push('');
    // Needed by the `state` column too, not just the derived facets: a
    // workflow subject with no enum/boolean column in `ui.list` still renders
    // a faceted state filter, and would otherwise call an undefined helper.
    if (listFilters.facets?.length || listFilters.states) {
      body.push(
        `  // A faceted filter's value is a string[]; the API takes it comma-joined.\n` +
          `  const facet = (id: string) => {\n` +
          `    const v = columnFilters.find((f) => f.id === id)?.value;\n` +
          `    return Array.isArray(v) && v.length > 0 ? v.join(',') : undefined;\n` +
          `  };`,
      );
    }
    const listParams = [
      `page: pagination.pageIndex + 1`,
      `limit: pagination.pageSize`,
      ...(listFilters.search?.length ? [`q: q || undefined`] : []),
      ...(listFilters.sortable?.length
        ? [`sort: sorting[0] ? \`\${sorting[0].id}:\${sorting[0].desc ? 'desc' : 'asc'}\` : undefined`]
        : []),
      ...(listFilters.states ? [`state: facet('state')`] : []),
      ...(listFilters.facets ?? []).map((f) => `${f.field}: facet('${f.field}')`),
    ];
    body.push(`  const { data: page, isLoading } = use${model}List({\n    ${listParams.join(',\n    ')},\n  });`);
    body.push(`  const rows = useMemo(() => page?.data ?? [], [page]);`);
    body.push('');
    body.push(
      `  // Narrowing while on page 3 would otherwise ask the server for page 3 of\n` +
        `  // a one-page result and render nothing.\n` +
        `  useEffect(() => {\n` +
        `    setPagination((p) => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));\n` +
        `  }, [q, sorting, columnFilters]);`,
    );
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
  if (canCreate) {
    body.push(`        actions={canCreate ? <Button onClick={formModal.openCreate}>Add ${displayNoun}</Button> : undefined}`);
  }
  body.push(`      />`);
  body.push('');
  body.push(`      <div className="space-y-6 p-6">`);
  // A filterable column carries its own options in `meta.filterOptions` (see
  // `withFilterFn`) and `DataTableColumnHeader` renders the control; what is
  // wired here is where the chosen value GOES — to the server, not to a
  // client-side pass over the current page.
  if (canList) {
    body.push(`        <DataTable`);
    body.push(`          columns={columns}`);
    body.push(`          data={rows}`);
    body.push(`          loading={isLoading}`);
    body.push(`          searchPlaceholder="Search ${pluralNoun}…"`);
    body.push(`          pagination={pagination}`);
    body.push(`          onPaginationChange={setPagination}`);
    body.push(`          pageCount={page?.pagination.totalPages ?? 0}`);
    body.push(`          sorting={sorting}`);
    body.push(`          onSortingChange={setSorting}`);
    body.push(`          columnFilters={columnFilters}`);
    body.push(`          onColumnFiltersChange={setColumnFilters}`);
    body.push(`          globalFilter={globalFilter}`);
    body.push(`          onGlobalFilterChange={setGlobalFilter}`);
    body.push(`        />`);
  } else {
    body.push(
      `        <DataTable columns={columns} data={rows} loading={isLoading} searchPlaceholder="Search ${pluralNoun}…" />`,
    );
  }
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
  return { path: `web/src/modules/${def.name}/crud/${kebab}-list.tsx`, contents };
}

// ---------------------------------------------------------------------------
// Workflow web surface — per workflow: the machine const (web copy of the
// same JSON the API embeds), the per-row actions menu (legal transitions
// only), and the transition/history dialogs (spec:
// 2026-07-30-workflow-codegen-design.md, "Generated surface").
// ---------------------------------------------------------------------------

/** Renders the machine object literal — identical algorithm to
 *  `emit/api.ts`'s copy (per-file helper convention), so the two embedded
 *  machines can never disagree about the same workflow. */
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

function emitWorkflowMachineWeb(def: ModuleDef, wf: Workflow): EmitFile {
  const wfPascal = pascalCase(wf.name);
  const machineVar = `${wf.name}Machine`;
  const actionLabels = wf.transitions.map((t) => `${t.action}: '${label(t.action)}'`).join(', ');

  const contents =
    `/** Web copy of the ${wf.name} machine — generated from the same\n` +
    ` *  template/modules/${def.name}.workflow.json as the API's embedded copy,\n` +
    ` *  so the two can never drift. */\n` +
    `export const ${machineVar} = ${renderMachineLiteral(wf)} as const;\n\n` +
    `export type ${wfPascal}State = (typeof ${machineVar}.states)[number];\n` +
    `export type ${wfPascal}Action = (typeof ${machineVar}.transitions)[number]['action'];\n\n` +
    `/** Action -> menu/dialog label, precomputed at generation time. */\n` +
    `export const ${wf.name}ActionLabels: Record<${wfPascal}Action, string> = { ${actionLabels} };\n\n` +
    `/** One row of GET .../:id/history. */\n` +
    `export interface ${wfPascal}HistoryEntry {\n` +
    `  id: string;\n` +
    `  from: ${wfPascal}State;\n` +
    `  to: ${wfPascal}State;\n` +
    `  action: string;\n` +
    `  actorId: string;\n` +
    `  note: string | null;\n` +
    `  createdAt: string;\n` +
    `}\n`;

  return { path: `web/src/modules/${def.name}/workflows/${kebabCase(wfPascal)}.machine.ts`, contents };
}

function emitWorkflowActions(def: ModuleDef, wf: Workflow): EmitFile {
  const wfPascal = pascalCase(wf.name);
  const wfKebab = kebabCase(wfPascal);
  const machineVar = `${wf.name}Machine`;
  const subjectDto = `${wf.subject}Dto`;

  const contents =
    `'use client';\n\n` +
    `import { useState } from 'react';\n` +
    `import { MoreHorizontal } from 'lucide-react';\n` +
    `import { Button } from '@/components/ui/button';\n` +
    `import {\n` +
    `  DropdownMenu,\n` +
    `  DropdownMenuContent,\n` +
    `  DropdownMenuItem,\n` +
    `  DropdownMenuSeparator,\n` +
    `  DropdownMenuTrigger,\n` +
    `} from '@/components/ui/dropdown-menu';\n` +
    `import { useAuthStore } from '@/lib/stores';\n` +
    `import { ${wf.name}ActionLabels, ${machineVar} } from './${wfKebab}.machine';\n` +
    `import type { ${wfPascal}Action, ${wfPascal}State } from './${wfKebab}.machine';\n` +
    `import { ${wfPascal}HistoryDialog } from './${wfKebab}-history-dialog';\n` +
    `import { ${wfPascal}TransitionDialog } from './${wfKebab}-transition-dialog';\n` +
    `import type { ${subjectDto} } from '../${def.name}.schema';\n\n` +
    `const NO_ROLES: string[] = [];\n\n` +
    `interface PendingTransition {\n` +
    `  action: ${wfPascal}Action;\n` +
    `  to: ${wfPascal}State;\n` +
    `}\n\n` +
    `/** Per-row workflow menu: only the transitions legal for this row's state\n` +
    ` *  and the signed-in user's roles. Cosmetic filtering — the API re-checks\n` +
    ` *  state (409) and role (403) on apply. */\n` +
    `export function ${wfPascal}RowActions({ row }: { row: ${subjectDto} }) {\n` +
    `  const roles = useAuthStore((s) => s.user?.roles ?? NO_ROLES);\n` +
    `  const [pending, setPending] = useState<PendingTransition | null>(null);\n` +
    `  const [historyOpen, setHistoryOpen] = useState(false);\n\n` +
    `  const legal = ${machineVar}.transitions.filter(\n` +
    `    (t) => (t.from as readonly string[]).includes(row.state) && t.roles.some((r) => roles.includes(r)),\n` +
    `  );\n\n` +
    `  return (\n` +
    `    <>\n` +
    `      <DropdownMenu>\n` +
    `        <DropdownMenuTrigger asChild>\n` +
    `          <Button variant="ghost" size="icon" className="h-8 w-8">\n` +
    `            <MoreHorizontal className="h-4 w-4" />\n` +
    `            <span className="sr-only">Open workflow menu</span>\n` +
    `          </Button>\n` +
    `        </DropdownMenuTrigger>\n` +
    `        <DropdownMenuContent align="end">\n` +
    `          {legal.map((t) => (\n` +
    `            <DropdownMenuItem key={t.action} onClick={() => setPending({ action: t.action, to: t.to })}>\n` +
    `              {${wf.name}ActionLabels[t.action]}\n` +
    `            </DropdownMenuItem>\n` +
    `          ))}\n` +
    `          {legal.length > 0 && <DropdownMenuSeparator />}\n` +
    `          <DropdownMenuItem onClick={() => setHistoryOpen(true)}>History</DropdownMenuItem>\n` +
    `        </DropdownMenuContent>\n` +
    `      </DropdownMenu>\n\n` +
    `      {pending && (\n` +
    `        <${wfPascal}TransitionDialog\n` +
    `          row={row}\n` +
    `          action={pending.action}\n` +
    `          to={pending.to}\n` +
    `          open\n` +
    `          onOpenChange={(o) => !o && setPending(null)}\n` +
    `        />\n` +
    `      )}\n` +
    `      {historyOpen && (\n` +
    `        <${wfPascal}HistoryDialog row={row} open onOpenChange={(o) => !o && setHistoryOpen(false)} />\n` +
    `      )}\n` +
    `    </>\n` +
    `  );\n` +
    `}\n`;

  return { path: `web/src/modules/${def.name}/workflows/${wfKebab}-actions.tsx`, contents };
}

/**
 * `<wf>-transition-dialog.tsx` — the form a transition needs, derived from its
 * own `pre` rules.
 *
 * This used to be a fixed `<Textarea placeholder="Note (optional)…">` for every
 * action, which was wrong in two directions at once: a `pre.requireNote`
 * transition labelled its MANDATORY note "optional" and 400'd, and a
 * `pre.requireFields` transition offered no way at all to supply what it
 * demanded — the API rejected it and the dialog had no control to fix it with.
 *
 * So the fieldset is read off the workflow JSON: `requireFields` becomes real
 * controls (relations included — uber's `accept` picks a driver right here),
 * `requireNote` marks the note required and carries its authored message, and
 * `range` puts min/max on the input. One component serves every action, so the
 * union of all fields is rendered and `ACTION_FIELDS` decides what shows.
 */
function emitWorkflowTransitionDialog(def: ModuleDef, wf: Workflow, subjectFields: NormalizedField[]): EmitFile {
  const wfPascal = pascalCase(wf.name);
  const wfKebab = kebabCase(wfPascal);
  const subjectDto = `${wf.subject}Dto`;
  const subjectVar = 'row';
  const displayNoun = label(wf.subject).toLowerCase();

  // The union of every transition's fields, in subject-field order so the
  // dialog's layout is stable across actions.
  const byAction = new Map(wf.transitions.map((t) => [t.action, transitionFormFields(t, subjectFields)]));
  const unionNames = new Set([...byAction.values()].flat().map((nf) => nf.name));
  const union = subjectFields.filter((nf) => unionNames.has(nf.name));
  const relations = union.filter((nf) => nf.type === 'relation' && nf.relation);
  const hasFields = union.length > 0;
  const noteMessages = new Map(
    wf.transitions
      .filter((t) => t.pre?.requireNote !== undefined)
      .map((t) => [t.action, t.pre?.requireNote === true ? 'A note is required' : String(t.pre?.requireNote)]),
  );
  const hasRequiredNote = noteMessages.size > 0;

  // `fields.*` — everything optional in the base shape; the action decides what
  // is actually required (superRefine below), because one schema serves all.
  const fieldLines = union.map((nf) => `  ${writeZodLine({ ...nf, optional: true })},`);

  // Keyed by the DATA key, not the field name: a relation is authored as
  // `driver` but its value — in the zod object, the form path and the request
  // body — is `driverId`. Keying by the authored name looked up a key that was
  // never there, so every relation field failed "Required" forever.
  const actionFields = wf.transitions
    .map((t) => `  ${t.action}: [${(byAction.get(t.action) ?? []).map((nf) => `'${dataFieldKey(nf)}'`).join(', ')}],`)
    .join('\n');
  const noteRules = wf.transitions
    .map((t) => `  ${t.action}: ${noteMessages.has(t.action) ? JSON.stringify(noteMessages.get(t.action)) : 'null'},`)
    .join('\n');

  const rangeLines = wf.transitions.flatMap((t) =>
    (byAction.get(t.action) ?? []).flatMap((nf) => {
      const r = transitionFieldRange(t, nf.name);
      if (!r) return [];
      const bounds = [r.min !== undefined ? `min: ${r.min}` : '', r.max !== undefined ? `max: ${r.max}` : '']
        .filter(Boolean)
        .join(', ');
      return [`  '${t.action}.${dataFieldKey(nf)}': { ${bounds} },`];
    }),
  );

  const optionLines = relations.flatMap((nf) => {
    const target = nf.relation as string;
    const stem = lowerFirst(target);
    return [
      `  const [${stem}Query, set${target}Query] = useState('');`,
      `  const { data: ${stem}Options = [], isFetching: ${stem}Loading } = use${target}Options(`,
      `    useDebounced(${stem}Query, 250),`,
      `    ${subjectVar}.${dataFieldKey(nf)} ?? '',`,
      `  );`,
    ];
  });

  const controls = union.map((nf) => {
    const block = renderFormFieldBlock(nf, {
      namePrefix: 'fields.',
      // Required by the TRANSITION, whatever the column allows: `contents` is
      // `text?` on the model and still mandatory to return a review.
      required: true,
      fallbackExpr: relationFallbackExpr(nf, subjectVar),
      // Per-ACTION, not per-field: the same column can carry different bounds
      // under two transitions, so the lookup happens at render time.
      rangeExpr: rangeLines.length > 0 ? 'RANGES[`${action}.' + dataFieldKey(nf) + '`]' : undefined,
    });
    return `            {ACTION_FIELDS[action].includes('${dataFieldKey(nf)}') && (\n${block}\n            )}`;
  });

  const controlImports = new Set<string>();
  if (union.some((nf) => (['string', 'int', 'money', 'date', 'datetime', 'time'] as const).includes(nf.type as never))) {
    controlImports.add(`import { Input } from '@/components/ui/input';`);
  }
  if (union.some((nf) => nf.type === 'text')) controlImports.add(`import { Textarea } from '@/components/ui/textarea';`);
  if (union.some((nf) => nf.type === 'boolean')) controlImports.add(`import { Switch } from '@/components/ui/switch';`);
  if (union.some((nf) => nf.type === 'enum')) {
    controlImports.add(
      `import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';`,
    );
  }
  if (union.some((nf) => nf.type === 'money')) controlImports.add(`import { MoneyInput } from '../money';`);
  if (union.some((nf) => nf.type === 'image' || nf.type === 'file')) {
    const names = [...new Set(union.filter((nf) => nf.type === 'image' || nf.type === 'file').map((nf) => (nf.type === 'image' ? 'ImageField' : 'FileField')))].sort();
    controlImports.add(`import { ${names.join(', ')} } from '@/components/form';`);
  }
  if (relations.length > 0) {
    controlImports.add(`import { Combobox } from '@/components/ui/combobox';`);
    controlImports.add(`import { useDebounced } from '@/lib/use-debounced';`);
  }

  const hookImports = [
    `use${wfPascal}Transition`,
    ...relations.map((nf) => `use${nf.relation}Options`),
  ].sort();

  const contents =
    `'use client';\n\n` +
    `import { useMemo, useState } from 'react';\n` +
    `import { useForm } from 'react-hook-form';\n` +
    `import { zodResolver } from '@hookform/resolvers/zod';\n` +
    `import { z } from 'zod';\n` +
    `import { toast } from 'sonner';\n` +
    `import { showErrorToast } from '@/lib/api-error';\n` +
    `import { Button } from '@/components/ui/button';\n` +
    `import {\n  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,\n} from '@/components/ui/dialog';\n` +
    `import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';\n` +
    `import { Textarea } from '@/components/ui/textarea';\n` +
    [...controlImports].filter((l) => !l.includes('ui/textarea')).sort().join('\n') +
    ([...controlImports].some((l) => !l.includes('ui/textarea')) ? '\n' : '') +
    `import { ${hookImports.join(', ')} } from '../${def.name}.hooks';\n` +
    `import { ${wf.name}ActionLabels } from './${wfKebab}.machine';\n` +
    `import type { ${wfPascal}Action, ${wfPascal}State } from './${wfKebab}.machine';\n` +
    `import type { ${subjectDto} } from '../${def.name}.schema';\n\n` +
    `/** What each action collects — compiled from its \`pre.requireFields\`. */\n` +
    `const ACTION_FIELDS: Record<${wfPascal}Action, string[]> = {\n${actionFields}\n};\n\n` +
    `/** Actions whose note is MANDATORY, with the message the API would throw —\n` +
    ` *  said here instead, before the round trip. \`null\` means optional. */\n` +
    `const NOTE_REQUIRED: Record<${wfPascal}Action, string | null> = {\n${noteRules}\n};\n\n` +
    (rangeLines.length > 0
      ? `/** \`pre.range\` bounds, keyed \`action.field\`. */\n` +
        `const RANGES: Record<string, { min?: number; max?: number }> = {\n${rangeLines.join('\n')}\n};\n\n`
      : '') +
    `const TransitionForm = z.object({\n` +
    `  note: z.string().nullish(),\n` +
    (hasFields ? `  fields: z.object({\n${fieldLines.map((l) => `  ${l}`).join('\n')}\n  }),\n` : '') +
    `});\n` +
    `type TransitionFormValues = z.infer<typeof TransitionForm>;\n\n` +
    `interface ${wfPascal}TransitionDialogProps {\n` +
    `  ${subjectVar}: ${subjectDto};\n` +
    `  action: ${wfPascal}Action;\n` +
    `  to: ${wfPascal}State;\n` +
    `  open: boolean;\n` +
    `  onOpenChange: (open: boolean) => void;\n` +
    `}\n\n` +
    `export function ${wfPascal}TransitionDialog({ ${subjectVar}, action, to, open, onOpenChange }: ${wfPascal}TransitionDialogProps) {\n` +
    `  const transition = use${wfPascal}Transition();\n` +
    (optionLines.length > 0 ? `${optionLines.join('\n')}\n` : '') +
    `\n` +
    `  // One schema serves every action, so what is REQUIRED is decided per\n` +
    `  // action here — the same conditions the API's pre-rules enforce.\n` +
    `  const schema = useMemo(\n` +
    `    () =>\n` +
    `      TransitionForm.superRefine((v, ctx) => {\n` +
    (hasRequiredNote
      ? `        const noteMessage = NOTE_REQUIRED[action];\n` +
        `        if (noteMessage && !v.note?.trim()) {\n` +
        `          ctx.addIssue({ code: 'custom', path: ['note'], message: noteMessage });\n` +
        `        }\n`
      : '') +
    (hasFields
      ? `        for (const name of ACTION_FIELDS[action]) {\n` +
        `          const value = (v.fields as Record<string, unknown>)[name];\n` +
        `          if (value === undefined || value === null || value === '') {\n` +
        `            ctx.addIssue({ code: 'custom', path: ['fields', name], message: 'Required' });\n` +
        `          }\n` +
        `        }\n`
      : '') +
    `      }),\n` +
    `    [action],\n` +
    `  );\n\n` +
    `  const form = useForm<TransitionFormValues>({\n` +
    `    resolver: zodResolver(schema),\n` +
    `    defaultValues: toForm(${subjectVar}),\n` +
    `  });\n\n` +
    `  const submit = async (values: TransitionFormValues) => {\n` +
    `    try {\n` +
    (hasFields
      ? `      // Only the fields THIS action declared — the API's per-action body\n` +
        `      // schema rejects anything else, and it is the allowlist.\n` +
        `      const all = (values.fields ?? {}) as Record<string, unknown>;\n` +
        `      const fields = Object.fromEntries(ACTION_FIELDS[action].map((n) => [n, all[n]]));\n`
      : '') +
    `      await transition.mutateAsync({\n` +
    `        id: ${subjectVar}.id,\n` +
    `        action,\n` +
    `        note: values.note?.trim() || null,\n` +
    (hasFields ? `        ...(ACTION_FIELDS[action].length > 0 && { fields }),\n` : '') +
    `      });\n` +
    '      toast.success(`${' +
    wf.name +
    'ActionLabels[action]} applied`);\n' +
    `      onOpenChange(false);\n` +
    `    } catch (e) {\n` +
    `      // The server's own reason, not a generic one: a guard's refusal is the\n` +
    `      // only explanation of why this transition is illegal right now, and the\n` +
    `      // apiClient rejects with the parsed body rather than an Error — which is\n` +
    `      // exactly the shape showErrorToast knows how to read.\n` +
    `      showErrorToast(e, 'Could not apply this transition');\n` +
    `    }\n` +
    `  };\n\n` +
    `  return (\n` +
    `    <Dialog open={open} onOpenChange={onOpenChange}>\n` +
    `      <DialogContent className="sm:max-w-[480px]">\n` +
    `        <DialogHeader>\n` +
    `          <DialogTitle>{${wf.name}ActionLabels[action]} ${displayNoun}</DialogTitle>\n` +
    `          <DialogDescription>\n` +
    `            {${subjectVar}.state} → {to}\n` +
    `          </DialogDescription>\n` +
    `        </DialogHeader>\n\n` +
    `        <Form {...form}>\n` +
    `          <form onSubmit={form.handleSubmit(submit)}>\n` +
    `            <div className="grid grid-cols-2 gap-4 p-1">\n` +
    (controls.length > 0 ? `${controls.join('\n\n')}\n\n` : '') +
    `              <FormField control={form.control} name="note" render={({ field }) => (\n` +
    `                <FormItem className="col-span-2">\n` +
    `                  <FormLabel>\n` +
    `                    Note{NOTE_REQUIRED[action] && <span className="text-destructive ml-1">*</span>}\n` +
    `                  </FormLabel>\n` +
    `                  <FormControl>\n` +
    `                    <Textarea\n` +
    `                      {...field}\n` +
    `                      value={field.value ?? ''}\n` +
    `                      placeholder={NOTE_REQUIRED[action] ?? 'Note (optional)…'}\n` +
    `                    />\n` +
    `                  </FormControl>\n` +
    `                  <FormMessage />\n` +
    `                </FormItem>\n` +
    `              )} />\n` +
    `            </div>\n\n` +
    `            <DialogFooter className="mt-4">\n` +
    `              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>\n` +
    `              <Button type="submit" disabled={transition.isPending}>\n` +
    `                {transition.isPending ? 'Applying…' : ${wf.name}ActionLabels[action]}\n` +
    `              </Button>\n` +
    `            </DialogFooter>\n` +
    `          </form>\n` +
    `        </Form>\n` +
    `      </DialogContent>\n` +
    `    </Dialog>\n` +
    `  );\n` +
    `}\n\n` +
    `/** Prefilled from the row: a transition that asks for a value the record\n` +
    ` *  already carries should show it, not blank it. */\n` +
    `function toForm(${subjectVar}: ${subjectDto}): TransitionFormValues {\n` +
    `  return {\n` +
    `    note: '',\n` +
    (hasFields ? `    fields: {\n${union.map((nf) => `      ${transitionPrefillLine(nf, subjectVar)}`).join('\n')}\n    },\n` : '') +
    `  };\n` +
    `}\n`;

  return { path: `web/src/modules/${def.name}/workflows/${wfKebab}-transition-dialog.tsx`, contents };
}

/** One `toForm` line for a transition field — same date/time slicing the
 *  entity form's own `toForm` does, since both feed native inputs. */
function transitionPrefillLine(nf: NormalizedField, rowVar: string): string {
  const key = dataFieldKey(nf);
  if (nf.type === 'date' || nf.type === 'datetime') {
    return `${key}: ${rowVar}.${key} ? new Date(${rowVar}.${key}).toISOString().slice(0, 10) : '',`;
  }
  if (nf.type === 'time') {
    return `${key}: ${rowVar}.${key} ? new Date(${rowVar}.${key}).toISOString().slice(11, 16) : '',`;
  }
  return `${key}: ${rowVar}.${key} ?? ${defaultLiteral(nf)},`;
}

function emitWorkflowHistoryDialog(def: ModuleDef, wf: Workflow): EmitFile {
  const wfPascal = pascalCase(wf.name);
  const wfKebab = kebabCase(wfPascal);
  const subjectDto = `${wf.subject}Dto`;
  const displayNoun = label(wf.subject).toLowerCase();

  const contents =
    `'use client';\n\n` +
    `import { Badge } from '@/components/ui/badge';\n` +
    `import {\n  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,\n} from '@/components/ui/dialog';\n` +
    `import { ScrollArea } from '@/components/ui/scroll-area';\n` +
    `import { use${wfPascal}History } from '../${def.name}.hooks';\n` +
    `import type { ${subjectDto} } from '../${def.name}.schema';\n\n` +
    `interface ${wfPascal}HistoryDialogProps {\n` +
    `  row: ${subjectDto};\n` +
    `  open: boolean;\n` +
    `  onOpenChange: (open: boolean) => void;\n` +
    `}\n\n` +
    `export function ${wfPascal}HistoryDialog({ row, open, onOpenChange }: ${wfPascal}HistoryDialogProps) {\n` +
    `  const { data: entries = [], isLoading } = use${wfPascal}History(row.id, open);\n\n` +
    `  return (\n` +
    `    <Dialog open={open} onOpenChange={onOpenChange}>\n` +
    `      <DialogContent className="sm:max-w-[560px]">\n` +
    `        <DialogHeader>\n` +
    `          <DialogTitle>Transition history</DialogTitle>\n` +
    `          <DialogDescription>Every ${wf.name} transition applied to this ${displayNoun}.</DialogDescription>\n` +
    `        </DialogHeader>\n\n` +
    `        <ScrollArea className="max-h-[60vh]">\n` +
    `          <div className="space-y-3 p-1">\n` +
    `            {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}\n` +
    `            {!isLoading && entries.length === 0 && (\n` +
    `              <p className="text-sm text-muted-foreground">No transitions yet.</p>\n` +
    `            )}\n` +
    `            {entries.map((entry) => (\n` +
    `              <div key={entry.id} className="rounded-md border p-3">\n` +
    `                <div className="flex items-center justify-between gap-2">\n` +
    `                  <div className="flex items-center gap-2 text-sm">\n` +
    `                    <Badge variant="outline">{entry.from}</Badge>\n` +
    `                    <span className="text-muted-foreground">→</span>\n` +
    `                    <Badge variant="outline">{entry.to}</Badge>\n` +
    `                  </div>\n` +
    `                  <span className="text-xs text-muted-foreground">{new Date(entry.createdAt).toLocaleString()}</span>\n` +
    `                </div>\n` +
    `                {entry.note && <p className="mt-2 text-sm text-muted-foreground">{entry.note}</p>}\n` +
    `                {/* actorId raw — no user join, same stance as the audit columns */}\n` +
    `                <p className="mt-1 font-mono text-xs text-muted-foreground">{entry.actorId}</p>\n` +
    `              </div>\n` +
    `            ))}\n` +
    `          </div>\n` +
    `        </ScrollArea>\n` +
    `      </DialogContent>\n` +
    `    </Dialog>\n` +
    `  );\n` +
    `}\n`;

  return { path: `web/src/modules/${def.name}/workflows/${wfKebab}-history-dialog.tsx`, contents };
}

// ---------------------------------------------------------------------------
// Workflow diagram — ONE shared viewer component (`shared: true`, identical
// bytes for every def, like api's pagination.ts) + a thin per-workflow route
// wrapper feeding it the generated machine const. The viewer lifts the
// template ERD showcase's pattern (template/web/src/app/template/apps/erd/):
// ReactFlow canvas + ELK layered layout + theme colorMode + inspector Sheet —
// reduced to state pills, labeled transition edges, and a per-transition
// inspector showing the guard/effect NL contract and where its stub lives.
// ---------------------------------------------------------------------------

function emitWorkflowDiagramShared(): EmitFile {
  const contents = `'use client';

import '@xyflow/react/dist/style.css';

import * as React from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  getSmoothStepPath,
  Handle,
  MarkerType,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '@xyflow/react';
import ELK from 'elkjs/lib/elk.bundled.js';
import { Loader2, Maximize2, ShieldCheck, Zap } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useMounted } from '@/lib/hooks';
import { cn } from '@/lib/utils';

/** The shape every generated \`<workflow>.machine.ts\` const conforms to. */
export interface WorkflowTransition {
  action: string;
  from: readonly string[];
  to: string;
  roles: readonly string[];
  /** Plain-English summary of the transition's COMPILED rule keys, phrased by
   *  the generator so this view can never disagree with what rules.ts does. */
  rules?: readonly string[];
  guard?: string;
  effect?: string;
}

export interface WorkflowMachine {
  name: string;
  subject: string;
  initial: string;
  states: readonly string[];
  final: readonly string[];
  transitions: readonly WorkflowTransition[];
}

// Same soft-token cycle as the generated enum badge columns, keyed by state
// index — the list badge and the diagram pill agree on color by construction.
const STATE_COLORS = [
  'bg-primary-soft text-primary',
  'bg-info-soft text-info',
  'bg-success-soft text-success',
  'bg-warning-soft text-warning',
  'bg-danger-soft text-danger',
];

/** Role dot colors — assigned to the machine's roles in sorted order, so the
 *  same role gets the same dot on every edge chip, the legend, and the lens. */
const ROLE_COLORS = ['bg-primary', 'bg-info', 'bg-success', 'bg-warning', 'bg-danger'];

function titleCase(camel: string): string {
  const spaced = camel.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function kebabCase(camelOrPascal: string): string {
  return camelOrPascal.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function stubName(kind: 'guard' | 'effect', action: string): string {
  return kind + action.charAt(0).toUpperCase() + action.slice(1);
}

// --- nodes ------------------------------------------------------------------

interface StateNodeData extends Record<string, unknown> {
  state: string;
  colorClass: string;
  isInitial: boolean;
  isFinal: boolean;
  /** Live record count for this state (absent until the counts query lands). */
  count?: number;
  dimmed?: boolean;
  focused?: boolean;
}

type StateNodeType = Node<StateNodeData, 'state'>;

function StateNode({ data }: NodeProps<StateNodeType>) {
  return (
    <div
      className={cn(
        'relative flex h-10 w-full items-center justify-center rounded-full border px-4 font-mono text-xs font-semibold shadow-[var(--shadow-sm)] transition-opacity',
        data.colorClass,
        data.isInitial ? 'border-primary' : 'border-transparent',
        data.isFinal && 'border-current border-dashed',
        data.focused && 'ring-2 ring-primary/40',
        data.dimmed && 'opacity-20',
      )}
    >
      {data.state}
      {data.count !== undefined && (
        <span className="absolute -right-2 -top-2 rounded-full border border-border bg-card px-1.5 font-mono text-[10px] leading-4 text-muted-foreground shadow-[var(--shadow-sm)]">
          {data.count}
        </span>
      )}
      <Handle type="target" position={Position.Top} className="!h-2 !w-2 !border-0 !bg-transparent" />
      <Handle type="source" position={Position.Bottom} className="!h-2 !w-2 !border-0 !bg-transparent" />
    </div>
  );
}

// --- edges ------------------------------------------------------------------

interface TransitionEdgeData extends Record<string, unknown> {
  action: string;
  hasGuard: boolean;
  hasEffect: boolean;
  /** One resolved ROLE_COLORS class per allowed role, in sorted-role order. */
  roleDots: string[];
  dimmed: boolean;
  selected: boolean;
  onSelect: () => void;
}

function TransitionEdge({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd }: EdgeProps) {
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });
  const d = data as TransitionEdgeData;
  const color = d.selected ? 'var(--primary)' : 'var(--border-strong)';

  return (
    <>
      <g opacity={d.dimmed ? 0.15 : 1} style={{ transition: 'opacity .16s ease' }}>
        <path
          className="react-flow__edge-path"
          d={path}
          fill="none"
          stroke={color}
          strokeWidth={d.selected ? 2 : 1.5}
          markerEnd={markerEnd}
        />
      </g>
      <EdgeLabelRenderer>
        <button
          type="button"
          onClick={d.onSelect}
          className={cn(
            'pointer-events-auto absolute inline-flex items-center gap-1.5 rounded-md border bg-card px-2 py-0.5 font-mono text-[10px] shadow-[var(--shadow-sm)] transition-all',
            d.selected ? 'border-primary text-primary' : 'border-border text-muted-foreground hover:text-foreground',
            d.dimmed && 'opacity-30',
          )}
          style={{ transform: \`translate(-50%, -50%) translate(\${labelX}px, \${labelY}px)\` }}
        >
          {d.action}
          {d.hasGuard && <ShieldCheck className="h-3 w-3 text-warning" />}
          {d.hasEffect && <Zap className="h-3 w-3 text-info" />}
          {d.roleDots.length > 0 && (
            <span className="inline-flex items-center gap-0.5">
              {d.roleDots.map((dot, i) => (
                <span key={i} className={cn('h-1.5 w-1.5 rounded-full', dot)} />
              ))}
            </span>
          )}
        </button>
      </EdgeLabelRenderer>
    </>
  );
}

// --- layout -----------------------------------------------------------------

const elk = new ELK();

const LAYOUT_OPTIONS: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'DOWN',
  'elk.spacing.nodeNode': '48',
  'elk.layered.spacing.nodeNodeBetweenLayers': '90',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
};

// Canvas measureText (the ERD viewer's own pattern) — exact pill widths so
// state names never clip; system monos, so no async font-load race.
const MONO = '"SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace';
let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string): number {
  if (typeof document === 'undefined') return text.length * 8; // SSR estimate; re-measured on client
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx!.font = \`600 12px \${MONO}\`;
  return measureCtx!.measureText(text).width;
}

function pillSize(state: string): { width: number; height: number } {
  return { width: Math.ceil(Math.max(96, textWidth(state) + 40)), height: 40 };
}

// --- canvas -----------------------------------------------------------------

const nodeTypes = { state: StateNode };
const edgeTypes = { transition: TransitionEdge };

type Selection = { kind: 'transition'; action: string } | { kind: 'state'; state: string } | null;

interface CanvasProps {
  machine: WorkflowMachine;
  moduleName: string;
  /** Live record count per state (e.g. from the generated counts endpoint). */
  counts?: Record<string, number>;
}

function Canvas({ machine, moduleName, counts }: CanvasProps) {
  const rf = useReactFlow();
  const { resolvedTheme } = useTheme();
  const mounted = useMounted();
  const [nodes, setNodes, onNodesChange] = useNodesState<StateNodeType>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [loading, setLoading] = React.useState(true);
  const [selection, setSelection] = React.useState<Selection>(null);
  const [roleLens, setRoleLens] = React.useState<string | null>(null);

  const roles = React.useMemo(
    () => [...new Set(machine.transitions.flatMap((t) => [...t.roles]))].sort(),
    [machine],
  );
  const roleDotByRole = React.useMemo(
    () => new Map(roles.map((r, i) => [r, ROLE_COLORS[i % ROLE_COLORS.length]])),
    [roles],
  );
  const transitionByAction = React.useMemo(
    () => new Map(machine.transitions.map((t) => [t.action, t])),
    [machine],
  );

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      // One edge per (action, from-state); a multi-source transition fans out.
      const flat = machine.transitions.flatMap((t) =>
        t.from.map((from) => ({ id: \`\${t.action}:\${from}\`, source: from, target: t.to, transition: t })),
      );

      // Deterministic: id-sorted inputs; ELK self-loops dropped from layout
      // (still rendered by the canvas) — both per the ERD viewer.
      const children = [...machine.states]
        .sort((a, b) => a.localeCompare(b))
        .map((s) => ({ id: s, ...pillSize(s) }));
      const elkEdges = flat
        .filter((e) => e.source !== e.target)
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] }));

      const res = await elk.layout({ id: 'root', layoutOptions: LAYOUT_OPTIONS, children, edges: elkEdges });
      if (cancelled) return;

      const boxes = new Map((res.children ?? []).map((c) => [c.id, c]));
      setNodes(
        machine.states.map((s, i) => {
          const box = boxes.get(s);
          return {
            id: s,
            type: 'state' as const,
            position: { x: box?.x ?? 0, y: box?.y ?? 0 },
            style: { width: box?.width ?? 96, height: box?.height ?? 40 },
            data: {
              state: s,
              colorClass: STATE_COLORS[i % STATE_COLORS.length],
              isInitial: s === machine.initial,
              isFinal: machine.final.includes(s),
            },
          };
        }),
      );
      setEdges(
        flat.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          type: 'transition',
          markerEnd: { type: MarkerType.ArrowClosed },
          data: {
            action: e.transition.action,
            hasGuard: !!e.transition.guard,
            hasEffect: !!e.transition.effect,
            roleDots: [...e.transition.roles].sort().map((r) => roleDotByRole.get(r) ?? 'bg-muted-foreground'),
            dimmed: false,
            selected: false,
            onSelect: () => {},
          },
        })),
      );
      setLoading(false);
      requestAnimationFrame(() => rf.fitView({ padding: 0.25, duration: 300 }));
    })();
    return () => {
      cancelled = true;
    };
  }, [machine, rf, setNodes, setEdges, roleDotByRole]);

  // The states a lensed role can touch (source or target of one of its
  // transitions) — everything else dims, showing that role's reachable map.
  const lensStates = React.useMemo(() => {
    if (!roleLens) return null;
    const s = new Set<string>();
    for (const t of machine.transitions) {
      if (!t.roles.includes(roleLens)) continue;
      for (const from of t.from) s.add(from);
      s.add(t.to);
    }
    return s;
  }, [machine, roleLens]);

  // Overlay selection/lens/counts onto the laid-out graph without re-layout.
  const displayNodes = React.useMemo(
    () =>
      nodes.map((n) => ({
        ...n,
        data: {
          ...n.data,
          count: counts?.[n.id],
          dimmed: lensStates ? !lensStates.has(n.id) : false,
          focused: selection?.kind === 'state' && selection.state === n.id,
        },
      })),
    [nodes, counts, lensStates, selection],
  );
  const displayEdges = React.useMemo(
    () =>
      edges.map((e) => {
        const action = (e.data as TransitionEdgeData).action;
        const t = transitionByAction.get(action);
        return {
          ...e,
          data: {
            ...e.data,
            dimmed: !!roleLens && !!t && !t.roles.includes(roleLens),
            selected: selection?.kind === 'transition' && selection.action === action,
            onSelect: () => setSelection({ kind: 'transition', action }),
          },
        };
      }),
    [edges, selection, roleLens, transitionByAction],
  );

  const selectedTransition =
    selection?.kind === 'transition' ? transitionByAction.get(selection.action) ?? null : null;
  const selectedState = selection?.kind === 'state' ? selection.state : null;
  const outgoing = selectedState ? machine.transitions.filter((t) => t.from.includes(selectedState)) : [];
  const incoming = selectedState ? machine.transitions.filter((t) => t.to === selectedState) : [];
  const seamsFile = \`api/src/\${moduleName}/seams/\${kebabCase(machine.name)}.guards.ts\`;
  const rulesFile = \`api/src/\${moduleName}/workflows/\${kebabCase(machine.name)}.rules.ts\`;

  const roleBadges = (transitionRoles: readonly string[]) => (
    <span className="inline-flex items-center gap-0.5">
      {[...transitionRoles].sort().map((r) => (
        <span key={r} className={cn('h-1.5 w-1.5 rounded-full', roleDotByRole.get(r))} />
      ))}
    </span>
  );

  return (
    <div className="relative h-full min-h-0">
      <ReactFlow
        nodes={displayNodes}
        edges={displayEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={(_e, node) => setSelection({ kind: 'state', state: node.id })}
        onEdgeClick={(_e, edge) => setSelection({ kind: 'transition', action: (edge.data as TransitionEdgeData).action })}
        onPaneClick={() => setSelection(null)}
        minZoom={0.2}
        maxZoom={2.5}
        fitView
        colorMode={mounted && resolvedTheme === 'dark' ? 'dark' : 'light'}
        panOnScroll
        zoomOnScroll={false}
        zoomOnPinch
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--border)" />
        <Controls showInteractive={false} className="!border !border-border !bg-card !shadow-[var(--shadow-sm)]" />
      </ReactFlow>

      {/* floating toolbar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
        <div className="pointer-events-auto flex items-center gap-3">
          <div className="rounded-lg border border-border bg-card px-3 py-1.5 shadow-[var(--shadow-sm)]">
            <p className="text-xs font-medium text-foreground">{titleCase(machine.name)}</p>
            <p className="font-mono text-[10px] text-muted-foreground">
              {machine.subject} · {machine.states.length} states · {machine.transitions.length} transitions
            </p>
          </div>
          {/* role lens: dim everything the picked role can't do */}
          <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1 shadow-[var(--shadow-sm)]">
            <button
              type="button"
              onClick={() => setRoleLens(null)}
              className={cn(
                'rounded-md px-3 py-1 text-xs font-medium transition-colors',
                roleLens === null ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              All
            </button>
            {roles.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleLens(roleLens === r ? null : r)}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 py-1 font-mono text-xs font-medium transition-colors',
                  roleLens === r ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span className={cn('h-1.5 w-1.5 rounded-full', roleDotByRole.get(r))} />
                {r}
              </button>
            ))}
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="pointer-events-auto gap-1.5"
          onClick={() => rf.fitView({ padding: 0.25, duration: 300 })}
        >
          <Maximize2 className="h-3.5 w-3.5" />
          Fit
        </Button>
      </div>

      {/* legend */}
      <div className="pointer-events-none absolute bottom-3 right-3 flex flex-col gap-1 rounded-lg border border-border bg-card px-3 py-2 font-mono text-[10px] text-muted-foreground shadow-[var(--shadow-sm)]">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-6 shrink-0 rounded-full border border-primary" /> initial
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-6 shrink-0 rounded-full border border-dashed border-muted-foreground" /> final
        </span>
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="h-3 w-3 shrink-0 text-warning" /> guard
        </span>
        <span className="flex items-center gap-1.5">
          <Zap className="h-3 w-3 shrink-0 text-info" /> effect
        </span>
        {roles.map((r) => (
          <span key={r} className="flex items-center gap-1.5">
            <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', roleDotByRole.get(r))} /> {r}
          </span>
        ))}
      </div>

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/40 backdrop-blur-sm">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      <Sheet open={!!(selectedTransition || selectedState)} onOpenChange={(o) => !o && setSelection(null)}>
        <SheetContent side="right" className="w-[380px] overflow-y-auto sm:max-w-[380px]">
          {selectedTransition && (
            <>
              <SheetHeader className="space-y-2">
                <SheetTitle className="font-mono text-lg">{titleCase(selectedTransition.action)}</SheetTitle>
                <div className="flex flex-wrap items-center gap-1.5 text-sm">
                  {selectedTransition.from.map((s) => (
                    <Badge key={s} variant="outline" className="font-mono text-[10px]">{s}</Badge>
                  ))}
                  <span className="text-muted-foreground">→</span>
                  <Badge variant="outline" className="font-mono text-[10px]">{selectedTransition.to}</Badge>
                </div>
              </SheetHeader>

              <div className="mt-6 space-y-6 px-4 pb-6">
                <div>
                  <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Roles</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedTransition.roles.map((r) => (
                      <Badge key={r} variant="secondary" className="gap-1.5 font-mono text-[10px]">
                        <span className={cn('h-1.5 w-1.5 rounded-full', roleDotByRole.get(r))} />
                        {r}
                      </Badge>
                    ))}
                  </div>
                </div>

                {selectedTransition.rules && selectedTransition.rules.length > 0 && (
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                      <ShieldCheck className="h-3 w-3 text-success" /> Rules
                    </p>
                    <ul className="space-y-1">
                      {selectedTransition.rules.map((r) => (
                        <li key={r} className="text-sm text-foreground">
                          {r}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 font-mono text-[11px] text-muted-foreground">
                      compiled — {rulesFile}
                    </p>
                  </div>
                )}

                {selectedTransition.guard && (
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                      <ShieldCheck className="h-3 w-3 text-warning" /> Guard
                    </p>
                    <p className="text-sm text-foreground">{selectedTransition.guard}</p>
                    <p className="mt-2 font-mono text-[11px] text-muted-foreground">
                      {stubName('guard', selectedTransition.action)}() — {seamsFile}
                    </p>
                  </div>
                )}

                {selectedTransition.effect && (
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                      <Zap className="h-3 w-3 text-info" /> Effect
                    </p>
                    <p className="text-sm text-foreground">{selectedTransition.effect}</p>
                    <p className="mt-2 font-mono text-[11px] text-muted-foreground">
                      {stubName('effect', selectedTransition.action)}() — {seamsFile}
                    </p>
                  </div>
                )}

                {!selectedTransition.guard &&
                  !selectedTransition.effect &&
                  !selectedTransition.rules?.length && (
                    <>
                      <Separator />
                      <p className="text-sm text-muted-foreground">No rules, guard or effect — a pure state change.</p>
                    </>
                  )}
              </div>
            </>
          )}

          {selectedState && (
            <>
              <SheetHeader className="space-y-2">
                <SheetTitle className="font-mono text-lg">{selectedState}</SheetTitle>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedState === machine.initial && (
                    <Badge variant="outline" className="font-mono text-[10px]">initial</Badge>
                  )}
                  {machine.final.includes(selectedState) && (
                    <Badge variant="outline" className="border-dashed font-mono text-[10px]">final</Badge>
                  )}
                  {counts?.[selectedState] !== undefined && (
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {counts[selectedState]} record{counts[selectedState] === 1 ? '' : 's'}
                    </Badge>
                  )}
                </div>
              </SheetHeader>

              <div className="mt-6 space-y-6 px-4 pb-6">
                <div>
                  <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    Outgoing · {outgoing.length}
                  </p>
                  {outgoing.length === 0 && <p className="text-sm text-muted-foreground">None — terminal state.</p>}
                  {outgoing.map((t) => (
                    <button
                      key={t.action}
                      type="button"
                      onClick={() => setSelection({ kind: 'transition', action: t.action })}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left font-mono text-[12px] text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {t.action} → {t.to}
                      </span>
                      {t.guard && <ShieldCheck className="h-3 w-3 shrink-0 text-warning" />}
                      {t.effect && <Zap className="h-3 w-3 shrink-0 text-info" />}
                      {roleBadges(t.roles)}
                    </button>
                  ))}
                </div>

                <div>
                  <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    Incoming · {incoming.length}
                  </p>
                  {incoming.length === 0 && <p className="text-sm text-muted-foreground">None — entry only.</p>}
                  {incoming.map((t) => (
                    <button
                      key={t.action}
                      type="button"
                      onClick={() => setSelection({ kind: 'transition', action: t.action })}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left font-mono text-[12px] text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {t.from.join(', ')} — {t.action}
                      </span>
                      {roleBadges(t.roles)}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** Interactive state-diagram viewer for a generated workflow machine —
 *  renders straight from the machine const, so it can never drift from the
 *  transition endpoints generated off the same JSON. Click a state for its
 *  in/out transitions, a transition for its roles + guard/effect contract;
 *  the role lens dims everything a picked role can't do; \`counts\` overlays
 *  live per-state record totals. */
export function WorkflowDiagram({ machine, moduleName, counts }: CanvasProps) {
  return (
    <ReactFlowProvider>
      <Canvas machine={machine} moduleName={moduleName} counts={counts} />
    </ReactFlowProvider>
  );
}
`;
  return { path: 'web/src/components/workflow/workflow-diagram.tsx', contents, shared: true };
}

function emitWorkflowDiagramPage(def: ModuleDef, wf: Workflow): EmitFile {
  const wfPascal = pascalCase(wf.name);
  const wfKebab = kebabCase(wfPascal);
  const contents =
    `'use client';\n\n` +
    `import { WorkflowDiagram } from '@/components/workflow/workflow-diagram';\n` +
    `import { ${wf.name}Machine } from '@/modules/${def.name}/workflows/${wfKebab}.machine';\n` +
    `import { use${wfPascal}Counts } from '@/modules/${def.name}/${def.name}.hooks';\n\n` +
    `export default function Page() {\n` +
    `  const { data: counts } = use${wfPascal}Counts();\n\n` +
    `  // Full-bleed: the canvas fills the shell's main area below the 4rem header.\n` +
    `  return (\n` +
    `    <div className="h-[calc(100vh-4rem)]">\n` +
    `      <WorkflowDiagram machine={${wf.name}Machine} moduleName="${def.name}" counts={counts} />\n` +
    `    </div>\n` +
    `  );\n` +
    `}\n`;
  return { path: `web/src/app/(app)/${def.name}/workflows/${wfKebab}/page.tsx`, contents };
}

// ---------------------------------------------------------------------------
// ERD — the module's data model as a diagram (spec:
// 2026-08-03-module-platform-roadmap-design.md, Phase A). Same split as the
// workflow viewer: ONE shared canvas component (`shared: true`), a generated
// per-module data const, and a thin route. The const is projected from the
// SAME normalized def the Prisma emitter consumes — including the workflow
// `state` columns and `<Wf>Transition` tables — so the diagram cannot drift
// from the schema it documents.
// ---------------------------------------------------------------------------

/** The column type label shown in the ERD — the Prisma type a field maps to
 *  (see `../fields.ts`'s registry), not the TS/zod one. */
function erdColumnType(nf: NormalizedField, model: string): string {
  switch (nf.type) {
    case 'int':
    case 'money':
      return 'Int';
    case 'boolean':
      return 'Boolean';
    case 'date':
    case 'datetime':
    case 'time':
      return 'DateTime';
    case 'enum':
      return `${model}${pascalCase(nf.name)}`;
    default:
      return 'String';
  }
}

function erdColumnLiteral(
  name: string,
  type: string,
  opts: { pk?: boolean; fk?: boolean; unique?: boolean; nullable?: boolean } = {},
): string {
  const parts = [`name: '${name}'`, `type: '${type}'`];
  if (opts.pk) parts.push('isPrimaryKey: true');
  if (opts.fk) parts.push('isForeignKey: true');
  if (opts.unique) parts.push('isUnique: true');
  if (opts.nullable) parts.push('nullable: true');
  return `{ ${parts.join(', ')} }`;
}

function emitErdShared(): EmitFile {
  const contents = `'use client';

import '@xyflow/react/dist/style.css';

import * as React from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  type EdgeProps,
  getSmoothStepPath,
  Handle,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '@xyflow/react';
import ELK from 'elkjs/lib/elk.bundled.js';
import { KeyRound, Link2, Loader2, Maximize2 } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useMounted } from '@/lib/hooks';
import { cn } from '@/lib/utils';

/** One column of a generated \`<module>.erd.ts\` doc. */
export interface ErdColumn {
  name: string;
  type: string;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
  isUnique?: boolean;
  nullable?: boolean;
}

export interface ErdTable {
  id: string;
  name: string;
  columns: ErdColumn[];
  /** The def's \`expose\` — schema-only tables read differently to API-backed ones. */
  expose?: 'none' | 'readonly' | 'crud';
  /** External target: the model lives in another module's schema (name only). */
  ghost?: boolean;
  comment?: string;
}

export interface ErdRelation {
  id: string;
  fromTable: string;
  toTable: string;
  fromColumns: string[];
  toColumns: string[];
  onDelete?: string;
  optional?: boolean;
  oneToOne?: boolean;
  external?: boolean;
}

export interface ErdDoc {
  module: string;
  tables: ErdTable[];
  relations: ErdRelation[];
}

type DetailLevel = 'keys' | 'full';

// --- nodes ------------------------------------------------------------------

interface TableNodeData extends Record<string, unknown> {
  table: ErdTable;
  level: DetailLevel;
  dimmed?: boolean;
  focused?: boolean;
}

type TableNodeType = Node<TableNodeData, 'table'>;

function ColRow({ col }: { col: ErdColumn }) {
  return (
    <div className="flex h-[24px] items-center gap-2 px-3 text-[12px]">
      <span className="flex w-4 shrink-0 justify-center">
        {col.isPrimaryKey ? (
          <KeyRound className="h-3 w-3 text-primary" />
        ) : col.isForeignKey ? (
          <Link2 className="h-3 w-3 text-info" />
        ) : null}
      </span>
      <span className={cn('min-w-0 flex-1 truncate font-mono text-foreground', col.isPrimaryKey && 'font-semibold')}>
        {col.name}
      </span>
      <span
        className={cn(
          'shrink-0 pl-2 font-mono text-[11px]',
          col.nullable ? 'italic text-muted-foreground/70' : 'text-muted-foreground',
        )}
      >
        {col.type}
        {col.nullable ? ' ?' : ''}
      </span>
    </div>
  );
}

function TableNode({ data }: NodeProps<TableNodeType>) {
  const { table, level, dimmed, focused } = data;
  const cols = level === 'keys' ? table.columns.filter((c) => c.isPrimaryKey || c.isForeignKey) : table.columns;

  return (
    <div
      className={cn(
        'h-full w-full overflow-hidden rounded-lg border bg-card shadow-[var(--shadow-sm)] transition-opacity',
        focused ? 'border-primary ring-2 ring-primary/40' : 'border-border',
        table.ghost && 'border-dashed opacity-80',
        dimmed && 'opacity-20',
      )}
    >
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !border-0 !bg-transparent" />
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !border-0 !bg-transparent" />

      <div
        className="flex h-10 shrink-0 items-center gap-2 rounded-t-[7px] border-b border-border px-3"
        style={{ borderTop: \`3px solid \${table.ghost ? 'var(--border-strong)' : 'var(--primary)'}\` }}
      >
        <span className="min-w-0 flex-1 truncate font-mono text-[13px] font-semibold text-foreground">{table.name}</span>
        {table.ghost && <span className="shrink-0 rounded bg-muted px-1.5 text-[10px] text-muted-foreground">external</span>}
      </div>

      {!table.ghost && (
        <div className="py-1">
          {cols.length > 0 ? (
            cols.map((c) => <ColRow key={c.name} col={c} />)
          ) : (
            <div className="px-3 py-1 text-[11px] text-muted-foreground">no key columns</div>
          )}
        </div>
      )}
    </div>
  );
}

// --- edges ------------------------------------------------------------------

interface RelationEdgeData extends Record<string, unknown> {
  optional?: boolean;
  oneToOne?: boolean;
  external?: boolean;
  emphasis?: 'normal' | 'hot' | 'dim';
}

/** Outward + perpendicular unit vectors for a handle side. */
function axes(pos: Position): [number, number, number, number] {
  switch (pos) {
    case Position.Left:
      return [-1, 0, 0, 1];
    case Position.Right:
      return [1, 0, 0, 1];
    case Position.Top:
      return [0, -1, 1, 0];
    default:
      return [0, 1, 1, 0];
  }
}

/** Crow's-foot notation: a "one" tick, or the three-pronged "many" foot,
 *  plus an optional-circle when the FK is nullable. */
function endGlyph(x: number, y: number, pos: Position, kind: 'one' | 'many', optional: boolean, key: string) {
  const [ox, oy, px, py] = axes(pos);
  const els: React.ReactNode[] = [];
  if (kind === 'many') {
    const ax = x + ox * 12;
    const ay = y + oy * 12;
    els.push(
      <line key={\`\${key}-f1\`} x1={ax} y1={ay} x2={x + px * 6} y2={y + py * 6} />,
      <line key={\`\${key}-f2\`} x1={ax} y1={ay} x2={x} y2={y} />,
      <line key={\`\${key}-f3\`} x1={ax} y1={ay} x2={x - px * 6} y2={y - py * 6} />,
    );
  } else {
    const cx = x + ox * 8;
    const cy = y + oy * 8;
    els.push(<line key={\`\${key}-one\`} x1={cx + px * 5} y1={cy + py * 5} x2={cx - px * 5} y2={cy - py * 5} />);
  }
  if (optional) els.push(<circle key={\`\${key}-opt\`} cx={x + ox * 18} cy={y + oy * 18} r={3.2} fill="var(--card)" />);
  return els;
}

function RelationEdge({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps) {
  const [path] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });
  const d = (data ?? {}) as RelationEdgeData;
  const emphasis = d.emphasis ?? 'normal';
  const color = emphasis === 'hot' ? 'var(--primary)' : d.external ? 'var(--info)' : 'var(--border-strong)';
  const sw = emphasis === 'hot' ? 2 : 1.5;

  return (
    <g opacity={emphasis === 'dim' ? 0.12 : 1} style={{ transition: 'opacity .16s ease' }}>
      <path
        className="react-flow__edge-path"
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeDasharray={d.external ? '6 4' : undefined}
      />
      <g stroke={color} strokeWidth={sw} fill="none" strokeLinecap="round">
        {/* source = the FK holder (many, or one for a unique FK) */}
        {endGlyph(sourceX, sourceY, sourcePosition, d.oneToOne ? 'one' : 'many', !!d.optional, 's')}
        {/* target = the referenced row (always one) */}
        {endGlyph(targetX, targetY, targetPosition, 'one', false, 't')}
      </g>
    </g>
  );
}

// --- layout -----------------------------------------------------------------

const elk = new ELK();

const LAYOUT_OPTIONS: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.spacing.nodeNode': '60',
  'elk.layered.spacing.nodeNodeBetweenLayers': '120',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.separateConnectedComponents': 'true',
  'elk.spacing.componentComponent': '100',
};

const MONO = '"SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace';
const measureCache = new Map<string, number>();
let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, font: string): number {
  if (typeof document === 'undefined') return text.length * 8; // SSR estimate; re-measured on client
  const key = \`\${font}|\${text}\`;
  const hit = measureCache.get(key);
  if (hit !== undefined) return hit;
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx!.font = font;
  const w = measureCtx!.measureText(text).width;
  measureCache.set(key, w);
  return w;
}

const ROW_H = 24;
const NODE_CHROME = 40 + 8 + 4; // header + body padding + borders
const ROW_CHROME = 72;
const HEAD_CHROME = 30;

/** Sized BEFORE layout so the rendered node matches the box ELK positioned. */
function nodeSize(table: ErdTable, level: DetailLevel): { width: number; height: number } {
  const headW = HEAD_CHROME + textWidth(table.name, \`600 13px \${MONO}\`) + (table.ghost ? 64 : 0);
  if (table.ghost) return { width: Math.ceil(Math.min(360, Math.max(160, headW))), height: 40 };
  const cols = level === 'keys' ? table.columns.filter((c) => c.isPrimaryKey || c.isForeignKey) : table.columns;
  const widest = cols.reduce(
    (m, c) => Math.max(m, textWidth(c.name, \`12px \${MONO}\`) + textWidth(c.type, \`11px \${MONO}\`)),
    0,
  );
  const width = Math.ceil(Math.min(520, Math.max(220, Math.max(headW, ROW_CHROME + widest))));
  return { width, height: NODE_CHROME + ROW_H * Math.max(1, cols.length) };
}

// --- canvas -----------------------------------------------------------------

const nodeTypes = { table: TableNode };
const edgeTypes = { relation: RelationEdge };

function Canvas({ doc }: { doc: ErdDoc }) {
  const rf = useReactFlow();
  const { resolvedTheme } = useTheme();
  const mounted = useMounted();
  const [level, setLevel] = React.useState<DetailLevel>('keys');
  const [nodes, setNodes, onNodesChange] = useNodesState<TableNodeType>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [loading, setLoading] = React.useState(true);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [focusId, setFocusId] = React.useState<string | null>(null);

  const tableById = React.useMemo(() => new Map(doc.tables.map((t) => [t.id, t])), [doc]);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      // Deterministic: id-sorted inputs, self-relations dropped from layout.
      const children = [...doc.tables]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((t) => ({ id: t.id, ...nodeSize(t, level) }));
      const elkEdges = [...doc.relations]
        .filter((r) => r.fromTable !== r.toTable)
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((r) => ({ id: r.id, sources: [r.fromTable], targets: [r.toTable] }));

      const res = await elk.layout({ id: 'root', layoutOptions: LAYOUT_OPTIONS, children, edges: elkEdges });
      if (cancelled) return;
      const boxes = new Map((res.children ?? []).map((c) => [c.id, c]));

      setNodes(
        doc.tables.map((t) => {
          const box = boxes.get(t.id);
          return {
            id: t.id,
            type: 'table' as const,
            position: { x: box?.x ?? 0, y: box?.y ?? 0 },
            style: { width: box?.width ?? 220, height: box?.height ?? 80 },
            data: { table: t, level },
          };
        }),
      );
      setEdges(
        doc.relations.map((r) => ({
          id: r.id,
          source: r.fromTable,
          target: r.toTable,
          type: 'relation',
          data: { optional: r.optional, oneToOne: r.oneToOne, external: r.external, emphasis: 'normal' },
        })),
      );
      setLoading(false);
      requestAnimationFrame(() => rf.fitView({ padding: 0.2, duration: 300 }));
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, level, rf, setNodes, setEdges]);

  // Neighbourhood of the focused table — overlaid without re-running layout.
  const near = React.useMemo(() => {
    if (!focusId) return null;
    const s = new Set<string>([focusId]);
    for (const r of doc.relations) {
      if (r.fromTable === focusId) s.add(r.toTable);
      if (r.toTable === focusId) s.add(r.fromTable);
    }
    return s;
  }, [doc, focusId]);

  const displayNodes = React.useMemo(
    () =>
      nodes.map((n) => ({
        ...n,
        data: { ...n.data, dimmed: near ? !near.has(n.id) : false, focused: n.id === focusId },
      })),
    [nodes, near, focusId],
  );
  const displayEdges = React.useMemo(
    () =>
      edges.map((e) => ({
        ...e,
        data: {
          ...e.data,
          emphasis: !focusId ? 'normal' : e.source === focusId || e.target === focusId ? 'hot' : 'dim',
        },
      })),
    [edges, focusId],
  );

  const selected = selectedId ? tableById.get(selectedId) ?? null : null;
  const outbound = selected ? doc.relations.filter((r) => r.fromTable === selected.id) : [];
  const inbound = selected ? doc.relations.filter((r) => r.toTable === selected.id) : [];

  return (
    <div className="relative h-full min-h-0">
      <ReactFlow
        nodes={displayNodes}
        edges={displayEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={(_e, node) => setFocusId(node.id)}
        onNodeDoubleClick={(_e, node) => {
          setFocusId(node.id);
          setSelectedId(node.id);
        }}
        onPaneClick={() => {
          setFocusId(null);
          setSelectedId(null);
        }}
        minZoom={0.1}
        maxZoom={2.5}
        fitView
        colorMode={mounted && resolvedTheme === 'dark' ? 'dark' : 'light'}
        panOnScroll
        zoomOnScroll={false}
        zoomOnPinch
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--border)" />
        <Controls showInteractive={false} className="!border !border-border !bg-card !shadow-[var(--shadow-sm)]" />
      </ReactFlow>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
        <div className="pointer-events-auto flex items-center gap-3">
          <div className="rounded-lg border border-border bg-card px-3 py-1.5 shadow-[var(--shadow-sm)]">
            <p className="text-xs font-medium text-foreground">Data model</p>
            <p className="font-mono text-[10px] text-muted-foreground">
              {doc.module} · {doc.tables.length} tables · {doc.relations.length} relations
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1 shadow-[var(--shadow-sm)]">
            {(['keys', 'full'] as DetailLevel[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLevel(l)}
                className={cn(
                  'rounded-md px-3 py-1 text-xs font-medium transition-colors',
                  level === l ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {l === 'keys' ? 'Keys' : 'All columns'}
              </button>
            ))}
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="pointer-events-auto gap-1.5"
          onClick={() => rf.fitView({ padding: 0.2, duration: 300 })}
        >
          <Maximize2 className="h-3.5 w-3.5" />
          Fit
        </Button>
      </div>

      <div className="pointer-events-none absolute bottom-3 right-3 flex flex-col gap-1 rounded-lg border border-border bg-card px-3 py-2 font-mono text-[10px] text-muted-foreground shadow-[var(--shadow-sm)]">
        <span className="flex items-center gap-1.5">
          <KeyRound className="h-3 w-3 shrink-0 text-primary" /> primary key
        </span>
        <span className="flex items-center gap-1.5">
          <Link2 className="h-3 w-3 shrink-0 text-info" /> foreign key
        </span>
        <span>○ nullable · ⋔ many</span>
        <span>double-click a table for detail</span>
      </div>

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/40 backdrop-blur-sm">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelectedId(null)}>
        <SheetContent side="right" className="w-[380px] overflow-y-auto sm:max-w-[380px]">
          {selected && (
            <>
              <SheetHeader className="space-y-2">
                <SheetTitle className="font-mono text-lg">{selected.name}</SheetTitle>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selected.expose && (
                    <Badge variant="secondary" className="font-mono text-[10px]">expose: {selected.expose}</Badge>
                  )}
                  {selected.ghost && (
                    <Badge variant="outline" className="border-dashed font-mono text-[10px]">external</Badge>
                  )}
                </div>
                {selected.comment && <p className="text-sm text-muted-foreground">{selected.comment}</p>}
              </SheetHeader>

              <div className="mt-6 space-y-6 px-4 pb-6">
                {selected.columns.length > 0 && (
                  <div>
                    <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                      Columns · {selected.columns.length}
                    </p>
                    <div className="rounded-lg border border-border">
                      {selected.columns.map((c, i) => (
                        <div
                          key={c.name}
                          className={cn('flex items-center gap-2 px-3 py-1.5 text-[12px]', i > 0 && 'border-t border-border')}
                        >
                          <span className="flex w-4 justify-center">
                            {c.isPrimaryKey ? (
                              <KeyRound className="h-3 w-3 text-primary" />
                            ) : c.isForeignKey ? (
                              <Link2 className="h-3 w-3 text-info" />
                            ) : null}
                          </span>
                          <span className="font-mono text-foreground">{c.name}</span>
                          {c.isUnique && !c.isPrimaryKey && (
                            <Badge className="rounded bg-muted px-1 py-0 text-[9px] text-muted-foreground">UQ</Badge>
                          )}
                          <span
                            className={cn(
                              'ml-auto font-mono text-[11px]',
                              c.nullable ? 'italic text-muted-foreground/70' : 'text-muted-foreground',
                            )}
                          >
                            {c.type}
                            {c.nullable ? ' ?' : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {outbound.length > 0 && (
                  <div>
                    <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                      References · {outbound.length}
                    </p>
                    {outbound.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setFocusId(r.toTable);
                          setSelectedId(r.toTable);
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left font-mono text-[12px] text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <Link2 className="h-3 w-3 shrink-0 text-info" />
                        <span className="min-w-0 flex-1 truncate">
                          {r.fromColumns.join(',')} → {r.toTable}
                        </span>
                        {r.onDelete && <span className="shrink-0 text-[10px] text-muted-foreground">{r.onDelete}</span>}
                      </button>
                    ))}
                  </div>
                )}

                {inbound.length > 0 && (
                  <div>
                    <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                      Referenced by · {inbound.length}
                    </p>
                    {inbound.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setFocusId(r.fromTable);
                          setSelectedId(r.fromTable);
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left font-mono text-[12px] text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <Link2 className="h-3 w-3 shrink-0 text-info" />
                        <span className="min-w-0 flex-1 truncate">
                          {r.fromTable}.{r.fromColumns.join(',')}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** Read-only entity-relationship diagram for a generated module, rendered
 *  from its \`<module>.erd.ts\` doc — projected from the same def as the
 *  Prisma schema, so it cannot drift. */
export function ErdDiagram({ doc }: { doc: ErdDoc }) {
  return (
    <ReactFlowProvider>
      <Canvas doc={doc} />
    </ReactFlowProvider>
  );
}
`;
  return { path: 'web/src/components/erd/erd-diagram.tsx', contents, shared: true };
}

function emitModuleErd(def: ModuleDef, workflows: Workflow[]): EmitFile {
  const labels = resolveRelationLabels(def);
  const workflowBySubject = new Map(workflows.map((wf) => [wf.subject, wf]));
  const tableBlocks: string[] = [];
  const relationLiterals: string[] = [];
  /** External relation targets live in another module's schema — drawn as
   *  ghost tables (name only), exactly as the showcase ERD does. */
  const ghosts = new Map<string, string>();

  for (const entity of def.entities) {
    const fields = normalizeEntityFields(entity, labels);
    const cols: string[] = [erdColumnLiteral('id', 'String', { pk: true })];

    for (const nf of fields) {
      if (nf.type === 'relation' && nf.relation) {
        cols.push(
          erdColumnLiteral(`${nf.name}Id`, 'String', { fk: true, unique: nf.unique, nullable: nf.optional }),
        );
        relationLiterals.push(
          `  { id: '${entity.model}.${nf.name}', fromTable: '${entity.model}', toTable: '${nf.relation}', ` +
            `fromColumns: ['${nf.name}Id'], toColumns: ['id'], onDelete: '${nf.onDelete}'` +
            `${nf.optional ? ', optional: true' : ''}${nf.unique ? ', oneToOne: true' : ''}` +
            `${nf.external ? ', external: true' : ''} },`,
        );
        if (nf.external) ghosts.set(nf.relation, nf.external.schema);
        continue;
      }
      cols.push(
        erdColumnLiteral(nf.name, erdColumnType(nf, entity.model), {
          unique: nf.unique,
          nullable: nf.optional,
        }),
      );
    }

    const wf = workflowBySubject.get(entity.model);
    if (wf) cols.push(erdColumnLiteral('state', `${entity.model}State`));
    if (entity.audit) {
      cols.push(erdColumnLiteral('createdById', 'String', { nullable: true }));
      cols.push(erdColumnLiteral('updatedById', 'String', { nullable: true }));
    }
    cols.push(erdColumnLiteral('createdAt', 'DateTime'));
    cols.push(erdColumnLiteral('updatedAt', 'DateTime'));

    const note = wf ? `, comment: 'Subject of the ${wf.name} workflow'` : '';
    tableBlocks.push(
      `  {\n    id: '${entity.model}',\n    name: '${entity.model}',\n    expose: '${entity.expose}'${note},\n` +
        `    columns: [\n${cols.map((c) => `      ${c},`).join('\n')}\n    ],\n  },`,
    );
  }

  // Workflow history tables — real models, so they belong on the diagram.
  for (const wf of workflows) {
    const model = `${pascalCase(wf.name)}Transition`;
    const fk = `${lowerFirst(wf.subject)}Id`;
    const stateEnum = `${wf.subject}State`;
    const cols = [
      erdColumnLiteral('id', 'String', { pk: true }),
      erdColumnLiteral(fk, 'String', { fk: true }),
      erdColumnLiteral('from', stateEnum),
      erdColumnLiteral('to', stateEnum),
      erdColumnLiteral('action', 'String'),
      erdColumnLiteral('actorId', 'String'),
      erdColumnLiteral('note', 'String', { nullable: true }),
      erdColumnLiteral('createdAt', 'DateTime'),
    ];
    tableBlocks.push(
      `  {\n    id: '${model}',\n    name: '${model}',\n    expose: 'none',\n` +
        `    comment: 'Transition history of the ${wf.name} workflow',\n` +
        `    columns: [\n${cols.map((c) => `      ${c},`).join('\n')}\n    ],\n  },`,
    );
    relationLiterals.push(
      `  { id: '${model}.${lowerFirst(wf.subject)}', fromTable: '${model}', toTable: '${wf.subject}', ` +
        `fromColumns: ['${fk}'], toColumns: ['id'], onDelete: 'Cascade' },`,
    );
  }

  for (const [model, schema] of ghosts) {
    tableBlocks.push(
      `  { id: '${model}', name: '${model}', ghost: true, comment: 'Lives in ${schema}', columns: [] },`,
    );
  }

  const contents =
    `import type { ErdDoc } from '@/components/erd/erd-diagram';\n\n` +
    `/** The ${def.name} module's data model — projected from the same def the\n` +
    ` *  Prisma schema is generated from, so the two can never disagree. */\n` +
    `export const ${def.name}Erd: ErdDoc = {\n` +
    `  module: '${def.name}',\n` +
    `  tables: [\n${tableBlocks.join('\n')}\n  ],\n` +
    `  relations: [\n${relationLiterals.join('\n')}\n  ],\n` +
    `};\n`;

  return { path: `web/src/modules/${def.name}/${def.name}.erd.ts`, contents };
}

function emitErdPage(def: ModuleDef): EmitFile {
  const contents =
    `'use client';\n\n` +
    `import { PageHeader } from '@/components/common';\n` +
    `import { ErdDiagram } from '@/components/erd/erd-diagram';\n` +
    `import { useAuthStore } from '@/lib/stores';\n` +
    `import { ${def.name}Erd } from '@/modules/${def.name}/${def.name}.erd';\n\n` +
    `const NO_ROLES: string[] = [];\n\n` +
    `export default function Page() {\n` +
    `  const roles = useAuthStore((s) => s.user?.roles ?? NO_ROLES);\n` +
    `  // Admin surface (nav is ADMIN-gated too). The doc is a compile-time\n` +
    `  // const describing schema shape — not user data — so this is UX, like\n` +
    `  // every other client-side role check in the app.\n` +
    `  if (!roles.includes('ADMIN')) {\n` +
    `    return (\n` +
    `      <div className="flex h-full flex-col">\n` +
    `        <PageHeader title="Data Model" description="Administrators only." />\n` +
    `      </div>\n` +
    `    );\n` +
    `  }\n` +
    `  return (\n` +
    `    <div className="h-[calc(100vh-4rem)]">\n` +
    `      <ErdDiagram doc={${def.name}Erd} />\n` +
    `    </div>\n` +
    `  );\n` +
    `}\n`;
  return { path: `web/src/app/(app)/${def.name}/system/erd/page.tsx`, contents };
}

// ---------------------------------------------------------------------------
// Views (spec: 2026-07-31-role-views-design.md, Layer 3) — ONE shared
// presentational file plus a generated page per view route. The page is a
// client component: the first variant whose roles intersect the signed-in
// user's renders; its blocks compose the module's ALREADY-generated hooks,
// columns factories, machine consts, and diagram — the view layer adds no
// data machinery of its own. `filter.state` / `scope:"own"` apply
// client-side over the fetched page (limit 100) — the spec's named ceiling.
// ---------------------------------------------------------------------------

// `StatTiles` / `STATE_TEXT_COLORS` are NOT emitted here any more. They, and
// the rest of `components/views/**`, are authored `.tsx` in the `views` shared
// lib (`template/shared/views/`) — see that config for why building them by
// string concatenation was the thing worth undoing.

/** A card's `<dd>` value expression for one field — the card-grid analogue
 *  of `fieldRegistry[*].column`, kept inline-simple (no component imports). */
function cardValueExpr(nf: NormalizedField): string {
  const v = `row.${nf.name}`;
  switch (nf.type) {
    case 'relation':
      return labelJoinNullable(labelFieldsOf(nf), v);
    case 'money':
      return nf.optional ? `${v} != null ? \`$\${(${v} / 100).toFixed(2)}\` : '—'` : `\`$\${(${v} / 100).toFixed(2)}\``;
    case 'date':
      return nf.optional ? `${v} ? new Date(${v}).toLocaleDateString() : '—'` : `new Date(${v}).toLocaleDateString()`;
    case 'datetime':
      return nf.optional ? `${v} ? new Date(${v}).toLocaleString() : '—'` : `new Date(${v}).toLocaleString()`;
    case 'time':
      return nf.optional
        ? `${v} ? new Date(${v}).toISOString().slice(11, 16) : '—'`
        : `new Date(${v}).toISOString().slice(11, 16)`;
    case 'boolean':
      return `${v} ? 'Yes' : 'No'`;
    case 'image':
    case 'file':
      // The key carries the original name after the first '-'.
      return `${v} ? ${v}.slice(${v}.indexOf('-') + 1) : '—'`;
    default:
      return nf.optional ? `${v} ?? '—'` : v;
  }
}

/**
 * A block's grid width as a LITERAL class string.
 *
 * Tailwind scans the generated app's `src/` for whole class names, so a
 * computed `col-span-${n}` produces an unstyled grid — the same failure that
 * caused the CSS corruption fixed in `ebdc879`. Every value the vocabulary
 * allows is spelled out here, and `span` is validated to 1..12 upstream.
 *
 * Narrow spans collapse to full width on small screens: a 3-of-12 tile is a
 * tile on a desktop and a squashed unreadable box on a phone.
 */
const SPAN_CLASS: Record<number, string> = {
  1: 'col-span-6 md:col-span-1',
  2: 'col-span-6 md:col-span-2',
  3: 'col-span-6 md:col-span-3',
  4: 'col-span-6 md:col-span-4',
  5: 'col-span-12 md:col-span-5',
  6: 'col-span-12 md:col-span-6',
  7: 'col-span-12 md:col-span-7',
  8: 'col-span-12 md:col-span-8',
  9: 'col-span-12 md:col-span-9',
  10: 'col-span-12 md:col-span-10',
  11: 'col-span-12 md:col-span-11',
  12: 'col-span-12',
};

/** The `/summary` field access for a validated `metric`. Shape mirrors
 *  `renderSummaryType`: `{ total, by, sum, avg }`. */
function metricExpr(summaryVar: string, metric: string): string {
  if (metric === 'total') return `${summaryVar}?.total`;
  const [head, field, value] = metric.split('.');
  if (head === 'by') {
    return value === undefined ? `${summaryVar}?.by.${field} ?? {}` : `${summaryVar}?.by.${field}?.['${value}']`;
  }
  return `${summaryVar}?.${head}.${field}`;
}

/** A kpi's default label when the block doesn't give one — the bucket reads
 *  better than the raw metric path ("Scheduled", not "by.state.SCHEDULED"). */
function metricLabel(metric: string): string {
  if (metric === 'total') return 'Total';
  const [head, field, value] = metric.split('.');
  if (head === 'by') return value ? enumOptionLabel(value) : label(field);
  return `${head === 'sum' ? 'Total' : 'Average'} ${label(field).toLowerCase()}`;
}

function renderViewVariant(
  def: ModuleDef,
  title: string,
  variant: View['variants'][number],
  vi: number,
  listVariantEntities: Set<string>,
  workflowBySubject: Map<string, Workflow>,
): string {
  const q = (s: string) => `'${s}'`;
  const wfsUsed = [
    ...new Set(variant.blocks.filter((b) => b.type === 'stats' || b.type === 'diagram').map((b) => b.workflow as string)),
  ];
  const needsRolesForCols = variant.blocks.some(
    (b) => b.type === 'table' && listVariantEntities.has(b.entity as string),
  );

  const labels = resolveRelationLabels(def);
  const normalizedOf = (model: string) =>
    normalizeEntityFields(def.entities.find((e) => e.model === model) as EntityDef, labels);

  // One `use<Entity>Summary` per (entity, period) actually used — a row of six
  // tiles off one entity must not fire six identical requests.
  const summaryKeys = [
    ...new Set(
      variant.blocks
        .filter((b) => b.type === 'kpi' || b.type === 'chart')
        .map((b) => `${b.entity}|${b.period ?? 'all'}`),
    ),
  ];
  const summaryVar = (entity: string, period: string) =>
    `${lowerFirst(entity)}${period === 'all' ? 'All' : pascalCase(period.replace('7d', 'Last7d').replace('30d', 'Last30d'))}Summary`;

  const lines: string[] = [];
  lines.push(`function Variant${vi}() {`);
  if (needsRolesForCols) lines.push(`  const roles = useAuthStore((s) => s.user?.roles ?? NO_ROLES);`);
  for (const w of wfsUsed) lines.push(`  const ${w}Counts = use${pascalCase(w)}Counts().data;`);
  for (const key of summaryKeys) {
    const [entity, period] = key.split('|');
    lines.push(
      `  const ${summaryVar(entity, period)} = use${entity}Summary(${period === 'all' ? '' : q(period)});`,
    );
  }

  // One query per entity block: `filter.state` / `scope:"own"` are real query
  // params, so the server narrows — a client-side pass would silently drop
  // matches past the page. `limit` is the block's own display cap, and the
  // rows shown are genuinely the first N of the filtered set.
  variant.blocks.forEach((b, bi) => {
    if (b.type !== 'table' && b.type !== 'cards' && b.type !== 'queue') return;
    const params = [
      b.type === 'queue' ? 'limit: 25' : 'limit: 50',
      ...(b.filter?.state ? [`state: ${q(b.filter.state.join(','))}`] : []),
      ...(b.scope === 'own' ? ['own: 1 as const'] : []),
    ];
    lines.push(`  const page${bi} = use${b.entity}List({ ${params.join(', ')} });`);
    lines.push(`  const rows${bi} = useMemo(() => page${bi}.data?.data ?? [], [page${bi}.data]);`);
    if (b.type !== 'table') return;
    const colArgs = [
      ...(listVariantEntities.has(b.entity as string) ? ['roles'] : []),
      ...(b.fields ? [`fields: [${b.fields.map(q).join(', ')}]`] : []),
    ];
    const colDeps = listVariantEntities.has(b.entity as string) ? ['roles'] : [];
    lines.push(
      `  const columns${bi} = useMemo(() => get${b.entity}Columns(${colArgs.length ? `{ ${colArgs.join(', ')} }` : ''}), [${colDeps.join(', ')}]);`,
    );
  });

  lines.push('');
  lines.push(`  return (`);
  lines.push(`    <div className="flex h-full flex-col">`);
  lines.push(`      <PageHeader title="${title}" description="${variant.roles.join(' / ')} view" />`);
  lines.push(`      <div className="grid grid-cols-12 items-start gap-4 p-6">`);

  variant.blocks.forEach((b, bi) => {
    const span = SPAN_CLASS[b.span ?? 12];
    const open = (extra = '') => lines.push(`        <div className="${span}${extra}">`);
    const close = () => lines.push(`        </div>`);

    if (b.type === 'kpi') {
      const sv = `${summaryVar(b.entity as string, b.period ?? 'all')}`;
      const metric = b.metric as string;
      const isMoney = metric.startsWith('sum.') || metric.startsWith('avg.');
      const moneyField = isMoney ? normalizedOf(b.entity as string).find((nf) => nf.name === metric.split('.')[1]) : undefined;
      const fmt = moneyField?.type === 'money' ? ` format="money"` : '';
      const hint = b.period && b.period !== 'all' ? ` hint="${b.period === 'today' ? 'today' : `last ${b.period.replace('d', ' days')}`}"` : '';
      open();
      lines.push(
        `          <KpiTile label="${b.title ?? metricLabel(metric)}" value={${metricExpr(`${sv}.data`, metric)}}${fmt}${hint} loading={${sv}.isLoading} />`,
      );
      close();
      return;
    }

    if (b.type === 'chart') {
      const sv = `${summaryVar(b.entity as string, b.period ?? 'all')}`;
      open();
      lines.push(
        `          <SectionCard title="${b.title ?? metricLabel(b.metric as string)}" loading={${sv}.isLoading}>`,
      );
      lines.push(`            <ChartBlock kind="${b.kind}" data={${metricExpr(`${sv}.data`, b.metric as string)}} />`);
      lines.push(`          </SectionCard>`);
      close();
      return;
    }

    if (b.type === 'stats') {
      const tiles =
        `[...${b.workflow}Machine.states].map((s, i) => ` +
        `({ label: s, value: ${b.workflow}Counts?.[s] ?? 0, colorClass: STATE_TEXT_COLORS[i % STATE_TEXT_COLORS.length] }))`;
      open();
      if (b.title) {
        lines.push(`          <SectionCard title="${b.title}" bare>`);
        lines.push(`            <StatTiles items={${tiles}} />`);
        lines.push(`          </SectionCard>`);
      } else {
        lines.push(`          <StatTiles items={${tiles}} />`);
      }
      close();
      return;
    }

    if (b.type === 'table') {
      open();
      lines.push(
        `          <SectionCard title="${b.title ?? pluralize(label(b.entity as string))}" bare>`,
      );
      lines.push(
        `            <DataTable columns={columns${bi}} data={rows${bi}} loading={page${bi}.isLoading} searchPlaceholder="Search…" />`,
      );
      lines.push(`          </SectionCard>`);
      close();
      return;
    }

    if (b.type === 'queue') {
      const nfs = normalizedOf(b.entity as string);
      const byName = new Map(nfs.map((nf) => [nf.name, nf]));
      const entityDef = def.entities.find((e) => e.model === b.entity) as EntityDef;
      const titleField = b.titleField ?? pickDisplayField(nfs)?.name ?? 'id';
      // A relation heading renders its label, not the nested row object.
      const titleNf = byName.get(titleField);
      const titleExpr = titleNf?.type === 'relation' ? cardValueExpr(titleNf) : `String(row.${titleField} ?? '—')`;
      const metaFields = (b.fields ?? entityDef.ui?.list ?? [])
        .filter((n) => n !== titleField)
        .map((n) => byName.get(n))
        .filter((nf): nf is NormalizedField => !!nf);
      const wf = workflowBySubject.get(b.entity as string);
      const badge = wf
        ? `, badge: { label: row.state, className: (${enumColorMapLiteral(wf.states)} as Record<string, string>)[row.state] }`
        : '';
      const meta = metaFields.length
        ? `, meta: [${metaFields.map((nf) => `{ label: ${JSON.stringify(label(nf.name))}, value: ${cardValueExpr(nf)} }`).join(', ')}]`
        : '';
      // Reuses the module's already-generated row menu rather than emitting a
      // second transition UI that could disagree with it.
      const actions = b.actions && wf ? `, actions: <${pascalCase(wf.name)}RowActions row={row} />` : '';
      open();
      lines.push(
        `          <SectionCard title="${b.title ?? pluralize(label(b.entity as string))}" loading={page${bi}.isLoading}>`,
      );
      lines.push(`            <QueueList`);
      lines.push(`              items={rows${bi}.map((row) => ({`);
      lines.push(`                id: row.id,`);
      lines.push(`                title: ${titleExpr}${badge}${meta}${actions},`);
      lines.push(`              }))}`);
      lines.push(`            />`);
      lines.push(`          </SectionCard>`);
      close();
      return;
    }

    if (b.type === 'cards') {
      const nfs = normalizedOf(b.entity as string);
      const byName = new Map(nfs.map((nf) => [nf.name, nf]));
      const entityDef = def.entities.find((e) => e.model === b.entity) as EntityDef;
      const titleField = b.titleField ?? pickDisplayField(nfs)?.name ?? 'id';
      // A relation heading renders its label, not the nested row object.
      const titleNf = byName.get(titleField);
      const titleExpr = titleNf?.type === 'relation' ? cardValueExpr(titleNf) : `row.${titleField}`;
      const bodyFields = (b.fields ?? entityDef.ui?.list ?? [])
        .filter((n) => n !== titleField)
        .map((n) => byName.get(n))
        .filter((nf): nf is NormalizedField => !!nf);
      const wf = workflowBySubject.get(b.entity as string);
      const stateBadge = wf
        ? `                    <Badge className={cn('border-transparent', (${enumColorMapLiteral(wf.states)} as Record<string, string>)[row.state])}>{row.state}</Badge>\n`
        : '';
      open();
      lines.push(
        `          <SectionCard title="${b.title ?? pluralize(label(b.entity as string))}" bare loading={page${bi}.isLoading} empty={rows${bi}.length === 0}>`,
      );
      lines.push(`            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">`);
      lines.push(`              {rows${bi}.map((row) => (`);
      lines.push(`                <div key={row.id} className="rounded-lg border border-border bg-card p-4 shadow-[var(--shadow-sm)]">`);
      lines.push(`                  <div className="flex items-start justify-between gap-2">`);
      lines.push(`                    <p className="min-w-0 truncate font-medium text-foreground">{${titleExpr}}</p>`);
      if (stateBadge) lines.push(stateBadge.trimEnd());
      lines.push(`                  </div>`);
      if (bodyFields.length > 0) {
        lines.push(`                  <dl className="mt-3 space-y-1.5 text-sm">`);
        for (const nf of bodyFields) {
          lines.push(`                    <div className="flex items-baseline justify-between gap-3">`);
          lines.push(`                      <dt className="shrink-0 text-muted-foreground">${label(nf.name)}</dt>`);
          lines.push(`                      <dd className="min-w-0 truncate text-right text-foreground">{${cardValueExpr(nf)}}</dd>`);
          lines.push(`                    </div>`);
        }
        lines.push(`                  </dl>`);
      }
      lines.push(`                </div>`);
      lines.push(`              ))}`);
      lines.push(`            </div>`);
      lines.push(`          </SectionCard>`);
      close();
      return;
    }

    if (b.type === 'custom') {
      // The hybrid seam: generated slot, [owned] component body.
      open();
      lines.push(`          <SectionCard${b.title ? ` title="${b.title}"` : ''} bare>`);
      lines.push(`            <${b.component} />`);
      lines.push(`          </SectionCard>`);
      close();
      return;
    }

    // diagram
    open(' h-[480px] overflow-hidden rounded-lg border border-border');
    lines.push(
      `          <WorkflowDiagram machine={${b.workflow}Machine} moduleName="${def.name}" counts={${b.workflow}Counts} />`,
    );
    close();
  });

  lines.push(`      </div>`);
  lines.push(`    </div>`);
  lines.push(`  );`);
  lines.push(`}`);
  return lines.join('\n');
}

function emitViewPage(
  def: ModuleDef,
  view: View,
  listVariantEntities: Set<string>,
  workflowBySubject: Map<string, Workflow>,
): EmitFile {
  const q = (s: string) => `'${s}'`;
  const title = view.nav?.label ?? label(view.route);

  const usedEntities = new Set<string>();
  const summaryEntities = new Set<string>();
  const tableEntities = new Set<string>();
  const usedWorkflows = new Set<string>();
  const actionWorkflows = new Set<string>();
  let anyTable = false;
  let anyStats = false;
  let anyDiagram = false;
  let anyStateCard = false;
  let anyKpi = false;
  let anyChart = false;
  let anySectionCard = false;
  let anyQueue = false;
  const customComponents = new Set<string>();
  for (const variant of view.variants) {
    for (const b of variant.blocks) {
      // Every block but a bare `stats` and a `kpi` sits in a SectionCard.
      if (b.type !== 'kpi' && !(b.type === 'stats' && !b.title) && b.type !== 'diagram') anySectionCard = true;
      if (b.type === 'custom') {
        customComponents.add(b.component as string);
        continue;
      }
      if (b.type === 'kpi' || b.type === 'chart') {
        summaryEntities.add(b.entity as string);
        if (b.type === 'kpi') anyKpi = true;
        else anyChart = true;
        continue;
      }
      if (b.type === 'table' || b.type === 'cards' || b.type === 'queue') {
        usedEntities.add(b.entity as string);
        if (b.type === 'table') {
          anyTable = true;
          tableEntities.add(b.entity as string);
        } else if (b.type === 'queue') {
          anyQueue = true;
          const wf = workflowBySubject.get(b.entity as string);
          if (b.actions && wf) actionWorkflows.add(wf.name);
        } else if (workflowBySubject.has(b.entity as string)) {
          anyStateCard = true;
        }
        continue;
      }
      usedWorkflows.add(b.workflow as string);
      if (b.type === 'stats') anyStats = true;
      else anyDiagram = true;
    }
  }

  const viewImports = [
    ...(anyChart ? ['ChartBlock'] : []),
    ...(anyKpi ? ['KpiTile'] : []),
    ...(anyQueue ? ['QueueList'] : []),
    ...(anySectionCard ? ['SectionCard'] : []),
    ...(anyStats ? ['STATE_TEXT_COLORS', 'StatTiles'] : []),
  ].sort();

  const importLines = [
    `'use client';`,
    ``,
    ...(usedEntities.size > 0 ? [`import { useMemo } from 'react';`] : []),
    `import { PageHeader } from '@/components/common';`,
    ...(anyTable ? [`import { DataTable } from '@/components/data-table';`] : []),
    ...(anyStateCard ? [`import { Badge } from '@/components/ui/badge';`] : []),
    ...(viewImports.length > 0 ? [`import { ${viewImports.join(', ')} } from '@/components/views';`] : []),
    ...(anyDiagram ? [`import { WorkflowDiagram } from '@/components/workflow/workflow-diagram';`] : []),
    `import { useAuthStore } from '@/lib/stores';`,
    ...(anyStateCard ? [`import { cn } from '@/lib/utils';`] : []),
  ];
  for (const model of [...tableEntities].sort()) {
    importLines.push(`import { get${model}Columns } from '@/modules/${def.name}/crud/${kebabCase(model)}.columns';`);
  }
  const hookNames = [
    ...[...usedEntities].sort().map((m) => `use${m}List`),
    ...[...summaryEntities].sort().map((m) => `use${m}Summary`),
    ...[...usedWorkflows].sort().map((w) => `use${pascalCase(w)}Counts`),
  ];
  if (hookNames.length > 0) {
    importLines.push(`import { ${hookNames.join(', ')} } from '@/modules/${def.name}/${def.name}.hooks';`);
  }
  for (const w of [...usedWorkflows].sort()) {
    importLines.push(`import { ${w}Machine } from '@/modules/${def.name}/workflows/${kebabCase(pascalCase(w))}.machine';`);
  }
  // The module's own row-action menu, reused by a queue with `actions: true`.
  for (const w of [...actionWorkflows].sort()) {
    importLines.push(
      `import { ${pascalCase(w)}RowActions } from '@/modules/${def.name}/workflows/${kebabCase(pascalCase(w))}-actions';`,
    );
  }
  for (const c of [...customComponents].sort()) {
    importLines.push(`import { ${c} } from '@/modules/${def.name}/custom/${kebabCase(c)}';`);
  }

  const pageFn = [
    `export default function Page() {`,
    `  const roles = useAuthStore((s) => s.user?.roles ?? NO_ROLES);`,
    ...view.variants.map(
      (variant, vi) =>
        `  if ([${variant.roles.map(q).join(', ')}].some((r) => roles.includes(r))) return <Variant${vi} />;`,
    ),
    `  return (`,
    `    <div className="flex h-full flex-col">`,
    `      <PageHeader title="${title}" description="No view is available for your role." />`,
    `    </div>`,
    `  );`,
    `}`,
  ].join('\n');

  const variantFns = view.variants
    .map((variant, vi) => renderViewVariant(def, title, variant, vi, listVariantEntities, workflowBySubject))
    .join('\n\n');

  const contents =
    `${importLines.join('\n')}\n\n` +
    `const NO_ROLES: string[] = [];\n\n` +
    `${pageFn}\n\n` +
    `${variantFns}\n`;

  return { path: `web/src/app/(app)/${def.name}/${view.route}/page.tsx`, contents };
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

function emitNav(def: ModuleDef, workflows: Workflow[] = [], views: View[] = []): EmitFile | null {
  if (!def.nav) return null;

  // A view route gets a nav item when it declares `nav` — roles = the union
  // of its variants' roles (anyone with a variant to see).
  const viewItems = views
    .filter((view) => view.nav)
    .map((view) => {
      const roles = [...new Set(view.variants.flatMap((v) => v.roles))].sort();
      return `    { id: '${view.route}', label: ${JSON.stringify(view.nav!.label)}, icon: ${NAV_ICON}, path: '/${def.name}/${view.route}', roles: [${roles
        .map((r) => `'${r}'`)
        .join(', ')}] },`;
    });

  // A workflow's diagram page gets an auto-appended nav item — roles = the
  // sorted union of its transitions' roles (anyone who can ever act on the
  // workflow may look at its map).
  const workflowItems = workflows.map((wf) => {
    const wfKebab = kebabCase(pascalCase(wf.name));
    const roles = [...new Set(wf.transitions.flatMap((t) => t.roles))].sort();
    return `    { id: 'workflows/${wfKebab}', label: ${JSON.stringify(label(wf.name))}, icon: ${NAV_ICON}, path: '/${def.name}/workflows/${wfKebab}', roles: [${roles
      .map((r) => `'${r}'`)
      .join(', ')}] },`;
  });

  // Every module's data-model page — admin surface, last in the section.
  const erdItem =
    `    { id: 'system/erd', label: 'Data Model', icon: ${NAV_ICON}, path: '/${def.name}/system/erd', roles: ['ADMIN'] },`;

  const items = [
    ...viewItems,
    ...def.nav.items.map(
      (item) =>
        `    { id: '${item.to}', label: ${JSON.stringify(item.label)}, icon: ${NAV_ICON}, path: '/${def.name}/${item.to}', roles: [${item.roles
          .map((r) => `'${r}'`)
          .join(', ')}] },`,
    ),
    ...workflowItems,
    erdItem,
  ].join('\n');

  const contents =
    `import { ${NAV_ICON} } from 'lucide-react';\n` +
    `import type { NavSection } from '@/config/nav.types';\n\n` +
    `/** The ${def.name} module's sidebar section — the nav pin, projected from \`def.nav\`.\n` +
    ` *  Installing the module appends this to the chassis nav registry (modules.registry.ts). */\n` +
    `export const ${def.name}Nav: NavSection = {\n` +
    `  id: '${def.name}',\n` +
    `  label: ${JSON.stringify(def.nav.section)},\n` +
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
    `import { ${model}List } from '@/modules/${def.name}/crud/${kebab}-list';\n\n` +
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
/**
 * The public storefront pages.
 *
 * They live in their own route group, `(shop)`, whose layout does NOT wrap
 * children in AuthProvider/AuthGuard — that is the entire mechanism by which
 * they are public. Nothing here may assume a session.
 *
 * Data comes from the narrowed `/shop/*` endpoints, so a page physically
 * cannot render a field the def did not publish.
 */
function emitShopPages(def: ModuleDef, sf: StorefrontDef): EmitFile[] {
  const product = sf.product.entity;
  const brand = label(def.name);
  const api = `\${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'}`;

  const shopApi =
    `'use client';\n\n` +
    `const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';\n` +
    `const BASE = \`\${API_URL}/apis/v1/${def.name}/shop\`;\n\n` +
    `/** Public reads — no credentials, because these routes take none. */\n` +
    `async function get<T>(path: string): Promise<T> {\n` +
    `  const res = await fetch(\`\${BASE}\${path}\`, { cache: 'no-store' });\n` +
    `  if (!res.ok) throw new Error(\`Request failed (\${res.status})\`);\n` +
    `  return res.json() as Promise<T>;\n` +
    `}\n\n` +
    `export interface ShopVariantDto {\n` +
    `  id: string;\n  ${sf.variant.label ?? 'label'}?: string | null;\n  ${sf.variant.price}: number;\n` +
    (sf.variant.stock ? `  ${sf.variant.stock}?: number | null;\n` : '') +
    `  ${lowerFirst(sf.product.entity)}?: {\n` +
    `    ${sf.product.title}: string;\n    ${sf.product.slug}: string;\n` +
    (sf.product.image ? `    ${sf.product.image}?: string | null;\n` : '') +
    `  } | null;\n` +
    `}\n\n` +
    `export interface ShopProductDto {\n` +
    `  id: string;\n  ${sf.product.title}: string;\n  ${sf.product.slug}: string;\n` +
    (sf.product.image ? `  ${sf.product.image}?: string | null;\n` : '') +
    (sf.product.description ? `  ${sf.product.description}?: string | null;\n` : '') +
    `  ${pluralize(lowerFirst(sf.variant.entity))}?: ShopVariantDto[];\n` +
    `}\n\n` +
    `/** Public bytes for a published image key — served by the shop's own\n` +
    ` *  reference-checked route, not the authenticated proxy the back office\n` +
    ` *  uses (a shopper has no session, so that one 401s). */\n` +
    `export const shopFileUrl = (key: string) => \`\${BASE}/files/\${encodeURIComponent(key)}\`;\n\n` +
    `export const shopApi = {\n` +
    `  products: (q: string) =>\n` +
    `    get<{ data: ShopProductDto[] }>(\`/${pluralize(kebabCase(product))}?limit=24\${q ? \`&q=\${encodeURIComponent(q)}\` : ''}\`),\n` +
    `  product: (slug: string) => get<ShopProductDto>(\`/${pluralize(kebabCase(product))}/\${encodeURIComponent(slug)}\`),\n` +
    `  variant: (id: string) => get<ShopVariantDto>(\`/${pluralize(kebabCase(sf.variant.entity))}/\${encodeURIComponent(id)}\`),\n` +
    `  /** The chassis session — same cookie the back office uses. */\n` +
    `  signIn: async (email: string, password: string) => {\n` +
    `    const res = await fetch(\`\${API_URL}/apis/v1/auth/login\`, {\n` +
    `      method: 'POST',\n` +
    `      headers: { 'Content-Type': 'application/json' },\n` +
    `      credentials: 'include',\n` +
    `      body: JSON.stringify({ email, password }),\n` +
    `    });\n` +
    `    if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? 'Sign in failed');\n` +
    `  },\n` +
    `  registerAccount: async (name: string, email: string, password: string) => {\n` +
    `    const res = await fetch(\`\${BASE}/register\`, {\n` +
    `      method: 'POST',\n` +
    `      headers: { 'Content-Type': 'application/json' },\n` +
    `      credentials: 'include',\n` +
    `      body: JSON.stringify({ name, email, password }),\n` +
    `    });\n` +
    `    if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? 'Registration failed');\n` +
    `  },\n` +
    `  /** The signed-in shopper's own orders — row scoping decides which. */\n` +
    `  myOrders: async () => {\n` +
    `    const res = await fetch(\`\${API_URL}/apis/v1/${def.name}/${pluralize(kebabCase(sf.checkout.order))}?limit=25\`, {\n` +
    `      credentials: 'include',\n` +
    `      cache: 'no-store',\n` +
    `    });\n` +
    `    if (!res.ok) throw new Error('Not signed in');\n` +
    `    return res.json() as Promise<{ data: { id: string; orderNumber: string; placedAt: string; totalCents: number; state?: string }[] }>;\n` +
    `  },\n` +
    `  checkout: async (body: unknown) => {\n` +
    `    const res = await fetch(\`\${BASE}/checkout\`, {\n` +
    `      method: 'POST',\n` +
    `      headers: { 'Content-Type': 'application/json' },\n` +
    `      body: JSON.stringify(body),\n` +
    `    });\n` +
    `    const json = await res.json();\n` +
    `    if (!res.ok) throw new Error(json?.message ?? 'Checkout failed');\n` +
    `    return json as { id: string; orderNumber: string; totalCents: number };\n` +
    `  },\n` +
    `};\n`;

  const layout =
    `import { ShopShell } from '@/components/shop';\n\n` +
    `/**\n` +
    ` * (shop) — the PUBLIC frame. Note what is absent: no AuthProvider, no\n` +
    ` * AuthGuard. That absence is the mechanism; a shopper never signs in.\n` +
    ` */\n` +
    `export default function ShopLayout({ children }: { children: React.ReactNode }) {\n` +
    `  return <ShopShell brand="${brand}">{children}</ShopShell>;\n` +
    `}\n`;

  const catalog =
    `'use client';\n\n` +
    `import { useEffect, useState } from 'react';\n` +
    `import { ProductGrid } from '@/components/shop';\n` +
    `import type { ShopProduct } from '@/components/shop';\n` +
    `import { shopApi, shopFileUrl } from '@/modules/${def.name}/shop.api';\n\n` +
    `export default function CatalogPage() {\n` +
    `  const [query, setQuery] = useState('');\n` +
    `  const [products, setProducts] = useState<ShopProduct[]>([]);\n` +
    `  const [loading, setLoading] = useState(true);\n\n` +
    `  // Debounced because every keystroke is a server round-trip: the search\n` +
    `  // is a real query, not a filter over one fetched page.\n` +
    `  useEffect(() => {\n` +
    `    let cancelled = false;\n` +
    `    const timer = setTimeout(() => {\n` +
    `      setLoading(true);\n` +
    `      shopApi\n` +
    `        .products(query)\n` +
    `        .then((res) => {\n` +
    `          if (cancelled) return;\n` +
    `          setProducts(\n` +
    `            res.data.map((p) => ({\n` +
    `              id: p.id,\n` +
    `              title: p.${sf.product.title},\n` +
    `              slug: p.${sf.product.slug},\n` +
    (sf.product.image ? `              image: p.${sf.product.image} ? shopFileUrl(p.${sf.product.image}) : null,\n` : '') +
    (sf.product.description ? `              description: p.${sf.product.description},\n` : '') +
    `              fromCents: p.${pluralize(lowerFirst(sf.variant.entity))}?.length\n` +
    `                ? Math.min(...p.${pluralize(lowerFirst(sf.variant.entity))}.map((v) => v.${sf.variant.price}))\n` +
    `                : null,\n` +
    `            })),\n` +
    `          );\n` +
    `        })\n` +
    `        .catch(() => !cancelled && setProducts([]))\n` +
    `        .finally(() => !cancelled && setLoading(false));\n` +
    `    }, 250);\n` +
    `    return () => {\n` +
    `      cancelled = true;\n` +
    `      clearTimeout(timer);\n` +
    `    };\n` +
    `  }, [query]);\n\n` +
    `  return <ProductGrid products={products} query={query} onQueryChange={setQuery} loading={loading} />;\n` +
    `}\n`;

  const detail =
    `'use client';\n\n` +
    `import { use, useEffect, useState } from 'react';\n` +
    `import { ProductDetail } from '@/components/shop';\n` +
    `import type { ShopProductDetail } from '@/components/shop';\n` +
    `import { shopApi, shopFileUrl } from '@/modules/${def.name}/shop.api';\n\n` +
    `export default function ProductPage({ params }: { params: Promise<{ slug: string }> }) {\n` +
    `  const { slug } = use(params);\n` +
    `  const [product, setProduct] = useState<ShopProductDetail | null>(null);\n` +
    `  const [missing, setMissing] = useState(false);\n\n` +
    `  useEffect(() => {\n` +
    `    shopApi\n` +
    `      .product(slug)\n` +
    `      .then((p) =>\n` +
    `        setProduct({\n` +
    `          id: p.id,\n` +
    `          title: p.${sf.product.title},\n` +
    `          slug: p.${sf.product.slug},\n` +
    (sf.product.image ? `          image: p.${sf.product.image} ? shopFileUrl(p.${sf.product.image}) : null,\n` : '') +
    (sf.product.description ? `          description: p.${sf.product.description},\n` : '') +
    `          variants: (p.${pluralize(lowerFirst(sf.variant.entity))} ?? []).map((v) => ({\n` +
    `            id: v.id,\n` +
    (sf.variant.label ? `            label: v.${sf.variant.label},\n` : '') +
    `            priceCents: v.${sf.variant.price},\n` +
    (sf.variant.stock ? `            stock: v.${sf.variant.stock},\n` : '') +
    `          })),\n` +
    `        }),\n` +
    `      )\n` +
    `      .catch(() => setMissing(true));\n` +
    `  }, [slug]);\n\n` +
    `  if (missing) return <p className="py-16 text-center text-sm text-muted-foreground">Product not found.</p>;\n` +
    `  if (!product) return <div className="h-96 animate-pulse rounded-xl bg-muted" aria-hidden />;\n` +
    `  return <ProductDetail product={product} />;\n` +
    `}\n`;

  const cart =
    `'use client';\n\n` +
    `import { useEffect, useState } from 'react';\n` +
    `import { CartPanel, useCartStore } from '@/components/shop';\n` +
    `import type { ResolvedCartLine } from '@/components/shop';\n` +
    `import { shopApi, shopFileUrl } from '@/modules/${def.name}/shop.api';\n\n` +
    `export default function CartPage() {\n` +
    `  const lines = useCartStore((s) => s.lines);\n` +
    `  const [resolved, setResolved] = useState<ResolvedCartLine[]>([]);\n` +
    `  const [loading, setLoading] = useState(true);\n\n` +
    `  // The cart stores ids and quantities only, so every price shown here is\n` +
    `  // fetched now. A line whose variant no longer resolves is dropped.\n` +
    `  useEffect(() => {\n` +
    `    let cancelled = false;\n` +
    `    setLoading(true);\n` +
    `    Promise.all(\n` +
    `      lines.map(async (line) => {\n` +
    `        try {\n` +
    `          const v = await shopApi.variant(line.variantId);\n` +
    `          return {\n` +
    `            variantId: line.variantId,\n` +
    `            qty: line.qty,\n` +
    `            variant: {\n` +
    `              id: v.id,\n` +
    (sf.variant.label ? `              label: v.${sf.variant.label},\n` : '') +
    `              priceCents: v.${sf.variant.price},\n` +
    `              productTitle: v.${lowerFirst(sf.product.entity)}?.${sf.product.title} ?? 'Item',\n` +
    `              productSlug: v.${lowerFirst(sf.product.entity)}?.${sf.product.slug} ?? '',\n` +
    (sf.product.image ? `              image: v.${lowerFirst(sf.product.entity)}?.${sf.product.image}\n                ? shopFileUrl(v.${lowerFirst(sf.product.entity)}!.${sf.product.image}!)\n                : null,\n` : '') +
    `            },\n` +
    `          } as ResolvedCartLine;\n` +
    `        } catch {\n` +
    `          return null;\n` +
    `        }\n` +
    `      }),\n` +
    `    ).then((rows) => {\n` +
    `      if (cancelled) return;\n` +
    `      setResolved(rows.filter((r): r is ResolvedCartLine => r !== null));\n` +
    `      setLoading(false);\n` +
    `    });\n` +
    `    return () => {\n` +
    `      cancelled = true;\n` +
    `    };\n` +
    `  }, [lines]);\n\n` +
    `  return <CartPanel lines={resolved} loading={loading} />;\n` +
    `}\n`;

  const checkout =
    `'use client';\n\n` +
    `import { useEffect, useState } from 'react';\n` +
    `import { CheckoutForm, useCartStore } from '@/components/shop';\n` +
    `import type { ResolvedCartLine } from '@/components/shop';\n` +
    `import { shopApi } from '@/modules/${def.name}/shop.api';\n\n` +
    `export default function CheckoutPage() {\n` +
    `  const lines = useCartStore((s) => s.lines);\n` +
    `  const [resolved, setResolved] = useState<ResolvedCartLine[]>([]);\n\n` +
    `  // Same resolution as the cart: ids in, current prices out. The estimate\n` +
    `  // shown is over these; the charged total comes back from the server.\n` +
    `  useEffect(() => {\n` +
    `    let cancelled = false;\n` +
    `    Promise.all(\n` +
    `      lines.map(async (line) => {\n` +
    `        try {\n` +
    `          const v = await shopApi.variant(line.variantId);\n` +
    `          return {\n` +
    `            variantId: line.variantId,\n` +
    `            qty: line.qty,\n` +
    `            variant: {\n` +
    `              id: v.id,\n` +
    (sf.variant.label ? `              label: v.${sf.variant.label},\n` : '') +
    `              priceCents: v.${sf.variant.price},\n` +
    `              productTitle: v.${lowerFirst(sf.product.entity)}?.${sf.product.title} ?? 'Item',\n` +
    `              productSlug: v.${lowerFirst(sf.product.entity)}?.${sf.product.slug} ?? '',\n` +
    `            },\n` +
    `          } as ResolvedCartLine;\n` +
    `        } catch {\n` +
    `          return null;\n` +
    `        }\n` +
    `      }),\n` +
    `    ).then((rows) => {\n` +
    `      if (!cancelled) setResolved(rows.filter((r): r is ResolvedCartLine => r !== null));\n` +
    `    });\n` +
    `    return () => {\n` +
    `      cancelled = true;\n` +
    `    };\n` +
    `  }, [lines]);\n\n` +
    `  return <CheckoutForm lines={resolved} onPlace={shopApi.checkout} />;\n` +
    `}\n`;

  const signIn =
    `'use client';\n\n` +
    `import { useRouter } from 'next/navigation';\n` +
    `import { SignInForm } from '@/components/shop';\n` +
    `import { shopApi } from '@/modules/${def.name}/shop.api';\n\n` +
    `export default function SignInPage() {\n` +
    `  const router = useRouter();\n` +
    `  return (\n` +
    `    <SignInForm\n` +
    `      onSignIn={async (email, password) => {\n` +
    `        await shopApi.signIn(email, password);\n` +
    `        // refresh() so the header picks up the new session.\n` +
    `        router.replace('/shop/account');\n` +
    `        router.refresh();\n` +
    `      }}\n` +
    `    />\n` +
    `  );\n` +
    `}\n`;

  const registerPage =
    `'use client';\n\n` +
    `import { useRouter } from 'next/navigation';\n` +
    `import { RegisterForm } from '@/components/shop';\n` +
    `import { shopApi } from '@/modules/${def.name}/shop.api';\n\n` +
    `export default function RegisterPage() {\n` +
    `  const router = useRouter();\n` +
    `  return (\n` +
    `    <RegisterForm\n` +
    `      onRegister={async (name, email, password) => {\n` +
    `        // Registration signs you in, so this goes straight to the account.\n` +
    `        await shopApi.registerAccount(name, email, password);\n` +
    `        router.replace('/shop/account');\n` +
    `        router.refresh();\n` +
    `      }}\n` +
    `    />\n` +
    `  );\n` +
    `}\n`;

  const account =
    `'use client';\n\n` +
    `import { useEffect, useState } from 'react';\n` +
    `import { useRouter } from 'next/navigation';\n` +
    `import { AccountOrders } from '@/components/shop';\n` +
    `import type { AccountOrder } from '@/components/shop';\n` +
    `import { shopApi } from '@/modules/${def.name}/shop.api';\n\n` +
    `export default function AccountPage() {\n` +
    `  const router = useRouter();\n` +
    `  const [orders, setOrders] = useState<AccountOrder[]>([]);\n` +
    `  const [loading, setLoading] = useState(true);\n\n` +
    `  useEffect(() => {\n` +
    `    shopApi\n` +
    `      .myOrders()\n` +
    `      .then((res) =>\n` +
    `        setOrders(\n` +
    `          res.data.map((o) => ({\n` +
    `            id: o.id,\n` +
    `            reference: o.orderNumber,\n` +
    `            placedAt: o.placedAt,\n` +
    `            totalCents: o.totalCents,\n` +
    `            state: o.state,\n` +
    `          })),\n` +
    `        ),\n` +
    `      )\n` +
    `      // Not signed in is not an error here — it is the sign-in page.\n` +
    `      .catch(() => router.replace('/shop/login'))\n` +
    `      .finally(() => setLoading(false));\n` +
    `  }, [router]);\n\n` +
    `  return (\n` +
    `    <div className="space-y-6">\n` +
    `      <h1 className="text-xl font-semibold tracking-tight text-foreground">Your orders</h1>\n` +
    `      <AccountOrders orders={orders} loading={loading} />\n` +
    `    </div>\n` +
    `  );\n` +
    `}\n`;

  return [
    { path: `web/src/modules/${def.name}/shop.api.ts`, contents: shopApi },
    // Mounted at /shop, not /. The chassis owns `app/page.tsx`, and two pages
    // resolving to the same path is a Next routing conflict — the chassis one
    // silently wins, so the catalog would never render. A generated app is a
    // back office WITH a shop, and the URL says so.
    { path: `web/src/app/(shop)/shop/layout.tsx`, contents: layout },
    { path: `web/src/app/(shop)/shop/page.tsx`, contents: catalog },
    { path: `web/src/app/(shop)/shop/p/[slug]/page.tsx`, contents: detail },
    { path: `web/src/app/(shop)/shop/cart/page.tsx`, contents: cart },
    { path: `web/src/app/(shop)/shop/checkout/page.tsx`, contents: checkout },
    { path: `web/src/app/(shop)/shop/login/page.tsx`, contents: signIn },
    { path: `web/src/app/(shop)/shop/register/page.tsx`, contents: registerPage },
    { path: `web/src/app/(shop)/shop/account/page.tsx`, contents: account },
  ];
}

export function emitWeb(
  def: ModuleDef,
  workflows: Workflow[] = [],
  presentation: ModulePresentation = { ui: [], views: [] },
  scopes: Scope[] = [],
): EmitFile[] {
  const entities = normalizeEntities(def);
  const exposed = entities.filter(({ entity }) => entity.expose !== 'none');
  const workflowBySubject = new Map(workflows.map((wf) => [wf.subject, wf]));
  // Columns a transition or a scope writes — never hand-editable controls.
  // The reasons ride `generate`'s warned channel (see gen.ts), so a dropped
  // control is stated, not silently missing.
  const { dropped: machineWritten } = machineWrittenFormFields(def, workflows);

  // Per-role ui variants, grouped by entity and split by concern (a variant
  // may override list, form, or both).
  const listVariantsByEntity = new Map<string, UiVariant[]>();
  const formVariantsByEntity = new Map<string, UiVariant[]>();
  for (const v of presentation.ui) {
    for (const [key, map] of [
      ['list', listVariantsByEntity],
      ['form', formVariantsByEntity],
    ] as const) {
      if (!v[key]) continue;
      const arr = map.get(v.entity) ?? [];
      arr.push(v);
      map.set(v.entity, arr);
    }
  }

  const files: EmitFile[] = [
    emitSchema(def, entities, workflows, scopes),
    emitApiClient(def, entities, workflows),
    emitHooks(def, entities, workflows),
  ];

  if (anyMoneyFieldInUi(entities, workflows)) files.push(emitMoney(def));

  for (const { entity, fields } of exposed) {
    files.push(
      emitColumns(
        def,
        entity,
        fields,
        workflowBySubject.get(entity.model),
        listVariantsByEntity.get(entity.model) ?? [],
        presentation.labels?.[entity.model] ?? {},
      ),
    );
    // A `readonly` entity (no `create`/`update` op) gets no form: nothing to
    // submit, and its `ui.form` is typically empty/absent (the pilot's
    // `Category`), which would otherwise emit a form whose `toForm()` can't
    // satisfy the entity's full `<Model>CreateDto` shape.
    if (hasOp(entity, 'create') || hasOp(entity, 'update')) {
      files.push(
        emitForm(
          def,
          entity,
          fields,
          formVariantsByEntity.get(entity.model) ?? [],
          childrenOf(def).get(entity.model) ?? [],
          machineWritten.get(entity.model) ?? new Set(),
        ),
      );
    }
    files.push(
      emitList(
        def,
        entity,
        fields,
        (listVariantsByEntity.get(entity.model) ?? []).length > 0,
        workflowBySubject.get(entity.model),
      ),
    );
    files.push(emitRouteWrapper(def, entity));
  }

  // Every generated list page debounces its search box — and so does every
  // relation picker, whose search box is a query per keystroke without it.
  if (exposed.some(({ entity }) => hasOp(entity, 'list')) || optionTargetsFor(def, workflows).length > 0) {
    files.push(emitUseDebounced());
  }

  // Workflow surface, after the entity files, in declaration order.
  if (workflows.length > 0) files.push(emitWorkflowDiagramShared());
  for (const wf of workflows) {
    const subjectFields = entities.find(({ entity }) => entity.model === wf.subject)!.fields;
    files.push(emitWorkflowMachineWeb(def, wf));
    files.push(emitWorkflowActions(def, wf));
    files.push(emitWorkflowTransitionDialog(def, wf, subjectFields));
    files.push(emitWorkflowHistoryDialog(def, wf));
    files.push(emitWorkflowDiagramPage(def, wf));
  }

  // Data model — every module gets its ERD page (spec: Phase A).
  files.push(emitErdShared());
  files.push(emitModuleErd(def, workflows));
  files.push(emitErdPage(def));

  // Views, after the workflow surface (their blocks compose both).
  const listVariantEntities = new Set(listVariantsByEntity.keys());
  if (presentation.storefront) files.push(...emitShopPages(def, presentation.storefront));

  for (const view of presentation.views) {
    files.push(emitViewPage(def, view, listVariantEntities, workflowBySubject));
  }

  const nav = emitNav(def, workflows, presentation.views);
  if (nav) files.push(nav);

  return files;
}
