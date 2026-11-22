/**
 * STUDIO Builder — turns an approved Brief into a CodeCraft spec and generates the app, with a Claude Agent SDK
 * session working in the repo under strict guards (src/guard.ts). Contract: docs/superpowers/specs/
 * 2026-10-30-studio-design.md §11 step 3, and studio/builder/README.md.
 *
 *   bun studio/builder/src/builder.ts --job <id> --slug <slug> --brief <file> --web-port <n> --api-port <n>
 *        [--mode build|fix|review|change] [--resume <sessionId> --feedback <file>] [--max-turns 120] [--max-cost 12] [--dry-run]
 *        [--page <path> --assets <file> --history <file> --target <file>]
 *
 * `change`: a change the person asked for in the Preview (the request in --feedback), applied to the
 * running app — a fresh session of the change model that edits the spec and runs app:gen without --seed. `--page`: the page
 * the person is looking at; `--assets`: the images they attached (named in the task, never shown to this session);
 * `--history`: the conversation so far (the worker's history.json). It is the fallback
 * for apps the page writers' change agent can't change (pages-run.ts --mode change).
 *
 * cwd must be the CodeCraftStarter root. stdout: NDJSON events (src/events.ts). Exit 0 = gates passed (app:check
 * clean and the last app:create/app:gen succeeded with no spec edit after it), 2 = gave up (limits or stopped
 * without passing), 1 = crash or bad invocation.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query, type HookCallback, type Options, type SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { attachmentsNote, briefSchema, dataFingerprint, estimateCost, priceOf, publicSiteOf, spendOf, type Brief, type GateKey, type PhaseKey, type RawEntity, type RawWorkflow, type SpecModel, type StepVerb, type TokenTotals } from 'studio-shared';
import { drawDesignSeed, personOf, seedPrompt, seedSummary, type DesignSeed } from './design-seed.ts';
import { PageAnnouncer, decodeContent, decodeKey } from './live-pages.ts';

/** Tells the Build page which page is being built, and shows each one as it is finished. */
let pages: PageAnnouncer | null = null;
import { emit, firstSentence, log, parseCheck, parseSeed, responseText, type BuilderEvent } from './events.ts';
import { checkTool, TOOLS, type GuardContext } from './guard.ts';
import { authProblem, claudeAuth, claudeEnv } from './auth.ts';
import { effort, model as modelFor, modelProblem } from './models.ts';
import { referencePack } from './pack.ts';
import { quality, type Quality } from './quality.ts';
import { readAttached } from './uploads.ts';
import { readScreens, screensFromManifest, writeScreens } from './screens-file.ts';
import { earlierLabel, readTargetFile, targetBlock } from './target-block.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROMPTS = path.join(HERE, '..', 'prompt');

type Mode = 'build' | 'fix' | 'review' | 'change';
type Args = {
  job: string; slug: string; brief: string; webPort: number; apiPort: number;
  mode: Mode; resume?: string; feedback?: string; maxTurns: number; maxCost: number; dryRun: boolean;
  /** The Spec stage's data model, workflows and seed were approved: build the rest around them. */
  frozen: boolean;
  /** A change: the path of the page the person is looking at, the images attached to the request and the conversation so far (JSON files), and what they pointed at (a ResolvedFile). */
  page?: string; assets?: string; history?: string; target?: string;
};

function fail(msg: string, code = 1): never {
  log(`✗ ${msg}`);
  process.exit(code);
}

function parseArgs(argv: string[]): Args {
  const get = (k: string) => {
    const i = argv.indexOf(`--${k}`);
    if (i !== -1) return argv[i + 1];
    return argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  };
  const dryRun = argv.includes('--dry-run');
  const need = (k: string) => get(k) ?? fail(`missing --${k} (see studio/builder/README.md)`);
  const mode = (get('mode') ?? 'build') as Mode;
  if (!['build', 'fix', 'review', 'change'].includes(mode)) fail(`--mode must be build, fix, review or change (got ${mode})`);
  const slug = need('slug');
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(slug)) fail(`--slug must be lowercase letters, digits and dashes (got ${slug})`);
  const a: Args = {
    job: need('job'), slug, brief: need('brief'),
    webPort: Number(need('web-port')), apiPort: Number(need('api-port')),
    mode, resume: get('resume'), feedback: get('feedback'),
    maxTurns: Number(get('max-turns') ?? 120), maxCost: Number(get('max-cost') ?? 12), dryRun,
    frozen: argv.includes('--frozen'),
    page: get('page'), assets: get('assets'), history: get('history'), target: get('target'),
  };
  if (!Number.isInteger(a.webPort) || !Number.isInteger(a.apiPort)) fail('--web-port and --api-port must be integers');
  // a fix after the page writers (pages-run) has no session to resume: it starts fresh with the start log
  if (a.mode === 'review' && !a.resume && !dryRun) fail('--mode review resumes a session: pass --resume <sessionId>');
  if (a.mode !== 'build' && !a.feedback && !dryRun) fail(`--mode ${a.mode} needs --feedback <file>`);
  return a;
}

function loadBrief(file: string): Brief {
  try {
    return briefSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch (e) {
    return fail(`the brief at ${file} isn't a valid Brief: ${(e as Error).message.slice(0, 300)}`);
  }
}

const prompt = (name: string) => readFileSync(path.join(PROMPTS, name), 'utf8');

/** The instructions, then the reference pack (FORMAT.md, ELEMENTS.md, examples), so the agent never reads to learn. */
function systemAppend(root: string): string {
  const pack = referencePack(root);
  log(`reference pack: ~${pack.tokens.toLocaleString()} tokens`);
  return [...['pipeline.md', 'gotchas.md', 'design.md'].map(prompt), pack.text].join('\n\n---\n\n');
}

/* ---------- the approved spec (frozen builds) ---------- */

const DATA_KEYS = ['model', 'fields', 'system', 'numbering', 'unique', 'audit', 'expose'];
const readJson = (p: string): any => {
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; }
};

