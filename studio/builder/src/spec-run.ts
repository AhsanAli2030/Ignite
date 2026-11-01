/**
 * STUDIO Spec runner — the Spec stage: the data model and the workflows of an approved Brief, written
 * by two Claude Agent SDK sessions **in parallel** (a schema agent and a workflows agent, Sonnet 5.5),
 * then checked by the generator and seeded with demo data (no AI: app:autoseed).
 *
 *   bun studio/builder/src/spec-run.ts --job <id> --slug <slug> --brief <file> --dir <jobDir>
 *        --web-port <n> --api-port <n> [--mode build|edit --prompt <file>] [--max-cost 8]
 *
 * The agents have no file tools: they put entities and workflow files through MCP tools that validate
 * each one with the generator's own schemas at once (so the person watches tables and machines appear
 * live, and mistakes are fixed on the spot). Both start from the same contract read from the Brief
 * (studio-shared deriveContract), so their names agree while they work apart; the workflows agent asks
 * the schema agent for fields through `need_field`, and leftover requests are added at the merge.
 *
 * Then: write specs/<slug>/ (manifest app + backend, workflows/*), seed it, and run
 * `app:check --scope=data`; problems go back to the session that owns them (at most 3 fix rounds).
 *
 * cwd: the CodeCraftStarter root. stdout: NDJSON JobEvents (studio-shared). Exit 0 = the spec checks
 * clean; 2 = still failing after the fix rounds, or stopped at the cost limit; 1 = crash or bad input.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSdkMcpServer, query, tool, type Options, type SdkMcpToolDefinition } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import {
  baseTables, briefSchema, deriveContract, roleName, spendOf, workflowKey,
  type Brief, type Contract, type LaneKey, type LaneState, type ModelSpend, type RawEntity, type RawField, type RawRole, type RawWorkflow,
} from 'studio-shared';
import { DesignSchema, EntitySchema, FrontendSchema, WorkflowFileSchema } from '../../../tools/modctl/src/app/schema.ts';
import { authProblem, claudeEnv } from './auth.ts';
import { drawDesignSeed, seedPrompt, seedSummary, type DesignSeed } from './design-seed.ts';
import { emit, log } from './events.ts';
import { designTokens } from './live-pages.ts';
import { dataPack, designPack, workflowPack } from './pack.ts';
import { lookalikesOf } from './quality.ts';

const MODEL = 'claude-sonnet-5-5'; // the user chose Sonnet 5.5 for the Spec stage: fast, structured work
// the look is the most visible part of an app: Opus 5.5 designed it in the build, and still does, here —
// at medium effort, so it is ready about when the data is loaded and the Spec stage doesn't wait on it
const LOOK_MODEL = 'claude-opus-5-5';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.cwd();
const prompt = (name: string) => readFileSync(path.join(HERE, '..', 'prompt', name), 'utf8').replace(/^<!--.*?-->\n/, '');
// Sonnet list prices (USD per million tokens), for the running estimate until each session reports its cost.
const PRICE = { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 };
const FIX_ROUNDS = 3;

const RESERVED_MODELS = new Set(['User', 'RefreshToken', 'Notification', 'AppSequence', 'WorkflowEvent', 'Role', 'Option']);
const RESERVED_FIELDS = new Set(['id', 'state', 'createdAt', 'updatedAt', 'createdById', 'updatedById']);

/* ---------- arguments ---------- */

/** `look`: only a new look ("Try another look"); the data model, workflows and demo data stay as they are. */
type Args = { job: string; slug: string; brief: string; dir: string; webPort: number; apiPort: number; mode: 'build' | 'edit' | 'look'; prompt?: string; maxCost: number };

function fail(msg: string, code = 1): never {
  log(`✗ ${msg}`);
  emit({ type: 'error', message: msg, phase: 'plan' });
  process.exit(code);
}

function parseArgs(argv: string[]): Args {
  const get = (k: string) => {
    const i = argv.indexOf(`--${k}`);
    return i !== -1 ? argv[i + 1] : undefined;
  };
  const need = (k: string) => get(k) ?? fail(`missing --${k}`);
  const mode = (get('mode') ?? 'build') as Args['mode'];
  const a: Args = {
    job: need('job'), slug: need('slug'), brief: need('brief'), dir: need('dir'),
    webPort: Number(need('web-port')), apiPort: Number(need('api-port')),
    mode, prompt: get('prompt'), maxCost: Number(get('max-cost') ?? 8),
  };
  if (!/^[a-z][a-z0-9]*$/.test(a.slug)) fail(`--slug must be one lowercase word (got ${a.slug})`);
  if (mode === 'edit' && !a.prompt) fail('--mode edit needs --prompt <file>');
  return a;
}

/* ---------- the spec in memory ---------- */

type Need = { model: string; field: string; def: RawField; why: string };
const spec = {
  roles: [] as RawRole[],
  entities: new Map<string, RawEntity>(),
  workflows: new Map<string, RawWorkflow>(),
  /** workflow key → its file name, for files that existed before (edit mode keeps their names) */
  files: new Map<string, string>(),
  needs: [] as Need[],
  contract: null as Contract | null,
  /** The app's look (frontend theme, brand and design), once the look agent has set one. */
  look: null as Look | null,
};

type Look = { theme: unknown; brand: unknown; design: Record<string, unknown> };

