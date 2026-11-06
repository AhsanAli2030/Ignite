/**
 * One Build job told on the map and in the thread (building.html, first-build.html, needs-help.html; studio/design/screens/
 * assets/build-run.js). Its events fold into every page's state (build-state.ts `foldBuild`) and the gates (describe.ts); the
 * run shows them: a page node fills with the page as it is written, part by part (the newest part hot), cools when it is
 * ready, keeps the danger edge when it failed, and goes back to dashed when a stop leaves it half made. One page fires at a
 * time: the one Studio started last (a page another writer is still checking shows made). When the build passes while
 * someone watches, the pages light along the journey and cool in the same order, and Cinder burns white-hot once.
 *
 * Events that were already there when the stream opened (a reload, a reconnect's gap) are applied with no motion; a seq seen
 * before is dropped. The pieces' states live here, not in the map, so a map drawn later shows the run as it stands: `attach()`
 * it. A build that continues another (`base`: that build's pages) starts from the pages it had. No React here: the host
 * (build.tsx) re-renders on `subscribe`.
 */
import type { DesignTokens, PageState, Sketch, StopInfo, StoredJobEvent } from 'studio-shared';
import { foldBuild } from '@/components/studio/build/build-state';
import { describe } from '@/components/studio/build/describe';
import { miniHTML, type PartState } from '@/components/studio/build/mini';
import type { StepState } from '@/components/kiln/steps';
import { toast } from '@/components/kiln/toast';
import type { FlowMapEngine } from '@/components/studio/map/flowmap';
import type { MapData, PieceState } from '@/components/studio/map/types';
import type { CinderApi } from '@/hooks/use-cinder';