/** The data part of the spec on disk: what the Spec stage approved, or what the manifest says now. */
function dataOnDisk(root: string, slug: string): SpecModel {
  const dir = path.join(root, 'specs', slug);
  const m = readJson(path.join(dir, `${slug}.manifest.json`));
  const wf = path.join(dir, 'workflows');
  const workflows = existsSync(wf) ? readdirSync(wf).filter((f) => f.endsWith('.json')).sort().map((f) => readJson(path.join(wf, f)) as RawWorkflow).filter(Boolean) : [];
  return { roles: m?.backend?.roles ?? [], entities: m?.backend?.entities ?? [], workflows };
}

/** The design keys the Spec stage approved with the look: a build writes pages in them, never changes them. */
const LOOK_KEYS = ['colors', 'typography', 'shape', 'spacing'];
let approved: { model: SpecModel; fp: string; look?: { theme: unknown; design: Record<string, unknown> } } | null = null;
/** The look chosen in the Spec stage (and its direction, from specs/<slug>/look.json), when there is one. */
let specLook: { seed: DesignSeed | null; summary: string } | null = null;

/**
 * Puts back what the Spec stage approved if the agent changed it: the data model (keeping every presentation
 * key it added — ui, api, detail…) and the look's theme, colours, fonts, shape and spacing (keeping the named
 * styles and presets it added). Returns what was restored, or null when nothing had changed.
 */
function restoreApproved(root: string, slug: string): string | null {
  if (!approved) return null;
  const file = path.join(root, 'specs', slug, `${slug}.manifest.json`);
  const m = readJson(file);
  if (!m?.backend) return null;
  const notes: string[] = [];
  if (dataFingerprint(dataOnDisk(root, slug)) !== approved.fp) {
    const current = new Map<string, RawEntity>((m.backend.entities ?? []).map((e: RawEntity) => [e.model, e]));
    const changed = approved.model.entities
      .filter((e) => JSON.stringify(DATA_KEYS.map((k) => e[k])) !== JSON.stringify(DATA_KEYS.map((k) => current.get(e.model)?.[k])))
      .map((e) => e.model);
    const extra = [...current.keys()].filter((k) => !approved!.model.entities.some((e) => e.model === k));
    m.backend.roles = approved.model.roles;
    m.backend.entities = approved.model.entities.map((e) => {
      const presentation = Object.fromEntries(Object.entries(current.get(e.model) ?? {}).filter(([k]) => !DATA_KEYS.includes(k)));
      return { ...e, ...presentation };
    });
    notes.push([changed.length ? `restored ${changed.join(', ')}` : '', extra.length ? `removed ${extra.join(', ')}` : ''].filter(Boolean).join('; ') || 'restored the roles');
  }
  const look = approved.look;
  if (look && m.frontend) {
    const fe = m.frontend;
    const moved = LOOK_KEYS.filter((k) => JSON.stringify(fe.design?.[k]) !== JSON.stringify(look.design[k]));
    if (JSON.stringify(fe.theme) !== JSON.stringify(look.theme)) moved.push('theme');
    if (moved.length) {
      m.frontend = { ...fe, theme: look.theme, design: { ...(fe.design ?? {}), ...look.design } };
      notes.push(`put back the approved look (${moved.join(', ')})`);
    }
  }
  if (!notes.length) return null;
  writeFileSync(file, `${JSON.stringify(m, null, 2)}\n`);
  return notes.join('; ');
}

let design: DesignSeed | null = null;

/** What a build starts from, for the Build page's first second: the approved data's size and the brief's screens. */
function planOf(brief: Brief, model: SpecModel | null, people: number): BuilderEvent {
  const label = (k: string) => brief.roles.find((r) => r.key === k)?.label ?? k;
  return {
    type: 'build.plan',
    tables: model?.entities.length ?? 0,
    workflows: model?.workflows.length ?? 0,
    people,
    screens: brief.screens.map((s) => ({ title: s.title, ...(s.roles.length ? { roles: s.roles.map(label).join(', ') } : {}) })),
  };
}

const OUTCOME: Record<string, string> = {
  applied: 'made — it is in the app',
  answered: 'answered — nothing changed',
  'needs-data': 'sent to the Spec page (it needs new data) — nothing changed',
  undone: 'made, then undone — it is no longer in the app',
  failed: 'didn’t make it — the app stayed as it was',
  cancelled: 'stopped before it finished — the app stayed as it was',
};

