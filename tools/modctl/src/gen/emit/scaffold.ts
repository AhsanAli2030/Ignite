/**
 * Scaffold emitter — the `[owned]` half of the generator's output: seam
 * stubs, the seam contract, and the seed skeleton (spec's "Canonical file
 * layout", the `[owned]` rows; "Round-trip & seams").
 *
 * Every `EmitFile` this file returns carries `owned: true`. Per `../writer.ts`'s
 * contract, an `owned` file is written **once** — the first time `module:gen`
 * runs and the path doesn't exist yet — and never touched again on any later
 * regen, no matter how the def changes. That's the generator's whole "seam"
 * thesis made concrete: `[gen]` files (prisma/api/web — Tasks 4-6) are
 * disposable and fully rewritten every run; the handful of files this module
 * scaffolds are the bespoke, hand- (or AI-) authored 15-35% that survives
 * forever. `emitScaffolds` itself is still a pure `(def) => EmitFile[]` (no
 * filesystem access) — "owned" only changes how `../writer.ts` treats the
 * *result*, not how this file computes it.
 *
 * **Seam signature inference (this file's one real judgment call):** the
 * only established "seam use site" convention in the generator today is
 * `../emit/web.ts`'s own `labelSeamsByField`/`renderLabelSeamColumn` — a seam
 * named `<field>Label` is called as `seam(row.original)` (a DataTable cell)
 * and expected to return `'in' | 'low' | 'out'`. Confirmed by reading
 * `../emit/api.ts` and `../emit/prisma.ts` in full: neither references
 * `entity.seams` anywhere (only their own header comments mention the spec
 * section title) — so every seam this generator can meet today is a web
 * seam, and `inferLabelSeam` below mirrors that one convention exactly.
 * Anything not matching it (no established use site yet) falls back to a
 * safe, always-typechecking generic stub (`inferGenericSeam`) rather than
 * guessing a shape with no evidence behind it.
 *
 * **The API seam file is scaffolded as a header-only placeholder, never a
 * stub with `stockLabel` in it.** `stockLabel` is a web/column seam (its only
 * caller is `product.columns.tsx`); nothing generated on the API side reads
 * `entity.seams` at all (see the confirmation above), so there is no
 * api-side call site to infer a signature from. It is still scaffolded
 * (rather than omitted) so a future bespoke server-side function (order
 * totals, a status state machine — spec's own "later" examples) has an
 * obvious, already-`[owned]` home from day one without a further generator
 * change, matching the spec's "exactly one `[owned]` `*.seams.ts` per side"
 * framing.
 *
 * See:
 *  - docs/superpowers/specs/2026-07-26-module-generator-design.md
 *    ("Round-trip & seams", "Canonical file layout").
 *  - docs/superpowers/plans/2026-07-26-module-generator.md (Task 7).
 *  - `../def.ts` (`ModuleDef`/`EntityDef`/`EmitFile`) and `../fields.ts`
 *    (`normalizeField`, `pascalCase`) — consumed, not duplicated.
 *  - `../banner.ts` / `../writer.ts` — `owned: true` files are written
 *    verbatim, with no banner/checksum (they're meant to be hand-edited, so
 *    they never carry a "do not edit" notice). This file must never import
 *    `banner`/`stamp`.
 *
 * Every `EmitFile` returned here carries `owned: true` — the opposite
 * convention of `emitPrisma`/`emitApi`/`emitWeb`, which omit the key
 * entirely for their (always `[gen]`) output.
 */
import type { EntityDef, EmitFile, ModuleDef, NormalizedField } from '../def';
import { childrenOf, normalizeChildren } from '../def';
import {
  computeSeamName,
  fieldRegistry,
  normalizeEntityFields,
  normalizeField,
  pascalCase,
  resolveRelationLabels,
} from '../fields';
import type { Workflow } from '../workflow';

/** The `Badge` variants a seam may select (apps/web/src/components/ui/badge.tsx). */
const BADGE_TONES = `'default' | 'secondary' | 'destructive' | 'outline'`;

function lowerFirst(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toLowerCase() + s.slice(1);
}

