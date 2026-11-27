/**
 * One Plan (SPEC) job told on the map and in the thread (planning.html; studio/design/screens/assets/plan-run.js): its events,
 * in order, become the steps the thread shows and the calls the map takes. What the app keeps fills its lane record by record,
 * then each page is planned in turn (heat on the one being made, its sections one by one, then the cool), then the pages wear
 * the look one after another, then the check. One piece fires at a time. A look that lands before the pages waits for them,
 * so the steps tick in the order the thread lists them. An edit starts from the plan as it was (`spec.snapshot`) and re-plans
 * only what it touched.
 *
 * An app's first plan starts from the Brief's canvas (`Board.canvas`, lib/studio/brief/canvas.ts): what the brief made is on the
 * map already, so it is not made again. What the app keeps and the look are listed first, done from the start when the brief made
 * them; a table the plan tells as the map holds it stays as it is, one that differs fires and cools; the look ripples only when it
 * is not the one worn; when the site map lands, a page that was one of the Brief's screens takes that screen's state and look (none
 * blinks), the new ones fire one by one, wearing the look, and a screen the plan has no page for leaves the map.
 *
 * Events that were already there when the stream opened (a reload, a reconnect's gap) are applied at once, with no motion;
 * the rest play. The pieces' states live here, not in the map, so a map mounted later (another view, Simple ↔ Technical) shows
 * the run as it stands: `attach()` it. On the Build view it shares the map with its build: what the build has (`held`) is not
 * drawn from here, and the character and the view follow only the run that `leads`. No React here: the host (plan.tsx)
 * re-renders on `subscribe`.
 */
import { clause, type DesignTokens, fieldInfo, LOOK_REQUEST, lookFromTokens, type MapData, type MapLook, type PieceState, plural, tablePlural, type RawEntity, type ScreensPlan, snake, type StoredJobEvent } from 'studio-shared';
import type { StepState } from '@/components/kiln/steps';
import { toast } from '@/components/kiln/toast';
import type { FlowMapEngine } from '@/components/studio/map/flowmap';
import type { CinderApi } from '@/hooks/use-cinder';
import { followWork, workDone, workOver } from '@/components/studio/workspace/follow-work';
import { reducedMotion } from '@/lib/reduced-motion';

export type RunKind = 'first' | 'edit' | 'look';
export type StepKey = 'keeps' | 'pages' | 'look' | 'relook' | 'lay' | 'edit' | 'check';
export type RunStep = {
  key: StepKey;
  /** Make, Making, Made: one subject through every state. */
  words: [string, string, string];
  /** Technical's tool, before its time. */
  tool: string;
  state: StepState;
  /** What is being made now ("Patients · 2 of 4"), or the look's name. */
  sub: { name: string; i?: number; n?: number } | null;
  /** When it started and finished in the run (the events' times, ms). */
  t0?: number;
  t1?: number;
};

const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const numWord = (n: number) => NUM[n] ?? String(n);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The beats of a page's sections arriving, and of a record's rows (ms). */
export const SECTIONS = { first: 220, each: 150, last: 240 };
export const ROWS = { first: 160, each: 100, last: 200 };
const words = (field: string) => snake(field).replace(/_/g, ' ');
const an = (w: string) => (/^[aeiou]/i.test(w) ? 'an' : 'a');

const KEEPS: RunStep['words'] = ['Set up what the app keeps', 'Setting up what the app keeps', 'Set up what the app keeps'];
const pagesWords = (n: number): RunStep['words'] => [`Plan the ${numWord(n)} pages`, `Planning the ${numWord(n)} pages`, `Planned the ${numWord(n)} pages`];
const LOOK: RunStep['words'] = ['Choose a look', 'Choosing a look', 'Chose a look'];
const RELOOK: RunStep['words'] = ['Choose another look', 'Choosing another look', 'Chose another look'];
const CHECK: RunStep['words'] = ['Check that it all fits together', 'Checking that it all fits together', 'Checked that it all fits together'];
const EDIT: RunStep['words'] = ['Change the plan', 'Changing the plan', 'Changed the plan'];