const lane = (l: LaneKey, state: LaneState, text?: string) => emit({ type: 'lane', lane: l, state, ...(text ? { text } : {}) });
const zodWhy = (e: z.ZodError) => e.issues.slice(0, 4).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
const knownRoles = () => new Set(['ADMIN', 'USER', ...spec.roles.map((r) => r.name)]);
const plannedModels = () => new Set([...spec.entities.keys(), ...(spec.contract?.entities ?? []).map((e) => e.model)]);
const openNeeds = () => spec.needs.filter((n) => !spec.entities.get(n.model)?.fields?.[n.field]);

function parseJson(text: string): { ok: true; value: unknown } | { ok: false; why: string } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    return { ok: false, why: `not valid JSON: ${(e as Error).message.slice(0, 120)}` };
  }
}

const reply = (v: unknown, isError = false) => ({ content: [{ type: 'text' as const, text: typeof v === 'string' ? v : JSON.stringify(v) }], isError });

/** An entity the generator would accept, checked now rather than at the end. */
function checkEntity(raw: unknown): { ok: true; entity: RawEntity; warnings: string[] } | { ok: false; why: string } {
  const r = EntitySchema.safeParse(raw);
  if (!r.success) return { ok: false, why: zodWhy(r.error) };
  const e = r.data as unknown as RawEntity;
  // screens are the Build's: a ui block written now would only constrain them (an edit keeps an existing one)
  if (e.ui !== undefined && !spec.entities.get(e.model)?.ui) return { ok: false, why: 'leave out "ui": the screens are designed in the Build stage' };
  if (RESERVED_MODELS.has(e.model)) return { ok: false, why: `${e.model} is a model the app already has; pick another name` };
  const reserved = Object.keys(e.fields).filter((f) => RESERVED_FIELDS.has(f));
  if (reserved.length) return { ok: false, why: `${reserved.join(', ')} ${reserved.length === 1 ? 'is' : 'are'} added by the generator; remove ${reserved.length === 1 ? 'it' : 'them'}` };
  const hasMachine = [...spec.workflows.values(), ...(spec.contract?.machines ?? [])].some((w) => w.kind === 'stateMachine' && w.subject === e.model);
  if (hasMachine && Object.keys(e.fields).some((f) => /^(status|state)$/i.test(f))) {
    return { ok: false, why: `${e.model} has a workflow, which gives it its state column: drop the status field` };
  }
  const warnings: string[] = [];
  for (const [name, f] of Object.entries(e.fields)) {
    if (typeof f === 'object' && 'relation' in f && f.relation !== 'User' && !plannedModels().has(f.relation) && f.relation !== e.model) {
      warnings.push(`${name} points at ${f.relation}, which doesn't exist yet: put it too`);
    }
  }
  return { ok: true, entity: e, warnings };
}

/** A workflow file the generator would accept, with roles and subject that exist. */
function checkWorkflow(raw: unknown): { ok: true; workflow: RawWorkflow } | { ok: false; why: string } {
  const r = WorkflowFileSchema.safeParse(raw);
  if (!r.success) return { ok: false, why: zodWhy(r.error) };
  const w = r.data as unknown as RawWorkflow;
  const subjects = [w.subject, w.principal].filter(Boolean) as string[];
  for (const s of subjects) if (!plannedModels().has(s)) return { ok: false, why: `${s} is not an entity (known: ${[...plannedModels()].join(', ')})` };
  const roles = knownRoles();
  const exprs = [
    ...(w.transitions ?? []).map((t) => t.roles),
    ...(w.procedures ?? []).map((p) => p.roles),
    ...(w.role ? [w.role] : []),
  ];
  for (const ex of exprs) {
    for (const tok of String(ex).split('|').map((x) => x.trim())) {
      if (!tok || tok === 'system' || tok.startsWith('@')) continue;
      if (!roles.has(tok)) return { ok: false, why: `role "${tok}" doesn't exist; the roles are ${[...roles].join(', ')} (and "system" for automatic moves)` };
    }
  }
  return { ok: true, workflow: w };
}

/* ---------- tools ---------- */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tools of different shapes in one list
type AnyTool = SdkMcpToolDefinition<any>;
/** `tool()` with its input shape erased, so tools of different shapes share one list. */
const def = (t: unknown) => t as AnyTool;

let schemaDone = false;
let workflowsDone = false;

const compactEntities = () =>
  [...spec.entities.values()].map((e) => ({
    model: e.model,
    fields: Object.fromEntries(Object.entries(e.fields).map(([k, f]) => [k, typeof f === 'string' ? f : 'values' in f ? `enum(${f.values.join('|')})` : `→ ${f.relation}`])),
  }));

