/**
 * STUDIO page writers — the Build of an approved spec that has its look: every page of the screens plan
 * (specs/<slug>/screens.json, approved in the Spec stage) written by Opus writers at the same time, each piece
 * (a page, a shared view, an area's header and footer, the 404 page) checked by the generator in-process the
 * moment it lands (checker.ts). What it refuses with one right answer is repaired in code (autofix.ts); the rest
 * by short Sonnet sessions (medium effort; Opus for a last try) in parallel while the writers go on. A piece still
 * failing after its fixes stops the build at once. Then the manifest is assembled and the app generated with
 * `app:gen` — no seed: the Spec stage loaded the demo data into the app's database.
 *
 *   bun studio/builder/src/pages-run.ts --job <id> --slug <slug> --brief <file> --dir <jobDir>
 *        --web-port <n> --api-port <n> [--max-cost 12]
 *
 * stdout: NDJSON JobEvents (never a `session`: these sessions are never resumed). Exit 0 = generated;
 * 2 = a piece still failing after its fixes, or the cost limit; 1 = a crash or bad input.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { briefSchema, sketchOf, type Brief, type LaneState, type PageState, type RawEntity, type RawRole, type ScreenPage, type ScreensPlan } from 'studio-shared';
import { DesignSchema, EntitySchema, FrontendSchema, PageSchema } from '../../../tools/modctl/src/app/schema.ts';
import { abort, costStopped, def, doneTool, parseJson, reply, run, setMaxCost, zodWhy, type Agent, type AnyTool } from './agent.ts';
import { authProblem } from './auth.ts';
import { normalizePhotos, repair } from './autofix.ts';
import { Checker, pointer, STUB, stubPage, type Manifest, type Owner, type Verdict } from './checker.ts';
import { catalogCounts, compactEntities, compactWorkflows, readJson, roleWords, specOnDisk } from './context.ts';
import { emit, log } from './events.ts';
import { cli } from './generator.ts';
import { designTokens, pageTitle } from './live-pages.ts';
import { pagesPack } from './pack.ts';
import { partialJson } from './partial-json.ts';
import { quality } from './quality.ts';
import { adminAccess, planManifest, readScreens, screensAgent, screensFromManifest, screensTask, writeScreens } from './screens.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.cwd();
const WRITER = 'claude-opus-5-5'; // the user chose Opus 5.5 for the pages: the part people see
const FIXER = 'claude-sonnet-5-5'; // and Sonnet 5.5 at medium effort for the checker's findings, in parallel
const WRITERS = 8; // at once: most apps' pages in one wave, about three pages a writer
const FIXERS = 3;
/** The pages people judge an app by: written at medium effort; the routine ones (lists, forms, settings) at low. */
const CAREFUL = new Set(['home', 'dashboard', 'record']);
const prompt = (name: string) => readFileSync(path.join(HERE, '..', 'prompt', name), 'utf8').replace(/^<!--.*?-->\n/, '');

/* ---------- arguments ---------- */

type Args = { job: string; slug: string; brief: string; dir: string; webPort: number; apiPort: number; maxCost: number; mode: 'build' | 'change'; feedback?: string };

function fail(message: string, code = 1): never {
  log(`✗ ${message}`);
  emit({ type: 'error', message, phase: 'manifest' });
  process.exit(code);
}

function parseArgs(argv: string[]): Args {
  const get = (k: string) => {
    const i = argv.indexOf(`--${k}`);
    return i !== -1 ? argv[i + 1] : undefined;
  };
  const need = (k: string) => get(k) ?? fail(`missing --${k}`);
  const a: Args = {
    job: need('job'), slug: need('slug'), brief: need('brief'), dir: need('dir'),
    webPort: Number(need('web-port')), apiPort: Number(need('api-port')), maxCost: Number(get('max-cost') ?? 12),
    mode: get('mode') === 'change' ? 'change' : 'build', feedback: get('feedback'),
  };
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(a.slug)) fail(`--slug must be lowercase letters, digits and dashes (got ${a.slug})`);
  if (a.mode === 'change' && !a.feedback) fail('--mode change needs --feedback <file> (the person\'s message)');
  return a;
}

/* ---------- the pieces of the frontend, as they land ---------- */

type Kind = 'page' | 'view' | 'chrome' | 'notFound';
type Piece = {
  key: string;
  kind: Kind;
  name: string;
  json: unknown;
  /** The writer who wrote it (or the fixer who last put it). */
  by: string;
  /** zod's objections to a page on its own: it is checked as a stub until they are fixed. */
  zod: string[];
  errors: string[];
  state: PageState;
  attempts: number;
  fixing: boolean;
  /** Rounds of repairs made in code on this version of the piece (autofix.ts), so they can't go round forever. */
  repaired?: number;
};

let plan: ScreensPlan;
let manifest: Manifest;
let brief: Brief;
let checker: Checker;
const pieces = new Map<string, Piece>();
const styles = new Map<string, string>(); // named styles a writer added
let pageWidths: Record<string, string> | null = null; // design.page, when the look had none
const labelsAdded: Record<string, Record<string, unknown>> = {};
const patches = new Map<string, Record<string, unknown>>(); // model → ui/detail additions
/** What each writer should hear about its pages that a fixer had to repair. */
const notes = new Map<string, string[]>();
let last: Verdict = { ran: true, errors: [], warnings: [] };
let checks = 0;

const pieceKey = (kind: Kind, name: string) => `${kind}:${name}`;
/** The 404 page (frontend.notFound): one per app, set with the public site's header and footer, fixed on its own. */
const NF = pieceKey('notFound', '404');
const pageOf = (id: string) => plan.pages.find((p) => p.id === id);

/** A piece in words, for the lanes, the writers' notes and the stop message. */
function labelOf(p: Piece): string {
  if (p.kind === 'page') return pageTitle(pageOf(p.name)?.title, p.name);
  if (p.kind === 'view') return `view ${p.name}`;
  if (p.kind === 'chrome') return `${areaName(p.name)} header and footer`;
  return '404 page';
}

/** The look's design with what writers added: named styles and, when it had none, page widths. */
function design() {
  const d = (manifest.frontend?.design ?? {}) as Record<string, unknown>;
  return {
    ...d,
    ...(styles.size ? { styles: { ...((d.styles as Record<string, string>) ?? {}), ...Object.fromEntries(styles) } } : {}),
    ...(pageWidths && !d.page ? { page: pageWidths } : {}),
  };
}

/** A record's keys with the writers' additions: more list columns, form and search fields, filters, includes. */
function patched(e: RawEntity): RawEntity {
  const p = patches.get(e.model);
  if (!p) return e;
  const ui = { ...((e.ui as Record<string, unknown>) ?? {}) };
  for (const k of ['list', 'form', 'search'] as const) {
    const add = (p.ui as Record<string, string[]> | undefined)?.[k];
    if (add?.length) ui[k] = [...new Set([...((ui[k] as string[]) ?? []), ...add])];
  }
  const filters = (p.ui as Record<string, unknown> | undefined)?.filters;
  if (filters) ui.filters = { ...((ui.filters as Record<string, unknown>) ?? {}), ...(filters as Record<string, unknown>) };
  const include = (p.detail as { include?: Record<string, string[]> } | undefined)?.include;
  const detail = include ? { include: { ...((e.detail as { include?: Record<string, string[]> })?.include ?? {}), ...include } } : e.detail;
  return { ...e, ui, ...(detail ? { detail } : {}) };
}

/**
 * A change starts from the app as it is (the manifest on disk): every piece is put back in its place, so what the
 * change doesn't touch stays exactly as it was. Null in a build.
 */
let current: Manifest | null = null;

