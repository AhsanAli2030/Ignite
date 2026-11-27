/**
 * One Build job told on the map and in the thread (building.html, first-build.html, needs-help.html; studio/design/screens/
 * assets/build-run.js). Its events fold into every page's state (build-state.ts `foldBuild`) and the gates (describe.ts); the
 * run shows them: a page node fills with the page as it is written, part by part (the part being written hot), cools when
 * it is ready, keeps the danger edge (and its part that couldn't be written) when it failed, and goes back to the plan where a
 * stop left it half made. One page fires at a time: the one Studio began last (a page another writer is still checking shows
 * made). When the build passes while someone watches, the pages light along the journey and cool in the same order, and
 * Cinder burns white-hot once.
 *
 * Events that were already there when the stream first opened (a reload) are applied with no motion; a reconnect's gap plays;
 * a seq seen before is dropped. The pieces' states live here, not in the map, so a map drawn later shows the run as it stands:
 * `attach()` it, with the function that draws a page (the Build view's, so react-dom/server stays in its chunk). A build that
 * continues another (`base`: that build's run) starts from that run's pages as they stand, and follows them while they replay.
 * A build made in one run with its plan shares the map with the plan's run (`attach(…, withPlan)`): `buildHas` says which of the
 * two draws each piece. No React here: the host (build.tsx) re-renders on `subscribe`.
 */
import { cleanLead, cleanReason, type DesignTokens, type MapData, type MapNode, type PageState, type PieceState, type Sketch, type StopInfo, type StoredJobEvent } from 'studio-shared';
import { foldBuild } from '@/components/studio/build/build-state';
import { describe } from '@/components/studio/build/describe';
import type { MiniPart } from '@/components/studio/build/page-sketch';
import type { StepState } from '@/components/kiln/steps';
import { toast } from '@/components/kiln/toast';
import type { FlowMapEngine } from '@/components/studio/map/flowmap';
import type { CinderApi } from '@/hooks/use-cinder';
import { followWork, holdWork, workDone, workOver } from '@/components/studio/workspace/follow-work';
import { reducedMotion } from '@/lib/reduced-motion';

/** A page of the build as the map and the thread show it. */
export type BuildPage = {
  id: string;
  title: string;
  path?: string;
  /** Where the page is (`ready` for an older build's page, which has no state). */
  state: PageState;
  /** What its node shows. */
  show: PieceState;
  /** How many of its parts are written (the parts the build has sent); the next one is being written. */
  k: number;
  /** The kind of the part written last, for the step's sub-line. */
  last?: Sketch['k'];
  /** It was all written (it reached its checks) before it failed: what failed is its last part. */
  checked: boolean;
  errors?: number;
  /** While it is failed: why its fixer could not finish it, for the owner, when it said. */
  reason?: string;
  /** When it started being written and when it was ready (ms). */
  t0?: number;
  t1?: number;
};