// ---------------------------------------------------------------------------
// Seam signature inference
// ---------------------------------------------------------------------------

/** A fully-resolved stub to render: the entity that declared the seam, its
 *  inferred parameter/return types, and a one-line intent description (also
 *  used verbatim for the seam's `*.seams.contract.md` entry). */
interface SeamSpec {
  name: string;
  paramName: string;
  paramType: string;
  returnType: string;
  intent: string;
}

/**
 * The one seam "use site" convention the generator knows today, mirroring
 * `../emit/web.ts`'s own `labelSeamsByField`: a seam named `<field>Label`
 * whose owning entity has a numeric (`int`/`money`) field named `<field>`
 * renders that field's DataTable column via a `Badge`-wrapped
 * `'in' | 'low' | 'out'`, calling the seam with the whole row
 * (`<seam>(row.original)`, `row.original` being that entity's DTO). The
 * scaffolded parameter is deliberately the *narrowest* structural shape the
 * seam actually reads (`{ <field>: number }`), not the full DTO — the same
 * minimal-coupling shape the brief's own `stockLabel` example uses — so this
 * `[owned]` file never needs to import anything from the `[gen]`
 * `<name>.schema.ts` it's expected to outlive. Returns `null` when the name
 * doesn't end in `Label`, or the stripped field isn't one of this entity's
 * own numeric fields (nothing to infer from).
 */
function inferLabelSeam(entity: EntityDef, seamName: string): SeamSpec | null {
  if (!seamName.endsWith('Label')) return null;
  const fieldName = lowerFirst(seamName.slice(0, -'Label'.length));
  const raw = entity.fields[fieldName];
  if (raw === undefined) return null;

  const nf = normalizeField(fieldName, raw);
  const numeric = nf.type === 'int' || nf.type === 'money';
  if (!numeric && nf.type !== 'enum') return null;

  const paramName = lowerFirst(entity.model);
  const returnType = `{ text: string; tone: ${BADGE_TONES} }`;

  // The column renders `<Badge variant={tone}>{text}</Badge>`, so text and
  // colour are chosen independently — see `../emit/web.ts`'s seam-convention
  // comment for why the older `'in' | 'low' | 'out'` contract was replaced.
  return {
    name: seamName,
    paramName,
    paramType: numeric ? `{ ${fieldName}: number }` : `{ ${fieldName}: string }`,
    returnType,
    intent: numeric
      ? `${seamName}(${paramName}) → { text, tone }: band the ${fieldName} number, ` +
        `e.g. <= 0 → destructive, a low threshold → secondary, else default.`
      : `${seamName}(${paramName}) → { text, tone }: humanize the ${fieldName} enum ` +
        `(SCREAMING_SNAKE → "Title Case") and pick a Badge tone per value.`,
  };
}

/**
 * Fallback for a seam name with no established use-site convention (nothing
 * in this pilot exercises this path — `stockLabel` is the only declared
 * seam, and it matches `inferLabelSeam` above). Always produces a safe,
 * always-typechecking stub instead of failing `module:gen` outright on an
 * unrecognized name; a human corrects the signature by hand once there's a
 * real call site to match (this file is `[owned]` — never regenerated), so
 * guessing wrong here costs nothing except a `// TODO(seam)` a person will
 * read anyway.
 */
function inferGenericSeam(seamName: string): SeamSpec {
  return {
    name: seamName,
    paramName: 'input',
    paramType: 'unknown',
    returnType: 'unknown',
    intent: `${seamName}(...): no inferred use-site convention yet — describe intent + fix the signature by hand.`,
  };
}

function inferSeam(entity: EntityDef, seamName: string): SeamSpec {
  return inferLabelSeam(entity, seamName) ?? inferGenericSeam(seamName);
}

/** Every seam name declared across every entity, in declaration order,
 *  deduplicated (first entity to name a given seam wins — no def in this
 *  generator's scope declares the same seam name twice, but one stub per
 *  *name* is the contract regardless). */