/** The whole manifest as it stands: the look, the plan's shell, every piece that passed zod, stubs for the rest. */
function assemble(): Manifest {
  if (current) return applyOnto(current);
  const pages = plan.pages.map((p) => {
    const piece = pieces.get(pieceKey('page', p.id));
    return piece && !piece.zod.length ? piece.json : undefined;
  });
  const fe = manifest.frontend ?? {};
  const base = {
    ...manifest,
    frontend: { theme: fe.theme, brand: fe.brand, design: design(), ...(fe.text ? { text: fe.text } : {}) },
  };
  const m = planManifest(base, plan, users(), undefined);
  m.frontend.pages = m.frontend.pages.map((stub: unknown, i: number) => pages[i] ?? stub);
  m.backend.entities = (m.backend.entities as RawEntity[]).map(patched);
  const views = [...pieces.values()].filter((p) => p.kind === 'view');
  if (views.length) m.frontend.views = Object.fromEntries(views.map((v) => [v.name, v.json]));
  for (const c of [...pieces.values()].filter((p) => p.kind === 'chrome')) {
    m.frontend.surfaces = { ...m.frontend.surfaces, [c.name]: { ...m.frontend.surfaces[c.name], chrome: c.json } };
  }
  const nf = pieces.get(NF)?.json ?? fe.notFound;
  if (nf) m.frontend.notFound = nf;
  if (Object.keys(labelsAdded).length) {
    const labels = { ...(m.frontend.labels ?? {}) };
    for (const [k, v] of Object.entries(labelsAdded)) labels[k] = { ...(labels[k] ?? {}), ...v };
    m.frontend.labels = labels;
  }
  return m;
}

/** A change's manifest: the app as it was, each piece in its place, the styles, labels and record keys it added. */
function applyOnto(base: Manifest): Manifest {
  const m = structuredClone(base);
  const fe = m.frontend;
  for (const p of pieces.values()) {
    if (p.kind === 'page') {
      const i = (fe.pages as { id: string }[]).findIndex((x) => x.id === p.name);
      if (i >= 0 && !p.zod.length) fe.pages[i] = p.json;
    } else if (p.kind === 'view') fe.views = { ...(fe.views ?? {}), [p.name]: p.json };
    else if (p.kind === 'chrome') fe.surfaces = { ...fe.surfaces, [p.name]: { ...fe.surfaces[p.name], chrome: p.json } };
    else fe.notFound = p.json;
  }
  fe.design = design();
  if (Object.keys(labelsAdded).length) {
    const labels = { ...(fe.labels ?? {}) };
    for (const [k, v] of Object.entries(labelsAdded)) labels[k] = { ...(labels[k] ?? {}), ...v };
    fe.labels = labels;
  }
  m.backend.entities = (m.backend.entities as RawEntity[]).map(patched);
  return m;
}

let seeded: ReturnType<typeof specOnDisk>['users'] = [];
const users = () => seeded;

/* ---------- events ---------- */

const ctx = () => ({ design: design() as { styles?: Record<string, string> }, views: Object.fromEntries([...pieces.values()].filter((p) => p.kind === 'view').map((v) => [v.name, v.json])) });

function announce(p: Piece) {
  if (p.kind !== 'page') return;
  const planned = pageOf(p.name);
  const page = p.json as Record<string, unknown>;
  emit({
    type: 'build.page', op: 'put', id: p.name, title: pageTitle(page.title ?? planned?.title, p.name), path: planned?.path, surface: planned?.surface,
    ...(planned?.roles ? { roles: planned.roles } : {}), kind: Array.isArray(page.view) ? 'view' : 'blocks',
    sketch: sketchOf(page, ctx()), state: p.state, by: p.by, ...(p.errors.length ? { errors: p.errors.length } : {}),
  });
}

type Lane = { id: string; label: string; model: string; state: LaneState; text?: string };
const lanes = new Map<string, Lane>();
function lane(id: string, patch: Partial<Lane>) {
  const next = { ...(lanes.get(id) ?? { id, label: id, model: '', state: 'waiting' as LaneState }), ...patch };
  const prev = lanes.get(id);
  lanes.set(id, next);
  if (prev && prev.state === next.state && prev.text === next.text && prev.label === next.label) return;
  emit({ type: 'build.agent', ...next });
}

function checkerLane() {
  const all = [...pieces.values()].filter((p) => p.kind === 'page');
  const ready = all.filter((p) => p.state === 'ready').length;
  const fixing = all.filter((p) => p.state === 'fixing').length;
  lane('checker', { label: 'Checker', model: 'The generator', state: all.length < plan.pages.length || fixing ? 'working' : 'done', text: `${checks} checks · ${ready} of ${plan.pages.length} pages ready${fixing ? ` · ${fixing} being fixed` : ''}` });
}

/* ---------- the check ---------- */

/**
 * The piece an error belongs to (page, view, chrome, the 404 page), or the plan's shell / the rest. An error goes
 * only to a piece whose JSON holds it: a fixer is shown that piece alone, and can change nothing else.
 */
function keyOf(o: Owner): string | null {
  if (o.kind === 'page') return pieces.has(pieceKey('page', o.id)) ? pieceKey('page', o.id) : null;
  if (o.kind === 'view') return pieceKey('view', o.name);
  if (o.kind === 'chrome') return pieceKey('chrome', o.surface);
  if (o.kind === 'notFound') return pieces.has(NF) ? NF : null;
  return null;
}

/** The builder's own rules for a piece, beyond the generator's: checked with them, the moment the piece lands. */
function rules(p: Piece): string[] {
  if (p.kind === 'page' && p.name === plan.auth.signInPage && !JSON.stringify(p.json).replace(/\s/g, '').includes('"auth":"signIn"')) {
    return [`pages/${p.name}: the sign-in page must be a view (layout "auth") with { "el": "form", "action": { "auth": "signIn" } }`];
  }
  return [];
}

/**
 * Checks everything written so far (the generator's check and the builder's rules) and sorts the findings to
 * their pieces: a clean piece is ready; a piece with problems is repaired in code where it can be (and checked
 * again), else goes to a fixer (unless one is on it). Errors no piece owns stay in `last` for the end.
 */
function checkAll(): Verdict {
  const v = checker.check(assemble());
  checks++;
  const found = new Map<string, string[]>();
  for (const e of v.errors) {
    const k = keyOf(e.owner);
    if (k) found.set(k, [...(found.get(k) ?? []), `${pointer(e.where)}: ${e.message}`]);
  }
  let repaired = false;
  for (const p of pieces.values()) {
    const errors = p.zod.length ? p.zod : [...new Set([...(found.get(p.key) ?? []), ...rules(p)])];
    const was = p.state;
    p.errors = errors;
    if (p.fixing || p.state === 'failed') continue;
    if (errors.length && was !== 'fixing') {
      // what the writers get wrong, for the benchmark (bench.ts counts these lines by kind)
      for (const e of errors) log(`checker ${p.key}: ${e}`);
      if (autofix(p, errors)) {
        repaired = true;
        continue;
      }
    }
    if (errors.length) {
      p.state = 'fixing';
      if (was !== 'fixing') {
        tell(p, errors[0]);
        queueFix(p);
      }
    } else {
      p.state = 'ready';
    }
    if (p.state !== was) announce(p);
  }
  if (repaired) return checkAll();
  last = v;
  checkerLane();
  return v;
}

/**
 * A piece's errors repaired in code where each has one right answer (autofix.ts): the repaired piece takes its
 * place, to be checked again, and its writer hears what was repaired. False when nothing could be.
 */
function autofix(p: Piece, errors: string[]): boolean {
  if ((p.repaired ?? 0) >= 3) return false;
  const r = repair(p.json, errors, rootOf(p.kind));
  if (!r.fixed.length) return false;
  const next: Piece = { ...p, json: r.json, zod: [], errors: [], state: 'checking', repaired: (p.repaired ?? 0) + 1 };
  if (p.kind === 'page') {
    const z = PageSchema.safeParse(r.json);
    if (!z.success) next.zod = zodOfPage(p.name, r.json, z.error.issues);
  }
  pieces.set(p.key, next);
  for (const f of r.fixed) log(`autofix ${p.key}: ${f}`);
  told(p, r.fixed);
  return true;
}

/** How many steps of a checker pointer name the piece itself (pages/<id>, views/<name>, surfaces/<s>/chrome, notFound). */
const rootOf = (kind: Kind) => (kind === 'chrome' ? 3 : kind === 'notFound' ? 1 : 2);

/** A writer hears about a mistake in its page once, so it doesn't repeat it. */
function tell(p: Piece, error: string) {
  const writer = p.by.startsWith('fixer') ? null : p.by;
  if (!writer) return;
  const line = `${labelOf(p)}: ${error.slice(0, 220)} — a fixer is repairing it; don't repeat this`;
  notes.set(writer, [...(notes.get(writer) ?? []), line].slice(-6));
}

/** A writer hears what was repaired in its piece in code, so it doesn't make the same mistake again. */
function told(p: Piece, fixes: string[]) {
  const writer = p.by.startsWith('fixer') ? null : p.by;
  if (!writer || !fixes.length) return;
  const lines = fixes.map((f) => `${labelOf(p)}: ${f.slice(0, 200)} (repaired for you — don't repeat it)`);
  notes.set(writer, [...(notes.get(writer) ?? []), ...lines].slice(-6));
}