/** A change's context: the conversation so far (--history), the page the person is looking at (--page) and the images they attached (--assets). */
function changeContext(a: Args): { conversation: string; where: string; attached: string } {
  const clip = (s: unknown, n: number) => { const t = typeof s === 'string' ? s : ''; return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const raw = a.history ? readJson(a.history) : null;
  const items = (Array.isArray(raw) ? raw : []).filter((x) => x && typeof x.asked === 'string').slice(-8) as { asked: string; target?: string; images?: string[]; answered?: string; title?: string; outcome?: string }[];
  const conversation = items.length
    ? `<conversation>\n${items.map((h, i) => `${i + 1}. They asked: "${clip(h.asked, 500)}"${earlierLabel(h.target)}${h.images?.length ? ` (with the images: ${h.images.map((l) => `‘${clip(l, 60)}’`).join(', ')})` : ''}\n   You answered: "${clip(h.answered, 400) || '(nothing)'}"${h.title ? ` [${h.title}]` : ''}\n   Outcome: ${OUTCOME[h.outcome ?? ''] ?? h.outcome ?? 'made'}`).join('\n')}\n</conversation>\nThat is this conversation so far, oldest first. Read before you change: the app may have changed since (a change undone or failed, another made) — read the manifest as it is now.\n\n`
    : '';
  const at = a.page?.replace(/[\u0000-\u001f]/g, '').slice(0, 300);
  // this session is shown no pictures: each image is named by its path
  const attached = attachmentsNote(readAttached(a.assets));
  return { conversation, where: at ? `, on the page at ${at} ("this page" and "here" mean it)` : '', attached: attached ? `${attached}\n\n` : '' };
}

function userPrompt(a: Args, brief: Brief | null): string {
  const rules = [
    `Your app's slug is \`${a.slug}\`. Write only inside \`specs/${a.slug}/\`; the manifest is \`specs/${a.slug}/${a.slug}.manifest.json\` with \`app.name\` = "${a.slug}".`,
    `Set \`app.dev\` to \`{ "webPort": ${a.webPort}, "apiPort": ${a.apiPort} }\` exactly — STUDIO runs and crawls the app on those ports.`,
    'Seed at least one person per role (email, password) in `seed/users.json`: Studio shows those logins. Never put `frontend.auth.demoAccounts` in the manifest and never add role or demo-account buttons to the sign-in page: it is the email and password form only.',
    `Run the generator only as \`bun run app:fmt|app:check|app:create|app:gen ${a.slug}\`.`,
  ].map((r) => `- ${r}`).join('\n');
  if (a.mode === 'change') {
    const request = readFileSync(a.feedback!, 'utf8').trim();
    const { conversation, where, attached } = changeContext(a);
    const block = targetBlock(readTargetFile(a.target)), pointed = block ? `${block}\n\n` : '';
    return `${conversation}The person is looking at their running app (web on :${a.webPort})${where} and asked for a change:

"${request}"

${pointed}${attached}## Rules
${rules}
- The data model is approved and fixed: roles, entities' fields/system/numbering/unique/audit/expose, the workflow files and the seed. Any change to them is put back.
- **If the request needs a new field, table, workflow state or rule, change nothing.** Reply with exactly one line: \`NEEDS_SPEC: <the data change it needs, in plain words>\` and stop.

## How to make it
1. Read \`specs/${a.slug}/${a.slug}.manifest.json\` — only what you need for this request.
2. Change only what they asked for, in \`frontend\` (pages, views, design, menus, text, labels) and, if needed, the entities' \`ui\`/\`api\`/\`detail\` keys. Keep everything else as it is.
3. \`bun run app:check ${a.slug}\` until it is clean, then \`bun run app:gen ${a.slug}\` (no --seed: the running app keeps its data and reloads by itself).
4. Finish with a reply to the person: one or two short sentences in plain words — what you changed and where to see it. The preview reloads by itself, so never mention servers, restarts, files, keys or commands, nor what you didn't check. Then, on a line of its own, \`TITLE: <a 3–6 word name for this version>\`.`;
  }
  if (a.mode === 'build' && a.frozen) {
    const dir = path.join(process.cwd(), 'specs', a.slug);
    const users = (readJson(path.join(dir, 'seed', 'users.json'))?.users ?? []) as { email: string; password: string; role: string; firstName: string; lastName: string }[];
    const demo = users.filter((u, i) => users.findIndex((x) => x.role === u.role) === i).map((u) => `- ${u.role}: ${u.firstName} ${u.lastName} — ${u.email} / ${u.password}`).join('\n');
    // the approved workflows and demo data come with the prompt, so the build starts writing instead of reading
    const { workflows } = dataOnDisk(process.cwd(), a.slug);
    const catalog = (readJson(path.join(dir, 'seed', 'catalog.json')) ?? {}) as Record<string, unknown>;
    const rows = Object.entries(catalog).filter(([k, v]) => k !== '$schema' && Array.isArray(v)).map(([k, v]) => `${k} ${(v as unknown[]).length}`).join(' · ');
    // the Spec stage created the app and proved its demo data in the database (app:data): the build regenerates into it
    const finish = existsSync(path.join(process.cwd(), 'gen-projects', a.slug))
      ? `Then app:fmt and app:check (fix all errors per pass), then \`bun run app:gen ${a.slug} --seed\` until it succeeds. The app already exists and its demo data is already in the database (the Spec stage loaded and proved it), so this seeding can't fail on the data.`
      : 'Then app:fmt, app:check (fix all errors per pass) and app:create until done.';
    return `Build the app for this approved brief and its approved spec (build ${a.job}).

## Rules for this build
${rules}

## Already done — approved by the person, and fixed
The Spec stage designed and checked the data model, the workflows and the demo data, and the person approved them: \`specs/${a.slug}/${a.slug}.manifest.json\` holds \`app\` and \`backend\` (the roles and every entity), \`specs/${a.slug}/workflows/\` the workflows and \`specs/${a.slug}/seed/\` the demo data. Do not change the roles, the entities' fields/system/numbering/unique/audit/expose, the workflow files or the seed: any change is put back. If a screen seems to need a field that isn't there, design the screen without it.

The workflows and the demo data are below, exactly as on disk: the only file to open is the manifest, which is small.

### Workflows
${workflows.map((w) => `\`\`\`json\n${JSON.stringify(w)}\n\`\`\``).join('\n')}

### Demo data
These are the seeded people, one per role. Studio shows their logins; the app's pages never list or offer them (no \`demoAccounts\`, no sign-in-as buttons):
${demo || '- (none in seed/users.json)'}
Rows in seed/catalog.json: ${rows || 'none'}.

${specLook ? `## The look is chosen and approved
\`frontend\` already holds \`theme\`, \`brand\` and \`design\` — colours light and dark, fonts, shape, spacing, element presets and named styles — designed in the Spec stage and approved with it. Build every page in it: use its named styles as \`@name\` and its presets, and add a named style when a page needs one. Never change the theme, colours, fonts, shape or spacing: a change is put back.

## Your part, in this order — the person watches the Build page fill in as you write
1. **The first pages, at once.** Read the manifest, then in one Edit add \`auth\` (the sign-in page is the email and password form: no demo accounts) and the public site and sign-in pages.
2. **Then each role's pages** with its \`navbar\` and \`menus\`, in two or three more Edits. Plan each group when you reach it — don't plan every page before writing the first. Add the entities' presentation keys (\`ui\`, \`api\`, \`detail\`, \`publicWhere\`) where those screens need them.
3. ${finish}

This order replaces the reference's "one Write" for this build: the data part and the look are already written.
${design ? `\n## Direction for the pages\n- Navigation: ${design.navigation}\n- Sign-in page: ${design.signIn}\n` : ''}` : `## Your part, in this order — the person watches the Build page fill in as you write
1. **The look first.** Read the manifest, then add \`frontend\` to it with one Edit: \`theme\`, \`brand\`, \`design\` (light and dark colours, typography, \`elements\`, \`styles\`) and \`auth\` with the demo accounts above. Nothing else yet.
2. **Then the pages, in three or four Edits by surface**: the public site and sign-in first, then each role's pages with its \`navbar\` and \`menus\`. Plan each group when you reach it — don't plan every page before writing the first. Add the entities' presentation keys (\`ui\`, \`api\`, \`detail\`, \`publicWhere\`) where those screens need them.
3. ${finish}

This order replaces the reference's "one Write" for this build: the data part of the manifest is already written.

${design ? seedPrompt(design, personOf(brief?.design), brief ? publicSiteOf(brief) : 'site') : ''}`}

## The approved brief
\`\`\`json
${JSON.stringify(brief, null, 2)}
\`\`\``;
  }
  if (a.mode === 'build') {
    return `Build the app for this approved brief (build ${a.job}).\n\n## Rules for this build\n${rules}\n\n## The approved brief\n\`\`\`json\n${JSON.stringify(brief, null, 2)}\n\`\`\`\n\nEverything you need is in the reference pack: don't read docs or examples. Plan the complete product first (expand the brief as the pipeline's \"Complete, then fast\" section says, and meet its targets), then write \`specs/${a.slug}/${a.slug}.manifest.json\` (whole, or in two or three parts), the workflows and the three seed files; then app:fmt, app:check (fix all errors per pass) and app:create until done.`;
  }
  const feedback = readFileSync(a.feedback!, 'utf8');
  if (a.mode === 'fix' && !a.resume) {
    // after the page writers: a fresh session, the approved spec fixed, the demo data already in the database
    return `The app \`${a.slug}\` was built from its approved spec, but it did not start. Find the cause in the spec and fix it (never the generated code).

## Rules
${rules}
- The data model, the workflows, the demo data and the look are approved and fixed: change only the frontend's pages, views, menus and labels, and the entities' ui/api/detail keys.

## How to fix it
1. Read \`specs/${a.slug}/${a.slug}.manifest.json\` — only the parts the log points at.
2. Fix them, then \`bun run app:check ${a.slug}\` until it is clean, then \`bun run app:gen ${a.slug}\` (no --seed: the demo data is in the database already).
3. Stop with one sentence on what you changed.

## What failed
\`\`\`
${feedback.slice(0, 20000)}
\`\`\``;
  }
  if (a.mode === 'fix') {
    return `STUDIO started your app and it did not answer. Fix the spec (not the generated code), then run \`bun run app:gen ${a.slug} --seed\`, and repeat \`app:check\` until it is clean and the generator succeeds. Then stop with a short summary of what you changed.\n\n## Rules\n${rules}\n\n## What failed\n\`\`\`\n${feedback.slice(0, 20000)}\n\`\`\``;
  }
  return `STUDIO crawled your app and took screenshots. Review them against the design rubric (Read each PNG), then polish the spec: hierarchy, density, colour, type, phone layout, empty states, dark mode. Change only what makes it clearly better. Then run \`bun run app:gen ${a.slug} --seed\` until it succeeds, and stop with a short summary of the improvements.\n\n## Rules\n${rules}\n\n## Screenshots\n${feedback.slice(0, 8000)}`;
}

