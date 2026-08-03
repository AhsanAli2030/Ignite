/**
 * Prisma emitter — the first real `(def) -> code` emitter (spec's
 * "Generator architecture", "prisma model" emitter).
 *
 * `emitPrisma(def)` turns a `ModuleDef`'s entities into one `.prisma` file:
 * a `model` block per entity, plus any `enum` blocks referenced. It is a
 * pure `(def) => EmitFile` — no filesystem access, no timestamps, no
 * randomness — so the same def always yields byte-identical output (the
 * "Round-trip & seams" zero-diff-regen guarantee).
 *
 * Field-level rendering (type, `@unique`, optional `?`, `@default`, and the
 * relation's two-line FK+`@relation`) is never re-implemented here — every
 * field line comes from `fieldRegistry[type].prisma(nf)` (./../fields.ts).
 * This file only does the part those per-field fragments can't: assembling
 * a whole model (`id` first, declaration-order fields, audit columns,
 * `createdAt`/`updatedAt`, back-relation arrays, `@@index`es), and
 * column-aligning the assembled lines to match Prisma's own formatting —
 * see `alignFieldLines` below.
 *
 * See:
 *  - docs/superpowers/specs/2026-07-26-module-generator-design.md
 *    ("Draft Prisma (pilot output)") — the exact target `emitPrisma(pilot)`
 *    must reproduce field-for-field, alignment included.
 *  - docs/superpowers/plans/2026-07-26-module-generator.md (Task 4).
 *  - `../def.ts` (`ModuleDef`/`EntityDef`/`NormalizedField`/`EmitFile`) and
 *    `../fields.ts` (`normalizeField`, `fieldRegistry`) — consumed, not
 *    duplicated.
 *  - `../banner.ts` — emitters return plain, banner-less `contents`; only
 *    the writer stamps a `[gen]` file at write time. This file must never
 *    import `banner`/`stamp`.
 */
import type { EntityDef, EmitFile, ModuleDef, NormalizedField } from '../def';
import { childrenOf } from '../def';
import { fieldRegistry, normalizeField, pascalCase } from '../fields';
import type { Workflow } from '../workflow';

// ---------------------------------------------------------------------------
// FieldLine — one alignable Prisma field line, split into its three parts.
// ---------------------------------------------------------------------------

/**
 * One Prisma field line, pre-alignment: `name` and `type` are always single
 * whitespace-free tokens; `rest` is everything after the type (attributes),
 * verbatim — '' when the line has nothing to align (e.g. `name  String`).
 */
interface FieldLine {
  name: string;
  type: string;
  rest: string;
}

/**
 * Splits one `fieldRegistry[*].prisma(nf)` output line — or a directly
 * assembled line this emitter builds itself (`id`, audit columns,
 * `createdAt`/`updatedAt`, a back-relation array) — into a `FieldLine`.
 *
 * Every such line follows `<name><spaces><type>[ <attrs...>]`: name and
 * type never contain whitespace, but `attrs` can (`@relation(fields: [x],
 * references: [id], onDelete: Y)`), so only the first two tokens are split
 * out and everything after is kept as one verbatim chunk.
 */
function parseFieldLine(raw: string): FieldLine {
  const m = /^(\S+)\s+(\S+)(?:\s+(.+))?$/.exec(raw.trim());
  if (!m) throw new Error(`prisma emitter: could not parse field line "${raw}"`);
  const [, name, type, rest] = m;
  return { name, type, rest: rest ?? '' };
}

/**
 * Column-aligns a model's field lines the way the spec's draft Prisma does
 * (matching `prisma format`'s own convention): the name column is padded to
 * the widest field name in the block + 1 space, and the type column to the
 * widest type token + 1 space — but a line with no trailing attrs is left
 * without trailing whitespace (no padding after its type) rather than
 * padded out to nothing. Both widths are computed once per model, over
 * every line in that model (id, declared fields, audit, timestamps, and any
 * back-relation arrays) — a global, not per-field, alignment.
 */
function alignFieldLines(lines: FieldLine[]): string[] {
  const nameWidth = Math.max(...lines.map((l) => l.name.length)) + 1;
  const typeWidth = Math.max(...lines.map((l) => l.type.length)) + 1;
  return lines.map(({ name, type, rest }) => {
    const namePad = name.padEnd(nameWidth);
    return rest ? `  ${namePad}${type.padEnd(typeWidth)}${rest}` : `  ${namePad}${type}`;
  });
}

// ---------------------------------------------------------------------------
// Back-relations — the target ("one") side of a relation never authors its
// own array field; it's derived from every *other* entity's relation fields.
// ---------------------------------------------------------------------------

function lowerFirst(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toLowerCase() + s.slice(1);
}

/**
 * Minimal English pluralizer for a back-relation array field name (e.g.
 * `Product` -> `products`, `Category` -> `categories`). Model names are
 * simple PascalCase nouns, not arbitrary text, so this only needs to cover
 * the common suffix rules — not a general-purpose inflector.
 */