function schemaTools(by: 'schema' | 'editor'): AnyTool[] {
  return [
    def(tool(
      'put_entity',
      'Add or replace one entity: the whole entity as JSON (model, fields, and optionally label, system, numbering, unique, audit). Returns what to fix, or ok plus any field requests from the workflows designer.',
      { entity_json: z.string() },
      async ({ entity_json }) => {
        const p = parseJson(entity_json);
        if (!p.ok) return reply(p.why, true);
        const c = checkEntity(p.value);
        if (!c.ok) return reply(`Rejected: ${c.why}. Fix it and put it again.`, true);
        const isNew = !spec.entities.has(c.entity.model);
        spec.entities.set(c.entity.model, c.entity);
        emit({ type: 'spec.entity', op: 'put', model: c.entity.model, entity: c.entity, by });
        lane('schema', 'working', `${isNew ? 'Designed' : 'Revised'} ${c.entity.model} (${Object.keys(c.entity.fields).length} fields)`);
        return reply({ ok: true, entities: spec.entities.size, warnings: c.warnings, fieldRequests: openNeeds() });
      },
    )),
    def(tool('remove_entity', 'Remove an entity by model name.', { model: z.string() }, async ({ model }) => {
      if (!spec.entities.delete(model)) return reply(`There is no entity ${model}.`, true);
      emit({ type: 'spec.entity', op: 'remove', model, by });
      return reply({ ok: true, entities: spec.entities.size });
    })),
    def(tool(
      'set_roles',
      'Replace the app roles (besides ADMIN, which always exists): JSON array of { name (SCREAMING_SNAKE), label, staff, description? }.',
      { roles_json: z.string() },
      async ({ roles_json }) => {
        const p = parseJson(roles_json);
        if (!p.ok) return reply(p.why, true);
        const r = z.array(z.object({ name: z.string().regex(/^[A-Z][A-Z0-9_]*$/), label: z.string().min(1), staff: z.boolean(), description: z.string().optional() })).safeParse(p.value);
        if (!r.success) return reply(`Rejected: ${zodWhy(r.error)}`, true);
        const bad = r.data.filter((x) => x.name === 'ADMIN' || x.name === 'USER' || x.name === 'SYSTEM');
        if (bad.length) return reply(`Rejected: ${bad.map((x) => x.name).join(', ')} already exist(s) or are reserved; leave them out.`, true);
        spec.roles = r.data;
        emit({ type: 'spec.roles', roles: spec.roles });
        return reply({ ok: true, roles: spec.roles.map((x) => x.name) });
      },
    )),
  ];
}

function workflowTools(by: 'workflows' | 'editor'): AnyTool[] {
  return [
    def(tool(
      'put_workflow',
      'Add or replace one workflow file: the whole file as JSON (kind stateMachine | procedures | registration | …). Returns what to fix, or ok.',
      { workflow_json: z.string() },
      async ({ workflow_json }) => {
        const p = parseJson(workflow_json);
        if (!p.ok) return reply(p.why, true);
        const c = checkWorkflow(p.value);
        if (!c.ok) return reply(`Rejected: ${c.why}. Fix it and put it again.`, true);
        const key = workflowKey(c.workflow);
        spec.workflows.set(key, c.workflow);
        emit({ type: 'spec.workflow', op: 'put', key, workflow: c.workflow, by });
        const moves = c.workflow.transitions?.length;
        lane('workflows', 'working', `Wrote ${c.workflow.label ?? key}${moves ? ` (${moves} moves)` : ''}`);
        // the fields the subject has right now, so the next file names real ones
        const subject = c.workflow.subject && spec.entities.get(c.workflow.subject);
        return reply({ ok: true, workflows: spec.workflows.size, subjectFields: subject ? Object.keys(subject.fields) : 'not designed yet — use need_field for what you rely on' });
      },
    )),
    def(tool('remove_workflow', 'Remove a workflow by its key (its name).', { key: z.string() }, async ({ key }) => {
      if (!spec.workflows.delete(key)) return reply(`There is no workflow ${key}.`, true);
      emit({ type: 'spec.workflow', op: 'remove', key, by });
      return reply({ ok: true });
    })),
    def(tool('current_entities', 'The entities designed so far (fields and their types), and the field requests still open.', {}, async () =>
      reply({ entities: compactEntities(), openFieldRequests: openNeeds(), roles: [...knownRoles()] }),
    )),
    def(tool(
      'need_field',
      'Ask for a field your workflow uses that the entity doesn\'t have yet. field_json is the manifest field definition as JSON ("datetime?", {"values":["A","B"]}, {"relation":"Order","onDelete":"Cascade"}).',
      { model: z.string(), field: z.string(), field_json: z.string(), why: z.string() },
      async ({ model, field, field_json, why }) => {
        const p = parseJson(field_json);
        if (!p.ok) return reply(p.why, true);
        const probe = EntitySchema.safeParse({ model: 'Probe', fields: { [field]: p.value } });
        if (!probe.success) return reply(`Rejected: ${zodWhy(probe.error)}`, true);
        if (!plannedModels().has(model)) return reply(`There is no entity ${model}.`, true);
        if (spec.entities.get(model)?.fields?.[field]) return reply({ ok: true, note: `${model}.${field} already exists` });
        spec.needs = spec.needs.filter((n) => !(n.model === model && n.field === field));
        spec.needs.push({ model, field, def: p.value as RawField, why });
        lane('workflows', 'working', `Asked for ${model}.${field}`);
        return reply({ ok: true, note: 'requested; it will exist by the merge' });
      },
    )),
  ];
}

/* ---------- the look ---------- */

const LookSchema = z.strictObject({ theme: FrontendSchema.shape.theme, brand: FrontendSchema.shape.brand, design: DesignSchema });
let lookDone = false;