/** What an edit did to one table, in words and as its tool: one column added is named, anything else is a change. */
export function editStep(before: RawEntity | undefined, after: RawEntity, thing: string): Pick<RunStep, 'words' | 'tool'> {
  const table = tablePlural(snake(after.model)), was = before?.fields ?? {};
  if (!before) return { words: [`Add ${thing}`, `Adding ${thing}`, `Added ${thing}`], tool: `add_table ${table}` };
  const added = Object.keys(after.fields).filter((k) => !(k in was)), removed = Object.keys(was).filter((k) => !(k in after.fields));
  if (added.length === 1 && !removed.length) {
    const w = `${an(words(added[0]))} ${words(added[0])}`;
    return { words: [`Add ${w} to ${thing}`, `Adding ${w} to ${thing}`, `Added ${w} to ${thing}`], tool: `add_column ${table}.${snake(added[0])}` };
  }
  return { words: [`Change ${thing}`, `Changing ${thing}`, `Changed ${thing}`], tool: `put_table ${table}` };
}

/** The Brief's canvas an app's first plan starts from: each piece's state, the look its planned pages wear, the data model compiled from the Brief (none without a skeleton that compiles), and whether a look is being made for it. */
export type Start = { pieces: Record<string, PieceState>; look: MapLook | null; entities: RawEntity[]; preparing: boolean };

/**
 * What the run needs from the host: the map's pieces, and which record an entity model is. An app's also gives the Brief's canvas a first plan starts from
 * (`canvas`), and the piece of it a plan's page was (`was`: the Brief's screen it was made for).
 */
export type Board = { data: () => MapData | null; recOf: (model: string) => string | null; canvas?: () => Start | null; was?: (page: { id: string; title: string }) => string | null };

/** A table's fields as the map draws them and the app keeps them: each by its name and kind, whatever order they are written in. */
const fieldsOf = (e: RawEntity) => JSON.stringify(Object.keys(e.fields).sort().map((k) => fieldInfo(k, e.fields[k])));
/** Two looks the same to the eye (the name a plan gives its direction is not on the map). */
const sameLook = (a: MapLook, b: MapLook) => JSON.stringify({ ...a, name: undefined }) === JSON.stringify({ ...b, name: undefined });

export class PlanRun {
  readonly id: string;
  readonly kind: RunKind;
  steps: RunStep[];
  /** Every piece's state, by map id ('today', 'rec:patient'): the map mirrors it. */
  pieces: Record<string, PieceState>;
  /** How many sections (or rows) of a piece show; none: all. */
  fills: Record<string, number | null> = {};
  /** The look each page wears. */
  worn: Record<string, MapLook> = {};
  /** The events seen, by seq: a replay after a reconnect is dropped here. */
  events: StoredJobEvent[] = [];
  /** It played while someone watched (not a replay): its opening line streams. */
  watched = false;
  halted = false;
  cancelled = false;
  /** `version`: the spec version a passed run says it made, in its `done` (an app's; older runs have none). */
  outcome: { ok: boolean; summary: string; version?: number } | null = null;
  error: string | null = null;
  /** The plan's pages, in the plan's order, once they are known. */
  screens: ScreensPlan | null = null;
  /** It started from the Brief's canvas (an app's first plan): what the brief made is on the map already. */
  readonly canvas: boolean;
  /** What the app keeps was made from the brief (its skeleton compiled, every record planned): its step is done from the start. */
  readonly kept: boolean;

  private seen = new Set<number>();
  private q: (() => void | Promise<void>)[] = [];
  private running = false;
  private before: Record<string, RawEntity> = {};
  private changed: string[] = [];
  protected pendingLook: MapLook | null = null;
  protected look: MapLook | null = null;
  private expect = 0;
  protected map: FlowMapEngine | null = null;
  protected cinder: CinderApi | null = null;
  /** A piece the build on the same map draws now (build-run.ts `buildHas`): its state, parts and look are not drawn from here. */
  protected held: (id: string) => boolean = () => false;
  /** This run has the character and the view (false: the build beside it does). */
  protected leads = true;
  protected cgen = 0;
  private subs = new Set<() => void>();
  private version = 0;
  private broke = false;