/** A page of the build as the map and the thread show it. */
export type BuildPage = {
  id: string;
  title: string;
  path?: string;
  /** Where the page is (`ready` for an older build's page, which has no state). */
  state: PageState;
  /** What its node shows. */
  show: PieceState;
  sketch: Sketch[];
  parts: PartState[];
  errors?: number;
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
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const busy = (s: PageState) => s === 'writing' || s === 'checking' || s === 'fixing';
const ms = (e: StoredJobEvent) => Date.parse(e.at) || 0;

/** A part of a page in words, for the step's sub-line while it is written. */
const PART: Partial<Record<Sketch['k'], string>> = {
  nav: 'Menu', header: 'Header', hero: 'Top of the page', kpis: 'Counts', stats: 'Counts', table: 'Table', list: 'List', form: 'Form',
  auth: 'Sign in form', facts: 'Details', calendar: 'Calendar', board: 'Board', tabs: 'Tabs', search: 'Search', chart: 'Chart', cards: 'Cards',
  gallery: 'Pictures', image: 'Picture', text: 'Text', heading: 'Heading', button: 'Button', timeline: 'Timeline', progress: 'Progress',
  thread: 'Messages', map: 'Map', banner: 'Banner', features: 'Features', logos: 'Logos', cta: 'Call to action', product: 'Product',
  cart: 'Basket', empty: 'Empty state', diagram: 'Diagram', footer: 'Footer', grid: 'Grid', row: 'Row', section: 'Section',
};
export const partName = (s: Sketch | undefined) => (s ? PART[s.k] ?? 'Section' : 'Top of the page');

/** The gates in the order a build passes them, and their plain words (Simple's CheckList). */
export const GATE_WORDS: Record<'check' | 'seed' | 'run', string> = { check: 'Code has no mistakes', seed: 'The app builds', run: 'The app starts' };

const CHECK: BuildStep['words'] = ['Check that every page works', 'Checking that every page works', 'Checked that every page works'];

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
  error: string | null = null;
  /** The build's phase now (the last phase event's key): manifest (the pages), check, seed, start. */
  phase = '';
  /** When it reached the checks and the start (ms), for Technical's times. */
  at: { check?: number; start?: number; end?: number } = {};

  private seen = new Set<number>();
  private html: Record<string, { key: string; html: string }> = {};
  /** What each slot's page was drawn from (its sketch and the look): the same again only moves its parts on. */
  private drawn = new WeakMap<HTMLElement, string>();
  private broke = false;
  private map: FlowMapEngine | null = null;
  private cinder: CinderApi | null = null;
  private cgen = 0;
  private waving = false;
  private attended = false;
  private litT = 0;
  private joinT = 0;
  private last: { current: string | null; show: Record<string, PieceState>; phase: string; ended: boolean } = { current: null, show: {}, phase: '', ended: false };

  private subs = new Set<() => void>();
  private version = 0;

  /** `app`: its name, for "Start Harbour Clinics"; `base`: the pages of the build it continues; `onChange`: it ended (an outcome or a stop). */
  constructor(id: string, private app: string, private base: BuildPage[] = [], private onChange?: () => void) {
    this.id = id;
    this.derive();
    this.remember();
  }

  /* ---------------- for React: `subscribe` on every change, `onChange` on what the frame needs ---------------- */
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.version;
  private emit() { this.version++; this.subs.forEach((f) => f()); }

  get live() { return !this.outcome && !this.halted; }
  /** It stopped because the person stopped it. */
  get cancelled() { return this.halted || this.outcome?.stop?.kind === 'user' || this.error === 'Cancelled by you'; }

  /** An event from the stream; `instant`: it was already there when the stream opened. A seq seen before is dropped. */
  push(e: StoredJobEvent, instant: boolean) {
    if (this.seen.has(e.seq)) return;
    this.seen.add(e.seq);
    this.events.push(e);
    if (!instant) this.watched = true;
    try {
      this.update(!instant);
    } catch (err) {
      // an event Studio couldn't tell (a malformed event, an engine call) must not stop the ones after it
      console.error(err);
      if (!this.broke) { this.broke = true; toast.error('Part of the build couldn’t be shown; reload to see all of it.'); }
    }
  }

  /** The person stopped it: what is made is kept, the page being made goes back to dashed where it isn't finished. */
  halt() {
    if (this.halted || this.outcome) return;
    this.halted = true;
    this.update(true);
  }

  /** The map (and the page's Cinder) mirror the run from now on (null: it went away). Everything is applied at once. */
  attach(map: FlowMapEngine | null, cinder: CinderApi | null) {
    this.map = map;
    this.cinder = cinder;
    if (!map) return;
    const ids = new Set(map.ids());
    for (const r of map.data.records) map.state('rec:' + r.id, 'planned');   // what the app keeps was made by the plan
    for (const id of ids) if (!id.startsWith('rec:') && !this.pages.some((p) => p.id === id)) { map.state(id, 'raw'); map.wear(id, false); }
    map.redraw();   // each slot's content() is this run's
    this.paint();
    this.help(false);
    this.join();
  }

  get attached() { return !!this.map; }

  /** A page named in a step: its node lights a moment (build-run.js show()). */
  light(id: string) {
    const m = this.map, el = m?.node(id);
    if (!m || !el) return;
    if (m.root.hasAttribute('data-pan')) el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    m.light('node:' + id);
    clearTimeout(this.litT);
    this.litT = window.setTimeout(() => { if (this.map === m && m.root.querySelector('.is-lit') === el) m.light(null); }, 1600);
  }

  /** The node's slot markup (the engine's content() hook): null while nothing of the page is written (its plan shows). */
  content(id: string): string | null {
    const p = this.pages.find((x) => x.id === id);
    if (!p || p.show === 'raw' || !p.sketch.length) return null;
    const gate = this.map?.data.nodes.find((n) => n.id === id)?.gate ? this.app : null;
    const key = JSON.stringify([p.sketch, p.parts, this.design, gate]);
    const was = this.html[id];
    if (was?.key === key) return was.html;
    const html = miniHTML(p.sketch, p.parts, this.design, gate);
    this.html[id] = { key, html };
    return html;
  }

  /* ---------------- the state of everything, from the events ---------------- */
  private derive() {
    const f = foldBuild(this.events), { gates } = describe(this.events, undefined);
    this.design = f.design;
    this.error = f.error;
    this.outcome = f.done ? { ok: f.done.ok, summary: f.done.summary, stop: f.done.stop } : null;

    // when each page was started, finished and last begun (writing or fixing): the one begun last is the one being made
    const times: Record<string, { t0?: number; t1?: number; begun?: number }> = {}, was: Record<string, PageState | undefined> = {};
    let n = 0;
    for (const e of this.events) {
      if (e.type === 'phase') this.phase = e.phase;
      if (e.type === 'phase' && e.phase === 'check') this.at.check ??= ms(e);
      if (e.type === 'phase' && e.phase === 'start') this.at.start ??= ms(e);
      if (e.type === 'done') this.at.end = ms(e);
      if (e.type !== 'build.page' || e.op !== 'put') continue;
      const x = (times[e.id] ??= {});
      if ((e.state === 'writing' || e.state === 'fixing') && was[e.id] !== e.state) x.begun = ++n;
      if (e.state === 'writing') x.t0 ??= ms(e);
      if (e.state === 'ready') x.t1 = ms(e);
      was[e.id] = e.state;
    }

    // the pages: the build it continues first (as it left them), then this one's, which have the last word
    const pages = new Map<string, BuildPage>(this.base.map((p) => [p.id, { ...p }]));
    for (const p of f.pages) {
      if (p.removed) { pages.delete(p.id); continue; }
      const old = pages.get(p.id), t = times[p.id] ?? {};
      const state = p.state ?? 'ready';
      // a page written again starts from nothing; any other keeps the page the build it continues had
      const sketch = p.sketch.length ? p.sketch : state === 'writing' ? [] : old?.sketch ?? [];
      pages.set(p.id, { id: p.id, title: p.title, path: p.path, state, show: 'raw', sketch, parts: [], errors: p.errors, t0: t.t0 ?? old?.t0, t1: t.t1 ?? old?.t1 });
    }
    const list = [...pages.values()];
    const begun = (id: string) => times[id]?.begun ?? 0;
    const making = list.filter((p) => busy(p.state)).sort((a, b) => begun(b.id) - begun(a.id))[0];
    const over = !!this.outcome || this.halted;
    this.current = !over && making ? making.id : null;
    for (const p of list) {
      p.show = this.outcome?.ok ? 'built'
        : p.state === 'ready' ? 'built'
        : p.state === 'failed' ? 'failed'
        : busy(p.state) ? (over ? 'stopped' : p.id === this.current ? 'firing' : 'planned')
        : this.base.find((b) => b.id === p.id && b.show !== 'raw' && b.show !== 'firing')?.show ?? 'raw';
      const k = p.sketch.length - 1;
      p.parts = p.sketch.map((_, i) => (i === k && p.state === 'writing' ? (p.show === 'firing' ? 'hot' : p.show === 'stopped' ? 'raw' : 'in') : 'in'));
    }
    this.pages = list;

    // the steps: a page each, then the checks, then the start
    const ok = !!this.outcome?.ok, ph = this.phase, end: StepState = this.cancelled ? 'stopped' : 'failed';
    const started = ph === 'start' || ph === 'tour' || ph === 'review' || ph === 'done';
    const checks: StepState = ok || started || gates.get('seed')?.ok ? 'done' : ph === 'check' || ph === 'seed' ? (over ? end : 'doing') : 'todo';
    const start: StepState = ok ? 'done' : started ? (over ? end : 'doing') : 'todo';
    this.steps = [
      ...list.map((p): BuildStep => ({
        key: p.id, page: p.id, words: [`Make the ${p.title} page`, `Making the ${p.title} page`, `Made the ${p.title} page`], tool: `put_page ${p.id}`,
        state: p.show === 'firing' ? 'doing' : p.show === 'built' ? 'done' : p.show === 'failed' ? 'failed' : p.show === 'stopped' ? 'stopped' : 'todo',
        sub: p.show !== 'firing' ? null : p.state === 'fixing' ? { kind: 'fix', n: p.errors ?? 1 } : p.state === 'checking' ? { kind: 'check' } : { kind: 'part', name: partName(p.sketch[p.sketch.length - 1]) },
        secs: p.t0 && p.t1 ? (p.t1 - p.t0) / 1000 : undefined, errors: p.state === 'failed' ? p.errors ?? 1 : undefined,
      })),
      { key: 'check', words: CHECK, tool: 'run_gates', state: checks, sub: checks === 'doing' ? { kind: 'gate', name: GATE_WORDS[ph === 'seed' ? 'seed' : 'check'] } : null,
        secs: checks === 'done' && this.at.check && this.at.start ? (this.at.start - this.at.check) / 1000 : undefined },
      { key: 'start', words: [`Start ${this.app}`, `Starting ${this.app}`, `Started ${this.app}`], tool: 'start_app', state: start, sub: null,
        secs: ok && this.at.start && this.at.end ? (this.at.end - this.at.start) / 1000 : undefined },
    ];
  }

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
    if (ended) this.onChange?.();   // the frame re-renders on an ending, not on every page
  }
  private remember() {
    this.last = { current: this.current, show: Object.fromEntries(this.pages.map((p) => [p.id, p.show])), phase: this.phase, ended: !!this.outcome || this.halted };
  }

  /** Brings the map up to date: each node's state and look, and the page in its slot (in place when only its parts moved on). */
  private paint() {
    const m = this.map;
    if (!m) return;
    const ids = new Set(m.ids());
    let plans = false;
    for (const p of this.pages) {
      if (!ids.has(p.id)) continue;
      if (!this.waving && m.state(p.id) !== p.show) m.state(p.id, p.show);
      m.wear(p.id, p.show !== 'raw');
      const slot = m.slot(p.id), html = this.content(p.id);
      if (!slot) continue;
      const page = slot.querySelector<HTMLElement>(':scope > .s-build-page');
      if (html == null) {
        plans ||= !!page;   // a page shown made is raw again: its plan comes back
        continue;
      }
      const shape = JSON.stringify([p.sketch, this.design]);
      if (page && this.drawn.get(page) === shape) {
        page.querySelectorAll<HTMLElement>(':scope > .s-build-part').forEach((el, i) => { if (p.parts[i] && el.dataset.b !== p.parts[i]) el.dataset.b = p.parts[i]; });
      } else {
        slot.innerHTML = html;
        const fresh = slot.querySelector<HTMLElement>(':scope > .s-build-page');
        if (fresh) this.drawn.set(fresh, shape);
      }
    }
    if (plans) m.redraw();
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
    }
    if (this.map === m) this.paint();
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
    if (!c || !shown(el)) return;
    ++this.cgen;
    c.mood('working');
    void c.work(el);
  }
  private rest(mood: 'idle' | 'help') {
    const c = this.cinder;
    if (!c) return;
    ++this.cgen;
    c.mood(mood);
    void c.home();
  }
}