const drainNotes = (writer: string) => {
  const n = notes.get(writer) ?? [];
  notes.delete(writer);
  return n;
};

/* ---------- accepting pieces ---------- */

/**
 * A page from a writer or a fixer: refused only when it can't be used; otherwise kept and checked at once. What zod
 * refuses with one right answer (a key an element doesn't have) is repaired in code first; `fixed` says what.
 */
function acceptPage(raw: unknown, by: string, allowed: (id: string) => boolean): { ok: false; why: string } | { ok: true; piece: Piece; fixed: string[] } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, why: 'a page is a JSON object' };
  const page = structuredClone(raw) as Record<string, unknown>;
  const id = String(page.id ?? '');
  const planned = pageOf(id);
  if (!planned) return { ok: false, why: `there is no page "${id}" in the plan` };
  if (!allowed(id)) return { ok: false, why: `"${id}" is not yours to write` };
  if (page.surface !== planned.surface || page.path !== planned.path) {
    return { ok: false, why: `"${id}" lives in the area "${planned.surface}" at "${planned.path}" (the plan is fixed)` };
  }
  const key = pieceKey('page', id);
  const fixed = normalizePhotos(page);
  const r = PageSchema.safeParse(page);
  let json: unknown = page;
  let zod = r.success ? [] : zodOfPage(id, page, r.error.issues);
  if (zod.length) {
    for (const e of zod) log(`checker ${key}: ${e}`);
    const fix = repair(page, zod, 2);
    if (fix.fixed.length) {
      const again = PageSchema.safeParse(fix.json);
      json = fix.json;
      fixed.push(...fix.fixed);
      zod = again.success ? [] : zodOfPage(id, fix.json, again.error.issues);
    }
  }
  for (const f of fixed) log(`autofix ${key}: ${f}`);
  const prev = pieces.get(key);
  const piece: Piece = {
    key, kind: 'page', name: id, json, by, zod, errors: [], state: 'checking',
    attempts: prev?.attempts ?? 0, fixing: prev?.fixing ?? false, repaired: fixed.length ? 1 : 0,
  };
  pieces.set(key, piece);
  return { ok: true, piece, fixed };
}

/**
 * A view fragment, an area's header and footer or the 404 page as zod takes it: photos normalized, and what zod
 * refuses with one right answer repaired in code. `zod` is what is still wrong, in the generator's own words.
 */
function screen(kind: 'view' | 'chrome' | 'notFound', name: string, raw: unknown): { json: unknown; zod: string[]; fixed: string[] } {
  const json = structuredClone(raw);
  const fixed = normalizePhotos(json);
  const parse = (j: unknown) => (kind === 'view' ? VIEWS.safeParse({ [name]: j }) : kind === 'chrome' ? SURFACES.safeParse({ [name]: { ...plan.surfaces[name], chrome: j } }) : NOT_FOUND.safeParse(j));
  const first = parse(json);
  if (first.success) return { json, zod: [], fixed };
  const words = zodOfPiece(kind, name, json);
  for (const e of words) log(`checker ${pieceKey(kind, kind === 'notFound' ? '404' : name)}: ${e}`);
  const r = repair(json, words, rootOf(kind));
  if (r.fixed.length && parse(r.json).success) {
    for (const f of r.fixed) log(`autofix ${pieceKey(kind, kind === 'notFound' ? '404' : name)}: ${f}`);
    return { json: r.json, zod: [], fixed: [...fixed, ...r.fixed] };
  }
  return { json, zod: words.length ? words : [zodWhy(first.error)], fixed: [] };
}

/** What the generator says about a view, chrome or 404 page that zod refuses: zod alone says "Invalid input". */
function zodOfPiece(kind: 'view' | 'chrome' | 'notFound', name: string, json: unknown): string[] {
  const m = assemble();
  m.frontend.pages = m.frontend.pages.map((p: { id: string }) => (pageOf(p.id) ? stubPage(pageOf(p.id)!) : p));
  if (kind === 'view') m.frontend.views = { ...(m.frontend.views ?? {}), [name]: json };
  else if (kind === 'chrome') m.frontend.surfaces = { ...m.frontend.surfaces, [name]: { ...m.frontend.surfaces[name], chrome: json } };
  else m.frontend.notFound = json;
  const mine = (o: Owner) => (kind === 'view' ? o.kind === 'view' && o.name === name : kind === 'chrome' ? o.kind === 'chrome' && o.surface === name : o.kind === 'notFound');
  return [...new Set(checker.check(m).errors.filter((e) => mine(e.owner)).map((e) => `${pointer(e.where)}: ${e.message}`))].slice(0, 8);
}

/**
 * What zod refuses in a page, in the generator's words: zod alone says only "Invalid input" for a node that
 * matches no kind of element, while the generator names the key or value that is wrong. So the page is checked
 * once more on its own — every other page a stub — and the generator's messages about it are kept.
 */
function zodOfPage(id: string, page: unknown, issues: { path: PropertyKey[]; message: string }[]): string[] {
  const m = assemble();
  m.frontend.pages = m.frontend.pages.map((p: { id: string }) => (p.id === id ? page : pageOf(p.id) ? stubPage(pageOf(p.id)!) : p));
  const own = checker.check(m).errors.filter((e) => e.owner.kind === 'page' && e.owner.id === id).map((e) => `${pointer(e.where)}: ${e.message}`);
  return own.length ? [...new Set(own)].slice(0, 8) : issues.slice(0, 6).map((i) => `pages/${id}/${i.path.map(String).join('/')}: ${i.message}`);
}

const VIEWS = FrontendSchema.shape.views;
const SURFACES = FrontendSchema.shape.surfaces;
const NOT_FOUND = FrontendSchema.shape.notFound;

/* ---------- the tools ---------- */

/** A writer's pages; `surface` "*" (a change) may set any area's header and footer. */
type Writer = { id: string; label: string; surface: string; pages: ScreenPage[]; chrome: boolean; done: boolean; effort: 'low' | 'medium'; summary?: string };

const OBJECT = z.record(z.string(), z.unknown());
const NODES = z.union([z.array(z.unknown()), OBJECT]);

/**
 * The writers' tools: the same names, descriptions and inputs for every writer, and for the Preview's page changes
 * (one cached prompt). Pieces go in as JSON objects, never as JSON in a string: no escaped quotes to pay for.
 */
