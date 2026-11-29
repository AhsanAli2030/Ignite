/**
 * STUDIO Spec runner — the Spec stage: the data model, the workflows, the look and the screens of an approved
 * Brief, written by Claude Agent SDK sessions **in parallel** (a schema agent and a workflows agent, then a
 * screens agent, then a look agent, all on the plan model), then checked by the generator, seeded with demo data
 * (no AI: app:autoseed) and loaded into the app's database (app:data).
 *
 *   bun studio/builder/src/spec-run.ts --job <id> --slug <slug> --brief <file> --dir <jobDir>
 *        --web-port <n> --api-port <n> [--mode build|edit|look --prompt <file>] [--target <file>] [--max-cost 8]
 *
 * The agents have no file tools: they put entities, workflow files, the look and the screens plan through MCP
 * tools that validate each one with the generator's own schemas at once, so mistakes are fixed on the spot and
 * the person watches tables, machines, pages and colours appear live — even while each is still being written
 * (live-only drafts, agent.ts). Schema and workflows start from the same contract read from the Brief
 * (studio-shared deriveContract), so their names agree while they work apart; the workflows agent asks the
 * schema agent for fields through `need_field`, and leftover requests are added at the merge. The screens agent
 * starts once both are done, beside the check and the look.
 *
 * Then: write specs/<slug>/ (manifest app + backend + the look, workflows/*, screens.json), seed it, and run
 * `app:check --scope=data`; problems go back to the session that owns them (at most 3 fix rounds).
 *
 * cwd: the CodeCraftStarter root. stdout: NDJSON JobEvents (studio-shared). Exit 0 = the spec checks
 * clean; 2 = still failing after the fix rounds, or stopped at the cost limit; 1 = crash or bad input.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import {
  adminOf, adminRole, authOf, baseTables, briefSchema, cleanSay, cleanSpecTitle, deriveContract, demoKey, lookKey, manifestRole, mentionsAdmin, modelName, roleName, seedKey, workflowKey,
  type AppAuth, type Brief, type BriefLook, type Contract, type DbStep, type JobEvent, type ScreenPage, type DesignSource, type DesignTokens, type LaneKey, type LaneState, type RawEntity, type RawField, type RawRole, type RawWorkflow, type ScreensPlan,
} from 'studio-shared';
import { BackendSchema, DesignSchema, EntitySchema, FrontendSchema, ViewNodeSchema, WorkflowFileSchema } from '../../../tools/modctl/src/app/schema.ts';
import { codeProblems } from '../../../tools/modctl/src/app/code-modules.ts';
import { RESERVED_MODELS as GEN_RESERVED, SHORTHAND_HELP, SHORTHAND_RE } from '../../../tools/modctl/src/app/model.ts';
import { componentsForSchema, missingComponentFields, plannedComponents, type PlannedComponent } from './components-plan.ts';
import { FAMILY_WIDGETS } from '../../../tools/modctl/src/app/views/widgets-families.ts';
import { componentEls, publicSiteOf } from 'studio-shared';
import { appIndustryNotes } from './site/industry.ts';
import { abort, costStopped, def, doneTool, reply, run, setMaxCost, zodWhy, type Agent, type AnyTool } from './agent.ts';
import { ArtSchema, designSource, keptAxes, layoutText, matchAppLook, renameStyles, savedLooksOnly, tailorProblems, tailorStart, type Art, type StoredLook } from './app-library.ts';
import { authProblem } from './auth.ts';
import { effort, model, modelLabel, modelProblem } from './models.ts';
import { binderAgent, binderExample, binderTask, demoDataSummary, domainNotes, domainOf, plannerAgent, tierOf, type AcceptanceCase, type Behaviours, type Tier } from './behaviours.ts';
import { Checker } from './checker.ts';
import { compactWorkflows, readJson } from './context.ts';
import { readTargetFile, targetBlock } from './target-block.ts';
import { COLOUR_CANVAS, STRUCTURE_AXES, drawFarthest, ownerTag, askedFrames, displaced, habitCanvases, historyWithLook, personOf, seedHistory, seedIdsOf, seedPrompt, seedSummary, traitsOf, type DesignSeed, type Person, type SeedIds } from './design-seed.ts';
import { dropMislinked, type Nameable, type SeedNames } from './demo-names.ts';
import { emit, log } from './events.ts';
import { cli, lastJson } from './generator.ts';
import { designTokens } from './live-pages.ts';
import { mergeScopes, ownedByOf, ownershipScopes, withoutClaims, type RoleScope } from './ownership.ts';
import { behaviourExample, briefElements, dataPack, designPack, usableElements, workflowPack } from './pack.ts';
import { partialJson } from './partial-json.ts';
import { CANVAS_WORDS, GENERIC, contrastProblems, lookIssues, paletteOf, pinDrawnVariants, recentCanvases, recentHueBands, takenLooks } from './distinct.ts';
import { checkScreens, planManifest, readScreens, screensAgent, screensTask, writeScreens, type ScreensCtx } from './screens.ts';
import { repairScreens } from './screens-repair.ts';
import { recipeFor, type RecipeFlow } from './recipes.ts';
import { compileBrief } from './skeleton-check.ts';
import { mapSite } from './sitemap.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.cwd();
const prompt = (name: string) => readFileSync(path.join(HERE, '..', 'prompt', name), 'utf8').replace(/^<!--.*?-->\n/, '');
const FIX_ROUNDS = 3;
const SCREENS_ROUNDS = 2;
/** What the editor's `done` summary is asked to be: the name of the spec version its change makes (the picker's row, "Added an emergency contact"). */
const TITLE_ASK = 'What changed, for the person who asked: past tense, 3–6 words, no full stop (“Added an emergency contact”).';
/** What the editor's `say` is asked to be: the closing line the app's owner reads once the change is in. */
const SAY_ASK = 'One sentence for the app’s owner: what the plan does now that it didn’t before, in plain words; no field names.';

// the generator's own tables (model.ts RESERVED_MODELS) and every App… name
const RESERVED_MODELS = new Set(GEN_RESERVED);
/** A model that would keep notifications by hand: the platform keeps them, and the bell and notification centre read only its own. */
const OWN_NOTIFICATIONS = /^(Notification|Alert|Notice|Inbox(Item)?)s?(Profile|Item|Log|Record|Message|Entry)?$/;
const RESERVED_FIELDS = new Set(['id', 'state', 'createdAt', 'updatedAt', 'createdById', 'updatedById']);

/* ---------- arguments ---------- */

/**
 * `mode look`: only a new look ("Try another look" on a planned app); the data model, workflows, screens and demo data stay as they are.
 * `mode prelook`: the Brief prepared before Approve (a LOOK job, while the interview goes on), into the job's own folder and never into
 * specs/, gen-projects/ or a database: the look (`look.out.json`), the demo rows (`demo.out.json`) and the generator's data check of the
 * data model those rows were made for (`check.out.json`, run on the job's own copy of the spec; its verdict rides in the rows as
 * `checked`). When no rows come from it (no skeleton, a skeleton that doesn't compile, a seed that fails, rows that still fit), it
 * says so at once with `demo.none`, so a Spec following it stops waiting for them.
 * `mode prelook --another`: "Try another look" before Approve: the look is designed anew (no saved design is reused) and drawn away from the
 * look the Brief has now, as `look` draws away from the app's last one; nothing else is made again.
 * `through`: approved with the Brief (one run, no Approve Spec): a Build follows this run (pages-run --follow), so the
 * manifest goes on disk as soon as it can, the site map's frame stays as it was once mapping starts, and every page's
 * map lands in screens.json the moment it passes; `sitemap.done` in the job folder says the mapping is over.
 * The app's database, as `build` and `edit` load it (`app:data`), is told step by step as `spec.db` events: `creating` when the load
 * begins, `pushed` once the tables are in it, `loaded` once the demo rows are, `ready` when `data.ready` is written (`through` only),
 * and `failed` when the database refuses the data (a fix round then begins again with `creating`). An edit tells it too: the Build
 * page leaves an edit's database out of its film (it reads the run as an edit by its `spec.snapshot`).
 */
type Args = { job: string; slug: string; brief: string; dir: string; webPort: number; apiPort: number; mode: 'build' | 'edit' | 'look' | 'prove' | 'prelook'; prompt?: string; target?: string; maxCost: number; specRoot?: string; prep?: string; through?: boolean; another?: boolean };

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
    mode, prompt: get('prompt'), target: get('target'), maxCost: Number(get('max-cost') ?? 8), prep: get('prep'), through: argv.includes('--through'), another: argv.includes('--another'),
  };
  if (!/^[a-z][a-z0-9]*$/.test(a.slug)) fail(`--slug must be one lowercase word (got ${a.slug})`);
  if (mode === 'edit' && !a.prompt) fail('--mode edit needs --prompt <file>');
  if (a.another && mode !== 'prelook') fail('--another is for --mode prelook');
  return a;
}

/* ---------- the spec in memory ---------- */

type Need = { model: string; field: string; def: RawField; why: string };
const spec = {
  roles: [] as RawRole[],
  /**
   * The brief's administrator, as the generator's built-in ADMIN; undefined when the brief has none. Then ADMIN is no
   * role of this app: no access, chat, page, test actor or demo account is made for it (an older app whose spec already
   * gives ADMIN something keeps it).
   */
  admin: undefined as RawRole | undefined,
  /** The account features the brief's sign-in decisions ask for (`backend.auth`); undefined: plain sign-in, as before. */
  auth: undefined as AppAuth | undefined,
  entities: new Map<string, RawEntity>(),
  workflows: new Map<string, RawWorkflow>(),
  /** workflow key → its file name, for files that existed before (edit mode keeps their names) */
  files: new Map<string, string>(),
  needs: [] as Need[],
  /** Entities whose rows other signed-in people are meant to see: left out of row ownership. */
  shared: new Set<string>(),
  /** Chat between people (`backend.chat`), when the brief has people talking to each other. */
  chat: null as Record<string, unknown> | null,
  contract: null as Contract | null,
  /** The app's look (frontend theme, brand and design), once the look agent has set one. */
  look: null as Look | null,
  art: null as Art | null,
  /** Every page and the way around them, once the screens agent has set a plan that checks. */
  screens: null as ScreensPlan | null,
  /** What the app must do, in writing, with its numbers: a complex build's plan. */
  behaviours: null as Behaviours | null,
  /** The plan's cases, bound to the app's real actions. */
  cases: new Map<string, AcceptanceCase>(),
  /** Things the brief asked for that the language can't do, as the agents reported them. */
  gaps: [] as { need: string; why: string; closest: string }[],
  /** Small checked TypeScript modules for what steps can't say, by file name. */
  code: new Map<string, string>(),
};

type Look = { theme: unknown; brand: unknown; design: Record<string, unknown> };

const lane = (l: LaneKey, state: LaneState, text?: string) => emit({ type: 'lane', lane: l, state, ...(text ? { text } : {}) });
/** One step of the app's database (`spec.db`), as the Build plays it: "Database is being created", then the demo rows. */
const db = (step: DbStep, more: Omit<Extract<JobEvent, { type: 'spec.db' }>, 'type' | 'step'> = {}) => emit({ type: 'spec.db', step, ...more });
/**
 * A line of app:data that says the tables are in the database: Prisma's own, once its push is over ("Your database is now in sync with
 * your Prisma schema.", or "The database is already in sync with the Prisma schema." when there was nothing to change, as on every load
 * after the first), or the generator's, as the demo rows begin ("  db: seed …"). Prisma's line comes straight from its own process, so
 * it is heard as soon as it is printed, whatever the generator's own output waits for.
 */
const PUSHED = /^\s*db: seed\b|in sync with (your|the) (Prisma )?schema/i;
/** The role names a spec may use: the brief's (ADMIN only when it is the brief's administrator), and USER. */
const knownRoles = () => new Set([...(spec.admin ? ['ADMIN'] : []), 'USER', ...spec.roles.map((r) => r.name)]);
/** The app's roles, as the agents are shown them. */
const appRoles = () => [...(spec.admin ? ['ADMIN'] : []), ...spec.roles.map((r) => r.name)];
/** Why a spec part that gives ADMIN something is refused, when the brief has no administrator; null when it's fine. */
const noAdmin = (...parts: unknown[]) =>
  !spec.admin && mentionsAdmin(...parts)
    ? `ADMIN isn't one of this app's roles (the brief has no administrator): give it to the brief's roles that do this work (${spec.roles.map((r) => r.name).join(', ') || 'none yet'})`
    : null;
const plannedModels = () => new Set([...spec.entities.keys(), ...(spec.contract?.entities ?? []).map((e) => e.model)]);
const openNeeds = () => spec.needs.filter((n) => !spec.entities.get(n.model)?.fields?.[n.field]);
/** need_field requests that were told about a link the entity already has: asked again, they are meant. */
const twinAsked = new Set<string>();

/** An entity the generator would accept, checked now rather than at the end. */
/** A field a create must supply: no `?`, no default. */
function mustBeGiven(f: RawField | undefined): boolean {
  if (f === undefined) return false;
  if (typeof f === 'string') return !/[?=]/.test(f);
  return !(f as { optional?: boolean }).optional && (f as { default?: unknown }).default === undefined;
}

