/**
 * STUDIO page writers — the Build of an approved spec that has its look: every page of the screens plan
 * (specs/<slug>/screens.json, approved in the Spec stage) written by Opus writers at the same time, each piece
 * (a page, a shared view, an area's header and footer, the 404 page) checked by the generator in-process the
 * moment it lands (checker.ts), and what fails repaired by short Sonnet sessions (medium effort; Opus for a last
 * try) in parallel while the writers go on. A piece still failing after its fixes stops the build at once. Then
 * the manifest is assembled and the app generated with `app:gen` — no seed: the Spec stage loaded the demo data
 * into the app's database.
 *
 *   bun studio/builder/src/pages-run.ts --job <id> --slug <slug> --brief <file> --dir <jobDir>
 *        --web-port <n> --api-port <n> [--max-cost 12]
 *
 * stdout: NDJSON JobEvents (never a `session`: these sessions are never resumed). Exit 0 = generated;
 * 2 = a piece still failing after its fixes, or the cost limit; 1 = a crash or bad input.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { briefSchema, sketchOf, type Brief, type LaneState, type PageState, type RawEntity, type RawRole, type ScreenPage, type ScreensPlan } from 'studio-shared';
import { DesignSchema, EntitySchema, FrontendSchema, PageSchema } from '../../../tools/modctl/src/app/schema.ts';
import { abort, costStopped, def, doneTool, parseJson, reply, run, setMaxCost, zodWhy, type Agent, type AnyTool } from './agent.ts';
import { authProblem } from './auth.ts';
import { Checker, pointer, STUB, stubPage, type Manifest, type Owner, type Verdict } from './checker.ts';
import { catalogCounts, compactEntities, compactWorkflows, readJson, roleWords, specOnDisk } from './context.ts';
import { emit, log } from './events.ts';
import { cli } from './generator.ts';
import { decodeKey, designTokens, pageTitle } from './live-pages.ts';
import { pagesPack } from './pack.ts';
import { partialJson } from './partial-json.ts';
import { quality } from './quality.ts';
import { planManifest, readScreens, screensAgent, screensFromManifest, screensTask, writeScreens } from './screens.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.cwd();
const WRITER = 'claude-opus-5-5'; // the user chose Opus 5.5 for the pages: the part people see
const FIXER = 'claude-sonnet-5-5'; // and Sonnet 5.5 at medium effort for the checker's findings, in parallel
const WRITERS = 4; // at once
const FIXERS = 3;
const GROUP = 7; // pages per writer, at most
const prompt = (name: string) => readFileSync(path.join(HERE, '..', 'prompt', name), 'utf8').replace(/^<!--.*?-->\n/, '');

/* ---------- arguments ---------- */

type Args = { job: string; slug: string; brief: string; dir: string; webPort: number; apiPort: number; maxCost: number };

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
  };
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(a.slug)) fail(`--slug must be lowercase letters, digits and dashes (got ${a.slug})`);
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