  /** `onChange`: told when the run has a new event, an outcome or a stop (not on every tick: the frame re-renders on it). */
  constructor(id: string, prompt: string | null | undefined, protected board: Board, from: Record<string, PieceState> = {}, worn: Record<string, MapLook> = {}, protected onChange?: () => void) {
    this.id = id;
    this.kind = !prompt ? 'first' : prompt === LOOK_REQUEST ? 'look' : 'edit';
    const step = (key: StepKey, w: RunStep['words'], tool: string, state: StepState = 'todo'): RunStep => ({ key, words: w, tool, state, sub: null });
    const pages = step('pages', pagesWords(board.data()?.nodes.length ?? 0), 'plan_page'), check = step('check', CHECK, 'check_spec');
    // an app's first plan starts from the Brief's canvas: what the app keeps and the look come first, done when the brief made them, the look under way while it is
    // still being made for the brief (what the plan waits for). One run again ("Carry on") starts from where the one before left the map
    const start = this.kind === 'first' ? board.canvas?.() ?? null : null, fresh = !Object.keys(from).length;
    this.canvas = !!start;
    this.kept = !!start?.entities.length && Object.entries(start.pieces).every(([id, s]) => !id.startsWith('rec:') || s === 'planned');
    this.steps = start ? [step('keeps', KEEPS, 'add_table', this.kept ? 'done' : 'todo'), step('look', LOOK, 'set_look', start.look ? 'done' : start.preparing ? 'doing' : 'todo'), pages, check]
      : this.kind === 'first' ? [step('keeps', KEEPS, 'add_table'), pages, step('look', LOOK, 'set_look'), check]
      : this.kind === 'look' ? [step('relook', RELOOK, 'set_look'), check]
      : [step('edit', EDIT, 'put_table'), check];
    this.pieces = { ...(start && fresh ? start.pieces : from) };
    this.worn = { ...worn };
    if (!start) return;
    for (const e of start.entities) this.before[e.model] = e;
    this.look = start.look;
    if (start.look && fresh) for (const n of board.data()?.nodes ?? []) if (start.pieces[n.id] === 'planned') this.worn[n.id] = start.look;   // each planned page wears it, the gate too, as on the Brief view
  }

  /* ---------------- for React: `subscribe` on every tick (steps, pieces), `onChange` on what the frame needs ---------------- */
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.version;
  protected emit() { this.version++; this.subs.forEach((f) => f()); }
  protected coarse() { this.emit(); this.onChange?.(); }

  /**
   * The map mirrors the run from now on (null: it went away). Everything is applied at once. `held`: the pieces a build on the same
   * map draws; `leads`: the run has the character and the view.
   */
  attach(map: FlowMapEngine | null, cinder: CinderApi | null, held: (id: string) => boolean = () => false, leads = true) {
    this.map = map;
    this.cinder = cinder;
    this.held = held;
    this.leads = leads;
    if (!map) return;
    map.dress(() => {   // a map made just now was built in Kiln's neutrals: the run's pieces and looks are drawn on it, not eased to (one a run has drawn on keeps its transitions)
      for (const id of map.ids()) {
        if (held(id)) continue;
        const s = this.pieces[id] ?? 'raw';
        if (map.state(id) !== s) map.state(id, s);
        map.fill(id, s === 'raw' ? 0 : this.fills[id] ?? null);
        map.wear(id, this.worn[id] ?? false);
      }
    });
  }

  /** An event from the stream; `instant`: it was already there when the stream opened. A seq seen before is dropped. */
  push(e: StoredJobEvent, instant: boolean) {
    if (this.seen.has(e.seq)) return;
    this.seen.add(e.seq);
    this.events.push(e);
    if (e.type === 'spec.screens' && this.canvas && !this.halted) this.carry(e.plan);   // now: before the map is drawn again with the plan's pages
    this.q.push(() => this.take(e, instant));
    this.coarse();   // the plan it draws may have changed
    if (!this.running) void this.run();
  }