function checkEntity(raw: unknown): { ok: true; entity: RawEntity; warnings: string[] } | { ok: false; why: string } {
  const r = EntitySchema.safeParse(raw);
  if (!r.success) return { ok: false, why: zodWhy(r.error) };
  const e = r.data as unknown as RawEntity;
  // screens are the screens agent's: a ui block written by the data side would only constrain them (an edit keeps an existing one)
  // the one ui key the data side owns: a hand-kept order (a board's cards) is part of the data
  const onlyRank = e.ui !== undefined && typeof e.ui === 'object' && e.ui !== null && Object.keys(e.ui).every((k) => k === 'rank');
  if (e.ui !== undefined && !onlyRank && !spec.entities.get(e.model)?.ui) return { ok: false, why: 'leave out "ui" (only "ui": { "rank": true } is yours, for records people put in order): the screens agent decides lists, forms and what is public' };
  if (RESERVED_MODELS.has(e.model) || /^App[A-Z]/.test(e.model)) return { ok: false, why: `${e.model} is a model the app already has (reserved: ${[...RESERVED_MODELS].join(', ')}, and every App… name); pick another name` };
  if (OWN_NOTIFICATIONS.test(e.model)) return { ok: false, why: `the app already keeps notifications: the bell and the notification centre show the platform's own. Don't model ${e.model} — the workflows send one with a "notify" step (to a role, a person or a record's owner)` };
  const reserved = Object.keys(e.fields).filter((f) => RESERVED_FIELDS.has(f));
  if (reserved.length) return { ok: false, why: `${reserved.join(', ')} ${reserved.length === 1 ? 'is' : 'are'} added by the generator; remove ${reserved.length === 1 ? 'it' : 'them'}` };
  const hasMachine = [...spec.workflows.values(), ...(spec.contract?.machines ?? [])].some((w) => w.kind === 'stateMachine' && w.subject === e.model);
  if (hasMachine && Object.keys(e.fields).some((f) => /^(status|state)$/i.test(f))) {
    return { ok: false, why: `${e.model} has a workflow, which gives it its state column: drop the status field` };
  }
  const unfillable = (e.system ?? []).filter((n) => n !== e.numbering?.field && mustBeGiven(e.fields[n]));
  if (unfillable.length) {
    return { ok: false, why: `${unfillable.join(', ')} ${unfillable.length === 1 ? 'is' : 'are'} in "system", so nothing can fill ${unfillable.length === 1 ? 'it' : 'them'} when a row is created and every create would fail. Make ${unfillable.length === 1 ? 'it' : 'them'} optional ("datetime?") or give a default; a value worked out from other fields stays optional and is computed in hooks.afterWrite` };
  }
  const bad = Object.entries(e.fields).filter(([, f]) => typeof f === 'string' && !SHORTHAND_RE.test(f)).map(([name, f]) => `${name}: ${f}`);
  if (bad.length) return { ok: false, why: `not a field type: ${bad.join(', ')} (use ${SHORTHAND_HELP})` };
  const admin = noAdmin((e as { api?: unknown }).api);
  if (admin) return { ok: false, why: admin };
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

let schemaDone = false;
/** The Brief's UI components (recorded, and found in its words): the Spec gives each its field and page. */
let planned: PlannedComponent[] = [];

/** `done`, unless `problems` still lists something: then the agent hears what is left and keeps going (at most 3 times). */
function gatedDone(problems: () => string[], onDone: (summary: string) => void) {
  let refused = 0;
  return def(tool('done', 'Finish: a one-line summary of what you did.', { summary: z.string() }, async ({ summary }) => {
    const left = refused < 3 ? problems() : [];
    if (left.length) {
      refused++;
      return reply(`Not finished yet:\n- ${left.join('\n- ')}\nFix these, then call done again.`, true);
    }
    onDone(summary);
    return reply('ok — finished; stop here.');
  }));
}
let workflowsDone = false;

const compactEntities = () =>
  [...spec.entities.values()].map((e) => ({
    model: e.model,
    fields: Object.fromEntries(Object.entries(e.fields).map(([k, f]) => [k, typeof f === 'string' ? f : 'values' in f ? `enum(${f.values.join('|')})` : `→ ${f.relation}`])),
  }));

/** A tool input that is a JSON object (never JSON in a string: no escaped quotes to write). */
const OBJECT = z.record(z.string(), z.unknown());

/** A way to say "this can't be done", so a requirement that can't be met is listed instead of quietly faked. */
const gapTool = () =>
  def(tool(
    'report_gap',
    'Say that the brief asks for something this language can\'t do: what was asked, why it can\'t be done, and the closest honest thing you built. It is shown to the person.',
    { need: z.string(), why: z.string(), closest: z.string() },
    async (g) => {
      spec.gaps.push(g);
      log(`gap: ${g.need} (${g.why})`);
      return reply({ ok: true, gap: spec.gaps.length - 1 });
    },
  ));

/**
 * Real code, for the part the language can't express and nothing else. It has to answer to a reported gap, it goes through
 * the same import rules the compiler holds it to, and the project's own compiler and the logic gate check it after.
 */
/**
 * A record's link is stored in its foreign key: in a query or a write, `habit: id` (the relation's name with a plain
 * id) doesn't compile — it is `habitId: id`, or `habit: { connect: { id } }` in a write. Caught when the module is put,
 * not when the Build compiles the app (seen in a habit tracker's tick).
 */
function relationIdProblems(source: string): string[] {
  const out = new Set<string>();
  const relations = new Set([...spec.entities.values()].flatMap((e) => Object.entries(e.fields).filter(([, f]) => typeof f === 'object' && f !== null && 'relation' in f).map(([name]) => name)));
  for (const line of source.split('\n').filter((l) => /\b(where|data)\s*:/.test(l))) {
    for (const name of relations) {
      const m = new RegExp(`[{,]\\s*${name}\\s*:\\s*(?!\\{|z\\.)([A-Za-z_$][\\w$.]*|['"\`])`).exec(line);
      if (m) out.add(`"${name}: ${m[1]}…" in a where/data: a link is its foreign key — write ${name}Id: <id> (or ${name}: { connect: { id } } in a write)`);
    }
  }
  return [...out];
}

const codeTool = () =>
  def(tool(
    'put_code',
    'Write a small checked TypeScript module (specs/<app>/code/api/<file>.ts), only for something steps cannot express and only after report_gap. `gap` is the number report_gap gave back. A procedure module exports `run(c: CodeCtx<Input>)`; a function module exports the named functions a `kind: "code"` workflow file declares (FORMAT §5.10).',
    { file: z.string().regex(/^[a-z][a-zA-Z0-9]*$/), source: z.string().min(1), gap: z.number().int().min(0) },
    async ({ file, source, gap }) => {
      if (!spec.gaps[gap]) return reply(`There is no gap ${gap}. Call report_gap first: a module has to answer to something the language can't do.`, true);
      const problems = [...codeProblems(source), ...relationIdProblems(source)];
      if (problems.length) return reply(`Rejected:\n${problems.map((x) => `- ${x}`).join('\n')}`, true);
      try {
        new (globalThis as unknown as { Bun: { Transpiler: new (o: { loader: string }) => { scan(code: string): unknown } } }).Bun.Transpiler({ loader: 'ts' }).scan(source);
      } catch (err) {
        return reply(`Rejected: that doesn't parse: ${(err as Error).message.slice(0, 200)}`, true);
      }
      spec.code.set(file, source);
      log(`code module: ${file} (for: ${spec.gaps[gap].need})`);
      return reply({ ok: true, file: `code/api/${file}.ts` });
    },
  ));

function schemaTools(by: 'schema' | 'editor'): AnyTool[] {
  return [
    gapTool(),
    def(tool(
      'put_entity',
      'Add or replace one entity: the whole entity object (model, fields, and optionally label, system, numbering, unique, audit). Returns what to fix, or ok plus any field requests from the workflows designer.',
      { entity: OBJECT },
      async ({ entity }) => {
        const c = checkEntity(entity);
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
      'mark_shared',
      'Say that other signed-in people are meant to see this entity\'s rows (a community\'s posts, a members\' directory). Without it, a row linked to someone who signs in from outside is private to them.',
      { model: z.string(), why: z.string() },
      async ({ model, why }) => {
        if (!plannedModels().has(model)) return reply(`There is no entity ${model}.`, true);
        spec.shared.add(model);
        log(`row ownership: ${model} is shared (${why})`);
        return reply({ ok: true });
      },
    )),
    def(tool(
      'set_chat',
      'Turn on chat between people (`backend.chat`): { direct?: [role expression, or [roleA, roleB]], groups?: role expression, records?: [{ entity, members: ["$row.<path to a User id>"], staff?: role expression }], calls?: boolean, files?: boolean }. Use it when the brief has people messaging each other or about a record (a customer and their provider, a team). Pass null to turn it off.',
      { chat: z.union([OBJECT, z.null()]) },
      async ({ chat }) => {
        if (chat === null) {
          spec.chat = null;
          return reply({ ok: true, chat: 'off' });
        }
        const r = BackendSchema.shape.chat.safeParse(chat);
        if (!r.success) return reply(`Rejected: ${zodWhy(r.error)}`, true);
        const admin = noAdmin(r.data);
        if (admin) return reply(`Rejected: ${admin}.`, true);
        const missing = (r.data?.records ?? []).filter((x) => !plannedModels().has(x.entity)).map((x) => x.entity);
        if (missing.length) return reply(`Rejected: no entity ${missing.join(', ')}. Put the entity first.`, true);
        spec.chat = r.data as Record<string, unknown>;
        log(`chat: ${JSON.stringify(spec.chat)}`);
        return reply({ ok: true });
      },
    )),
    def(tool(
      'set_roles',
      `Replace the app roles — the brief's, nothing more: a list of { name (SCREAMING_SNAKE), label, staff, description? }. ${spec.admin ? 'ADMIN is the brief\'s administrator and already exists' : 'This app has no administrator: never add one'}; USER and SYSTEM are reserved.`,
      { roles: z.array(OBJECT) },
      async ({ roles }) => {
        const r = z.array(z.object({ name: z.string().regex(/^[A-Z][A-Z0-9_]*$/), label: z.string().min(1), staff: z.boolean(), description: z.string().optional() })).safeParse(roles);
        if (!r.success) return reply(`Rejected: ${zodWhy(r.error)}`, true);
        const bad = r.data.filter((x) => x.name === 'ADMIN' || x.name === 'USER' || x.name === 'SYSTEM');
        if (bad.length) return reply(`Rejected: ${bad.map((x) => x.name).join(', ')} ${spec.admin ? 'already exist(s) or are reserved' : 'are reserved (this app has no administrator)'}; leave them out.`, true);
        spec.roles = r.data;
        emit({ type: 'spec.roles', roles: spec.roles });
        return reply({ ok: true, roles: spec.roles.map((x) => x.name) });
      },
    )),
  ];
}

function workflowTools(by: 'workflows' | 'editor'): AnyTool[] {
  return [
    gapTool(),
    codeTool(),
    def(tool(
      'put_workflow',
      'Add or replace one workflow file: the whole file object (kind stateMachine | procedures | registration | …). Returns what to fix, or ok.',
      { workflow: OBJECT },
      async ({ workflow }) => {
        const c = checkWorkflow(workflow);
        if (!c.ok) return reply(`Rejected: ${c.why}. Fix it and put it again.`, true);
        // A registration is a public sign-up page anyone can use. For a role the brief calls staff (HR, a manager, a
        // dentist…) that hands its powers to strangers: staff accounts are made by the admin instead. Only the person's
        // own change request (the editor) may still ask for one.
        const reg = c.workflow as { kind?: string; role?: string };
        if (by === 'workflows' && reg.kind === 'registration' && reg.role) {
          const role = [...spec.roles, ...(spec.contract?.roles ?? [])].find((r) => r.name === reg.role);
          if (role?.staff) return reply(`Rejected: ${reg.role} is a staff role, and a registration lets anyone on the internet sign up as one. Staff accounts are made by the admin; drop this registration (keep sign-up for the public roles only).`, true);
        }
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
      reply({ entities: compactEntities(), openFieldRequests: openNeeds(), roles: appRoles() }),
    )),
    def(tool(
      'need_field',
      'Ask for a field your workflow uses that the entity doesn\'t have yet. definition is the manifest field definition: a type string ("datetime?") or an object ({"values":["A","B"]}, {"relation":"Order","onDelete":"Cascade"}).',
      { model: z.string(), field: z.string(), definition: z.union([z.string(), OBJECT]), why: z.string() },
      async ({ model, field, definition, why }) => {
        const p = { value: typeof definition === 'string' ? definition.trim().replace(/^["'`]+|["'`]+$/g, '') : definition };
        const probe = EntitySchema.safeParse({ model: 'Probe', fields: { [field]: p.value } });
        if (!probe.success) return reply(`Rejected: ${zodWhy(probe.error)}`, true);
        if (typeof p.value === 'string' && !SHORTHAND_RE.test(p.value)) return reply(`Rejected: "${p.value}" is not a field type (use ${SHORTHAND_HELP})`, true);
        if (!plannedModels().has(model)) return reply(`There is no entity ${model}.`, true);
        if (spec.entities.get(model)?.fields?.[field]) return reply({ ok: true, note: `${model}.${field} already exists` });
        // A second link to an entity the model already links to is usually the same link under another name (a
        // Restaurant's "owner" asked for again as "user"): merged in, the two clash on the target's back-relation, the
        // fixer drops one, and every step naming the dropped one breaks. Asked again, it is a second link on purpose.
        const target = typeof p.value === 'object' && p.value && 'relation' in p.value ? String((p.value as { relation: unknown }).relation) : null;
        const twin = target
          ? Object.entries(spec.entities.get(model)?.fields ?? {}).find(([, f]) => typeof f === 'object' && f && 'relation' in f && String((f as { relation: unknown }).relation) === target)?.[0]
          : undefined;
        const ask = `${model}.${field}`;
        if (twin && !twinAsked.has(ask)) {
          twinAsked.add(ask);
          return reply(`${model} already links to ${target} as "${twin}". If ${field} means the same ${target}, use "${twin}" in your steps instead (e.g. $row.${twin}) and don't ask for ${field}. If it is a different ${target} (a second person), call need_field again with the same arguments.`, true);
        }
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
const LookInput = LookSchema.extend({ art: ArtSchema.optional() });
let lookDone = false;
/** What the person chose themselves: their colours and their fonts are never sent back for being like another app's. */
let lookPerson: { colours: boolean; fonts: boolean; named?: string[]; words?: boolean; canvas?: boolean } = { colours: false, fonts: false };
/** The complex elements the brief's app will show: each needs a preset of its own in the look. */
let lookUses: string[] = [];
/** The direction drawn for this app (ids per axis): the checker holds the look to its hue and account control. */
let lookIds: SeedIds = {};
/** How many times the look came back too close to another app: after two, it is the person's and passes. */
let lookalikeRounds = 0;
const LOOKALIKE_ROUNDS = 2;

const RAW_COLOUR = /\b(?:bg|text|border|from|to|via|ring|fill|stroke|divide|outline|decoration|caret|shadow)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}|\[#[0-9a-fA-F]{3,8}\])/;

/** A signature is a kit `drawing`, placed as a named view: what the manifest would refuse is sent back here, in the generator's own words. */
function signatureProblems(art: Art): string[] {
  const out: string[] = [];
  for (const s of art.signature) {
    const r = ViewNodeSchema.safeParse(s.drawing);
    if (!r.success) out.push(`art.signature "${s.name}": ${zodWhy(r.error)}`);
    else if ((s.drawing as { el?: unknown }).el !== 'drawing') out.push(`art.signature "${s.name}": the drawing is a { "el": "drawing", "viewBox": …, "shapes": […] } node`);
  }
  return out;
}

/** What the build needs from the look on top of the generator's own schema, and how it differs from every other app. */
function lookProblems(slug: string, look: z.infer<typeof LookSchema>): string[] {
  const d = look.design;
  const out: string[] = [];
  if (!d.colors?.dark) out.push('design.colors.dark: a designed dark palette');
  if (!d.typography?.heading || !d.typography?.body) out.push('design.typography: both a heading and a body font');
  if (Object.keys(d.elements ?? {}).length < 5) out.push(`design.elements: presets for at least 5 elements (has ${Object.keys(d.elements ?? {}).length})`);
  if (Object.keys(d.styles ?? {}).length < 10) out.push(`design.styles: at least 10 named styles (has ${Object.keys(d.styles ?? {}).length})`);
  const bare = lookUses.filter((el) => Object.keys(((d.elements ?? {}) as Record<string, { parts?: object }>)[el]?.parts ?? {}).length < 2);
  if (bare.length) out.push(`design.elements: ${bare.map((el) => `\`${el}\``).join(', ')} ${bare.length === 1 ? 'is' : 'are'} on this app's pages: give each a preset with its drawn variant and classes on at least two of its parts`);
  const fixed = RAW_COLOUR.exec(JSON.stringify([d.styles ?? {}, d.elements ?? {}]));
  if (fixed) out.push(`"${fixed[0]}" in design.styles or design.elements is a fixed colour: use the app's own (bg-background, bg-card, bg-muted, bg-primary, text-foreground, text-muted-foreground, border-border), so it follows dark mode and every tone`);
  // whether words can be read isn't a matter of taste: it has no limit on rounds
  out.push(...contrastProblems(d.colors, lookPerson.named ?? []).map((i) => `${i.rule}: ${i.text}`));
  if (out.length || lookalikeRounds >= LOOKALIKE_ROUNDS) return out;
  const issues = lookIssues(ROOT, slug, look, { ids: lookIds, person: lookPerson });
  if (issues.length) {
    lookalikeRounds++;
    for (const i of issues) log(`distinct look: ${i.rule}: ${i.text}`);
    out.push(...issues.slice(0, 4).map((i) => `${i.rule}: ${i.text}`));
    out.push('make this app look like itself, not like another Studio app');
  }
  return out;
}

/** A change merged into a look: objects key by key at every depth, `null` removes a key, anything else replaces. */
function deepMerge(base: unknown, change: unknown): unknown {
  if (change === null) return undefined;
  const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!plain(change) || !plain(base)) return change;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(change)) {
    const m = deepMerge(out[k], v);
    if (m === undefined) delete out[k];
    else out[k] = m;
  }
  return out;
}

/** The look's signature drawings as named views, so any writer can place one. */
function signatureViews(existing: unknown): { views?: Record<string, unknown> } {
  if (!spec.art) return {};
  return { views: { ...((existing ?? {}) as Record<string, unknown>), ...Object.fromEntries(spec.art.signature.map((s) => [s.name, [s.drawing]])) } };
}

/** `saved`: a look from the library, for a tailor: it starts there, and is held to changing what makes it this business's own. */
function lookTools(slug: string, direction: string, saved?: StoredLook): AnyTool[] {
  // the look as it was last set or adjusted, passed or not: a fix adjusts it instead of writing it all again. A tailor starts from
  // the saved look without its layout (header, console, page, account, sections), which is drawn for this app
  let last: unknown = saved ? tailorStart(saved) : spec.look ? structuredClone({ ...spec.look, ...(spec.art ? { art: spec.art } : {}) }) : null;
  const accept = (value: unknown) => {
    const r = LookInput.safeParse(value);
    if (!r.success) return reply(`Rejected: ${zodWhy(r.error)}. Fix exactly that with adjust_look (only what changes).`, true);
    const { art, ...look } = r.data;
    // a change to an app designed before the design language existed has none to keep; a new look always says what it means
    if (!art && !spec.look) return reply('Not yet:\n- art: the idea, the design language, a direction for each page kind and the signature drawings\nAdd it with adjust_look (only what changes).', true);
    const problems = [...(art ? signatureProblems(art) : []), ...lookProblems(slug, look), ...(saved ? tailorProblems(saved, look, art, { ids: lookIds, theirWords: lookPerson.words }) : [])];
    if (problems.length) return reply(`Not yet:\n${problems.map((x) => `- ${x}`).join('\n')}\nFix exactly these with adjust_look (only what changes).`, true);
    spec.look = look as Look;
    if (art) spec.art = art;
    const tokens = designTokens(ROOT, look.design, look.theme);
    emit({ type: 'spec.look', design: tokens, direction, ...(art ? { art: { idea: art.idea, language: art.language } } : {}) });
    lane('look', 'working', `${tokens.fonts.headingFamily ?? tokens.fonts.heading ?? 'Fonts'} & ${tokens.fonts.bodyFamily ?? tokens.fonts.body ?? '…'}${tokens.corners ? ` · ${tokens.corners} corners` : ''}`);
    return reply({ ok: true });
  };
  return [
    ...(saved ? [] : [def(tool(
      'set_look',
      'Set the whole look: the object { theme, brand, design, art } itself (FORMAT §4 and §4.7). Returns what to fix, or ok.',
      { look: OBJECT },
      async ({ look }) => {
        last = structuredClone(look);
        return accept(last);
      },
    ))]),
    def(tool(
      'adjust_look',
      'Change part of the look as it was last set: { theme?, brand?, design?, art? } with only the keys that change, merged at every depth (null removes a key). `renames`: [{ from, to }] named styles to rename, applied first, so every "@name" use follows (send the rest under the new names). Returns what to fix, or ok.',
      { theme: OBJECT.optional(), brand: OBJECT.optional(), design: OBJECT.optional(), art: OBJECT.optional(), renames: z.array(z.object({ from: z.string(), to: z.string() })).optional() },
      async ({ renames, ...change }) => {
        if (!last) return reply('There is no look yet: set the whole look with set_look first.', true);
        if (renames?.length) {
          const r = renameStyles(last as { design?: unknown }, renames, GENERIC);
          if (r.problems.length) return reply(`Rejected (nothing was changed): ${r.problems.join('; ')}. Fix exactly that and send the whole call again with adjust_look.`, true);
          last = r.look;
        }
        last = deepMerge(last, Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)));
        return accept(last);
      },
    )),
  ];
}

/**
 * The look's direction, kept beside the spec: the build reads its sign-in and navigation concept, the Spec page
 * its summary and facets (the person's own words, when they described the look).
 */
function writeDirection(a: Args, seed: DesignSeed, seedIds: SeedIds, dir: ReturnType<typeof direction>, source: DesignSource, library?: { id: string; score: number }) {
  mkdirSync(specDir(a), { recursive: true });
  const look = { v: 2, drawnAt: new Date().toISOString(), ...ownerTag(), seed, seedIds, summary: dir.summary, fromPerson: dir.fromPerson, facets: dir.facets, source, ...(library ? { library } : {}) };
  writeFileSync(path.join(specDir(a), 'look.json'), `${JSON.stringify(look, null, 2)}\n`);
}

/** The approved look's palette beside its direction (look.json), so later draws can steer away from its colour. */
function recordPalette(a: Args, look: z.infer<typeof LookSchema>) {
  const file = path.join(specDir(a), 'look.json');
  const was = readJson(file) as Record<string, unknown> | null;
  if (!was) return;
  const p = paletteOf(look.design);
  const palette = { signal: p.signal?.hex, band: p.signal?.band, canvas: p.canvas, preset: look.theme?.preset, mono: p.mono };
  writeFileSync(file, `${JSON.stringify({ ...was, palette, ...(spec.art ? { art: spec.art } : {}), distinct: { lookRounds: lookalikeRounds } }, null, 2)}\n`);
}

/** The direction as the Spec page shows it: the person's own words first (when they described the look), then the drawn axes the prompt offered, facet by facet. */
function direction(seed: DesignSeed, person: Person) {
  const fromPerson = !!person.words;
  const summary = fromPerson ? `the person's own — ${person.words.slice(0, 120)}` : seedSummary(seed);
  const gone: string[] = displaced(person);
  const drawn = Object.entries(seed).filter(([k]) => !gone.includes(k)).map(([key, text]) => ({ key, text }));
  return { summary, fromPerson, facets: fromPerson ? [{ key: 'yours', text: person.words }, ...drawn] : drawn };
}

/* ---------- live drafts: what each agent is writing, as far as it is complete ---------- */

const drafted = new Map<string, string>(); // what was last sent, by draft key

function sendDraft(kind: 'workflow' | 'screens' | 'look' | 'entity' | 'behaviours', key: string, value: unknown, sig: string) {
  if (drafted.get(`${kind}:${key}`) === sig) return;
  drafted.set(`${kind}:${key}`, sig);
  emit({ type: 'spec.draft', kind, key, value });
}

/** A tool call still being written, as a draft for the Spec page: only what is complete, and only when it grew. */
function onDraft(tool: string, input: string) {
  const v = partialJson(input) as { entity?: { model?: string; fields?: Record<string, unknown> }; workflow?: RawWorkflow; look?: { theme?: { font?: string }; design?: Record<string, unknown> }; plan?: { pages?: unknown[] } } | undefined;
  if (tool === 'put_behaviours') {
    // the plan as far as it is written: each rule, calculation and case once it is whole, so the page can list them
    const bh = (partialJson(input) as { behaviours?: Record<string, unknown[]> } | undefined)?.behaviours;
    if (!bh) return;
    const list = (k: string) => (Array.isArray(bh[k]) ? (bh[k] as Record<string, unknown>[]) : []);
    const rules = list('rules').filter((r) => typeof r?.id === 'string' && typeof r?.text === 'string').map((r) => ({ id: r.id, text: r.text }));
    const calculations = list('calculations').filter((c) => typeof c?.id === 'string' && typeof c?.name === 'string').map((c) => ({ id: c.id, name: c.name, formula: c.formula ?? null }));
    const counts = { journeys: list('journeys').length, cases: list('cases').length };
    sendDraft('behaviours', 'plan', { rules, calculations, ...counts }, `${rules.length}:${calculations.length}:${counts.journeys}:${counts.cases}`);
    return;
  }
  if (tool === 'put_entity') {
    // a table as far as it is written: its name, then each field as it is completed, so it grows on the page
    const e = v?.entity;
    if (typeof e?.model !== 'string' || !e.model) return;
    const n = Object.keys(e.fields ?? {}).length;
    sendDraft('entity', e.model, e, `${n}`);
  } else if (tool === 'put_workflow') {
    const w = v?.workflow;
    if (!w?.kind) return;
    const n = (w.states?.length ?? 0) + (w.transitions?.length ?? 0) + (w.procedures?.length ?? 0);
    sendDraft('workflow', 'draft', w, `${workflowKey(w)}:${n}`);
  } else if (tool === 'set_look') {
    const l = v?.look;
    if (!l?.design) return;
    const tokens: DesignTokens = designTokens(ROOT, l.design, l.theme);
    sendDraft('look', 'draft', tokens, JSON.stringify(tokens));
  } else if (tool === 'set_screens') {
    const pages = v?.plan?.pages;
    if (!Array.isArray(pages)) return;
    sendDraft('screens', 'draft', pages, String(pages.length));
  }
}

/** The latest of the look agent's reasoning (its summary), a few lines for the Look tab's ticker. */
function onThinking(text: string) {
  const lines = text.replace(/\*\*/g, '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const tail = lines.slice(-3).join(' ').slice(-320);
  if (tail) emit({ type: 'spec.thinking', agent: 'look', text: tail });
}

/* ---------- the screens ---------- */

let screensDone = false;
let checker: Checker | null = null;

/** The workflow files as the generator reads them, from memory. */
const workflowFiles = () => Object.fromEntries([...spec.workflows].map(([k, w]) => [spec.files.get(k) ?? `${k}.workflow.json`, w]));

/** The manifest's app, backend and look as they are now in memory (what writeSpec would write, minus the rest of a frontend). */
function lookOnly(a: Args, brief: Brief) {
  const m = manifestOf(a, brief);
  const fe = (m.frontend ?? {}) as Record<string, unknown>;
  return { ...m, frontend: { ...(fe.theme ? { theme: fe.theme } : {}), ...(fe.brand ? { brand: fe.brand } : {}), ...(fe.design ? { design: fe.design } : {}) } };
}

function screensCtx(a: Args, brief: Brief): ScreensCtx {
  checker ??= new Checker(ROOT, a.slug, a.dir);
  return {
    brief,
    checker,
    base: () => lookOnly(a, brief),
    workflowFiles,
    users: () => (readJson(path.join(specDir(a), 'seed', 'users.json'))?.users ?? []),
    admin: spec.admin,
  };
}

/** The editor's way to change the plan ("add a wishlist page"): the screens agent's own tools, from the plan as it is. */
function screensTools(a: Args, brief: Brief): AnyTool[] {
  return screensAgent(ROOT, screensCtx(a, brief), { onPlan: setScreens, start: spec.screens }).tools.filter((t) => ['set_screens', 'patch_screens'].includes((t as { name: string }).name));
}

/** A Build follows this run (--through): the slug whose screens.json it reads, written the moment the plan changes. */
let throughSlug: string | null = null;

function setScreens(plan: ScreensPlan) {
  spec.screens = plan;
  emit({ type: 'spec.screens', plan });
  // the frame (and each page's map after it) reaches the Build at once, not at the next check round
  if (throughSlug) writeScreens(ROOT, throughSlug, plan);
  lane('screens', 'working', `${plan.pages.length} pages · ${Object.keys(plan.surfaces).length} area${Object.keys(plan.surfaces).length === 1 ? '' : 's'}`);
}

/* ---------- files ---------- */

/** The app's spec folder: specs/<slug>, or (preparing a Brief before Approve) one in the job's own folder. */
function specDir(a: Args) {
  return path.join(a.specRoot ?? path.join(ROOT, 'specs'), a.slug);
}

/** Reads what is on disk (edit mode and older projects): roles, entities, workflow files, the look, the screens. */
function readSpec(a: Args) {
  const dir = specDir(a);
  const m = JSON.parse(readFileSync(path.join(dir, `${a.slug}.manifest.json`), 'utf8'));
  spec.roles = m.backend?.roles ?? [];
  for (const e of m.backend?.entities ?? []) spec.entities.set(e.model, e);
  if (m.frontend?.design) spec.look = { theme: m.frontend.theme, brand: m.frontend.brand, design: m.frontend.design };
  spec.screens = readScreens(ROOT, a.slug);
  const code = path.join(dir, 'code', 'api');
  if (existsSync(code)) for (const f of readdirSync(code).filter((n) => n.endsWith('.ts'))) spec.code.set(f.replace(/\.ts$/, ''), readFileSync(path.join(code, f), 'utf8'));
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
 * When the brief has an administrator, ADMIN is staff on every staff page, so it is staff in the app's conversations
 * too: a writer left it out of a record's chat, and the admin met "you're not in this conversation" on that record's
 * own page. Only plain role lists ("LEAD|PLANNER") are added to. An app without an administrator is left as written.
 */
function adminInChat(chat: Record<string, unknown>): Record<string, unknown> {
  if (!spec.admin) return chat;
  const add = (expr: unknown) => (typeof expr === 'string' && /^[A-Z][A-Z0-9_]*(\|[A-Z][A-Z0-9_]*)*$/.test(expr) && !expr.split('|').includes('ADMIN') ? `${expr}|ADMIN` : expr);
  const c = structuredClone(chat) as { records?: { staff?: unknown }[]; groups?: unknown; direct?: unknown[] };
  if (Array.isArray(c.records)) c.records = c.records.map((r) => ({ ...r, staff: r.staff === undefined ? 'ADMIN' : add(r.staff) }));
  if (c.groups !== undefined) c.groups = add(c.groups);
  if (Array.isArray(c.direct) && typeof c.direct[0] === 'string') c.direct = [add(c.direct[0]), ...c.direct.slice(1)];
  return c;
}

/**
 * The account features as the generator can build them: a role with a record of its own (a Tenant, a Contractor) joins
 * through a sign-up, not an invitation, so it leaves the invitation list — once, as a gap the person is told about.
 */
const invitedOut = new Set<string>();
function authFor(scopes: RoleScope[]): AppAuth | undefined {
  const a = spec.auth;
  if (!a || !a.invite) return a;
  const profiled = new Set(scopes.filter((x) => x.principal && x.principal !== 'User').map((x) => x.role));
  const roles = a.invite.roles.split('|').filter((r) => !profiled.has(r));
  for (const r of a.invite.roles.split('|').filter((x) => profiled.has(x) && !invitedOut.has(x))) {
    invitedOut.add(r);
    const label = spec.roles.find((x) => x.name === r)?.label ?? r;
    spec.gaps.push({ need: `${label} are invited by email`, why: `each ${label.toLowerCase()} has a record of their own, and the app can't invite people into a role that has one yet`, closest: `${label} accounts are set up by the people who run the app` });
    log(`invite: ${r} has a profile record — left out of the invitations (a gap)`);
  }
  return { ...a, invite: roles.length ? { by: a.invite.by, roles: roles.join('|') } : false };
}

/** The manifest as it would be written now: app + backend from memory, the look, every other key a build added. */
function manifestOf(a: Args, brief: Brief) {
  const file = path.join(specDir(a), `${a.slug}.manifest.json`);
  const prev = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  // entities are whole in memory: an edit starts from the ones on disk, presentation keys and all
  const entities = [...spec.entities.values()];
  const currency = /^[A-Z]{3}$/.test(brief.app.currency) ? brief.app.currency : 'USD';
  // whose rows are whose: worked out from the model every time it's written, so a new entity or link can't slip past it
  const owners = { roles: spec.roles, entities, workflows: [...spec.workflows.values()], ownedBy: ownedByOf(brief), shared: spec.shared };
  const scopes = a.mode === 'build'
    ? ownershipScopes(owners)
    : withoutClaims(mergeScopes(ownershipScopes(owners), prev?.backend?.scopes as RoleScope[] | undefined, ownershipScopes({ ...owners, entities: (prev?.backend?.entities ?? []) as RawEntity[] }), entities, spec.shared), owners);
  const auth = authFor(scopes);
  const m = {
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
    backend: { ...(prev?.backend ?? {}), roles: spec.roles, ...(scopes.length ? { scopes } : {}), entities, ...(spec.chat ? { chat: adminInChat(spec.chat) } : {}), ...(auth ? { auth } : {}) },
    // the look, chosen here so the build only writes pages (a frontend a build already wrote keeps its pages)
    ...(spec.look ? { frontend: { ...(prev?.frontend ?? {}), ...spec.look, ...signatureViews(prev?.frontend?.views) } } : {}),
  };
  // the account features come with the generator's automatic back office: a Studio app has its own pages for its people
  if (spec.auth && m.frontend && (m.frontend as Record<string, unknown>).console === undefined) m.frontend = { ...m.frontend, console: false };
  // the layouts of the complex elements the app can use are the draw's, set here: the look is written before the
  // backend says which of them the app has, so the look writer can't be held to them
  if (m.frontend?.design && Object.keys(lookIds).length) {
    m.frontend.design = structuredClone(m.frontend.design);
    pinDrawnVariants(lookIds, m, { stateful: spec.workflows.size > 0, family: [...new Set(planned.flatMap((c) => componentEls(c.id)))].filter((el) => el in FAMILY_WIDGETS), seed: m.app?.name ?? '' });
  }
  return m;
}

/** Written beside, then renamed: the Build following this run reads these files while it writes them, never half of one. */
function writeAtomic(file: string, text: string) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

/**
 * Writes the manifest's app + backend (keeping a frontend and every other key a later build added), the screens
 * plan when there is one and, unless `withWorkflows` is false, the workflow files.
 */
function writeSpec(a: Args, brief: Brief, withWorkflows: boolean) {
  const dir = specDir(a);
  mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, `${a.slug}.manifest.json`), `${JSON.stringify(manifestOf(a, brief), null, 2)}\n`);
  if (spec.screens) writeScreens(ROOT, a.slug, spec.screens);
  if (spec.code.size) {
    const codeDir = path.join(dir, 'code', 'api');
    mkdirSync(codeDir, { recursive: true });
    for (const [file, source] of spec.code) writeAtomic(path.join(codeDir, `${file}.ts`), source);
  }
  if (!withWorkflows) return;
  const wfDir = path.join(dir, 'workflows');
  mkdirSync(wfDir, { recursive: true });
  const keep = new Set<string>();
  for (const [key, w] of spec.workflows) {
    const name = spec.files.get(key) ?? `${key}.workflow.json`;
    keep.add(name);
    writeAtomic(path.join(wfDir, name), `${JSON.stringify(w, null, 2)}\n`);
  }
  for (const f of readdirSync(wfDir)) if (f.endsWith('.json') && !keep.has(f)) rmSync(path.join(wfDir, f));
}

/**
 * A procedure that creates a record ("book", "submitRequest") is where its rules live: free slots, balances, ages, opening
 * hours. If the same roles may also POST the record straight to its collection, that plain create skips every one of
 * them (seen in a car rental, a leave tracker, a coworking space). So a role that has a guarded procedure making an
 * entity loses that entity's plain create; the administrator keeps it when the brief has one (otherwise nobody creates it
 * plainly), and the pages offer the procedure's form instead.
 */
function closeCreateBypasses() {
  const makers = new Map<string, Set<string>>();
  const guards = (node: unknown): boolean =>
    Array.isArray(node) ? node.some(guards) : !!node && typeof node === 'object' && ('assert' in node || 'require' in node || Object.values(node).some(guards));
  const visit = (node: unknown, roles: string[]) => {
    if (Array.isArray(node)) return node.forEach((x) => visit(x, roles));
    if (!node || typeof node !== 'object') return;
    const o = node as Record<string, unknown>;
    if (typeof o.create === 'string') for (const r of roles) (makers.get(o.create) ?? makers.set(o.create, new Set()).get(o.create)!).add(r);
    for (const v of Object.values(o)) visit(v, roles);
  };
  for (const w of spec.workflows.values()) {
    for (const p of ((w as { procedures?: { roles?: string; steps?: unknown }[] }).procedures ?? [])) {
      const roles = String(p.roles ?? '').split('|').map((r) => r.trim()).filter((r) => r && r !== 'ADMIN');
      // only a procedure that refuses something (assert / require) carries rules a plain create would skip; one that
      // just creates ("addTable") is a form like any other, and the plain create stays
      if (roles.length && guards(p.steps)) visit(p.steps, roles);
    }
  }
  for (const [model, roles] of makers) {
    const e = spec.entities.get(model) as (RawEntity & { api?: Record<string, string | undefined> }) | undefined;
    const create = e?.api?.create;
    if (!e || typeof create !== 'string') continue;
    const kept = create.split('|').map((r) => r.trim()).filter((r) => r && !roles.has(r));
    if (kept.length === create.split('|').length) continue;
    const api = { ...e.api } as Record<string, string | undefined>;
    if (kept.length) api.create = kept.join('|');
    else if (spec.admin) api.create = 'ADMIN';
    else delete api.create;
    const next = { ...e, api } as RawEntity;
    const c = checkEntity(next);
    if (!c.ok) continue;
    spec.entities.set(model, c.entity);
    emit({ type: 'spec.entity', op: 'put', model, entity: c.entity, by: 'merge' });
    log(`create bypass closed: ${model} plain create ${create} -> ${api.create ?? 'nobody'} (made by a procedure for ${[...roles].join('|')})`);
  }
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

async function seed(a: Args, brief: Brief, final: boolean) {
  lane('seed', 'working', final ? 'Seeding the final model' : 'Seeding a first draft');
  const people = brief.demo.personas.map((p) => ({ role: manifestRole(p.role), name: p.name }));
  const peopleFile = path.join(a.dir, 'people.json');
  writeFileSync(peopleFile, JSON.stringify(people));
  // the names and titles: the Brief's own demo words (seed/names.json), the generator's own lists for the rest
  // a demo administrator only when the brief has one
  // the demo rows the Brief already has, made for exactly this data model: loaded as they are
  if (a.mode === 'build' && (await rowsFromBrief(a, brief, final))) return true;
  const autoseed = () => cli(['app:autoseed', a.slug, '--json', `--volume=${brief.demo.volume}`, `--people=${peopleFile}`, `--admin=${spec.admin ? 'yes' : 'no'}`, `--spec=${specDir(a)}`]);
  // the Brief's own demo words first; whatever they leave out keeps the generator's own words (no model: fast and free)
  namesFromBrief(a, brief);
  let r = await autoseed();
  let j = lastJson(r.out);
  // names an earlier run kept that no longer fit their rows' links go, and the generator's words take their place
  if (r.code === 0 && j?.nameable && dropStaleNames(a, j.nameable)) {
    r = await autoseed();
    j = lastJson(r.out);
  }
  if (r.code !== 0 || !j) {
    lane('seed', 'failed', 'The demo data could not be generated');
    log(`autoseed failed: ${(r.out + r.err).slice(-600)}`);
    return false;
  }
  emit({ type: 'spec.seed', counts: j.counts, rows: j.rows, users: j.users, demo: j.demo, skipped: j.skipped ?? {}, final });
  lane('seed', final ? 'done' : 'working', `${j.rows} rows · ${j.users} people`);
  lastSeed = { counts: j.counts ?? {}, rows: j.rows ?? 0, people: j.users ?? 0, logins: j.demo ?? [], skipped: j.skipped ?? {} };
  return true;
}

/** The demo rows the job preparing the Brief made, once they landed (followed with --prep). */
let prepRows: Brief['demo']['seed'] | null = null;
/** What the job preparing the Brief writes in its folder, instead of demo.out.json, when no demo rows are coming from it. */
const DEMO_NONE = 'demo.none';

/**
 * A file the job still preparing the Brief writes (`--prep <its folder>`), as soon as it is there: null when that job
 * ended without it, or after `ms`. The Spec never waits for the job, only for the one thing it follows this way.
 * `none`: the file that job writes when this one isn't coming (`demo.none`: its demo half gave up, or had nothing to
 * make), so the Spec stops waiting then, not only when the whole job is over (its look takes a minute more).
 */
async function fromPrep(a: Args, file: string, ms = 8 * 60_000, none?: string): Promise<unknown> {
  if (!a.prep) return null;
  const prep = a.prep;
  const at = path.join(prep, file);
  const over = () => existsSync(path.join(prep, 'prep.end')) || (!!none && existsSync(path.join(prep, none)));
  for (const end = Date.now() + ms; Date.now() < end && !abort.signal.aborted; await new Promise((r) => setTimeout(r, 1000))) {
    if (existsSync(at)) return readJson(at);
    if (over()) return existsSync(at) ? readJson(at) : null;
  }
  return null;
}

/** What the last seeding made (for the Brief's demo data). */
let lastSeed: { counts: Record<string, number>; rows: number; people: number; logins: unknown[]; skipped: Record<string, string> } | null = null;

/** The key of the demo data for the spec as it is now (the Brief's rows fit only this). */
const currentSeedKey = (brief: Brief) =>
  seedKey({ entities: [...spec.entities.values()], workflows: [...spec.workflows.values()], roles: spec.roles, admin: !!spec.admin }, brief.demo);

/**
 * The Brief's demo rows (made when its interview finished), when they were made for this very data model: written to
 * seed/ and loaded as they are — no generator, no namer. False when there are none or the data model has changed since.
 */
async function rowsFromBrief(a: Args, brief: Brief, final: boolean): Promise<boolean> {
  // the Brief's rows when they fit this data model; else the ones the job preparing the Brief is making (followed until
  // they land, or it ends) — also when the Brief has older rows, made before it changed
  const fits = (x: Brief['demo']['seed'] | null | undefined) => !!x && x.key === currentSeedKey(brief);
  if (!fits(brief.demo.seed) && a.prep && !prepRows) {
    lane('seed', 'working', 'Finishing the demo data from your brief');
    prepRows = (await fromPrep(a, 'demo.out.json', undefined, DEMO_NONE)) as Brief['demo']['seed'] | null;
  }
  const s = (fits(brief.demo.seed) ? brief.demo.seed : prepRows ?? brief.demo.seed) ?? undefined;
  if (!s) return false;
  if (s.key !== currentSeedKey(brief)) { log('demo rows from the brief: the data model differs from the one they were made for — making them again'); return false; }
  const dir = path.join(specDir(a), 'seed');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'catalog.json'), `${JSON.stringify(s.catalog, null, 2)}\n`);
  writeFileSync(path.join(dir, 'users.json'), `${JSON.stringify(s.users, null, 2)}\n`);
  if (Object.keys(s.names).length) writeFileSync(path.join(dir, 'names.json'), `${JSON.stringify(s.names, null, 2)}\n`);
  emit({ type: 'spec.seed', counts: s.counts, rows: s.rows, users: s.people, demo: s.logins, skipped: s.skipped, final });
  lane('seed', final ? 'done' : 'working', `${s.rows} rows · ${s.people} people · from your brief`);
  log(`demo rows from the brief: ${s.rows} rows, ${s.people} people`);
  return true;
}

/**
 * The Brief's demo words (`demo.names`, record → field → values) as the seed generator's names.json (model → field →
 * values), over whatever an earlier run kept. False when the Brief has none (an older Brief: the generator's words).
 */
function namesFromBrief(a: Args, brief: Brief): boolean {
  const given = brief.demo.names;
  if (!given || !Object.keys(given).length) return false;
  const file = path.join(specDir(a), 'seed', 'names.json');
  const names = ((readJson(file) as SeedNames | null) ?? {}) as SeedNames;
  for (const [record, fields] of Object.entries(given)) {
    const model = modelName(record);
    if (!spec.entities.has(model)) continue;
    names[model] = { ...(names[model] ?? {}), ...fields };
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(names, null, 2)}\n`);
  log(`demo names from the brief: ${Object.keys(given).length} record(s)`);
  return true;
}

/**
 * Names in seed/names.json that no longer fit their rows' links (an earlier data model's) are dropped, so the generator's
 * own words take their place when it runs again. True when any went. No model names demo rows: what the Brief names is
 * used as it is, and the generator's lists give everything else.
 */
function dropStaleNames(a: Args, nameable: Nameable): boolean {
  const file = path.join(specDir(a), 'seed', 'names.json');
  const kept = dropMislinked(nameable, (readJson(file) as SeedNames | null) ?? {});
  if (!kept.dropped.length) return false;
  log(`demo names: links changed, the generator's words instead: ${kept.dropped.join(', ')}`);
  writeFileSync(file, `${JSON.stringify(kept.names, null, 2)}\n`);
  return true;
}

type Issue = { level: 'error' | 'warning'; where: string; message: string; rule?: string; proof?: boolean };

/** Role lists as the spec writes them ("CUSTOMER|ADMIN"), with some roles taken out; undefined when none is left. */
const withoutRoles = (expr: unknown, out: string[]): string | undefined => {
  if (typeof expr !== 'string') return undefined;
  const kept = expr.split('|').map((r) => r.trim()).filter((r) => r && !out.includes(r));
  return kept.length ? kept.join('|') : undefined;
};

/**
 * The access findings with a fix that needs no judgement, made in place before anyone is asked (each mirrors the
 * checker's own advice): a lock on a record once its first state is past, a delete or a plain create taken from the
 * people who should go through a move, chat staff added, a money default written in minor units.
 * The rest (a price to copy, a published state to filter by, a quiz's score) go to the fix rounds. Returns what changed.
 */
function repairAccess(issues: Issue[]): string[] {
  const fixed: string[] = [];
  const put = (model: string, next: RawEntity, what: string) => {
    const c = checkEntity(next);
    if (!c.ok) return;
    spec.entities.set(model, c.entity);
    emit({ type: 'spec.entity', op: 'put', model, entity: c.entity, by: 'merge' });
    fixed.push(what);
  };
  for (const i of issues) {
    let m: RegExpExecArray | null;
    if (i.rule === 'unlocked-record' && (m = /can change a (\w+) in any state[\s\S]*"\$old\.state": ("[A-Z0-9_]+")/.exec(i.message))) {
      const e = spec.entities.get(m[1]) as (RawEntity & { invariants?: unknown[] }) | undefined;
      if (!e) continue;
      const lock = { on: ['edit'], test: { '$old.state': JSON.parse(m[2]) }, message: 'This can no longer be changed: it is being handled.' };
      put(m[1], { ...e, invariants: [...(e.invariants ?? []), lock] } as RawEntity, `${m[1]} locked after ${JSON.parse(m[2])}`);
    } else if (i.rule === 'unlocked-record' && (m = /^([A-Z0-9_, ]+) can delete a (\w+) in any state/.exec(i.message))) {
      const e = spec.entities.get(m[2]) as (RawEntity & { api?: Record<string, unknown> }) | undefined;
      if (!e?.api) continue;
      const roles = m[1].split(',').map((r) => r.trim());
      const api = { ...e.api, delete: withoutRoles(e.api.delete, roles) ?? (spec.admin ? 'ADMIN' : undefined) };
      if (api.delete === undefined) delete api.delete;
      put(m[2], { ...e, api } as RawEntity, `${m[2]} delete closed to ${roles.join('|')}`);
    } else if (i.rule === 'create-bypass' && (m = /^(\w+) is made by [\s\S]*?leave ([A-Z0-9_|]+) out of \w+'s api\.create/.exec(i.message))) {
      const e = spec.entities.get(m[1]) as (RawEntity & { api?: Record<string, unknown> }) | undefined;
      if (!e?.api) continue;
      const roles = m[2].split('|');
      const api = { ...e.api, create: withoutRoles(e.api.create, roles) ?? (spec.admin ? 'ADMIN' : undefined) };
      if (api.create === undefined) delete api.create;
      put(m[1], { ...e, api } as RawEntity, `${m[1]} plain create closed to ${m[2]}`);
    } else if (i.rule === 'money-literal' && (m = /^(\w+)\.(\w+) defaults to (\d+), which is/.exec(i.message))) {
      const e = spec.entities.get(m[1]);
      const f = e?.fields?.[m[2]];
      if (!e || typeof f !== 'string' || !f.endsWith(`=${m[3]}`)) continue;
      put(m[1], { ...e, fields: { ...e.fields, [m[2]]: `${f.slice(0, -m[3].length)}${Number(m[3]) * 100}` } }, `${m[1]}.${m[2]} default in minor units`);
    } else if (i.rule === 'staff-picks-user' && (m = /add a (\w+) by choosing its sign-in account \(([\w, ]+)\)/.exec(i.message))) {
      // the account link becomes optional: staff add the person, who is linked when they sign up or are invited
      const e = spec.entities.get(m[1]);
      if (!e) continue;
      const fields = { ...e.fields };
      for (const n of m[2].split(',').map((x) => x.trim())) {
        const f = fields[n];
        if (typeof f === 'object' && f && 'relation' in f) fields[n] = { ...f, optional: true, onDelete: 'SetNull' } as RawField;
        else if (typeof f === 'string' && !f.includes('?')) fields[n] = `${f}?`;
      }
      put(m[1], { ...e, fields }, `${m[1]}.${m[2]} optional for staff`);
    } else if (i.rule === 'draft-visible' && (m = /^([A-Z0-9_, ]+) can read every (\w+), also those in/.exec(i.message))) {
      // they read what is out: the record's first published-like state (a lesson once live, an event on sale)
      const e = spec.entities.get(m[2]) as (RawEntity & { rows?: Record<string, unknown> }) | undefined;
      const w = [...spec.workflows.values()].find((x) => (x as { subject?: string }).subject === m![2]) as { states?: unknown } | undefined;
      const states = Array.isArray(w?.states) ? (w!.states as unknown[]).map((x) => (typeof x === 'string' ? x : String((x as { name?: string }).name ?? ''))) : [];
      const live = states.find((s) => /PUBLISH|LIVE|ON_SALE|LISTED|OPEN|ACTIVE|ANNOUNCED/.test(s));
      if (!e || !live) continue;
      const rows = { ...(e.rows ?? {}), [m[1].split(',').map((r) => r.trim()).join('|')]: { state: live } };
      put(m[2], { ...e, rows } as RawEntity, `${m[2]} rows: ${m[1]} read ${live} only`);
    } else if (i.rule === 'time-order' && (m = /(?:can end before it starts|starts in the past): add the invariant (\{[\s\S]*\})$/.exec(i.message))) {
      // the invariant the checker spells out, on the record it names
      const name = /a (\w+) (?:can end|that starts)/.exec(i.message)?.[1];
      const e = name ? (spec.entities.get(name) as (RawEntity & { invariants?: unknown[] }) | undefined) : undefined;
      let inv: unknown;
      try { inv = JSON.parse(m[1]); } catch { continue; }
      if (!e || !name) continue;
      put(name, { ...e, invariants: [...(e.invariants ?? []), inv] } as RawEntity, `${name} time rule`);
    } else if (i.rule === 'quiz-not-scored' && (m = /^(\w+)\.(\w+) is never worked out[\s\S]*?: make it "\w+": (\{[\s\S]*\})$/.exec(i.message))) {
      // the server scores the answers against the form's right answers
      const e = spec.entities.get(m[1]);
      let field: RawField;
      try { field = JSON.parse(m[3]) as RawField; } catch { continue; }
      if (!e) continue;
      put(m[1], { ...e, fields: { ...e.fields, [m[2]]: field } }, `${m[1]}.${m[2]} scored by the server`);
    } else if (i.rule === 'chat-no-staff' && spec.chat && (m = /can open a (\w+) but not its chat[\s\S]*"staff": "([A-Z0-9_|]+)"/.exec(i.message))) {
      const c = spec.chat as { records?: { entity: string; staff?: string }[] };
      const r = c.records?.find((x) => x.entity === m![1]);
      if (!r) continue;
      r.staff = m[2].split('|').filter((x) => x !== 'ADMIN').join('|') || undefined;
      if (!r.staff) delete r.staff;
      fixed.push(`${m[1]} chat staff ${m[2]}`);
    }
  }
  return fixed;
}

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
      const sm = SHORTHAND_RE.exec(f);
      if (!sm) continue;
      const [type, unique = ''] = [`${sm[1]}${sm[2] ? `(${sm[2]}${sm[3] ? `,${sm[3]}` : ''})` : ''}${sm[5] ?? ''}`, sm[6]];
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

/**
 * Wave 1's end: the data model checked on its own, before the workflows are written on it. Only what is the data
 * model's alone goes back to its agent (record rules, access, computed fields, links); a field a workflow will add
 * ("has no field …", a state) isn't missing yet, so it waits for the full check like everything else.
 */
const DATA_MODEL_ONLY = (i: Issue) =>
  /#\/backend\/(entities|roles|scopes|auth)/.test(i.where) && !/has no field|\bstate\b|workflow|transition|unknown field/i.test(i.message);

async function settleDataModel(a: Args, brief: Brief, agent: Agent): Promise<void> {
  for (let round = 0; round < 2 && !abort.signal.aborted && !costStopped(); round++) {
    lane('schema', 'working', round ? 'Checking the data model again' : 'Checking the data model on its own');
    writeSpec(a, brief, false);
    const r = await cli(['app:check', a.slug, '--scope=data', '--json']);
    const j = lastJson(r.out) as { errors?: Issue[] } | null;
    const mine = (j?.errors ?? []).map((x) => ({ ...x, level: 'error' as const })).filter(DATA_MODEL_ONLY);
    if (!mine.length) return;
    for (const i of mine) emit({ type: 'spec.issue', level: i.level, where: i.where, message: i.message });
    log(`data model: ${mine.length} problem(s) of its own: ${mine.map((i) => i.message).join(' · ').slice(0, 400)}`);
    lane('schema', 'working', `Fixing ${mine.length} problem${mine.length === 1 ? '' : 's'} before the workflows start`);
    await run(agent, `The checker found these problems in your data model. Fix them with your tools — put the affected entities again, whole — then call done.\n\n${issueList(mine)}`, `schema-settle-${round}`);
  }
}

async function check(a: Args, round: number, rewrite: () => void): Promise<Issue[]> {
  lane('check', 'working', round ? `Checking again (round ${round})` : 'Checking the data model and workflows');
  let r = await cli(['app:check', a.slug, '--scope=data', '--json', '--strict-behaviour']);
  let j = lastJson(r.out) as { errors?: Issue[]; warnings?: Issue[] } | null;
  // fields the server sets but nothing could create: fixed here, so nobody ever sees the warning
  const repaired = repairSystemRequired((j?.warnings ?? []).map((x) => ({ ...x, level: 'warning' as const })));
  if (repaired.length) {
    log(`repaired system + required: ${repaired.join(', ')}`);
    rewrite();
    r = await cli(['app:check', a.slug, '--scope=data', '--json', '--strict-behaviour']);
    j = lastJson(r.out) as { errors?: Issue[]; warnings?: Issue[] } | null;
  }
  // the access findings with a mechanical fix: made before anyone is asked (repairAccess)
  const access = repairAccess([...(j?.errors ?? []), ...(j?.warnings ?? []).filter((x) => x.rule === 'time-order')].map((x) => ({ ...x, level: 'error' as const })));
  if (access.length) {
    log(`repaired access: ${access.join(', ')}`);
    rewrite();
    r = await cli(['app:check', a.slug, '--scope=data', '--json', '--strict-behaviour']);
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

/** Prisma refusing `db push` because the change would lose rows already in the database. */
const DATA_LOSS = /--accept-data-loss|There might be data loss|changes that cannot be executed|--force-reset/;

/**
 * Studio's user approved this as a standing rule on 2026-11-02, after being told it clears the app's database (its
 * demo data, reloaded at once, and anything entered in its Preview): when the Spec stage's data model change is
 * refused for data loss, the app's local development database is rebuilt (`prisma db push --force-reset`, via
 * `app:data --reset-db`). Prisma takes its consent as the text of that answer.
 */
const RESET_CONSENT = 'Rebuild it (Recommended)';

/** The app's database is a development one on this machine (gen-projects/<slug>/api/.env): only that may be rebuilt. */
function localDb(slug: string): boolean {
  try {
    const env = readFileSync(path.join(ROOT, 'gen-projects', slug, 'api', '.env'), 'utf8');
    const url = /^DATABASE_URL\s*=\s*"?([^"\n]+)"?/m.exec(env)?.[1];
    return !!url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

/**
 * The data model and the demo data into the app's own database (app:data): proven here, while the spec can
 * still change, never left for the end of a build where the seed is locked.
 * Each real moment of it is told as `spec.db` (the Build's "Database is being created"): `creating` as it begins (with the
 * tables the data model gives it, and `fresh` when the app has no project yet, so its shell is made first: the slow load),
 * `pushed` the moment app:data says the tables are in the database (PUSHED; else just before `loaded`, later but never
 * early), `loaded` with the demo rows and the people in it, and `failed` when the database refuses them. The lane keeps its
 * words, which older pages and older runs are read by.
 */
async function loadData(a: Args): Promise<Issue[]> {
  lane('seed', 'working', 'Loading the demo data into the database');
  const tables = spec.entities.size;
  db('creating', { tables, fresh: !existsSync(path.join(ROOT, 'gen-projects', a.slug)) });
  let pushed = false;
  const onLine = (line: string) => {
    if (pushed || !PUSHED.test(line)) return;
    pushed = true;
    db('pushed', { tables });
  };
  let r = await cli(['app:data', a.slug], undefined, onLine);
  if (r.code !== 0 && DATA_LOSS.test(`${r.out}\n${r.err}`)) {
    // the data model changed under rows an earlier load left (a half-loaded seed, or the spec's last version): not
    // the model's fault, so never an agent's to fix — the app's own development database is rebuilt instead
    if (!localDb(a.slug)) {
      const refused = `The app's database refused the new data model, and it isn't a local development database, so Studio won't clear it.`;
      db('failed', { reason: refused });
      emit({ type: 'error', message: refused, phase: 'check' });
      process.exit(2);
    }
    log('app:data: the database refused the model change (data loss): rebuilding the app\'s development database');
    lane('seed', 'working', 'The data model changed under the demo data: rebuilding the app\'s database');
    // (still the same `creating`: the database is being made again, from the same data model)
    r = await cli(['app:data', a.slug, '--reset-db'], { PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION: RESET_CONSENT }, onLine);
  }
  // where the load spent its time (the generator's own steps: the project's shell, its packages, the database), for a load that was slow
  const steps = /^\s*time:\s*(.+)$/m.exec(r.out)?.[1]?.trim();
  if (steps) log(`app:data: ${steps}`);
  if (r.code === 0) {
    const n = /with (\d+) people and (\d+) rows/.exec(r.out);
    // a load that printed neither line still had its tables in before its rows
    if (!pushed) db('pushed', { tables });
    db('loaded', { tables, ...(n ? { people: Number(n[1]), rows: Number(n[2]) } : {}) });
    lane('seed', 'done', n ? `${n[2]} rows in the database` : 'In the database');
    return [];
  }
  const text = `${r.out}\n${r.err}`;
  // the seed names the row it failed on; otherwise the last lines say what went wrong
  const why = /seed: \w+ row \d+[^\n]*/.exec(text)?.[0] ?? text.split('\n').map((l) => l.trim()).filter(Boolean).slice(-2).join(' · ');
  log(`app:data failed: ${text.slice(-1200)}`);
  const issue: Issue = { level: 'error', where: 'seed/catalog.json', message: `The database refused the demo data: ${why.slice(0, 400)}` };
  db('failed', { tables, reason: why.slice(0, 200) || 'The database refused the demo data' });
  emit({ type: 'spec.issue', level: issue.level, where: issue.where, message: issue.message });
  emit({ type: 'spec.check', ok: false, errors: 1, warnings: 0, round: 0 });
  lane('seed', 'working', 'The database refused the demo data: fixing the data model');
  return [issue];
}

/**
 * The shapes that make an app unsafe or wrong with money, whatever else it does (QA of 20 Studio apps, 2026-11-27):
 * people changing what staff have acted on, records made around the step that checks them, prices typed by the person
 * who pays, a hidden author, amounts 100 times too small, staff shut out of a record's chat, drafts shown to customers,
 * a quiz that can't take answers. They are repaired here where a mechanical fix exists, then sent to the fix rounds,
 * and an app that still has one is not built.
 */
// unscoped-party-records (QA 2026-11-29): a client reading and approving another client's project
const BLOCKING_RULES = new Set(['unlocked-record', 'create-bypass', 'customer-writes-money', 'typed-author', 'money-literal', 'chat-no-staff', 'draft-visible', 'scope-leak', 'scope-hides-claim', 'quiz-not-scored', 'staff-picks-user', 'unscoped-party-records']);
/** Who fixes an issue: the workflow files are the workflows agent's; everything else the schema agent's. */
/** A problem that shouldn't stop the app being built: it can't be proven, or it's a shape that looks wrong. Listed for the person. */
/** A money figure or a quantity nothing writes: an order's lines with no price, a total that stays 0 (QA 2026-11-27, 2026-11-28). */
const deadMoney = (i: Issue) => i.rule === 'dead-field' && /^\w+\.\w*(price|amount|total|fee|cost|quantity|qty|subtotal|vat|tax)\w* is a number/i.test(i.message);
const nonBlocking = (i: Issue) =>
  !!i.proof || (!!i.rule && !deadMoney(i) && (!BLOCKING_RULES.has(i.rule) || (i.rule === 'scope-leak' && /\/api\/(list|detail)$/.test(i.where))));
// (a role seeing every review or listing can be the brief's intent; changing or removing other people's is never)

const ownerOf = (i: Issue) => (/^workflows\//.test(i.where) || /workflow|transition|effect|step|\$row/i.test(i.message) ? 'workflows' : 'schema');
const issueList = (xs: Issue[]) => xs.slice(0, 30).map((i) => `- ${i.where}: ${i.message}`).join('\n');

/** What's been written down and proven so far, beside the spec: read by the Build, and shown to the person. */
function writeProof(a: Args, extra: Record<string, unknown>) {
  const file = path.join(specDir(a), 'proof.json');
  const was = (readJson(file) ?? {}) as Record<string, unknown>;
  writeFileSync(file, `${JSON.stringify({ ...was, gaps: spec.gaps, ...extra, at: new Date().toISOString() }, null, 2)}\n`);
}

function writeAcceptance(a: Args) {
  if (!spec.cases.size) return;
  // the cases that prove a person's main journey are also played through the real screens
  const main = new Set((spec.behaviours?.journeys ?? []).flatMap((j) => j.cases));
  const happy = new Set((spec.behaviours?.cases ?? []).filter((c) => c.kind === 'happy').map((c) => c.id));
  const cases = [...spec.cases.values()].map((c) => (main.has(c.id) && happy.has(c.id) ? { ...c, browser: true } : c));
  // the administrator, when the brief has one, can be named by any case without declaring it; otherwise each case
  // declares its own actors from the brief's roles
  writeFileSync(path.join(specDir(a), 'acceptance.json'), `${JSON.stringify({ actors: spec.admin ? { admin: { role: 'ADMIN' } } : {}, cases }, null, 2)}\n`);
}

/**
 * Planned cases that have no test yet are asked for once more; whatever is still missing is listed for the person, so a
 * rule that was never tested is never mistaken for one that was proven.
 */
const BIND_BATCH = 12;

/** The cases in batches of a dozen, a few at a time: asked for all at once, a writer stops long before the last. */
async function bindAll(a: Args, make: () => Agent): Promise<void> {
  // each pass asks again, in smaller batches, only for what is still missing: a writer that stops early is asked again
  for (const size of [BIND_BATCH, 6, 4]) {
    const ids = (spec.behaviours?.cases ?? []).map((c) => c.id).filter((id) => !spec.cases.has(id));
    if (!ids.length) return;
    const batches: string[][] = [];
    for (let i = 0; i < ids.length; i += size) batches.push(ids.slice(i, i + size));
    let next = 0;
    const worker = async (n: number) => {
      for (let i = next++; i < batches.length; i = next++) {
        await run(make(), binderBrief(a, batches[i]), `binder-${size}-${n}-${i}`).catch((e) => log(`binder: ${(e as Error).message}`));
      }
    };
    await Promise.all([0, 1, 2].map((n) => worker(n)));
  }
}

async function bindMissing(a: Args, binder: Agent): Promise<void> {
  const missing = () => (spec.behaviours?.cases ?? []).filter((c) => !spec.cases.has(c.id));
  const first = missing();
  if (first.length) {
    log(`binder left ${first.length} case(s) unbound: ${first.map((c) => c.id).join(', ')}`);
    await run(binder, `These planned cases still have no test: ${first.map((c) => `${c.id} (${c.title})`).join('; ')}. Bind each with put_case, then call done. If one truly can't be bound with the actions the app has, leave it.`, 'binder-missing').catch((e) => log(`binder: ${(e as Error).message}`));
  }
  for (const c of missing()) {
    if (!spec.gaps.some((g) => g.need.startsWith(`Test ${c.id}:`))) spec.gaps.push({ need: `Test ${c.id}: ${c.title}`, why: 'No test could be written for it', closest: 'Not proven' });
  }
}

/** The binder's task: the cases, and what it may know about the app. */
function binderBrief(a: Args, only?: string[]): string {
  const dispatch = [...spec.workflows.values()].find((w) => w.kind === 'dispatch') as { match?: unknown } | undefined;
  const plan = spec.behaviours!;
  return binderTask(only ? { ...plan, cases: plan.cases.filter((c) => only.includes(c.id)) } : plan, {
    actions: JSON.stringify(compactWorkflows([...spec.workflows.values()])),
    roles: appRoles(),
    fields: JSON.stringify(Object.fromEntries([...spec.entities.values()].map((e) => [e.model, Object.keys(e.fields)]))),
    dispatch: dispatch?.match,
    example: binderExample(ROOT, !!spec.admin),
    demo: demoDataSummary((readJson(path.join(specDir(a), 'seed', 'catalog.json')) ?? {}) as Record<string, unknown>),
  });
}

/** A test that can't even name the app's actions proves nothing: it leaves the proof, and the person is told. */
function dropBrokenCases(a: Args, errors: Issue[]): Issue[] {
  const broken = errors.filter((e) => e.where.startsWith('acceptance.json'));
  if (!broken.length) return errors;
  const cases = [...spec.cases.values()];
  const dropped = new Map<number, string>();
  for (const e of broken) {
    const at = /cases\/(\d+)/.exec(e.where);
    if (at && !dropped.has(Number(at[1]))) dropped.set(Number(at[1]), e.message);
  }
  for (const [i, why] of dropped) {
    if (!cases[i]) continue;
    spec.cases.delete(cases[i].id);
    spec.gaps.push({ need: `Test ${cases[i].id}: ${cases[i].title}`, why, closest: 'Left out of the proof' });
  }
  writeAcceptance(a);
  return errors.filter((e) => !e.where.startsWith('acceptance.json'));
}

/** Runs the app's rules against its real API, on a database made for this and thrown away after. */
async function proveLogic(a: Args, round: number): Promise<Issue[]> {
  lane('check', 'working', round ? `Proving the rules again (round ${round})` : 'Proving the rules against the real API');
  const out = path.join(a.dir, 'proof-api.json');
  rmSync(out, { force: true });
  const r = await cli(['app:test', a.slug, '--scope=data', '--fresh', `--out=${out}`]);
  const j = readJson(out) as { passed: number; failed: number; results: { id: string; name: string; ok: boolean; error?: string }[] } | null;
  if (!j) {
    const why = `${r.out}\n${r.err}`.trim().split('\n').slice(-3).join(' ').slice(0, 400);
    return [{ level: 'error', where: 'workflows/app', message: `The API could not be run for testing: ${why}`, proof: true }];
  }
  log(`proof: ${j.passed} passed, ${j.failed} failed`);
  writeProof(a, { api: { passed: j.passed, failed: j.failed, results: j.results } });
  emit({ type: 'note', text: `Rules proven against the API: ${j.passed} of ${j.passed + j.failed}` });
  const issues = j.results.filter((x) => !x.ok).map((x) => ({ level: 'error' as const, where: `workflows/${x.id}`, message: `The test "${x.name}" failed: ${x.error ?? 'no detail'}`, proof: true }));
  for (const i of issues) emit({ type: 'spec.issue', level: i.level, where: i.where, message: i.message });
  return issues;
}

/**
 * What people outside the business may do to records, tried for real on a throwaway copy of the app's database: two
 * customers can't see each other's rows (G7) or act on them (G8), can't rewrite or delete what someone else has moved on
 * (G11), and can't write a value the server works out (G12). Every app, every build, in seconds: the static checks
 * stop these shapes, and this proves the running API agrees. What fails is listed for the person (QA 2026-11-27).
 */
async function proveSafety(a: Args): Promise<void> {
  const out = path.join(a.dir, 'proof-safety.json');
  rmSync(out, { force: true });
  await cli(['app:test', a.slug, '--scope=data', '--fresh', '--only=G7,G8,G11,G12', `--out=${out}`]);
  const j = readJson(out) as { passed: number; failed: number; results: { id: string; name: string; ok: boolean; error?: string }[] } | null;
  if (!j) {
    log('safety: the API could not be run for testing');
    return;
  }
  log(`safety: ${j.passed} passed, ${j.failed} failed`);
  const failed = j.results.filter((x) => !x.ok).map((x) => ({ where: `api/${x.id}`, rule: 'safety', message: `${x.name}: ${x.error ?? 'failed'}` }));
  const was = ((readJson(path.join(specDir(a), 'proof.json')) ?? {}) as { unproven?: unknown[] }).unproven ?? [];
  writeProof(a, { safety: { passed: j.passed, failed: j.failed, results: j.results }, ...(failed.length ? { unproven: [...was, ...failed] } : {}) });
  for (const f of failed) emit({ type: 'spec.issue', level: 'error', where: f.where, message: f.message });
}

/**
 * The screens plan against the final data model: checked again, and sent back to the agent that wrote it while
 * it has problems (at most SCREENS_ROUNDS). With no plan that checks, the build plans the screens first.
 */
/**
 * The site map, page by page: mappers in parallel (sitemap.ts), each map checked against the data model, the workflows
 * and the frame, put into the plan and shown on the Screens tab the moment it passes.
 */
async function mapPages(a: Args) {
  if (!spec.screens) {
    markSitemap(a, { frame: false, mapped: 0, total: 0 });
    return;
  }
  // the pages a writer designs are mapped; the ones the Build writes straight from the plan (recipes.ts: an inbox, the
  // conversations, a profile's settings, a staff console's plain list, form and record) need no map. Asked of recipeFor
  // itself, so the two never disagree (a customer's own list or record is a writer's, and gets its map)
  const plan = spec.screens;
  const base = planManifest(manifestOf(a, briefNow), plan, []);
  const flows = [...spec.workflows.values()].filter((w) => w.kind === 'stateMachine' && w.subject && Array.isArray(w.states)) as unknown as RecipeFlow[];
  const designed = (p: ScreenPage) => {
    try {
      return !recipeFor(p, { plan, manifest: base, flows, axes: {} });
    } catch {
      return true;
    }
  };
  const total = plan.pages.filter(designed).length;
  const started = Date.now();
  lane('screens', 'working', `Mapping ${total} pages, several at once`);
  emit({ type: 'note', text: `Site map: ${total} of ${plan.pages.length} pages designed by a writer, each mapped section by section, several mappers at once` });
  const n = await mapSite({
    brief: briefNow, plan: spec.screens, entities: [...spec.entities.values()], workflows: [...spec.workflows.values()],
    onMap: (id, map) => {
      if (!spec.screens) return;
      setScreens({ ...spec.screens, pages: spec.screens.pages.map((p) => (p.id === id ? { ...p, map } : p)) });
      writeScreens(ROOT, a.slug, spec.screens);
    },
    onProgress: (done, all) => lane('screens', 'working', `Mapping pages — ${done} of ${all} mapped`),
    // each mapper on the Build page's agents: what it maps, then how many it mapped
    onLane: (l) => emit({ type: 'build.agent', id: l.id, label: l.label, model: modelLabel(model('PLAN')), state: l.state, text: l.text, pages: l.pages }),
    only: designed,
    // what a section may be built with: the elements this app can use, by the same rule as the writers' reference (pages-run.ts)
    usable: usableElements(base, planned.flatMap((c) => componentEls(c.id))),
  });
  log(`site map: ${n} of ${total} pages mapped in ${Math.round((Date.now() - started) / 1000)} s`);
  // one run: the frame never changes after this (finishScreens only reports), so the site map is done the moment it is mapped
  lane('screens', a.through ? 'done' : 'working', `${n} of ${total} pages mapped`);
  markSitemap(a, { frame: true, mapped: n, total });
}

/** The mapping is over (a Build following this run writes the pages still without a map from their one-line `about`). */
function markSitemap(a: Args, at: { frame: boolean; mapped: number; total: number }) {
  if (!a.through) return;
  writeFileSync(path.join(a.dir, 'sitemap.done'), `${JSON.stringify({ ...at, at: new Date().toISOString() })}\n`);
}

/**
 * `data.ready` in the job folder: the data model, workflows and demo data are final and loaded (the Build starts the app).
 * Told as the database's last step (`spec.db ready`): until now the web could not see it.
 */
function markDataReady(a: Args) {
  if (!a.through) return;
  writeFileSync(path.join(a.dir, 'data.ready'), `${JSON.stringify({ at: new Date().toISOString() })}\n`);
  db('ready');
}

async function finishScreens(a: Args, brief: Brief, agent: Agent | null) {
  if (!spec.screens) {
    lane('screens', 'failed', 'Planned when it builds');
    return;
  }
  let repaired = false;
  for (let round = 0; ; round++) {
    const { problems } = checkScreens(spec.screens, screensCtx(a, brief));
    if (!problems.length) break;
    // pages are being written from this plan (--through): it stays as it is, and the Build's own checks meet what's left
    if (a.through) {
      log(`screens: ${problems.length} problem(s) with the final data model, left to the build's checks: ${problems.slice(0, 3).join(' · ')}`);
      break;
    }
    // what has one answer is answered in code first (screens-repair.ts), as the screens agent's own checks are
    const fixed = repaired ? [] : repairScreens(spec.screens as unknown as Record<string, unknown>, problems, [...spec.entities.values()]);
    repaired = true;
    if (fixed.length) {
      log(`screens-repair: ${fixed.join(' · ')}`);
      round--;
      continue;
    }
    if (!agent || round >= SCREENS_ROUNDS) {
      log(`screens: ${problems.length} problem(s) left: ${problems.slice(0, 3).join(' · ')}`);
      spec.screens = null;
      rmSync(path.join(specDir(a), 'screens.json'), { force: true });
      lane('screens', 'failed', 'Planned when it builds');
      return;
    }
    lane('screens', 'working', `Fixing ${problems.length} problem${problems.length === 1 ? '' : 's'} with the final data model`);
    await run(agent, `The data model changed after your plan. The check now finds:\n${problems.slice(0, 25).map((x) => `- ${x}`).join('\n')}\nFix exactly these with patch_screens (only what changes), then call done.`, `screens-fix-${round}`);
  }
  writeScreens(ROOT, a.slug, spec.screens);
  lane('screens', 'done', `${spec.screens.pages.length} pages · ${Object.keys(spec.screens.surfaces).length} area${Object.keys(spec.screens.surfaces).length === 1 ? '' : 's'}`);
}

/* ---------- main ---------- */

/**
 * The demo rows for the Brief, as the Spec stage makes them (the data model compiled from the skeleton, the Brief's
 * own names, the seed generator's words for everything else), written to <jobDir>/demo.out.json with the
 * key of the data model they were made for. False for a Brief without a skeleton that compiles: the Spec makes them.
 * The rows are written first, whole, so a Spec following this job takes them at once; then the generator checks the data
 * model they were made for (prelookCheck), and its verdict is added to them (`checked`) when the check is of those rows.
 */
async function prepareDemo(a: Args, brief: Brief): Promise<boolean> {
  if (brief.skeleton !== 1) { log('demo data: the brief has no skeleton — made with the spec'); return false; }
  if (brief.demo.seed && brief.demo.seed.briefKey === demoKey(brief)) { log('demo data: the brief\'s rows still fit'); return true; }
  const { compiled, problems } = compileBrief(brief);
  if (!compiled || problems.length) { log(`demo data: the skeleton doesn't compile (${problems.slice(0, 2).join(' · ')}) — made with the spec`); return false; }
  const contract = deriveContract(brief);
  spec.contract = contract;
  spec.roles = compiled.roles;
  spec.chat = compiled.chat;
  spec.shared = new Set(compiled.shared);
  for (const e of compiled.entities) {
    const c = checkEntity(e);
    if (!c.ok) { log(`demo data: ${e.model}: ${c.why} — made with the spec`); return false; }
    spec.entities.set(e.model, c.entity);
  }
  for (const [name, w] of Object.entries(compiled.workflows)) {
    const c = checkWorkflow(w);
    if (!c.ok) { log(`demo data: ${name}: ${c.why} — made with the spec`); return false; }
    spec.workflows.set(workflowKey(c.workflow), c.workflow);
    spec.files.set(workflowKey(c.workflow), `${name}.workflow.json`);
  }
  // exactly what the Spec stage does before it seeds, so the key matches there
  mergeNeeds();
  closeCreateBypasses();
  writeSpec(a, brief, true);
  if (!(await seed(a, brief, true)) || !lastSeed) return false;
  const dir = path.join(specDir(a), 'seed');
  const out = {
    key: currentSeedKey(brief),
    briefKey: demoKey(brief),
    catalog: readJson(path.join(dir, 'catalog.json')) ?? {},
    users: readJson(path.join(dir, 'users.json')) ?? {},
    names: readJson(path.join(dir, 'names.json')) ?? {},
    ...lastSeed,
  };
  // (written beside and renamed: a Spec following this job reads it the moment it is there, never half of it)
  writeAtomic(path.join(a.dir, 'demo.out.json'), `${JSON.stringify(out, null, 2)}\n`);
  log(`demo data for the brief: ${lastSeed.rows} rows, ${lastSeed.people} people`);
  const check = await prelookCheck(a, out.key);
  if (check && check.key === out.key) {
    try {
      writeAtomic(path.join(a.dir, 'demo.out.json'), `${JSON.stringify({ ...out, checked: { ok: check.ok, errors: check.errors, warnings: check.warnings } }, null, 2)}\n`);
    } catch (e) {
      log(`data check: not added to the demo rows (${(e as Error).message})`);
    }
  }
  return true;
}

/** How many of the data check's findings check.out.json keeps (the errors first). */
const CHECK_ISSUES = 20;

/**
 * The generator's data check (`app:check --scope=data --strict-behaviour`, as the Spec's own check runs it) of the data model the
 * Brief's demo rows were made for, before Approve. It runs on this job's own copy of the spec (`--spec`), never on specs/<slug>,
 * which before Approve can be another app's of the same name; and the generator only plans in memory, so nothing reaches a
 * database or gen-projects/. Its verdict lands in check.out.json, keyed by the rows' key (seedKey), with its first findings: no
 * repair, no agent, no event. Never throws: a check that can't run is only logged, and the rows go without one (null).
 */
async function prelookCheck(a: Args, key: string): Promise<{ key: string; ok: boolean; errors: number; warnings: number } | null> {
  try {
    if (!a.specRoot) {
      log('data check: this run has no spec folder of its own — not checked');
      return null;
    }
    const r = await cli(['app:check', a.slug, '--scope=data', '--json', '--strict-behaviour', `--spec=${specDir(a)}`]);
    const j = lastJson(r.out) as { errors?: Issue[]; warnings?: Issue[] } | null;
    if (!j) {
      log(`data check: the checker could not run (exit ${r.code}): ${(r.out + r.err).trim().split('\n').slice(-2).join(' ').slice(0, 300)}`);
      return null;
    }
    const errors = j.errors ?? [];
    const warnings = j.warnings ?? [];
    const issues = [
      ...errors.map((i) => ({ level: 'error' as const, where: i.where, message: i.message })),
      ...warnings.map((i) => ({ level: 'warning' as const, where: i.where, message: i.message })),
    ].slice(0, CHECK_ISSUES);
    const out = { key, ok: errors.length === 0, errors: errors.length, warnings: warnings.length, issues, at: new Date().toISOString() };
    writeAtomic(path.join(a.dir, 'check.out.json'), `${JSON.stringify(out, null, 2)}\n`);
    log(`data check of the brief's data model: ${out.ok ? 'clean' : `${out.errors} error(s)`}, ${out.warnings} warning(s)${out.ok ? '' : ` — ${errors.slice(0, 2).map((i) => i.message).join(' · ').slice(0, 300)}`}`);
    return { key, ok: out.ok, errors: out.errors, warnings: out.warnings };
  } catch (e) {
    log(`data check: ${(e as Error).message} — not checked`);
    return null;
  }
}

/** The Brief's look when it was made for the Brief as it is now and still checks; null otherwise (it is designed afresh). */
function usableBriefLook(brief: Brief, l: BriefLook | null | undefined = brief.look): BriefLook | null {
  if (!l) return null;
  if (l.key !== lookKey(brief)) { log('brief look: made for an earlier version of the brief — not used'); return null; }
  const r = LookSchema.safeParse({ theme: l.theme, brand: l.brand, design: l.design });
  if (!r.success) { log(`brief look: doesn't check (${zodWhy(r.error)}) — designing it again`); return null; }
  return l;
}

/** The Brief's look, put in place as the look agent would have left it: the spec's look, its art and its direction. */
function applyBriefLook(a: Args, l: BriefLook) {
  spec.look = { theme: l.theme, brand: l.brand, design: l.design } as Look;
  const art = l.art ? ArtSchema.safeParse(l.art) : null;
  if (art?.success) spec.art = art.data;
  lookIds = l.direction.seedIds as SeedIds;
  lookDone = true;
  const d = l.direction;
  mkdirSync(specDir(a), { recursive: true });
  const was = (readJson(path.join(specDir(a), 'look.json')) as Record<string, unknown> | null) ?? {};
  writeFileSync(path.join(specDir(a), 'look.json'), `${JSON.stringify({ ...was, v: 2, drawnAt: was.drawnAt ?? new Date().toISOString(), ...ownerTag(), seed: d.seed, seedIds: d.seedIds, summary: d.summary, fromPerson: d.fromPerson, facets: d.facets, source: d.source, ...(d.library ? { library: d.library } : {}) }, null, 2)}\n`);
  recordPalette(a, spec.look as z.infer<typeof LookSchema>);
  emit({ type: 'spec.direction', summary: d.summary, fromPerson: d.fromPerson, facets: d.facets, source: d.source });
  const tokens = designTokens(ROOT, l.design, l.theme as { font?: string });
  emit({ type: 'spec.look', design: tokens, direction: d.summary, ...(spec.art ? { art: { idea: spec.art.idea, language: spec.art.language } } : {}) });
  lane('look', 'done', `From your brief · ${d.source.kind === 'reused' ? 'a saved design' : 'new design'} · ${d.summary.split(' · ')[0]}`);
  log(`look from the brief: ${d.source.kind} · ${d.summary}`);
}

/** One of each tool by name: the schema and workflow sets both carry report_gap, and the SDK refuses a name twice. */
const uniqueTools = (tools: AnyTool[]) => tools.filter((t, i) => tools.findIndex((x) => x.name === t.name) === i);

/** The Brief this run is for (the mappers read its app, roles and rules). */
let briefNow: Brief;

/** The Spec ran from the Brief's skeleton (compiled), not from the schema and workflows agents. */
let compiledPath = false;

/**
 * The Brief's skeleton, compiled by the two generators into the data model and the workflows, held to the same checks
 * every agent-written entity and file meets, and shown as it is put ("Preparing your schema…", well under a second).
 * False — and nothing kept — when it can't be used: the agents design them as before.
 */
async function fromSkeleton(brief: Brief): Promise<boolean> {
  const started = Date.now();
  lane('schema', 'working', 'Preparing your schema from the brief');
  lane('workflows', 'working', 'Preparing your workflows from the brief');
  const { compiled, problems } = compileBrief(brief);
  const refuse = (why: string[]) => {
    log(`skeleton: not used (${why.slice(0, 4).join(' · ').slice(0, 500)}): the agents design the data model and workflows`);
    emit({ type: 'note', text: 'The brief’s data model needs a designer: Studio designs it now' });
    spec.entities.clear();
    spec.workflows.clear();
    spec.files.clear();
    lane('schema', 'working', 'Starting from the brief’s records');
    lane('workflows', 'waiting', 'Starts when the data model is checked');
    return false;
  };
  if (!compiled || problems.length) return refuse(problems);
  spec.roles = compiled.roles;
  spec.chat = compiled.chat;
  spec.shared = new Set(compiled.shared);
  const why: string[] = [];
  const entities: RawEntity[] = [];
  for (const e of compiled.entities) {
    const c = checkEntity(e);
    if (c.ok) entities.push(c.entity);
    else why.push(`${e.model}: ${c.why}`);
  }
  for (const e of entities) spec.entities.set(e.model, e);
  const workflows: [string, RawWorkflow][] = [];
  for (const [name, w] of Object.entries(compiled.workflows)) {
    const c = checkWorkflow(w);
    if (c.ok) workflows.push([name, c.workflow]);
    else why.push(`${name}: ${c.why}`);
  }
  if (why.length) return refuse(why);
  // shown as it is put: a short reveal, table by table, then file by file
  const step = Math.min(60, Math.floor(600 / Math.max(1, entities.length + workflows.length)));
  const pause = () => new Promise((r) => setTimeout(r, step));
  for (const e of entities) {
    emit({ type: 'spec.entity', op: 'put', model: e.model, entity: e, by: 'schema' });
    lane('schema', 'working', `Preparing your schema — ${e.model}`);
    await pause();
  }
  lane('schema', 'done', `${entities.length} tables · ready from your brief`);
  for (const [name, w] of workflows) {
    const key = workflowKey(w);
    spec.workflows.set(key, w);
    spec.files.set(key, `${name}.workflow.json`);
    emit({ type: 'spec.workflow', op: 'put', key, workflow: w, by: 'workflows' });
    lane('workflows', 'working', `Preparing your workflows — ${w.name ?? name}`);
    await pause();
  }
  lane('workflows', 'done', `${workflows.length} workflow${workflows.length === 1 ? '' : 's'} · ready from your brief`);
  schemaDone = true;
  workflowsDone = true;
  const missing = missingComponentFields(planned, spec.entities as never);
  if (missing.length) log(`skeleton: components still without their fields: ${missing.join('; ')}`);
  log(`skeleton: compiled ${entities.length} tables and ${workflows.length} workflow files in ${Date.now() - started} ms`);
  emit({ type: 'note', text: `Data model and workflows compiled from the brief in ${((Date.now() - started) / 1000).toFixed(1)} s` });
  return true;
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  // preparing a Brief writes nothing into specs/: its spec (look direction, data model, demo rows) lives in the job
  if (a.mode === 'prelook') a.specRoot = path.join(a.dir, 'spec');
  if (a.through && a.mode === 'build') throughSlug = a.slug;
  setMaxCost(a.maxCost);
  const problem = authProblem() ?? modelProblem(['PLAN', 'JUDGE'], ['GENERATE', 'SMALL']);
  if (problem) fail(problem);
  let brief: Brief;
  try {
    brief = briefSchema.parse(JSON.parse(readFileSync(a.brief, 'utf8')));
    briefNow = brief;
  } catch (e) {
    return fail(`the brief at ${a.brief} isn't a valid Brief: ${(e as Error).message.slice(0, 200)}`);
  }
  mkdirSync(a.dir, { recursive: true });
  emit({ type: 'phase', phase: 'plan', label: 'Reading the brief' });
  // who ADMIN is: the brief's administrator; an older app whose spec already gives ADMIN something keeps it
  if (a.mode === 'build' || a.mode === 'prelook') spec.admin = adminRole(brief);
  else {
    const wfDir = path.join(specDir(a), 'workflows');
    const workflows = existsSync(wfDir) ? readdirSync(wfDir).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(wfDir, f))) : [];
    const was = readJson(path.join(specDir(a), `${a.slug}.manifest.json`)) as { backend?: unknown; frontend?: unknown } | null;
    spec.admin = adminOf(brief, was?.backend, was?.frontend, readJson(path.join(specDir(a), 'screens.json')), ...workflows);
  }
  log(`administrator: ${spec.admin ? spec.admin.label : 'none (roles from the brief only)'}`);
  // sign-in and accounts, as the interview decided them (an edit keeps what the spec already has)
  spec.auth = a.mode === 'build' || a.mode === 'prelook' ? authOf(brief) : undefined;
  if (spec.auth) log(`accounts: ${JSON.stringify(spec.auth)}`);

  const domain = domainOf(brief);
  const tier: Tier = tierOf(brief);
  const notes = domainNotes(domain);
  const worked = domain ? `\n\n---\n\n${behaviourExample(ROOT, domain)}` : '';
  log(`tier: ${tier}${domain ? ` (${domain})` : ''}`);
  const schemaAgent: Agent = { name: 'schema agent', model: model('PLAN'), system: `${prompt('spec-schema.md')}\n\n---\n\n${dataPack(ROOT)}${worked}`, tools: [], maxTurns: 60, onDraft };
  const workflowsAgent: Agent = { name: 'workflows agent', model: model('PLAN'), system: `${prompt('spec-workflows.md')}\n\n---\n\n${workflowPack(ROOT)}${worked}`, tools: [], maxTurns: 60, onDraft };
  // the editor's prompt is the same for every edit of every app, minutes apart: cached for an hour
  const editor: Agent = { name: 'editor', model: model('PLAN'), cache: '1h', system: `${prompt('spec-edit.md')}\n\n---\n\n${dataPack(ROOT)}\n\n---\n\n${workflowPack(ROOT)}\n\n---\n\n${designPack(ROOT)}`, tools: [], maxTurns: 40, onDraft };
  const briefText = `<brief>\n${JSON.stringify(brief)}\n</brief>`;

  // the look: a direction drawn for this app (the person's own description comes first), designed by its agent
  const person = personOf(brief.design);
  const pal = brief.design.palette;
  // the complex elements the brief implies, and the family elements its components need (each gets the look's preset)
  lookUses = [...new Set([...briefElements(brief), ...plannedComponents(brief).flatMap((c) => componentEls(c.id)).filter((el) => el in FAMILY_WIDGETS)])];
  lookPerson = {
    colours: person.colours, fonts: person.fonts, named: [pal.canvas, pal.ink, pal.accent].map((c) => c.trim()).filter(Boolean),
    // their words lead on the layout they speak of; and a ground they named ("cream", "dark") is theirs, never a habit to break
    words: !!person.words, canvas: person.colours || CANVAS_WORDS.test(person.words),
  };
  // a fresh direction, away from what the last apps drew (and, for "Try another look", from this app's own last
  // one); a new look keeps the navigation the screens were planned for
  const prev = a.mode === 'look' ? (readJson(path.join(specDir(a), 'look.json')) as { seedIds?: SeedIds; seed?: Record<string, string>; library?: { id: string } } | null) : null;
  const prevIds: SeedIds = prev?.seedIds ?? (prev?.seed ? seedIdsOf(prev.seed) : {});
  // the library first: a saved look that suits this app keeps its finish and is made this business's own (its layout drawn for
  // this app), for much less than designing one. "Try another look" always gets a new one
  // the match is a judge call (9–24 s): it runs beside the data model, the workflows and the rules, which don't need
  // it; only the look and the screens' navigation wait for it
  // the Brief's own look, designed when its interview finished: used as it is while it still fits the Brief
  const briefLook = a.mode === 'build' ? usableBriefLook(brief) : null;
  // before Approve there is no folder to take the app's last draw from: "another look" draws away from the look the Brief has (a library design is not reused)
  const awayFrom = a.another && brief.look ? brief.look.direction.seedIds as SeedIds : null;
  // Settings' "saved looks only": a saved look is tailored whatever it scored — of those rated within a point of the best, the one worn
  // least lately — "Try another look" included (never the one the app has); a new look is designed only when no saved look could be rated
  const savedOnly = savedLooksOnly();
  const anotherTry = a.another || a.mode === 'look';
  const wearing = a.another ? brief.look?.direction.library?.id : prev?.library?.id;
  const findSaved = () => (savedOnly && (a.mode === 'build' || a.mode === 'prelook' || a.mode === 'look')
    ? matchAppLook(a.slug, brief, { savedOnly: true, at: 0, ...(anotherTry && wearing ? { exclude: [wearing] } : {}) })
    : (a.mode === 'build' || a.mode === 'prelook') && !a.another ? matchAppLook(a.slug, brief) : Promise.resolve(null));
  const afresh = () => findSaved().then((match) => {
    const reuse = match?.chosen ?? null;
    if (savedOnly) log(`app design library: saved looks only — ${reuse ? `using the saved look ${reuse.look.id} (${reuse.score}/10, best ${match?.closest}/10, ${match?.considered} considered): ${reuse.why}` : `no saved look could be rated (${match?.considered ?? 0} considered): designing a new one instead`}`);
    else if (match?.considered) log(`app design library: ${reuse ? `reusing ${reuse.look.id} (${reuse.score}/10): ${reuse.why}` : `nothing reached the bar (closest ${match.closest}/10, ${match.considered} considered)`}`);
    const history = seedHistory(ROOT, a.mode === 'look' ? { includeSelf: a.slug } : { exclude: a.slug });
    // fit before novelty: the kinds of business the Brief is drop the frames, first screens, lists … that don't suit it
    const traits = traitsOf(brief);
    // the whole combination kept new too: of 24 draws, the one whose closest earlier app (the owner's own first) shares least
    const drawn = drawFarthest(
      awayFrom ? historyWithLook(history, a.slug, awayFrom) : history,
      { hueBands: recentHueBands(ROOT, a.slug), ...(lookPerson.canvas ? {} : { canvases: recentCanvases(ROOT, a.slug) }) },
      // the shape the person asked for in their own words is kept, whatever else is drawn
      { ...(reuse ? keptAxes(reuse.look) : {}), ...(a.mode === 'look' && prevIds.navigation ? { navigation: prevIds.navigation } : {}), ...askedFrames(brief) },
      traits,
    );
    log(`design direction: closest earlier app shares ${drawn.closest} of ${STRUCTURE_AXES.length} structural choices`);
    const designSeed = drawn.seed;
    lookIds = drawn.ids;   // lookIssues holds the look to no hue when the person named colours (what seedPrompt did not offer), and to the drawn one when they did not
    log(`design direction${traits.length ? ` (drawn for ${traits.join(' + ')})` : ''}: ${Object.entries(drawn.ids).map(([k, v]) => `${k}=${v}`).join(' ')}`);
    const dir = direction(designSeed, person);
    const lookAgent = (saved?: StoredLook): Agent => {
      const agent: Agent = {
        name: saved ? 'look tailor' : 'look agent', model: model('PLAN'), effort: effort('GENERATE'), maxTurns: 12, summarize: true, onDraft, onThinking,
        system: `${prompt('spec-look.md')}${saved ? `\n\n${prompt('spec-look-tailor.md')}` : ''}\n\n---\n\n${designPack(ROOT)}`, tools: lookTools(a.slug, dir.summary, saved),
      };
      agent.tools.push(doneTool(() => (lookDone = true)));
      return agent;
    };
    const designLook = () => {
      const source = designSource(match, a.another ? 'look' : a.mode === 'prove' || a.mode === 'prelook' ? 'build' : a.mode, savedOnly);
      writeDirection(a, designSeed, drawn.ids, dir, source, reuse ? { id: reuse.look.id, score: reuse.score } : undefined);
      emit({ type: 'spec.direction', ...dir, source });
      lane('look', 'working', reuse ? `Making a saved design its own — ${dir.summary.split(' · ')[0]}` : `Choosing the look — ${dir.summary.split(' · ')[0]}`);
      // the looks other apps already have: a new look avoids them on its first try instead of being sent back
      const taken = takenLooks(ROOT, a.slug);
      // the canvas the newest apps lean on (cream after cream): this one takes another, unless the person said what the ground is
      const habit = lookPerson.canvas ? [] : [...habitCanvases(recentCanvases(ROOT, a.slug))].filter((c) => !(COLOUR_CANVAS[drawn.ids.colour ?? ''] ?? []).some((x) => x === c));
      const avoid = taken.length
        ? `\n\n## Looks other Studio apps already have\nNever the same font pair${lookPerson.colours ? '' : ', a palette close to one of these (primary, canvas and accent together), the same signal hue family on the same kind of canvas'}, or the theme preset of the two newest${habit.length ? `; and not a ${habit.join(' or ')} canvas, which the newest apps keep repeating — the canvas's temperature (white, cool, a pale tint of the signal hue, a mid-tone or dark) follows the drawn colour strategy` : ''}:\n${taken.map((t) => `- ${t}`).join('\n')}`
        : '';
      const notes = appIndustryNotes(brief.context.industry, brief.app.oneLiner);
      const uses = lookUses.length ? `\n\n## Complex elements this app shows\n${lookUses.map((el) => `- \`${el}\``).join('\n')}` : '';
      const task = `${briefText}${notes ? `\n\n${notes}` : ''}\n\n${seedPrompt(designSeed, person, publicSiteOf(brief))}${uses}${avoid}`;
      const invent = () => run(lookAgent(), `${task}\n\nDesign the look now with set_look, then call done.`, 'look');
      // a tailor that can't finish costs that attempt, not the app's look: one is designed as if the library had nothing
      // it is shown the saved look as it starts from it: without the saved layout, which it draws from this app's direction
      const tailor = (saved: StoredLook) => run(lookAgent(saved), `${task}\n\n${layoutText(drawn.ids)}\n\n<saved_look>\n${JSON.stringify(tailorStart(saved)).replaceAll('</saved_look>', '‹/saved_look>')}\n</saved_look>\n\nMake this look this business's own with adjust_look, then call done.`, 'look-tailor')
        .catch((e: Error) => { if (abort.signal.aborted) throw e; log(`look tailor: ${e.message}`); })
        .then(() => {
          if (spec.look || costStopped() || abort.signal.aborted) return;
          log('look tailor stopped without a look: designing one instead');
          const fresh: DesignSource = { kind: 'new', text: 'New design: the saved design could not be adapted to this business.' };
          writeDirection(a, designSeed, drawn.ids, dir, fresh);
          emit({ type: 'spec.direction', ...dir, source: fresh });
          lookalikeRounds = 0;
          return invent();
        });
      return (reuse ? tailor(reuse.look) : invent())
        .then(() => (spec.look ? recordPalette(a, spec.look as z.infer<typeof LookSchema>) : undefined))
        .then(() => lane('look', spec.look ? 'done' : 'failed', spec.look ? `${reuse ? 'From a saved design' : 'New design'} · ${dir.summary.split(' · ')[0]}${lookDone ? '' : ' (stopped early)'}` : 'No look yet: the build will choose one'))
        .catch((e) => { log(`look agent: ${(e as Error).message}`); lane('look', 'failed', 'No look yet: the build will choose one'); });
    };
    return { designLook, designSeed };
  });
  type Prepared = { designLook: () => Promise<unknown>; designSeed: DesignSeed };
  // the look made for the Brief; else the one the job preparing the Brief is still making — its direction (what the
  // screens plan from) lands in seconds, the look itself when its designer is done; else designed here, as before
  const followPrep = async (): Promise<Prepared> => {
    const drawn = (await fromPrep(a, path.join('spec', a.slug, 'look.json'), 3 * 60_000)) as { seed?: DesignSeed } | null;
    if (!drawn?.seed) { log('look: the job preparing the brief drew no direction — designing it here'); return afresh(); }
    return {
      designSeed: drawn.seed,
      designLook: async () => {
        lane('look', 'working', 'Finishing the look from your brief');
        const made = usableBriefLook(brief, (await fromPrep(a, 'look.out.json')) as BriefLook | null);
        if (made) return applyBriefLook(a, made);
        log('look: the job preparing the brief made none that fits — designing it here');
        return (await afresh()).designLook();
      },
    };
  };
  const makePrepared = (): Promise<Prepared> => (briefLook
    ? Promise.resolve({ designLook: async () => applyBriefLook(a, briefLook), designSeed: briefLook.direction.seed as unknown as DesignSeed })
    : a.mode === 'build' && a.prep ? followPrep() : afresh());
  // a Spec starts it at once (the judge runs beside the data model); a job preparing a Brief only when its look must be
  // made, so a Brief whose look still fits costs no judge call
  let preparing: Promise<Prepared> | null = a.mode === 'prelook' ? null : makePrepared();
  const prepared = () => (preparing ??= makePrepared());
  const designLook = (): Promise<void> => prepared().then(async (p) => { await p.designLook(); });
  // what an edit or a new look starts from, so the Spec page shows the spec as it is
  const snapshot = () => {
    const look = spec.look ? designTokens(ROOT, spec.look.design, spec.look.theme as { font?: string }) : null;
    const was = readJson(path.join(specDir(a), 'look.json')) as { summary?: string } | null;
    emit({ type: 'spec.snapshot', roles: spec.roles, entities: [...spec.entities.values()], workflows: [...spec.workflows.values()], look, direction: was?.summary ?? '', screens: spec.screens });
  };

  // the look and the screens may still be coming when the data is checked and loaded: neither needs them
  let lookRun: Promise<void> = Promise.resolve();
  let screensRun: Promise<void> = Promise.resolve();
  // the written-down rules of a complex app, while they are still being written
  let plannerRun: Promise<void> = Promise.resolve();
  // the rules written down and proven against the real API (a planner, a binder and a test run): off — they cost
  // tokens and minutes and only ever listed what wasn't proven; STUDIO_PROVE=on brings them back
  const PROVE = (process.env.STUDIO_PROVE ?? 'off').toLowerCase() === 'on';
  const rulesText = () => (spec.behaviours ? `\n\n<rules>\n${JSON.stringify({ rules: spec.behaviours.rules, calculations: spec.behaviours.calculations })}\n</rules>\nCarry out every rule that isn't marked unsupported.` : '');
  let screens: Agent | null = null;

  // while the interview goes on, once the Brief is written: the look and the demo data, side by side, each into the Brief,
  // so Approve finds them ready, and the generator's data check of the data model the rows were made for. Each is made only
  // when the Brief hasn't one that still fits it. Nothing goes into specs/, gen-projects/ or a database: the app has none yet
  if (a.mode === 'prelook') {
    emit({ type: 'phase', phase: 'design', label: 'Preparing the look and the demo data' });
    const lookPart = async (): Promise<boolean> => {
      if (!a.another && brief.look && brief.look.key === lookKey(brief)) { log('look: the brief\'s look still fits'); return true; }
      await designLook();
      if (!spec.look) { log('look: the look agent stopped before setting a look'); return false; }
      const drawn = readJson(path.join(specDir(a), 'look.json')) as (BriefLook['direction'] & Record<string, unknown>) | null;
      if (!drawn) { log('look: set, but its direction (look.json) is missing'); return false; }
      const out: BriefLook = {
        key: lookKey(brief),
        theme: spec.look.theme as Record<string, unknown>,
        brand: spec.look.brand as Record<string, unknown> | undefined,
        design: spec.look.design,
        ...(spec.art ? { art: spec.art as unknown as Record<string, unknown> } : {}),
        tokens: designTokens(ROOT, spec.look.design, spec.look.theme as { font?: string }),
        direction: {
          seed: drawn.seed, seedIds: drawn.seedIds, summary: drawn.summary, fromPerson: !!drawn.fromPerson, facets: drawn.facets ?? [],
          source: drawn.source, ...(drawn.library ? { library: drawn.library } : {}),
        },
      };
      // (written beside and renamed: a Spec following this job reads it the moment it is there, never half of it)
      writeAtomic(path.join(a.dir, 'look.out.json'), `${JSON.stringify(out, null, 2)}\n`);
      log(`look for the brief: ${out.direction.source.kind} · ${out.direction.summary}`);
      return true;
    };
    const demoPart = async (): Promise<boolean> => {
      const ok = await prepareDemo(a, brief).catch((e) => { log(`demo data: ${(e as Error).message}`); return false; });
      // no rows from this job (none to make, or they could not be made): a Spec following it is told now, and makes them
      // itself at once instead of waiting for the end of this job, a minute later, when the look is done
      if (!existsSync(path.join(a.dir, 'demo.out.json'))) {
        try {
          writeFileSync(path.join(a.dir, DEMO_NONE), `${JSON.stringify({ why: ok ? 'the brief’s rows still fit' : 'not made here: the Spec makes them', at: new Date().toISOString() })}\n`);
        } catch { /* the folder is gone */ }
      }
      return ok;
    };
    const [lookOk, demoOk] = await Promise.all([
      lookPart().catch((e) => { log(`look: ${(e as Error).message}`); return false; }),
      demoPart(),
    ]);
    log(`brief prepared: look ${lookOk ? 'ready' : 'not made'} · demo data ${demoOk ? 'ready' : 'not made'}`);
    emit({ type: 'phase', phase: 'done', label: 'Done' });
    // "another look" is only about the look: rows that still fit are no success
    process.exit((a.another ? lookOk : lookOk || demoOk) ? 0 : costStopped() ? 2 : 1);
  }

  if (a.mode === 'look') {
    // "Try another look": the data model, workflows, screens and demo data stay as they are — and the Spec page,
    // which shows this run, shows them as they are
    readSpec(a);
    emit({ type: 'spec.base', erd: baseTables(spec.roles.map((r) => r.name), !!spec.admin) });
    snapshot();
    const users = (JSON.parse(readFileSync(path.join(specDir(a), 'seed', 'users.json'), 'utf8')).users ?? []) as { email: string; password: string; role: string; firstName: string; lastName: string }[];
    const catalog = JSON.parse(readFileSync(path.join(specDir(a), 'seed', 'catalog.json'), 'utf8')) as Record<string, unknown>;
    const counts = Object.fromEntries(Object.entries(catalog).filter(([k, v]) => k !== '$schema' && Array.isArray(v)).map(([k, v]) => [k, (v as unknown[]).length]));
    const demo = users.filter((u, i) => users.findIndex((x) => x.role === u.role) === i);
    emit({ type: 'spec.seed', counts, rows: Object.values(counts).reduce((x, y) => x + y, 0), users: users.length, demo, skipped: {}, final: true });
    emit({ type: 'spec.check', ok: true, errors: 0, warnings: 0, round: 0 });
    emit({ type: 'phase', phase: 'design', label: 'Choosing another look' });
    for (const l of ['schema', 'workflows', 'screens', 'seed', 'check'] as const) {
      lane(l, 'done', l === 'schema' ? `${spec.entities.size} tables` : l === 'workflows' ? `${spec.workflows.size} workflows` : l === 'screens' ? (spec.screens ? `${spec.screens.pages.length} pages` : 'Planned when it builds') : 'As before');
    }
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

  // the tests again over a spec that already exists: bound afresh, run, and written down. The app isn't touched
  if (a.mode === 'prove') {
    readSpec(a);
    spec.behaviours = readJson(path.join(specDir(a), 'behaviours.json')) as Behaviours | null;
    if (!spec.behaviours) fail('there is no behaviours.json to prove');
    const make = () => binderAgent(model('PLAN'), spec.behaviours!, (c) => spec.cases.set(c.id, c), () => {});
    const binder = make();
    await bindAll(a, make);
    await bindMissing(a, binder);
    writeAcceptance(a);
    const first = (await check(a, 0, () => undefined)).filter((e) => e.where.startsWith('acceptance.json'));
    if (first.length) {
      await run(binder, `The checker found these mistakes in your cases. Fix exactly these with put_case, then call done.\n\n${issueList(first)}`, 'binder-fix');
      writeAcceptance(a);
    }
    dropBrokenCases(a, await check(a, 1, () => undefined));
    const left = await proveLogic(a, 0);
    log(`proof: ${left.length} still failing`);
    for (const i of left) log(`  ${i.where}: ${i.message.slice(0, 240)}`);
    process.exit(0);
  }

  if (a.mode === 'build') {
    const contract = deriveContract(brief);
    spec.contract = contract;
    spec.roles = contract.roles;
    emit({ type: 'spec.base', erd: baseTables(contract.roles.map((r) => r.name), !!contract.admin) });
    emit({ type: 'spec.plan', roles: contract.roles, entities: contract.entities, machines: contract.machines });
    const contractText = `<contract>\n${JSON.stringify(contract)}\n</contract>`;
    planned = plannedComponents(brief);
    if (planned.some((c) => c.inferred)) emit({ type: 'note', text: `Components found in the brief's words: ${planned.filter((c) => c.inferred).map((c) => c.id).join(', ')}` });

    // a complex app's rules are written down beside the design, never in front of it: the data model and the
    // workflows start at once from the brief, and only the tests (written from these rules) wait for them
    if (PROVE && tier === 'complex') {
      emit({ type: 'note', text: 'Writing down what this app must do, beside the design' });
      const planner = plannerAgent(model('PLAN'), (b) => { spec.behaviours = b; }, () => {}, onDraft);
      plannerRun = run(planner, `${briefText}\n\n${notes}\n\nWrite the behaviours now, then call done.`, 'behaviours')
        .catch((e) => log(`behaviours: ${(e as Error).message}`))
        .then(() => {
          if (!spec.behaviours) { log('no behaviour plan: the build goes on without one'); return; }
          mkdirSync(specDir(a), { recursive: true });
          writeFileSync(path.join(specDir(a), 'behaviours.json'), `${JSON.stringify(spec.behaviours, null, 2)}\n`);
          emit({ type: 'note', text: `Written down: ${spec.behaviours.rules.length} rules, ${spec.behaviours.calculations.length} calculations, ${spec.behaviours.cases.length} cases` });
        });
    }

    // the person's components need their fields (a signature pad a signature field): done waits for them
    schemaAgent.tools = [...schemaTools('schema'), gatedDone(() => missingComponentFields(planned, spec.entities as never), () => (schemaDone = true))];
    // the brief's alerts reach the bell only through notify steps: done waits for at least one when the brief has any
    const alertsLeft = () => {
      if (!brief.notifications.length) return [];
      const all = JSON.stringify([...spec.workflows.values()]);
      return /"notify"\s*:/.test(all) ? [] : [`the brief asks to tell people (${brief.notifications.slice(0, 3).map((n) => `${n.when} → ${n.to}`).join('; ')}): send each with a "notify" step where it happens — the bell and the notification centre show only those`];
    };
    workflowsAgent.tools = [...workflowTools('workflows'), gatedDone(alertsLeft, () => (workflowsDone = true))];

    // Three waves, so nothing is written against something that isn't there yet:
    //   1. the data model, the look and the rules (each needs only the brief), side by side; the data model is checked
    //      on its own and settled before anything is built on it
    //   2. the workflows, from the finished data model (what they need from it is only ever added, before any demo
    //      data exists)
    //   3. the screens and the demo data, side by side, then the one check of everything
    emit({ type: 'phase', phase: 'design', label: 'Designing the data, workflows, screens and look' });
    lane('schema', 'working', 'Starting from the brief’s records');
    lane('workflows', 'waiting', 'Starts when the data model is checked');
    lane('screens', 'waiting', 'Starts when the workflows are written');
    lane('seed', 'waiting', 'Waits for the workflows');
    lane('check', 'waiting', 'Runs when everything is written');

    lookRun = designLook();
    // the Brief's skeleton, compiled by the two generators: the data model and the workflows are ready at once, no agent
    compiledPath = brief.skeleton === 1 && (await fromSkeleton(brief));
    if (!compiledPath) {
      await run(schemaAgent, `${briefText}\n\n${contractText}${notes ? `\n\n${notes}` : ''}${componentsForSchema(planned)}\n\nDesign the data model now: put the contract's entities, then the supporting ones, then call done.`, 'schema');
      await settleDataModel(a, brief, schemaAgent);
      lane('schema', 'done', `${spec.entities.size} tables${schemaDone ? '' : ' (stopped early)'}`);

      lane('workflows', 'working', 'Starting from the finished data model');
      const dataModel = `<data_model>\n${JSON.stringify(compactEntities())}\n</data_model>\nThe data model above is finished and checked: name its records and fields exactly as they are. Ask with need_field only for what a step must store that isn't there.`;
      await run(workflowsAgent, `${briefText}\n\n${contractText}\n\n${dataModel}${notes ? `\n\n${notes}` : ''}\n\nWrite the workflow files now, then call done.`, 'workflows');
      lane('workflows', 'done', `${spec.workflows.size} workflow${spec.workflows.size === 1 ? '' : 's'}${workflowsDone ? '' : ' (stopped early)'}`);
    } else {
      // a fix the checker asks for later goes to the editor, which is shown the whole spec
      editor.tools = uniqueTools([...schemaTools('editor'), ...workflowTools('editor'), doneTool(() => {})]);
    }

    // the screens: planned from the data model and the workflows, beside the demo data and the check
    mergeNeeds();
    closeCreateBypasses();
    // a Build follows this run: the manifest is on disk the moment the data model and the look are, so its writers can
    // start on the first mapped page (the check rounds write it again as before)
    if (a.through) {
      writeSpec(a, brief, true);
      void lookRun.then(() => {
        if (!spec.look) return;
        writeSpec(a, brief, true);
        log('through: the data model and the look are on disk for the Build');
      });
    }
    const agent = screensAgent(ROOT, screensCtx(a, brief), {
      onPlan: setScreens,
      onDraft: (pages) => sendDraft('screens', 'draft', pages, String(pages.length)),
      onDone: () => { screensDone = true; },
    });
    screens = agent;
    lane('screens', 'working', 'Planning every page and the way around them');
    const { designSeed } = await prepared();
    screensRun = run(agent, screensTask(brief, spec.roles, [...spec.entities.values()], [...spec.workflows.values()], designSeed.navigation, lookOnly(a, brief).backend?.groups, designSeed.account, spec.admin), 'screens')
      .then(() => { if (!spec.screens) lane('screens', 'failed', `No plan yet${screensDone ? '' : ' (stopped early)'}`); })
      // the frame passed: every page mapped section by section, several mappers at once
      .then(() => mapPages(a))
      .catch((e) => { log(`screens agent: ${(e as Error).message}`); markSitemap(a, { frame: !!spec.screens, mapped: 0, total: 0 }); });
  } else {
    readSpec(a);
    emit({ type: 'spec.base', erd: baseTables(spec.roles.map((r) => r.name), !!spec.admin) });
    snapshot();
    // the editor's first `done` names the change and says what it did; one in a fix round says something else, so it is not read
    let naming = true;
    const titled = (summary: string, say?: string) => {
      const title = naming ? cleanSpecTitle(summary) : undefined, said = naming ? cleanSay(say) : undefined;
      naming = false;
      if (title) emit({ type: 'spec.title', title });
      if (said) emit({ type: 'spec.say', text: said });
    };
    editor.tools = uniqueTools([...schemaTools('editor'), ...workflowTools('editor'), ...lookTools(a.slug, 'as approved'), ...screensTools(a, brief), doneTool(titled, { summary: TITLE_ASK, say: SAY_ASK })]);
    emit({ type: 'phase', phase: 'design', label: 'Making the change' });
    lane('schema', 'working', 'Reading your change');
    lane('workflows', 'working', 'Reading your change');
    lane('screens', spec.screens ? 'done' : 'waiting', spec.screens ? `${spec.screens.pages.length} pages` : 'Planned when it builds');
    lane('seed', 'waiting', 'Waits for the change');
    lane('check', 'waiting', 'Runs after the change');
    const ask = readFileSync(a.prompt!, 'utf8').trim();
    const current = `<spec>\n${JSON.stringify({ roles: spec.roles, entities: [...spec.entities.values()], workflows: [...spec.workflows.values()], look: spec.look, screens: spec.screens })}\n</spec>`;
    const pointed = targetBlock(readTargetFile(a.target));
    await run(editor, [briefText, current, `<change>\n${ask}\n</change>`, pointed, 'Make this change now, then call done.'].filter(Boolean).join('\n\n'), 'editor');
    naming = false;
    lane('schema', 'done', `${spec.entities.size} tables`);
    lane('workflows', 'done', `${spec.workflows.size} workflows`);
  }

  // merge → write → seed → check, with fix rounds by the session that owns each problem
  emit({ type: 'phase', phase: 'check', label: 'Checking' });
  // what the last round left, to see whether a fix round changed anything
  let lastLeft = '';
  // the last version that passed the checks and loaded (only unproven findings left): a fix round that breaks it is
  // undone, never shipped and never a reason to fail a spec that already worked
  let safe: { entities: typeof spec.entities; workflows: typeof spec.workflows; needs: typeof spec.needs; code: typeof spec.code; errors: Issue[]; round: number } | null = null;
  // whether the spec as it stands is in the app's database: the Build following this run starts the app on it (data.ready)
  let loaded = false;
  // a spec that ends with findings only listed for the person goes into the app's database as it is (once per round);
  // what the database refuses joins the findings, and blocks
  const loadAsListed = async (errors: Issue[]): Promise<Issue[]> => {
    if (loaded) return errors;
    const refused = await loadData(a);
    loaded = !refused.length;
    return refused.length ? [...errors, ...refused] : errors;
  };
  for (let round = 0; ; round++) {
    mergeNeeds();
    closeCreateBypasses();
    writeSpec(a, brief, true);
    await seed(a, brief, true);
    let errors = dropBrokenCases(a, await check(a, round, () => writeSpec(a, brief, true)));
    // a clean spec goes into the app's database now, so no build ever meets demo data it can't load
    loaded = false;
    if (!errors.length) {
      errors = await loadData(a);
      loaded = !errors.length;
    }
    // and its rules are run for real, before anyone pays for a page
    if (PROVE && !errors.length && tier === 'complex' && a.mode === 'build') {
      if (!spec.behaviours) {
        lane('check', 'working', 'Waiting for the written-down rules');
        await plannerRun;
      }
      if (spec.behaviours && !spec.cases.size) {
        lane('check', 'working', 'Turning the written-down cases into tests');
        const make = () => binderAgent(model('PLAN'), spec.behaviours!, (c) => spec.cases.set(c.id, c), () => {});
        const binder = make();
        await bindAll(a, make);
        await bindMissing(a, binder);
        writeAcceptance(a);
        // a test's own mistakes go back to whoever wrote it, once: they say nothing about the app
        const first = (await check(a, round, () => writeSpec(a, brief, true))).filter((e) => e.where.startsWith('acceptance.json'));
        if (first.length) {
          await run(binder, `The checker found these mistakes in your cases. Fix exactly these with put_case, then call done.\n\n${issueList(first)}`, 'binder-fix').catch((e) => log(`binder: ${(e as Error).message}`));
          writeAcceptance(a);
        }
        errors = await check(a, round, () => writeSpec(a, brief, true));
      }
      // what is still wrong with a test is dropped and listed, never argued with
      errors = dropBrokenCases(a, errors);
      if (!errors.length) errors = await proveLogic(a, round);
    }
    if (!errors.length) break;
    // from the Brief's skeleton, the data model and workflows are the Brief's decisions: what the tests can't prove is
    // listed for the person at once, never sent back to rework them (a round there only spent time and changed nothing)
    // (the spec stands as it is, so it goes into the app's database first: what the database refuses is a blocking
    // problem, fixed like any other)
    if (compiledPath && errors.every(nonBlocking)) errors = await loadAsListed(errors);
    if (compiledPath && errors.every(nonBlocking)) {
      log(`not proven: ${errors.map((e) => e.message).join(' · ').slice(0, 600)}`);
      writeProof(a, { unproven: errors.map((e) => ({ where: e.where, rule: e.rule, message: e.message })) });
      lane('check', 'done', `${errors.length} thing${errors.length === 1 ? '' : 's'} not proven: listed for you`);
      break;
    }
    if (errors.every(nonBlocking)) safe = { entities: structuredClone(spec.entities), workflows: structuredClone(spec.workflows), needs: structuredClone(spec.needs), code: structuredClone(spec.code), errors, round };
    // a fix round that left exactly the same findings: another round is the same agents on the same findings (in the
    // measured runs it never changed a result), so when none of them blocks the app they're listed now, as they would
    // be after the last round
    const left = errors.map((e) => `${e.where}|${e.message}`).sort().join('\n');
    const unchanged = round > 0 && left === lastLeft;
    lastLeft = left;
    if ((round >= FIX_ROUNDS || unchanged) && errors.every(nonBlocking)) errors = await loadAsListed(errors);
    if ((round >= FIX_ROUNDS || unchanged) && errors.every(nonBlocking)) {
      if (unchanged && round < FIX_ROUNDS) log(`fix round ${round} changed nothing: the ${errors.length} finding(s) are listed now, without another round`);
      // what can't be proven or fixed is listed for the person. It doesn't stop them getting an app
      log(`not proven: ${errors.map((e) => e.message).join(' · ').slice(0, 600)}`);
      writeProof(a, { unproven: errors.map((e) => ({ where: e.where, rule: e.rule, message: e.message })) });
      lane('check', 'done', `${errors.length} thing${errors.length === 1 ? '' : 's'} not proven: listed for you`);
      break;
    }
    if (round >= FIX_ROUNDS && safe) {
      // the last fix round broke what had passed: back to that version, its unproven findings listed as usual
      log(`fix round ${round} left ${errors.length} blocking problem(s) (${errors.map((e) => e.message).join(' · ').slice(0, 300)}): back to the version of round ${safe.round}`);
      emit({ type: 'note', text: `The last fix round broke something that worked; the spec is back to the version that passed the checks` });
      for (const key of spec.workflows.keys()) if (!safe.workflows.has(key)) emit({ type: 'spec.workflow', op: 'remove', key, by: 'workflows' });
      for (const model of spec.entities.keys()) if (!safe.entities.has(model)) emit({ type: 'spec.entity', op: 'remove', model, by: 'merge' });
      spec.entities = safe.entities;
      spec.workflows = safe.workflows;
      spec.needs = safe.needs;
      spec.code = safe.code;
      for (const [model, entity] of spec.entities) emit({ type: 'spec.entity', op: 'put', model, entity, by: 'merge' });
      for (const [key, workflow] of spec.workflows) emit({ type: 'spec.workflow', op: 'put', key, workflow, by: 'workflows' });
      writeSpec(a, brief, true);
      await seed(a, brief, true);
      const again = dropBrokenCases(a, await check(a, round + 1, () => writeSpec(a, brief, true)));
      // the version that passed had only findings that don't block it: those don't stop it loading again
      const blocking = again.filter((e) => !nonBlocking(e));
      const refused = blocking.length ? blocking : await loadData(a);
      if (!refused.length) {
        loaded = true;
        const unproven = safe.errors;
        log(`not proven: ${unproven.map((e) => e.message).join(' · ').slice(0, 600)}`);
        writeProof(a, { unproven: unproven.map((e) => ({ where: e.where, rule: e.rule, message: e.message })) });
        lane('check', 'done', `${unproven.length} thing${unproven.length === 1 ? '' : 's'} not proven: listed for you`);
        break;
      }
      errors = refused;
    }
    if (round >= FIX_ROUNDS) {
      lane('check', 'failed', `${errors.length} problem${errors.length === 1 ? '' : 's'} left after ${FIX_ROUNDS} fix rounds`);
      emit({ type: 'error', message: `The spec still has ${errors.length} problem${errors.length === 1 ? '' : 's'} after ${FIX_ROUNDS} fix rounds: ${errors.slice(0, 2).map((e) => e.message).join(' · ').slice(0, 300)}`, phase: 'check' });
      process.exit(2);
    }
    const fixText = (xs: Issue[]) => `The checker (app:check) found these problems. Fix them with your tools — put the affected items again, whole — then call done.\n\n${issueList(xs)}${a.mode === 'build' ? rulesText() : ''}`;
    if (compiledPath) {
      lane('check', 'working', `Fixing ${errors.length} problem${errors.length === 1 ? '' : 's'} in the compiled spec`);
      const current = `${briefText}\n\n<spec>\n${JSON.stringify({ roles: spec.roles, entities: [...spec.entities.values()], workflows: [...spec.workflows.values()] })}\n</spec>\n\nThis spec was compiled from the brief.`;
      await run(editor, `${current}\n\n${fixText(errors)}`, `editor-fix-${round}`);
    } else if (a.mode === 'edit') {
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
  // the data model, the workflows and the demo data are final and in the app's database: nothing below changes them or
  // touches the app's folder, so the Build following this run starts the app now instead of at this run's end
  if (loaded) markDataReady(a);
  // the access rules tried against the running API with the demo people, while the look and the screens are planned
  const safetyRun = loaded && a.mode === 'build' ? proveSafety(a) : Promise.resolve();
  await Promise.all([lookRun, screensRun, plannerRun, safetyRun]);
  // the plan, against the data model as it ended up (an edit's plan is checked the same way)
  if (a.mode === 'build' || spec.screens) await finishScreens(a, brief, a.mode === 'edit' ? editor : screens);
  writeSpec(a, brief, true);
  writeProof(a, { tier, domain });
  emit({ type: 'phase', phase: 'done', label: 'Done' });
  process.exit(costStopped() ? 2 : 0);
}

main().catch((e) => {
  const msg = (e as Error).message ?? String(e);
  log((e as Error).stack ?? msg);
  emit({ type: 'error', message: msg.slice(0, 400), phase: 'design' });
  process.exit(costStopped() ? 2 : 1);
});