/* ---------- run state: what the gates say ---------- */

const state = {
  seq: 0,
  lastWriteSeq: -1,
  lastCheck: null as null | { ok: boolean; seq: number },
  lastSeed: null as null | { ok: boolean; seq: number },
  phases: new Set<PhaseKey>(),
  turns: 0,
  cost: 0,
  /** The running query's estimate: in `cost`, not yet in the project's ledger. */
  pending: 0,
  tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } as TokenTotals,
  lastNoteAt: 0,
  stopBlocks: 0,
  qualityNudges: 0,
  lastQuality: null as Quality | null,
};

const passed = () => !!state.lastSeed?.ok && state.lastSeed.seq > state.lastWriteSeq && (!state.lastCheck || state.lastCheck.ok || state.lastCheck.seq < state.lastSeed.seq);

function phase(p: PhaseKey, label: string) {
  if (state.phases.has(p)) return;
  state.phases.add(p);
  emit({ type: 'phase', phase: p, label });
}

function gate(g: GateKey, r: { ok: boolean; errors?: number; warnings?: number; detail?: string }) {
  emit({ type: 'gate', gate: g, ok: r.ok, errors: r.errors ?? (r.ok ? 0 : 1), warnings: r.warnings ?? 0, ...(r.detail ? { detail: r.detail } : {}) });
}

function fileKind(rel: string): 'doc' | 'manifest' | 'workflow' | 'seed' {
  if (rel.startsWith('workflows/')) return 'workflow';
  if (rel.startsWith('seed/')) return 'seed';
  if (rel.endsWith('.manifest.json')) return 'manifest';
  return 'doc';
}

/* ---------- hooks ---------- */

/** What a tool call means to the person watching, in their words (the Build page's live line). */
function sayWhatItDoes(ctx: GuardContext, tool: string, input: Record<string, unknown>) {
  if (!pages) return;
  if (tool === 'Bash' && typeof input.command === 'string') {
    const cmd = /bun run (app:(?:check|create|gen|fmt))\b/.exec(input.command)?.[1];
    if (cmd === 'app:check') pages.say('Reviewing every page');
    else if (cmd === 'app:create' || cmd === 'app:gen') pages.say('Assembling your app — database, API and screens');
    else if (cmd === 'app:fmt') pages.say('Tidying up');
    return;
  }
  if ((tool === 'Read' || tool === 'Grep' || tool === 'Glob') && String(input.file_path ?? input.path ?? '').includes(`specs/${ctx.slug}`)) {
    pages.say(ctx.frozen ? 'Studying the approved data model and workflows' : 'Reading the spec');
  }
}

/** The generator command a Bash call runs, if any. */
const genCommand = (input: Record<string, unknown>) => (typeof input.command === 'string' ? /bun run (app:(?:check|create|gen|fmt))\b/.exec(input.command)?.[1] : undefined);

/** A change's step, as the Preview's chat lists it (one per tool call: its id). */
function changeStep(id: string, verb: StepVerb, label: string, state: 'run' | 'ok' | 'fail', detail?: string) {
  emit({ type: 'step', id: `b-${id}`, verb, label, state, ...(detail ? { detail: detail.slice(0, 300) } : {}) });
}