function collectSeams(def: ModuleDef): SeamSpec[] {
  const seen = new Set<string>();
  const specs: SeamSpec[] = [];
  for (const entity of def.entities) {
    for (const seamName of entity.seams ?? []) {
      if (seen.has(seamName)) continue;
      seen.add(seamName);
      specs.push(inferSeam(entity, seamName));
    }
  }
  return specs;
}

// ---------------------------------------------------------------------------
// web/src/modules/<name>/<name>.seams.ts — one typed stub per seam name.
// ---------------------------------------------------------------------------

/**
 * One stub: a `// TODO(seam): <intent>` line (spec's "Round-trip & seams"
 * describes exactly this shape) followed by the typed function. For
 * `stockLabel` this renders the brief's required text byte-for-byte —
 * `export function stockLabel(product: { stock: number }): 'in' | 'low' | 'out' {`
 * / `  throw new Error('unimplemented: stockLabel');` / `}` — the leading
 * comment only adds context; it doesn't change the function's own signature
 * or body, so "exactly compatible with web.ts's usage" still holds.
 */
function renderSeamStub(seam: SeamSpec): string {
  return (
    `// TODO(seam): ${seam.intent}\n` +
    `export function ${seam.name}(${seam.paramName}: ${seam.paramType}): ${seam.returnType} {\n` +
    `  throw new Error('unimplemented: ${seam.name}');\n` +
    `}`
  );
}

function emitWebSeams(def: ModuleDef, seams: SeamSpec[]): EmitFile {
  const contents =
    `/**\n` +
    ` * [owned] Bespoke web-side seam functions for the "${def.name}" module.\n` +
    ` * Scaffolded once by \`module:gen\` — this file is never regenerated or\n` +
    ` * overwritten, so it's yours to fill in and keep. See ./${def.name}.seams.contract.md\n` +
    ` * for what each function below is expected to do.\n` +
    ` */\n\n` +
    `${seams.map(renderSeamStub).join('\n\n')}\n`;
  return { path: `web/src/modules/${def.name}/seams/${def.name}.seams.ts`, contents, owned: true };
}

// ---------------------------------------------------------------------------
// api/src/<name>/<name>.seams.ts — reserved placeholder (see file header).
// ---------------------------------------------------------------------------

/** One compute seam: the field it fills, and the signature the generated
 *  service calls it with. */
interface ComputeSpec {
  name: string;
  model: string;
  field: string;
  params: string;
  returnType: string;
  intent: string;
}

/**
 * A compute stub per `computed` field, across every entity.
 *
 * A parent (an entity with `children`) receives its already-resolved child
 * arrays after the dto, because that is the only moment the arithmetic can
 * see them. A leaf takes just its own row.
 */
function collectComputeSpecs(def: ModuleDef): ComputeSpec[] {
  const labels = resolveRelationLabels(def);
  const specs: ComputeSpec[] = [];
  for (const entity of def.entities) {
    const computed = entity.computed ?? [];
    if (computed.length === 0) continue;
    const fields = normalizeEntityFields(entity, labels);
    const children = normalizeChildren(entity, def);
    const nestedVia = [...childrenOf(def).values()].flat().find((c) => c.entity === entity.model);

    // A nested child's own row type is its `CreateNested` shape; a top-level
    // entity's is its `CreateDto`.
    const dtoType = nestedVia ? `${entity.model}CreateNestedDto` : `${entity.model}CreateDto`;
    const extraParams = children.map((c) => `${c.as}: ${c.entity}Resolved[]`);

    for (const field of computed) {
      const nf = fields.find((f) => f.name === field) as NormalizedField;
      specs.push({
        name: computeSeamName(entity.model, field),
        model: entity.model,
        field,
        params: [`dto: ${dtoType}`, ...extraParams, 'tx: TxClient'].join(', '),
        returnType: `Promise<${fieldRegistry[nf.type].tsType(nf).split(': ').slice(1).join(': ')}>`,
        intent:
          children.length > 0
            ? `${computeSeamName(entity.model, field)}(dto, ${children.map((c) => c.as).join(', ')}) -> ` +
              `${entity.model}.${field} from the record and its resolved rows.`
            : `${computeSeamName(entity.model, field)}(dto) -> ${entity.model}.${field} from the row's own values.`,
      });
    }
  }
  return specs;
}