function pluralize(word: string): string {
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}

/** e.g. source model `Product` -> back-relation field `products`. */
function backRelationFieldName(sourceModel: string): string {
  return pluralize(lowerFirst(sourceModel));
}

// ---------------------------------------------------------------------------
// enum blocks
// ---------------------------------------------------------------------------

function renderEnum(name: string, values: string[]): string {
  const members = values.map((v) => `  ${v}`).join('\n');
  return `enum ${name} {\n${members}\n}`;
}

// ---------------------------------------------------------------------------
// model blocks
// ---------------------------------------------------------------------------

/**
 * Assembles + aligns one entity's `model` block. `fields` is the entity's
 * fields already normalized (declaration order preserved), so relation
 * fields can be told apart from scalars without re-parsing shorthand.
 * `workflowLines` is the generated `state` column when this entity is a
 * workflow's subject — placed after the declared fields, before audit/
 * timestamps, since it's generator-owned rather than authored.
 */
function renderModel(
  entity: EntityDef,
  fields: NormalizedField[],
  backRelations: FieldLine[],
  enumNameByFieldAndEntity: Map<string, string>,
  workflowLines: FieldLine[] = [],
): string {
  const lines: FieldLine[] = [parseFieldLine('id  String @id @default(cuid())')];
  const relationFkNames: string[] = [];

  for (const nf of fields) {
    let fragment = fieldRegistry[nf.type].prisma(nf);
    // Replace simple enum name with entity-prefixed name
    if (nf.type === 'enum') {
      const simpleEnumName = pascalCase(nf.name);
      const prefixedEnumName = enumNameByFieldAndEntity.get(`${nf.name}:${entity.model}`)!;
      fragment = fragment.replace(simpleEnumName, prefixedEnumName);
    }
    for (const rawLine of fragment.split('\n')) lines.push(parseFieldLine(rawLine));
    if (nf.type === 'relation') relationFkNames.push(`${nf.name}Id`);
  }

  lines.push(...workflowLines);

  if (entity.audit) {
    lines.push(parseFieldLine('createdById  String?'));
    lines.push(parseFieldLine('updatedById  String?'));
  }

  lines.push(parseFieldLine('createdAt  DateTime @default(now())'));
  lines.push(parseFieldLine('updatedAt  DateTime @updatedAt'));

  lines.push(...backRelations);

  const fieldBlock = alignFieldLines(lines).join('\n');
  const indexBlock = relationFkNames.map((fk) => `  @@index([${fk}])`).join('\n');
  const body = indexBlock ? `${fieldBlock}\n\n${indexBlock}` : fieldBlock;

  return `model ${entity.model} {\n${body}\n}`;
}

// ---------------------------------------------------------------------------
// Workflow history models — one `<WfPascal>Transition` block per workflow
// (spec: docs/superpowers/specs/2026-07-30-workflow-codegen-design.md).
// `actorId` is a plain string like the audit columns — no User relation, no
// identity pin. `from`/`to` share the subject's generated state enum.
// ---------------------------------------------------------------------------

function renderTransitionModel(wf: Workflow): string {
  const subjectField = lowerFirst(wf.subject);
  const stateEnum = `${wf.subject}State`;
  const lines: FieldLine[] = [
    parseFieldLine('id  String @id @default(cuid())'),
    parseFieldLine(`${subjectField}Id  String`),
    parseFieldLine(
      `${subjectField}  ${wf.subject} @relation(fields: [${subjectField}Id], references: [id], onDelete: Cascade)`,
    ),
    parseFieldLine(`from  ${stateEnum}`),
    parseFieldLine(`to  ${stateEnum}`),
    parseFieldLine('action  String'),
    parseFieldLine('actorId  String'),
    parseFieldLine('note  String? @db.Text'),
    parseFieldLine('createdAt  DateTime @default(now())'),
  ];
  const fieldBlock = alignFieldLines(lines).join('\n');
  return `model ${pascalCase(wf.name)}Transition {\n${fieldBlock}\n\n  @@index([${subjectField}Id])\n}`;
}

// ---------------------------------------------------------------------------
// emitPrisma
// ---------------------------------------------------------------------------

/**
 * Projects a `ModuleDef` into its `.prisma` schema file — one `model` block
 * per entity (stable, declaration order), plus any referenced `enum`
 * blocks. Pure: assumes `def` already passed `validateDef` (relation
 * targets exist, every relation has an explicit `onDelete`, etc.) and
 * performs no filesystem I/O and no validation of its own.
 *
 * Returns a `[gen]` `EmitFile` — `owned` is intentionally omitted (not set
 * to `false`), matching the writer's contract that `[gen]` files carry no
 * `owned` key at all.
 */