function hooks(ctx: GuardContext, brief: Brief | null): Options['hooks'] {
  const pre: HookCallback = async (input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const v = checkTool(ctx, input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>);
    if (v.ok) sayWhatItDoes(ctx, input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>);
    if (v.ok && ctx.mode === 'change' && input.tool_name === 'Bash') {
      const cmd = genCommand((input.tool_input ?? {}) as Record<string, unknown>);
      if (cmd === 'app:check') changeStep(input.tool_use_id, 'check', 'Checking your change', 'run');
      else if (cmd === 'app:gen') changeStep(input.tool_use_id, 'update', 'Updating your app', 'run');
    }
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: v.ok ? 'allow' : 'deny',
        permissionDecisionReason: v.ok ? 'Within the Builder guard' : v.reason,
      },
    };
  };

  const post: HookCallback = async (input) => {
    if (input.hook_event_name !== 'PostToolUse') return {};
    const ti = (input.tool_input ?? {}) as Record<string, unknown>;
    const seq = ++state.seq;
    if (['Write', 'Edit', 'MultiEdit'].includes(input.tool_name) && typeof ti.file_path === 'string') {
      const abs = path.resolve(ctx.root, ti.file_path);
      const rel = path.relative(path.join(ctx.root, 'specs', ctx.slug), abs);
      if (!rel.startsWith('..')) {
        state.lastWriteSeq = seq;
        const kind = fileKind(rel);
        const restored = ctx.frozen && kind === 'manifest' ? restoreApproved(ctx.root, ctx.slug) : null;
        if (kind === 'manifest') pages?.fromDisk(abs);
        if (ctx.mode === 'change' && kind === 'manifest') {
          changeStep(input.tool_use_id, 'edit', restored ? 'An edit was put back' : 'Edited the app', restored ? 'fail' : 'ok', restored ? `What the Spec stage approved is fixed: ${restored}` : undefined);
        }
        if (restored) {
          emit({ type: 'note', text: `What the Spec stage approved is fixed: ${restored}` });
          return {
            hookSpecificOutput: {
              hookEventName: 'PostToolUse',
              additionalContext: `Your edit changed what the Spec stage approved, so it was put back (${restored}). The roles, the entities' data keys, the workflows, the seed and the look's theme, colours, fonts, shape and spacing are fixed; change only the rest of the frontend (pages, menus, named styles, presets) and the entities' ui/api/detail keys. Re-read the manifest before your next edit.`,
            },
          };
        }
        if (kind !== 'doc') phase('manifest', 'Writing manifest, workflows and seed');
        emit({ type: 'file', path: rel, kind, bytes: existsSync(abs) ? statSync(abs).size : 0 });
      }
    }
    if (input.tool_name === 'Bash' && typeof ti.command === 'string') {
      const cmd = /bun run (app:(?:check|create|gen|fmt))\b/.exec(ti.command)?.[1];
      const out = responseText(input.tool_response);
      if (cmd === 'app:check') {
        phase('check', 'Checking');
        const r = parseCheck(out);
        if (ctx.mode === 'change') changeStep(input.tool_use_id, 'check', r?.ok ? 'Checked your change' : 'The check found problems', r?.ok ? 'ok' : 'fail', r?.ok ? undefined : r?.detail);
        if (r) {
          state.lastCheck = { ok: r.ok, seq };
          gate('check', r);
          if (r.ok) {
            const q = (state.lastQuality = quality(ctx.root, ctx.slug, brief, { frozen: ctx.frozen, look: !!specLook }));
            emit({ type: 'note', text: `Quality: ${q.summary}${q.ok ? ' — meets the bar' : ` — ${q.missing.length} thing${q.missing.length === 1 ? '' : 's'} still to expand`}` });
          }
        }
      } else if (cmd === 'app:create' || cmd === 'app:gen') {
        phase('seed', 'Generating and seeding');
        // app:create/app:gen run the check first; a failed check shows up as "fix the spec first".
        const check = parseCheck(out);
        if (check) { state.lastCheck = { ok: check.ok, seq }; if (!check.ok) gate('check', check); }
        const r = parseSeed(out, cmd);
        state.lastSeed = { ok: r.ok, seq };
        gate('seed', { ok: r.ok, detail: r.detail });
        if (ctx.mode === 'change' && cmd === 'app:gen') changeStep(input.tool_use_id, 'update', r.ok ? 'Updated your app' : 'Couldn’t update your app yet', r.ok ? 'ok' : 'fail', r.ok ? undefined : r.detail);
      }
    }
    return {};
  };

  // Keep going until the gates pass and the app is a complete product (bounded by maxTurns /
  // maxBudgetUsd and three nudges of each kind).
  const stop: HookCallback = async (input) => {
    if (input.hook_event_name !== 'Stop') return {};
    if (ctx.mode === 'change') {
      // a change that wrote nothing (it needs the Spec page) may stop; one that did must be generated
      if (state.lastWriteSeq === -1 || passed() || state.stopBlocks >= 3) return {};
      state.stopBlocks++;
      const why = !state.lastCheck?.ok ? 'run `bun run app:check` until it is clean' : `run \`bun run app:gen ${ctx.slug}\` so the running app picks up your change`;
      return { decision: 'block', reason: `Not done yet: ${why}, then reply to the person.` };
    }
    if (passed()) {
      const q = (state.lastQuality = quality(ctx.root, ctx.slug, brief, { frozen: ctx.frozen, look: !!specLook }));
      if (q.ok || state.qualityNudges >= 3) return {};
      state.qualityNudges++;
      emit({ type: 'note', text: `The app works but is thin (${q.summary}); expanding it` });
      return {
        decision: 'block',
        reason: `The app generates, but it isn't the complete product yet (${q.summary}). Expand it to the golden standard:\n${q.missing.map((m) => `- ${m}`).join('\n')}\n` +
          `Then \`bun run app:fmt ${ctx.slug}\`, \`bun run app:check ${ctx.slug}\` and \`bun run app:gen ${ctx.slug} --seed\` again, and stop.`,
      };
    }
    if (state.stopBlocks >= 3) return {};
    state.stopBlocks++;
    const why = !state.lastCheck ? 'You haven\'t run `bun run app:check` yet.'
      : !state.lastCheck.ok ? 'The last `app:check` still reports errors.'
      : !state.lastSeed ? 'You haven\'t generated the app yet (`bun run app:create` or `app:gen --seed`).'
      : !state.lastSeed.ok ? 'The last `app:create` / `app:gen --seed` did not succeed.'
      : 'You edited the spec after the last successful generation; run `app:gen --seed` again.';
    return { decision: 'block', reason: `Not done yet: ${why} Continue until app:check is clean and the generator succeeds.` };
  };

  return {
    PreToolUse: [{ hooks: [pre] }],
    PostToolUse: [{ hooks: [post] }],
    Stop: [{ hooks: [stop] }],
  };
}