/** Types the compute stubs mention, so the seams file can import them. */
function computeSeamImports(def: ModuleDef, specs: ComputeSpec[]): string[] {
  const types = new Set<string>();
  const nestedModels = new Set([...childrenOf(def).values()].flat().map((c) => c.entity));
  for (const spec of specs) {
    types.add(nestedModels.has(spec.model) ? `${spec.model}CreateNestedDto` : `${spec.model}CreateDto`);
    const entity = def.entities.find((e) => e.model === spec.model) as EntityDef;
    for (const c of normalizeChildren(entity, def)) types.add(`${c.entity}Resolved`);
  }
  return [...types].sort();
}

/**
 * `api/src/<name>/<name>.seams.ts` — the server-side `[owned]` seams file.
 *
 * It used to be an empty placeholder whose own header said nothing imported
 * it. As of computed fields that is no longer true: the generated service
 * imports a `compute<Model><Field>` from here for every computed column.
 *
 * The stubs THROW. A stub that returned `0` would silently write zero into a
 * money column, which is precisely the failure computed fields exist to
 * prevent — better an obvious 500 on the first request than a quiet wrong
 * number in the database.
 */
function emitApiSeams(def: ModuleDef, specs: ComputeSpec[]): EmitFile {
  const header =
    `/**\n` +
    ` * [owned] Bespoke API-side (server-only) seam functions for the\n` +
    ` * "${def.name}" module. Scaffolded once by \`module:gen\`; never regenerated\n` +
    ` * or overwritten, so it's yours to fill in and keep.\n` +
    (specs.length > 0
      ? ` *\n` +
        ` * The generated services import the compute* functions below — one per\n` +
        ` * \`computed\` field. Each is called inside the entity's write\n` +
        ` * transaction, so whatever it returns is what gets stored.\n`
      : ` *\n` +
        ` * Nothing generated imports from this file yet — add server-side\n` +
        ` * bespoke functions here as this module grows.\n`) +
    ` */\n`;

  if (specs.length === 0) return { path: `api/src/${def.name}/seams/${def.name}.seams.ts`, contents: header, owned: true };

  const imports = computeSeamImports(def, specs);
  const body = specs
    .map(
      (s) =>
        `// TODO(seam): ${s.intent}\n` +
        `export async function ${s.name}(${s.params}): ${s.returnType} {\n` +
        `  throw new Error('unimplemented: ${s.name}');\n` +
        `}`,
    )
    .join('\n\n');

  return {
    path: `api/src/${def.name}/seams/${def.name}.seams.ts`,
    contents:
      `${header}import type { TxClient } from '../common/tx';\n` +
      `import type { ${imports.join(', ')} } from './${def.name}.schema';\n\n${body}\n`,
    owned: true,
  };
}

// ---------------------------------------------------------------------------
// <name>.seams.contract.md — one line per seam, the brief for whoever
// (human or AI) fills the stubs in.
// ---------------------------------------------------------------------------

function emitSeamsContract(def: ModuleDef, seams: SeamSpec[], computeSpecs: ComputeSpec[] = []): EmitFile {
  const lines = seams.map((s) => `- ${s.intent}`).join('\n');
  // Compute seams live in the API-side file, so they are called out separately
  // — the brief has to say WHERE each function goes, not only what it does.
  const computeSection =
    computeSpecs.length > 0
      ? `\n## Server-side (\`api/src/${def.name}/${def.name}.seams.ts\`)\n\n` +
        `Called inside the entity's write transaction; the return value is what gets stored.\n\n` +
        `${computeSpecs.map((s) => `- ${s.intent}`).join('\n')}\n`
      : '';
  const contents =
    `# ${def.name} — seam contract\n\n` +
    `One line per seam scaffolded in \`${def.name}.seams.ts\`, describing the intent an\n` +
    `implementation (hand-written or AI-filled) must satisfy.\n\n` +
    `${lines}\n` +
    computeSection;
  return { path: `web/src/modules/${def.name}/seams/${def.name}.seams.contract.md`, contents, owned: true };
}

