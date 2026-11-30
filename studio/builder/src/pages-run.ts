/**
 * STUDIO page writers — the Build of an approved spec that has its look: every page of the screens plan
 * (specs/<slug>/screens.json, approved in the Spec stage) written by the build model's writers at the same time, each piece
 * (a page, a shared view, an area's header and footer, the 404 page) checked by the generator in-process the
 * moment it lands (checker.ts). What it refuses with one right answer is repaired in code (autofix.ts); the rest
 * by short sessions of the fix model (the build model for a last try) in parallel while the writers go on. A piece still
 * failing after its fixes stops the build at once. Then the manifest is assembled and the app generated with
 * `app:gen` — no seed: the Spec stage loaded the demo data into the app's database.
 *
 * `--mode change`: a change from the Preview's chat, made by one session of the change model with the writers'
 * tools and a few of its own (new and removed pages, menus, wording, the look, "this needs new data"), from the
 * build's saved prompt. It is told the page the person is looking at (`--page`), the images they attached
 * (`--assets`: it is shown up to four, and told every one's `/media/<file>`) and the conversation so far
 * (`--history`), reports its steps and words as it goes, and the running app is regenerated while it works.
 *
 *   bun studio/builder/src/pages-run.ts --job <id> --slug <slug> --brief <file> --dir <jobDir>
 *        --web-port <n> --api-port <n> [--max-cost 12]
 *        [--mode change --feedback <file> [--page <path>] [--target <file>] [--assets <file>] [--history <file>]]
 *
 * stdout: NDJSON JobEvents (never a `session`: these sessions are never resumed). Exit 0 = generated (or a change
 * that answered); 2 = a piece still failing after its fixes, or the cost limit; 1 = a crash or bad input;
 * 3 = a change this runner can't make (no screens plan, or the app already fails the checker): the Builder makes it.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { totalmem } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { attachmentsNote, briefSchema, buildLead, cleanReason, pageAt, PAGE_KINDS, sketchOf, type Brief, type LaneState, type PageState, type RawEntity, type RawRole, type ScreenPage, type ScreensPlan, type StepPage, type StepVerb } from 'studio-shared';
import { DesignSchema, EntitySchema, FrontendSchema, PageSchema } from '../../../tools/modctl/src/app/schema.ts';
import { abort, costStopped, def, fixDoneTool, parseJson, reply, run, setMaxCost, zodWhy, type Agent, type AnyTool } from './agent.ts';
import { DesignNotes, recordStructure, type LookFile } from './design-notes.ts';
import { stopIn, writeStop } from './stop.ts';
import { basisOnDisk, loadProgress, saveProgress, type SavedPiece } from './progress.ts';
import { fallbackChrome, fallbackPages } from './fallback.ts';
import { FRAMES, HEADER_LINKS_MAX, type FrameSpec } from '../../../tools/modctl/src/app/views/chrome-lint.ts';
import { elementDocs, smallFix, type SmallFix } from './fix-prompt.ts';
import { repairDemoData } from './seed-fix.ts';
import { fingerprint, type StopKind } from 'studio-shared';
import { accountProps, completeSeed, optionOf, seedHistory, seedIdsOf, type SeedIds } from './design-seed.ts';
import { otherStructures } from './distinct.ts';
import { authProblem } from './auth.ts';
import { effort, model as modelFor, modelLabel, modelProblem } from './models.ts';
import { keepDrawnVariants, normalizePhotos, repair } from './autofix.ts';
import { ChangeShots, type ShotPage } from './change-shots.ts';
import { OWED_FILE, PageShots, SHOTS_AT_ONCE, nextShot, type OwedShots } from './build-shots.ts';
import { Checker, planOnDisk, pointer, STUB, stubPage, type Manifest, type Owner, type Verdict } from './checker.ts';
import { catalogCounts, compactEntities, compactWorkflows, readJson, roleWords, specOnDisk } from './context.ts';
import { emit, log } from './events.ts';
import { pieceMedia, readAttached, shownImages, uploadedFiles } from './uploads.ts';
import { cli, compileOwner, sourceStamp, typeCheck, TypeWatch } from './generator.ts';
import { formatSpec, liveDiff as liveFiles, writeLive, type LiveDiff } from './live-gen.ts';
import { classesOf, errorClass, placesOf } from './error-class.ts';
import { domainOf } from './behaviours.ts';
import { designTokens, pageTitle } from './live-pages.ts';
import { elementReference, pagesPack, usableElements } from './pack.ts';
import { appIndustryNotes, isTechnicalWork } from './site/industry.ts';
import { recipeFor, type RecipeFlow } from './recipes.ts';
import { LIBRARY_WAIT_MS, settleAppLook, prepareAppLook, type StoredLook } from './app-library.ts';
import { partialJson } from './partial-json.ts';
import { measureApp, qualityOn, type AppFinding } from './app-quality.ts';
import { quality } from './quality.ts';
import { componentCoverage, componentsForPage, gapText, plannedComponents, type PlannedComponent } from './components-plan.ts';
import { adminOf, componentEls, publicSiteOf } from 'studio-shared';
import { adminAccess, menuLoad, withSignIn, planManifest, readScreens, screensAgent, screensFromManifest, screensTask, writeScreens } from './screens.ts';
import { earlierLabel, readTargetFile, targetBlock } from './target-block.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.cwd();
const WRITERS = 8; // at once: most apps' pages in one wave, about three pages a writer
const FIXERS = 3;
/** The polish round's fixers, all told, and one of them: well under the watchdog that stops a silent build. */
const POLISH_FIX_MS = 4 * 60_000;
/** What a fixer is paid to mend: a page visibly broken or hard to read. The finer points are reported, for the kit to take up. */
const POLISHED = new Set(['nav-fit', 'overlap', 'clipped', 'squeezed', 'mid-word', 'contrast', 'screen-edge']);
const POLISH_PIECE_MS = 100_000;
/** The pages people judge an app by: they are written first; the routine ones (lists, forms, settings) after them. */
const CAREFUL = new Set(['home', 'dashboard', 'record']);
const prompt = (name: string) => readFileSync(path.join(HERE, '..', 'prompt', name), 'utf8').replace(/^<!--.*?-->\n/, '');

/* ---------- arguments ---------- */

type Args = {
  job: string; slug: string; brief: string; dir: string; webPort: number; apiPort: number; maxCost: number; mode: 'build' | 'change'; feedback?: string;
  /** "Continue from here": the stopped build's job folder (its progress.json), and whether to take its pages from the
   * manifest it wrote instead (a build that stopped after writing the app, from before progress was kept). */
  resumeFrom?: string;
  resumeManifest: boolean;
  /** A change: the path of the page the person is looking at; the images attached to the request and the conversation so far (JSON files). */
  page?: string; assets?: string; history?: string;
  /** What the person pointed at: a ResolvedFile (JSON). */
  target?: string;
  /**
   * One run from Approve (`--follow <the Spec job's folder>`): the Spec is still running beside this build. It starts once
   * the data model, the look, the demo people and the site map's frame are on disk, writes each page the moment its map
   * lands (sitemap.done: the mapping is over), and generates the app only after the Spec has ended (spec.end).
   */
  follow?: string;
};

/** `at`: the page it is stuck on and why its fixer said, when it is one page (stop.json: the Build page's ErrorCard). */
function fail(message: string, code = 1, kind?: StopKind, at: { page?: string; reason?: string } = {}): never {
  log(`✗ ${message}`);
  // why, for the Build page (the worker reads stop.json before it guesses from the exit code)
  writeStop({ kind: kind ?? (code === 2 ? 'unresolved' : 'crash'), message, ...at });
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
    mode: get('mode') === 'change' ? 'change' : 'build', feedback: get('feedback'), page: get('page'), assets: get('assets'), history: get('history'), target: get('target'),
    resumeFrom: get('resume-from'), resumeManifest: argv.includes('--resume-manifest'), follow: get('follow'),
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
  /** Why its last fixer could not finish it, for the app's owner, when it said (the fixer's `stuck`). */
  reason?: string;
  /** What its fixers were refused with already (the checker's words), carried into the next fixer's task. */
  tried?: string[];
  /** Where its last fixer session left it failing (placesOf): a place failing again after the next one means no progress. */
  endedOn?: string[];
  /** Fixers made no progress on it twice: it goes straight to its simpler working version. */
  stuck?: boolean;
};

let plan: ScreensPlan;
let manifest: Manifest;
let brief: Brief;
/** The brief's administrator (the built-in ADMIN), or an older app's that its spec already uses; undefined: none. */
let admin: RawRole | undefined;
let checker: Checker;
const pieces = new Map<string, Piece>();
const styles = new Map<string, string>(); // named styles a writer added
let pageWidths: Record<string, string> | null = null; // design.page, when the look had none
const labelsAdded: Record<string, Record<string, unknown>> = {};
const patches = new Map<string, Record<string, unknown>>(); // model → ui/detail additions
/** Where a build keeps its progress (its job folder, progress.ts), so a stopped one can continue; null: not kept. */
let progressAt: { dir: string; job: string; slug: string } | null = null;
/** The whole check: the demo data included, exactly what the final app:check reads (a build). */
let whole: Checker | null = null;
/**
 * The live app's own copy of the spec (demo data included): what each live round generates the running app from
 * (`app:gen --spec=` it, or in-process). Made once, when the live app is allowed to start, and touched only by a round,
 * so a round never reads it half rewritten; never specs/<slug> (the Spec's) nor `whole` (checkAll rewrites it).
 */
let liveSpec: Checker | null = null;
/** Pages and areas the build put back as simpler working versions (fallback.ts), flagged on the Build page. */
const simplified = new Map<string, { id: string; title: string; path?: string; kind: 'page' | 'chrome' }>();
/** The Brief's UI components, and those the built pages still don't deliver (told to the person as gaps). */
let planned: PlannedComponent[] = [];
let componentGaps: PlannedComponent[] = [];
/** The librarian's work on this app's look: started beside the writers, and used only if the build ends clean. */
let savingLook: Promise<StoredLook | null> = Promise.resolve(null);
/** Whether the finished app's pages were read and every one of them opened: only then can its look go in the library. */
let everyPageOpened = false;
/** The names of the look's signature drawings: views made in the Spec stage, not by a writer. */
let signatureNames = new Set<string>();
/** The writers' prompt, for a fresh rewrite of a piece out of fixes. */
let writerPrompt = '';
/** Pieces written afresh after running out of fixes (ladder): one fixer more each, then a simpler version. */
const rewritten = new Set<string>();
/** The ladder dropped a 404 page that wouldn't pass: the app uses the generator's. */
let dropped404 = false;
/** What each writer should hear about its pages that a fixer had to repair. */
const notes = new Map<string, string[]>();
let last: Verdict = { ran: true, errors: [], warnings: [] };
let checks = 0;

const pieceKey = (kind: Kind, name: string) => `${kind}:${name}`;
/** The 404 page (frontend.notFound): one per app, set with the public site's header and footer, fixed on its own. */
const NF = pieceKey('notFound', '404');
const pageOf = (id: string) => plan.pages.find((p) => p.id === id);

/** Notes on a header, footer or home page that repeats another app or a house cliché (off for apps built before seed v2). */
let designNotes = new DesignNotes(ROOT, '', null);

/** The page that opens the app to outsiders: the public site's home (no public site: the first customer area's). */
function openingPage(): string | undefined {
  const areas = Object.entries(plan.surfaces);
  const pub = areas.find(([, s]) => s.access === 'public');
  // a public area whose home is the sign-in page has no home page to compose: the app opens on sign-in
  if (pub && pub[1].home !== plan.auth?.signInPage) return pub[1].home;
  const pick = areas.find(([, s]) => s.layout !== 'console' && s.access !== 'public');
  return pick?.[1].home;
}

/** The pages people land on once signed in (auth.landing): each a home built for that role's main job. */
function landingPages(): Set<string> {
  return new Set(Object.values(plan.auth?.landing ?? {}));
}

/** The look's drawn axes (ids), for the frames each area is drawn in. */
let seedIds: SeedIds = {};

/** The frames that hold a menu of any length (a side menu, tabs with "More", a page of tiles, a drawer). */
const ROOMY = ['dual', 'tabbar', 'launcher', 'drawer', 'rail', 'sidebar', 'dock'];

/**
 * The frame a signed-in area is drawn in: the drawn one (staff areas: navigation; the customers' own area:
 * accountFrame), unless its menu holds more links than that frame does — then a roomy frame, chosen by the app's
 * slug so apps don't all fall back to the same one. Public areas have no frame (their header is the Header line).
 */
export function frameOf(surfaceId: string): { id: string; text: string; swapped?: string } | null {
  const area = plan.surfaces[surfaceId];
  if (!area || area.access === 'public') return null;
  const axis = area.layout === 'account' ? 'accountFrame' : 'navigation';
  const drawn = seedIds[axis] ?? (axis === 'accountFrame' ? seedIds.navigation : undefined) ?? 'sidebar';
  const load = menuLoad(plan, surfaceId);
  const spec = (FRAMES as Record<string, FrameSpec>)[drawn];
  if (!spec || !load || load.links <= spec.links) return { id: drawn, text: optionOf(axis, drawn)?.text ?? optionOf('navigation', drawn)?.text ?? drawn };
  const slug = brief.app?.slug ?? '';
  const start = [...slug].reduce((n, c) => n + c.charCodeAt(0), 0) % ROOMY.length;
  const id = [...ROOMY.slice(start), ...ROOMY.slice(0, start)].find((f) => f !== drawn)!;
  return { id, text: optionOf('navigation', id)!.text, swapped: drawn };
}

/** Design notes on a piece the checker passed: the reply's `design_notes`, empty when there are none. */
function designNotesOf(w: Writer, kind: 'page' | 'chrome', name: string): string[] {
  const piece = pieces.get(pieceKey(kind, name));
  if (!piece || piece.errors.length || piece.zod.length) return [];
  const fe = assemble().frontend ?? {};
  if (kind === 'chrome') return designNotes.chrome(w.id, name, piece.json, plan.surfaces[name] ?? { access: 'public' }, fe.design, fe.views);
  const p = pageOf(name);
  const area = p ? plan.surfaces[p.surface] : undefined;
  const isHome = name === openingPage();
  // the page people land on once signed in (or a staff area's opening dashboard) is where two apps' insides look alike
  const isDashboard = (landingPages().has(name) && area?.access !== 'public') || (p?.kind === 'dashboard' && area?.layout === 'console' && area.home === name);
  if (!isHome && !isDashboard && !(p?.kind === 'content' && area?.access === 'public')) return [];
  return designNotes.page(w.id, piece.json, isHome, fe.views, isDashboard);
}

/** A piece in words, for the lanes, the writers' notes and the stop message. */
function labelOf(p: Piece): string {
  if (p.kind === 'page') return pageTitle(pageOf(p.name)?.title, p.name);
  if (p.kind === 'view') return `view ${p.name}`;
  if (p.kind === 'chrome') return `${areaName(p.name)} header and footer`;
  return '404 page';
}

/** The look's design with what writers added: named styles and, when it had none (or in a change), page widths. */
function design() {
  const d = (manifest.frontend?.design ?? {}) as Record<string, unknown>;
  return {
    ...d,
    ...(styles.size ? { styles: { ...((d.styles as Record<string, string>) ?? {}), ...Object.fromEntries(styles) } } : {}),
    ...(pageWidths && (changing || !d.page) ? { page: pageWidths } : {}),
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
 * change doesn't touch stays exactly as it was. Null in a build. In a change it is also `manifest`, and what
 * set_frontend, add_page and remove_page change is changed in it; `original` keeps the app as it was.
 */
let current: Manifest | null = null;
/** A change from the Preview (not a build). */
let changing = false;

/** What the live app shows for a piece (appNow): its JSON, or null to leave it out (a page then stays a stub). */
type Pick = (p: Piece) => { json: unknown } | null;

/**
 * The whole manifest as it stands: the look, the plan's shell, every piece that passed zod, stubs for the rest. `pick`:
 * what each piece shows instead (the live app's version of it, appNow).
 */
function assemble(pick?: Pick): Manifest {
  if (current) return applyOnto(current);
  const show = (p: Piece) => (pick ? pick(p) : { json: p.json });
  const pages = plan.pages.map((p) => {
    const piece = pieces.get(pieceKey('page', p.id));
    if (!piece) return undefined;
    return pick ? pick(piece)?.json : !piece.zod.length ? piece.json : undefined;
  });
  const fe = manifest.frontend ?? {};
  const base = {
    ...manifest,
    frontend: { theme: fe.theme, brand: fe.brand, design: design(), ...(fe.text ? { text: fe.text } : {}) },
  };
  const m = planManifest(base, plan, users(), undefined);
  m.frontend.pages = m.frontend.pages.map((stub: unknown, i: number) => pages[i] ?? stub);
  m.backend.entities = (m.backend.entities as RawEntity[]).map(patched);
  // the look's signature drawings are there from the start: writers place them, and a page using one is not a mistake
  const signatures = Object.fromEntries(Object.entries((fe.views ?? {}) as Record<string, unknown>).filter(([n]) => signatureNames.has(n)));
  const views = [...pieces.values()].filter((p) => p.kind === 'view').flatMap((v) => {
    const shown = show(v);
    return shown ? [[v.name, shown.json] as [string, unknown]] : [];
  });
  if (views.length || Object.keys(signatures).length) m.frontend.views = { ...signatures, ...Object.fromEntries(views) };
  for (const c of [...pieces.values()].filter((p) => p.kind === 'chrome')) {
    const shown = show(c);
    if (shown) m.frontend.surfaces = { ...m.frontend.surfaces, [c.name]: { ...m.frontend.surfaces[c.name], chrome: shown.json } };
  }
  // the live app (pick): an area drawn as a "launcher" frame starts from its home page's launcher, and the generator refuses the whole app
  // while that home is still a stub ("put a `launcher` on its home page"), which held the running app back until the home page was written
  // (petalroute, 2026-11-26). Its stub carries a bare launcher meanwhile, beside its "being written" line (still a stub: STUB stays)
  if (pick) {
    const surfaces = (m.frontend.surfaces ?? {}) as Record<string, { home?: string; chrome?: { frame?: string } }>;
    for (const s of Object.values(surfaces)) {
      if (s?.chrome?.frame !== 'launcher' || !s.home) continue;
      m.frontend.pages = (m.frontend.pages as { id: string; view?: unknown[] }[]).map((p) =>
        p.id === s.home && JSON.stringify(p.view ?? []).includes(STUB) && !JSON.stringify(p.view ?? []).includes('"launcher"')
          ? { ...p, view: [{ el: 'launcher' }, ...(p.view ?? [])] }
          : p,
      );
    }
  }
  // a 404 page the ladder dropped gives way to the generator's own, not to an earlier build's
  const nfPiece = pieces.get(NF);
  const nf = nfPiece ? show(nfPiece)?.json : dropped404 ? undefined : fe.notFound;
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
    ...(p.state === 'failed' && p.reason ? { reason: p.reason } : {}),
  });
}