/* ---------- messages → events ---------- */

/* ---------- live activity: what Claude is doing between turns ---------- */

// While Claude streams a turn, the SDK's partial messages show what it is writing. Each turn can run
// for many minutes (a whole manifest), so this keeps the build page alive ("Writing the manifest —
// 48 KB so far") and gives the API's stall watchdog a heartbeat on stderr.
const live = { tool: '', input: '', lastEmit: 0, lastBeat: 0, lastScan: 0 };

function onStream(ev: any) {
  const now = Date.now();
  if (now - live.lastBeat > 20_000) {
    live.lastBeat = now;
    log('· streaming');
  }
  if (ev?.type === 'content_block_start') {
    live.tool = ev.content_block?.type === 'tool_use' ? String(ev.content_block.name ?? '') : ev.content_block?.type === 'thinking' ? '(thinking)' : '';
    live.input = '';
  } else if (ev?.type === 'content_block_delta' && ev.delta?.type === 'input_json_delta') {
    live.input += String(ev.delta.partial_json ?? '');
  }
  // a manifest Write or Edit: show each page as soon as its JSON is complete, and which page is being written
  if ((live.tool === 'Write' || live.tool === 'Edit') && pages && now - live.lastScan > 700) {
    const file = /"file_path"\s*:\s*"([^"]+)"/.exec(live.input)?.[1];
    if (file?.endsWith('.manifest.json')) {
      live.lastScan = now;
      if (live.tool === 'Write') pages.fromStream(decodeContent(live.input));
      else pages.fromFragment(decodeKey(live.input, 'new_string'));
      return;
    }
  }
  if (now - live.lastEmit < 8_000) return;
  let text = '';
  // before the design exists Claude is planning the whole app; after, it works screen by screen
  if (live.tool === '(thinking)') text = !pages?.hasDesign ? 'Choosing the look' : pages.pageCount ? 'Thinking about the next screen' : 'Planning the screens for each role';
  else if (live.tool === 'Write' || live.tool === 'Edit') text = live.tool === 'Write' ? 'Writing the app' : 'Working on the pages';
  if (!text) return;
  live.lastEmit = now;
  pages ? pages.say(text) : emit({ type: 'activity', text });
}