function writerTools(w: Writer): AnyTool[] {
  const mine = new Set(w.pages.map((p) => p.id));
  const status = (extra: Record<string, unknown> = {}) => {
    const left = w.pages.filter((p) => !pieces.has(pieceKey('page', p.id))).map((p) => p.id);
    const n = drainNotes(w.id);
    // a change's pages all exist: it says when it is done
    const progress = w.surface === '*' ? {} : left.length ? { still_to_put: left } : { all_put: 'call done' };
    return reply({ ok: true, ...extra, ...(n.length ? { checker: n } : {}), ...progress });
  };
  return [
    def(tool('put_page', 'Put one whole page (FORMAT §4.3, a view or blocks): the page object itself. The checker reviews it at once; what it refuses is repaired in code or by a fixer, and the reply carries its notes on your pages.', { page: OBJECT }, async ({ page }) => {
      const a = acceptPage(page, w.id, (id) => mine.has(id));
      if (!a.ok) return reply(`Refused: ${a.why}.`, true);
      lane(w.id, { text: `Put ${pageTitle((page as { title?: unknown }).title, a.piece.name)}` });
      announce(a.piece);
      checkAll();
      const now = pieces.get(a.piece.key)!;
      return status({
        this_page: now.errors.length ? `the checker found ${now.errors.length} problem(s), e.g. ${now.errors[0].slice(0, 200)} — a fixer is on it` : 'passes the checker',
        ...(a.fixed.length ? { repaired_for_you: a.fixed } : {}),
      });
    })),
    def(tool('get_page', 'The JSON of a page as it is now: one another writer put (to match its patterns), or one to change. A page not written yet says so.', { id: z.string() }, async ({ id }) => {
      if (!pageOf(id)) return reply(`There is no page "${id}" in the plan.`, true);
      const p = pieces.get(pieceKey('page', id));
      return p ? reply(p.json) : reply(`"${id}" is not written yet.`);
    })),
    def(tool('put_view', 'Put a named view fragment (FORMAT §4.9 "use") that several of your pages share: its name and the fragment itself (a list of nodes, or { params, children }).', { name: z.string(), view: NODES }, async ({ name, view }) => {
      const key = pieceKey('view', name);
      const prev = pieces.get(key);
      if (prev && prev.by !== w.id && !prev.by.startsWith('fixer')) return reply(`Refused: another writer has a view "${name}" — use it as it is, or give yours another name.`, true);
      const s = screen('view', name, view);
      if (s.zod.length) return reply(`Refused: ${s.zod.slice(0, 4).join('; ')}. Fix it and put it again.`, true);
      pieces.set(key, { key, kind: 'view', name, json: s.json, by: w.id, zod: [], errors: [], state: 'checking', attempts: prev?.attempts ?? 0, fixing: false });
      checkAll();
      return status(s.fixed.length ? { repaired_for_you: s.fixed } : {});
    })),
    def(tool('set_chrome', 'Set the header and footer of an area (FORMAT §4.1 "chrome": { class?, main?, header?, footer? }), and on the public site optionally the 404 page (not_found: a list of view nodes).', { surface: z.string(), chrome: OBJECT, not_found: z.array(z.unknown()).optional() }, async ({ surface, chrome, not_found }) => {
      if (!plan.surfaces[surface]) return reply(`Refused: there is no area "${surface}".`, true);
      if (!w.chrome || (w.surface !== '*' && w.surface !== surface)) return reply(`Refused: the header and footer of "${surface}" are another writer's.`, true);
      const s = screen('chrome', surface, chrome);
      if (s.zod.length) return reply(`Refused: ${s.zod.slice(0, 4).join('; ')}. Fix it and set it again.`, true);
      const nf = not_found === undefined ? null : screen('notFound', '404', not_found);
      if (nf?.zod.length) return reply(`Refused: the 404 page — ${nf.zod.slice(0, 4).join('; ')}.`, true);
      const key = pieceKey('chrome', surface);
      pieces.set(key, { key, kind: 'chrome', name: surface, json: s.json, by: w.id, zod: [], errors: [], state: 'checking', attempts: pieces.get(key)?.attempts ?? 0, fixing: false });
      if (nf) {
        // its own piece: a fixer of the 404 page is shown it, and the header and footer stay the writer's
        const prev = pieces.get(NF);
        pieces.set(NF, { key: NF, kind: 'notFound', name: '404', json: nf.json, by: w.id, zod: [], errors: [], state: 'checking', attempts: prev?.attempts ?? 0, fixing: prev?.fixing ?? false });
      }
      checkAll();
      const fixed = [...s.fixed, ...(nf?.fixed ?? [])];
      return status(fixed.length ? { repaired_for_you: fixed } : {});
    })),
    def(tool('put_style', 'Add a named style to the look (design.styles, used as "@name"): a camelCase name and its classes. An existing style is never changed. Page widths (design.page) may be set once, as name "page" with { "wide": "…", "narrow": "…" } JSON.', { name: z.string(), classes: z.string() }, async ({ name, classes }) => {
      if (name === 'page') {
        const p = parseJson(classes);
        const r = p.ok ? DesignSchema.shape.page.safeParse(p.value) : null;
        if (!p.ok || !r?.success) return reply('Refused: page widths are { "wide": "<classes>", "narrow": "<classes>" }.', true);
        if (manifest.frontend?.design?.page || pageWidths) return reply('Refused: the page widths are already set.', true);
        pageWidths = p.value as Record<string, string>;
      } else {
        const r = DesignSchema.shape.styles.safeParse({ [name]: classes });
        if (!r.success) return reply(`Refused: ${zodWhy(r.error)}.`, true);
        if (manifest.frontend?.design?.styles?.[name] || styles.has(name)) return reply(`Refused: "@${name}" already exists — use it, or add yours under another name.`, true);
        styles.set(name, classes);
      }
      const v = checkAll();
      const mineErr = v.errors.filter((e) => e.owner.kind === 'style' && e.owner.name === name);
      if (mineErr.length) {
        if (name === 'page') pageWidths = null;
        else styles.delete(name);
        checkAll();
        return reply(`Refused: ${mineErr.map((e) => e.message).join('; ')}`, true);
      }
      return status();
    })),
    def(tool('put_label', 'Add labels (FORMAT §4.6): an object with any of "fields" ({ "Entity.field": "Label" }), "icons" or "formats". A label that exists is never changed.', { labels: OBJECT }, async ({ labels }) => {
      const add = labels as Record<string, Record<string, unknown>>;
      if (!add || typeof add !== 'object' || Object.keys(add).some((k) => !['fields', 'icons', 'formats'].includes(k))) return reply('Refused: only "fields", "icons" and "formats" can be added.', true);
      const r = FrontendSchema.shape.labels.safeParse(add);
      if (!r.success) return reply(`Refused: ${zodWhy(r.error)}.`, true);
      const before = structuredClone(labelsAdded);
      for (const [k, v] of Object.entries(add)) {
        const have = { ...((plan.labels as Record<string, Record<string, unknown>> | undefined)?.[k] ?? {}), ...(labelsAdded[k] ?? {}) };
        labelsAdded[k] = { ...(labelsAdded[k] ?? {}), ...Object.fromEntries(Object.entries(v).filter(([x]) => !(x in have))) };
      }
      const v = checkAll();
      const wrong = v.errors.filter((e) => e.owner.kind === 'shell' && e.owner.key === 'labels');
      if (wrong.length) {
        for (const k of Object.keys(labelsAdded)) delete labelsAdded[k];
        Object.assign(labelsAdded, before);
        checkAll();
        return reply(`Refused: ${wrong.slice(0, 3).map((e) => `${pointer(e.where)}: ${e.message}`).join('; ')}`, true);
      }
      return status();
    })),
    def(tool('patch_entity', 'Add to a record\'s keys (FORMAT §3.3): an object with "ui" ({ list?, form?, search?, filters? } — added to what it has) and/or "detail" ({ include }). Access (api) and what is public are fixed.', { model: z.string(), patch: OBJECT }, async ({ model, patch: raw }) => {
      const e = (manifest.backend?.entities as RawEntity[]).find((x) => x.model === model);
      if (!e) return reply(`Refused: there is no record "${model}".`, true);
      const patch = raw as Record<string, Record<string, unknown>>;
      if (!patch || typeof patch !== 'object' || Object.keys(patch).some((k) => !['ui', 'detail'].includes(k))) return reply('Refused: only "ui" and "detail" can be added to.', true);
      if (patch.ui && Object.keys(patch.ui).some((k) => !['list', 'form', 'search', 'filters'].includes(k))) return reply('Refused: ui.public, ui.publicKey and ui.dateField are fixed by the plan.', true);
      const shape = z.strictObject({ ui: EntitySchema.shape.ui, detail: EntitySchema.shape.detail }).partial().safeParse(patch);
      if (!shape.success) return reply(`Refused: ${zodWhy(shape.error)}.`, true);
      const before = patches.get(model);
      const merged = { ui: { ...((before?.ui as object) ?? {}) }, detail: before?.detail } as Record<string, Record<string, unknown> | undefined>;
      for (const [k, v] of Object.entries(patch.ui ?? {})) {
        const was = merged.ui![k];
        merged.ui![k] = Array.isArray(v) ? [...new Set([...((was as string[]) ?? []), ...v])] : { ...((was as object) ?? {}), ...(v as object) };
      }
      if (patch.detail) merged.detail = { include: { ...((before?.detail as { include?: object })?.include ?? {}), ...((patch.detail as { include?: object }).include ?? {}) } };
      patches.set(model, merged as Record<string, unknown>);
      const v = checkAll();
      const wrong = v.errors.filter((x) => x.owner.kind === 'entity' && x.owner.model === model);
      if (wrong.length) {
        if (before) patches.set(model, before);
        else patches.delete(model);
        checkAll();
        return reply(`Refused: ${wrong.slice(0, 4).map((x) => `${pointer(x.where)}: ${x.message}`).join('; ')}`, true);
      }
      return status();
    })),
    doneTool((summary) => { w.done = true; w.summary = summary; }),
  ];
}

/* ---------- fixers ---------- */