/** What the build needs from the look on top of the generator's own schema, and how it differs from every other app. */
function lookProblems(slug: string, look: z.infer<typeof LookSchema>): string[] {
  const d = look.design;
  const out: string[] = [];
  if (!d.colors?.dark) out.push('design.colors.dark: a designed dark palette');
  if (!d.typography?.heading || !d.typography?.body) out.push('design.typography: both a heading and a body font');
  if (Object.keys(d.elements ?? {}).length < 5) out.push(`design.elements: presets for at least 5 elements (has ${Object.keys(d.elements ?? {}).length})`);
  if (Object.keys(d.styles ?? {}).length < 10) out.push(`design.styles: at least 10 named styles (has ${Object.keys(d.styles ?? {}).length})`);
  const like = lookalikesOf(ROOT, slug, { frontend: { ...look, pages: [] } });
  if (like.length) out.push(`too close to ${like.slice(0, 2).join(' and ')}: change the fonts and the colour story so this app looks like itself`);
  return out;
}

function lookTools(slug: string, direction: string): AnyTool[] {
  return [
    def(tool(
      'set_look',
      'Set the whole look: { theme, brand, design } as JSON (FORMAT §4 and §4.7). Returns what to fix, or ok.',
      { look_json: z.string() },
      async ({ look_json }) => {
        const p = parseJson(look_json);
        if (!p.ok) return reply(p.why, true);
        const r = LookSchema.safeParse(p.value);
        if (!r.success) return reply(`Rejected: ${zodWhy(r.error)}. Fix it and set the whole look again.`, true);
        const problems = lookProblems(slug, r.data);
        if (problems.length) return reply(`Not yet:\n${problems.map((x) => `- ${x}`).join('\n')}\nSet the whole look again.`, true);
        spec.look = r.data as Look;
        const tokens = designTokens(ROOT, r.data.design, r.data.theme);
        emit({ type: 'spec.look', design: tokens, direction });
        lane('look', 'working', `${tokens.fonts.headingFamily ?? tokens.fonts.heading ?? 'Fonts'} & ${tokens.fonts.bodyFamily ?? tokens.fonts.body ?? '…'}${tokens.corners ? ` · ${tokens.corners} corners` : ''}`);
        return reply({ ok: true });
      },
    )),
  ];
}

/** The look's direction, kept beside the spec: the build reads its sign-in and navigation concept. */
function writeDirection(a: Args, seed: DesignSeed, fromPerson: boolean) {
  mkdirSync(specDir(a), { recursive: true });
  writeFileSync(path.join(specDir(a), 'look.json'), `${JSON.stringify({ seed, summary: seedSummary(seed), fromPerson }, null, 2)}\n`);
}

const doneTool = (onDone: () => void): AnyTool =>
  def(tool('done', 'Finish: a one-line summary of what you designed.', { summary: z.string() }, async () => {
    onDone();
    return reply('ok — finished; stop here.');
  }));

/* ---------- agents ---------- */

const abort = new AbortController();
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => abort.abort());

const costs = new Map<string, number>(); // finished queries' reported cost
const live = new Map<string, number>(); // running queries' estimate
let turns = 0;
let maxCost = 8;
let costStopped = false;

/** The running totals; `call`: what an agent's query that just finished spent (for the project's usage). */
function reportUsage(call?: { spend: ModelSpend[]; session?: string; agent: string }) {
  const total = [...costs.values(), ...live.values()].reduce((a, b) => a + b, 0);
  emit({ type: 'usage', turns, costUsd: Math.round(total * 10000) / 10000, ...call });
  if (total > maxCost && !costStopped) {
    costStopped = true;
    log(`cost limit $${maxCost} reached`);
    abort.abort();
  }
}

type Agent = { name: string; system: string; tools: AnyTool[]; session?: string; maxTurns: number; model?: string; effort?: Options['effort'] };