  /** The person stopped it: what is made is kept, the piece being made stops where it is. */
  halt() {
    if (this.halted || this.outcome) return;
    this.halted = true;
    this.cancelled = true;
    this.q = [];
    for (const [id, s] of Object.entries(this.pieces)) if (s === 'firing') this.set(id, this.cur === id ? 'stopped' : 'planned');
    const live = this.steps.find((s) => s.state === 'doing');
    if (live) live.state = 'stopped';
    workOver(this.id);
    void this.rest(false);
    this.coarse();
  }

  get live() { return !this.outcome && !this.halted; }
  /** The plan has pages to draw (an event that brought them has arrived). */
  get hasPages() { return this.events.some((e) => e.type === 'spec.screens' || (e.type === 'spec.snapshot' && !!e.screens)); }

  /* ---------------- the queue: one thing at a time; what was already there runs at once ---------------- */
  private async run() {
    this.running = true;
    try {
      while (this.q.length) {
        const task = this.q.shift()!;
        try {
          const r = task();
          if (r) await r;
        } catch (e) {
          // one event Studio couldn't tell (a malformed event, an engine call) must not stop the ones after it
          console.error(e);
          if (!this.broke) { this.broke = true; toast.error('Part of the plan couldn’t be shown; reload to see all of it.'); }
        }
      }
    } finally {
      this.running = false;
    }
  }

  protected at = (e: StoredJobEvent) => Date.parse(e.at) || undefined;
  protected step(k: StepKey) { return this.steps.find((s) => s.key === k); }
  protected go(k: StepKey, sub?: RunStep['sub']) {
    const s = this.step(k);
    if (!s || s.state === 'done') return;
    s.state = 'doing';
    if (sub !== undefined) s.sub = sub;
    this.emit();
  }
  protected finish(k: StepKey) {
    const s = this.step(k);
    if (!s || s.state === 'done') return;
    s.state = 'done';
    this.emit();
  }

  protected take(e: StoredJobEvent, instant: boolean): void | Promise<void> {
    if (this.halted && e.type !== 'error' && e.type !== 'done') return;
    if (!instant) this.watched = true;
    switch (e.type) {
      case 'spec.snapshot': return this.baseline(e.entities, e.screens ?? null, e.look ?? null, e.direction ?? '');
      case 'spec.plan': this.expect = e.entities.length; return;
      case 'lane': return this.lane(e.lane, e.state, this.at(e), instant);
      case 'spec.entity': if (e.op === 'put' && e.entity) return this.entity(e.entity, e.by === 'editor', instant); return;
      case 'spec.screens': this.screens = e.plan; return this.pages(instant);
      case 'spec.look': return this.lookLands(e.design, e.direction, instant, this.at(e));
      case 'spec.check': { const s = this.step('check'); if (s) { s.t1 = this.at(e); if (e.ok) this.finish('check'); else { s.state = 'failed'; this.emit(); } } return; }
      case 'error': this.error = e.message; if (e.message === 'Cancelled by you') this.cancelled = true; return;
      case 'done': return this.end(e.ok, e.summary, instant, e.version);
    }
  }

  /** An edit's starting point: the plan as it was, made and worn, with no motion. */
  private baseline(entities: RawEntity[], screens: ScreensPlan | null, look: DesignTokens | null, direction: string) {
    for (const x of entities) { this.before[x.model] = x; const r = this.board.recOf(x.model); if (r) this.made('rec:' + r); }
    this.screens = screens;
    this.look = look ? this.named(look, direction) : null;
    for (const id of this.pageIds()) { this.made(id); if (this.look) this.wear(id, this.look, true); }
    this.emit();
  }