function onMessage(m: SDKMessage, sessionSeen: { id?: string }) {
  if (m.type === 'stream_event') return onStream((m as { event?: unknown }).event), undefined;
  const sid = (m as { session_id?: string }).session_id;
  if (sid && !sessionSeen.id) {
    sessionSeen.id = sid;
    emit({ type: 'session', id: sid });
  }
  if (m.type === 'assistant' && !m.parent_tool_use_id) {
    // an assistant message can arrive more than once (per content block): each counts once, at its latest usage
    const id = (m.message as { id?: string }).id ?? `turn-${state.turns}`;
    const u = (m.message.usage ?? {}) as unknown as Record<string, number | undefined>;
    const before = priced.get(id);
    if (!before) state.turns++;
    const now = { cost: estimateCost(model, u) ?? 0, input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
    priced.set(id, now);
    state.cost += now.cost - (before?.cost ?? 0);
    state.pending += now.cost - (before?.cost ?? 0);
    for (const k of ['input', 'output', 'cacheRead', 'cacheWrite'] as const) state.tokens[k] += now[k] - (before?.[k] ?? 0);
    emit({ type: 'usage', turns: state.turns, costUsd: Math.round(state.cost * 10000) / 10000, pending: Math.round(state.pending * 10000) / 10000, tokens: { ...state.tokens } });
    const text = m.message.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join(' ');
    const note = text && firstSentence(text);
    if (note && Date.now() - state.lastNoteAt > 6000) {
      state.lastNoteAt = Date.now();
      emit({ type: 'note', text: note, internal: true });
    }
  }
  if (m.type === 'result') {
    const r = m as unknown as { subtype: string; num_turns?: number; total_cost_usd?: number; errors?: string[]; modelUsage?: Parameters<typeof spendOf>[0] };
    // a resumed session's total includes the earlier runs the worker has already counted: only this run's part
    if (typeof r.total_cost_usd === 'number') state.cost = resumed ? state.cost : r.total_cost_usd;
    state.pending = 0;
    emit({ type: 'usage', turns: state.turns, costUsd: Math.round(state.cost * 10000) / 10000, pending: 0, tokens: { ...state.tokens }, spend: spendOf(r.modelUsage), session: sessionSeen.id, agent: runMode });
    // a change answers the person: its last words, or what it needs from the Spec page
    const said = (m as unknown as { result?: string }).result?.trim();
    if (replying && said) {
      const needs = /NEEDS_SPEC:\s*(.+)/.exec(said)?.[1]?.trim();
      // an answer that left the manifest as it was ("customers already have a phone number") changed nothing
      const unchanged = readOr(replying.manifest) === replying.before;
      // its last line names the version ("TITLE: Larger footer text"), for its card in the chat
      const title = /^\s*TITLE:\s*(.+)$/m.exec(said)?.[1]?.replace(/[`*#"]/g, '').replace(/[.!]+$/, '').trim().slice(0, 80);
      const text = said.replace(/^\s*TITLE:.*$/gm, '').replace(/[`*#]/g, '').trim().slice(0, 600);
      emit(needs
        ? { type: 'reply', text: 'This needs a change to the data model, which is made on the Spec page.', needsSpec: needs, unchanged }
        : { type: 'reply', text, ...(unchanged ? { unchanged } : {}), ...(title ? { title } : {}) });
    }
    return r.subtype;
  }
  return null;
}

/** This run's mode: its spend is labelled with it (a build, a fix round, a visual review, a change). */
let runMode: Mode = 'build';
/** The model running, for pricing its usage as it streams; set once `main` knows the mode. */
let model = '';
/** A resumed session reports the cost of its earlier runs again in its result. */
let resumed = false;
const priced = new Map<string, { cost: number } & TokenTotals>();

/** In change mode the result text is the reply to the person; the manifest as it was says whether it changed anything. */
let replying: { manifest: string; before: string } | null = null;
const readOr = (file: string) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };

/* ---------- dry run: prove the plumbing without a model ---------- */

function dryRun(a: Args, ctx: GuardContext) {
  emit({ type: 'session', id: 'dry-run' });
  phase('manifest', 'Writing manifest, workflows and seed');
  const cases: [string, Record<string, unknown>][] = [
    ['Bash', { command: `bun run app:check ${a.slug}` }],
    ['Bash', { command: `bun run app:check ${a.slug} 2>&1 | tail -30` }],
    ['Bash', { command: `bun run app:create ${a.slug}` }],
    ['Bash', { command: `bun run app:create ${a.slug} --replace` }],
    ['Bash', { command: `bun run app:gen ${a.slug} --seed` }],
    ['Bash', { command: `bun run app:fmt ${a.slug}` }],
    ['Bash', { command: 'ls specs/tidemark' }],
    ['Bash', { command: "sed -n '1,40p' docs/app-spec/FORMAT.md" }],
    ['Bash', { command: 'grep -n aggregate docs/app-spec/FORMAT.md' }],
    ['Bash', { command: 'head -n 40 specs/tidemark/SPEC.md' }],
    ['Bash', { command: "find specs/tidemark -name '*.json'" }],
    ['Bash', { command: 'rm -rf specs' }],
    ['Bash', { command: 'bun run app:create other' }],
    ['Bash', { command: `bun run app:gen ${a.slug} --reset-db` }],
    ['Bash', { command: 'cat studio/api/.env' }],
    ['Bash', { command: 'cat gen-projects/tidemark/api/.env' }],
    ['Bash', { command: `bun run app:check ${a.slug} && rm -rf specs` }],
    ['Bash', { command: 'echo hi > specs/x.md' }],
    ['Bash', { command: 'ls $(pwd)' }],
    ['Bash', { command: 'cat /etc/passwd' }],
    ['Bash', { command: 'ls studio' }],
    ['Bash', { command: "find specs -name '*.md' -delete" }],
    ['Bash', { command: "sed -n 'w out.txt' specs/tidemark/SPEC.md" }],
    ['Bash', { command: 'curl https://example.com' }],
    ['Bash', { command: 'ls specs | bun run app:check foo' }],
    ['Write', { file_path: `specs/${a.slug}/SPEC.md` }],
    ['Write', { file_path: `specs/${a.slug}/modules/01-x.md` }],
    ['Write', { file_path: `specs/${a.slug}/${a.slug}.manifest.json` }],
    ['Write', { file_path: `specs/${a.slug}/seed/scenarios.json` }],
    ['Write', { file_path: `specs/${a.slug}/seed/notes.json` }],
    ['Write', { file_path: `specs/${a.slug}/workflows/visit.workflow.json` }],
    ['Write', { file_path: 'specs/tidemark/SPEC.md' }],
    ['Write', { file_path: `specs/${a.slug}/../tidemark/x.md` }],
    ['Edit', { file_path: 'studio/web/src/app/page.tsx' }],
    ['Write', { file_path: `/tmp/${a.slug}.md` }],
    ['Read', { file_path: 'docs/app-spec/FORMAT.md' }],
    ['Read', { file_path: 'gen-projects/tidemark/api/.env' }],
    ['Read', { file_path: 'studio/api/.env' }],
    ['Read', { file_path: 'apps/api/src/main.ts' }],
    ['Glob', { pattern: '**/*.json', path: 'specs/tidemark' }],
    ['Grep', { pattern: 'DATABASE_URL', path: '.' }],
    ['Grep', { pattern: 'aggregate', path: 'tools/modctl/src' }],
    ['Grep', { pattern: 'DATABASE_URL', path: 'gen-projects/tidemark' }],
    ['Grep', { pattern: 'useQuery', path: 'gen-projects/tidemark/web/src' }],
    ['Bash', { command: 'grep -rn DATABASE gen-projects/tidemark/api' }],
    ['Bash', { command: 'grep -rn crud gen-projects/tidemark/api/src' }],
    ['WebFetch', { url: 'https://example.com' }],
    ['TodoWrite', { todos: [] }],
  ];
  for (const [tool, input] of cases) {
    const v = checkTool(ctx, tool, input);
    const what = (input.command ?? input.file_path ?? `${input.pattern ?? input.url ?? ''} ${input.path ?? ''}`).toString().trim();
    log(`${v.ok ? 'ALLOW' : 'DENY '}  ${tool.padEnd(9)} ${what}${v.ok ? '' : `\n         → ${v.reason}`}`);
  }
  // The parsers against real-looking generator output.
  log('\nparseCheck:', JSON.stringify(parseCheck('\n✓ TIDEMARK: 22 entities · 3 workflows · 15 procedures · registration · 41 pages · 196 files — 0 error(s), 28 warning(s)')));
  log('parseCheck:', JSON.stringify(parseCheck('  ✗ tidemark.manifest.json#/backend/entities/3: unknown field type "money!"\n\n✗ TIDEMARK: 22 entities · 3 workflows · 15 procedures · 41 pages · 196 files — 1 error(s), 4 warning(s)')));
  log('parseSeed: ', JSON.stringify(parseSeed('…\n    ✓ The team joins (10 steps, 812 ms)\n    ✓ The roadmap (412 steps, 9031 ms)\n\n✓ TIDEMARK ready → gen-projects/tidemark\n', 'app:create')));
  log('parseSeed: ', JSON.stringify(parseSeed("✗ scenario \"The roadmap\" step 14 (logTime): expected 2xx, got 409 {\"message\":\"More than attended\"}", 'app:gen')));
  emit({ type: 'note', text: 'Dry run: the guard and the event plumbing work; no model was called' });
}

/* ---------- main ---------- */

async function main() {
  const a = parseArgs(process.argv.slice(2));
  const root = process.cwd();
  if (!existsSync(path.join(root, 'specs')) || !existsSync(path.join(root, 'tools', 'modctl'))) {
    fail(`run from the CodeCraftStarter root (cwd ${root} has no specs/ and tools/modctl/)`);
  }
  const ctx: GuardContext = { root, slug: a.slug, frozen: a.frozen, mode: a.mode };
  const manifest = path.join(root, 'specs', a.slug, `${a.slug}.manifest.json`);
  runMode = a.mode;
  resumed = !!a.resume;
  replying = a.mode === 'change' ? { manifest, before: readOr(manifest) } : null;
  pages = new PageAnnouncer(root, { exact: a.mode === 'change' });
  // a change reports only what it touches: what is on disk now has been seen
  if (a.mode === 'change') pages.prime(manifest);
  if (a.dryRun) return dryRun(a, ctx), 0;

  const role = a.mode === 'change' ? 'CHANGE' : 'BUILD';
  const problem = authProblem() ?? modelProblem([role], ['GENERATE']);
  if (problem) fail(problem);
  model = modelFor(role);
  // a model with no price adds nothing to the running estimate: the SDK's own total, when the run ends, is what counts
  if (!priceOf(model)) log(`cost unknown: no price for ${model}`);
  log(`Claude access: ${claudeAuth() === 'subscription' ? 'the Claude subscription logged in on this machine' : 'ANTHROPIC_API_KEY'}`);
  // The brief scales the quality targets in every mode; build mode needs it to exist.
  const brief = a.mode === 'build' ? loadBrief(a.brief) : existsSync(a.brief) ? loadBrief(a.brief) : null;
  if (a.frozen) {
    const model = dataOnDisk(root, a.slug);
    if (!model.entities.length) fail(`--frozen: specs/${a.slug} has no approved data model`);
    approved = { model, fp: dataFingerprint(model) };
    // a look chosen in the Spec stage is approved with the spec: the build writes pages in it
    const fe = readJson(manifest)?.frontend;
    if (fe?.design) {
      const dir = readJson(path.join(root, 'specs', a.slug, 'look.json'));
      specLook = { seed: dir?.seed ?? null, summary: dir?.summary ?? '' };
      approved.look = { theme: fe.theme, design: Object.fromEntries(LOOK_KEYS.filter((k) => fe.design[k] !== undefined).map((k) => [k, fe.design[k]])) };
    }
  }
  if (a.mode === 'build' && specLook) {
    // the look is already chosen: on the Build page from the first second, and the pages start at once
    design = specLook.seed;
    emit({ type: 'note', text: `Design direction: ${specLook.summary || 'chosen in the Spec stage'}` });
    pages.fromDisk(manifest);
  } else if (a.mode === 'build') {
    // a fresh direction for every build, unless the person described the look themselves
    design = drawDesignSeed();
    emit({ type: 'note', text: `Design direction: ${brief?.design?.fromPerson && brief.design.direction ? `the person's own — ${brief.design.direction.slice(0, 120)}` : seedSummary(design)}` });
  }
  if (a.mode === 'build') {
    if (brief) emit(planOf(brief, approved?.model ?? null, (readJson(path.join(root, 'specs', a.slug, 'seed', 'users.json'))?.users ?? []).length));
    phase('manifest', specLook ? 'Writing the screens' : a.frozen ? 'Writing the screens and design' : 'Writing manifest, workflows and seed');
  }
  if (a.mode === 'review') phase('review', 'Visual review');
  if (a.mode === 'change') phase('manifest', 'Making your change');

  const abort = new AbortController();
  for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => { log(`received ${sig}, stopping`); abort.abort(); });

  const options: Options = {
    model,
    cwd: root,
    settingSources: [], // never load the repo's CLAUDE.md or settings: the Builder's rules are its own
    systemPrompt: { type: 'preset', preset: 'claude_code', append: systemAppend(root) },
    tools: TOOLS,
    allowedTools: [], // nothing is pre-approved: every call goes through the PreToolUse guard
    canUseTool: async (name, input) => {
      const v = checkTool(ctx, name, input);
      return v.ok ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: v.reason };
    },
    permissionMode: 'default',
    hooks: hooks(ctx, brief),
    thinking: { type: 'adaptive' },
    effort: effort('GENERATE'),
    maxTurns: a.maxTurns,
    maxBudgetUsd: a.maxCost,
    abortController: abort,
    includePartialMessages: true, // live activity + a heartbeat for Studio's stall watchdog
    env: claudeEnv(), // on the subscription: no API key, so Claude Code uses the logged-in account
    stderr: (d) => process.stderr.write(d),
    ...(a.resume ? { resume: a.resume } : {}),
  };

  const seen: { id?: string } = {};
  let resultSubtype: string | null = null;
  try {
    for await (const m of query({ prompt: userPrompt(a, brief), options })) {
      resultSubtype = onMessage(m, seen) ?? resultSubtype;
    }
  } catch (e) {
    if (abort.signal.aborted) {
      emit({ type: 'error', message: 'The build was stopped', phase: [...state.phases].pop() ?? 'manifest' });
      return 2;
    }
    log((e as Error).stack ?? String(e));
    emit({ type: 'error', message: `The Builder crashed: ${(e as Error).message.slice(0, 300)}`, phase: [...state.phases].pop() ?? 'manifest' });
    return 1;
  }

  // a change that changed nothing (it needs the Spec page) is a finished change
  if (a.mode === 'change' && state.lastWriteSeq === -1) return 0;
  if (passed()) {
    // the screens plan follows the app: a page a change added is in the next build's plan
    const now = screensFromManifest(readJson(manifest), readScreens(root, a.slug));
    if (now && a.mode !== 'review') writeScreens(root, a.slug, now);
    const q = state.lastQuality ?? quality(root, a.slug, brief, { frozen: a.frozen, look: !!specLook });
    if (!q.ok) emit({ type: 'note', text: `Built, but short of the quality bar: ${q.missing.slice(0, 3).join('; ')}` });
    return 0;
  }
  const why = resultSubtype === 'error_max_turns' ? `It used all ${a.maxTurns} turns`
    : resultSubtype === 'error_max_budget_usd' ? `It reached the $${a.maxCost} budget`
    : 'It stopped before the gates passed';
  emit({ type: 'error', message: `${why}: ${!state.lastCheck?.ok ? 'app:check still has errors' : 'the app didn’t generate and seed'}.`, phase: [...state.phases].pop() ?? 'manifest' });
  return 2;
}

main().then((code) => process.exit(code), (e) => { log((e as Error).stack ?? String(e)); process.exit(1); });