// ---------------------------------------------------------------------------
// api/prisma/seed-<name>.ts — the seed skeleton. No fixtures invented here
// (spec + brief are explicit: this is Task 10's job, not this emitter's).
// ---------------------------------------------------------------------------

function emitSeedScaffold(def: ModuleDef): EmitFile {
  const seedFn = `seed${pascalCase(def.name)}`;
  const contents =
    `import type { PrismaClient } from '@prisma/client';\n\n` +
    `/**\n` +
    ` * [owned] Seed fixtures for the "${def.name}" module. Scaffolded once by\n` +
    ` * \`module:gen\`; never regenerated or overwritten. Fill in real fixture\n` +
    ` * data by hand (model this on this directory's sibling seed-*.ts files) —\n` +
    ` * the generator deliberately invents none.\n` +
    ` */\n` +
    `export async function ${seedFn}(prisma: PrismaClient) {\n` +
    `  // TODO: fixtures\n` +
    `}\n`;
  return { path: `api/prisma/seed-${def.name}.ts`, contents, owned: true };
}

// ---------------------------------------------------------------------------
// Workflow guard/effect stubs — the API-side seams a workflow's NL
// annotations produce (spec: 2026-07-30-workflow-codegen-design.md). One
// `[owned]` pair per workflow with >=1 annotation:
// `api/src/<name>/<wf-kebab>.seams.ts` + `.seams.contract.md`. Deliberately
// per-workflow files, NOT the module-level `<name>.seams.ts` placeholder —
// a workflow added to an already-installed module still gets its stubs
// scaffolded (the placeholder already exists, so it would never be
// re-written). The generated `<wf-kebab>.service.ts` imports these stubs by
// name, so a missing/renamed export is a compile error, not a silent no-op.
// ---------------------------------------------------------------------------

/** Mirrors `emit/api.ts`'s `seamStubName` (per-file helper convention) —
 *  the two must agree or the generated service's imports don't resolve. */
function workflowStubName(kind: 'guard' | 'effect', action: string): string {
  return `${kind}${action.charAt(0).toUpperCase()}${action.slice(1)}`;
}

/** PascalCase model name -> kebab-case file segment — same rules as the
 *  api/web emitters' own copies. */