  protected lane(lane: string, state: string, at?: number, instant = false) {
    const k: StepKey | null = lane === 'schema' ? (this.kind === 'edit' ? 'edit' : this.kind === 'first' ? 'keeps' : null)
      : lane === 'screens' ? 'pages' : lane === 'look' ? (this.kind === 'look' ? 'relook' : 'look') : lane === 'check' ? 'check' : null;
    const s = k && this.step(k);
    if (!s) return;
    if (state === 'working') {
      s.t0 ??= at;
      // the look is chosen beside the rest: its step is live only while the pages wear it (on the Brief's canvas its pages are there to wear it as soon as
      // it is being made); what follows what the app keeps waits for it
      if ((k !== 'look' || this.canvas) && !((k === 'pages' || k === 'look') && this.step('keeps')?.state !== 'done')) this.go(k);
    } else if (state === 'done') {
      s.t1 = at;
      if (k === 'keeps') s.tool = `add_table ×${Object.keys(this.before).length}`;
      if (k === 'keeps' || k === 'edit' || k === 'check') {
        const was = s.state;
        this.finish(k);
        if (was !== 'done') this.landed();   // (what the brief made was done from the start: nothing lands)
        if (k === 'keeps' && this.pendingLook) return this.letLook(instant);
      }
    } else if (state === 'failed') {
      s.state = 'failed';
      this.emit();
    }
  }

  /** A table written: its record fills (an edit's also re-plans the pages that show it); one the map holds as it is told (a first plan's, on the Brief's canvas) stays as it is. */
  private async entity(x: RawEntity, edit: boolean, instant: boolean) {
    const r = this.board.recOf(x.model), key = r && 'rec:' + r, d = this.board.data();
    const was = this.before[x.model], same = this.kind !== 'edit' && !!key && this.pieces[key] === 'planned' && !!was && fieldsOf(was) === fieldsOf(x);
    if (this.kind === 'edit') {
      if (!this.changed.includes(x.model)) this.changed.push(x.model);
      const s = this.step('edit')!, rec = d?.records.find((y) => y.id === r);
      Object.assign(s, this.changed.length > 1 ? { words: ['Change what the app keeps', 'Changing what the app keeps', 'Changed what the app keeps'], tool: `put_table ×${this.changed.length}` } : editStep(this.before[x.model], x, (rec?.name ?? plural(x.model)).toLowerCase()));
      this.go('edit');
    } else {
      this.before[x.model] = x;
      const i = Object.keys(this.before).indexOf(x.model) + 1;
      this.go('keeps', { name: d?.records.find((y) => y.id === r)?.name ?? plural(x.model), i, n: Math.max(i, this.expect) });
    }
    this.before[x.model] = x;
    if (same) return;
    const pages = edit ? (this.screens?.pages ?? []).filter((p) => p.entity === x.model).map((p) => p.id) : [];
    if (instant) { if (key) this.made(key); pages.forEach((id) => this.made(id)); return; }
    if (edit) {
      const ids = [key, ...pages].filter((k): k is string => !!k);
      ids.forEach((id) => this.set(id, 'firing'));
      this.work(ids[ids.length - 1], 'Changing');
      await sleep(1500);
      if (this.halted) return;
      ids.forEach((id) => this.set(id, 'planned'));
      this.cooled(...ids);
      this.landed();
      return;
    }
    if (key) await this.make(key, this.parts(key), ROWS);
  }

  /**
   * A piece is made: it fires, its parts (sections, rows) appear one after another, then it cools. `t`: the beat before the first part,
   * between parts, and before the cool (ms). false: it was stopped on the way.
   */
  protected async make(id: string, parts: number, t: { first: number; each: number; last: number }): Promise<boolean> {
    this.fill(id, 0); this.set(id, 'firing'); this.work(id);
    for (let i = 0; i < parts; i++) { await sleep(i ? t.each : t.first); if (this.halted) return false; this.fill(id, i + 1); }
    await sleep(t.last); if (this.halted) return false;
    this.fill(id, null); this.set(id, 'planned'); this.cooled(id); this.landed();
    return true;
  }

  /**
   * The pages, planned one after another; then the look, if it came first. A page the map holds planned already (on the Brief's canvas, the screen it was) stays
   * as it is; on the Brief's canvas a new one wears the look as it is planned, once the look is chosen.
   */
  protected async pages(instant: boolean) {
    const ids = this.pageIds(), s = this.step('pages');
    if (s) { s.words = pagesWords(ids.length); s.tool = `plan_page ×${ids.length}`; }
    const keeps = this.step('keeps');
    if (keeps && keeps.state !== 'done') { keeps.state = 'done'; }
    if (this.canvas && this.pendingLook) await this.letLook(instant);
    const d = this.board.data();
    for (const [i, id] of ids.entries()) {
      if (this.pieces[id] === 'planned') continue;
      this.go('pages', { name: d?.nodes.find((n) => n.id === id)?.name ?? id, i: i + 1, n: ids.length });
      const L = this.canvas && this.step('look')?.state === 'done' ? this.look : null;
      if (L) this.wear(id, L, instant);
      if (instant) { this.made(id); continue; }
      if (!(await this.make(id, this.parts(id), SECTIONS))) return;
    }
    if (s) { s.sub = null; this.finish('pages'); }
    if (this.pendingLook) await this.letLook(instant);
  }