/** `page` and `pages`: where the agent works (the `build.agent` event's), so the Build page can show it on that page. */
type Lane = { id: string; label: string; model: string; state: LaneState; text?: string; page?: string; pages?: string[] };
const lanes = new Map<string, Lane>();
function lane(id: string, patch: Partial<Lane>) {
  const next = { ...(lanes.get(id) ?? { id, label: id, model: '', state: 'waiting' as LaneState }), ...patch };
  const prev = lanes.get(id);
  lanes.set(id, next);
  if (prev && prev.state === next.state && prev.text === next.text && prev.label === next.label && prev.page === next.page && String(prev.pages) === String(next.pages)) return;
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

/** The files of the app's uploaded images (read when the run starts, a build's and a change's alike: spec §11.7, item 3): a piece may name no other `/media/<file>`. */
let uploadFiles: Set<string> | null = null;

/** The builder's own rules for a piece, beyond the generator's: checked with them, the moment the piece lands. */
/** The stock palette and written-out colours: a page in them doesn't follow the app's look, its dark mode or its tones. */
const RAW_COLOUR = /\b(?:bg|text|border|from|to|via|ring|fill|stroke|divide|outline|decoration|accent|caret|shadow)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}|\[#[0-9a-fA-F]{3,8}\])/;

/**
 * Pieces whose generated code the end-of-build type check refused (assembleAndGenerate): the compiler's words, held
 * against the version that failed. A fixer's new version clears it (only the next compile can tell if it worked).
 */
const compileErrors = new Map<string, { json: string; errors: string[] }>();

function rules(p: Piece): string[] {
  const refused = compileErrors.get(p.key);
  if (refused && refused.json === JSON.stringify(p.json ?? null)) return refused.errors;
  // only what this build wrote: a change to an older app isn't sent back for colours it already had
  if (!changing) {
    const hit = RAW_COLOUR.exec(JSON.stringify(p.json ?? null));
    if (hit) return [`${p.kind === 'page' ? 'pages' : p.kind}/${p.name}: "${hit[0]}" is a fixed colour: use the app's own (bg-background, bg-card, bg-muted, bg-primary, text-foreground, text-muted-foreground, text-primary-foreground, border-border, bg-accent for the brand accent), so it follows dark mode`];
  }
  if (!changing && !isTechnicalWork(brief.context.industry, brief.app.oneLiner) && /"el":\s*"shaderField"/.test(JSON.stringify(p.json ?? null))) {
    return [`${p.kind === 'page' ? 'pages' : p.kind}/${p.name}: a shaderField is only for a business with a technical subject (software, data, science, hardware). This one gets photographs, type or a drawing`];
  }
  const out: string[] = [];
  if (p.kind === 'page' && p.name === plan.auth.signInPage && !JSON.stringify(p.json).replace(/\s/g, '').includes('"auth":"signIn"')) {
    out.push(`pages/${p.name}: the sign-in page must be a view (layout "auth") with { "el": "form", "action": { "auth": "signIn" } }`);
  }
  const media = pieceMedia(p, uploadFiles);
  if (media) out.push(media);
  return out;
}

/**
 * Checks everything written so far (the generator's check and the builder's rules) and sorts the findings to
 * their pieces: a clean piece is ready; a piece with problems is repaired in code where it can be (and checked
 * again), else goes to a fixer (unless one is on it). Errors no piece owns stay in `last` for the end.
 */
/**
 * The end's checks (resolveAll, the ladder, remaining) look at the same app several times over (four checks, ~0.5 s each
 * on a 41-page app): once the end starts (`endChecks`), a check of exactly what the last one saw — the same app, the same
 * pieces in the same states, the same compile errors, nothing repaired around them since (`checkEpoch`) — isn't run again.
 */
let endChecks = false;
let checkEpoch = 0;
let checkMemo: { key: string; v: Verdict } | null = null;
function checkKey(m: Manifest): string {
  return fingerprint({
    m,
    epoch: checkEpoch,
    compile: [...compileErrors].map(([k, x]) => [k, x.json]),
    pieces: [...pieces.values()].map((p) => `${p.key}:${p.state}:${p.fixing ? 1 : 0}:${p.zod.length}:${p.errors.length}`),
  });
}

function checkAll(): Verdict {
  const m = assemble();
  if (endChecks && checkMemo && checkMemo.key === checkKey(m)) return checkMemo.v;
  const v = checkUncached(m);
  if (endChecks) checkMemo = { key: checkKey(assemble()), v };
  return v;
}

function checkUncached(m: Manifest): Verdict {
  const v = checker.check(m);
  checks++;
  const found = new Map<string, string[]>();
  for (const e of v.errors) {
    const k = keyOf(e.owner);
    if (k) found.set(k, [...(found.get(k) ?? []), `${pointer(e.where)}: ${e.message}`]);
  }
  let repaired = false;
  for (const p of pieces.values()) {
    const checked = p.zod.length ? p.zod : [...new Set([...(found.get(p.key) ?? []), ...rules(p)])];
    const errors = checked;
    const was = p.state;
    p.errors = errors;
    if (p.fixing || p.state === 'failed') continue;
    if (checked.length && was !== 'fixing') {
      // what the writers get wrong, for the benchmark (bench.ts counts these lines by kind)
      for (const e of checked) log(`checker ${p.key}: ${e}`);
      if (autofix(p, checked)) {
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
    if (cleanPiece(p)) lastClean.set(p.key, p.json);
  }
  if (repaired) return checkAll();
  last = v;
  checkerLane();
  // a build: what is accepted so far is kept, so a stopped build can continue from here
  if (progressAt && !changing) {
    keepProgress();
    scheduleAppLive();
  }
  // a change: the running app catches up once everything passes (debounced)
  if (changing) scheduleLive();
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
  const fixed = [...normalizePhotos(page), ...keepDrawnVariants(page, manifest.frontend?.design?.elements ?? {})];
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
  const fixed = [...normalizePhotos(json), ...keepDrawnVariants(json, manifest.frontend?.design?.elements ?? {})];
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
type Writer = { id: string; label: string; surface: string; pages: ScreenPage[]; chrome: boolean; done: boolean; summary?: string };

const OBJECT = z.record(z.string(), z.unknown());
const NODES = z.union([z.array(z.unknown()), OBJECT]);

/**
 * The writers' tools: the same names, descriptions and inputs for every writer, and for the Preview's page changes
 * (one cached prompt). Pieces go in as JSON objects, never as JSON in a string: no escaped quotes to pay for.
 */
function writerTools(w: Writer): AnyTool[] {
  const fixed = new Set(w.pages.map((p) => p.id));
  // a change may write any page of the plan, one it added included
  const mine = { has: (id: string) => (w.surface === '*' ? !!pageOf(id) : fixed.has(id)) };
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
      lane(w.id, { text: `Put ${pageTitle((page as { title?: unknown }).title, a.piece.name)}`, page: a.piece.name });
      announce(a.piece);
      checkAll();
      const now = pieces.get(a.piece.key)!;
      const design = designNotesOf(w, 'page', a.piece.name);
      return status({
        this_page: now.errors.length ? `the checker found ${now.errors.length} problem(s), e.g. ${now.errors[0].slice(0, 200)} — a fixer is on it` : 'passes the checker',
        ...(a.fixed.length ? { repaired_for_you: a.fixed } : {}),
        ...(design.length ? { design_notes: design } : {}),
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
    def(tool('set_chrome', 'Set the header and footer of an area (FORMAT §4.1 "chrome": { frame?, class?, main?, header?, footer? }; a signed-in area\'s "frame" is the one its task names), and on the public site optionally the 404 page (not_found: a list of view nodes).', { surface: z.string(), chrome: OBJECT, not_found: z.array(z.unknown()).optional() }, async ({ surface, chrome, not_found }) => {
      if (!plan.surfaces[surface]) return reply(`Refused: there is no area "${surface}".`, true);
      if (!w.chrome || (w.surface !== '*' && w.surface !== surface)) return reply(`Refused: the header and footer of "${surface}" are another writer's.`, true);
      // a signed-in area is drawn in its frame, so no two apps' insides are the same shape
      const want = frameOf(surface);
      if (want && (chrome as { frame?: unknown }).frame !== want.id) return reply(`Refused: the "${surface}" area is drawn in the "${want.id}" frame — ${want.text}. Set "frame": "${want.id}" and compose that shape.`, true);
      const s = screen('chrome', surface, chrome);
      if (s.zod.length) return reply(`Refused: ${s.zod.slice(0, 4).join('; ')}. Fix it and set it again.`, true);
      const kitChrome = designNotes.refuseChrome(s.json);
      if (kitChrome) return reply(`Refused: ${kitChrome}.`, true);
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
      const design = designNotesOf(w, 'chrome', surface);
      return status({ ...(fixed.length ? { repaired_for_you: fixed } : {}), ...(design.length ? { design_notes: design } : {}) });
    })),
    def(tool('put_style', changing
      ? 'Add or replace a named style of the look (design.styles, used as "@name"): a camelCase name and its whole classes — replacing one changes every place that uses it. Page widths (design.page): name "page" with { "wide": "…", "narrow": "…" } JSON.'
      : 'Add a named style to the look (design.styles, used as "@name"): a camelCase name and its classes. An existing style is never changed. Page widths (design.page) may be set once, as name "page" with { "wide": "…", "narrow": "…" } JSON.', { name: z.string(), classes: z.string() }, async ({ name, classes }) => {
      const widthsWere = pageWidths;
      const styleWas = styles.get(name);
      if (name === 'page') {
        const p = parseJson(classes);
        const r = p.ok ? DesignSchema.shape.page.safeParse(p.value) : null;
        if (!p.ok || !r?.success) return reply('Refused: page widths are { "wide": "<classes>", "narrow": "<classes>" }.', true);
        if (!changing && (manifest.frontend?.design?.page || pageWidths)) return reply('Refused: the page widths are already set.', true);
        pageWidths = p.value as Record<string, string>;
      } else {
        const r = DesignSchema.shape.styles.safeParse({ [name]: classes });
        if (!r.success) return reply(`Refused: ${zodWhy(r.error)}.`, true);
        if (!changing && (manifest.frontend?.design?.styles?.[name] || styles.has(name))) return reply(`Refused: "@${name}" already exists — use it, or add yours under another name.`, true);
        styles.set(name, classes);
      }
      const v = checkAll();
      const mineErr = v.errors.filter((e) => e.owner.kind === 'style' && e.owner.name === name);
      if (mineErr.length) {
        if (name === 'page') pageWidths = widthsWere;
        else if (styleWas !== undefined) styles.set(name, styleWas);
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
    def(tool('done', 'Finish: a one-line summary of what you did.', { summary: z.string() }, async ({ summary }) => {
      const hold = designNotes.holdDone(w.id);
      if (hold) return reply(`Not yet: ${hold}.`, true);
      // the components the plan put on this writer's pages, checked now (once) instead of by a whole writer round at the
      // end: the writer that has the page open places what it left out (the round stays as the safety net)
      const owed = componentsOwed(w);
      if (owed.length && !componentsAsked.has(w.id)) {
        componentsAsked.add(w.id);
        return reply(`Not yet: ${owed.map((o) => `the page "${o.page}" must hold ${o.ids.map((id) => planned.find((c) => c.id === id)?.ask ?? id).map((x) => `"${x}"`).join(', ')}`).join('; ')}. Put ${owed.length === 1 ? 'that page' : 'those pages'} again with ${owed.length === 1 && owed[0].ids.length === 1 ? 'its element' : 'their elements'}, then call done.${owed.map((o) => componentsForPage(o.ids, planned)).join('')}`, true);
      }
      w.done = true;
      w.summary = summary;
      return reply('ok — finished; stop here.');
    })),
  ];
}

/* ---------- fixers ---------- */

// by piece key: a piece put again is a new object in `pieces`, so the queue never holds a stale one
const fixQueue: string[] = [];
const fixRuns = new Set<Promise<void>>();
let fixers = 0;
let fixSystem = '';
/** The smaller prompt of a fixer's first attempt (fix-prompt.ts), null when the prompt isn't shaped for it. */
let fixSmall: { system: string; small: SmallFix } | null = null;
const setFixPrompts = (rest: string) => {
  const full = `${prompt('build-fix.md')}\n\n---\n\n${rest}`;
  fixSystem = full;
  const small = smallFix(rest);
  fixSmall = small && process.env.STUDIO_FIX_SMALL !== 'off' ? { system: `${prompt('build-fix.md')}\n\n---\n\n${small.text}`, small } : null;
};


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
    p.reason = undefined;   // an attempt is its own: a fixer that throws, or says nothing, leaves no word from the last one
    if (changing) fixSteps.set(key, step('check', `Fixing ${labelOf(p)}`, 'run', { id: fixSteps.get(key), page: p.kind === 'page' ? stepPage(p.name) : undefined }));
    const runOne: Promise<void> = fixPiece(p)
      .catch((e) => { log(`fixer for ${key}: ${(e as Error).message}`); })
      .finally(() => {
        fixers--;
        fixRuns.delete(runOne);
        fixWarmed = true; // even if it never streamed, the rest may go
        const cur = pieces.get(key)!;
        cur.fixing = false;
        if (costStopped() || abort.signal.aborted) return;
        const kinds = classesOf(cur.errors);
        const places = [...placesOf(cur.errors)];
        const again = !!cur.endedOn && places.some((x) => cur.endedOn!.includes(x));
        cur.endedOn = places.length ? places : undefined;
        if (!cur.errors.length) {
          cur.state = 'ready';
        } else if (again && !changing) {
          // two sessions ended on the same problem: more fixers, or a rewrite, guess again at what can't be written
          // (a gap in the kit, not a mistake). The simpler working version now; the cause is logged to be fixed at source
          cur.stuck = true;
          cur.state = 'failed';
          log(`fixer-stuck ${key}: ${kinds.slice(0, 300)}`);
          const pg = cur.kind === 'page' ? pageOf(cur.name) : undefined;
          const simpler = pg ? putFallbackPage(pg) : cur.kind === 'chrome' ? putFallbackChrome(cur.name) : false;
          if (simpler) {
            const now = pieces.get(key)!;
            now.state = 'ready';
            now.errors = [];
            emit({ type: 'note', text: `${labelOf(cur)}: the fixers made no progress twice, so a simpler working version is in its place (Redesign it once the app is ready)` });
          }
        } else if (cur.attempts >= (rewritten.has(key) ? 1 : 3)) {
          cur.state = 'failed';
          log(`${key} still fails after ${cur.attempts} fixes: ${cur.errors.slice(0, 2).join(' · ')}`);
          // a build never stops on one piece: at the end it gets a fresh rewrite, then a simpler working version (ladder)
          if (changing) stopBuild(`${labelOf(cur)} still fails after ${cur.attempts} fixes: ${cur.errors[0]}`);
        } else {
          cur.state = 'fixing';
          queueFix(cur);
        }
        if (changing) {
          const sid = fixSteps.get(key);
          const page = cur.kind === 'page' ? stepPage(cur.name) : undefined;
          if (!cur.errors.length) step('check', `Fixed ${labelOf(cur)}`, 'ok', { id: sid, page });
          else if (cur.state === 'failed') step('check', `Couldn't fix ${labelOf(cur)}`, 'fail', { id: sid, page, detail: cur.errors[0] });
          if (cur.state !== 'fixing') fixSteps.delete(key);
        }
        const fin = pieces.get(key) ?? cur;
        announce(fin);
        if (cleanPiece(fin)) lastClean.set(fin.key, fin.json);
        fixerLane();
        checkerLane();
        pumpFixers();
        // the fixed piece may be all the running app was waiting for (a change's, or the build's live app)
        if (changing) scheduleLive();
        else scheduleAppLive();
      });
    fixRuns.add(runOne);
    fixerLane();
  }
}

function fixerLane() {
  const on = [...pieces.values()].filter((p) => p.fixing);
  lane('fixer', {
    label: 'Fixer', model: modelLabel(modelFor('FIX')), state: on.length ? 'working' : [...pieces.values()].some((p) => p.attempts) ? 'done' : 'waiting',
    text: on.length ? `Fixing ${on.map((p) => `${labelOf(p)}${p.attempts > 1 ? ` · try ${p.attempts}` : ''}`).join(', ')}` : `${[...pieces.values()].filter((p) => p.attempts).length} pieces repaired`,
    // the pages the fixers are on now (a view fragment or the 404 page has no place of its own on the Build page)
    pages: on.flatMap((p) => (p.kind === 'page' ? [p.name] : p.kind === 'chrome' ? [`area:${p.name}`] : [])),
  });
}

/** One short session on one piece: the fix model twice, then the build model once (a change: the fix model every time). */
async function fixPiece(p: Piece, polish?: string[]) {
  const last = !changing && p.attempts > 2;
  const first = p.attempts <= 1 ? fixSmall : null;
  const by = `fixer:${p.attempts}`;
  const modelId = modelFor(last ? 'BUILD' : 'FIX');
  announce({ ...p, by: modelLabel(modelId).split(' ')[0] });
  // refusals in this session by kind: the third of one kind ends it (the next session is told what was tried)
  const seen = new Map<string, number>();
  let stalled = false;
  const refused = (errors: string[], text: string) => {
    const was = pieces.get(p.key) ?? p;
    was.tried = [...new Set([...(was.tried ?? []), ...errors])].slice(-8);
    for (const c of new Set(errors.map(errorClass))) seen.set(c, (seen.get(c) ?? 0) + 1);
    if ([...seen.values()].some((n) => n >= 3)) {
      stalled = true;
      log(`fixer ${p.key}: the same problem refused 3 times — ending this session`);
      return reply(`${text}\nThat is the same problem a third time: stop guessing. Call done.`, true);
    }
    return reply(text, true);
  };
  // one tool for every kind of piece, so every fixer session reads the same cached prompt
  const put = def(tool('put_fixed', 'Put the piece back fixed, whole: the page, view fragment, header-and-footer object or 404 node list itself (not a string). The reply says whether the checker accepts it.', { piece: NODES }, async ({ piece }) => {
    if (p.kind === 'page') {
      const a = acceptPage(piece, by, (id) => id === p.name);
      if (!a.ok) return refused([String(a.why)], `Refused: ${a.why}.`);
      a.piece.fixing = true;
      a.piece.attempts = p.attempts;
    } else {
      const s = screen(p.kind, p.name, piece);
      if (s.zod.length) return refused(s.zod.slice(0, 4), `Not yet — ${s.zod.slice(0, 4).join('; ')}.`);
      // a fixer is held to what a writer is: no default header and footer, no hand-built side rail
      const kitChrome = p.kind === 'chrome' ? designNotes.refuseChrome(s.json) : null;
      if (kitChrome) return reply(`Refused: ${kitChrome}.`, true);
      pieces.set(p.key, { ...pieces.get(p.key)!, json: s.json, by, zod: [], errors: [], fixing: true });
    }
    checkAll();
    const now = pieces.get(p.key)!;
    return now.errors.length
      ? refused(now.errors.slice(0, 8), `Not yet — the checker still finds:\n${now.errors.slice(0, 8).map((x) => `- ${x}`).join('\n')}\nFix them and put it again.`)
      : reply('ok — the checker accepts it. Call done.');
  }));
  let why: string | undefined;   // the fixer's `stuck`: the cause outside the piece, in the app owner's words
  const agent: Agent = {
    name: 'fixer', model: modelId, effort: effort('GENERATE'), maxTurns: 8,
    // a first attempt reads the smaller prompt (and the reference of its piece's elements in its task); a second attempt,
    // and the rewrite after it, read everything
    system: first ? first.system : fixSystem,
    tools: [put, fixDoneTool((_, said) => { why = cleanReason(said); })],
    ...(fixWarmed ? {} : { onStart: fixWarm }),
    // the checker accepts the piece: nothing is left, so neither `done` nor a closing turn is paid for
    endAfter: (tool, said) => tool === 'put_fixed' && (said.startsWith('ok — the checker accepts it') || stalled),
  };
  const what = p.kind === 'page' ? `the page "${p.name}"` : p.kind === 'view' ? `the view fragment "${p.name}"` : p.kind === 'chrome' ? `the header and footer of the "${p.name}" area` : 'the 404 page (a list of view nodes)';
  const problems = polish ?? p.errors;
  await run(agent, [
    polish
      ? `Polish ${what}. It works: these are what a reader notices on the running app. Fix them with classes, an element's \`parts\` or a heading's tag only, and never change its words, data, links, layout order or design:`
      : `Fix ${what}. The checker's errors:`,
    problems.map((x) => `- ${x}`).join('\n'),
    `${what[0].toUpperCase()}${what.slice(1)} as it is now:`,
    `\`\`\`json\n${JSON.stringify(p.json)}\n\`\`\``,
    ...(first ? [`The reference of the kit elements this piece uses:\n\n${elementDocs(first.small, p.json, problems, rootOf(p.kind))}`] : []),
    ...(!polish && p.tried?.length ? [`Earlier fixes of this piece were refused with these — don't try them again; do something different (another prop, another element, or leave that part out):\n${p.tried.map((x) => `- ${x}`).join('\n')}`] : []),
    'Put it back fixed with put_fixed, then call done.',
  ].join('\n\n'), `${polish ? 'polish' : 'fix'}-${p.key}-${p.attempts}`);
  // the piece as it stands (a put_fixed made a new one): its last fixer's word on why it is still refused
  const cur = pieces.get(p.key);
  if (cur) cur.reason = cur.errors.length ? why : undefined;
}

/* ---------- the app while it is built: each ready page photographed as it really is ---------- */

/**
 * The app, live while it is written. Once the data is in its database (data.ready, or a build with no Spec to follow) the
 * app is generated with every page that passes (a stub for the rest) and started (the worker, on `build.live`); from
 * then on each page lands in the running app the moment it passes: a round (one at a time, LIVE_BUILD_WAIT apart) plans
 * the app from the build's own copy of the spec (liveSpec) and, when only pages changed, writes just their files in
 * process (live-gen.ts); anything more goes through the generator's app:gen. Each page is then photographed as the
 * running app shows it (the Build page swaps its sketch for the picture) and its code compiled as it's written
 * (TypeWatch). Nothing here can fail the build: a round that can't be made is logged, two failed app:gen runs end it.
 * STUDIO_LIVE=off turns the pictures off; the app is still generated page by page.
 */
const LIVE_BUILD_WAIT = 1_500;
const appLive = {
  on: false,
  /** the pages photographed as they land (STUDIO_LIVE); off, they are still generated page by page */
  photo: true,
  args: null as Args | null,
  timer: null as ReturnType<typeof setTimeout> | null,
  running: null as Promise<void> | null,
  wanted: false,
  halted: false,
  started: false,
  up: false,
  failures: 0,
  /** the pictures being taken (from the app's first answer): the photographer, `shooter` */
  photos: null as PageShots | null,
  /** the photographer, made once: before the app answers it only signs in (preparePhotos) */
  shooter: null as PageShots | null,
  /** its sign-ins were started (preparePhotos, once) */
  prepared: false,
  /** page id → what it was made of when last photographed (pageSig) */
  seen: new Map<string, string>(),
  /** the generator's own app:gen has run on the live copy: from then on a round that changes only pages is written in process */
  generated: false,
  /** an app:gen that failed (it may have written part of the app): the next round runs it again */
  dirty: false,
  /** the live manifest last generated (its fingerprint): a round with nothing new is skipped */
  lastFp: '',
  /** a live manifest the generator refused (said once) */
  refusedFp: '',
  /** The last refusal that was no page's, said once as a note. */
  wholeSaid: '',
  /** the manifest the running app was last generated from */
  shown: null as Manifest | null,
  /** page id → what the running app shows for it (pageSig) and when that was written */
  generatedAt: new Map<string, { sig: string; at: number }>(),
  /** piece key → the JSON the running app was last generated from for it (real pieces only: never a stub or a fallback) */
  generatedJson: new Map<string, string>(),
  /** the last write of the app's code (ms): the compile check's verdict is the first pass after it */
  lastCode: 0,
  /** pictures being taken now (at most SHOTS_AT_ONCE), by page id */
  shooting: new Set<string>(),
  /** pages with a picture of some version of them (one never pictured goes before one whose picture is only out of date) */
  pictured: new Set<string>(),
  /**
   * the compilers may run (TypeWatch, the API's check): once the app answers, or once it is given up on. Before that they'd
   * starve the dev server's own first compile (nest type-checks the API as it starts), which the app's first answer waits for
   */
  compilers: false,
  /** page id → pictures that still showed the placeholder for its version now (three, then it waits for a new one) */
  stale: new Map<string, { sig: string; n: number }>(),
  /** page id → pictures of its version now that didn't come (failed or timed out): tried again until SHOT_TRIES */
  failedShots: new Map<string, { sig: string; n: number }>(),
  /** `id|sig` of pages with a [param] whose address no picture has shown a link to yet (tried again after the next one) */
  waiting: new Set<string>(),
  /** the end: no new pictures (the rest are taken after the launch, OWED_FILE) */
  closing: false,
  /** every planned page was ready (said once): a round then goes at once, with no wait */
  allReady: false,
  /** page id → the version of it whose route was last warmed (a GET, so a first visit doesn't compile it) */
  warmed: new Map<string, string>(),
  /** the app's areas were opened once as its first round wrote it (warmAreas) */
  warmedAreas: false,
};

/** Each piece's last clean JSON: shown live while a newer version of it is fixed. */
const lastClean = new Map<string, unknown>();

const cleanPiece = (p?: Piece) => !!p && p.state === 'ready' && !p.errors.length && !p.zod.length && !p.fixing && !JSON.stringify(p.json ?? null).includes(STUB);

/** The views a piece places ({ "el": "use", "view": name }), anywhere in its JSON. */
function viewsIn(json: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(json)) for (const x of json) viewsIn(x, into);
  else if (json && typeof json === 'object') {
    const o = json as Record<string, unknown>;
    if (o.el === 'use' && typeof o.view === 'string') into.add(o.view);
    for (const v of Object.values(o)) viewsIn(v, into);
  }
  return into;
}

/** Each area's plain working header and footer (fallback.ts), screened once: shown live while the area's own is fixed. */
const liveFallbacks = new Map<string, unknown>();
function liveFallbackChrome(surface: string): unknown {
  if (!liveFallbacks.has(surface)) {
    let json: unknown = null;
    try {
      const sc = screen('chrome', surface, fallbackChrome(surface, plan, frameOf(surface)?.id));
      json = sc.zod.length ? null : sc.json;
    } catch {
      json = null;
    }
    liveFallbacks.set(surface, json);
  }
  return liveFallbacks.get(surface) ?? null;
}

/** What appNow makes: the manifest to generate, the pages in it that are real (not stubs), what each real piece shows. */
type LiveApp = { m: Manifest; real: string[]; shown: Map<string, string> };

/**
 * The app as it can be shown now, never held up by a piece being fixed: every page, header and footer, shared view and the
 * 404 page as it is when clean, else as it last was clean, else a stub page, the area's plain working header and footer,
 * or left out. A view left out takes with it what places it (a page becomes a stub, a header its fallback, the 404 the
 * generator's own). `stub`: pages shown as stubs this time anyway. Null in a change (it has its own live app).
 */
function appNow(stub: Set<string> = new Set()): LiveApp | null {
  if (current) return null;
  const usable = (p: Piece): unknown => (cleanPiece(p) ? p.json : lastClean.get(p.key));
  const views = [...pieces.values()].filter((p) => p.kind === 'view');
  const gone = new Set(views.filter((v) => usable(v) === undefined).map((v) => v.name));
  for (let more = true; more; ) {
    more = false;
    for (const v of views) {
      if (!gone.has(v.name) && [...viewsIn(usable(v))].some((n) => gone.has(n))) {
        gone.add(v.name);
        more = true;
      }
    }
  }
  const blocked = (json: unknown) => [...viewsIn(json)].some((n) => gone.has(n));
  const real: string[] = [];
  const shown = new Map<string, string>();
  const m = assemble((p) => {
    const json = usable(p);
    const ok = json !== undefined && !blocked(json);
    if (p.kind === 'page') {
      if (!ok || stub.has(p.name)) return null;
      real.push(p.name);
    } else if (p.kind === 'view') {
      if (gone.has(p.name)) return null;
    } else if (!ok) {
      if (p.kind !== 'chrome') return null;
      const fallback = liveFallbackChrome(p.name);
      return fallback ? { json: fallback } : null;
    }
    shown.set(p.key, JSON.stringify(json ?? null));
    return { json };
  });
  return { m, real, shown };
}

/** What the running app shows for a page: its markup, its area's header and footer, the views it places (as generated). */
function pageSig(m: Manifest, id: string): string {
  const fe = m.frontend;
  const page = (fe.pages as { id: string; surface?: string }[]).find((x) => x.id === id);
  const surface = page?.surface ?? pageOf(id)?.surface ?? '';
  const chrome = (fe.surfaces?.[surface] as { chrome?: unknown } | undefined)?.chrome ?? null;
  const all = (fe.views ?? {}) as Record<string, unknown>;
  const used = new Set<string>();
  const add = (json: unknown) => {
    for (const n of viewsIn(json)) {
      if (used.has(n)) continue;
      used.add(n);
      add(all[n]);
    }
  };
  add(page);
  add(chrome);
  return fingerprint({ page, chrome, views: [...used].sort().map((n) => [n, all[n] ?? null]) });
}

/** The running app shows this manifest's pages now (the end wrote them): each is owed a picture of what it shows. */
function markShown(m: Manifest) {
  appLive.shown = m;
  const at = Date.now();
  for (const pg of plan.pages) {
    const sig = pageSig(m, pg.id);
    if (appLive.generatedAt.get(pg.id)?.sig !== sig) appLive.generatedAt.set(pg.id, { sig, at });
  }
}

/** Every planned page is ready and clean, and no fixer is at work or queued: what the app shows now is its last version. */
function allPagesReady(): boolean {
  return plan.pages.length > 0 && !fixRuns.size && !fixQueue.length && plan.pages.every((pg) => cleanPiece(pieces.get(pieceKey('page', pg.id))));
}

function scheduleAppLive() {
  if (!appLive.on || appLive.halted || appLive.failures >= 2 || abort.signal.aborted || changing) return;
  appLive.wanted = true;
  // the last page ready: its round goes now, not a debounce later, so the final write (and the compiler's pass after
  // it) is under way while the end's checks run
  const now = allPagesReady();
  if (now && !appLive.allReady) {
    appLive.allReady = true;
    log(`live app: all ${plan.pages.length} pages ready — the last round goes at once`);
    // (TYPEWATCH late: the web's compiler from now, once the app answers)
    if (appLive.compilers && appLive.args) startTypeWatch(appLive.args);
    // the end's demo-data repair, done now while the last writer finishes its turn (the end skips it if nothing changed)
    setTimeout(() => {
      const a = appLive.args;
      if (!a || endChecks || abort.signal.aborted || changing) return;
      const t0 = Date.now();
      try {
        const n = repairData(a);
        log(`end: the demo data checked ahead (${n} repair${n === 1 ? '' : 's'}) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      } catch (e) {
        repairedKey = '';
        log(`end: the demo data check ahead failed: ${(e as Error).message}`);
      }
    }, 0);
  }
  if (now && appLive.timer) {
    clearTimeout(appLive.timer);
    appLive.timer = null;
  }
  if (!appLive.timer && !appLive.running) appLive.timer = setTimeout(pumpAppLive, now ? 0 : LIVE_BUILD_WAIT);
}

/** A round now, without the wait between rounds: the first one, before any page is ready (absorbSpec at the site map). */
function goAppLive() {
  if (!appLive.on || appLive.halted || appLive.failures >= 2 || abort.signal.aborted || changing) return;
  if (appLive.timer) clearTimeout(appLive.timer);
  appLive.timer = null;
  appLive.wanted = true;
  pumpAppLive();
}

function pumpAppLive() {
  appLive.timer = null;
  if (appLive.running || !appLive.wanted || appLive.halted) return;
  appLive.wanted = false;
  appLive.running = appLiveRound()
    .catch((e) => {
      appLive.failures++;
      log(`live app: ${(e as Error).message}`);
    })
    .finally(() => {
      appLive.running = null;
      if (appLive.wanted) scheduleAppLive();
    });
}

/**
 * The app's API answers its health check and its website answers `route` (the home page by default: its first visit compiles it). The live app
 * asks for a small file of the website (ANSWER_ROUTE): that the dev server answers at all, not a page compiled for it (a minute on a busy machine).
 */
async function waitUp(web: number, api: number, ms: number, route = '/'): Promise<boolean> {
  const answers = async (url: string) => {
    try {
      return (await fetch(url, { signal: AbortSignal.timeout(4_000) })).status < 500;
    } catch {
      return false;
    }
  };
  for (let end = Date.now() + ms, first = true; Date.now() < end && !abort.signal.aborted; first = false) {
    if (!first) await new Promise((r) => setTimeout(r, route === '/' ? 2_000 : 500));
    if ((await Promise.all([answers(`http://localhost:${api}/apis/v1/health`), answers(`http://localhost:${web}${route}`)])).every(Boolean)) return true;
  }
  return false;
}

/** What the live app is asked for to know its website answers: a small file the dev server serves without compiling a page (the worker asks the same). */
const ANSWER_ROUTE = '/favicon.ico';

/** The app's API answers its health check now. */
async function apiAnswers(port: number): Promise<boolean> {
  try {
    return (await fetch(`http://localhost:${port}/apis/v1/health`, { signal: AbortSignal.timeout(3_000) })).ok;
  } catch {
    return false;
  }
}

/** One live round: the app as it can be shown now, written into the generated project (pages in process, the rest by app:gen). */
async function appLiveRound() {
  const a = appLive.args!;
  const spec = liveSpec;
  if (!spec) return;
  const r0 = Date.now();
  let now = appNow();
  // the first round may go before any page is ready, every page a stub (following a Spec, the moment its site map is known: absorbSpec): the
  // app's API, kit and chrome go in, and its API starts again, while the writers start; the first ready pages then go into it in process
  if (!now || (!now.real.length && appLive.generated)) return;
  const stubs = !now.real.length;
  let fp = fingerprint(now.m);
  if (fp === appLive.lastFp && !appLive.dirty) {
    if (appLive.allReady) log(`live app: a round with nothing new (${now.real.length} of ${plan.pages.length} pages)`);
    return;
  }
  // the demo data as it is now (a repair writes it)
  spec.reseed();
  let made = spec.plan(now.m);
  // a page the generator refuses beside the others (its last clean version, next to newer pieces) is a stub this time
  const refused = new Set(made.verdict.errors.flatMap((e) => (e.owner.kind === 'page' ? [e.owner.id] : [])));
  if (made.verdict.ran && refused.size && made.verdict.errors.every((e) => e.owner.kind === 'page')) {
    now = appNow(refused)!;
    fp = fingerprint(now.m);
    made = spec.plan(now.m);
  }
  if (!made.verdict.ran || made.verdict.errors.length || !made.files) {
    if (stubs) {
      // (with every page a stub: the first ready page's round generates it, and says what stops it, if anything still does)
      log(`live app: not generated before the first page (${made.verdict.errors[0]?.message ?? 'the generator could not read it'})`);
      return;
    }
    if (appLive.refusedFp !== fp) {
      appLive.refusedFp = fp;
      log(`live app: not generated yet (${made.verdict.errors[0]?.message ?? 'the generator could not read it'})`);
      // a refusal that is no page's (the generator's own files, e.g. two files on one path) won't clear as pages are written:
      // say it once, while the pages go on, instead of only at the end (apexgarage, 2026-11-26)
      const whole = made.verdict.errors.find((e) => e.owner.kind !== 'page');
      if (whole && appLive.wholeSaid !== whole.message) {
        appLive.wholeSaid = whole.message;
        emit({ type: 'note', text: `The app can't be started yet: ${whole.message}. The pages go on being written; Studio tries again as they come` });
      }
    }
    return;
  }
  const root = path.join(ROOT, 'gen-projects', a.slug);
  if (!existsSync(root)) {
    // a build with no Spec to follow, whose data never went in: the project and its data first
    const data = await cli(['app:data', a.slug]);
    if (data.code !== 0) {
      appLive.failures++;
      log(`live app: the app's data could not be loaded: ${genWhy(data)}`);
      return;
    }
  }
  const t0 = Date.now();
  const diff: LiveDiff = appLive.generated && !appLive.dirty ? liveFiles(root, a.slug, made.files) : { kind: 'more', why: appLive.generated ? 'the last round failed' : 'the first round' };
  let how: string;
  if (diff.kind === 'same') how = 'nothing new to write';
  else if (diff.kind === 'pages') {
    const written = writeLive(root, a.slug, made.files);
    if (written.some((f) => /\.(ts|tsx|mts)$/.test(f))) appLive.lastCode = Date.now();
    how = `${written.length} file${written.length === 1 ? '' : 's'} written in process (${written.slice(0, 3).map((f) => path.basename(f)).join(', ')}${written.length > 3 ? ', …' : ''})`;
  } else {
    // (the first round: the moment its files are written, the app's areas are opened once, while it prunes and pushes its schema: warmAreas)
    const first = !appLive.generated && !appLive.warmedAreas;
    const gen = await cli(['app:gen', a.slug, `--spec=${spec.dir}`], undefined, first ? (line) => { if (/^✓ \d+ file\(s\) written/.test(line.trim())) warmAreas(); } : undefined);
    if (gen.code !== 0) {
      appLive.failures++;
      appLive.dirty = true;
      log(`live app: the generator refused it: ${genWhy(gen)}`);
      return;
    }
    appLive.generated = true;
    appLive.dirty = false;
    appLive.lastCode = Date.now();
    // what took the time (the generator's own steps: its plan, the writes, the database), and what it did to the database
    const steps = /^\s*time:\s*(.+)$/m.exec(gen.out)?.[1]?.trim();
    const db = /^\s*db:\s*(schema unchanged|the client is up to date|prisma generate)/m.exec(gen.out)?.[1];
    how = `app:gen (${diff.why}${stubs ? ', every page a stub' : ''})${steps ? ` [${steps}${db ? ` · db: ${db}` : ''}]` : ''}`;
    // (not before the app answers: appUp starts it then, on the code as it is by then)
    checkApi(a);
  }
  appLive.lastFp = fp;
  appLive.shown = now.m;
  appLive.generatedJson = now.shown;
  const at = Date.now();
  const fresh: string[] = [];
  for (const id of now.real) {
    const sig = pageSig(now.m, id);
    if (appLive.generatedAt.get(id)?.sig !== sig) {
      appLive.generatedAt.set(id, { sig, at });
      fresh.push(id);
    }
  }
  for (const id of [...appLive.generatedAt.keys()]) if (!now.real.includes(id)) appLive.generatedAt.delete(id);
  log(`live app: ${how} in ${((Date.now() - t0) / 1000).toFixed(1)} s (planned in ${((t0 - r0) / 1000).toFixed(1)} s) · ${now.real.length} of ${plan.pages.length} pages live`);
  // (a round of stubs only: nothing to show yet, the app is shown with its first ready page)
  if (stubs) return;
  // the pages the app has now: each ready one is shown live from here on (once the app answers), not only once it is pictured
  emit({ type: 'build.inapp', pages: now.real, fresh });
  if (!appLive.started) {
    appLive.started = true;
    // the worker shows the app now (following a Spec it is already running: started when the data was loaded)
    emit({ type: 'build.live' });
    // its code is compiled once it answers (appUp): the end needs that verdict
    void appUp(a);
    void preparePhotos(a);
  }
  warmRoutes();
  pumpPhotos();
}

/**
 * The app the worker runs for build.live, answering: from then on its pages are photographed as they land, and its code is
 * compiled as it is written (TypeWatch, the API's check). Those compilers wait for this answer, or for the app to be given
 * up on: started with the app, they type-checked beside nest's own first compile and held its answer back a minute.
 */
async function appUp(a: Args) {
  const up = await waitUp(a.webPort, a.apiPort, 240_000, ANSWER_ROUTE);
  if (abort.signal.aborted) return;
  letCompilersRun(a);
  if (!up) {
    log('live app: it did not start; the pages stay sketches until the build is ready');
    return;
  }
  appLive.up = true;
  log('live app: answering');
  // what it has, said again as it answers (the pages written into it while it started)
  emit({ type: 'build.inapp', pages: [...appLive.generatedAt.keys()] });
  if (appLive.photo && !appLive.halted) appLive.photos = shooter(a);
  warmRoutes();
  pumpPhotos();
}

/** The photographer of the pages, made once: it takes pictures from the app's first answer (appUp), and signs in before that (preparePhotos). */
function shooter(a: Args): PageShots {
  appLive.shooter ??= new PageShots({ job: a.job, dir: a.dir, webPort: a.webPort, apiPort: a.apiPort, users: seeded, rolesFor: rolesFor(appLive.shown ?? assemble()), paths: plan.pages.map((p) => p.path) });
  return appLive.shooter;
}

/**
 * Everyone the pages are photographed as, signed in as soon as the app's API answers (PageShots.prepare), so the first pictures
 * don't wait for it. Following a Spec this is called when its data is taken in: the app is already running by then (the worker
 * started it when the data was loaded) and idle. Otherwise the API answers only after build.live, about when the pictures start.
 */
async function preparePhotos(a: Args) {
  if (!appLive.photo || appLive.prepared || changing) return;
  appLive.prepared = true;
  for (const end = Date.now() + 240_000; !(await apiAnswers(a.apiPort)); await nap(1000)) {
    if (Date.now() > end || appLive.up || appLive.halted || abort.signal.aborted) return;
  }
  if (appLive.halted || abort.signal.aborted) return;
  const m = appLive.shown ?? assemble();
  shooter(a).prepare(plan.pages.flatMap((p) => shotPageOf(m, p.id) ?? []));
  log('live app: the people the pages are photographed as are signed in ahead of the pictures');
}

/**
 * The app's areas opened once as soon as its first round has written it (one page of each, the areas with the most pages first, three at most), while
 * the generator still prunes and pushes the schema: an area's first visit compiles its layout, its chrome and the kit under them (20–45 s of the dev
 * server on a busy machine, measured 2026-11-26), which every page of it then shares, so the first ready pages, their pictures and the live window's
 * first page each compile only themselves. A page then is a stub: it is the area that is compiled, not the page.
 */
function warmAreas() {
  if (appLive.warmedAreas || appLive.halted || abort.signal.aborted) return;
  appLive.warmedAreas = true;
  const by = new Map<string, string>();
  const count = new Map<string, number>();
  for (const p of plan.pages) {
    count.set(p.surface, (count.get(p.surface) ?? 0) + 1);
    if (!by.has(p.surface) && p.path.startsWith('/') && !p.path.includes('[')) by.set(p.surface, p.path);
  }
  const queue = [...by].sort((x, y) => (count.get(y[0]) ?? 0) - (count.get(x[0]) ?? 0)).slice(0, 3);
  const port = appLive.args?.webPort;
  if (!port || !queue.length) return;
  log(`live app: its areas opened once while it is generated (${queue.map(([area, at]) => `${area} ${at}`).join(', ')})`);
  const one = async () => {
    for (let next = queue.shift(); next && !appLive.halted && !abort.signal.aborted; next = queue.shift()) {
      const t0 = Date.now();
      const status = await fetch(`http://localhost:${port}${next[1]}`, { signal: AbortSignal.timeout(120_000), redirect: 'manual' })
        .then(async (r) => { await r.arrayBuffer(); return r.status; })
        .catch((e: Error) => e.name);
      log(`live app: area ${next[0]} opened (${next[1]}: ${status}) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }
  };
  void Promise.all([one(), one()]);
}

/** Routes being warmed now, and the addresses waiting for it. */
const WARM_AT_ONCE = 2;
let warming = 0;
const warmQueue: string[] = [];

/**
 * Each page the running app shows a new version of, opened once in the background (a plain GET, its body read and
 * dropped): the dev server compiles a route on its first visit, so the launch and the person's first click don't wait for
 * that. Only while the app answers, and only when its pages aren't photographed (STUDIO_LIVE=off): a picture is that first
 * visit, and a warm-up beside it rendered the same page on the server a second time (2–6 s each on a busy machine, measured),
 * holding back the pictures of the pages that had just become ready. A page with a [param] has no one address: left alone.
 */
function warmRoutes() {
  const m = appLive.shown;
  if (!appLive.up || appLive.halted || abort.signal.aborted || !m || appLive.photos) return;
  for (const [id, g] of appLive.generatedAt) {
    if (appLive.warmed.get(id) === g.sig) continue;
    appLive.warmed.set(id, g.sig);
    const p = shotPageOf(m, id);
    if (p && PageShots.can(p) && !warmQueue.includes(p.path)) warmQueue.push(p.path);
  }
  pumpWarm();
}

function pumpWarm() {
  const port = appLive.args?.webPort;
  while (port && warming < WARM_AT_ONCE && warmQueue.length && !appLive.halted && !abort.signal.aborted) {
    const at = warmQueue.shift()!;
    warming++;
    void fetch(`http://localhost:${port}${at}`, { signal: AbortSignal.timeout(60_000), redirect: 'manual' })
      .then((r) => r.arrayBuffer())
      .catch(() => undefined)
      .finally(() => {
        warming--;
        pumpWarm();
      });
  }
}

/**
 * Pages owed a picture: the running app shows a version of them no picture has (and none is waiting or out of tries). `handOff`: the ones whose
 * pictures didn't come SHOT_TRIES times too (left to the pictures after the launch, which find the app compiled).
 */
function photosOwed(handOff = false): [string, { sig: string; at: number }][] {
  return [...appLive.generatedAt].filter(([id, g]) => {
    if (appLive.seen.get(id) === g.sig || appLive.waiting.has(`${id}|${g.sig}`)) return false;
    const st = appLive.stale.get(id);
    if (st && st.sig === g.sig && st.n >= 3) return false;
    const f = appLive.failedShots.get(id);
    return handOff || !(f && f.sig === g.sig && f.n >= SHOT_TRIES);
  });
}

/**
 * The pages the running app shows a new version of, photographed SHOTS_AT_ONCE at a time, a second after they were written
 * (the dev server's reload). A picture still showing the placeholder is dropped and taken again (three tries a version); a
 * page whose address needs a record ([id]) waits for a link to one on a page photographed before it.
 */
function pumpPhotos() {
  while (appLive.photos && !appLive.closing && !abort.signal.aborted && appLive.shooting.size < SHOTS_AT_ONCE) {
    const before = appLive.shooting.size;
    void shootOne();
    if (appLive.shooting.size === before) break;
  }
}

/** How many times a page's version is photographed before its picture is left for after the launch (a picture that doesn't come). */
const SHOT_TRIES = 3;

/** The look again at the pictures owed when the next page is a second old (one at a time). */
let ripeLook: ReturnType<typeof setTimeout> | null = null;

/** One picture: the page owed one that goes next (nextShot: one tab on the routine pages' backlog, the others on the newest ready; none: nothing). Starts the next when it ends. */
async function shootOne(): Promise<void> {
  const photos = appLive.photos;
  const m = appLive.shown;
  if (!photos || !m) return;
  const owed = photosOwed().filter(([id]) => !appLive.shooting.has(id));
  const recipe = (id: string) => pieces.get(pieceKey('page', id))?.by === 'recipe';
  const pictured = (id: string) => appLive.pictured.has(id);
  const ripe = nextShot(
    owed.filter(([, g]) => Date.now() - g.at >= 1000),
    recipe,
    pictured,
    [...appLive.shooting].some((id) => recipe(id) && !pictured(id)),
  );
  if (!ripe) {
    // owed, but written less than a second ago (the dev server reloads it): looked at again the moment the first is ripe,
    // whatever else is being photographed (a free tab doesn't wait for a picture to end)
    if (owed.length && !ripeLook) {
      const wait = Math.max(50, Math.min(...owed.map(([, g]) => g.at)) + 1000 - Date.now() + 20);
      ripeLook = setTimeout(() => {
        ripeLook = null;
        pumpPhotos();
      }, wait);
    }
    return;
  }
  const [id, g] = ripe;
  appLive.shooting.add(id);
  try {
    const shot = shotPageOf(m, id);
    if (!shot) {
      appLive.seen.set(id, g.sig);
      return;
    }
    // the API restarting (a round changed its code): not now; the next round or picture tries again
    if (!(await apiAnswers(appLive.args!.apiPort))) {
      await nap(2000);
      return;
    }
    const r = await photos.take(shot, { stale: STUB });
    if (r === 'ok') {
      appLive.seen.set(id, g.sig);
      appLive.pictured.add(id);
      appLive.waiting.clear();
    } else if (r === 'later') appLive.waiting.add(`${id}|${g.sig}`);
    else if (r === 'stale') {
      const st = appLive.stale.get(id);
      appLive.stale.set(id, { sig: g.sig, n: st?.sig === g.sig ? st.n + 1 : 1 });
      await nap(1000);
    } else {
      // a picture that didn't come (its page's first visit outlasted it: an area compiled for 65–113 s on a busy machine, measured 2026-11-26) is
      // tried again, SHOT_TRIES times for a version (the dev server has compiled more of it by then); after that it is left to the launch's pictures
      const f = appLive.failedShots.get(id);
      const n = f?.sig === g.sig ? f.n + 1 : 1;
      appLive.failedShots.set(id, { sig: g.sig, n });
      if (n < SHOT_TRIES) await nap(2000);
    }
  } finally {
    appLive.shooting.delete(id);
    if (!abort.signal.aborted) pumpPhotos();
  }
}

/** The web app's compiler, kept running from the app's first answer (TypeWatch): a page's code is compiled as it's written. */
let typeWatch: TypeWatch | null = null;
process.on('exit', () => typeWatch?.stop());

/**
 * When the web's compiler (TypeWatch) starts: `build`, from the app's first answer (each page's code compiled as it is written, a fixer sent to what
 * doesn't compile); `late`, once the last page is ready: its ~1 GB and its first pass (45–105 s of a core) are left to the dev server and the
 * pictures while the pages are written, and what it would have found is found by the compile after the launch (COMPILE_AFTER) when its pass
 * doesn't come before it. `late` on a machine of 16 GB or less (measured 2026-11-26: such a Mac swapped ~15 GB through a build); STUDIO_TYPEWATCH
 * (`build` | `late`) says which.
 */
const TYPEWATCH: 'build' | 'late' = (() => {
  const v = (process.env.STUDIO_TYPEWATCH ?? '').trim().toLowerCase();
  if (v === 'build' || v === 'late') return v;
  return totalmem() <= 16 * 1024 ** 3 ? 'late' : 'build';
})();

/** The compilers start (once): the app answers now, or it was given up on (appUp). The web's waits for the last page when TYPEWATCH is `late`. */
function letCompilersRun(a: Args) {
  if (appLive.compilers) return;
  appLive.compilers = true;
  if (TYPEWATCH === 'build' || appLive.allReady) startTypeWatch(a);
  else log(`live app: its code is compiled once the last page is ready (STUDIO_TYPEWATCH=late, ${Math.round(totalmem() / 1024 ** 3)} GB of memory)`);
  checkApi(a);
}

/**
 * The web's compiler from the app's first answer. Below the normal priority unless the launch waits for its pass
 * (STUDIO_LAUNCH_COMPILE=wait): its first pass takes 45–105 s of a core, right when the pictures start, and the launch only
 * gives it VERDICT_WAIT_MS (what it hasn't said by then is compiled after `done`).
 */
function startTypeWatch(a: Args) {
  if (typeWatch || changing) return;
  const w = new TypeWatch(ROOT, a.slug, (errors) => onTypePass(a, errors), (line) => log(`live app: ${line}`), LAUNCH_WAITS_FOR_COMPILE ? 0 : 10);
  if (!w.start()) return;
  typeWatch = w;
  log(`live app: its code is compiled as it is written (tsc --watch${LAUNCH_WAITS_FOR_COMPILE ? '' : ', below the pictures'})`);
}

/** Pieces whose generated code a pass refused and that went to a fixer for it: refused again, the simpler version. */
const compileFixed = new Set<string>();
let looseSaid = '';

/**
 * A finished compiler pass while the build writes: an error in the code generated from a piece's current JSON sends that
 * piece to a fixer (once; refused again, its simpler working version takes its place). A version shown only because it was
 * the last clean one is taken off the live app instead. Stubs, fallbacks and code no piece owns are left to the end.
 */
function onTypePass(a: Args, errors: string[]) {
  if (appLive.halted || abort.signal.aborted) return;
  const { owned, loose } = compileOwners(errors);
  if (loose.length && loose.join('\n') !== looseSaid) {
    looseSaid = loose.join('\n');
    for (const e of loose.slice(0, 5)) log(`type error (no piece): ${e}`);
  }
  let changed = false;
  for (const [key, errs] of owned) {
    const p = pieces.get(key);
    const shown = appLive.generatedJson.get(key);
    if (!p || shown === undefined || p.by === 'fallback') continue;
    const now = JSON.stringify(p.json ?? null);
    // the version on screen was its last clean one: off the live app (a stub there until a new one passes)
    if (lastClean.has(key) && JSON.stringify(lastClean.get(key) ?? null) === shown) {
      lastClean.delete(key);
      changed = true;
    }
    if (shown !== now || compileErrors.get(key)?.json === now) continue;
    for (const e of errs) log(`compiler-drift ${key}: ${e}`);
    changed = true;
    if (compileFixed.has(key)) {
      // its fixer's version doesn't compile either: the simpler working version
      if (p.kind === 'notFound') {
        pieces.delete(key);
        dropped404 = true;
        log(`ladder: dropped ${key} (its generated code doesn't compile)`);
        continue;
      }
      const pg = p.kind === 'page' ? pageOf(p.name) : undefined;
      const simpler = pg ? putFallbackPage(pg) : p.kind === 'chrome' ? putFallbackChrome(p.name) : false;
      log(`compile: ${key} refused again — ${simpler ? 'its simpler working version is in place' : 'no simpler version'}`);
      if (simpler) emit({ type: 'note', text: `${labelOf(p)}: its code still didn't compile after a fix, so a simpler working version is in its place` });
      continue;
    }
    compileFixed.add(key);
    compileErrors.set(key, { json: now, errors: errs.map((e) => compileMessage(a, p, e)) });
    emit({ type: 'note', text: `The code generated for ${labelOf(p)} didn't compile: a fixer is writing it another way` });
  }
  if (changed) checkAll();
}

/** The API's sources (sourceStamp) when it last compiled clean: the end checks it again only if they changed since. */
let apiChecked = '';
/** A check of the API during the build found errors: the launch waits for the one at the end. */
let apiRefused = false;
let apiTried = '';
/** The API compiling in the background (two at once would share its incremental file). */
let apiChecking: Promise<void> | null = null;

/** The API's code compiled in the background whenever a round's app:gen changed it (from the app's first answer: letCompilersRun). */
function checkApi(a: Args) {
  if (apiChecking || changing || !appLive.compilers) return;
  const stamp = sourceStamp(ROOT, a.slug, 'api');
  if (stamp === apiChecked || stamp === apiTried) return;
  apiTried = stamp;
  apiChecking = typeCheck(ROOT, a.slug, undefined, ['api'])
    .then((t) => {
      if (!t.timedOut.length && !t.errors.length) apiChecked = stamp;
      if (t.errors.length) apiRefused = true;
      log(`live app: the API compiled with ${t.errors.length} error${t.errors.length === 1 ? '' : 's'}${t.timedOut.length ? ' (it timed out)' : ''}`);
    })
    .catch(() => undefined)
    .finally(() => {
      apiChecking = null;
    });
}

/** No more rounds: the one running ends first. */
async function appLiveHalt() {
  appLive.halted = true;
  if (appLive.timer) clearTimeout(appLive.timer);
  appLive.timer = null;
  await appLive.running;
}

/**
 * The last pages into the running app at once (no debounce), then no more rounds: the final write lands while the end's
 * checks run, and the compiler's pass after it is under way before the verdict is asked for. A round that fails leaves
 * the rest to the end's own write (as a halt alone does). Only once the live app was generated: before that, the end's
 * app:gen does it all.
 */
async function appLiveFlush() {
  appLive.halted = true;
  if (appLive.timer) clearTimeout(appLive.timer);
  appLive.timer = null;
  await appLive.running;
  if (!appLive.on || !appLive.started || appLive.failures >= 2 || abort.signal.aborted || changing) return;
  const t0 = Date.now();
  const round = appLiveRound();
  appLive.running = round.then(() => undefined, () => undefined);
  try {
    await round;
    log(`live app: final round in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  } catch (e) {
    appLive.failures++;
    log(`live app: the final round failed (${(e as Error).message}); the end writes the rest`);
  } finally {
    appLive.running = null;
  }
}

/** How long the launch waits for a picture being taken when the build ends (the rest are taken after it). */
const PHOTO_GRACE_MS = 1_000;

/**
 * The end: no new pictures (Turbopack compiling routes for them would starve the compiler whose verdict the launch waits
 * for); the ones being taken get PHOTO_GRACE_MS to finish, then the browser closes. The pages still owed a picture are
 * handed to the worker (OWED_FILE), which takes them after `done`: the launch never waits on pictures.
 */
async function appLiveFinish() {
  await appLiveHalt();
  appLive.closing = true;
  for (const end = Date.now() + PHOTO_GRACE_MS; appLive.shooting.size && Date.now() < end; ) await nap(100);
  const owed = photosOwed(true);
  const links = appLive.photos?.linksSeen() ?? {};
  // closing a browser mid-navigation took 10 s on a busy machine (2026-11-26): not waited for past half a second (the process
  // ends soon after, and Playwright closes what it launched as it does). (The photographer, also when it only signed in.)
  const closing = appLive.shooter?.close().catch(() => undefined);
  appLive.photos = null;
  await Promise.race([closing, nap(500)]);
  if (owed.length) log(`live app: ${owed.length} page${owed.length === 1 ? '' : 's'} not photographed before the launch — taken after it`);
  handOffPhotos(owed.map(([id]) => id), links);
}

/** The pages owed a picture at the launch, for the worker to take after `done` (build-shots.ts takeOwed). */
function handOffPhotos(ids: string[], links: Record<string, string[]>) {
  const a = appLive.args;
  const m = appLive.shown;
  const file = a ? path.join(a.dir, OWED_FILE) : '';
  try {
    // (an app that never answered while the pages were written is photographed too: the worker's preview is up by then)
    if (!a || !m || !appLive.photo || !ids.length) {
      if (file && existsSync(file)) rmSync(file);
      return;
    }
    const may = rolesFor(m);
    const pages = ids.flatMap((id) => {
      const s = shotPageOf(m, id);
      return s ? [{ ...s, may: may(s) }] : [];
    });
    const owed: OwedShots = { job: a.job, dir: a.dir, webPort: a.webPort, apiPort: a.apiPort, users: seeded, paths: plan.pages.map((p) => p.path), links, pages };
    writeFileSync(file, JSON.stringify(owed));
  } catch (e) {
    log(`live app: the pictures owed could not be handed on: ${(e as Error).message}`);
  }
}

/* ---------- what a reader would notice: measured on the running app, one polish round ---------- */

/** Every page of the app as the checks reach it. */
const qualityPages = (m: Manifest) => (m.frontend.pages as { id: string }[]).flatMap((x) => shotPageOf(m, x.id) ?? []);

/** The app on disk as the pieces now stand, generated, and answering again. */
async function regenerate(a: Args): Promise<boolean> {
  const m = assemble();
  const file = path.join(ROOT, 'specs', a.slug, `${a.slug}.manifest.json`);
  writeFileSync(file, `${JSON.stringify(m, null, 2)}\n`);
  await cli(['app:fmt', a.slug]);
  keepSimplified(a, file);
  const gen = await cli(['app:gen', a.slug]);
  if (gen.code !== 0) {
    log(`polish: the generator refused it: ${genWhy(gen)}`);
    return false;
  }
  return waitUp(a.webPort, a.apiPort, 120_000);
}

/**
 * The rendered checks on the running app, and one round of small fixes for what a writer can change. It can't fail the
 * build and leaves no gap: if the fixes break anything, or leave more than they found, the pieces go back to how they were.
 */
async function polishApp(a: Args, m: Manifest) {
  if (!qualityOn() || !appLive.up || costStopped() || abort.signal.aborted) return;
  emit({ type: 'activity', text: 'Reading every page as a visitor would' });
  const pages = qualityPages(m);
  const roles = rolesFor(m);
  // a console area is read on a phone at its home page only (that is where its phone bar shows), the rest of its pages on desktop
  const phoneFor = (p: { surface: string; id: string }) => {
    const area = m.frontend.surfaces[p.surface] as { layout?: string; home?: string } | undefined;
    return area?.layout !== 'console' || p.id === area?.home;
  };
  // the role whose menu is longest is the one whose header is hardest to fit
  const prefer = (p: { surface: string }) => menuLoad(plan, p.surface)?.role || undefined;
  const first = await measureApp({ webPort: a.webPort, apiPort: a.apiPort, users: seeded, pages, rolesFor: roles, phoneFor, prefer });
  everyPageOpened = !first.failed.length;
  const count = (x: AppFinding[]) => { const o: Record<string, number> = {}; for (const f of x) o[f.rule] = (o[f.rule] ?? 0) + 1; return o; };
  const report = { found: first.findings.length, left: first.findings.length, byRule: count(first.findings), kit: first.findings.filter((f) => f.kit).map((f) => `${f.kit}: ${f.what}`), polished: false, undone: false, pages: first.visited.length, notReached: first.skipped, failed: first.failed };
  const save = () => writeFileSync(path.join(a.dir, 'quality.json'), JSON.stringify(report, null, 2));
  save();
  const mine = first.findings.filter((f) => !f.kit && POLISHED.has(f.rule));
  const byPiece = new Map<string, string[]>();
  for (const f of mine) {
    const key = f.where === 'chrome' ? pieceKey('chrome', f.surface) : pieceKey('page', f.page);
    if (pieces.has(key)) byPiece.set(key, [...(byPiece.get(key) ?? []), f.what]);
  }
  if (!byPiece.size || costStopped()) {
    emit({ type: 'note', text: first.findings.length ? `Read every page: ${first.findings.length} small thing${first.findings.length === 1 ? '' : 's'} noted, none that breaks a page` : 'Read every page: nothing a visitor would trip on' });
    return;
  }
  const n = [...byPiece.values()].reduce((s, x) => s + x.length, 0);
  emit({ type: 'note', text: `Polishing what a visitor would notice: ${n} thing${n === 1 ? '' : 's'} on ${byPiece.size} piece${byPiece.size === 1 ? '' : 's'}` });
  const before = new Map([...pieces].map(([k, v]) => [k, structuredClone(v)] as const));
  const undo = async (why: string) => {
    log(`polish undone: ${why}`);
    pieces.clear();
    for (const [k, v] of before) pieces.set(k, v);
    report.undone = true;
    report.left = first.findings.length;
    emit({ type: 'note', text: 'The polish broke something, so it was undone' });
    if (!(await regenerate(a))) log('polish: the app could not be generated again after undoing');
  };
  const todo = [...byPiece.entries()];
  const fixers = Promise.all(Array.from({ length: FIXERS }, async () => {
    for (let job = todo.shift(); job && !costStopped() && !abort.signal.aborted; job = todo.shift()) {
      const [key, problems] = job;
      const p = pieces.get(key);
      if (!p) continue;
      p.attempts = 1;
      p.fixing = true;
      // one call that never comes back costs that piece its polish, not the whole round its time
      await Promise.race([
        fixPiece(p, problems).catch((e: Error) => log(`polish ${key}: ${e.message}`)),
        new Promise((done) => setTimeout(done, POLISH_PIECE_MS)),
      ]);
      const cur = pieces.get(key);
      if (cur) cur.fixing = false;
    }
  }));
  // a fixer whose call never comes back must not hold up a finished app, or look like the model has gone away
  let late = false;
  await Promise.race([fixers, new Promise<void>((done) => setTimeout(() => { late = true; done(); }, POLISH_FIX_MS))]);
  if (late) {
    log(`polish: fixers still out after ${POLISH_FIX_MS / 60_000} minutes; going on with what they finished`);
    todo.length = 0;
    for (const p of pieces.values()) p.fixing = false;
  }
  report.polished = true;
  const verdict = checkAll();
  if (verdict.errors.length || !verdict.ran) { await undo(`the checker refuses it: ${verdict.errors[0]?.message ?? 'no verdict'}`); save(); return; }
  if (!(await regenerate(a))) { await undo('the app would not generate'); save(); return; }
  const touched = new Set(mine.map((f) => f.page));
  const after = await measureApp({ webPort: a.webPort, apiPort: a.apiPort, users: seeded, pages, rolesFor: roles, only: touched, phoneFor, prefer });
  const was = first.findings.filter((f) => touched.has(f.page)).length;
  const newlyBroken = after.failed.filter((f) => !first.failed.some((x) => x.page === f.page));
  log(`polish: ${was} before on the pages touched, ${after.findings.length} after`);
  if (newlyBroken.length || after.findings.length > was) {
    await undo(newlyBroken.length ? `${newlyBroken[0].page}: ${newlyBroken[0].why}` : `it left ${after.findings.length} where there were ${was}`);
    save();
    return;
  }
  report.left = first.findings.length - was + after.findings.length;
  report.byRule = count(first.findings);
  save();
  emit({ type: 'note', text: `Polished: ${report.found - report.left} of ${report.found} fixed` });
}

/* ---------- never stopping: what the end of a build resolves ---------- */

/** A piece that still fails (and no fixer is on): out of fixes, or with errors after its last one. */
const stuck = () => [...pieces.values()].filter((p) => !p.fixing && (p.state === 'failed' || p.errors.length > 0 || p.zod.length > 0));

/** Where a run that gives up is stuck, for stop.json: the first page of the plan still failing, and why its fixer said (when it did). */
function stuckAt(): { page?: string; reason?: string } {
  const stuckPages = new Map(stuck().filter((x) => x.kind === 'page').map((x) => [x.name, x]));
  const pg = plan.pages.find((x) => stuckPages.has(x.id));
  const reason = pg && stuckPages.get(pg.id)!.reason;
  return pg ? { page: pg.id, ...(reason ? { reason } : {}) } : {};
}

/**
 * The routine pages, built from the plan with no model (recipes.ts) before any writer starts. Whatever doesn't pass the check
 * is taken back out, so a writer does it as if no recipe had been tried. STUDIO_RECIPES=off skips them.
 */
function putRecipes(spec: ReturnType<typeof specOnDisk>, look: LookFile): number {
  if ((process.env.STUDIO_RECIPES ?? 'on').toLowerCase() === 'off') return 0;
  const flows = (Object.values(spec.files) as RecipeFlow[]).filter((f) => f?.subject && Array.isArray(f.states));
  const axes = { list: look?.seedIds?.list, record: look?.seedIds?.record, form: look?.seedIds?.form };
  const manifest = assemble();
  const made: string[] = [];
  for (const pg of plan.pages) {
    const key = pieceKey('page', pg.id);
    if (pieces.has(key)) continue;
    const page = recipeFor(pg, { plan, manifest, flows, axes });
    if (!page) continue;
    recipeTried.add(pg.id);
    const a = acceptPage(page, 'recipe', (id) => id === pg.id);
    if (!a.ok || a.piece.zod.length) {
      log(`recipe ${pg.id}: ${a.ok ? a.piece.zod[0] : a.why}`);
      pieces.delete(key);
      continue;
    }
    made.push(key);
  }
  if (!made.length) return 0;
  const v = checker.check(assemble());
  // the generator couldn't read the app at all: no list of errors can say which page did it, so the writers do them all
  if (!v.ran) {
    log(`recipes: the generator could not read the app (${v.errors[0]?.message ?? 'no verdict'}); writers take every page`);
    for (const key of made) pieces.delete(key);
    checkAll();
    return 0;
  }
  const failing = new Set(v.errors.map((e) => keyOf(e.owner)));
  let kept = 0;
  for (const key of made) {
    if (failing.has(key)) {
      log(`recipe ${key}: ${v.errors.find((e) => keyOf(e.owner) === key)?.message}; a writer takes it`);
      pieces.delete(key);
    } else kept++;
  }
  checkAll();
  return kept;
}

/** A simpler working version of a page (fallback.ts), the first that passes the check; false when none does. */
function putFallbackPage(pg: ScreenPage): boolean {
  const key = pieceKey('page', pg.id);
  const prev = pieces.get(key);
  for (const cand of fallbackPages(pg, plan, manifest)) {
    const a = acceptPage(cand, 'fallback', (id) => id === pg.id);
    if (!a.ok || a.piece.zod.length) continue;
    const errs = [...checker.check(assemble()).errors.filter((e) => keyOf(e.owner) === key).map((e) => e.message), ...rules(a.piece)];
    if (!errs.length) {
      simplified.set(key, { id: pg.id, title: pg.title, path: pg.path, kind: 'page' });
      log(`ladder: ${pg.id} is now a simpler working page`);
      return true;
    }
  }
  if (prev) pieces.set(key, prev);
  else pieces.delete(key);
  return false;
}

/** A plain working header and footer for an area (fallback.ts), when its own can't be made to pass. */
function putFallbackChrome(surface: string): boolean {
  const key = pieceKey('chrome', surface);
  const prev = pieces.get(key);
  const sc = screen('chrome', surface, fallbackChrome(surface, plan, frameOf(surface)?.id));
  if (sc.zod.length) return false;
  pieces.set(key, { key, kind: 'chrome', name: surface, json: sc.json, by: 'fallback', zod: [], errors: [], state: 'checking', attempts: 0, fixing: false });
  if (!checker.check(assemble()).errors.some((e) => keyOf(e.owner) === key)) {
    simplified.set(key, { id: surface, title: `${areaName(surface)} header and footer`, kind: 'chrome' });
    log(`ladder: the ${surface} area has a plain working header and footer`);
    return true;
  }
  if (prev) pieces.set(key, prev);
  else pieces.delete(key);
  return false;
}

/**
 * A piece out of fixes doesn't stop the build. A shared fragment or the 404 page that won't pass gives way (the
 * pages using it are checked again; the generator has its own 404). Every page and header still failing — and every
 * page never written — gets one fresh rewrite from the plan's words (not the broken JSON); what still fails after it
 * becomes a simpler working version, flagged for redesign.
 */
async function ladder() {
  for (const p of stuck()) {
    if (p.kind !== 'view' && p.kind !== 'notFound') continue;
    pieces.delete(p.key);
    if (p.kind === 'notFound') dropped404 = true;
    log(`ladder: dropped ${p.key} (${p.errors[0] ?? p.zod[0] ?? 'failed'})`);
  }
  checkAll();
  await settle();
  // a piece its fixers made no progress on (stuck) isn't written again: a rewrite guesses at the same gap
  const again = stuck().filter((p) => p.kind === 'page' && pageOf(p.name) && !p.stuck).map((p) => pageOf(p.name)!);
  const never = plan.pages.filter((pg) => !pieces.has(pieceKey('page', pg.id)) && !again.includes(pg));
  const heads = stuck().filter((p) => p.kind === 'chrome' && !p.stuck).map((p) => p.name);
  const rewrite = [...again, ...never];
  if ((rewrite.length || heads.length) && !abort.signal.aborted) {
    for (const pg of again) pieces.delete(pieceKey('page', pg.id));
    for (const sf of heads) pieces.delete(pieceKey('chrome', sf));
    for (const k of [...again.map((pg) => pieceKey('page', pg.id)), ...heads.map((sf) => pieceKey('chrome', sf))]) {
      simplified.delete(k);
      rewritten.add(k);
    }
    const bySurface = new Map<string, ScreenPage[]>();
    for (const pg of rewrite) bySurface.set(pg.surface, [...(bySurface.get(pg.surface) ?? []), pg]);
    const writers: Writer[] = [];
    for (const [sf, pages] of bySurface) writers.push({ id: `r${writers.length + 1}`, label: `${areaName(sf)} (a fresh try)`, surface: sf, pages, chrome: heads.includes(sf), done: false });
    for (const sf of heads) if (!bySurface.has(sf)) writers.push({ id: `r${writers.length + 1}`, label: `${areaName(sf)} header (a fresh try)`, surface: sf, pages: [], chrome: true, done: false });
    log(`ladder: a fresh rewrite of ${rewrite.length} page(s) and ${heads.length} header(s)`);
    emit({ type: 'note', text: `Writing ${rewrite.length + heads.length} piece${rewrite.length + heads.length === 1 ? '' : 's'} again that didn't pass the first time` });
    await Promise.all(writers.map((w) => write(w, writerPrompt)));
    await settle();
  }
  // what still fails, or was never written: a simpler working version that passes
  for (const pg of plan.pages) {
    const p = pieces.get(pieceKey('page', pg.id));
    if (p && (p.fixing || (p.state !== 'failed' && !p.errors.length && !p.zod.length))) continue;
    putFallbackPage(pg);
  }
  for (const p of stuck()) if (p.kind === 'chrome') putFallbackChrome(p.name);
  checkAll();
}

/** What a writer added that the whole check refuses — a record's columns or fields, a named style, labels — backed out. */
function backOut(): number {
  if (!whole) return 0;
  let n = 0;
  for (const e of wholeCheck().errors) {
    if (e.owner.kind === 'entity' && patches.delete(e.owner.model)) {
      n++;
      log(`resolve: backed out the writers' additions to ${e.owner.model} (${e.message})`);
    } else if (e.owner.kind === 'style' && styles.delete(e.owner.name)) {
      n++;
      log(`resolve: dropped the style @${e.owner.name} (${e.message})`);
    } else if (e.owner.kind === 'shell' && e.owner.key === 'labels' && Object.keys(labelsAdded).length) {
      for (const k of Object.keys(labelsAdded)) delete labelsAdded[k];
      n++;
      log(`resolve: backed out the writers' labels (${e.message})`);
    }
  }
  return n;
}

/**
 * The pages and headers the build simplified (`<jobDir>/simplified.json`), each with the fingerprint of its JSON in
 * the app as written: the Build page lists them with "Redesign it" until a change replaces them (the API compares).
 */
function keepSimplified(a: Args, file: string) {
  const out = path.join(a.dir, 'simplified.json');
  if (!simplified.size) {
    if (existsSync(out)) writeFileSync(out, '[]\n');
    return;
  }
  const fe = (readJson(file) as Manifest)?.frontend ?? {};
  const list = [...simplified.values()].map((x) => {
    const json = x.kind === 'page' ? (fe.pages as { id: string }[] | undefined)?.find((p) => p.id === x.id) : fe.surfaces?.[x.id]?.chrome;
    return { ...x, sig: fingerprint(json ?? null) };
  });
  writeFileSync(out, `${JSON.stringify(list, null, 2)}\n`);
}

/** Everything still wrong with the app as it stands, in words — what would stop a build. */
function remaining(): string[] {
  checkAll();
  const failed = [...pieces.values()].filter((p) => p.state === 'failed' || p.errors.length || p.zod.length).map((p) => `${p.key}: ${p.errors[0] ?? p.zod[0] ?? 'failed'}`);
  const missing = plan.pages.filter((pg) => !pieces.has(pieceKey('page', pg.id))).map((pg) => `page:${pg.id}: never written`);
  const v = whole ? wholeCheck() : last;
  const loose = v.errors.filter((e) => !keyOf(e.owner)).map((e) => `${pointer(e.where)}: ${e.message}`);
  return [...failed, ...missing, ...loose, ...(v.ran ? [] : ['the generator could not read the app'])];
}

/**
 * The end of a build, resolved instead of stopped: the demo data repaired, a writer's addition the check refuses
 * backed out, every piece still failing through the ladder — in rounds, until nothing is left or nothing changes.
 * Returns what is still wrong (a workflow, the plan itself): only that stops a build, as `unresolved`.
 */
/** The whole check (data model and all) of the app as it stands; at the end, not run again on what it last saw. */
let wholeMemo: { key: string; v: Verdict } | null = null;
function wholeCheck(): Verdict {
  const m = assemble();
  const key = endChecks ? checkKey(m) : '';
  if (endChecks && wholeMemo?.key === key) return wholeMemo.v;
  const v = whole!.checkWithModel(m).verdict;
  if (endChecks) wholeMemo = { key, v };
  return v;
}

/**
 * The demo data repaired to fit the app as it stands (seed-fix.ts, ~2 s on a 24-page app): run once every page is ready,
 * while the last writer finishes its turn, and at the end only if the app changed since (`repairedKey`).
 */
let repairedKey = '';
function repairData(a: Args): number {
  if (!whole) return 0;
  if (checkKey(assemble()) === repairedKey) return 0;
  const n = repairDemoData(ROOT, a.slug, whole, assemble(), log).length;
  if (n) checkEpoch++;
  repairedKey = checkKey(assemble());
  return n;
}

async function resolveAll(a: Args, rounds = 2): Promise<string[]> {
  for (let round = 1; round <= rounds && !abort.signal.aborted; round++) {
    const r0 = Date.now();
    const acted = repairData(a) + backOut();
    if (acted) checkEpoch++;
    const r1 = Date.now();
    checkAll();
    await settle();
    const r2 = Date.now();
    await ladder();
    await settle();
    const r3 = Date.now();
    const left = remaining();
    log(`end: resolve round ${round} — repair ${((r1 - r0) / 1000).toFixed(1)} s, check ${((r2 - r1) / 1000).toFixed(1)} s, ladder ${((r3 - r2) / 1000).toFixed(1)} s, remaining ${((Date.now() - r3) / 1000).toFixed(1)} s`);
    if (!left.length) return [];
    log(`resolve round ${round}: ${left.length} left — ${left.slice(0, 3).join(' · ')}`);
    if (!acted && round > 1) break;
  }
  return remaining();
}

/* ---------- progress: what a stopped build keeps, and continues from ---------- */

/** Every piece the checker accepted, and what the writers added around them, saved to the job folder. */
function keepProgress() {
  const at = progressAt!;
  const accepted: SavedPiece[] = [...pieces.values()]
    .filter((p) => p.state === 'ready' && !p.errors.length && !p.zod.length && !JSON.stringify(p.json ?? null).includes(STUB))
    .map((p) => ({ key: p.key, kind: p.kind, name: p.name, json: p.json }));
  saveProgress(at.dir, {
    v: 1, job: at.job, slug: at.slug, savedAt: new Date().toISOString(), basis: basisOnDisk(ROOT, at.slug), total: plan.pages.length,
    pieces: accepted, styles: Object.fromEntries(styles), pageWidths, labelsAdded, patches: Object.fromEntries(patches),
    ...(simplified.size ? { simplified: Object.fromEntries(simplified) } : {}),
  });
}

/**
 * "Continue from here": what the stopped build had accepted comes back — checked again like anything put now (what no
 * longer passes goes to fixers with a fresh budget) — and the writers write only what is left. From its progress.json
 * when the spec is unchanged; for a build that stopped after writing the app (`--resume-manifest`), from the pages in
 * the manifest it wrote (its named styles, labels and record keys are already in it). Returns the pages restored.
 */
function restoreProgress(a: Args): number {
  const saved = a.resumeFrom ? loadProgress(a.resumeFrom) : null;
  const from: SavedPiece[] = [];
  if (saved && saved.slug === a.slug && saved.basis === basisOnDisk(ROOT, a.slug)) {
    from.push(...saved.pieces);
    for (const [k, v] of Object.entries(saved.styles ?? {})) styles.set(k, v);
    if (saved.pageWidths) pageWidths = saved.pageWidths;
    Object.assign(labelsAdded, saved.labelsAdded ?? {});
    for (const [k, v] of Object.entries(saved.patches ?? {})) patches.set(k, v as Record<string, unknown>);
    for (const [k, v] of Object.entries(saved.simplified ?? {})) simplified.set(k, v);
  } else if (a.resumeManifest) {
    const fe = manifest.frontend ?? {};
    for (const p of (fe.pages ?? []) as { id: string }[]) from.push({ key: pieceKey('page', p.id), kind: 'page', name: p.id, json: p });
    for (const [n, v] of Object.entries((fe.views ?? {}) as Record<string, unknown>)) from.push({ key: pieceKey('view', n), kind: 'view', name: n, json: v });
    for (const [s, d] of Object.entries((fe.surfaces ?? {}) as Record<string, { chrome?: unknown }>)) if (d?.chrome) from.push({ key: pieceKey('chrome', s), kind: 'chrome', name: s, json: d.chrome });
    if (fe.notFound) from.push({ key: NF, kind: 'notFound', name: '404', json: fe.notFound });
  } else {
    if (a.resumeFrom) log(`resume: nothing to continue from in ${a.resumeFrom} (no progress, or the spec changed) — building from the start`);
    return 0;
  }
  let pages = 0;
  for (const sp of from) {
    if (sp.kind === 'page' && !pageOf(sp.name)) continue; // no longer in the plan
    if (sp.kind === 'chrome' && !plan.surfaces[sp.name]) continue;
    if (JSON.stringify(sp.json ?? null).includes(STUB)) continue;
    // a simplified page stays one (its badge, and the Build page's "Redesign it" list)
    pieces.set(sp.key, { key: sp.key, kind: sp.kind, name: sp.name, json: sp.json, by: simplified.has(sp.key) ? 'fallback' : 'restored', zod: [], errors: [], state: 'ready', attempts: 0, fixing: false });
    if (sp.kind === 'page') pages++;
  }
  for (const p of pieces.values()) announce(p);
  log(`resume: ${pages} of ${plan.pages.length} pages and ${pieces.size - pages} other pieces put back from ${saved ? 'progress.json' : 'the manifest'}`);
  return pages;
}

/* ---------- writers ---------- */

/** What a page costs a writer to put, by its kind: characters of its JSON, the mean over earlier builds. */
const PAGE_WEIGHT: Record<string, number> = { home: 5200, dashboard: 4000, content: 3300, record: 2800, list: 1300, auth: 1250, settings: 1050, form: 1000, inbox: 350 };
const weightOf = (p: ScreenPage) => PAGE_WEIGHT[p.kind] ?? 1500;
/** An area's header and footer (the writer of an area's first group puts them too). */
const CHROME_WEIGHT = 1800;

/**
 * The plan's pages in groups that all start at once — at most WRITERS of them, about three pages each, shared out
 * to the areas by their number of pages. In each area the pages people judge an app by (CAREFUL) come first; the first
 * group of an area also writes its header and footer. Every writer runs at the generation effort (models.ts).
 *
 * How many groups an area has is fixed by that split. Which pages share a group is then chosen by weight (a home page is
 * five times an inbox), so the groups take about the same time and the slowest writer is short: the pages of the careful
 * groups and of the routine ones are each shared out among their groups, heaviest first, each to the lightest group. The
 * home page stays with the header. `lead`: the page the Build page says it starts with: its area comes first and the page
 * first in it, kept in that area's first group, so the first writer in the queue (slot 0, which starts first) begins with it.
 */
function groupsOf(pl: ScreensPlan, lead?: string): Writer[] {
  const out: Writer[] = [];
  const first = pl.pages.find((p) => p.id === lead);
  const surfaces = [...new Set(pl.pages.map((p) => p.surface))].sort((a, b) => Number(b === first?.surface) - Number(a === first?.surface));
  const target = Math.min(WRITERS, Math.max(1, Math.ceil(pl.pages.length / 3)));
  for (const s of surfaces) {
    const pages = pl.pages.filter((p) => p.surface === s);
    const sorted = [...pages.filter((p) => CAREFUL.has(p.kind)), ...pages.filter((p) => !CAREFUL.has(p.kind))].sort((a, b) => Number(b === first) - Number(a === first));
    const n = Math.min(pages.length, Math.max(1, Math.round((target * pages.length) / pl.pages.length)));
    const size = Math.ceil(pages.length / n);
    const chunks: ScreenPage[][] = [];
    for (let i = 0; i * size < sorted.length; i++) chunks.push(sorted.slice(i * size, (i + 1) * size));
    const medium = chunks.map((c, i) => i === 0 || c.some((p) => CAREFUL.has(p.kind)));
    const mediumPages = new Set(chunks.filter((_, i) => medium[i]).flat());
    const mediumBins = medium.filter(Boolean).length;
    const lowBins = chunks.length - mediumBins;
    const share = (items: ScreenPage[], bins: number, pinned: ScreenPage[], preload: number): ScreenPage[][] => {
      const loads = Array.from({ length: bins }, (_, i) => (i === 0 ? preload : 0));
      const groups: ScreenPage[][] = Array.from({ length: bins }, () => []);
      for (const p of pinned) { groups[0].push(p); loads[0] += weightOf(p); }
      for (const p of [...items].filter((x) => !pinned.includes(x)).sort((a, b) => weightOf(b) - weightOf(a) || sorted.indexOf(a) - sorted.indexOf(b))) {
        const at = loads.indexOf(Math.min(...loads));
        groups[at].push(p);
        loads[at] += weightOf(p);
      }
      return groups.map((g) => g.sort((a, b) => sorted.indexOf(a) - sorted.indexOf(b)));
    };
    const homes = [...mediumPages].filter((p) => p.kind === 'home');
    // the lead page (sorted first) stays in the area's first group with the header, so the first writer begins with it
    const pinned = [...new Set([...(first && first.surface === s && mediumPages.has(first) ? [first] : []), ...(homes.length ? homes : sorted.slice(0, 1))])];
    const groups = [
      ...share([...mediumPages], mediumBins, pinned, CHROME_WEIGHT),
      ...(lowBins ? share(sorted.filter((p) => !mediumPages.has(p)), lowBins, [], 0) : []),
    ];
    groups.forEach((part, i) => {
      out.push({ id: `w${out.length + 1}`, label: `${areaName(s)}${groups.length > 1 ? ` ${i + 1}/${groups.length}` : ''}`, surface: s, pages: part, chrome: i === 0, done: false });
    });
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
  // each page with its site map (the Spec's mappers decided its sections): the writer implements it, top to bottom
  const mapOf = (p: ScreenPage) => (p.map?.sections.length
    ? `\n   Its sections, in order (the site map — build exactly these):\n${p.map.sections.map((x, j) => `   ${j + 1}. ${x.title} — ${x.intent}${x.shows ? ` · shows ${x.shows.entity}: ${x.shows.fields.join(', ')}${x.shows.filter ? ` (${x.shows.filter})` : ''}` : ''}${x.actions?.length ? ` · actions: ${x.actions.join(', ')}` : ''}${x.links?.length ? ` · leads to: ${x.links.join(', ')}` : ''}${x.uses?.length ? ` · built with: ${x.uses.join(', ')}` : ''}`).join('\n')}`
    : '');
  const lines = w.pages.map((p, i) => `${i + 1}. \`${p.id}\` — ${p.title} · ${p.path}${p.roles ? ` · roles ${p.roles}` : ''} · ${p.kind}${p.entity ? ` of ${p.entity}` : ''} — ${p.about}${p.components?.length ? ` · holds: ${p.components.join(', ')}` : ''}${mapOf(p)}`);
  // an element a section is built with that the writers' reference left out (the data model changed after the map): its reference here
  const unseen = [...new Set(w.pages.flatMap((p) => p.map?.sections.flatMap((x) => x.uses ?? []) ?? []))].filter((el) => !writerUsable(el));
  const reference = unseen.length ? `\n\nThe reference of ${unseen.map((el) => `\`${el}\``).join(', ')}, which your sections are built with:\n${elementReference(ROOT, unseen)}` : '';
  // the person's components on these pages: each with the element that delivers it, and an example node
  const comps = componentsForPage([...new Set(w.pages.flatMap((p) => p.components ?? []))], planned);
  const area = plan.surfaces[w.surface];
  const staff = area?.layout === 'console';
  const load = area && area.layout !== 'storefront' ? menuLoad(plan, w.surface) : null;
  // a signed-in area is drawn in its frame: the frame says where the navigation, the account control and the page title live
  const frame = frameOf(w.surface);
  const sideMenu = frame
    ? `\nThis area's frame: ${frame.text}. Set "frame": "${frame.id}" in its chrome, and compose exactly that shape — the checker refuses a chrome that isn't its frame.${frame.swapped ? ` (Its menu has ${load?.links} links for ${load?.role}: more than a "${frame.swapped}" frame holds, so it is drawn as "${frame.id}" instead.)` : ''} The menu is "${area!.menu ?? ''}"; the account control holds the person's own links only.`
    : '';
  void HEADER_LINKS_MAX;
  const chrome = w.chrome
    ? `\nYou also design the header and footer of the "${w.surface}" area: set them first with set_chrome (surface "${w.surface}"), composed from the chrome blocks in your own markup — ${frame ? 'in its frame (below); a one-line status strip or no footer' : 'exactly as the drawn Header, Account control and Footer directions say'}.${area?.access === 'public' ? ' Add the 404 page there too (not_found).' : ''}`
    : '';
  const chromeWithMenu = chrome ? `${chrome}${sideMenu}` : '';
  const home = w.pages.some((p) => p.id === openingPage())
    ? `\n\`${openingPage()}\` opens the app: compose it as the drawn Home page direction says, with the drawn Section rhythm — never the hero formula.`
    : '';
  // the pages people land on once signed in: each built for that role's main job, in the drawn shape
  const lands = landingPages();
  const workHome = optionOf('workHome', seedIds.workHome)?.text;
  const landing = w.pages
    .filter((p) => lands.has(p.id) && p.id !== openingPage())
    .map((p) => `\n\`${p.id}\` is where ${Object.entries(plan.auth?.landing ?? {}).filter(([, id]) => id === p.id).map(([r]) => r).join(', ')} land once signed in: build it for their main job${workHome ? ` as the First screen line says — ${workHome}` : ''}. Never a row of KPI tiles by habit.`)
    .join('');
  if (!w.pages.length) return `You write no pages — only the header and footer of the "${w.surface}" area.${chromeWithMenu}\nSet them now, then call done.`;
  return `Your pages, in this order (area "${w.surface}"):\n${lines.join('\n')}\n${chromeWithMenu}${home}${landing}${comps}${reference}\nPut them now, two or three to a turn (several put_page calls in one message), then call done.`;
}

/** The kit elements whose full reference the writers' pack holds (set with the pack): what the app can use, by the mappers' rule. */
let writerUsable: (el: string) => boolean = () => true;

/**
 * The kit elements the writers get the full reference of: what this app's data model and plan can show (the rule its mappers
 * were held to: the plan's areas and labels with the manifest's records), what the person asked for, and the blocks of the
 * frames its signed-in areas are drawn in (a `dualSide`, a `tabBar`, breadcrumbs and a launcher home).
 */
function writerElements(m: Manifest): (el: string) => boolean {
  const frames = Object.keys(plan.surfaces).map((id) => frameOf(id)?.id).filter((f): f is string => !!f);
  const frameEls = frames.flatMap((f) => [...((FRAMES as Record<string, FrameSpec>)[f]?.needs ?? []).map((n) => n.el), ...(f === 'launcher' ? ['launcher'] : [])]);
  return usableElements(planManifest(m, plan, []), [...planned.flatMap((c) => componentEls(c.id)), ...frameEls]);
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
      lane(w.id, { state: 'working', text: `Writing ${title}`, page: id });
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
  // its pages, in its order: the area's header and footer first (its task sets them first), each page by id; a change writes any page and lists none
  const mine = w.surface === '*' ? undefined : [...(w.chrome ? [`area:${w.surface}`] : []), ...w.pages.map((p) => p.id)];
  lane(w.id, { label: w.label, model: modelLabel(modelFor('BUILD')), state: 'working', text: `Starting on ${w.pages.length} page${w.pages.length === 1 ? '' : 's'}`, page: undefined, pages: mine });
  const agent: Agent = {
    name: `writer ${w.id.slice(1)}`, model: modelFor('BUILD'), effort: effort('GENERATE'), maxTurns: w.pages.length * 2 + 8,
    // an hour when the Preview's changes run on the same model: they start from this same prompt (saved by main). On
    // another model they have a cache of their own, and the default five minutes is cheaper (an hour's write costs 2× input)
    ...(modelFor('BUILD') === modelFor('CHANGE') ? { cache: '1h' as const } : {}),
    system, tools: writerTools(w), onDraft: draftOf(w), onStart,
    // `done` accepted: everything is put, and no model call is paid to hear it
    endAfter: (tool) => tool === 'done',
  };
  try {
    await run(agent, writerTask(w), w.id);
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`${w.id}: ${(e as Error).message}`);
  }
  const left = w.pages.filter((p) => !pieces.has(pieceKey('page', p.id))).length;
  lane(w.id, { state: left ? 'failed' : 'done', text: left ? `${left} page${left === 1 ? '' : 's'} not written` : `${w.pages.length} page${w.pages.length === 1 ? '' : 's'} written`, page: undefined });
  activity();
}

/* ---------- the app's context, for every writer and fixer ---------- */

/** The small parts the kit draws this app's way (design.house): told to the writers so they leave them to the kit. */
function houseLine(seed: Record<string, string>): string {
  const said = [seed.tabMore, seed.brandMark, seed.formActions, seed.backLink, seed.smallPrint].filter(Boolean);
  return said.length ? `- Small parts, drawn by the kit for this app (set once in design.house; never rebuild them in markup or restyle them into another shape): ${said.join('; ')}` : '';
}

/** The drawn direction as the writers read it: every axis, and the person's own words first when they described the look. */
function directionText(look: (LookFile & { seed?: Record<string, string> | null }) | null): string {
  const seed = look?.seed;
  if (!seed) return '';
  const ids = (look?.seedIds ?? {}) as SeedIds;
  const props = ids.account ? accountProps(ids.account) : undefined;
  const line = (label: string, text?: string) => (text ? `- ${label}: ${text}` : '');
  const words = look?.fromPerson && brief.design.direction?.trim();
  const site = publicSiteOf(brief);
  return [
    '## Direction for the pages',
    words ? `The person described the look they want: "${brief.design.direction.trim()}". Their words win on every point they cover (the header, footer, account control or home page included); the lines below fill only what they left open.` : 'Drawn for this app so it looks like no other Studio app: follow it.',
    site !== 'none' ? line('Header (public pages)', seed.header) : '',
    line('Account control', seed.account && `${seed.account}${props ? ` — accountMenu: ${Object.entries(props).map(([k, v]) => `${k} ${v}`).join(' · ')}` : ''}`),
    site !== 'none' ? line('Footer (public pages)', seed.footer) : '',
    line('Frame of the staff areas', optionOf('navigation', seedIds.navigation)?.text ?? seed.navigation),
    line('Frame of the customer area', optionOf('accountFrame', seedIds.accountFrame)?.text),
    line('First screen after sign-in', optionOf('workHome', seedIds.workHome)?.text),
    site === 'site' ? line('Home page (the public website)', seed.home) : '',
    site === 'site' ? line('Section rhythm', seed.rhythm) : '',
    line('Sign-in page', site === 'none' ? seed.signIn && `${seed.signIn} (the app opens on it, at "/")` : seed.signIn),
    line('Reports pages (KPIs, for people who watch numbers)', seed.dashboard),
    line('Lists', seed.list),
    line('Record pages', seed.record),
    line('Forms', seed.form),
    line('Sign-in page: the invitation to register (only in an app people can join)', seed.invite && `${seed.invite}. Write it this way and nowhere else on the page`),
    houseLine(seed),
    line('Page headings', seed.pageHeader && `${seed.pageHeader} — the app's pageHeader preset carries it: leave variant and size off each pageHeader`),
    line('Conversations', seed.chat),
    line('Boards', seed.board),
    line('Schedules (bookings over time)', seed.schedule && `${seed.schedule} — the app's schedule preset carries it: leave variant off each schedule`),
    line('Calendars (choosing days)', seed.calendar && `${seed.calendar} — the app's calendar preset carries it: leave variant off each calendar`),
    line('Plans with dates', seed.plan),
    line('Notifications page', seed.inbox),
    line('Files on records', seed.files),
    words ? '' : line('Character', seed.character),
  ].filter(Boolean).join('\n');
}

/** Other Studio apps' headers, footers, home pages and first screens' headings, one line each: a new app never repeats an arrangement. */
function takenStructures(): string {
  const others = otherStructures(ROOT, brief.app?.slug ?? '', 12);
  if (!others.length) return '';
  const heads = (o: (typeof others)[number]) => o.structure.headings ?? [];
  // "Today's kitchen", "Today at the desk", "Today's jobs": the habit every staff home fell into, unless the person asked for it
  const today = others.filter((o) => heads(o).some((h) => /^today\b/i.test(h))).length;
  const asked = brief.design.fromPerson && /\btoday\b/i.test(brief.design.direction ?? '');
  return [
    '## Frames, chrome and first screens other Studio apps already have — never the same arrangement',
    ...others.map((o) => `- ${o.slug}: ${Object.entries(o.structure.frames ?? {}).map(([k, v]) => `${k === 'console' ? 'staff' : 'customer'} frame ${v}`).join(' · ')}${o.structure.frames && Object.keys(o.structure.frames).length ? ' · ' : ''}header ${o.labels.header ?? o.structure.header} · account ${o.labels.account ?? o.structure.account} · footer ${o.labels.footer ?? o.structure.footer} · home ${o.labels.home ?? o.structure.home.join(' / ')}${o.structure.dashboard.length ? ` · first screen ${o.structure.dashboard.join(' / ')}` : ''}${heads(o).length ? ` · first screens headed ${heads(o).map((h) => `“${h}”`).join(', ')}` : ''}`),
    `A first screen's heading (the pageHeader or h1 of the page a role lands on) is in this business's own words, never one of those above${today >= 2 && !asked ? `, and it doesn't open with “Today” (${today} of these ${others.length} apps' first screens do): where the plan's title does, give the pageHeader a title of its own` : ''}.`,
    ...takenPhotos(others.map((o) => o.slug)),
  ].join('\n');
}

/** The photos the newest apps already show (the owner's first): a new app never puts the same photo on its sign-in or home page. */
function takenPhotos(slugs: string[]): string[] {
  const seen = new Set<string>();
  for (const slug of slugs) {
    try {
      for (const m of readFileSync(path.join(ROOT, 'specs', slug, `${slug}.manifest.json`), 'utf8').matchAll(/unsplash:[A-Za-z0-9_-]+/g)) seen.add(m[0]);
    } catch { /* an app with no manifest yet */ }
  }
  if (!seen.size) return [];
  return [`Photos those apps already show — never use one of these; choose another photo of this business: ${[...seen].slice(0, 60).join(', ')}.`];
}

/** What the look agent decided the design means: every writer holds to it, so pages written at once read as one app. */
function artText(look: LookFile): string {
  const art = look?.art;
  if (!art) return '';
  return [
    '## The design language (every page follows it)',
    `The idea: ${art.idea}`,
    art.language,
    `In this app:\n- A dashboard: ${art.pages.dashboard}\n- A list: ${art.pages.list}\n- A record: ${art.pages.record}\n- A form: ${art.pages.form}`,
    `Signature drawings, placed with { "el": "use", "view": "<name>" }:\n${art.signature.map((s) => `- ${s.name}: ${s.use}`).join('\n')}`,
  ].join('\n\n');
}

function appContext(spec: ReturnType<typeof specOnDisk>, look: (LookFile & { seed?: Record<string, string> | null }) | null): string {
  const d = (manifest.frontend?.design ?? {}) as Record<string, unknown>;
  const entities = (planManifest(manifest, plan, users()).backend.entities as RawEntity[]);
  const roles = (manifest.backend?.roles ?? []) as RawRole[];
  const presets = Object.fromEntries(Object.entries((d.elements ?? {}) as Record<string, Record<string, unknown>>).map(([k, v]) => [k, v?.variant ?? 'preset']));
  const seed = look?.seed ?? null;
  return [
    '# This app',
    `## The brief\n${JSON.stringify(brief)}`,
    `## Roles\n${JSON.stringify(roleWords(roles, admin))}`,
    `## The plan: every page (id · area · path · title · roles · kind — what it is for)\n${plan.pages.map((p) => `- ${p.id} · ${p.surface} · ${p.path} · ${p.title}${p.roles ? ` · ${p.roles}` : ''} · ${p.kind}${p.entity ? ` of ${p.entity}` : ''} — ${p.about}`).join('\n')}`,
    `## Areas, navigation, menus, sign-in and labels (fixed by the plan)\n${JSON.stringify({ surfaces: plan.surfaces, navbar: plan.navbar, menus: plan.menus, auth: plan.auth, labels: plan.labels })}`,
    `## Records: fields, access and list/form keys\n${JSON.stringify(compactEntities(entities))}`,
    `## Workflows: states, moves (who may make each, and the inputs it takes), procedures\n${JSON.stringify(compactWorkflows(Object.values(spec.files), { effects: true }))}`,
    `## The look (approved: use it, never change it)\nTheme: ${JSON.stringify(manifest.frontend?.theme)} · brand: ${JSON.stringify(manifest.frontend?.brand)}\nNamed styles (use as "@name" in any class): ${JSON.stringify(d.styles ?? {})}\nElement presets (design.elements, by element → variant): ${JSON.stringify(presets)}${d.page ? `\nPage widths (design.page): ${JSON.stringify(d.page)}` : ''}`,
    `## Demo data (in the database already)\nSign-ins, one per role: ${spec.users.filter((u, i) => spec.users.findIndex((x) => x.role === u.role) === i).map((u) => `${u.role}: ${u.firstName} ${u.lastName} ${u.email}`).join(' · ')}\nRows: ${catalogCounts(spec.catalog)}`,
    seed ? directionText(look) : '',
    artText(look),
    takenStructures(),
  ].filter(Boolean).join('\n\n');
}

/* ---------- a change, from the Preview's chat ---------- */

/** Exit code for a change this runner can't make (no screens plan, or an app the checker already refuses): the Builder makes it. */
const NOT_MINE = 3;

/** The app before the change (parsed, and the file as it was), the manifest file and the app's slug. */
let original: Manifest = null;
let originalText = '';
let manifestFile = '';
let changeSlug = '';
/** Pages this change added: each must be written (put_page) before it is done. */
const added = new Set<string>();
/** Set by needs_data_change: the data change the request needs (nothing is changed; the run ends). */
let needsData: string | null = null;
/** done's title for the version card; the agent's last words (its answer, if it never calls done). */
let doneTitle = '';
let lastSay = '';
/** The page the person is looking at (--page), matched against the plan. */
let lookingAt: ScreenPage | null = null;
let shots: ChangeShots | null = null;

/** Words for the person: no markdown. */
const words = (s: string | undefined, max = 600) => (s ?? '').replace(/[`*#]/g, '').trim().slice(0, max);

/* ---------- a change: its steps, as the chat lists them ---------- */

let stepCount = 0;
/** put_page calls being written, by page id: the step that says so (it ends when the call returns). */
const drafting = new Map<string, string>();
/** Tool calls whose put_page has been seen, and per page how many were drafted and how many ran. */
const drafted = new Set<string>();
const callsOf = new Map<string, number>();
const putsOf = new Map<string, number>();
/** A fixer at work on a piece, by piece key: its step. */
const fixSteps = new Map<string, string>();

/** One step of a change (the same id again moves it on); returns its id. Nothing in a build. */
function step(verb: StepVerb, label: string, state: 'run' | 'ok' | 'fail', o: { id?: string; page?: StepPage; detail?: string } = {}): string {
  if (!changing) return '';
  const id = o.id || `s${++stepCount}`;
  emit({ type: 'step', id, verb, label, state, ...(o.page ? { page: o.page } : {}), ...(o.detail ? { detail: o.detail.replace(/\s+/g, ' ').slice(0, 300) } : {}) });
  return id;
}

/** A page of the plan, as a step names it. */
function stepPage(id: string): StepPage | undefined {
  const p = pageOf(id);
  return p ? { id, title: pageTitle(p.title, id), path: p.path } : undefined;
}

/** What set_frontend and get_frontend touch, by the pointer's first key: the step's icon and words. */
const FRONTEND: Record<string, { verb: StepVerb; set: string; read: string }> = {
  menus: { verb: 'menu', set: 'Changed the menu', read: 'Read the menus' },
  surfaces: { verb: 'menu', set: 'Changed the menu', read: 'Read the areas' },
  navbar: { verb: 'menu', set: 'Changed the navigation', read: 'Read the navigation' },
  footer: { verb: 'menu', set: 'Changed the footer', read: 'Read the footer' },
  text: { verb: 'text', set: 'Changed the wording', read: 'Read the wording' },
  labels: { verb: 'text', set: 'Changed the wording', read: 'Read the labels' },
  brand: { verb: 'text', set: 'Changed the name and logo', read: 'Read the name and logo' },
  theme: { verb: 'look', set: 'Changed the look', read: 'Read the look' },
  design: { verb: 'look', set: 'Changed the look', read: 'Read the look' },
};

/**
 * A change's tool, reporting its step when it returns (put_page's started while it was being written). After
 * needs_data_change every tool but done is refused: the request went to the Spec page.
 */
function stepped(t: AnyTool): AnyTool {
  return {
    ...t,
    handler: async (args: unknown, extra: unknown) => {
      if (needsData && t.name !== 'done' && t.name !== 'needs_data_change') return reply('Refused: this request went to the Spec page — stop now.', true);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tool input
      const input = (args ?? {}) as Record<string, any>;
      const gone = t.name === 'remove_page' ? stepPage(String(input.id)) : undefined;
      const r = await t.handler(args as never, extra);
      try {
        stepOf(t.name, input, r, gone);
      } catch (e) {
        log(`step ${t.name}: ${(e as Error).message}`);
      }
      return r;
    },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tool input
function stepOf(name: string, input: Record<string, any>, r: { isError?: boolean; content?: unknown[] }, gone?: StepPage) {
  const ok = !r.isError;
  if (name === 'put_page') {
    const id = String(input.page?.id ?? '');
    putsOf.set(id, (putsOf.get(id) ?? 0) + 1);
    const sid = drafting.get(id);
    drafting.delete(id);
    const page = stepPage(id);
    if (!page || (!ok && !sid)) return;
    const why = String((r.content?.[0] as { text?: string } | undefined)?.text ?? '').replace(/^Refused:\s*/, '');
    step('edit', ok ? `${added.has(id) ? 'Wrote' : 'Edited'} ${page.title}` : `Couldn’t change ${page.title}`, ok ? 'ok' : 'fail', { id: sid, page, ...(ok ? {} : { detail: why }) });
    return;
  }
  if (!ok) return; // a refused call is tried again, and changed nothing
  switch (name) {
    case 'get_page': {
      const page = stepPage(String(input.id));
      if (page) step('read', `Read ${page.title}`, 'ok', { page });
      return;
    }
    case 'get_frontend': {
      const root = String(input.pointer ?? '').split('/')[1] ?? '';
      step('read', FRONTEND[root]?.read ?? 'Read the app', 'ok');
      return;
    }
    case 'set_frontend': {
      const root = String(input.pointer ?? '').split('/')[1] ?? '';
      const f = FRONTEND[root] ?? FRONTEND.design;
      step(f.verb, f.set, 'ok');
      break;
    }
    case 'put_style':
      step('look', 'Changed the look', 'ok');
      break;
    case 'set_chrome':
      step('edit', 'Changed the header and footer', 'ok');
      break;
    case 'put_view':
      step('edit', 'Changed a part several pages share', 'ok');
      break;
    case 'put_label':
      step('text', 'Changed the labels', 'ok');
      break;
    case 'patch_entity':
      step('edit', `Changed what ${String(input.model)} lists and forms show`, 'ok');
      break;
    case 'add_page': {
      const page = stepPage(String(input.id));
      if (page) step('add', `Added ${page.title}`, 'ok', { page });
      return;
    }
    case 'remove_page':
      if (gone) step('remove', `Removed ${gone.title}`, 'ok', { page: gone });
      return;
    case 'needs_data_change':
      step('data', 'Needs a change to the data', 'ok');
      return;
    default:
      return;
  }
  // a change beyond one page (the look, a menu, the words): a picture of the person's page before it lands
  focusShot();
}

/** put_page while it is written: its step starts (the preview goes to the page), and the page's before-picture. */
function changeDraft() {
  return (name: string, input: string, block: string) => {
    if (name !== 'put_page' || drafted.has(block)) return;
    const page = (partialJson(input) as { page?: Record<string, unknown> } | undefined)?.page;
    const id = typeof page?.id === 'string' ? page.id : null;
    const sp = id ? stepPage(id) : undefined;
    if (!id || !sp) return;
    drafted.add(block);
    // the call already ran (the SDK runs it before its last drafts are read): its step is written
    const calls = (callsOf.get(id) ?? 0) + 1;
    callsOf.set(id, calls);
    if ((putsOf.get(id) ?? 0) >= calls || drafting.has(id)) return;
    // a page this change added isn't in the running app yet: nowhere to go
    const fresh = added.has(id);
    drafting.set(id, step('edit', `${fresh ? 'Writing' : 'Editing'} ${sp.title}`, 'run', fresh ? {} : { page: sp }));
    beforeShot(id);
  };
}

/* ---------- a change: pictures before and after ---------- */

/** A page of a manifest, as a picture names it. */
function shotPageOf(m: Manifest, id: string): ShotPage | null {
  const p = ((m?.frontend?.pages ?? []) as { id: string; title?: unknown; path: string; surface: string; roles?: string }[]).find((x) => x.id === id);
  return p ? { id, title: pageTitle(p.title ?? pageOf(id)?.title, id), path: p.path, surface: p.surface, ...(p.roles ? { roles: p.roles } : {}) } : null;
}

/** A page of the app as it was, photographed before the change first reaches it (never after: it isn't "before" then). */
function beforeShot(id: string) {
  if (!shots || live.all || live.pages.has(id)) return;
  const p = shotPageOf(original, id);
  if (p) shots.before(p);
}

/** For a change beyond one page: the page the person is looking at, else the public site's home page. */
function focusShot() {
  if (!shots || live.all) return;
  const surfaces = Object.values((original?.frontend?.surfaces ?? {}) as Record<string, { access?: string; home?: string }>);
  const id = (lookingAt && !lookingAt.path.includes('[') ? lookingAt.id : null) ?? surfaces.find((s) => s.access === 'public')?.home ?? surfaces[0]?.home;
  if (id) beforeShot(id);
}

/** Who may open a page of this app (its area's access and its own roles, groups expanded): [] for anyone. */
function rolesFor(m: Manifest) {
  const groups = (m?.backend?.groups ?? {}) as Record<string, string>;
  const expand = (expr: string | undefined, depth = 0): string[] =>
    !expr || expr === 'public' || depth > 4
      ? []
      : [...new Set(expr.split('|').map((s) => s.trim()).filter(Boolean).flatMap((r) => (r.startsWith('@') ? expand(groups[r.slice(1)], depth + 1) : [r])))].filter((r) => r !== 'system');
  return (p: ShotPage) => {
    const area = expand((m?.frontend?.surfaces?.[p.surface] as { access?: string } | undefined)?.access);
    const own = expand(p.roles);
    if (area.length && own.length) {
      const both = area.filter((r) => own.includes(r));
      return both.length ? both : ['(nobody)'];
    }
    return area.length ? area : own;
  };
}

/* ---------- a change: the running app catches up while it works ---------- */

const live = {
  timer: null as ReturnType<typeof setTimeout> | null,
  running: null as Promise<void> | null,
  /** Something changed since the last update. */
  wanted: false,
  closed: false,
  /** The app as last generated (null: as it was). */
  base: null as Manifest,
  count: 0,
  /** The manifest file was written (even by an update whose generation then failed). */
  wrote: false,
  /** What has reached the running app: these pages, or every page (`all`: the look, a menu, the words). */
  pages: new Set<string>(),
  all: false,
};
const LIVE_WAIT = 1500;

/** Debounced: the update starts LIVE_WAIT after the last piece passes, one at a time, merged. */
function scheduleLive() {
  if (!changing || live.closed || needsData || abort.signal.aborted) return;
  live.wanted = true;
  if (live.timer) clearTimeout(live.timer);
  live.timer = setTimeout(pumpLive, LIVE_WAIT);
}

function pumpLive() {
  live.timer = null;
  // one at a time: a running update schedules the next when it ends; one not ready waits for the next piece or fixer
  if (live.running || !live.wanted || live.closed || !liveReady()) return;
  live.wanted = false;
  live.running = liveGen()
    .catch((e) => { log(`live update: ${(e as Error).message}`); })
    .finally(() => {
      live.running = null;
      if (live.wanted) scheduleLive();
    });
}

/** Every piece passes the checker, no fixer is at work, every page this change added is written. */
function liveReady(): boolean {
  if (fixers || fixQueue.length || !last.ran || last.errors.length) return false;
  if ([...pieces.values()].some((p) => p.zod.length || p.errors.length || p.fixing || p.state === 'failed')) return false;
  return [...added].every((id) => pieces.has(pieceKey('page', id)));
}

/** The pages that differ between two manifests, with '*' when anything beyond the pages does (it reaches every page). */
function liveDiff(prev: Manifest, next: Manifest): string[] {
  const { pages: was = [], ...wasRest } = prev.frontend as { pages?: { id: string }[] };
  const { pages: now = [], ...nowRest } = next.frontend as { pages?: { id: string }[] };
  const out: string[] = [];
  if (JSON.stringify(wasRest) !== JSON.stringify(nowRest) || JSON.stringify(prev.backend) !== JSON.stringify(next.backend)) out.push('*');
  const before = new Map(was.map((p) => [p.id, JSON.stringify(p)]));
  for (const p of now) if (before.get(p.id) !== JSON.stringify(p)) out.push(p.id);
  for (const id of before.keys()) if (!now.some((p) => p.id === id)) out.push(id);
  return out;
}

const genWhy = (g: { out: string; err: string }) => {
  const lines = `${g.out}\n${g.err}`.split('\n').map((l) => l.trim()).filter(Boolean);
  return (lines.filter((l) => /✗|error/i.test(l)).slice(-2).join(' · ') || lines.slice(-2).join(' · ')).slice(0, 300);
};

/** The app as it stands, written and generated (no seed): the preview's dev servers pick it up by themselves. */
async function liveGen() {
  const m = assemble();
  const changed = liveDiff(live.base ?? original, m);
  if (!changed.length) return;
  // what is about to change, photographed from the app as it still is
  if (changed.includes('*')) focusShot();
  const kept = new Set((m.frontend.pages as { id: string }[]).map((p) => p.id));
  for (const id of changed) if (kept.has(id)) beforeShot(id);
  await shots?.settled();
  if (live.closed || needsData || abort.signal.aborted) return;
  const id = step('update', 'Updating your app', 'run');
  writeFileSync(manifestFile, `${JSON.stringify(m, null, 2)}\n`);
  live.wrote = true;
  const gen = await cli(['app:gen', changeSlug]);
  if (gen.code !== 0) {
    const why = genWhy(gen);
    log(`live app:gen failed: ${why}`);
    step('update', 'Couldn’t update your app yet', 'fail', { id, detail: why });
    return;
  }
  live.base = m;
  live.count++;
  for (const x of changed) {
    if (x === '*') live.all = true;
    else live.pages.add(x);
  }
  step('update', 'Updated your app', 'ok', { id });
  emit({ type: 'live', pages: changed });
}

/** No more updates while it works: the one running ends first. */
async function stopLive() {
  live.closed = true;
  if (live.timer) clearTimeout(live.timer);
  live.timer = null;
  await live.running;
}

/** A change that keeps nothing (an answer, a data change) after an update reached the app: the app as it was. */
async function putBack() {
  if (!live.wrote) return;
  writeFileSync(manifestFile, originalText);
  const id = step('update', 'Putting your app back', 'run');
  const g = await cli(['app:gen', changeSlug]);
  if (g.code !== 0) {
    step('update', 'Couldn’t put your app back', 'fail', { id, detail: genWhy(g) });
    fail(`The app could not be put back as it was: ${genWhy(g)}`, 2);
  }
  step('update', 'Put your app back', 'ok', { id });
  const pages = liveDiff(live.base ?? original, original);
  if (pages.length) emit({ type: 'live', pages });
}

/* ---------- a change: its own tools ---------- */

/** What set_frontend may change, by the pointer's first key (and an area's menu, /surfaces/<area>/menu). */
const SETTABLE = ['menus', 'navbar', 'footer', 'text', 'labels', 'brand', 'theme', 'design'];

/** A JSON pointer's keys ("/menus/main/0" → ["menus", "main", "0"]); null when it isn't one. */
function keysOf(ptr: string): string[] | null {
  if (!ptr.startsWith('/')) return null;
  return ptr === '/' ? [] : ptr.slice(1).split('/').map((k) => k.replace(/~1/g, '/').replace(/~0/g, '~'));
}

function valueAt(root: unknown, keys: string[]): unknown {
  let node = root;
  for (const k of keys) {
    if (Array.isArray(node)) node = node[Number(k)];
    else if (node && typeof node === 'object') node = (node as Record<string, unknown>)[k];
    else return undefined;
  }
  return node;
}

/**
 * Sets (or with null removes) the value at `keys` inside `root`, making the objects on the way; in a list an
 * index replaces its item, its length or "-" appends. Returns why it can't, or null.
 */
function setValueAt(root: Record<string, unknown>, keys: string[], value: unknown): string | null {
  let node: unknown = root;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    const at = `/${keys.slice(0, i + 1).join('/')}`;
    if (Array.isArray(node)) {
      const n = Number(k);
      if (!Number.isInteger(n) || n < 0 || n >= node.length) return `there is no item ${k} at /${keys.slice(0, i).join('/')}`;
      node = node[n];
    } else {
      const o = node as Record<string, unknown>;
      if (o[k] === undefined || o[k] === null) {
        if (value === null) return null; // nothing there to remove
        o[k] = /^(\d+|-)$/.test(keys[i + 1]) ? [] : {};
      }
      node = o[k];
    }
    if (!node || typeof node !== 'object') return `${at} is not an object or a list`;
  }
  const last = keys[keys.length - 1];
  if (Array.isArray(node)) {
    const n = last === '-' ? node.length : Number(last);
    if (!Number.isInteger(n) || n < 0 || n > node.length) return `there is no item ${last} in that list (it has ${node.length})`;
    if (value === null) {
      if (n < node.length) node.splice(n, 1);
    } else node[n] = value;
    return null;
  }
  const o = node as Record<string, unknown>;
  if (value === null) delete o[last];
  else o[last] = value;
  return null;
}

/** The checker's errors in a verdict that weren't there before (the app before this call), in its words. */
function newErrors(v: Verdict): string[] {
  if (!v.ran) return [v.errors[0]?.message ?? 'the generator could not read the app'];
  const had = new Set(last.errors.map((e) => `${e.where}|${e.message}`));
  return [...new Set(v.errors.filter((e) => !had.has(`${e.where}|${e.message}`)).map((e) => `${pointer(e.where)}: ${e.message}`))];
}

/**
 * A change's own tools, beside the writers': new and removed pages, the frontend's shell (menus, navigation,
 * footer, words, brand, look), a request for new data, and done with a title. Each change is checked by the
 * generator before it is kept, and rolled back when the checker refuses it.
 */
function changeTools(w: Writer): AnyTool[] {
  const fe = () => current!.frontend as Record<string, unknown>;
  return [
    def(tool('get_frontend', 'Read part of the app\'s frontend as it is now, by JSON pointer: "/menus", "/navbar", "/footer", "/text", "/labels", "/brand", "/theme", "/design" (or deeper, e.g. "/design/colors"), "/surfaces", "/views/<name>". "/" lists the keys. Pages: get_page.', { pointer: z.string() }, async ({ pointer: ptr }) => {
      const keys = keysOf(ptr);
      if (!keys) return reply('Refused: a pointer starts with "/", e.g. "/menus" or "/design/colors".', true);
      if (keys[0] === 'pages') return reply('Refused: read a page with get_page.', true);
      const now = assemble().frontend as Record<string, unknown>;
      if (!keys.length) return reply({ keys: Object.keys(now).filter((k) => k !== 'pages') });
      const v = valueAt(now, keys);
      return v === undefined ? reply(`Nothing is set at ${ptr}.`) : reply(v);
    })),
    def(tool('set_frontend', 'Change the menus, navigation, footer, wording, name and logo, or the look: a JSON pointer into the frontend and its new value (any JSON). Under "/menus", "/navbar", "/footer", "/text", "/labels", "/brand", "/theme", "/design", or an area\'s menu ("/surfaces/<area>/menu"). Use the smallest pointer that makes the change ("/design/colors/primary", "/menus/main/0/items"); in a list an index replaces its item and "-" appends; null removes the key or the item. Checked at once; refused changes are rolled back.', { pointer: z.string(), value: z.unknown() }, async ({ pointer: ptr, value }) => {
      const keys = keysOf(ptr);
      if (!keys?.length) return reply('Refused: a pointer like "/menus/main" or "/design/colors/primary".', true);
      const [root, area, key] = keys;
      const allowed = SETTABLE.includes(root) || (root === 'surfaces' && keys.length === 3 && key === 'menu' && !!plan.surfaces[area]);
      if (!allowed) return reply(`Refused: set_frontend changes ${SETTABLE.map((k) => `/${k}`).join(', ')} and an area's menu (/surfaces/<area>/menu). Pages: put_page; an area's header and footer: set_chrome; named styles: put_style.`, true);
      if (value === undefined) return reply('Refused: give the value (null removes).', true);
      const had = root in fe();
      const was = structuredClone(fe()[root]);
      const restore = () => {
        if (had) fe()[root] = was;
        else delete fe()[root];
      };
      const cant = setValueAt(fe(), keys, structuredClone(value));
      if (cant) {
        restore();
        return reply(`Refused: ${cant}.`, true);
      }
      const shape = (FrontendSchema.shape as unknown as Record<string, z.ZodType>)[root];
      const z1 = shape.safeParse(fe()[root]);
      if (!z1.success) {
        restore();
        return reply(`Refused: ${zodWhy(z1.error)}.`, true);
      }
      const fresh = newErrors(checker.check(assemble()));
      if (fresh.length) {
        restore();
        return reply(`Refused: ${fresh.slice(0, 4).join('; ')}`, true);
      }
      checkAll();
      return reply({ ok: true });
    })),
    def(tool('add_page', 'Add a page to the app: its id (lowercase letters, digits, dashes), area, path, title, roles (who may open it, when not everyone in the area), kind, the record it is about (entity) and what it is for. Then write it with put_page and link it where people will look for it (a menu or the navigation: set_frontend).', {
      id: z.string(), surface: z.string(), path: z.string(), title: z.string(), roles: z.string().optional(), kind: z.enum(PAGE_KINDS), entity: z.string().optional(), about: z.string(),
    }, async (p) => {
      if (!/^[a-z][a-z0-9-]*$/.test(p.id)) return reply('Refused: a page id is lowercase letters, digits and dashes, starting with a letter.', true);
      if (pageOf(p.id)) return reply(`Refused: there is a page "${p.id}" already — change it with put_page.`, true);
      if (!plan.surfaces[p.surface]) return reply(`Refused: there is no area "${p.surface}" (the areas: ${Object.keys(plan.surfaces).join(', ')}).`, true);
      if (!p.path.startsWith('/')) return reply('Refused: a path starts with "/".', true);
      const there = plan.pages.find((x) => x.path === p.path);
      if (there) return reply(`Refused: "${there.id}" is at ${p.path} already.`, true);
      if (p.entity && !((current!.backend?.entities ?? []) as RawEntity[]).some((e) => e.model === p.entity)) return reply(`Refused: there is no record "${p.entity}".`, true);
      const page: ScreenPage = {
        id: p.id, surface: p.surface, path: p.path, title: p.title.trim() || p.id, ...(p.roles ? { roles: p.roles } : {}),
        kind: p.kind, ...(p.entity ? { entity: p.entity } : {}), about: (p.about.trim() || `The ${p.title} page`).slice(0, 300),
      };
      plan.pages.push(page);
      (fe().pages as unknown[]).push(stubPage(page));
      const fresh = newErrors(checker.check(assemble()));
      if (fresh.length) {
        plan.pages.splice(plan.pages.indexOf(page), 1);
        fe().pages = (fe().pages as { id: string }[]).filter((x) => x.id !== p.id);
        return reply(`Refused: ${fresh.slice(0, 4).join('; ')}`, true);
      }
      added.add(p.id);
      checkAll();
      return reply({ ok: true, next: `write "${p.id}" with put_page (area "${p.surface}", path "${p.path}"), then link it where people will look for it` });
    })),
    def(tool('remove_page', 'Take a page out of the app. Take out the links to it first (a menu: set_frontend; another page: put_page): the checker refuses a removal that leaves a link to nowhere. The sign-in pages and each area\'s home page stay.', { id: z.string() }, async ({ id }) => {
      const planned = pageOf(id);
      if (!planned) return reply(`Refused: there is no page "${id}".`, true);
      if (id === plan.auth.signInPage || id === plan.auth.registerPage) return reply('Refused: the sign-in pages stay.', true);
      const home = Object.entries(plan.surfaces).find(([, s]) => s.home === id);
      if (home) return reply(`Refused: "${id}" is the home page of the "${home[0]}" area.`, true);
      const key = pieceKey('page', id);
      const piece = pieces.get(key);
      if (piece?.fixing || fixQueue.includes(key)) return reply('Refused: a fixer is at work on it — try again in a moment.', true);
      const pages = fe().pages as { id: string }[];
      const pi = plan.pages.indexOf(planned);
      const mi = pages.findIndex((x) => x.id === id);
      const was = mi >= 0 ? pages[mi] : null;
      plan.pages.splice(pi, 1);
      if (mi >= 0) pages.splice(mi, 1);
      pieces.delete(key);
      const fresh = newErrors(checker.check(assemble()));
      if (fresh.length) {
        plan.pages.splice(pi, 0, planned);
        if (was) pages.splice(mi, 0, was);
        if (piece) pieces.set(key, piece);
        return reply(`Refused: the app still points at it — ${fresh.slice(0, 4).join('; ')}`, true);
      }
      added.delete(id);
      checkAll();
      return reply({ ok: true });
    })),
    def(tool('needs_data_change', 'The request needs a change to the data model — a field, record, workflow state or rule the app doesn\'t have — which is made on the Spec page, not here. Say what it needs, in plain words. Nothing is changed and the run ends: call nothing after it.', { what: z.string() }, async ({ what }) => {
      needsData = words(what) || 'a change to the data model';
      w.done = true;
      return reply('ok — it goes to the Spec page. Stop now.');
    })),
    def(tool('done', 'Finish. summary: one or two short sentences for the person — what you changed and where to see it, or your answer. title: a 3–6 word name for this version.', { summary: z.string(), title: z.string() }, async ({ summary, title }) => {
      if (!needsData) {
        const unwritten = [...added].filter((id) => !pieces.has(pieceKey('page', id)));
        if (unwritten.length) return reply(`Not yet: write ${unwritten.join(', ')} with put_page first, or take ${unwritten.length === 1 ? 'it' : 'them'} out with remove_page.`, true);
        w.summary = summary;
        doneTitle = title;
      }
      w.done = true;
      return reply('ok — finished; stop here.');
    })),
  ];
}

/* ---------- a change: what the agent is told ---------- */

/** One earlier exchange of the Preview's chat (the worker's history.json); `images`: the labels of what the request attached. */
type Exchange = { asked: string; target?: string; images?: string[]; answered: string; title?: string; outcome: string };

function readHistory(file: string | undefined): Exchange[] {
  const raw = file ? readJson(file) : null;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x) => x && typeof x.asked === 'string')
    .slice(-8)
    .map((x) => ({
      asked: x.asked, ...(typeof x.target === 'string' && x.target ? { target: x.target } : {}), answered: typeof x.answered === 'string' ? x.answered : '', ...(typeof x.title === 'string' && x.title ? { title: x.title } : {}), outcome: typeof x.outcome === 'string' ? x.outcome : 'applied',
      ...(Array.isArray(x.images) && x.images.length ? { images: x.images.filter((l: unknown): l is string => typeof l === 'string').slice(0, 6) } : {}),
    }));
}

const OUTCOME: Record<string, string> = {
  applied: 'made — it is in the app',
  answered: 'answered — nothing changed',
  'needs-data': 'sent to the Spec page (it needs new data) — nothing changed',
  undone: 'made, then undone — it is no longer in the app',
  failed: 'didn’t make it — the app stayed as it was',
  cancelled: 'stopped before it finished — the app stayed as it was',
};

/** The plan's page at a path in the app (a [param] route matches any value there), or null. */
const pageAtPath = (at: string): ScreenPage | null => pageAt(plan.pages, at)?.page ?? null;

/** What the change agent is told after the build's own prompt: the conversation, the message, how to make it, the app as it is now. */
function changeTask(request: string, history: Exchange[], at: string | undefined, attached = '', pointed = ''): string {
  const d = design() as { styles?: Record<string, string> };
  const entities = (current?.backend?.entities ?? []) as RawEntity[];
  const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const conversation = history.length
    ? [
      '<conversation>',
      ...history.map((h, i) => `${i + 1}. They asked: "${clip(h.asked, 500)}"${earlierLabel(h.target)}${h.images?.length ? ` (with the images: ${h.images.map((l) => `‘${clip(l, 60)}’`).join(', ')})` : ''}\n   You answered: "${clip(h.answered || '(nothing)', 400)}"${h.title ? ` [${h.title}]` : ''}\n   Outcome: ${OUTCOME[h.outcome] ?? h.outcome}`),
      '</conversation>',
      'That is this conversation so far, oldest first. Read before you change: the app may have changed since (a change undone or failed, another made) — get_page and get_frontend show it as it is now.',
    ].join('\n')
    : '';
  const where = lookingAt
    ? `, on "${pageTitle(lookingAt.title, lookingAt.id)}" (page \`${lookingAt.id}\`, ${lookingAt.path.includes('[') ? `the route ${lookingAt.path}, at ${at}` : lookingAt.path}) — "this page" and "here" mean it`
    : at ? `, at ${at}` : '';
  return [
    conversation,
    `The person is looking at the running app${where}, and wrote:\n\n"${request}"`,
    pointed,
    attached,
    [
      '## How to answer',
      '- A question about the app: answer it — call done with the answer, and change nothing.',
      '- Before your first step, say in one short sentence what you will do. Between steps say little: the person sees each step as you take it.',
      '- Pages: read what you change with get_page, then put it back whole with put_page — several in one message when the change touches more than one page. An area\'s header and footer: set_chrome. A view fragment several pages share: put_view.',
      '- A new page: add_page, then write it with put_page, then link it where people will look for it (a menu or the navigation: set_frontend). Taking a page out: remove the links to it, then remove_page.',
      '- The menus, navigation, footer, the interface\'s words (text, labels), the name and logo (brand) and the look (theme; design: colours, fonts, shape, spacing, element presets): read with get_frontend, change with set_frontend at the smallest pointer that makes the change. A named style: put_style (replacing one changes every place that uses it).',
      '- What a record\'s lists, forms and searches show: patch_entity. Field labels, icons and formats: put_label.',
      '- New data — a field, record, workflow state or rule the data model doesn\'t have — is made on the Spec page: call needs_data_change with what it needs, in plain words, and stop. Never fake it on a page.',
      '- Change only what the request needs: keep each page\'s id, area, path and roles, and everything the request doesn\'t touch, as it is.',
      '- The checker reviews each piece the moment you put it, as in the build, and the running app updates as soon as your pieces pass: the person watches it change.',
    ].join('\n'),
    `## The app as it is now (the notes above are from its build)\nPages (id · area · path · title · roles):\n${plan.pages.map((p) => `- ${p.id} · ${p.surface} · ${p.path} · ${p.title}${p.roles ? ` · ${p.roles}` : ''}`).join('\n')}\nNamed styles (use as "@name"): ${JSON.stringify(d.styles ?? {})}\nRecords: ${JSON.stringify(compactEntities(entities))}`,
    'Then call done: summary — one or two short sentences for the person, what you changed and where to see it (or your answer), never files, keys, commands or servers; title — a 3–6 word name for this version ("Larger footer text", "New About page").',
  ].filter(Boolean).join('\n\n');
}

/** A piece as the app had it before this run (a change compares against it). */
function originalPiece(key: string): unknown {
  const fe = original?.frontend ?? {};
  const [kind, name] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  if (kind === 'page') return (fe.pages ?? []).find((p: { id: string }) => p.id === name);
  if (kind === 'view') return fe.views?.[name];
  if (kind === 'chrome') return fe.surfaces?.[name]?.chrome;
  return fe.notFound;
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

/** Ends a change: the pictures' browser closed first. */
async function end(code: number): Promise<never> {
  await shots?.close().catch(() => undefined);
  process.exit(code);
}

/**
 * A change to a running app that the page writers built: one session of the change model with the writers' tools
 * and the change's own, from the build's prompt byte for byte (cached for an hour, so the next change within the
 * hour reads it). It answers questions, sends data changes to the Spec page, and changes pages, menus, words and
 * the look; each piece is checked like the build's, and the running app is regenerated (no seed) as soon as
 * everything passes, so the person watches it change. The final fmt, check and generation close it.
 */
async function change(a: Args) {
  const request = readFileSync(a.feedback!, 'utf8').trim();
  const spec = specOnDisk(ROOT, a.slug);
  const found = readScreens(ROOT, a.slug);
  if (!found || !spec.manifest?.frontend?.design || !spec.manifest.frontend.pages?.length) process.exit(NOT_MINE);
  changing = true;
  changeSlug = a.slug;
  manifestFile = path.join(ROOT, 'specs', a.slug, `${a.slug}.manifest.json`);
  originalText = readFileSync(manifestFile, 'utf8');
  original = structuredClone(spec.manifest);
  current = spec.manifest;
  manifest = current;
  // the plan as the app is now: a page an earlier change added (or an undo took out) included
  plan = screensFromManifest(current, found) ?? found;
  seeded = spec.users;
  checker = new Checker(ROOT, a.slug, a.dir);

  load(current);
  // the app as built passes the checker; if it doesn't, its problems aren't this change's to fix
  const before = checker.check(assemble());
  if (!before.ran || before.errors.length) {
    log(`the app already has ${before.errors.length} checker error(s): ${before.errors.slice(0, 2).map((e) => e.message).join(' · ')} — the Builder makes this change`);
    process.exit(NOT_MINE);
  }
  last = before;
  emit({ type: 'phase', phase: 'manifest', label: 'Making your change' });
  emit({ type: 'activity', text: 'Making your change' });

  // the build's prompt, byte for byte; an app built before it was kept gets it now
  const saved = path.join(ROOT, 'studio-data', 'prompts', `${a.slug}.writer.md`);
  let system = existsSync(saved) ? readFileSync(saved, 'utf8') : '';
  if (!system) {
    const look = readJson(path.join(spec.dir, 'look.json')) as { seed?: Record<string, string>; fromPerson?: boolean } | null;
    system = `${prompt('build-pages.md')}\n\n---\n\n${pagesPack(ROOT, writerElements(spec.manifest), domainOf(brief))}\n\n---\n\n${appContext(spec, look)}`;
    mkdirSync(path.dirname(saved), { recursive: true });
    writeFileSync(saved, system);
  }
  const rest = system.slice(system.indexOf('\n\n---\n\n') + 7);
  setFixPrompts(rest);

  const at = a.page?.replace(/[\u0000-\u001f]/g, '').slice(0, 300) || undefined;
  lookingAt = at ? pageAtPath(at) : null;
  const history = readHistory(a.history);
  // the images the person attached: every one is told by its path; up to four are shown. A page may name no other /media/ file
  const attached = readAttached(a.assets);
  const pictures = shownImages(attached);
  log(`change: ${history.length} earlier exchange(s)${lookingAt ? ` · looking at ${lookingAt.id}` : at ? ` · at ${at}` : ''}${attached.length ? ` · ${attached.length} image(s), ${pictures.images.length} shown` : ''}`);
  shots = new ChangeShots({ job: a.job, dir: a.dir, webPort: a.webPort, apiPort: a.apiPort, users: seeded, rolesFor: rolesFor(original) });

  designNotes = new DesignNotes(ROOT, a.slug, readJson(path.join(spec.dir, 'look.json')) as LookFile, log, brief.design.fromPerson ? brief.design.direction : '');
  const w: Writer = { id: 'change', label: 'Change', surface: '*', pages: plan.pages, chrome: true, done: false };
  const tools = [...writerTools(w).filter((t) => t.name !== 'done'), ...changeTools(w)].map(stepped);
  await run({
    name: 'change', model: modelFor('CHANGE'), effort: effort('GENERATE'), summarize: true, cache: '1h', maxTurns: 40, system, tools,
    onDraft: changeDraft(),
    onThinking: (text) => emit({ type: 'change.thinking', text }),
    onSay: (text) => {
      lastSay = text;
      const said = words(text);
      if (said) emit({ type: 'say', text: said });
    },
    ...(pictures.images.length ? { images: pictures.images } : {}),
  }, changeTask(request, history, at, attachmentsNote(attached, pictures.keys), targetBlock(readTargetFile(a.target))), 'change');
  // a put_page written but never made: its step ends
  for (const [id, sid] of drafting) step('edit', `Stopped on ${stepPage(id)?.title ?? id}`, 'fail', { id: sid, page: stepPage(id) });
  drafting.clear();
  await settle();
  if (abort.signal.aborted) throw new Error(costStopped() ? `Stopped at the $${a.maxCost} cost limit` : 'Stopped');

  if (needsData) {
    await stopLive();
    await putBack();
    emit({ type: 'reply', text: 'This needs a change to the data model, which is made on the Spec page.', needsSpec: needsData, unchanged: true });
    return end(0);
  }
  checkAll();
  const failed = [...pieces.values()].filter((p) => p.state === 'failed' || p.errors.length);
  if (failed.length || !last.ran) fail(`The checker still finds ${failed.length || 1} problem${failed.length === 1 ? '' : 's'}: ${failed.slice(0, 2).map((p) => `${p.key}: ${p.errors[0] ?? 'failed'}`).join(' · ').slice(0, 400) || 'the generator could not read the app'}`, 2, undefined, stuckAt());
  await stopLive();

  const m = assemble();
  if (JSON.stringify(m.frontend.pages).includes(STUB)) fail('A page the change added was never written', 2);
  const said = words(w.summary || lastSay);
  const title = words(doneTitle, 80).replace(/[.!]+$/, '');
  if (JSON.stringify(m) === JSON.stringify(original)) {
    await putBack();
    emit({ type: 'reply', text: said || 'Nothing needed changing.', unchanged: true, ...(title ? { title } : {}) });
    return end(0);
  }
  writeFileSync(manifestFile, `${JSON.stringify(m, null, 2)}\n`);
  await cli(['app:fmt', a.slug]);
  const ck = step('check', 'Checking your change', 'run');
  const r = await cli(['app:check', a.slug, '--json']);
  const j = (() => { const i = r.out.indexOf('{'); try { return JSON.parse(r.out.slice(i)); } catch { return null; } })() as { errors?: { where: string; message: string }[] } | null;
  if (!j || j.errors?.length) {
    const why = (j?.errors ?? []).slice(0, 2).map((e) => e.message).join(' · ').slice(0, 300);
    step('check', 'The check found problems', 'fail', { id: ck, detail: why });
    fail(`app:check found ${j?.errors?.length ?? 'unreadable'} problem(s) in the changed app: ${why}`, 2);
  }
  step('check', 'Checked your change', 'ok', { id: ck });
  // the running app already has all of it when the last update had this manifest (app:fmt only reflows the file)
  if (!live.base || JSON.stringify(m) !== JSON.stringify(live.base)) {
    const up = step('update', 'Updating your app', 'run');
    emit({ type: 'activity', text: 'Updating the running app' });
    const gen = await cli(['app:gen', a.slug]);
    if (gen.code !== 0) {
      step('update', 'Couldn’t update your app', 'fail', { id: up, detail: genWhy(gen) });
      fail(`The generator couldn't update the app: ${`${gen.out}\n${gen.err}`.trim().split('\n').slice(-2).join(' · ').slice(0, 300)}`, 2);
    }
    step('update', 'Updated your app', 'ok', { id: up });
  }
  const tail = liveDiff(live.base ?? original, m);
  if (tail.length) emit({ type: 'live', pages: tail });
  const now = screensFromManifest(readJson(manifestFile), plan);
  if (now) writeScreens(ROOT, a.slug, now);
  emit({ type: 'reply', text: said || 'Done — the change is live.', ...(title ? { title } : {}) });
  // the same pages again, as the change left them (the dev server compiles a changed page on its first visit)
  await new Promise((r) => setTimeout(r, 1500));
  await shots.after((id) => shotPageOf(m, id));
  return end(0);
}

/* ---------- main ---------- */

/* ---------- one run from Approve: a build that follows its Spec ---------- */

/** Writers at once in a build that follows its Spec (STUDIO_WRITERS, 1–16): each takes one or two pages as their maps land. */
const FOLLOW_WRITERS = Math.min(16, Math.max(1, Number(process.env.STUDIO_WRITERS) || 12));
const nap = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** What the Spec this build follows said when it ended (the worker writes it), or null while it still runs. */
function specEnd(a: Args): { ok: boolean; reason?: string } | null {
  return a.follow ? (readJson(path.join(a.follow, 'spec.end')) as { ok: boolean; reason?: string } | null) : null;
}

/**
 * Following its Spec, a file in specs/<slug> counts only once this run's Spec has written it: a rebuild finds the last
 * run's manifest, people and site map still there until the new Spec rewrites them. The worker writes the Spec's
 * brief.json into its job folder as it starts, before the Spec runner is spawned: anything older is the last run's.
 */
let followSince = 0;
function fresh(a: Args, file: string): boolean {
  if (!a.follow) return existsSync(file);
  try {
    followSince ||= statSync(path.join(a.follow, 'brief.json')).mtimeMs;
    return statSync(file).mtimeMs >= followSince;
  } catch {
    return false;
  }
}
/** The site map's frame on disk — following its Spec, only the one this run's Spec wrote. */
const screensNow = (a: Args) => (fresh(a, path.join(ROOT, 'specs', a.slug, 'screens.json')) ? readScreens(ROOT, a.slug) : null);

/** The Spec's mappers are done (or the Spec ended): a page still without its map is written from its one line. */
const mappingOver = (a: Args) => !a.follow || existsSync(path.join(a.follow, 'sitemap.done')) || existsSync(path.join(a.follow, 'spec.end'));

/**
 * What the writers start from, waited for: the data model and the look in the manifest, the demo people, and the site
 * map's frame (a screens.json that passes its schema). A Spec that ends without a frame leaves the build to plan the
 * screens itself (as for an older spec); one that stops ends this build too.
 */
async function waitForSpec(a: Args): Promise<void> {
  const dir = path.join(ROOT, 'specs', a.slug);
  emit({ type: 'activity', text: 'Starting as soon as the data model, the look and the site map are ready' });
  let said = Date.now();
  for (;;) {
    if (abort.signal.aborted) throw new Error('Stopped');
    const file = path.join(dir, `${a.slug}.manifest.json`);
    const m = fresh(a, file) ? (readJson(file) as Manifest | null) : null;
    const data = !!m?.backend?.entities?.length;
    const look = !!m?.frontend?.design;
    const people = fresh(a, path.join(dir, 'seed', 'users.json'));
    const frame = !!screensNow(a);
    if (data && look && people && frame) return;
    const end = specEnd(a);
    if (end && !end.ok) fail(`The data side stopped${end.reason ? `: ${end.reason}` : ''}`, 2, 'spec');
    if (end && data && look) return;
    if (end) fail('The data side ended without a data model and a look', 2, 'spec');
    if (Date.now() - said > 20_000) {
      said = Date.now();
      emit({ type: 'activity', text: `Waiting for ${[!data && 'the data model', !look && 'the look', !people && 'the demo data', !frame && 'the site map'].filter(Boolean).join(', ')}` });
    }
    await nap(1000);
  }
}

/** The site map's newest maps, put on the plan's pages (whose objects the writers hold); the frame itself stays as it is. */
let frameDrift = false;
function refreshMaps(a: Args): number {
  const now = screensNow(a);
  if (!now) return 0;
  let n = 0;
  for (const p of plan.pages) {
    const q = now.pages.find((x) => x.id === p.id);
    if (q?.map && JSON.stringify(q.map) !== JSON.stringify(p.map)) {
      p.map = q.map;
      n++;
    }
  }
  if (!frameDrift && now.pages.some((x) => !pageOf(x.id))) {
    frameDrift = true;
    log('follow: the site map gained pages after the writers started — the build keeps the frame it started from');
  }
  return n;
}

/** Pages a recipe was tried for (putRecipes): one the check refused needs no map to be written, only a writer. */
const recipeTried = new Set<string>();

/**
 * The writers of a build that follows its Spec: every area's header and footer at once, then each page the moment its
 * map lands (or, once the mapping is over, the pages still without one, from their one line), up to FOLLOW_WRITERS at a
 * time — a home, a dashboard or a record page alone at medium effort, other pages two of an area together at low. The
 * first writer writes the prompt cache; the rest start once it streams. Returns how many writers it started.
 */
async function followWriters(a: Args, writerSystem: string): Promise<number> {
  let made = 0;
  const nextId = () => `w${++made}`;
  const chrome: Writer[] = [];
  for (const s of new Set(plan.pages.map((p) => p.surface))) {
    if (!plan.surfaces[s] || pieces.has(pieceKey('chrome', s))) continue;
    chrome.push({ id: nextId(), label: `${areaName(s)} header`, surface: s, pages: [], chrome: true, done: false });
  }
  const handed = new Set<string>();
  let leadSaid = false;
  const nameOf = (p: ScreenPage) => p.title.replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim() || p.id;
  const take = (over: boolean): Writer | null => {
    if (chrome.length) return chrome.shift()!;
    const open = plan.pages.filter((p) => !handed.has(p.id) && !pieces.has(pieceKey('page', p.id)) && (!!p.map || over || recipeTried.has(p.id)));
    if (!open.length) return null;
    // the page the Build page says it starts with goes first, said the moment it is handed to a writer
    const lead = leadSaid ? null : buildLead(brief, plan);
    const first = (lead && open.find((p) => p.id === lead.page)) || open.find((p) => CAREFUL.has(p.kind)) || open[0];
    if (lead && first.id === lead.page) {
      leadSaid = true;
      emit({ type: 'build.lead', page: lead.page, ...(lead.because ? { because: lead.because } : {}) });
    }
    const pages = [first];
    if (!CAREFUL.has(first.kind)) {
      const mate = open.find((p) => p !== first && p.surface === first.surface && !CAREFUL.has(p.kind));
      if (mate) pages.push(mate);
    }
    for (const p of pages) handed.add(p.id);
    return { id: nextId(), label: pages.map(nameOf).join(' · '), surface: first.surface, pages, chrome: false, done: false };
  };
  let warm: () => void = () => {};
  const warmed = new Promise<void>((resolve) => { warm = resolve; setTimeout(resolve, 15_000); });
  let lead = true;
  const running = new Set<Promise<void>>();
  let said = Date.now();
  for (;;) {
    if (abort.signal.aborted) break;
    refreshMaps(a);
    followSpec(a);
    const over = mappingOver(a);
    while (running.size < FOLLOW_WRITERS) {
      const w = take(over);
      if (!w) break;
      lane(w.id, { label: w.label, model: modelLabel(modelFor('BUILD')), state: 'waiting', text: w.chrome ? 'Header and footer' : `${w.pages.length} page${w.pages.length === 1 ? '' : 's'}` });
      const first = lead;
      lead = false;
      const job: Promise<void> = (async () => {
        if (!first) await warmed;
        await write(w, writerSystem, first ? warm : undefined);
      })().finally(() => { running.delete(job); });
      running.add(job);
    }
    const left = plan.pages.filter((p) => !handed.has(p.id) && !pieces.has(pieceKey('page', p.id)));
    if (over && !left.length && !chrome.length) {
      await Promise.all([...running]);
      break;
    }
    if (!running.size && Date.now() - said > 20_000) {
      said = Date.now();
      emit({ type: 'activity', text: `Waiting for the next page's map — ${plan.pages.filter((p) => p.map).length} mapped so far` });
    }
    await Promise.race([nap(1000), ...running]);
  }
  return made;
}

/**
 * The end of a build that follows its Spec: waits until the Spec has ended (its checks and tests use the app's folder
 * and database, so nothing is generated before), then takes what it finished with from disk — the data model, the
 * workflows, the demo people, the last maps — checks every piece against them, and lets the live app start.
 */
async function joinSpec(a: Args): Promise<void> {
  let said = 0;
  while (!specEnd(a)) {
    if (abort.signal.aborted) throw new Error('Stopped');
    if (Date.now() - said > 20_000) {
      said = Date.now();
      emit({ type: 'activity', text: 'The pages are written — finishing the data checks before the app is generated' });
    }
    await nap(1000);
  }
  const end = specEnd(a)!;
  if (!end.ok) fail(`The data side stopped${end.reason ? `: ${end.reason}` : ''}`, 2, 'spec');
  absorbSpec(a, 'end');
  await settle();
}

/** What has been taken in from the Spec this build follows: nothing yet, its data (data.ready), or its end. */
let absorbed: 'none' | 'data' | 'end' = 'none';

/** The Spec this build follows has loaded the data: its data model, workflows and demo data are final (spec-run's data.ready). */
const dataReady = (a: Args) => !!a.follow && existsSync(path.join(a.follow, 'data.ready'));

/** Takes in what the Spec has made final so far (a 1 s timer and the writers' loop both call it; it does nothing twice). */
function followSpec(a: Args): void {
  if (absorbed === 'none' && dataReady(a)) absorbSpec(a, 'data');
  if (absorbed !== 'end' && specEnd(a)?.ok) absorbSpec(a, 'end');
}

/**
 * The Spec's data is final and in the app's database (data.ready), or, without that, the Spec has ended well: the data
 * model, the workflows, the demo people and the last maps are taken from disk, every piece is checked against them, and
 * the live app starts. It is generated page by page from here on, while the writers finish, so it is already running
 * when the last page lands and the end only writes the last of it (the worker then finds it up instead of starting it
 * cold). Taken in at data.ready, the Spec's end adds only its newest maps: nothing else changes after its data.
 */
function absorbSpec(a: Args, stage: 'data' | 'end'): void {
  if (absorbed === 'end' || absorbed === stage) return;
  if (absorbed === 'data') {
    absorbed = 'end';
    if (refreshMaps(a)) checkEpoch++;
    return;
  }
  absorbed = stage;
  checkEpoch++;
  const fresh = specOnDisk(ROOT, a.slug);
  if (fresh.manifest?.backend?.entities?.length && fresh.manifest.frontend?.design) manifest = fresh.manifest;
  seeded = fresh.users;
  checker = new Checker(ROOT, a.slug, a.dir);
  whole = new Checker(ROOT, a.slug, a.dir, { seed: true });
  liveSpec = new Checker(ROOT, a.slug, path.join(a.dir, 'live'), { seed: true });
  refreshMaps(a);
  checkAll();
  // the app is started early whatever STUDIO_LIVE says (that only turns the page photos off)
  appLive.on = true;
  appLive.photo = (process.env.STUDIO_LIVE ?? 'on').toLowerCase() !== 'off';
  scheduleAppLive();
  // the app is running already (the worker started it when the data was loaded): its photographer signs in now, while it's idle
  void preparePhotos(a);
  log(stage === 'data'
    ? 'follow: the data is in the database; the data model, workflows and demo people are taken from disk, every piece checked against them, and the live app starts'
    : 'follow: the spec has ended; the data model, workflows and demo people are taken from disk, every piece checked against them, and the live app starts');
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  stopIn(a.dir);
  setMaxCost(a.maxCost);
  const problem = authProblem() ?? modelProblem(a.mode === 'change' ? ['CHANGE', 'FIX'] : ['BUILD', 'FIX', 'PLAN'], ['GENERATE']);
  if (problem) fail(problem, 1, 'setup');
  try {
    brief = briefSchema.parse(JSON.parse(readFileSync(a.brief, 'utf8')));
    planned = plannedComponents(brief);
  } catch (e) {
    return fail(`the brief at ${a.brief} isn't a valid Brief: ${(e as Error).message.slice(0, 200)}`);
  }
  uploadFiles = uploadedFiles(ROOT, a.slug);   // a build and a change are held to the same rule: a page names no /media file that is no upload
  if (a.mode === 'change') return change(a);
  // one run from Approve: the Spec is still at work, and this build starts the moment what it needs is on disk
  if (a.follow) await waitForSpec(a);
  // the Spec's data, taken in the moment it's final (data.ready), whatever the build is doing then: the writers' loop
  // ends with the writers, a Spec's checks can outlast them
  if (a.follow) {
    const follow = setInterval(() => {
      if (abort.signal.aborted || absorbed === 'end') return clearInterval(follow);
      if (whole) followSpec(a);
    }, 1000);
    follow.unref();
  }
  const spec = specOnDisk(ROOT, a.slug);
  manifest = spec.manifest;
  seeded = spec.users;
  if (!manifest?.backend?.entities?.length) fail(`specs/${a.slug} has no approved data model`, 1, 'spec');
  if (!manifest.frontend?.design) fail(`specs/${a.slug} has no approved look`, 1, 'spec');
  let look = readJson(path.join(spec.dir, 'look.json')) as (LookFile & { summary?: string }) | null;
  // a look approved before the header, footer, account and home directions existed gets them now, drawn away from
  // what other apps have; from here on the build composes its own chrome
  if (look?.seed && ((look.v ?? 1) < 2 || !(look.seedIds as SeedIds | undefined)?.workHome)) {
    const done = completeSeed(look.seed, seedHistory(ROOT, { exclude: a.slug }));
    look = { ...look, v: 2, seed: done.seed, seedIds: done.ids };
    writeFileSync(path.join(spec.dir, 'look.json'), `${JSON.stringify(look, null, 2)}\n`);
  }
  designNotes = new DesignNotes(ROOT, a.slug, look, log, brief.design.fromPerson ? brief.design.direction : '');
  seedIds = { ...seedIdsOf(look?.seed ?? {}), ...((look?.seedIds ?? {}) as SeedIds) };
  if (seedIds.navigation && !(seedIds.navigation in FRAMES)) seedIds = { ...seedIds, ...seedIdsOf({ navigation: seedIds.navigation }) };
  checker = new Checker(ROOT, a.slug, a.dir);

  emit({ type: 'phase', phase: 'manifest', label: 'Writing the pages' });
  const direction = look?.fromPerson && brief.design.direction ? `the person's own — ${brief.design.direction.slice(0, 120)}` : look?.summary || 'chosen in the Spec stage';
  signatureNames = new Set((look as { art?: { signature?: { name: string }[] } } | null)?.art?.signature?.map((s) => s.name) ?? []);
  const source = (look as { source?: { text?: string } } | null)?.source?.text;
  if (source) emit({ type: 'note', text: `Design source: ${source}` });
  emit({ type: 'note', text: `Design direction: ${direction}` });
  emit({ type: 'build.design', design: designTokens(ROOT, manifest.frontend.design, manifest.frontend.theme) });
  const label = (k: string) => brief.roles.find((r) => r.key === k)?.label ?? k;
  emit({ type: 'build.plan', tables: manifest.backend.entities.length, workflows: Object.keys(spec.files).length, people: spec.users.length, screens: brief.screens.map((s) => ({ title: s.title, ...(s.roles.length ? { roles: s.roles.map(label).join(', ') } : {}) })) });

  // the plan approved with the spec; a spec from before the screens agent gets one now (following its Spec: this run's)
  const found = a.follow ? screensNow(a) : readScreens(ROOT, a.slug);
  admin = adminOf(brief, manifest.backend, manifest.frontend, found, ...Object.values(spec.files));
  if (found) plan = withSignIn(adminAccess(found, manifest.backend.roles ?? [], admin), brief);
  else {
    lane('screens', { label: 'Screens agent', model: modelLabel(modelFor('PLAN')), state: 'working', text: 'Planning every page and menu' });
    const got: { plan?: ScreensPlan } = {};
    const agent = screensAgent(ROOT, { brief, checker, base: () => manifest, users, admin }, { onPlan: (p) => { got.plan = p; } });
    await run(agent, screensTask(brief, manifest.backend.roles ?? [], manifest.backend.entities, Object.values(spec.files), look?.seed?.navigation ?? 'a console with a grouped side menu for staff, and a top header for everyone else', manifest.backend.groups, look?.seed?.account, admin), 'screens');
    if (!got.plan) fail('The screens agent stopped before planning the pages', 2);
    plan = got.plan;
    writeScreens(ROOT, a.slug, plan);
    lane('screens', { state: 'done', text: `${plan.pages.length} pages planned` });
  }
  for (const p of plan.pages) emit({ type: 'build.page', op: 'put', id: p.id, title: p.title, path: p.path, surface: p.surface, ...(p.roles ? { roles: p.roles } : {}), sketch: [], state: 'planned' });
  checkerLane();
  lane('fixer', { label: 'Fixer', model: modelLabel(modelFor('FIX')), state: 'waiting', text: 'Repairs what the checker finds' });
  // following a Spec whose data is in already, the live app starts now, before any page is written: its first round makes the whole app with
  // every page a stub (its API, kit and chrome; the API started again once, for the site map's lists and records), beside the writers' prompt
  // and the routine pages, so the first ready pages go into it in process, in a second, and it answers with them
  appLive.args = a;
  appLive.photo = (process.env.STUDIO_LIVE ?? 'on').toLowerCase() !== 'off';
  if (a.follow && dataReady(a)) {
    followSpec(a);
    goAppLive();
  }

  // one prompt for every writer, and one for every fixer: each is cached once and read by the rest
  const context = appContext(spec, look);
  writerUsable = writerElements(spec.manifest);
  const pack = pagesPack(ROOT, writerUsable, domainOf(brief));
  // what systems of this kind usually lead with (the interview's and the look's notes), after the app itself
  const industry = appIndustryNotes(brief.context.industry, brief.app.oneLiner);
  const writerSystem = `${prompt('build-pages.md')}\n\n---\n\n${pack}\n\n---\n\n${context}${industry ? `\n\n${industry}` : ''}`;
  setFixPrompts(`${pack}\n\n---\n\n${context}`);
  log(`writer prompt: ${writerSystem.length.toLocaleString()} characters`);
  // the Preview's page changes start from this prompt, byte for byte, so their first request reads this cache
  const saved = path.join(ROOT, 'studio-data', 'prompts', `${a.slug}.writer.md`);
  mkdirSync(path.dirname(saved), { recursive: true });
  writeFileSync(saved, writerSystem);

  // the whole check from the first second: what it finds before a page is written (the demo data) is repaired now,
  // not discovered at the end
  whole = new Checker(ROOT, a.slug, a.dir, { seed: true });
  writerPrompt = writerSystem;
  // (following a Spec, the demo data is still being loaded: it is repaired at the end, once the Spec has ended)
  const pre = a.follow ? [] : repairDemoData(ROOT, a.slug, whole, assemble(), log);
  if (pre.length) emit({ type: 'note', text: `Repaired ${pre.length} thing${pre.length === 1 ? '' : 's'} in the demo data before writing` });
  // a build without a Spec to follow (continued from here, or an older spec) has its data already: its live copy now
  if (!a.follow) liveSpec = new Checker(ROOT, a.slug, path.join(a.dir, 'live'), { seed: true });
  // kept as it goes, so a stopped build can continue from here; a continued one starts from what it had
  progressAt = { dir: a.dir, job: a.job, slug: a.slug };
  // following a Spec, the live app waits for its data (data.ready: the Spec loads the database from the app's folder; taken in above, or by
  // the follow timer when it comes later) (STUDIO_LIVE=off only turns the photos off: the app is still generated page by page)
  if (!a.follow) appLive.on = true;
  const restored = a.resumeFrom ? restoreProgress(a) : 0;
  if (a.resumeFrom) {
    checkAll();
    emit({ type: 'note', text: restored ? `Continuing — ${restored} of ${plan.pages.length} pages already written and checked` : 'Nothing could be kept from the stopped build: writing every page' });
  }
  const written = putRecipes(spec, look);
  if (written) emit({ type: 'note', text: `${written} routine page${written === 1 ? '' : 's'} built straight from the plan` });
  // beside the writers, so it never delays the app: the look only goes in the library if the build ends clean
  savingLook = prepareAppLook(a.slug, brief).catch((e: Error) => { log(`app design library: ${e.message}`); return null; });
  // following a Spec, each page goes to a writer the moment its map lands; otherwise the plan is split into groups
  let writerCount = 0;
  if (a.follow) writerCount = await followWriters(a, writerSystem);
  else {
    const todo: ScreensPlan = { ...plan, pages: plan.pages.filter((p) => !pieces.has(pieceKey('page', p.id))) };
    // the page this build starts with, and why in the screens agent's words: written first (its writer is first in the queue), and
    // said before any writer starts. A build that continues one whose lead is already written has none to say.
    const lead = buildLead(brief, plan);
    const leadPage = lead && todo.pages.some((p) => p.id === lead.page) ? lead : null;
    if (leadPage) emit({ type: 'build.lead', page: leadPage.page, ...(leadPage.because ? { because: leadPage.because } : {}) });
    const writers = groupsOf(todo, leadPage?.page);
    // an area whose header and footer came back keeps them; one whose pages all came back but not its chrome gets a
    // writer for just that
    for (const w of writers) if (w.chrome && pieces.has(pieceKey('chrome', w.surface))) w.chrome = false;
    for (const s of new Set(plan.pages.map((p) => p.surface))) {
      if (pieces.has(pieceKey('chrome', s)) || writers.some((w) => w.surface === s && w.chrome)) continue;
      if (!plan.surfaces[s]) continue;
      writers.push({ id: `w${writers.length + 1}`, label: `${areaName(s)} header`, surface: s, pages: [], chrome: true, done: false });
    }
    for (const w of writers) lane(w.id, { label: w.label, model: modelLabel(modelFor('BUILD')), state: 'waiting', text: `${w.pages.length} page${w.pages.length === 1 ? '' : 's'}` });
    // the first writer's request writes the prompt cache; the rest start once it streams, and read it
    let warm: () => void = () => {};
    const warmed = new Promise<void>((resolve) => { warm = resolve; setTimeout(resolve, 15_000); });
    const queue = [...writers];
    await Promise.all(Array.from({ length: Math.min(WRITERS, writers.length) }, async (_, slot) => {
      if (slot > 0) await warmed;
      for (let w = queue.shift(); w; w = queue.shift()) await write(w, writerSystem, slot === 0 ? warm : undefined);
    }));
    writerCount = writers.length;
  }

  // pages a writer left: up to two more writers for all of them
  for (let round = 0; round < 2 && !abort.signal.aborted; round++) {
    const left = plan.pages.filter((p) => !pieces.has(pieceKey('page', p.id)));
    if (!left.length) break;
    const extra: Writer = { id: `w${writerCount + 1 + round}`, label: round ? 'The rest (again)' : 'The rest', surface: left[0].surface, pages: left, chrome: false, done: false };
    await write(extra, writerSystem);
    await settle();
  }
  await settle();
  // the cost limit or Stop: the build ends here (what it accepted is kept: it can continue from here)
  if (abort.signal.aborted) throw new Error(costStopped() ? `Stopped at the $${a.maxCost} cost limit` : 'Stopped');
  const e0 = Date.now();
  const lap = (what: string, from: number) => log(`end: ${what} in ${((Date.now() - from) / 1000).toFixed(1)} s`);
  endChecks = true;
  // the last page into the running app now, beside the end's checks (the flush below writes what they change)
  if (allPagesReady() && appLive.on && !appLive.running && appLive.started && !appLive.halted) {
    appLive.wanted = true;
    pumpAppLive();
  }
  // every component the person asked for is on a page: what isn't goes back to a writer once, then is told as a gap
  await componentRound(writerSystem, writerCount);
  lap('components', e0);
  if (abort.signal.aborted) throw new Error(costStopped() ? `Stopped at the $${a.maxCost} cost limit` : 'Stopped');
  // following a Spec: the app is generated only after it has ended, from what it finished with
  const e1 = Date.now();
  if (a.follow) await joinSpec(a);
  lap('the Spec joined', e1);

  // the end: whatever is still wrong is resolved, not stopped on — the demo data repaired, a writer's addition the
  // check refuses backed out, a piece out of fixes rewritten fresh and then simplified
  const e2 = Date.now();
  const left = await resolveAll(a);
  lap('resolved', e2);
  if (abort.signal.aborted) throw new Error(costStopped() ? `Stopped at the $${a.maxCost} cost limit` : 'Stopped');
  if (left.length) fail(`The build can't resolve ${left.length} problem${left.length === 1 ? '' : 's'} by itself: ${left.slice(0, 3).join(' · ').slice(0, 500)}`, 2, 'unresolved', stuckAt());
  if (simplified.size) emit({ type: 'note', text: `Simplified ${simplified.size} piece${simplified.size === 1 ? '' : 's'} to keep the build going: ${[...simplified.values()].map((x) => x.title).join(', ')} — each can be redesigned from the Build page` });
  // the last pages into the running app now (the round a debounce would have run), then the end
  const e3 = Date.now();
  await appLiveFlush();
  lap('final live round', e3);
  await assembleAndGenerate(a);
}

const squash = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The components check (deterministic): each of the Brief's components must be delivered by a page — its element
 * placed (with the settings it needs), or for a field kind, a plain form or record page of a record with that field.
 * The pages that should hold a missing one are written again, with the component named in their task; whatever is
 * still missing after that is a gap the person reads on the Build page, never a silent text box.
 */
/** component id → the pages the screens plan holds it on */
function placedOn(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const p of plan.pages) for (const id of p.components ?? []) out.set(id, [...(out.get(id) ?? []), p.id]);
  return out;
}

/** Writers already asked, at their done, for the components their pages left out (asked once each). */
const componentsAsked = new Set<string>();

/** The components the screens plan put on this writer's pages that no page holds yet: page title → component ids. */
function componentsOwed(w: Writer): { page: string; ids: string[] }[] {
  if (!planned.length || w.surface === '*') return [];
  const mine = w.pages.filter((p) => p.components?.length);
  if (!mine.length) return [];
  const missing = new Set(componentCoverage(planned, assemble(), placedOn()).missing.map((c) => c.id));
  return mine.map((p) => ({ page: p.title, ids: (p.components ?? []).filter((id) => missing.has(id)) })).filter((o) => o.ids.length);
}

async function componentRound(system: string, writersSoFar: number): Promise<void> {
  if (!planned.length) return;
  const first = componentCoverage(planned, assemble(), placedOn());
  if (!first.missing.length) {
    emit({ type: 'note', text: `Every component asked for is on a page (${planned.length})` });
    return;
  }
  const fix = new Map<string, ScreenPage>();
  for (const c of first.missing) {
    const rec = c.record ? squash(c.record) : '';
    const p =
      plan.pages.find((x) => x.components?.includes(c.id)) ??
      (rec ? plan.pages.find((x) => x.entity && squash(x.entity) === rec && (x.custom || x.kind === 'record')) ?? plan.pages.find((x) => x.entity && squash(x.entity) === rec) : undefined) ??
      (c.screen ? plan.pages.find((x) => squash(x.id).includes(squash(c.screen!)) || squash(x.title).includes(squash(c.screen!))) : undefined);
    if (!p) continue;
    p.components = [...new Set([...(p.components ?? []), c.id])];
    p.custom = true;
    fix.set(p.id, p);
  }
  emit({ type: 'note', text: `Placing ${first.missing.length} component${first.missing.length === 1 ? '' : 's'} the pages left out (${first.missing.map((c) => c.id).join(', ')}) on ${fix.size} page${fix.size === 1 ? '' : 's'}` });
  let n = writersSoFar;
  for (const surface of new Set([...fix.values()].map((p) => p.surface))) {
    if (abort.signal.aborted) return;
    const pages = [...fix.values()].filter((p) => p.surface === surface);
    await write({ id: `w${++n + 2}`, label: 'Components', surface, pages, chrome: false, done: false }, system);
    await settle();
  }
  componentGaps = componentCoverage(planned, assemble(), placedOn()).missing;
  if (componentGaps.length) emit({ type: 'note', text: `Not delivered, and told to the person: ${componentGaps.map((c) => c.id).join(', ')}` });
}

/** The gaps the person is told about (proof.json `gaps`, which the Build page lists): components no page delivers, pages simplified to keep going. */
function recordBuildGaps(slug: string): void {
  const file = path.join(ROOT, 'specs', slug, 'proof.json');
  let proof: { gaps?: { need: string; why: string }[] } & Record<string, unknown> = {};
  try { proof = JSON.parse(readFileSync(file, 'utf8')); } catch { /* none yet */ }
  const keep = (proof.gaps ?? []).filter((g) => !g.why.startsWith('build:'));
  const add = [
    ...componentGaps.map((c) => ({ need: gapText(c), why: 'build: no page holds it' })),
    ...[...simplified.values()].map((x) => ({ need: `${x.title} is a simpler page than planned`, why: 'build: simplified to keep the build going' })),
  ];
  if (!add.length && !(proof.gaps ?? []).some((g) => g.why.startsWith('build:'))) return;
  writeFileSync(file, `${JSON.stringify({ ...proof, gaps: [...keep, ...add] }, null, 2)}\n`);
}

/** Waits until no fixer runs and none is queued, or the build is stopped (no fixer starts then: the queue stays). */
async function settle() {
  while (!abort.signal.aborted && (fixRuns.size || fixQueue.length)) {
    await Promise.race([...fixRuns, new Promise((r) => setTimeout(r, 500))]);
    pumpFixers();
  }
}

/** A type check's errors by the piece whose generated code each is in (compileOwner); what no piece owns stays loose. */
function compileOwners(errors: string[]): { owned: Map<string, string[]>; loose: string[] } {
  const owned = new Map<string, string[]>();
  const loose: string[] = [];
  for (const e of errors) {
    const o = compileOwner(e);
    const key = o ? pieceKey(o.kind, o.name) : null;
    if (key && pieces.has(key)) owned.set(key, [...(owned.get(key) ?? []), e]);
    else loose.push(e);
  }
  return { owned, loose };
}

/**
 * A type error as its piece's fixer reads it: the piece, the compiler's words, and the code it generated there from the
 * piece's JSON. That JSON passed every check, so what changes is how the part is written, not what it says.
 */
function compileMessage(a: Args, p: Piece, e: string): string {
  const label = `${p.kind === 'page' ? 'pages' : p.kind}/${p.name}`;
  const m = /^(\S+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/.exec(e);
  if (!m) return `${label}: the code Studio generated from it doesn't compile — ${e.slice(0, 300)}`;
  const [, file, line, col, code, msg] = m;
  let near = '';
  try {
    const text = readFileSync(path.join(ROOT, 'gen-projects', a.slug, file), 'utf8').split('\n')[Number(line) - 1] ?? '';
    const at = Math.max(0, Number(col) - 1);
    near = text.slice(Math.max(0, at - 140), at + 140).trim();
  } catch { /* the file is gone */ }
  return `${label}: the code Studio generated from it doesn't compile — ${msg} (${code})${near ? `, in: ${near}` : ''}. Its JSON passes the check: write that part another way (a different element or attribute that shows the same), so the code generated from it changes`;
}

/**
 * How long the launch waits for the running compiler's pass on the last write. A pass over the whole web app takes 15–100 s
 * on a busy machine (measured 2026-11-26: the first pass 104 s, the one after the last write 22 s), longer than the pages
 * take to write, so the launch doesn't wait for it: past this, the app launches and the web code as written last is
 * compiled after `done` (COMPILE_AFTER, the worker; what it finds is in the job's QA). Every pass that finished while the
 * pages were written already sent what it found to a fixer (onTypePass). STUDIO_LAUNCH_COMPILE=wait: the launch waits
 * for that pass, as before.
 */
const VERDICT_WAIT_MS = Number(process.env.STUDIO_VERDICT_WAIT_MS) || 300;
const LAUNCH_WAITS_FOR_COMPILE = process.env.STUDIO_LAUNCH_COMPILE === 'wait';
/** The parts the worker compiles after `done` (in the job's folder): the launch didn't wait for their verdict. */
const COMPILE_AFTER = 'compile-after.json';

/**
 * The web code's verdict: the running compiler's (TypeWatch) on the last write, else one compile; the API's only if its
 * code changed since it last compiled clean. A pass that doesn't come within VERDICT_WAIT_MS is left for after the launch,
 * and so is everything when the compilers never started (the live app hadn't answered yet). An API that is the
 * generator's own code is left for after it too: its check is a whole `tsc` that held a finished app back 88 s
 * (HireLoop, 2026-11-30: the one during the build had run out of time on a swapping machine). The launch waits for it
 * when the app has API code an agent wrote (code/api), or a check during the build found errors.
 */
async function compileVerdict(a: Args): Promise<{ errors: string[]; timedOut: string[] }> {
  const own = path.join(ROOT, 'specs', a.slug, 'code', 'api');
  const apiMayWait = !LAUNCH_WAITS_FOR_COMPILE && !(existsSync(own) && readdirSync(own).some((f) => f.endsWith('.ts')));
  if (!apiMayWait || apiRefused) await apiChecking;
  const apiSame = !!apiChecked && sourceStamp(ROOT, a.slug, 'api') === apiChecked;
  rmSync(path.join(a.dir, COMPILE_AFTER), { force: true });
  // a live app that hadn't answered by the end never let its compilers start (appUp): as for a pass that doesn't come in
  // time, the launch doesn't wait, and what they'd have compiled is compiled after it
  if (appLive.started && !appLive.compilers && !LAUNCH_WAITS_FOR_COMPILE) {
    const parts = ['web', ...(apiSame ? [] : ['api'])];
    writeFileSync(path.join(a.dir, COMPILE_AFTER), JSON.stringify({ slug: a.slug, parts }));
    log(`type check: the app hadn't answered before the end, so its compilers never ran: the launch doesn't wait, the ${parts.join(' and ')} ${parts.length === 1 ? 'is' : 'are'} compiled after it`);
    return { errors: [], timedOut: [] };
  }
  const watching = !!typeWatch?.running;
  const watched = watching ? await typeWatch!.after(appLive.lastCode, LAUNCH_WAITS_FOR_COMPILE ? 120_000 : VERDICT_WAIT_MS) : null;
  // (TYPEWATCH late and never started, the last page never ready: as for a pass that doesn't come in time, the web is compiled after the launch)
  const later = !watched && !LAUNCH_WAITS_FOR_COMPILE && ((watching && !!typeWatch?.running) || (TYPEWATCH === 'late' && !typeWatch));
  const apiLater = !apiSame && apiMayWait && !apiRefused;
  const after = [...(later ? ['web'] : []), ...(apiLater ? ['api'] : [])];
  if (after.length) writeFileSync(path.join(a.dir, COMPILE_AFTER), JSON.stringify({ slug: a.slug, parts: after }));
  if (apiLater) log('type check: the API is the generator’s own code: it is compiled after the launch');
  if (later) {
    log(`type check: no pass on the last write within ${(VERDICT_WAIT_MS / 1000).toFixed(1)} s (the last finished ${typeWatch?.last ? `in ${((typeWatch.last.endedAt - typeWatch.last.startedAt) / 1000).toFixed(1)} s` : 'never'}): the launch doesn't wait, the web is compiled after it`);
  } else if (watched) log(`type check: the web code as the running compiler saw it after the last write${apiSame ? '; the API is as it compiled during the build' : ''}`);
  else if (apiSame) log('type check: the API is as it compiled during the build: only the web is checked');
  const parts = [...(watched || later ? [] : ['web' as const]), ...(apiSame || apiLater ? [] : ['api' as const])];
  const once = parts.length ? await typeCheck(ROOT, a.slug, undefined, parts) : { errors: [], timedOut: [] };
  return { errors: [...(watched ?? []), ...once.errors], timedOut: once.timedOut };
}

/**
 * The manifest on disk, formatted and checked by the real generator in process, then the app as it isn't yet written:
 * usually nothing or the last page or two (the rest landed while they were written), or app:gen for anything more.
 */
async function assembleAndGenerate(a: Args, round = 1): Promise<void> {
  const m = assemble();
  if (JSON.stringify(m.frontend.pages).includes(STUB)) fail('A page is still a placeholder', 2, 'crash');
  const file = path.join(ROOT, 'specs', a.slug, `${a.slug}.manifest.json`);
  writeFileSync(file, `${JSON.stringify(m, null, 2)}\n`);
  recordStructure(path.join(ROOT, 'specs', a.slug), m, designNotes.given);
  emit({ type: 'file', path: `${a.slug}.manifest.json`, kind: 'manifest', bytes: Buffer.byteLength(JSON.stringify(m)) });
  formatSpec(path.join(ROOT, 'specs', a.slug));
  keepSimplified(a, file);

  // app:check's own check, in process: the files it would generate come with it
  emit({ type: 'phase', phase: 'check', label: 'Checking the whole app' });
  const planned = planOnDisk(a.slug);
  const j = planned.files ? planned : null;
  const errors = planned.errors;
  emit({ type: 'gate', gate: 'check', ok: !!j && !errors.length, errors: j ? errors.length : Math.max(1, errors.length), warnings: planned.warnings.length, ...(errors.length ? { detail: errors.slice(0, 3).map((e) => `${pointer(e.where)}: ${e.message}`).join(' · ').slice(0, 400) } : {}) });
  if (!j || errors.length) {
    // the whole check should have seen these: say so (a Studio bug to fix), then resolve them like any other
    for (const e of errors) log(`checker-drift ${e.where}: ${e.message}`);
    if (round < 3) {
      const left = await resolveAll(a);
      if (!left.length) return assembleAndGenerate(a, round + 1);
    }
    fail(`app:check found ${errors.length || 'unreadable'} problem${errors.length === 1 ? '' : 's'} in the assembled app: ${errors.slice(0, 2).map((e) => e.message).join(' · ').slice(0, 300)}`, 2, 'unresolved');
  }

  // the Spec stage created the project and loaded the demo data into its database, and the pages went in as they were
  // written: what's left is written here (only pages: in process), else app:gen (without seeding) does it all
  emit({ type: 'phase', phase: 'seed', label: 'Generating the app' });
  const root = path.join(ROOT, 'gen-projects', a.slug);
  const exists = existsSync(root);
  const diff: LiveDiff = exists && appLive.generated && !appLive.dirty ? liveFiles(root, a.slug, planned.files!, true) : { kind: 'more', why: exists ? 'not generated while the pages were written' : 'no project yet' };
  if (diff.kind !== 'more') {
    const written = diff.kind === 'pages' ? writeLive(root, a.slug, planned.files!) : [];
    if (written.some((f) => /\.(ts|tsx|mts)$/.test(f))) appLive.lastCode = Date.now();
    log(`generate: ${written.length ? `${written.length} file${written.length === 1 ? '' : 's'} written in process` : 'nothing left to write'} — the rest went in while the pages were written`);
    emit({ type: 'gate', gate: 'seed', ok: true, errors: 0, warnings: 0, detail: written.length ? `the last ${written.length} file${written.length === 1 ? '' : 's'} written · the rest while the pages were written` : 'generated while the pages were written' });
    return launchChecks(a, m, file, round);
  }
  log(`generate: app:gen (${diff.why})`);
  emit({ type: 'activity', text: 'Generating the app — API, screens and database schema' });
  let gen = await cli(exists ? ['app:gen', a.slug] : ['app:create', a.slug]);
  // one more try: a generator run can fail on something passing (a port, a lock, the dev server mid-reload)
  if (gen.code !== 0) {
    log(`generator failed, trying once more: ${`${gen.out}\n${gen.err}`.trim().split('\n').slice(-2).join(' · ').slice(0, 300)}`);
    gen = await cli(existsSync(path.join(ROOT, 'gen-projects', a.slug)) ? ['app:gen', a.slug] : ['app:create', a.slug]);
  }
  const out = `${gen.out}\n${gen.err}`;
  if (gen.code !== 0) {
    const why = out.split('\n').map((l) => l.trim()).filter((l) => /✗|error/i.test(l)).slice(-3).join(' · ') || out.trim().split('\n').slice(-2).join(' · ');
    emit({ type: 'gate', gate: 'seed', ok: false, errors: 1, warnings: 0, detail: why.slice(0, 300) });
    log(out.slice(-2000));
    fail(`The generator couldn't build the app: ${why.slice(0, 300)}`, 2, 'generator');
  }
  emit({ type: 'gate', gate: 'seed', ok: true, errors: 0, warnings: 0, detail: exists ? 'generated · demo data loaded in the Spec stage' : 'created with its demo data' });
  appLive.lastCode = Date.now();
  appLive.generated = true;
  appLive.dirty = false;
  return launchChecks(a, m, file, round);
}

/** The generated app compiled (its last pages photographed beside it), polished, measured: then it is launched. */
async function launchChecks(a: Args, m: Manifest, file: string, round: number): Promise<void> {
  // the running app shows every page now: the ones not photographed yet get their picture while the code is compiled
  markShown(m);
  emit({ type: 'activity', text: 'Compiling the generated code' });
  const verdict = compileVerdict(a);
  const t0 = Date.now();
  const [typed] = await Promise.all([verdict, appLiveFinish()]);
  log(`type check: the verdict in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (typed.timedOut.length) log(`type check: ${typed.timedOut.join(' and ')} didn't finish in time, so it says nothing either way`);
  if (typed.errors.length) {
    for (const e of typed.errors.slice(0, 40)) log(`type error: ${e}`);
    emit({ type: 'gate', gate: 'check', ok: false, errors: typed.errors.length, warnings: 0, detail: typed.errors.slice(0, 3).join(' · ').slice(0, 300) });
    // these pieces passed every check, so the compiler wrote their code wrong (a Studio bug, logged as compiler-drift to
    // be fixed at its source). It doesn't stop the build: a fixer writes the part another way, and if that still doesn't
    // compile, the simpler working version takes its place. Only errors no piece owns (the API, the kit) stop it.
    const { owned, loose } = compileOwners(typed.errors);
    if (owned.size && !loose.length && round < 3 && !abort.signal.aborted) {
      for (const [key, errs] of owned) for (const e of errs) log(`compiler-drift ${key}: ${e}`);
      const names = [...owned.keys()].map((k) => pieces.get(k)?.name ?? k).join(', ');
      if (round === 1) {
        for (const [key, errs] of owned) {
          const p = pieces.get(key)!;
          compileErrors.set(key, { json: JSON.stringify(p.json ?? null), errors: errs.map((e) => compileMessage(a, p, e)) });
        }
        emit({ type: 'note', text: `The code generated for ${names} didn't compile: a fixer is writing ${owned.size === 1 ? 'it' : 'them'} another way` });
        const left = await resolveAll(a);
        if (!left.length) return assembleAndGenerate(a, round + 1);
        log(`compile: ${left.length} left after the fixers — ${left.slice(0, 2).join(' · ')}`);
      } else {
        for (const key of owned.keys()) {
          const p = pieces.get(key);
          if (p?.kind === 'page') {
            const pg = pageOf(p.name);
            if (pg) putFallbackPage(pg);
          } else if (p?.kind === 'chrome') putFallbackChrome(p.name);
          else if (p?.kind === 'notFound') {
            pieces.delete(key);
            dropped404 = true;
            log(`ladder: dropped ${key} (its generated code doesn't compile)`);
          }
        }
        emit({ type: 'note', text: `A simpler working version of ${names} is in place, so the app compiles` });
        checkAll();
        await settle();
        return assembleAndGenerate(a, round + 1);
      }
    }
    fail(`The generated code doesn't compile (${typed.errors.length} error${typed.errors.length === 1 ? '' : 's'}): ${typed.errors[0].slice(0, 300)}`, 2, 'generator');
  }
  await polishApp(a, m).catch((e: Error) => log(`polish: ${e.message}`));
  // the plan follows the app: what the writers added to the records' keys, in the words of the plan
  const now = screensFromManifest(readJson(file), plan);
  if (now) writeScreens(ROOT, a.slug, now);
  // the plan on disk changed with it: progress saved again on it, so a build stopped after this can still continue
  if (progressAt) keepProgress();
  recordBuildGaps(a.slug);
  const q = quality(ROOT, a.slug, brief, { frozen: true, look: true });
  emit({ type: 'note', text: `Quality: ${q.summary}${q.ok ? ' — meets the bar' : ` — ${q.missing.slice(0, 2).join('; ')}`}` });
  const prepared = await Promise.race([savingLook, new Promise<null>((done) => setTimeout(() => done(null), LIBRARY_WAIT_MS))]);
  const shared = settleAppLook(a.slug, brief, prepared, everyPageOpened && !simplified.size);
  log(`app design library: ${shared.text}`);
  emit({ type: 'note', text: `Shared library: ${shared.text}` });
  process.exit(0);
}

main().catch(async (e) => {
  const msg = (e as Error).message ?? String(e);
  log((e as Error).stack ?? msg);
  const what = changing ? 'change' : 'build';
  const message = stopWhy ? `The ${what} stopped: ${stopWhy}`.slice(0, 500) : abort.signal.aborted ? (costStopped() ? msg : `The ${what} was stopped`) : `The ${changing ? 'change agent' : 'page writers'} stopped: ${msg.slice(0, 300)}`;
  // stopped from outside (the person, the time limit, a stall) the worker knows why; the rest is said here
  if (costStopped()) writeStop({ kind: 'cost', message });
  else if (stopWhy) writeStop({ kind: 'unresolved', message });
  else if (!abort.signal.aborted) writeStop({ kind: 'crash', message, detail: msg.slice(0, 500) });
  emit({ type: 'error', message, phase: 'manifest' });
  await shots?.close().catch(() => undefined);
  await appLive.shooter?.close().catch(() => undefined);
  process.exit(costStopped() || abort.signal.aborted ? 2 : 1);
});