async function run(a: Agent, text: string, runId: string) {
  const options: Options = {
    model: a.model ?? MODEL,
    cwd: ROOT,
    settingSources: [],
    systemPrompt: a.system,
    tools: [],
    mcpServers: { studio: createSdkMcpServer({ name: 'studio', version: '1.0.0', tools: a.tools }) },
    allowedTools: a.tools.map((t) => `mcp__studio__${(t as { name: string }).name}`),
    strictMcpConfig: true,
    permissionMode: 'default',
    thinking: { type: 'adaptive' },
    effort: a.effort ?? 'medium',
    maxTurns: a.maxTurns,
    abortController: abort,
    env: claudeEnv(),
    ...(a.session ? { resume: a.session } : {}),
  };
  let estimate = 0;
  try {
    for await (const m of query({ prompt: text, options })) {
      const sid = (m as { session_id?: string }).session_id;
      if (sid) a.session = sid;
      if (m.type === 'assistant' && !m.parent_tool_use_id) {
        turns++;
        const u = m.message.usage as unknown as Record<string, number | undefined> | undefined;
        if (u) {
          estimate += ((u.input_tokens ?? 0) * PRICE.input + (u.output_tokens ?? 0) * PRICE.output
            + (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead + (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite) / 1e6;
          live.set(runId, estimate);
          reportUsage();
        }
      }
      if (m.type === 'result') {
        const r = m as unknown as { subtype: string; total_cost_usd?: number; modelUsage?: Parameters<typeof spendOf>[0] };
        live.delete(runId);
        costs.set(runId, typeof r.total_cost_usd === 'number' ? r.total_cost_usd : estimate);
        reportUsage({ spend: spendOf(r.modelUsage), session: a.session, agent: a.name });
        if (r.subtype !== 'success') log(`${a.name}: ended with ${r.subtype}`);
      }
    }
  } catch (e) {
    if (abort.signal.aborted) throw new Error(costStopped ? `Stopped at the $${maxCost} cost limit` : 'Stopped');
    const msg = (e as Error).message ?? String(e);
    throw new Error(/login|auth|credential|401|403/i.test(msg) ? 'Claude Code isn’t signed in on this machine. Run `claude` and /login, then build again.' : `The ${a.name} stopped: ${msg.slice(0, 200)}`);
  }
}

/* ---------- files ---------- */

function specDir(a: Args) {
  return path.join(ROOT, 'specs', a.slug);
}

/** Reads what is on disk (edit mode and older projects): roles, entities, workflow files. */
function readSpec(a: Args) {
  const dir = specDir(a);
  const m = JSON.parse(readFileSync(path.join(dir, `${a.slug}.manifest.json`), 'utf8'));
  spec.roles = m.backend?.roles ?? [];
  for (const e of m.backend?.entities ?? []) spec.entities.set(e.model, e);
  if (m.frontend?.design) spec.look = { theme: m.frontend.theme, brand: m.frontend.brand, design: m.frontend.design };
  const wf = path.join(dir, 'workflows');
  if (existsSync(wf)) {
    for (const f of readdirSync(wf).filter((n) => n.endsWith('.json')).sort()) {
      const w = JSON.parse(readFileSync(path.join(wf, f), 'utf8')) as RawWorkflow;
      const key = workflowKey(w);
      spec.workflows.set(key, w);
      spec.files.set(key, f);
    }
  }
}

/**
 * Writes the manifest's app + backend (keeping a frontend and every other key a later build added)
 * and, unless `withWorkflows` is false, the workflow files.
 */
function writeSpec(a: Args, brief: Brief, withWorkflows: boolean) {
  const dir = specDir(a);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${a.slug}.manifest.json`);
  const prev = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  // entities are whole in memory: an edit starts from the ones on disk, presentation keys and all
  const entities = [...spec.entities.values()];
  const currency = /^[A-Z]{3}$/.test(brief.app.currency) ? brief.app.currency : 'USD';
  const manifest = {
    ...(prev ?? {}),
    version: 2,
    app: {
      ...(prev?.app ?? {}),
      name: a.slug,
      title: prev?.app?.title ?? (brief.app.name.trim() || a.slug),
      ...(brief.app.oneLiner ? { description: prev?.app?.description ?? brief.app.oneLiner } : {}),
      currency,
      locale: brief.app.locale || 'en-GB',
      timezone: brief.app.timezone || 'UTC',
      dev: { webPort: a.webPort, apiPort: a.apiPort },
    },
    backend: { ...(prev?.backend ?? {}), roles: spec.roles, entities },
    // the look, chosen here so the build only writes pages (a frontend a build already wrote keeps its pages)
    ...(spec.look ? { frontend: { ...(prev?.frontend ?? {}), ...spec.look } } : {}),
  };
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  if (!withWorkflows) return;
  const wfDir = path.join(dir, 'workflows');
  mkdirSync(wfDir, { recursive: true });
  const keep = new Set<string>();
  for (const [key, w] of spec.workflows) {
    const name = spec.files.get(key) ?? `${key}.workflow.json`;
    keep.add(name);
    writeFileSync(path.join(wfDir, name), `${JSON.stringify(w, null, 2)}\n`);
  }
  for (const f of readdirSync(wfDir)) if (f.endsWith('.json') && !keep.has(f)) rmSync(path.join(wfDir, f));
}

/** Leftover field requests become fields (the schema agent may not have seen the last ones). */
function mergeNeeds() {
  for (const n of openNeeds()) {
    const e = spec.entities.get(n.model);
    if (!e) continue;
    const next = { ...e, fields: { ...e.fields, [n.field]: n.def } };
    const c = checkEntity(next);
    if (!c.ok) {
      log(`merge: couldn't add ${n.model}.${n.field}: ${c.why}`);
      continue;
    }
    spec.entities.set(n.model, c.entity);
    emit({ type: 'spec.entity', op: 'put', model: n.model, entity: c.entity, by: 'merge' });
  }
}

/** Runs a generator command; resolves with its stdout. */
function cli(args: string[]): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = spawn('bun', ['tools/modctl/src/cli.ts', ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (b) => (out += b));
    child.stderr.on('data', (b) => (err += b));
    child.on('close', (code) => resolve({ code: code ?? 1, out, err }));
    child.on('error', () => resolve({ code: 127, out, err }));
  });
}

const lastJson = (text: string) => {
  const i = text.indexOf('{');
  try {
    return i < 0 ? null : JSON.parse(text.slice(i));
  } catch {
    return null;
  }
};

async function seed(a: Args, brief: Brief, final: boolean) {
  lane('seed', 'working', final ? 'Seeding the final model' : 'Seeding a first draft');
  const people = brief.demo.personas.map((p) => ({ role: /^admin(istrator)?s?$/i.test(p.role) ? 'ADMIN' : roleName(p.role), name: p.name }));
  const peopleFile = path.join(a.dir, 'people.json');
  writeFileSync(peopleFile, JSON.stringify(people));
  const r = await cli(['app:autoseed', a.slug, '--json', `--volume=${brief.demo.volume}`, `--people=${peopleFile}`]);
  const j = lastJson(r.out);
  if (r.code !== 0 || !j) {
    lane('seed', 'failed', 'The demo data could not be generated');
    log(`autoseed failed: ${(r.out + r.err).slice(-600)}`);
    return false;
  }
  emit({ type: 'spec.seed', counts: j.counts, rows: j.rows, users: j.users, demo: j.demo, skipped: j.skipped ?? {}, final });
  lane('seed', final ? 'done' : 'working', `${j.rows} rows · ${j.users} people`);
  return true;
}