/** What a live step is doing now. */
export type StepSub = { kind: 'part'; name: string } | { kind: 'check' } | { kind: 'fix'; n: number } | { kind: 'gate'; name: string };
export type BuildStep = {
  key: string;
  /** Make, Making, Made: one subject through every state. */
  words: [string, string, string];
  /** Technical's tool, before its time or its errors. */
  tool: string;
  state: StepState;
  sub: StepSub | null;
  /** The page it makes (a done step links to its node). */
  page?: string;
  secs?: number;
  errors?: number;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shown = (el: Element | null | undefined): el is HTMLElement => !!el && el.getClientRects().length > 0;
const reduced = () => reducedMotion();
/** A page a writer is at work on. */
export const busy = (s: PageState) => s === 'writing' || s === 'checking' || s === 'fixing';

/** Draws a page of the map (its node) with its parts in these states: markup for the slot. */
export type DrawPage = (node: MapNode, parts: MiniPart[]) => string;

/** The states of a page's `n` parts (its top, then its sections): written, the one being written, the plan, the one that failed. */
export function partsOf(p: BuildPage | undefined, n: number): MiniPart[] {
  const each = (f: (i: number) => MiniPart) => Array.from({ length: n }, (_, i) => f(i));
  if (!p || p.show === 'raw') return each(() => 'raw');
  if (p.show === 'built') return each(() => 'in');
  const k = Math.min(p.k, n - 1);
  if (p.show === 'failed') return p.checked ? each((i) => (i === n - 1 ? 'failed' : 'in')) : each((i) => (i < k ? 'in' : i === k ? 'failed' : 'raw'));
  if (p.state !== 'writing') return each(() => 'in');   // written: being checked or fixed
  return each((i) => (i < k ? 'in' : i === k && p.show === 'firing' ? 'hot' : 'raw'));
}
export const ms = (e: StoredJobEvent) => Date.parse(e.at) || 0;

/** When a page began and ended, whether it was written whole before it was checked, and the order pages were last begun in (1 is first). */
export type PageTimes = { t0?: number; t1?: number; begun?: number; checked?: boolean };
/**
 * Every page's times, from its events: `of` says which page an event is about (by the key the run names pages by) and which state it
 * puts it in (a website's are told in the app's: its checked page is ready, and `checked` says the event is the check itself), or
 * null for an event that is about no page or ends nothing (a website's visit, which comes long after the page was checked).
 */
export function pageTimes(events: readonly StoredJobEvent[], of: (e: StoredJobEvent) => { key: string; state: PageState; checked?: boolean } | null): Record<string, PageTimes> {
  const times: Record<string, PageTimes> = {}, was: Record<string, PageState | undefined> = {};
  let n = 0;
  for (const e of events) {
    const at = of(e);
    if (!at) continue;
    const x = (times[at.key] ??= {});
    if ((at.state === 'writing' || at.state === 'fixing') && was[at.key] !== at.state) x.begun = ++n;
    if (at.state === 'writing') x.t0 ??= ms(e);
    if (at.state === 'writing' && was[at.key] !== 'writing') x.checked = false;   // written again: from nothing
    if (at.state === 'checking' || at.state === 'fixing' || at.checked) x.checked = true;
    if (at.state === 'ready') x.t1 = ms(e);
    was[at.key] = at.state;
  }
  return times;
}

/** A part of a page in words, for the step's sub-line while it is written. */
const PART: Partial<Record<Sketch['k'], string>> = {
  nav: 'Menu', header: 'Header', hero: 'Top of the page', kpis: 'Counts', stats: 'Counts', table: 'Table', list: 'List', form: 'Form',
  auth: 'Sign in form', facts: 'Details', calendar: 'Calendar', board: 'Board', tabs: 'Tabs', search: 'Search', chart: 'Chart', cards: 'Cards',
  gallery: 'Pictures', image: 'Picture', text: 'Text', heading: 'Heading', button: 'Button', timeline: 'Timeline', progress: 'Progress',
  thread: 'Messages', map: 'Map', banner: 'Banner', features: 'Features', logos: 'Logos', cta: 'Call to action', product: 'Product',
  cart: 'Basket', empty: 'Empty state', diagram: 'Diagram', footer: 'Footer', grid: 'Grid', row: 'Row', section: 'Section',
};
export const partName = (k: Sketch['k'] | undefined) => (k ? PART[k] ?? 'Section' : 'Top of the page');

/** The gates in the order a build passes them, and their plain words (Simple's CheckList). */
export const GATE_WORDS: Record<'check' | 'seed' | 'run', string> = { check: 'Code has no mistakes', seed: 'The app builds', run: 'The app starts' };

const CHECK: BuildStep['words'] = ['Check that every page works', 'Checking that every page works', 'Checked that every page works'];

/**
 * Who draws a piece when a plan's run and its build's share one map (the Build view, one run): the build, once its page shows
 * anything (built beats planned beats raw); the plan before that, and always for what the app keeps. The one rule both runs read.
 */
export const buildHas = (run: BuildRun | null | undefined, id: string) => (run?.pages.find((p) => p.id === id)?.show ?? 'raw') !== 'raw';

/** The pages in the order the app comes alive: from Sign in and where each journey starts, along its edges. */
export function journey(d: MapData): string[] {
  const order: string[] = [], into = new Set(d.edges.map((e) => e.b));
  const next = (id: string) => d.edges.filter((e) => e.a === id && !e.b.startsWith('note:')).map((e) => e.b);
  const byRow = [...d.nodes].sort((a, b) => (a.col ?? 0) - (b.col ?? 0) || (a.lane ?? 0) - (b.lane ?? 0));
  for (const root of [...byRow.filter((n) => n.gate), ...byRow.filter((n) => !n.gate && !into.has(n.id))]) {
    const queue = [root.id];   // each journey to its end before the next one starts
    for (let id = queue.shift(); id; id = queue.shift()) {
      if (order.includes(id)) continue;
      order.push(id);
      queue.push(...next(id));
    }
  }
  return [...order, ...byRow.map((n) => n.id).filter((id) => !order.includes(id))];
}

/** The lines of a failure card's technical details: each part's lines, none twice (a stop's `error` and its `stop.detail` are the same words). */
export const detailsOf = (...parts: (string | null | undefined)[]): string => [...new Set(parts.flatMap((x) => (x ? x.split('\n') : [])).filter(Boolean))].join('\n');

/**
 * The ErrorCard's sentence (needs-help.html): the page that failed and why its fixer said; else the page alone; where no page
 * failed (a limit or a restart stopped the build), why it stopped; else only that it did. Each reason is the clause the
 * builder or the API wrote, so a build that gave none reads as it did before.
 */
export function errorSentence(run: BuildRun | undefined, page: BuildPage | undefined): string {
  const failed = page?.show === 'failed' ? page : undefined;
  if (failed) return `I couldn’t finish the ${failed.title} page${failed.reason ? `: ${failed.reason}` : ''}.`;   // its reason was read when the page was folded
  const why = cleanReason(run?.outcome?.stop?.reason);
  if (why) return `The build stopped: ${why}.`;
  return page ? `I couldn’t finish the ${page.title} page.` : 'The build stopped before it finished.';
}

export class BuildRun {
  readonly id: string;
  /** The events seen, by seq: a replay after a reconnect is dropped here. */
  events: StoredJobEvent[] = [];
  pages: BuildPage[] = [];
  steps: BuildStep[] = [];
  /** The page being made now (it fires). */
  current: string | null = null;
  design: DesignTokens | null = null;
  /** It played while someone watched (not a replay): its closing line streams, the pages light, Cinder flares. */
  watched = false;
  /** The person stopped it: what is made is kept. */
  halted = false;
  outcome: { ok: boolean; summary: string; stop?: StopInfo } | null = null;
  /** The page the build said it began with, and why in the screens agent's words: told once, by the first `build.lead`. */
  lead: { page: string; because?: string } | null = null;
  error: string | null = null;
  /** The build's phase now (the last phase event's key): manifest (the pages), check, seed, start. */
  phase = '';
  /** When it reached the checks and the start (ms), for Technical's times. */
  at: { check?: number; start?: number; end?: number } = {};

  private seen = new Set<number>();
  private html: Record<string, { key: string; html: string }> = {};
  /** Which drawing each slot's page is (the attach it was drawn for, and its node): the same again only moves its parts on. */
  private drawn = new WeakMap<HTMLElement, string>();
  private gen = 0;
  private broke = false;
  protected map: FlowMapEngine | null = null;
  /** Its plan's run is on the same map: what the build has not begun is the plan's to draw (`buildHas`). */
  protected withPlan = false;
  private cinder: CinderApi | null = null;
  private draw: DrawPage | null = null;
  private offBase: (() => void) | undefined;
  private cgen = 0;
  private waving = false;
  private attended = false;
  private litT = 0;
  private joinT = 0;
  private last: { current: string | null; show: Record<string, PieceState>; phase: string; ended: boolean } = { current: null, show: {}, phase: '', ended: false };

  private subs = new Set<() => void>();
  private version = 0;

  /** `app`: its name, for "Start Harbour Clinics"; `base`: the run of the build it continues; `onChange`: it ended (an outcome or a stop); `nodes`: the map's pages (a website names its pages by path). */
  constructor(id: string, protected app: string, private base: BuildRun | null = null, private onChange?: () => void, protected nodes: () => MapNode[] = () => []) {
    this.id = id;
    this.derive();
    this.remember();
    // its pages start from the base's as they stand: a reload replays both, and the base may arrive after this one was made
    this.offBase = base?.subscribe(() => { this.safely(() => this.update(false)); });
  }

  /** Stops following the build it continues (the page goes). */
  dispose() { this.offBase?.(); clearTimeout(this.joinT); clearTimeout(this.litT); }

  /* ---------------- for React: `subscribe` on every change, `onChange` on what the frame needs ---------------- */
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.version;
  private emit() { this.version++; this.subs.forEach((f) => f()); }

  get live() { return !this.outcome && !this.halted; }

  /**
   * The line the turn opens with: the page the build began with and, when the plan said why, its reason. The page of the lead
   * (an app names it by its id, a website by its path); for a build from before the lead was told, its first page. Null until
   * one of those is true: a build under way that has not said it yet never names one page and then another.
   */
  get opening(): { title: string; because?: string } | null {
    const lead = this.lead, at = lead && this.pages.find((p) => p.id === lead.page || p.path === lead.page);
    if (lead && at) return { title: at.title, ...(lead.because ? { because: lead.because } : {}) };
    const first = this.pages[0];
    return first && (this.outcome || this.halted || this.pages.some((p) => p.state !== 'planned')) ? { title: first.title } : null;
  }
  /** It stopped because the person stopped it. */
  get cancelled() { return this.halted || this.outcome?.stop?.kind === 'user' || this.error === 'Cancelled by you'; }

  /** An event from the stream; `instant`: it was already there when the stream opened. A seq seen before is dropped. */
  push(e: StoredJobEvent, instant: boolean) {
    if (this.seen.has(e.seq)) return;
    this.seen.add(e.seq);
    this.events.push(e);
    // said once: a replay after a reconnect brings the same event again, and a second one never makes a second line
    if (e.type === 'build.lead' && !this.lead) this.lead = cleanLead(e) ?? null;
    if (!instant) this.watched = true;
    this.safely(() => this.update(!instant));
  }
  /** An event Studio couldn't tell (a malformed event, an engine call) must not stop the ones after it. */
  private safely(f: () => void) {
    try {
      f();
    } catch (err) {
      console.error(err);
      if (!this.broke) {
        this.broke = true;
        toast.error('Part of the build couldn’t be shown; reload to see all of it.');
      }
    }
  }

  /** The person stopped it: what is made is kept, the page being made goes back to dashed where it isn't finished. */
  halt() {
    if (this.halted || this.outcome) return;
    this.halted = true;
    this.update(true);
  }

  /**
   * The map (and the page's Cinder) mirror the run from now on, each page drawn by `draw` (null: it went away). Everything is applied at once.
   * `withPlan`: the plan's run draws on the same map (one run), and keeps what the build has not begun.
   */
  attach(map: FlowMapEngine | null, cinder: CinderApi | null, draw: DrawPage | null = null, withPlan = false) {
    this.map = map;
    this.cinder = cinder;
    this.draw = draw;
    this.withPlan = withPlan;
    this.gen++;
    this.html = {};
    if (!map) return;
    const ids = new Set(map.ids());
    map.dress(() => {   // a map made just now was built in Kiln's neutrals: the pages are drawn on it as they stand, not eased to (one a run has drawn on keeps its transitions)
      if (!withPlan) {   // what the app keeps was made by the plan; a page the build has not listed is not made yet
        for (const r of map.data.records) map.state('rec:' + r.id, 'planned');
        for (const id of ids) if (!id.startsWith('rec:') && !this.pages.some((p) => p.id === id)) { map.state(id, 'raw'); map.wear(id, false); }
      }
      map.redraw();   // each slot's content() is this run's
      this.paint();
    });
    this.help(false);
    this.join();
  }

  get attached() { return !!this.map; }

  /** A page named in a step: its node lights a moment (build-run.js show()). */
  light(id: string) {
    const m = this.map, el = m?.node(id);
    if (!m || !el) return;
    if (m.root.hasAttribute('data-pan')) {
      holdWork(el);   // the person asked for it: Studio scrolls the map for them, and following does not take it back (a map that does not pan has nothing to hold)
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    }
    m.light('node:' + id);
    clearTimeout(this.litT);
    this.litT = window.setTimeout(() => { if (this.map === m && m.root.querySelector('.is-lit') === el) m.light(null); }, 1600);
  }

  /** The node's slot markup (the engine's content() hook): the page, written as far as the build has written it. */
  content(id: string): string | null {
    const node = this.map?.data.nodes.find((n) => n.id === id);
    if (!node || !this.draw || !this.draws(id)) return null;   // a page its plan still draws keeps the plan's sections
    const parts = partsOf(this.pages.find((x) => x.id === id), 1 + node.secs.length), key = parts.join();
    const was = this.html[id];
    if (was?.key === key) return was.html;
    const html = this.draw(node, parts);
    this.html[id] = { key, html };
    return html;
  }

  /* ---------------- the state of everything, from the events ---------------- */
  protected derive() {
    const f = foldBuild(this.events), { gates } = describe(this.events, undefined);
    this.design = f.design;
    this.error = f.error;
    this.outcome = f.done ? { ok: f.done.ok, summary: f.done.summary, stop: f.done.stop } : null;

    // when each page was started, finished and last begun (writing or fixing): the one begun last is the one being made
    this.clock();
    const times = pageTimes(this.events, (e) => (e.type === 'build.page' && e.op === 'put' ? { key: e.id, state: e.state ?? 'ready' } : null));

    // the pages: the build it continues first (as that run has them now), then this one's, which have the last word
    const base = this.base?.pages ?? [];
    const pages = new Map<string, BuildPage>(base.map((p) => [p.id, { ...p }]));
    for (const p of f.pages) {
      const old = pages.get(p.id), t = times[p.id] ?? {};
      const state = p.state ?? 'ready';
      // a page written again starts from nothing; any other keeps what the build it continues had written
      const k = p.sketch.length || (state === 'writing' ? 0 : old?.k ?? 0);
      pages.set(p.id, { id: p.id, title: p.title, path: p.path, state, show: 'raw', k, last: p.sketch[p.sketch.length - 1]?.k ?? old?.last,
        checked: t.checked ?? old?.checked ?? false, errors: p.errors, reason: p.reason, t0: t.t0 ?? old?.t0, t1: t.t1 ?? old?.t1 });
    }
    this.settle([...pages.values()], (p) => times[p.id] ?? {}, base);
    const list = this.pages, over = !!this.outcome || this.halted;

    // the steps: a page each, then the checks, then the start
    const ok = !!this.outcome?.ok, ph = this.phase, end: StepState = this.cancelled ? 'stopped' : 'failed';
    const started = ph === 'start' || ph === 'tour' || ph === 'review' || ph === 'done';
    const checks: StepState = ok || started || gates.get('seed')?.ok ? 'done' : ph === 'check' || ph === 'seed' ? (over ? end : 'doing') : 'todo';
    const start: StepState = ok ? 'done' : started ? (over ? end : 'doing') : 'todo';
    this.steps = [
      ...list.map((p): BuildStep => ({
        key: p.id, page: p.id, words: [`Make the ${p.title} page`, `Making the ${p.title} page`, `Made the ${p.title} page`], tool: `put_page ${p.id}`,
        // a page another writer is still checking shows made on the map, and so in the thread
        state: p.show === 'firing' ? 'doing' : p.show === 'built' || p.show === 'planned' ? 'done' : p.show === 'failed' ? 'failed' : p.show === 'stopped' ? 'stopped' : 'todo',
        sub: p.show !== 'firing' ? null : p.state === 'fixing' ? { kind: 'fix', n: p.errors ?? 1 } : p.state === 'checking' ? { kind: 'check' } : { kind: 'part', name: partName(p.last) },
        secs: p.t0 && p.t1 ? (p.t1 - p.t0) / 1000 : undefined, errors: p.state === 'failed' ? p.errors ?? 1 : undefined,
      })),
      { key: 'check', words: CHECK, tool: 'run_gates', state: checks, sub: checks === 'doing' ? { kind: 'gate', name: GATE_WORDS[ph === 'seed' ? 'seed' : 'check'] } : null,
        secs: checks === 'done' && this.at.check && this.at.start ? (this.at.start - this.at.check) / 1000 : undefined },
      { key: 'start', words: [`Start ${this.app}`, `Starting ${this.app}`, `Started ${this.app}`], tool: 'start_app', state: start, sub: null,
        secs: ok && this.at.start && this.at.end ? (this.at.end - this.at.start) / 1000 : undefined },
    ];
  }

  /** The build's phase now, and when it reached the checks, the start and the end (ms). */
  protected clock() {
    this.phase = '';
    for (const e of this.events) {
      if (e.type === 'phase') this.phase = e.phase;
      if (e.type === 'phase' && e.phase === 'check') this.at.check ??= ms(e);
      if (e.type === 'phase' && e.phase === 'start') this.at.start ??= ms(e);
      if (e.type === 'done') this.at.end = ms(e);
    }
  }

  /**
   * The pages, and what each shows on the map: the one begun last fires, a page another writer is still checking shows made, a stop
   * leaves the one it was on stopped, a page a build it continues made stays made. `base`: that build's pages.
   */
  protected settle(list: BuildPage[], timeOf: (p: BuildPage) => PageTimes, base: BuildPage[] = []) {
    const making = list.filter((p) => busy(p.state)).sort((a, b) => (timeOf(b).begun ?? 0) - (timeOf(a).begun ?? 0))[0];
    const over = !!this.outcome || this.halted;
    this.current = !over && making ? making.id : null;
    for (const p of list) {
      p.show = this.outcome?.ok ? 'built'
        : p.state === 'ready' ? 'built'
        : p.state === 'failed' ? 'failed'
        : busy(p.state) ? (over ? 'stopped' : p.id === this.current ? 'firing' : 'planned')
        : base.find((b) => b.id === p.id && b.show !== 'raw' && b.show !== 'firing')?.show ?? 'raw';
    }
    this.pages = list;
  }

  /** Tells the run again what it has been told (a page's name on the map may have changed since it was); no motion. */
  reread() { this.safely(() => this.update(false)); }

  /* ---------------- the map: states, the page in each slot, Cinder ---------------- */
  private update(motion: boolean) {
    this.derive();
    this.paint();
    if (motion) this.move();
    else if (this.current !== this.last.current) this.join();
    this.help(motion);
    const ended = !this.last.ended && (!!this.outcome || this.halted);
    this.remember();
    this.emit();
    if (ended) { workOver(this.id); this.onChange?.(); }   // the frame re-renders on an ending, not on every page
  }
  protected remember() {
    this.last = { current: this.current, show: Object.fromEntries(this.pages.map((p) => [p.id, p.show])), phase: this.phase, ended: !!this.outcome || this.halted };
  }

  /** This run draws the piece: always alone; beside its plan, once the build has begun the page. */
  protected draws(id: string) { return !this.withPlan || buildHas(this, id); }

  /** Brings the map up to date: each node's state and look, and the page in its slot (in place when only its parts moved on). */
  protected paint() {
    const m = this.map;
    if (!m) return;
    const ids = new Set(m.ids());
    for (const p of this.pages) {
      if (!ids.has(p.id) || !this.draws(p.id)) continue;
      if (!this.waving && m.state(p.id) !== p.show) m.state(p.id, p.show);
      m.wear(p.id, p.show !== 'raw');
    }
    for (const node of m.data.nodes) {
      const slot = m.slot(node.id), html = this.content(node.id);
      if (!slot || html == null) continue;
      const page = slot.querySelector<HTMLElement>(':scope > .s-build-page'), shape = `${this.gen}:${node.id}`;
      if (page && !this.drawn.has(page)) this.drawn.set(page, shape);   // the engine drew it, from this run's content()
      if (page && this.drawn.get(page) === shape) {   // the same page: its parts move on in place (the hot one's rows rise in)
        const parts = partsOf(this.pages.find((x) => x.id === node.id), 1 + node.secs.length);
        page.querySelectorAll<HTMLElement>('.s-build-part').forEach((el, i) => { if (parts[i] && el.dataset.b !== parts[i]) el.dataset.b = parts[i]; });
      } else {
        slot.innerHTML = html;
        const fresh = slot.querySelector<HTMLElement>(':scope > .s-build-page');
        if (fresh) this.drawn.set(fresh, shape);
      }
    }
  }

  /** Cinder works on the page being made, nods as each lands, works from home while the checks run; the moment it runs, the wave. */
  private move() {
    const c = this.cinder, was = this.last;
    if (this.outcome || this.halted) {
      if (was.ended) {
        return;
      }
      if (this.outcome?.ok) {
        void this.finale();
      } else if (this.cancelled) {
        this.rest('idle');
      }
      return;
    }
    for (const p of this.pages) if (p.show === 'built' && was.show[p.id] !== 'built') workDone(this.id, p.id, 'page', 'built');   // made (the page finished: not one that is only no longer the current one, which a parallel build is still busy with), whether it was in view or not
    if (this.current && (this.current !== was.current || (c && this.map && c.state().work !== this.map.node(this.current)))) this.work(this.current);
    if (c && this.map && !reduced() && this.pages.some((p) => p.show === 'built' && was.show[p.id] && was.show[p.id] !== 'built' && was.show[p.id] !== 'raw')) void c.react('nod');
    if (c && !this.current && this.phase !== was.phase && ['check', 'seed', 'start'].includes(this.phase)) { ++this.cgen; c.mood('working'); void c.home(); }
  }

  /** It runs: the pages light along the journey and cool in the same order, Cinder burns white-hot once and rests. */
  private async finale() {
    const m = this.map, c = this.cinder;
    if (c) { ++this.cgen; c.mood('idle'); void c.home(); if (!reduced()) void c.react('done'); }
    if (!m || reduced()) { return; }
    const order = journey(m.data).filter((id) => m.state(id) === 'built');
    this.waving = true;
    try {
      for (const [j, id] of order.entries()) {
        setTimeout(() => { if (this.map === m) m.state(id, 'firing'); }, j * 140);
        setTimeout(() => { if (this.map === m) m.state(id, 'built'); }, j * 140 + 460);
      }
      await sleep(order.length * 140 + 480);
    } finally {
      this.waving = false;
      this.paint();   // the map now (a remount or Simple ↔ Technical during the wave drew another one)
    }
  }

  /** A build that needs help: Cinder attends the page it couldn't finish (once, as it loads or as it fails). */
  private help(motion: boolean) {
    const c = this.cinder, m = this.map;
    if (!c || !m || this.attended || !this.outcome || this.outcome.ok || this.cancelled) return;
    this.attended = true;
    const failed = this.pages.find((p) => p.show === 'failed');
    c.mood('help');
    const g = ++this.cgen;
    void (async () => {
      await sleep(motion ? 200 : 700);
      const el = failed && m.node(failed.id);
      if (g !== this.cgen || this.map !== m || !shown(el)) return;
      c.attend(el, 1800);
      if (!reduced()) await c.react('startle');
      if (g === this.cgen) c.mood('help');
    })();
  }

  /** Cinder joins the page being made in a build opened mid-way, once what was already there has been applied. */
  private join() {
    if (!this.map) return;
    clearTimeout(this.joinT);
    this.joinT = window.setTimeout(() => {
      const cur = this.current, el = cur && this.map?.node(cur);
      if (el && this.live && this.cinder && this.cinder.state().work !== el) this.work(cur);
    }, 300);
  }

  private work(id: string) {
    const c = this.cinder, el = this.map?.node(id);
    if (!el) return;
    ++this.cgen;
    c?.mood('working');   // (the view follows the work with no character too)
    const title = this.pages.find((p) => p.id === id)?.title ?? this.map?.data.nodes.find((n) => n.id === id)?.name ?? '';
    void followWork(el, { run: this.id, key: id, say: `Building ${title}`.trim(), more: () => this.pages.filter((p) => busy(p.state) && p.id !== id).length });
  }
  private rest(mood: 'idle' | 'help') {
    const c = this.cinder;
    if (!c) return;
    ++this.cgen;
    c.mood(mood);
    void c.home();
  }
}