  /** The pages that were the Brief's screens take those screens' states and looks (a real plan names its pages afresh), so the map draws them as they were: none blinks. */
  private carry(plan: ScreensPlan) {
    const taken = new Set<string>(plan.pages.map((p) => p.id));   // a screen whose own page is in the plan is that page's: another page with its title is new, and fires
    for (const p of plan.pages) {
      const was = this.board.was?.(p);
      if (!was || was === p.id || taken.has(was) || this.pieces[p.id] || this.pieces[was] !== 'planned') continue;
      taken.add(was);
      this.set(p.id, 'planned');
      if (this.worn[was]) this.wear(p.id, this.worn[was], true);
    }
  }

  private lookLands(design: DesignTokens, direction: string, instant: boolean, at?: number) {
    const L = this.named(design, direction), k: StepKey = this.kind === 'look' ? 'relook' : 'look', s = this.step(k);
    if (s) s.t1 = at;
    const worn = this.look;
    this.look = L;
    if (!L) { this.finish(k); return; }
    if (this.canvas && worn && sameLook(worn, L)) { this.finish(k); return; }   // the look the Brief's canvas wears: nothing changes
    if (this.kind === 'first') { this.pendingLook = L; return this.letLook(instant); }
    return this.ripple(L, k, instant);
  }

  /** A first plan's look, once the steps the thread lists above it are done (so they tick in that order): the pages wear it. */
  protected async letLook(instant: boolean) {
    const L = this.pendingLook, at = this.steps.findIndex((x) => x.key === 'look');
    if (!L || this.steps.slice(0, at).some((x) => x.state !== 'done')) return;
    this.pendingLook = null;
    await this.ripple(L, 'look', instant);
  }

  /** The pages wear the look one after another: a ripple of heat across the map, one page at a time. */
  protected async ripple(L: MapLook, k: StepKey, instant: boolean) {
    this.go(k, { name: L.name ?? '' });
    const first = !instant ? this.pageIds().find((id) => this.pieces[id] === 'planned') : undefined;
    if (first) this.work(first, 'Choosing a look');   // plan-run.js: Cinder works from the first page
    for (const id of this.pageIds()) {
      if (this.pieces[id] !== 'planned') continue;
      if (instant) { this.wear(id, L, true); continue; }
      this.set(id, 'firing'); this.wear(id, L);
      await sleep(110);
      this.set(id, 'planned');
      if (this.halted) return;
    }
    if (!instant) { await sleep(400); if (this.halted) return; }
    if (first) workDone(this.id, first, 'page', 'planned');   // the look is chosen: its line and its glide are over (the piece was the first page's)
    this.finish(k);
    this.landed();
  }

  protected async end(ok: boolean, summary: string, instant: boolean, version?: number) {
    if (this.pendingLook && ok) { const L = this.pendingLook; this.pendingLook = null; await this.ripple(L, 'look', instant); }
    this.outcome = { ok, summary, version };
    workOver(this.id);
    if (ok) {
      for (const s of this.steps) if (s.state !== 'done') s.state = 'done';
    } else if (!this.halted) {
      // the step it was on stops there (one that failed already says so), and so does the piece it was making
      const s = this.steps.find((x) => x.state === 'doing') ?? this.steps.find((x) => x.state === 'todo');
      if (s && !this.steps.some((x) => x.state === 'failed')) s.state = this.cancelled ? 'stopped' : 'failed';
      for (const x of this.steps) if (x.state === 'doing') x.state = 'stopped';
      for (const [id, st] of Object.entries(this.pieces)) if (st === 'firing') this.set(id, 'stopped');
    }
    this.coarse();
    if (!instant) void this.rest(ok);
  }