// by piece key: a piece put again is a new object in `pieces`, so the queue never holds a stale one
const fixQueue: string[] = [];
const fixRuns = new Set<Promise<void>>();
let fixers = 0;
let fixSystem = { sonnet: '', opus: '' };

function queueFix(p: Piece) {
  if (!fixQueue.includes(p.key)) fixQueue.push(p.key);
  pumpFixers();
}

/** Why the build stopped early: a piece still failing after its fixes. */
let stopWhy: string | null = null;

/** A piece out of fixes means the app can't be generated: stop every writer and fixer now, not after the rest. */
function stopBuild(why: string) {
  if (stopWhy) return;
  stopWhy = why;
  log(`✗ ${why} — stopping the build`);
  abort.abort();
}

/** The first fixer's request writes the fixers' prompt cache: the others start once it streams, and read it. */
let fixWarmed = false;
const fixWarm = () => {
  if (fixWarmed) return;
  fixWarmed = true;
  pumpFixers();
};

function pumpFixers() {
  while (!abort.signal.aborted && fixers < (fixWarmed ? FIXERS : 1) && fixQueue.length) {
    const key = fixQueue.shift()!;
    const p = pieces.get(key);
    if (!p || p.fixing || p.state !== 'fixing') continue;
    fixers++;
    p.fixing = true;
    p.attempts++;
    const runOne: Promise<void> = fixPiece(p)
      .catch((e) => { log(`fixer for ${key}: ${(e as Error).message}`); })
      .finally(() => {
        fixers--;
        fixRuns.delete(runOne);
        fixWarmed = true; // even if it never streamed, the rest may go
        const cur = pieces.get(key)!;
        cur.fixing = false;
        if (costStopped() || abort.signal.aborted) return;
        if (!cur.errors.length) {
          cur.state = 'ready';
        } else if (cur.attempts >= 3) {
          cur.state = 'failed';
          log(`${key} still fails after ${cur.attempts} fixes: ${cur.errors.slice(0, 2).join(' · ')}`);
          stopBuild(`${labelOf(cur)} still fails after ${cur.attempts} fixes: ${cur.errors[0]}`);
        } else {
          cur.state = 'fixing';
          queueFix(cur);
        }
        announce(cur);
        fixerLane();
        checkerLane();
        pumpFixers();
      });
    fixRuns.add(runOne);
    fixerLane();
  }
}

function fixerLane() {
  const on = [...pieces.values()].filter((p) => p.fixing);
  lane('fixer', {
    label: 'Fixer', model: 'Sonnet 5.5', state: on.length ? 'working' : [...pieces.values()].some((p) => p.attempts) ? 'done' : 'waiting',
    text: on.length ? `Fixing ${on.map(labelOf).join(', ')}` : `${[...pieces.values()].filter((p) => p.attempts).length} pieces repaired`,
  });
}

/** One short session on one piece: Sonnet twice, then Opus once, all at medium effort. */
async function fixPiece(p: Piece) {
  const model = p.attempts <= 2 ? FIXER : WRITER;
  const by = `fixer:${p.attempts}`;
  announce({ ...p, by: model === FIXER ? 'Sonnet' : 'Opus' });
  // one tool for every kind of piece, so every fixer session reads the same cached prompt
  const put = def(tool('put_fixed', 'Put the piece back fixed, whole: the page, view fragment, header-and-footer object or 404 node list itself (not a string). The reply says whether the checker accepts it.', { piece: NODES }, async ({ piece }) => {
    if (p.kind === 'page') {
      const a = acceptPage(piece, by, (id) => id === p.name);
      if (!a.ok) return reply(`Refused: ${a.why}.`, true);
      a.piece.fixing = true;
      a.piece.attempts = p.attempts;
    } else {
      const s = screen(p.kind, p.name, piece);
      if (s.zod.length) return reply(`Not yet — ${s.zod.slice(0, 4).join('; ')}.`, true);
      pieces.set(p.key, { ...pieces.get(p.key)!, json: s.json, by, zod: [], errors: [], fixing: true });
    }
    checkAll();
    const now = pieces.get(p.key)!;
    return now.errors.length
      ? reply(`Not yet — the checker still finds:\n${now.errors.slice(0, 8).map((x) => `- ${x}`).join('\n')}\nFix them and put it again.`, true)
      : reply('ok — the checker accepts it. Call done.');
  }));
  const agent: Agent = {
    name: 'fixer', model, effort: 'medium', maxTurns: 8,
    system: model === FIXER ? fixSystem.sonnet : fixSystem.opus,
    tools: [put, doneTool(() => {})],
    ...(fixWarmed ? {} : { onStart: fixWarm }),
  };
  const what = p.kind === 'page' ? `the page "${p.name}"` : p.kind === 'view' ? `the view fragment "${p.name}"` : p.kind === 'chrome' ? `the header and footer of the "${p.name}" area` : 'the 404 page (a list of view nodes)';
  await run(agent, [
    `Fix ${what}. The checker's errors:`,
    p.errors.map((x) => `- ${x}`).join('\n'),
    `${what[0].toUpperCase()}${what.slice(1)} as it is now:`,
    `\`\`\`json\n${JSON.stringify(p.json)}\n\`\`\``,
    'Put it back fixed with put_fixed, then call done.',
  ].join('\n\n'), `fix-${p.key}-${p.attempts}`);
}

/* ---------- writers ---------- */

/**
 * The plan's pages in groups that all start at once — at most WRITERS of them, about three pages each, shared out
 * to the areas by their number of pages — so the slowest writer is short. In each area the pages people judge an
 * app by (CAREFUL) come first, so a group is mostly careful (medium effort) or routine (low effort); the first group
 * of an area also writes its header and footer, at medium.
 */
function groupsOf(pl: ScreensPlan): Writer[] {
  const out: Writer[] = [];
  const surfaces = [...new Set(pl.pages.map((p) => p.surface))];
  const target = Math.min(WRITERS, Math.max(1, Math.ceil(pl.pages.length / 3)));
  for (const s of surfaces) {
    const pages = pl.pages.filter((p) => p.surface === s);
    const sorted = [...pages.filter((p) => CAREFUL.has(p.kind)), ...pages.filter((p) => !CAREFUL.has(p.kind))];
    const n = Math.min(pages.length, Math.max(1, Math.round((target * pages.length) / pl.pages.length)));
    const size = Math.ceil(pages.length / n);
    for (let i = 0; i * size < sorted.length; i++) {
      const part = sorted.slice(i * size, (i + 1) * size);
      const careful = i === 0 || part.some((p) => CAREFUL.has(p.kind));
      out.push({ id: `w${out.length + 1}`, label: `${areaName(s)}${n > 1 ? ` ${i + 1}/${n}` : ''}`, surface: s, pages: part, chrome: i === 0, done: false, effort: careful ? 'medium' : 'low' });
    }
  }
  return out;
}

function areaName(s: string): string {
  const def = plan.surfaces[s];
  if (def?.access === 'public') return 'Public site';
  const words = s.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
  return def?.layout === 'console' ? `${words} console` : `${words} area`;
}

function writerTask(w: Writer): string {
  const lines = w.pages.map((p, i) => `${i + 1}. \`${p.id}\` — ${p.title} · ${p.path}${p.roles ? ` · roles ${p.roles}` : ''} · ${p.kind}${p.entity ? ` of ${p.entity}` : ''} — ${p.about}`);
  const chrome = w.chrome
    ? `\nYou also design the header and footer of the "${w.surface}" area: set them first with set_chrome (surface "${w.surface}"), following the navigation direction.${plan.surfaces[w.surface]?.access === 'public' ? ' Add the 404 page there too (not_found).' : ''}`
    : '';
  return `Your pages, in this order (area "${w.surface}"):\n${lines.join('\n')}\n${chrome}\nPut them now, two or three to a turn (several put_page calls in one message), then call done.`;
}

/** Each writer's page in hand, from its streamed put_page: the Build page shows it filling in. */
function draftOf(w: Writer) {
  const seen = new Set<string>();
  return (name: string, input: string) => {
    if (name !== 'put_page') return;
    const page = (partialJson(input) as { page?: Record<string, unknown> } | undefined)?.page;
    const id = typeof page?.id === 'string' ? page.id : null;
    if (!page || !id || !pageOf(id)) return;
    const title = pageTitle(page.title ?? pageOf(id)?.title, id);
    if (!seen.has(id) && !pieces.has(pieceKey('page', id))) {
      seen.add(id);
      emit({ type: 'build.page', op: 'put', id, title, path: pageOf(id)?.path, surface: pageOf(id)?.surface, ...(pageOf(id)?.roles ? { roles: pageOf(id)!.roles } : {}), sketch: [], state: 'writing', by: w.id });
      lane(w.id, { state: 'working', text: `Writing ${title}` });
      activity();
    }
    emit({ type: 'build.draft', page: id, title, writer: w.id, sketch: sketchOf(page, ctx()) });
  };
}