function kebabCase(pascal: string): string {
  return pascal.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

interface WorkflowStub {
  name: string;
  kind: 'guard' | 'effect';
  action: string;
  intent: string;
}

/** Every NL-annotated transition's stubs, in transition order (guard before
 *  effect within one transition) — the order the service's dispatch maps
 *  list them in. */
function collectWorkflowStubs(wf: Workflow): WorkflowStub[] {
  const stubs: WorkflowStub[] = [];
  for (const t of wf.transitions) {
    if (t.guard) stubs.push({ name: workflowStubName('guard', t.action), kind: 'guard', action: t.action, intent: t.guard });
    if (t.effect) stubs.push({ name: workflowStubName('effect', t.action), kind: 'effect', action: t.action, intent: t.effect });
  }
  return stubs;
}

function renderWorkflowStub(wf: Workflow, stub: WorkflowStub): string {
  const ctxType = `${pascalCase(wf.name)}Ctx`;
  const mechanics =
    stub.kind === 'guard'
      ? `// Veto "${stub.action}" by throwing (e.g. BadRequestException); runs inside\n` +
        `// apply's $transaction — reads through ctx.tx are atomic with the transition.`
      : `// Runs after "${stub.action}"'s state update + history insert, still inside the\n` +
        `// $transaction; ctx.row is the post-transition row.`;
  return (
    `// TODO(seam): ${stub.intent}\n` +
    `${mechanics}\n` +
    `export async function ${stub.name}(ctx: ${ctxType}): Promise<void> {\n` +
    `  throw new Error('unimplemented: ${stub.name}');\n` +
    `}`
  );
}

function emitWorkflowSeams(def: ModuleDef, wf: Workflow, stubs: WorkflowStub[]): EmitFile {
  const wfKebab = kebabCase(pascalCase(wf.name));
  const contents =
    `import type { ${pascalCase(wf.name)}Ctx } from './${wfKebab}.machine';\n\n` +
    `/**\n` +
    ` * [owned] Guard/effect implementations for the "${wf.name}" workflow\n` +
    ` * (module "${def.name}"). Scaffolded once by \`module:gen\` — never\n` +
    ` * regenerated or overwritten, so it's yours to fill in and keep. The\n` +
    ` * generated ${wfKebab}.service.ts dispatches to these by name; see\n` +
    ` * ./${wfKebab}.seams.contract.md for what each function must do.\n` +
    ` */\n\n` +
    `${stubs.map((s) => renderWorkflowStub(wf, s)).join('\n\n')}\n`;
  return { path: `api/src/${def.name}/seams/${wfKebab}.seams.ts`, contents, owned: true };
}

function emitWorkflowSeamsContract(def: ModuleDef, wf: Workflow, stubs: WorkflowStub[]): EmitFile {
  const wfKebab = kebabCase(pascalCase(wf.name));
  const lines = stubs
    .map((s) =>
      s.kind === 'guard'
        ? `- ${s.name}(ctx) — veto \`${s.action}\` by throwing: ${s.intent}`
        : `- ${s.name}(ctx) — after \`${s.action}\`: ${s.intent}`,
    )
    .join('\n');
  const contents =
    `# ${def.name}.${wf.name} — workflow seam contract\n\n` +
    `One line per stub scaffolded in \`${wfKebab}.seams.ts\`, describing the intent an\n` +
    `implementation (hand-written or AI-filled) must satisfy. Both guard and effect\n` +
    `run inside the transition's $transaction (use \`ctx.tx\`).\n\n` +
    `${lines}\n`;
  return { path: `api/src/${def.name}/seams/${wfKebab}.seams.contract.md`, contents, owned: true };
}

// ---------------------------------------------------------------------------
// emitScaffolds
// ---------------------------------------------------------------------------

/**
 * Projects a `ModuleDef`'s `owned` surface: a typed stub per declared seam
 * name (plus its contract + the API-side placeholder) when the def declares
 * at least one seam, and the seed skeleton when `def.seed` is truthy (the
 * field's own documented meaning — spec: `seed?: boolean | string; // true →
 * scaffold an [owned] seed-<name>.ts`). Mirrors `../emit/web.ts`'s own
 * established convention of only emitting support infrastructure a def
 * actually needs (there: `money.tsx` only when a `money` field is used in
 * some `ui`; here: no seam files for a module that declares no seams, no
 * seed file for a module that opts out of one) rather than always emitting
 * every possible file regardless of content.
 *
 * Pure: assumes `def` already passed `validateDef` and performs no
 * filesystem I/O (mirrors `emitPrisma`/`emitApi`/`emitWeb`'s contract) —
 * `owned: true` only changes how `../writer.ts` treats the result at write
 * time (scaffold-once instead of overwrite-every-run).
 */
/**
 * `api/src/<name>/custom/<name>.custom.module.ts` — the wired home for bespoke
 * API code. Always scaffolded, always imported by the `[gen]` module file.
 *
 * Unconditional on purpose. Before this existed, a module's hand-written
 * endpoints had nowhere to live inside its own namespace and ended up in a
 * sibling dir the generator knew nothing about (`api/src/factory-ops/`, see
 * factory.def.ts's header) — invisible to install, remove, and doctor. An
 * always-present empty module costs one file and makes the first bespoke
 * controller a one-line edit instead of a wiring exercise.
 */
function emitApiCustomModule(def: ModuleDef): EmitFile {
  const cls = `${pascalCase(def.name)}CustomModule`;
  const contents =
    `import { Module } from '@nestjs/common';\n\n` +
    `/**\n` +
    ` * [owned] Bespoke API code for the "${def.name}" module. The generator\n` +
    ` * NEVER writes into custom/ — this file is scaffolded once and is yours.\n` +
    ` *\n` +
    ` * ${pascalCase(def.name)}Module imports this unconditionally, so anything you register\n` +
    ` * here (controllers, providers) is wired from the first line you write.\n` +
    ` * Empty is the normal state.\n` +
    ` */\n` +
    `@Module({})\n` +
    `export class ${cls} {}\n`;
  return { path: `api/src/${def.name}/custom/${def.name}.custom.module.ts`, contents, owned: true };
}

/** The `[owned]` body behind a view's `custom` block — the hybrid seam. A
 *  visible placeholder card, not a throw: an unfilled custom block should
 *  make the page look incomplete, never crash it. */
function emitCustomComponent(def: ModuleDef, component: string): EmitFile {
  const kebab = component.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  const contents =
    `'use client';\n\n` +
    `/**\n` +
    ` * [owned] Bespoke component for the "${def.name}" module, mounted by a\n` +
    ` * \`custom\` view block. Scaffolded once — never regenerated — so the body\n` +
    ` * is yours (or an LLM's) to write. Compose the module's GENERATED pieces\n` +
    ` * (../${def.name}.hooks, ../${def.name}.schema, ../*.machine) rather than\n` +
    ` * fetching by hand, and never edit a [gen] file from here.\n` +
    ` */\n` +
    `export function ${component}() {\n` +
    `  return (\n` +
    `    <div className="rounded-lg border border-dashed border-border p-6 text-center">\n` +
    `      <p className="text-sm font-medium text-foreground">${component}</p>\n` +
    `      <p className="mt-1 text-sm text-muted-foreground">\n` +
    `        Custom block — implement this component in\n` +
    `        <span className="ml-1 font-mono text-xs">modules/${def.name}/custom/${kebab}.tsx</span>\n` +
    `      </p>\n` +
    `    </div>\n` +
    `  );\n` +
    `}\n`;
  return { path: `web/src/modules/${def.name}/custom/${kebab}.tsx`, contents, owned: true };
}

export function emitScaffolds(
  def: ModuleDef,
  workflows: Workflow[] = [],
  defaults: Map<string, string> = new Map(),
  customComponents: string[] = [],
): EmitFile[] {
  const files: EmitFile[] = [];
  // Unconditional — every module gets a wired custom/ home (see emitApiCustomModule).
  files.push(emitApiCustomModule(def));
  for (const component of customComponents) files.push(emitCustomComponent(def, component));

  const seams = collectSeams(def);
  const computeSpecs = collectComputeSpecs(def);
  if (seams.length > 0) {
    files.push(emitWebSeams(def, seams));
    files.push(emitSeamsContract(def, seams, computeSpecs));
  }
  // The API seams file exists whenever there is a web seam (its historical
  // trigger) OR a computed field to fill.
  if (seams.length > 0 || computeSpecs.length > 0) {
    files.push(emitApiSeams(def, computeSpecs));
  }

  // Workflow guard/effect stubs — only for workflows with >=1 NL annotation
  // (same only-what-the-def-needs convention as the seam/seed files above).
  for (const wf of workflows) {
    const stubs = collectWorkflowStubs(wf);
    if (stubs.length > 0) {
      files.push(emitWorkflowSeams(def, wf, stubs));
      files.push(emitWorkflowSeamsContract(def, wf, stubs));
    }
  }

  if (def.seed) {
    files.push(emitSeedScaffold(def));
  }

  // A module's shipped defaults (template/modules/<name>.defaults/) REPLACE
  // the throw-stub for any path they cover, and any extra file they carry is
  // scaffolded alongside. Both remain `[owned]`: written once, never
  // regenerated, free to edit afterwards — the stub was only ever a
  // placeholder for exactly this content.
  if (defaults.size > 0) {
    const withDefaults = files.map((file) => {
      const shipped = defaults.get(file.path);
      return shipped === undefined ? file : { ...file, contents: shipped };
    });
    const claimed = new Set(withDefaults.map((f) => f.path));
    for (const [path, contents] of defaults) {
      if (!claimed.has(path)) withDefaults.push({ path, contents, owned: true });
    }
    return withDefaults;
  }

  return files;
}