type Issue = { level: 'error' | 'warning'; where: string; message: string };

/**
 * The checker's "<Model>.<field> is system + required" warnings, repaired in place: a field the server
 * sets needs a default or must be optional, or no create could ever supply it. Numbers default to 0 and
 * yes/no to false; anything else becomes optional. Returns what was repaired.
 */
function repairSystemRequired(warnings: Issue[]): string[] {
  const fixed: string[] = [];
  for (const w of warnings) {
    const m = /^(\w+)\.(\w+) is system \+ required/.exec(w.message);
    const e = m ? spec.entities.get(m[1]) : undefined;
    const f = m && e ? e.fields?.[m[2]] : undefined;
    if (!m || !e || f === undefined) continue;
    let next: RawField;
    if (typeof f === 'string') {
      const sm = /^(string|text|int|money|boolean|date|datetime)(!unique)?(\?)?(?:=(.*))?$/.exec(f);
      if (!sm) continue;
      const [, type, unique = ''] = sm;
      next = type === 'int' || type === 'money' ? `${type}${unique}=0` : type === 'boolean' ? 'boolean=false' : `${type}${unique}?`;
    } else if ('values' in f) {
      next = { ...f, optional: true };
    } else {
      next = { ...f, optional: true, onDelete: 'SetNull' };
    }
    const c = checkEntity({ ...e, fields: { ...e.fields, [m[2]]: next } });
    if (!c.ok) continue;
    spec.entities.set(e.model, c.entity);
    emit({ type: 'spec.entity', op: 'put', model: e.model, entity: c.entity, by: 'merge' });
    fixed.push(`${m[1]}.${m[2]}`);
  }
  return fixed;
}

async function check(a: Args, round: number, rewrite: () => void): Promise<Issue[]> {
  lane('check', 'working', round ? `Checking again (round ${round})` : 'Checking the data model and workflows');
  let r = await cli(['app:check', a.slug, '--scope=data', '--json']);
  let j = lastJson(r.out) as { errors?: Issue[]; warnings?: Issue[] } | null;
  // fields the server sets but nothing could create: fixed here, so nobody ever sees the warning
  const repaired = repairSystemRequired((j?.warnings ?? []).map((x) => ({ ...x, level: 'warning' as const })));
  if (repaired.length) {
    log(`repaired system + required: ${repaired.join(', ')}`);
    rewrite();
    r = await cli(['app:check', a.slug, '--scope=data', '--json']);
    j = lastJson(r.out) as { errors?: Issue[]; warnings?: Issue[] } | null;
  }
  const errors = (j?.errors ?? []).map((x) => ({ ...x, level: 'error' as const }));
  const warnings = (j?.warnings ?? []).map((x) => ({ ...x, level: 'warning' as const }));
  if (!j) errors.push({ level: 'error', where: `${a.slug}.manifest.json`, message: (r.out + r.err).trim().split('\n').slice(-3).join(' ').slice(0, 300) || 'the checker could not run' });
  for (const i of [...errors, ...warnings]) emit({ type: 'spec.issue', level: i.level, where: i.where, message: i.message });
  emit({ type: 'spec.check', ok: errors.length === 0, errors: errors.length, warnings: warnings.length, round });
  lane('check', errors.length ? 'working' : 'done', errors.length ? `${errors.length} thing${errors.length === 1 ? '' : 's'} to fix` : 'Clean');
  return errors;
}

/**
 * The data model and the demo data into the app's own database (app:data): proven here, while the spec can
 * still change, never left for the end of a build where the seed is locked.
 */
async function loadData(a: Args): Promise<Issue[]> {
  lane('seed', 'working', 'Loading the demo data into the database');
  const r = await cli(['app:data', a.slug]);
  if (r.code === 0) {
    const n = /with (\d+) people and (\d+) rows/.exec(r.out);
    lane('seed', 'done', n ? `${n[2]} rows in the database` : 'In the database');
    return [];
  }
  const text = `${r.out}\n${r.err}`;
  // the seed names the row it failed on; otherwise the last lines say what went wrong
  const why = /seed: \w+ row \d+[^\n]*/.exec(text)?.[0] ?? text.split('\n').map((l) => l.trim()).filter(Boolean).slice(-2).join(' · ');
  log(`app:data failed: ${text.slice(-1200)}`);
  const issue: Issue = { level: 'error', where: 'seed/catalog.json', message: `The database refused the demo data: ${why.slice(0, 400)}` };
  emit({ type: 'spec.issue', level: issue.level, where: issue.where, message: issue.message });
  emit({ type: 'spec.check', ok: false, errors: 1, warnings: 0, round: 0 });
  lane('seed', 'working', 'The database refused the demo data: fixing the data model');
  return [issue];
}