let lastActivity = '';
function activity() {
  const writing = [...lanes.values()].filter((l) => l.id.startsWith('w') && l.state === 'working' && l.text?.startsWith('Writing ')).map((l) => l.text!.slice(8));
  const text = writing.length > 1 ? `Writing ${writing.length} pages at once — ${writing.slice(0, 3).join(', ')}${writing.length > 3 ? '…' : ''}` : writing.length ? `Writing the ${writing[0]} page` : '';
  if (!text || text === lastActivity) return;
  lastActivity = text;
  emit({ type: 'activity', text });
}

async function write(w: Writer, system: string, onStart?: () => void) {
  lane(w.id, { label: w.label, model: 'Opus 5.5', state: 'working', text: `Starting on ${w.pages.length} page${w.pages.length === 1 ? '' : 's'}` });
  const agent: Agent = {
    name: `writer ${w.id.slice(1)}`, model: WRITER, effort: w.effort, maxTurns: w.pages.length * 2 + 8,
    // an hour: the Preview's page changes start from this same prompt (saved by main)
    cache: '1h',
    system, tools: writerTools(w), onDraft: draftOf(w), onStart,
  };
  try {
    await run(agent, writerTask(w), w.id);
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`${w.id}: ${(e as Error).message}`);
  }
  const left = w.pages.filter((p) => !pieces.has(pieceKey('page', p.id))).length;
  lane(w.id, { state: left ? 'failed' : 'done', text: left ? `${left} page${left === 1 ? '' : 's'} not written` : `${w.pages.length} page${w.pages.length === 1 ? '' : 's'} written` });
  activity();
}

/* ---------- the app's context, for every writer and fixer ---------- */

function appContext(spec: ReturnType<typeof specOnDisk>, look: { seed?: Record<string, string> | null; fromPerson?: boolean } | null): string {
  const d = (manifest.frontend?.design ?? {}) as Record<string, unknown>;
  const entities = (planManifest(manifest, plan, users()).backend.entities as RawEntity[]);
  const roles = (manifest.backend?.roles ?? []) as RawRole[];
  const presets = Object.fromEntries(Object.entries((d.elements ?? {}) as Record<string, Record<string, unknown>>).map(([k, v]) => [k, v?.variant ?? 'preset']));
  const seed = look?.seed ?? null;
  return [
    '# This app',
    `## The brief\n${JSON.stringify(brief)}`,
    `## Roles\n${JSON.stringify(roleWords(roles))}`,
    `## The plan: every page (id · area · path · title · roles · kind — what it is for)\n${plan.pages.map((p) => `- ${p.id} · ${p.surface} · ${p.path} · ${p.title}${p.roles ? ` · ${p.roles}` : ''} · ${p.kind}${p.entity ? ` of ${p.entity}` : ''} — ${p.about}`).join('\n')}`,
    `## Areas, navigation, menus, sign-in and labels (fixed by the plan)\n${JSON.stringify({ surfaces: plan.surfaces, navbar: plan.navbar, menus: plan.menus, auth: plan.auth, labels: plan.labels })}`,
    `## Records: fields, access and list/form keys\n${JSON.stringify(compactEntities(entities))}`,
    `## Workflows: states, moves (who may make each, and the inputs it takes), procedures\n${JSON.stringify(compactWorkflows(Object.values(spec.files)))}`,
    `## The look (approved: use it, never change it)\nTheme: ${JSON.stringify(manifest.frontend?.theme)} · brand: ${JSON.stringify(manifest.frontend?.brand)}\nNamed styles (use as "@name" in any class): ${JSON.stringify(d.styles ?? {})}\nElement presets (design.elements, by element → variant): ${JSON.stringify(presets)}${d.page ? `\nPage widths (design.page): ${JSON.stringify(d.page)}` : ''}`,
    `## Demo data (in the database already)\nSign-ins, one per role: ${spec.users.filter((u, i) => spec.users.findIndex((x) => x.role === u.role) === i).map((u) => `${u.role}: ${u.firstName} ${u.lastName} ${u.email}`).join(' · ')}\nRows: ${catalogCounts(spec.catalog)}`,
    seed ? `## Direction for the pages\n- Navigation: ${seed.navigation}\n- Sign-in page: ${seed.signIn}${look?.fromPerson ? '' : `\n- Character: ${seed.character}`}` : '',
  ].filter(Boolean).join('\n\n');
}

/* ---------- a change, from the Preview's side panel ---------- */

const ROUTER = 'claude-haiku-5-5'; // a cheap first read of the message: answer it here, or send it on
/** Exit code for "not a change the page writers make" (a new page, the menus, the look): the Builder makes it. */
const NOT_MINE = 3;

type Route = { route: 'answer' | 'pages' | 'spec' | 'other'; answer?: string; needs?: string };

/** The message read once, cheaply: a question answered from the plan, a data change sent to the Spec page, the rest on. */
async function routeOf(request: string, spec: ReturnType<typeof specOnDisk>): Promise<Route> {
  let got: Route | null = null;
  const agent: Agent = {
    name: 'router', model: ROUTER, effort: 'low', maxTurns: 3,
    system: prompt('change-route.md'),
    tools: [def(tool('route', 'Who handles the message: answer (with the answer), pages, spec (with the data change it needs) or other.', { route: z.enum(['answer', 'pages', 'spec', 'other']), answer: z.string().optional(), needs: z.string().optional() }, async (r) => {
      got = r;
      return reply('ok — stop here.');
    }))],
  };
  const entities = planManifest(manifest, plan, users()).backend.entities as RawEntity[];
  await run(agent, [
    `<app>\n${JSON.stringify({ name: brief.app.name, about: brief.app.oneLiner, roles: roleWords((manifest.backend?.roles ?? []) as RawRole[]) })}\n</app>`,
    `<pages>\n${plan.pages.map((p) => `- ${p.title} · ${areaName(p.surface)} · ${p.roles ?? 'everyone who may open the area'} · ${p.kind}${p.entity ? ` of ${p.entity}` : ''} — ${p.about}`).join('\n')}\n</pages>`,
    `<records>\n${JSON.stringify(compactEntities(entities))}\n</records>`,
    `<workflows>\n${JSON.stringify(compactWorkflows(Object.values(spec.files)))}\n</workflows>`,
    `<message>\n${request}\n</message>`,
    'Route this message with route, then stop.',
  ].join('\n\n'), 'route');
  return got ?? { route: 'other' };
}

/** What the change agent is told after the build's own prompt: the request, how to make it, the app as it is now. */
function changeTask(request: string): string {
  const d = design() as { styles?: Record<string, string> };
  const entities = (current?.backend?.entities ?? []) as RawEntity[];
  return [
    `The person is looking at the running app and asked for a change:\n\n"${request}"`,
    [
      '## How to make it',
      '- The app is built: every page in the plan exists, and every area\'s header and footer. Read what you change with get_page, then put it back whole with put_page — several in one message when the change touches more than one page. An area\'s header and footer: set_chrome.',
      '- Change only what the request needs: keep each page\'s id, area, path and roles, and everything the request doesn\'t touch, as it is.',
      '- The checker reviews each piece the moment you put it, as in the build.',
    ].join('\n'),
    `## The app as it is now (the notes above are from its build)\nNamed styles (use as "@name"): ${JSON.stringify(d.styles ?? {})}\nRecords: ${JSON.stringify(compactEntities(entities))}`,
    'Then call done with one or two short sentences for the person: what you changed and where to see it — never files, keys, commands or servers.',
  ].join('\n\n');
}