/** The whole manifest as it stands: the look, the plan's shell, every piece that passed zod, stubs for the rest. */
function assemble(): Manifest {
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
 * their pieces: a clean piece is ready, a piece with problems goes to a fixer (unless one is on it). Errors no
 * piece owns stay in `last` for the end.
 */
function checkAll(): Verdict {
  const v = checker.check(assemble());
  checks++;
  const found = new Map<string, string[]>();
  for (const e of v.errors) {
    const k = keyOf(e.owner);
    if (k) found.set(k, [...(found.get(k) ?? []), `${pointer(e.where)}: ${e.message}`]);
  }
  for (const p of pieces.values()) {
    const errors = p.zod.length ? p.zod : [...new Set([...(found.get(p.key) ?? []), ...rules(p)])];
    const was = p.state;
    p.errors = errors;
    if (p.fixing || p.state === 'failed') continue;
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
  last = v;
  checkerLane();
  return v;
}

/** A writer hears about a mistake in its page once, so it doesn't repeat it. */
function tell(p: Piece, error: string) {
  const writer = p.by.startsWith('fixer') ? null : p.by;
  if (!writer) return;
  const line = `${labelOf(p)}: ${error.slice(0, 220)} — a fixer is repairing it; don't repeat this`;
  notes.set(writer, [...(notes.get(writer) ?? []), line].slice(-6));
}

const drainNotes = (writer: string) => {
  const n = notes.get(writer) ?? [];
  notes.delete(writer);
  return n;
};

/* ---------- accepting pieces ---------- */

/** A page from a writer or a fixer: refused only when it can't be used; otherwise kept and checked at once. */
function acceptPage(raw: unknown, by: string, allowed: (id: string) => boolean): { ok: false; why: string } | { ok: true; piece: Piece } {
  if (!raw || typeof raw !== 'object') return { ok: false, why: 'a page is a JSON object' };
  const page = raw as Record<string, unknown>;
  const id = String(page.id ?? '');
  const planned = pageOf(id);
  if (!planned) return { ok: false, why: `there is no page "${id}" in the plan` };
  if (!allowed(id)) return { ok: false, why: `"${id}" is not yours to write` };
  if (page.surface !== planned.surface || page.path !== planned.path) {
    return { ok: false, why: `"${id}" lives in the area "${planned.surface}" at "${planned.path}" (the plan is fixed)` };
  }
  const r = PageSchema.safeParse(page);
  const key = pieceKey('page', id);
  const prev = pieces.get(key);
  const piece: Piece = {
    key, kind: 'page', name: id, json: page, by, zod: r.success ? [] : zodOfPage(id, page, r.error.issues),
    errors: [], state: 'checking', attempts: prev?.attempts ?? 0, fixing: prev?.fixing ?? false,
  };
  pieces.set(key, piece);
  return { ok: true, piece };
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

type Writer = { id: string; label: string; surface: string; pages: ScreenPage[]; chrome: boolean; done: boolean };

/** The writers' tools: the same names, descriptions and inputs for every writer (one cached prompt). */
function writerTools(w: Writer): AnyTool[] {
  const mine = new Set(w.pages.map((p) => p.id));
  const status = (extra: Record<string, unknown> = {}) => {
    const left = w.pages.filter((p) => !pieces.has(pieceKey('page', p.id))).map((p) => p.id);
    const n = drainNotes(w.id);
    return reply({ ok: true, ...extra, ...(n.length ? { checker: n } : {}), ...(left.length ? { still_to_put: left } : { all_put: 'call done' }) });
  };
  return [
    def(tool('put_page', 'Put one whole page (FORMAT §4.3, a view or blocks) as JSON. The checker reviews it at once and a fixer repairs what fails; the reply carries its notes on your earlier pages.', { page_json: z.string() }, async ({ page_json }) => {
      const p = parseJson(page_json);
      if (!p.ok) return reply(`Refused: ${p.why}. Put the page again.`, true);
      const a = acceptPage(p.value, w.id, (id) => mine.has(id));
      if (!a.ok) return reply(`Refused: ${a.why}.`, true);
      lane(w.id, { text: `Put ${pageTitle((p.value as { title?: unknown }).title, a.piece.name)}` });
      announce(a.piece);
      checkAll();
      return status(a.piece.errors.length ? { this_page: `the checker found ${a.piece.errors.length} problem(s), e.g. ${a.piece.errors[0].slice(0, 200)} — a fixer is on it` } : { this_page: 'passes the checker' });
    })),
    def(tool('put_view', 'Put a named view fragment (FORMAT §4.9 "use") that several of your pages share: its name and its JSON (a list of nodes, or { params, children }).', { name: z.string(), view_json: z.string() }, async ({ name, view_json }) => {
      const p = parseJson(view_json);
      if (!p.ok) return reply(`Refused: ${p.why}.`, true);
      const r = VIEWS.safeParse({ [name]: p.value });
      if (!r.success) return reply(`Refused: ${zodWhy(r.error)}. Fix it and put it again.`, true);
      const key = pieceKey('view', name);
      const prev = pieces.get(key);
      if (prev && prev.by !== w.id && !prev.by.startsWith('fixer')) return reply(`Refused: another writer has a view "${name}" — use it as it is, or give yours another name.`, true);
      pieces.set(key, { key, kind: 'view', name, json: p.value, by: w.id, zod: [], errors: [], state: 'checking', attempts: prev?.attempts ?? 0, fixing: false });
      checkAll();
      return status();
    })),
    def(tool('set_chrome', 'Set the header and footer of an area (FORMAT §4.1 "chrome": { class?, main?, header?, footer? }) as JSON, and on the public site optionally the 404 page (not_found_json, a list of view nodes).', { surface: z.string(), chrome_json: z.string(), not_found_json: z.string().optional() }, async ({ surface, chrome_json, not_found_json }) => {
      if (!plan.surfaces[surface]) return reply(`Refused: there is no area "${surface}".`, true);
      if (!w.chrome || w.surface !== surface) return reply(`Refused: the header and footer of "${surface}" are another writer's.`, true);
      const p = parseJson(chrome_json);
      if (!p.ok) return reply(`Refused: ${p.why}.`, true);
      const r = SURFACES.safeParse({ [surface]: { ...plan.surfaces[surface], chrome: p.value } });
      if (!r.success) return reply(`Refused: ${zodWhy(r.error)}. Fix it and set it again.`, true);
      let nf: unknown;
      if (not_found_json) {
        const n = parseJson(not_found_json);
        const nr = n.ok ? NOT_FOUND.safeParse(n.value) : null;
        if (!n.ok || !nr?.success) return reply(`Refused: the 404 page — ${n.ok ? zodWhy(nr!.error!) : n.why}.`, true);
        nf = n.value;
      }
      const key = pieceKey('chrome', surface);
      pieces.set(key, { key, kind: 'chrome', name: surface, json: p.value, by: w.id, zod: [], errors: [], state: 'checking', attempts: pieces.get(key)?.attempts ?? 0, fixing: false });
      if (nf !== undefined) {
        // its own piece: a fixer of the 404 page is shown it, and the header and footer stay the writer's
        const prev = pieces.get(NF);
        pieces.set(NF, { key: NF, kind: 'notFound', name: '404', json: nf, by: w.id, zod: [], errors: [], state: 'checking', attempts: prev?.attempts ?? 0, fixing: prev?.fixing ?? false });
      }
      checkAll();
      return status();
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
    def(tool('put_label', 'Add labels (FORMAT §4.6): JSON with any of "fields" ({ "Entity.field": "Label" }), "icons" or "formats". A label that exists is never changed.', { labels_json: z.string() }, async ({ labels_json }) => {
      const p = parseJson(labels_json);
      if (!p.ok) return reply(`Refused: ${p.why}.`, true);
      const add = p.value as Record<string, Record<string, unknown>>;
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
    def(tool('patch_entity', 'Add to a record\'s keys (FORMAT §3.3): JSON with "ui" ({ list?, form?, search?, filters? } — added to what it has) and/or "detail" ({ include }). Access (api) and what is public are fixed.', { model: z.string(), patch_json: z.string() }, async ({ model, patch_json }) => {
      const e = (manifest.backend?.entities as RawEntity[]).find((x) => x.model === model);
      if (!e) return reply(`Refused: there is no record "${model}".`, true);
      const p = parseJson(patch_json);
      if (!p.ok) return reply(`Refused: ${p.why}.`, true);
      const patch = p.value as Record<string, Record<string, unknown>>;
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
    doneTool(() => { w.done = true; }),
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

function pumpFixers() {
  while (!abort.signal.aborted && fixers < FIXERS && fixQueue.length) {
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

/** The tool a fixer puts its piece back with, and the word for the piece in that tool's (cached) description. */
const FIX_TOOL: Record<Kind, { name: string; noun: string }> = {
  page: { name: 'put_page', noun: 'page' },
  view: { name: 'put_view', noun: 'view' },
  chrome: { name: 'set_chrome', noun: 'chrome' },
  notFound: { name: 'put_not_found', noun: '404 page (a list of view nodes)' },
};

/** One short session on one piece: Sonnet twice, then Opus once, all at medium effort. */
async function fixPiece(p: Piece) {
  const model = p.attempts <= 2 ? FIXER : WRITER;
  const by = `fixer:${p.attempts}`;
  announce({ ...p, by: model === FIXER ? 'Sonnet' : 'Opus' });
  const toolName = FIX_TOOL[p.kind].name;
  const put = def(tool(toolName, `Put the fixed ${FIX_TOOL[p.kind].noun} back, whole, as JSON. The reply says whether the checker accepts it.`, { json: z.string() }, async ({ json }) => {
    const parsed = parseJson(json);
    if (!parsed.ok) return reply(`Refused: ${parsed.why}.`, true);
    if (p.kind === 'page') {
      const a = acceptPage(parsed.value, by, (id) => id === p.name);
      if (!a.ok) return reply(`Refused: ${a.why}.`, true);
      a.piece.fixing = true;
      a.piece.attempts = p.attempts;
    } else {
      const r = p.kind === 'view' ? VIEWS.safeParse({ [p.name]: parsed.value })
        : p.kind === 'chrome' ? SURFACES.safeParse({ [p.name]: { ...plan.surfaces[p.name], chrome: parsed.value } })
        : NOT_FOUND.safeParse(parsed.value);
      if (!r.success) return reply(`Not yet — ${zodWhy(r.error)}.`, true);
      pieces.set(p.key, { ...pieces.get(p.key)!, json: parsed.value, by, zod: [], errors: [], fixing: true });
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
  };
  const what = p.kind === 'page' ? `the page "${p.name}"` : p.kind === 'view' ? `the view fragment "${p.name}"` : p.kind === 'chrome' ? `the header and footer of the "${p.name}" area` : 'the 404 page';
  await run(agent, [
    `Fix ${what}. The checker's errors:`,
    p.errors.map((x) => `- ${x}`).join('\n'),
    `${what[0].toUpperCase()}${what.slice(1)} as it is now:`,
    `\`\`\`json\n${JSON.stringify(p.json)}\n\`\`\``,
    `Put it back fixed with ${toolName}, then call done.`,
  ].join('\n\n'), `fix-${p.key}-${p.attempts}`);
}

/* ---------- writers ---------- */

/** The plan's pages in groups of at most GROUP, area by area: the first group of an area also writes its chrome. */
function groupsOf(pl: ScreensPlan): Writer[] {
  const out: Writer[] = [];
  const surfaces = [...new Set(pl.pages.map((p) => p.surface))];
  for (const s of surfaces) {
    const pages = pl.pages.filter((p) => p.surface === s);
    const n = Math.ceil(pages.length / GROUP);
    const size = Math.ceil(pages.length / n);
    for (let i = 0; i < n; i++) {
      const part = pages.slice(i * size, (i + 1) * size);
      out.push({ id: `w${out.length + 1}`, label: `${areaName(s)}${n > 1 ? ` ${i + 1}/${n}` : ''}`, surface: s, pages: part, chrome: i === 0, done: false });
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
    ? `\nYou also design the header and footer of the "${w.surface}" area: set them first with set_chrome (surface "${w.surface}"), following the navigation direction.${plan.surfaces[w.surface]?.access === 'public' ? ' Add the 404 page there too (not_found_json).' : ''}`
    : '';
  return `Your pages, in this order (area "${w.surface}"):\n${lines.join('\n')}\n${chrome}\nPut each page with put_page now, one per call, then call done.`;
}

/** Each writer's page in hand, from its streamed put_page: the Build page shows it filling in. */
function draftOf(w: Writer) {
  const seen = new Set<string>();
  return (name: string, input: string) => {
    if (name !== 'put_page') return;
    const page = partialJson(decodeKey(input, 'page_json')) as Record<string, unknown> | undefined;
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
    name: `writer ${w.id.slice(1)}`, model: WRITER, effort: 'medium', maxTurns: w.pages.length * 2 + 8,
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
  if (found) plan = found;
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
  log(`writer prompt: ~${Math.round(writerSystem.length / 4).toLocaleString()} tokens`);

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
    const extra: Writer = { id: `w${writers.length + 1}`, label: 'The rest', surface: left[0].surface, pages: left, chrome: false, done: false };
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