  /* ---------------- pieces ---------------- */
  /** The pages, in the plan's order (as it lists them: the gate last) and the Sign in the map adds when the plan has none; before the plan, the map's nodes. */
  pageIds(): string[] {
    const plan = this.screens?.pages.map((p) => p.id) ?? [], nodes = this.board.data()?.nodes ?? [];
    return plan.length ? [...plan, ...nodes.filter((n) => n.gate && !plan.includes(n.id)).map((n) => n.id)] : nodes.map((n) => n.id);
  }
  protected named(t: DesignTokens, direction: string): MapLook | null {
    const L = lookFromTokens(t);
    return L ? { ...L, name: clause(direction) || L.name } : null;
  }
  /** The sections of a node, or the rows (Simple) or columns (Technical) of a record that show. */
  protected parts(id: string): number {
    const el = this.map && (id.startsWith('rec:') ? this.map.record(id.slice(4)) : this.map.node(id));
    if (el) return el.querySelectorAll(id.startsWith('rec:') ? '.s-fm-row1:not([data-hide]), .s-fm-col:not([data-hide])' : '.s-fm-sec').length;
    const d = this.board.data();
    return id.startsWith('rec:') ? d?.records.find((r) => 'rec:' + r.id === id)?.rows.length ?? 0 : d?.nodes.find((n) => n.id === id)?.secs.length ?? 0;
  }
  protected cur: string | null = null;
  protected set(id: string, s: PieceState) {
    if (s === 'firing') this.cur = id;
    this.pieces[id] = s;
    if (!this.held(id)) this.map?.state(id, s);
    this.emit();
  }
  protected fill(id: string, n: number | null) { this.fills[id] = n; if (!this.held(id)) this.map?.fill(id, n); }
  /** `still`: the look was already there (a run played back, an edit's starting point, a page that takes its screen's): the page is drawn in it as it stands, not eased to it from the neutrals (first dark, 1.6 s to light). */
  protected wear(id: string, L: MapLook, still = false) { this.worn[id] = L; if (this.held(id)) return; const m = this.map; if (m && still) m.snap(() => m.wear(id, L)); else m?.wear(id, L); }
  /** Made, all of it, with no motion. */
  protected made(id: string) { this.fill(id, null); if (this.pieces[id] !== 'planned') this.set(id, 'planned'); }

  /* ---------------- Cinder works on the piece being made, nods as it lands, goes home when the plan is ready ---------------- */
  protected work(id: string, verb = 'Planning') {
    const c = this.cinder, el = this.map && (id.startsWith('rec:') ? this.map.record(id.slice(4)) : this.map.node(id));
    if (!el || !this.leads || this.held(id)) return;   // the build beside it has the character and the view now, or this piece
    ++this.cgen;
    c?.mood('working');   // (the view follows the work with no character too)
    const zoomed = document.querySelector(`.s-pm[data-open][data-page="${CSS.escape(id)}"] .s-pg`);   // a page zoomed into: the piece is its diagram, which is what can be seen of it
    const d = this.board.data(), name = (id.startsWith('rec:') ? d?.records.find((r) => 'rec:' + r.id === id)?.name : d?.nodes.find((n) => n.id === id)?.name) ?? '';
    void followWork(zoomed ?? el, { run: this.id, key: id, say: verb === 'Choosing a look' ? verb : `${verb} ${name}`.trim() });
  }
  /** Pieces made: if one was out of view while the view was held still, it is counted on the line until it is seen. */
  protected cooled(...ids: string[]) { for (const id of ids) workDone(this.id, id, id.startsWith('rec:') ? 'record' : 'page', 'planned'); }
  protected landed() { if (this.leads && this.cinder && this.map && !reducedMotion()) void this.cinder.react('nod'); }
  protected async rest(delight: boolean) {
    const c = this.cinder;
    if (!c || !this.leads) return;
    const g = ++this.cgen;
    c.mood('idle');
    await c.home();
    if (g === this.cgen && delight) void c.react('delight');
  }
}