/** Every piece of the app as it is, ready, so a change's tools work on the real pages. */
function load(m: Manifest) {
  const fe = m.frontend ?? {};
  const piece = (kind: Kind, name: string, json: unknown): Piece => ({ key: pieceKey(kind, name), kind, name, json, by: 'change', zod: [], errors: [], state: 'ready', attempts: 0, fixing: false });
  for (const p of (fe.pages ?? []) as { id: string }[]) if (pageOf(p.id)) pieces.set(pieceKey('page', p.id), piece('page', p.id, p));
  for (const [name, v] of Object.entries((fe.views ?? {}) as Record<string, unknown>)) pieces.set(pieceKey('view', name), piece('view', name, v));
  for (const [s, def] of Object.entries((fe.surfaces ?? {}) as Record<string, { chrome?: unknown }>)) if (def?.chrome) pieces.set(pieceKey('chrome', s), piece('chrome', s, def.chrome));
  if (fe.notFound) pieces.set(NF, piece('notFound', '404', fe.notFound));
}

/**
 * A change to a running app that the page writers built: the message routed first (a question is answered, a
 * data change sent to the Spec page; a new page, the menus or the look go to the Builder: exit NOT_MINE), then
 * made by one Opus session with the writers' tools and the build's prompt byte for byte — its first request reads
 * the build's cache instead of writing its own — checked like the build, and generated without a seed.
 */