export function emitPrisma(def: ModuleDef, workflows: Workflow[] = []): EmitFile {
  // Normalize every entity's fields once; reused by both passes below.
  const normalized = def.entities.map((entity) => ({
    entity,
    fields: Object.entries(entity.fields).map(([name, raw]) => normalizeField(name, raw)),
  }));

  // `parentModel.childModel` -> the back-relation name the def asked for.
  const childAliases = new Map<string, string>();
  for (const [parent, kids] of childrenOf(def)) {
    for (const kid of kids) childAliases.set(`${parent}.${kid.entity}`, kid.as);
  }

  // Pass 1 — back-relation array lines, keyed by target model. A relation
  // field is only ever authored on its owning ("many") side; the target
  // ("one") side's array field is always derived, never authored.
  const backRelationsByModel = new Map<string, FieldLine[]>();
  for (const { entity, fields } of normalized) {
    for (const nf of fields) {
      if (nf.type !== 'relation' || !nf.relation) continue;
      // An external target's model lives in another module's schema file —
      // its back-reference is wired there via an identity pin (see
      // `../manifest.ts`'s `identityPins`), never emitted into this file.
      if (nf.external) continue;
      // A declared child names its own back-relation via `as`, so the Prisma
      // field, the API `include`, the response key and the nested write
      // payload are all the same word. Renaming it on the way out instead
      // would mean a mapping step on every read path.
      const declaredAs = childAliases.get(`${nf.relation}.${entity.model}`);
      const line: FieldLine = {
        name: declaredAs ?? backRelationFieldName(entity.model),
        type: `${entity.model}[]`,
        rest: '',
      };
      const list = backRelationsByModel.get(nf.relation);
      if (list) list.push(line);
      else backRelationsByModel.set(nf.relation, [line]);
    }
  }

  // Pass 1b — map field → prefixed enum name to avoid collisions when
  // multiple entities have same-named fields with different values.
  // E.g. Driver.status (ACTIVE|INACTIVE|SUSPENDED) → DriverStatus,
  // Trip.status (REQUESTED|...) → TripStatus.
  const enumNameByFieldAndEntity = new Map<string, string>(); // "fieldName:EntityModel" → "EntityModelFieldName"
  const enumsByName = new Map<string, string[]>(); // "DriverStatus" → values
  for (const { entity, fields } of normalized) {
    for (const nf of fields) {
      if (nf.type !== 'enum' || !nf.values) continue;
      const enumName = `${entity.model}${pascalCase(nf.name)}`;
      enumNameByFieldAndEntity.set(`${nf.name}:${entity.model}`, enumName);
      enumsByName.set(enumName, nf.values);
    }
  }

  // Pass 2 — enum blocks, in encounter order, deduped by generated name.
  const enumBlocks: string[] = [];
  const seenEnumNames = new Set<string>();
  for (const { entity, fields } of normalized) {
    for (const nf of fields) {
      if (nf.type !== 'enum' || !nf.values) continue;
      const enumName = enumNameByFieldAndEntity.get(`${nf.name}:${entity.model}`)!;
      if (seenEnumNames.has(enumName)) continue;
      seenEnumNames.add(enumName);
      enumBlocks.push(renderEnum(enumName, nf.values));
    }
  }

  // Pass 2b — workflow state enums, after the field enums, in workflow
  // declaration order. Named by the same entity-prefixed convention
  // (`<Subject>State` = subject model + pascal of the fixed `state` column);
  // collision with a field enum is impossible because the validator rejects a
  // subject authoring its own `state` field.
  for (const wf of workflows) {
    enumBlocks.push(renderEnum(`${wf.subject}State`, wf.states));
  }

  // Workflow back-relations: the subject carries the history array
  // (`leaveApprovalTransitions LeaveApprovalTransition[]`), derived exactly
  // like an entity relation's back-array.
  for (const wf of workflows) {
    const line: FieldLine = {
      name: backRelationFieldName(`${pascalCase(wf.name)}Transition`),
      type: `${pascalCase(wf.name)}Transition[]`,
      rest: '',
    };
    const list = backRelationsByModel.get(wf.subject);
    if (list) list.push(line);
    else backRelationsByModel.set(wf.subject, [line]);
  }

  // Pass 3 — one `model` block per entity, in declaration order. A workflow
  // subject additionally gains the generated `state` column.
  const workflowBySubject = new Map(workflows.map((wf) => [wf.subject, wf]));
  const modelBlocks = normalized.map(({ entity, fields }) => {
    const wf = workflowBySubject.get(entity.model);
    const workflowLines = wf
      ? [parseFieldLine(`state  ${entity.model}State @default(${wf.initial})`)]
      : [];
    return renderModel(
      entity,
      fields,
      backRelationsByModel.get(entity.model) ?? [],
      enumNameByFieldAndEntity,
      workflowLines,
    );
  });

  // Pass 4 — workflow history models, after every entity model.
  const transitionBlocks = workflows.map(renderTransitionModel);

  const contents = `${[...enumBlocks, ...modelBlocks, ...transitionBlocks].join('\n\n')}\n`;

  return { path: `api/prisma/schema/${def.name}.prisma`, contents };
}