/** Who fixes an issue: the workflow files are the workflows agent's; everything else the schema agent's. */
const ownerOf = (i: Issue) => (/^workflows\//.test(i.where) || /workflow|transition|effect|step|\$row/i.test(i.message) ? 'workflows' : 'schema');
const issueList = (xs: Issue[]) => xs.slice(0, 30).map((i) => `- ${i.where}: ${i.message}`).join('\n');

/* ---------- main ---------- */

async function main() {
  const a = parseArgs(process.argv.slice(2));
  maxCost = a.maxCost;
  const problem = authProblem();
  if (problem) fail(problem);
  let brief: Brief;
  try {
    brief = briefSchema.parse(JSON.parse(readFileSync(a.brief, 'utf8')));
  } catch (e) {
    return fail(`the brief at ${a.brief} isn't a valid Brief: ${(e as Error).message.slice(0, 200)}`);
  }
  mkdirSync(a.dir, { recursive: true });
  emit({ type: 'phase', phase: 'plan', label: 'Reading the brief' });

  const schemaAgent: Agent = { name: 'schema agent', system: `${prompt('spec-schema.md')}\n\n---\n\n${dataPack(ROOT)}`, tools: [], maxTurns: 60 };
  const workflowsAgent: Agent = { name: 'workflows agent', system: `${prompt('spec-workflows.md')}\n\n---\n\n${workflowPack(ROOT)}`, tools: [], maxTurns: 60 };
  const editor: Agent = { name: 'editor', system: `${prompt('spec-edit.md')}\n\n---\n\n${dataPack(ROOT)}\n\n---\n\n${workflowPack(ROOT)}\n\n---\n\n${designPack(ROOT)}`, tools: [], maxTurns: 40 };
  const briefText = `<brief>\n${JSON.stringify(brief)}\n</brief>`;

  // the look: a direction drawn for this app (the person's own description comes first), designed by its agent
  const fromPerson = !!brief.design.fromPerson && !!brief.design.direction.trim();
  const designSeed = drawDesignSeed();
  const direction = fromPerson ? `the person's own — ${brief.design.direction.slice(0, 120)}` : seedSummary(designSeed);
  const lookAgent: Agent = { name: 'look agent', system: `${prompt('spec-look.md')}\n\n---\n\n${designPack(ROOT)}`, tools: lookTools(a.slug, direction), maxTurns: 12, model: LOOK_MODEL, effort: 'medium' };
  lookAgent.tools.push(doneTool(() => (lookDone = true)));
  const designLook = () => {
    writeDirection(a, designSeed, fromPerson);
    lane('look', 'working', `Choosing the look — ${direction.split(' · ')[0]}`);
    return run(lookAgent, `${briefText}\n\n${seedPrompt(designSeed, fromPerson, brief.design.direction ?? '')}\n\nDesign the look now with set_look, then call done.`, 'look')
      .then(() => lane('look', spec.look ? 'done' : 'failed', spec.look ? `${direction.split(' · ')[0]} · set${lookDone ? '' : ' (stopped early)'}` : 'No look yet: the build will choose one'))
      .catch((e) => { log(`look agent: ${(e as Error).message}`); lane('look', 'failed', 'No look yet: the build will choose one'); });
  };

  // the look may still be coming when the data is checked and loaded: neither needs it, the manifest does
  let lookRun: Promise<void> = Promise.resolve();

  if (a.mode === 'look') {
    // "Try another look": the data model, workflows and demo data stay as they are — and the Spec page,
    // which shows this run, shows them as they are
    readSpec(a);
    emit({ type: 'spec.base', erd: baseTables(spec.roles.map((r) => r.name)) });
    emit({ type: 'spec.snapshot', roles: spec.roles, entities: [...spec.entities.values()], workflows: [...spec.workflows.values()] });
    const users = (JSON.parse(readFileSync(path.join(specDir(a), 'seed', 'users.json'), 'utf8')).users ?? []) as { email: string; password: string; role: string; firstName: string; lastName: string }[];
    const catalog = JSON.parse(readFileSync(path.join(specDir(a), 'seed', 'catalog.json'), 'utf8')) as Record<string, unknown>;
    const counts = Object.fromEntries(Object.entries(catalog).filter(([k, v]) => k !== '$schema' && Array.isArray(v)).map(([k, v]) => [k, (v as unknown[]).length]));
    const demo = users.filter((u, i) => users.findIndex((x) => x.role === u.role) === i);
    emit({ type: 'spec.seed', counts, rows: Object.values(counts).reduce((x, y) => x + y, 0), users: users.length, demo, skipped: {}, final: true });
    emit({ type: 'spec.check', ok: true, errors: 0, warnings: 0, round: 0 });
    emit({ type: 'phase', phase: 'design', label: 'Choosing another look' });
    for (const l of ['schema', 'workflows', 'seed', 'check'] as const) lane(l, 'done', l === 'schema' ? `${spec.entities.size} tables` : l === 'workflows' ? `${spec.workflows.size} workflows` : 'As before');
    spec.look = null;
    await designLook();
    if (!spec.look) {
      emit({ type: 'error', message: 'The look agent stopped before setting a look', phase: 'design' });
      process.exit(1);
    }
    writeSpec(a, brief, false);
    emit({ type: 'phase', phase: 'done', label: 'Done' });
    process.exit(0);
  }

  if (a.mode === 'build') {
    const contract = deriveContract(brief);
    spec.contract = contract;
    spec.roles = contract.roles;
    emit({ type: 'spec.base', erd: baseTables(contract.roles.map((r) => r.name)) });
    emit({ type: 'spec.plan', roles: contract.roles, entities: contract.entities, machines: contract.machines });
    const contractText = `<contract>\n${JSON.stringify(contract)}\n</contract>`;

    schemaAgent.tools = [...schemaTools('schema'), doneTool(() => (schemaDone = true))];
    workflowsAgent.tools = [...workflowTools('workflows'), doneTool(() => (workflowsDone = true))];

    emit({ type: 'phase', phase: 'design', label: 'Designing the data and workflows' });
    lane('schema', 'working', 'Starting from the brief’s records');
    lane('workflows', 'working', 'Starting from the brief’s lifecycles');
    lane('seed', 'waiting', 'Waits for the data model');
    lane('check', 'waiting', 'Runs when both are done');

    let preview: Promise<boolean> = Promise.resolve(true);
    lookRun = designLook();
    const schemaRun = run(schemaAgent, `${briefText}\n\n${contractText}\n\nDesign the data model now: put the contract's entities, then the supporting ones, then call done.`, 'schema')
      .then(() => {
        lane('schema', 'done', `${spec.entities.size} tables${schemaDone ? '' : ' (stopped early)'}`);
        // the data model alone is enough to seed a first draft while the workflows are still being written
        writeSpec(a, brief, false);
        preview = seed(a, brief, false);
      });
    const workflowsRun = run(workflowsAgent, `${briefText}\n\n${contractText}\n\nWrite the workflow files now, then call done.`, 'workflows')
      .then(() => lane('workflows', 'done', `${spec.workflows.size} workflow${spec.workflows.size === 1 ? '' : 's'}${workflowsDone ? '' : ' (stopped early)'}`));
    await Promise.all([schemaRun, workflowsRun]);
    await preview;
  } else {
    readSpec(a);
    emit({ type: 'spec.base', erd: baseTables(spec.roles.map((r) => r.name)) });
    emit({ type: 'spec.snapshot', roles: spec.roles, entities: [...spec.entities.values()], workflows: [...spec.workflows.values()] });
    editor.tools = [...schemaTools('editor'), ...workflowTools('editor'), ...lookTools(a.slug, 'as approved'), doneTool(() => {})];
    emit({ type: 'phase', phase: 'design', label: 'Making the change' });
    lane('schema', 'working', 'Reading your change');
    lane('workflows', 'working', 'Reading your change');
    lane('seed', 'waiting', 'Waits for the change');
    lane('check', 'waiting', 'Runs after the change');
    const ask = readFileSync(a.prompt!, 'utf8').trim();
    const current = `<spec>\n${JSON.stringify({ roles: spec.roles, entities: [...spec.entities.values()], workflows: [...spec.workflows.values()], look: spec.look })}\n</spec>`;
    await run(editor, `${briefText}\n\n${current}\n\n<change>\n${ask}\n</change>\n\nMake this change now, then call done.`, 'editor');
    lane('schema', 'done', `${spec.entities.size} tables`);
    lane('workflows', 'done', `${spec.workflows.size} workflows`);
  }

  // merge → write → seed → check, with fix rounds by the session that owns each problem
  emit({ type: 'phase', phase: 'check', label: 'Checking' });
  for (let round = 0; ; round++) {
    mergeNeeds();
    writeSpec(a, brief, true);
    await seed(a, brief, true);
    let errors = await check(a, round, () => writeSpec(a, brief, true));
    // a clean spec goes into the app's database now, so no build ever meets demo data it can't load
    if (!errors.length) errors = await loadData(a);
    if (!errors.length) break;
    if (round >= FIX_ROUNDS) {
      lane('check', 'failed', `${errors.length} problem${errors.length === 1 ? '' : 's'} left after ${FIX_ROUNDS} fix rounds`);
      emit({ type: 'error', message: `The spec still has ${errors.length} problem${errors.length === 1 ? '' : 's'} after ${FIX_ROUNDS} fix rounds: ${errors.slice(0, 2).map((e) => e.message).join(' · ').slice(0, 300)}`, phase: 'check' });
      process.exit(2);
    }
    const fixText = (xs: Issue[]) => `The checker (app:check) found these problems. Fix them with your tools — put the affected items again, whole — then call done.\n\n${issueList(xs)}`;
    if (a.mode === 'edit') {
      lane('schema', 'working', 'Fixing what the checker found');
      await run(editor, fixText(errors), `editor-fix-${round}`);
      lane('schema', 'done', `${spec.entities.size} tables`);
    } else {
      const mine = { schema: errors.filter((e) => ownerOf(e) === 'schema'), workflows: errors.filter((e) => ownerOf(e) === 'workflows') };
      await Promise.all([
        mine.schema.length
          ? (lane('schema', 'working', `Fixing ${mine.schema.length} problem${mine.schema.length === 1 ? '' : 's'}`), run(schemaAgent, fixText(mine.schema), `schema-fix-${round}`).then(() => lane('schema', 'done', `${spec.entities.size} tables`)))
          : Promise.resolve(),
        mine.workflows.length
          ? (lane('workflows', 'working', `Fixing ${mine.workflows.length} problem${mine.workflows.length === 1 ? '' : 's'}`), run(workflowsAgent, fixText(mine.workflows), `workflows-fix-${round}`).then(() => lane('workflows', 'done', `${spec.workflows.size} workflows`)))
          : Promise.resolve(),
      ]);
    }
  }
  await lookRun;
  if (spec.look) writeSpec(a, brief, true);
  emit({ type: 'phase', phase: 'done', label: 'Done' });
  process.exit(0);
}

main().catch((e) => {
  const msg = (e as Error).message ?? String(e);
  log((e as Error).stack ?? msg);
  emit({ type: 'error', message: msg.slice(0, 400), phase: 'design' });
  process.exit(costStopped ? 2 : 1);
});