async function change(a: Args) {
  const request = readFileSync(a.feedback!, 'utf8').trim();
  const spec = specOnDisk(ROOT, a.slug);
  const found = readScreens(ROOT, a.slug);
  if (!found || !spec.manifest?.frontend?.design || !spec.manifest.frontend.pages?.length) process.exit(NOT_MINE);
  plan = found;
  manifest = spec.manifest;
  current = structuredClone(spec.manifest);
  seeded = spec.users;
  checker = new Checker(ROOT, a.slug, a.dir);

  emit({ type: 'phase', phase: 'manifest', label: 'Reading your message' });
  const route = await routeOf(request, spec);
  log(`route: ${route.route}${route.needs ? ` — ${route.needs}` : ''}`);
  if (route.route === 'answer' && route.answer) {
    emit({ type: 'reply', text: route.answer.replace(/[`*#]/g, '').slice(0, 600), unchanged: true });
    process.exit(0);
  }
  if (route.route === 'spec') {
    emit({ type: 'reply', text: 'This needs a change to the data model, which is made on the Spec page.', needsSpec: route.needs || request, unchanged: true });
    process.exit(0);
  }
  if (route.route !== 'pages') process.exit(NOT_MINE);

  load(current);
  // the app as built passes the checker; if it doesn't, its problems aren't this change's to fix
  const before = checker.check(assemble());
  if (!before.ran || before.errors.length) {
    log(`the app already has ${before.errors.length} checker error(s): ${before.errors.slice(0, 2).map((e) => e.message).join(' · ')} — the Builder makes this change`);
    process.exit(NOT_MINE);
  }
  emit({ type: 'phase', phase: 'manifest', label: 'Making your change' });
  emit({ type: 'activity', text: 'Making your change' });

  // the build's prompt, byte for byte (its cache is an hour's); an app built before it was kept gets it now
  const saved = path.join(ROOT, 'studio-data', 'prompts', `${a.slug}.writer.md`);
  let system = existsSync(saved) ? readFileSync(saved, 'utf8') : '';
  if (!system) {
    const look = readJson(path.join(spec.dir, 'look.json')) as { seed?: Record<string, string>; fromPerson?: boolean } | null;
    system = `${prompt('build-pages.md')}\n\n---\n\n${pagesPack(ROOT)}\n\n---\n\n${appContext(spec, look)}`;
    mkdirSync(path.dirname(saved), { recursive: true });
    writeFileSync(saved, system);
  }
  const rest = system.slice(system.indexOf('\n\n---\n\n') + 7);
  fixSystem = { sonnet: `${prompt('build-fix.md')}\n\n---\n\n${rest}`, opus: `${prompt('build-fix.md')}\n\n---\n\n${rest}` };

  const w: Writer = { id: 'change', label: 'Change', surface: '*', pages: plan.pages, chrome: true, done: false, effort: 'medium' };
  await run({ name: 'change', model: WRITER, effort: 'medium', cache: '1h', maxTurns: 24, system, tools: writerTools(w), onDraft: draftOf(w) }, changeTask(request), 'change');
  await settle();
  if (abort.signal.aborted) throw new Error(costStopped() ? `Stopped at the $${a.maxCost} cost limit` : 'Stopped');
  checkAll();
  const failed = [...pieces.values()].filter((p) => p.state === 'failed' || p.errors.length);
  if (failed.length || !last.ran) fail(`The checker still finds ${failed.length || 1} problem${failed.length === 1 ? '' : 's'}: ${failed.slice(0, 2).map((p) => `${p.key}: ${p.errors[0] ?? 'failed'}`).join(' · ').slice(0, 400) || 'the generator could not read the app'}`, 2);

  const m = assemble();
  const said = (w.summary ?? '').replace(/[`*#]/g, '').trim().slice(0, 600);
  if (JSON.stringify(m) === JSON.stringify(current)) {
    emit({ type: 'reply', text: said || 'Nothing needed changing.', unchanged: true });
    process.exit(0);
  }
  const file = path.join(ROOT, 'specs', a.slug, `${a.slug}.manifest.json`);
  writeFileSync(file, `${JSON.stringify(m, null, 2)}\n`);
  await cli(['app:fmt', a.slug]);
  const r = await cli(['app:check', a.slug, '--json']);
  const j = (() => { const i = r.out.indexOf('{'); try { return JSON.parse(r.out.slice(i)); } catch { return null; } })() as { errors?: { where: string; message: string }[] } | null;
  if (!j || j.errors?.length) fail(`app:check found ${j?.errors?.length ?? 'unreadable'} problem(s) in the changed app: ${(j?.errors ?? []).slice(0, 2).map((e) => e.message).join(' · ').slice(0, 300)}`, 2);
  emit({ type: 'activity', text: 'Updating the running app' });
  const gen = await cli(['app:gen', a.slug]);
  if (gen.code !== 0) fail(`The generator couldn't update the app: ${`${gen.out}\n${gen.err}`.trim().split('\n').slice(-2).join(' · ').slice(0, 300)}`, 2);
  const now = screensFromManifest(readJson(file), plan);
  if (now) writeScreens(ROOT, a.slug, now);
  emit({ type: 'reply', text: said || 'Done — the change is live.' });
  process.exit(0);
}

/* ---------- main ---------- */

async function main() {
  const a = parseArgs(process.argv.slice(2));
  setMaxCost(a.maxCost);
  const problem = authProblem();
  if (problem) fail(problem);
  try {
    brief = briefSchema.parse(JSON.parse(readFileSync(a.brief, 'utf8')));
  } catch (e) {
    return fail(`the brief at ${a.brief} isn't a valid Brief: ${(e as Error).message.slice(0, 200)}`);
  }
  if (a.mode === 'change') return change(a);
  const spec = specOnDisk(ROOT, a.slug);
  manifest = spec.manifest;
  seeded = spec.users;
  if (!manifest?.backend?.entities?.length) fail(`specs/${a.slug} has no approved data model`);
  if (!manifest.frontend?.design) fail(`specs/${a.slug} has no approved look`);
  const look = readJson(path.join(spec.dir, 'look.json')) as { seed?: Record<string, string>; summary?: string; fromPerson?: boolean } | null;
  checker = new Checker(ROOT, a.slug, a.dir);

  emit({ type: 'phase', phase: 'manifest', label: 'Writing the pages' });
  const direction = look?.fromPerson && brief.design.direction ? `the person's own — ${brief.design.direction.slice(0, 120)}` : look?.summary || 'chosen in the Spec stage';
  emit({ type: 'note', text: `Design direction: ${direction}` });
  emit({ type: 'build.design', design: designTokens(ROOT, manifest.frontend.design, manifest.frontend.theme) });
  const label = (k: string) => brief.roles.find((r) => r.key === k)?.label ?? k;
  emit({ type: 'build.plan', tables: manifest.backend.entities.length, workflows: Object.keys(spec.files).length, people: spec.users.length, screens: brief.screens.map((s) => ({ title: s.title, ...(s.roles.length ? { roles: s.roles.map(label).join(', ') } : {}) })) });

  // the plan approved with the spec; a spec from before the screens agent gets one now
  const found = readScreens(ROOT, a.slug);
  if (found) plan = adminAccess(found, manifest.backend.roles ?? []);
  else {
    lane('screens', { label: 'Screens agent', model: 'Sonnet 5.5', state: 'working', text: 'Planning every page and menu' });
    const got: { plan?: ScreensPlan } = {};
    const agent = screensAgent(ROOT, { brief, checker, base: () => manifest, users }, { onPlan: (p) => { got.plan = p; } });
    await run(agent, screensTask(brief, manifest.backend.roles ?? [], manifest.backend.entities, Object.values(spec.files), look?.seed?.navigation ?? 'a console with a grouped side menu for staff, and a top header for everyone else', manifest.backend.groups), 'screens');
    if (!got.plan) fail('The screens agent stopped before planning the pages', 2);
    plan = got.plan;
    writeScreens(ROOT, a.slug, plan);
    lane('screens', { state: 'done', text: `${plan.pages.length} pages planned` });
  }
  for (const p of plan.pages) emit({ type: 'build.page', op: 'put', id: p.id, title: p.title, path: p.path, surface: p.surface, ...(p.roles ? { roles: p.roles } : {}), sketch: [], state: 'planned' });
  checkerLane();
  lane('fixer', { label: 'Fixer', model: 'Sonnet 5.5', state: 'waiting', text: 'Repairs what the checker finds' });

  // one prompt for every writer, and one for every fixer: each is cached once and read by the rest
  const context = appContext(spec, look);
  const pack = pagesPack(ROOT);
  const writerSystem = `${prompt('build-pages.md')}\n\n---\n\n${pack}\n\n---\n\n${context}`;
  fixSystem = { sonnet: `${prompt('build-fix.md')}\n\n---\n\n${pack}\n\n---\n\n${context}`, opus: `${prompt('build-fix.md')}\n\n---\n\n${pack}\n\n---\n\n${context}` };
  log(`writer prompt: ${writerSystem.length.toLocaleString()} characters`);
  // the Preview's page changes start from this prompt, byte for byte, so their first request reads this cache
  const saved = path.join(ROOT, 'studio-data', 'prompts', `${a.slug}.writer.md`);
  mkdirSync(path.dirname(saved), { recursive: true });
  writeFileSync(saved, writerSystem);

  const writers = groupsOf(plan);
  for (const w of writers) lane(w.id, { label: w.label, model: 'Opus 5.5', state: 'waiting', text: `${w.pages.length} page${w.pages.length === 1 ? '' : 's'}` });
  // the first writer's request writes the prompt cache; the rest start once it streams, and read it
  let warm: () => void = () => {};
  const warmed = new Promise<void>((resolve) => { warm = resolve; setTimeout(resolve, 15_000); });
  const queue = [...writers];
  await Promise.all(Array.from({ length: Math.min(WRITERS, writers.length) }, async (_, slot) => {
    if (slot > 0) await warmed;
    for (let w = queue.shift(); w; w = queue.shift()) await write(w, writerSystem, slot === 0 ? warm : undefined);
  }));

  // pages a writer left: one more writer for all of them
  const left = plan.pages.filter((p) => !pieces.has(pieceKey('page', p.id)));
  if (left.length && !abort.signal.aborted) {
    const extra: Writer = { id: `w${writers.length + 1}`, label: 'The rest', surface: left[0].surface, pages: left, chrome: false, done: false, effort: 'medium' };
    await write(extra, writerSystem);
  }
  await settle();
  // a piece out of fixes, the cost limit or Stop: the build ends here, as it does when a writer is stopped
  if (abort.signal.aborted) throw new Error(costStopped() ? `Stopped at the $${a.maxCost} cost limit` : 'Stopped');

  // the end: every page written and accepted (the sign-in page a real sign-in: rules()), nothing left unowned
  const missing = plan.pages.filter((p) => !pieces.has(pieceKey('page', p.id)));
  if (missing.length) fail(`${missing.length} page${missing.length === 1 ? ' was' : 's were'} never written: ${missing.map((p) => p.id).join(', ')}`, 2);
  checkAll();
  const failed = [...pieces.values()].filter((p) => p.state === 'failed' || p.errors.length);
  const loose = last.errors.filter((e) => !keyOf(e.owner));
  if (failed.length || loose.length || !last.ran) {
    const why = [...failed.map((p) => `${p.key}: ${p.errors[0] ?? 'failed'}`), ...loose.map((e) => `${pointer(e.where)}: ${e.message}`)];
    fail(`The checker still finds ${why.length || 1} problem${why.length === 1 ? '' : 's'}: ${why.slice(0, 3).join(' · ').slice(0, 500) || 'the generator could not read the app'}`, 2);
  }
  await assembleAndGenerate(a);
}

/** Waits until no fixer runs and none is queued, or the build is stopped (no fixer starts then: the queue stays). */
async function settle() {
  while (!abort.signal.aborted && (fixRuns.size || fixQueue.length)) {
    await Promise.race([...fixRuns, new Promise((r) => setTimeout(r, 500))]);
    pumpFixers();
  }
}

/** The manifest on disk, formatted and checked by the real generator, then the app generated (no seed). */
async function assembleAndGenerate(a: Args) {
  const m = assemble();
  if (JSON.stringify(m.frontend.pages).includes(STUB)) fail('A page is still a placeholder', 2);
  const file = path.join(ROOT, 'specs', a.slug, `${a.slug}.manifest.json`);
  writeFileSync(file, `${JSON.stringify(m, null, 2)}\n`);
  emit({ type: 'file', path: `${a.slug}.manifest.json`, kind: 'manifest', bytes: Buffer.byteLength(JSON.stringify(m)) });
  await cli(['app:fmt', a.slug]);

  emit({ type: 'phase', phase: 'check', label: 'Checking the whole app' });
  const r = await cli(['app:check', a.slug, '--json']);
  const j = (() => { const i = r.out.indexOf('{'); try { return JSON.parse(r.out.slice(i)); } catch { return null; } })() as { errors?: { where: string; message: string }[]; warnings?: unknown[] } | null;
  const errors = j?.errors ?? [];
  emit({ type: 'gate', gate: 'check', ok: !!j && !errors.length, errors: j ? errors.length : 1, warnings: j?.warnings?.length ?? 0, ...(errors.length ? { detail: errors.slice(0, 3).map((e) => `${pointer(e.where)}: ${e.message}`).join(' · ').slice(0, 400) } : {}) });
  if (!j || errors.length) fail(`app:check found ${errors.length || 'unreadable'} problem${errors.length === 1 ? '' : 's'} in the assembled app: ${errors.slice(0, 2).map((e) => e.message).join(' · ').slice(0, 300)}`, 2);

  // the Spec stage created the project and loaded the demo data into its database: generate, without seeding
  emit({ type: 'phase', phase: 'seed', label: 'Generating the app' });
  emit({ type: 'activity', text: 'Generating the app — API, screens and database schema' });
  const exists = existsSync(path.join(ROOT, 'gen-projects', a.slug));
  const gen = await cli(exists ? ['app:gen', a.slug] : ['app:create', a.slug]);
  const out = `${gen.out}\n${gen.err}`;
  if (gen.code !== 0) {
    const why = out.split('\n').map((l) => l.trim()).filter((l) => /✗|error/i.test(l)).slice(-3).join(' · ') || out.trim().split('\n').slice(-2).join(' · ');
    emit({ type: 'gate', gate: 'seed', ok: false, errors: 1, warnings: 0, detail: why.slice(0, 300) });
    log(out.slice(-2000));
    fail(`The generator couldn't build the app: ${why.slice(0, 300)}`, 2);
  }
  emit({ type: 'gate', gate: 'seed', ok: true, errors: 0, warnings: 0, detail: exists ? 'generated · demo data loaded in the Spec stage' : 'created with its demo data' });
  // the plan follows the app: what the writers added to the records' keys, in the words of the plan
  const now = screensFromManifest(readJson(file), plan);
  if (now) writeScreens(ROOT, a.slug, now);
  const q = quality(ROOT, a.slug, brief, { frozen: true, look: true });
  emit({ type: 'note', text: `Quality: ${q.summary}${q.ok ? ' — meets the bar' : ` — ${q.missing.slice(0, 2).join('; ')}`}` });
  process.exit(0);
}

main().catch((e) => {
  const msg = (e as Error).message ?? String(e);
  log((e as Error).stack ?? msg);
  const message = stopWhy ? `The build stopped: ${stopWhy}`.slice(0, 500) : abort.signal.aborted ? (costStopped() ? msg : 'The build was stopped') : `The page writers stopped: ${msg.slice(0, 300)}`;
  emit({ type: 'error', message, phase: 'manifest' });
  process.exit(costStopped() || abort.signal.aborted ? 2 : 1);
});
