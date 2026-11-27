/* The flow map engine: a line-by-line port of studio/design/screens/assets/flowmap.js (the approved artifact; its header
   documents the idioms, the stages, the layout and the lighting in full). One map from Brief to Build: a lane per role,
   screens as nodes, the journey as edges with small verbs, rules as labels. Dashed = undecided, an ember edge that breathes =
   being made right now, then a slow cool to a solid hairline.

   Stages
     brief   the map as the interview left it: small nodes (icon, name, what happens there), no gate, no records.
     plan    every screen node is its page plan: its sections stacked like a small wireframe. Sign in is a gate across the
             staff lanes, before their pages. The records ("what it keeps") are a lane of their own, each record in the row
             of the page named after it.
     build   the same geometry as plan, so nothing moves; each node's slot takes the real page miniature (see content()).
   The grid is computed for plan/build in every stage, so a node never moves between stages: in brief it is the top strip of
   its plan cell, and it grows down into its plan. A website (layout: 'tree') is the home page on top, its pages in a row
   under it, and its forms in the records band.

   API (new FlowMapEngine(root, options); flow-map.tsx mounts it and exposes it as its ref)
     setStage(s)          re-render for a stage (the caller crossfades: fade(fn) is a 2px-blur crossfade around fn)
     state(id, s)         a node ('today', 'signin') or record ('rec:patients'): raw | firing | planned | built | failed | stopped | ghost
                          (ghost: the answer being pointed at, before it is picked; an edge the data marks `ghost` is drawn so too: dashed).
                          firing → anything else cools over dur-cool. Edges derive from their ends (hot while either end is
                          firing, solid once both are planned/built, dashed otherwise); verbs follow their edge. state(id) reads.
     fill(id, n)          show the first n sections of a node (or rows of a record); n omitted = all. The newest is hot until
                          the next lands or the piece cools.
     setLook(L)           the default look; wear(id, true) dresses a node's page in it, wear(id, L) in another, wear(id, false)
                          back to Kiln's neutrals
     redraw()             after the data changed in place (a section, a row, a column): same states, redrawn
     snap(fn)             make the changes in fn with no transition: a map brought up to date (a run attached to a fresh map) is drawn as it stands,
                          never eased to it from the neutrals it was first built in (a page that is first dark and takes 1.6 s to light)
     dress(fn)            snap(fn) the first time, fn() after: only a map nothing has been drawn on is brought up to date at once. A run attaches again
                          whenever its data changes, and a map already dressed keeps its transitions (a piece's ease-in, its 1.6 s cooling)
     hot(id, i)           mark part i (section, row or column) hot until the piece cools: what a change touched
     slot(id)             the node's slot element (its sections, or the Build miniature)
     node(id) / record(id) / edge(id)    elements (Cinder's perches: nodes and records carry data-cinder-perch)
     light(key)           light like the pointer would: 'node:today' | 'rec:patients' | 'sec:today/n' | 'note:missed' | null, or several
                          keys at once (an array: what a sentence of the brief names; not in the artifact)
     layout()             refit (a ResizeObserver calls it, and the fonts when they load)
     orient()             'v' | 'h'
     states()             a copy of every state, for tests
     stage() · ids() · grid · root · board · data     the current stage, every piece id, the last layout's numbers, elements, data
     setData(D, init?)    the React prop changed: the same engine redrawn from new data (states kept by id, new pieces from init)
     destroy()            stop observing and listening, clear the timers, empty the root
   Build: a node whose slot holds content() (no .s-fm-sec inside) is still lit by a record its sections use.
   state() and fill() may be called before a piece is rendered (Sign in and the records render from the plan stage only):
   the value is kept and applied when it appears.
   Simple and Technical: the engine re-renders its words when html[data-view] changes (routes, tables and columns in mono,
   verbs as moves). Needs window.Kiln (icons). Classes: s-fm-* (flowmap.css). */

import { journeyCells, noteCells } from 'studio-shared';
import type { MapData, MapLook, MapNode, MapNote, MapRecord, MapSection, MapStage, Pair, PieceState, StateInit } from 'studio-shared';
import { reducedMotion } from '@/lib/reduced-motion';

export type FlowMapOptions = {
  data: MapData;
  stage?: MapStage;
  /** Initial states; a string sets every node and record. */
  state?: StateInit;
  /** The app's look, worn by the nodes you wear(). */
  look?: MapLook | null;
  /** The HTML for a node's slot; null for the page plan (Build: the miniature once the page is written). */
  content?: (node: MapNode, stage: MapStage) => string | null | undefined;
  /** A click on a node, record or note. */
  onPick?: (key: string, el: HTMLElement) => void;
  /** What the pointer or focus lights (null when it leaves). */
  onLight?: (key: string | null) => void;
};

/** A box in the journey's axes: u runs along the journey (rows), v across the lanes. */
type Box = { u0: number; u1: number; v0: number; v1: number; uc: number; vc: number; on?: Box };
type Rect = { x: number; y: number; w: number; h: number };
type Pt = [number, number];
type Worn = MapLook | true | null;

/** The last layout's numbers, for one orientation. */
export type Grid =
  | { vert: true; HH: number; top: number; z: number; lw: number; lh: number; CW: number; NW: number; NH: number; G: number; y0: number; score: number }
  | { vert: false; L: number; HH: number; z: number; lw: number; lh: number; LB: number; NH: number; G: number; x0: number; NW: number; G2: number; score: number };

const $ = <E extends Element = HTMLElement>(s: string, el: ParentNode) => el.querySelector<E>(s);
const $$ = <E extends Element = HTMLElement>(s: string, el: ParentNode) => Array.from(el.querySelectorAll<E>(s));
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string | number) => String(s).replace(/[&<>"]/g, (c) => ESC[c]);
const I = (n: string, c?: string) => window.Kiln.icon(n, c);
const tech = () => document.documentElement.dataset.view === 'technical';
const pick = (pair: Pair | string) => (Array.isArray(pair) ? pair[tech() ? 1 : 0] : pair);

/* ---------------- geometry (board pixels at scale 1) ---------------- */
/** The air a question being asked keeps above it (for Cinder), and so the least a page a preview adds keeps from every screen and note. */
const ASK_LEAD = 44;
const K = { pad: 12, G: 40, Gmax: 64, inset: 8, GH: 48, GW: 72, NWmin: 104, NWmax: 232, NHmin: 88, NHmax: 168, NWfull: 150, NHfull: 108, BH: 44, L: 104 };
const R8 = 8;

const done = (s: PieceState | undefined) => s === 'planned' || s === 'built';
const usesOf = (n: MapNode) => { const u: string[] = []; (n.secs || []).forEach((s) => (s.uses || []).forEach((r) => { if (u.indexOf(r) < 0) u.push(r); })); return u; };
const box4 = (e: HTMLElement, x: number, y: number, w?: number, h?: number) => {
  e.style.left = Math.round(x) + 'px'; e.style.top = Math.round(y) + 'px';
  if (w != null) e.style.width = Math.round(w) + 'px';
  if (h != null) e.style.height = Math.round(h) + 'px';
};
const pt = (p: Pt) => Math.round(p[0] * 2) / 2 + ' ' + Math.round(p[1] * 2) / 2;
/** An axis-aligned path with rounded elbows; head: a small arrowhead at the end (interview-v2). */
function route(pts: Pt[], head: boolean): [string, string] {
  const c = pts[pts.length - 1], b = pts[pts.length - 2], dx = Math.sign(c[0] - b[0]), dy = Math.sign(c[1] - b[1]), AL = head ? 6 : 0, AW = 3.5;
  const end: Pt = [c[0] - dx * AL, c[1] - dy * AL];
  let d = 'M' + pt(pts[0]);
  const dist = (p: Pt, q: Pt) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], m = pts[i], n = i === pts.length - 2 ? end : pts[i + 1], r = Math.min(R8, dist(a, m) / 2, dist(m, n) / 2);
    const to = (from: Pt, toward: Pt): Pt => { const l = dist(from, toward) || 1; return [from[0] + (toward[0] - from[0]) / l * r, from[1] + (toward[1] - from[1]) / l * r]; };
    d += ' L' + pt(to(m, a)) + ' Q' + pt(m) + ' ' + pt(to(m, n));
  }
  d += ' L' + pt(end);
  return [d, head ? 'M' + pt(c) + ' L' + pt([end[0] - dy * AW, end[1] + dx * AW]) + ' L' + pt([end[0] + dy * AW, end[1] - dx * AW]) + ' Z' : ''];
}

/* ---------------- markup ---------------- */
function drawHTML(s: MapSection): string {
  const bars = (k: string, ws: number[]) => ws.map((w, i) => '<i class="s-fm-' + k + '"' + (w ? ' style="--w:' + w + '%"' : '') + (i === 0 ? ' data-first' : '') + '></i>').join('');
  switch (s.kind) {
    case 'nums': return '<span class="s-fm-nums">' + (s.nums || []).map((n) => '<b class="k-num">' + esc(n) + '</b>').join('') + '</span>';
    case 'list': return '<span class="s-fm-rows">' + [62, 48, 70, 54, 66].map((w, i) => '<i class="s-fm-row"><i class="s-fm-dot"></i><i class="s-fm-bar" style="--w:' + w + '%"></i>' + (i === 0 ? '<i class="s-fm-pill"></i>' : '') + '</i>').join('') + '</span>';
    case 'table': return '<span class="s-fm-table">' + [0, 1, 2, 3, 4].map(() => '<i class="s-fm-trow"><i></i><i></i><i></i></i>').join('') + '</span>';
    case 'cal': return '<span class="s-fm-cal">' + [[1, 1, 0], [1, 1, 1], [1, 0, 0], [1, 1, 1], [1, 1, 0]].map((d, i) => '<i class="s-fm-day"' + (i === 1 ? ' data-today' : '') + '>' + d.map((b) => (b ? '<i></i>' : '')).join('') + '</i>').join('') + '</span>';
    case 'chips': return '<span class="s-fm-chips">' + bars('chip', [0, 0, 0, 0, 0, 0]) + '</span>';
    case 'times': return '<span class="s-fm-times">' + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => '<i class="s-fm-time"' + (i === 3 ? ' data-on' : '') + '></i>').join('') + '</span>';
    case 'search': return '<span class="s-fm-field">' + I('magnifying-glass') + '</span>';
    case 'form': return '<span class="s-fm-form"><i class="s-fm-input"></i><i class="s-fm-input"></i><i class="s-fm-btn"></i></span>';
    case 'rec': return '<span class="s-fm-recpage"><i class="s-fm-dot"></i><i class="s-fm-bar" style="--w:56%"></i><i class="s-fm-bar" style="--w:40%"></i></span>';
    /* a website's sections */
    case 'hero': return '<span class="s-fm-hero"><span><i class="s-fm-h" style="--w:92%"></i><i class="s-fm-h" style="--w:70%"></i><i class="s-fm-bar" style="--w:80%"></i><i class="s-fm-btn"></i></span><i class="s-fm-photo"></i></span>';
    case 'ticker': return '<span class="s-fm-ticker">' + bars('chip', [0, 0, 0, 0, 0, 0, 0, 0]) + '</span>';
    case 'cards': return '<span class="s-fm-cards">' + [0, 1, 2].map(() => '<i class="s-fm-card"><i class="s-fm-photo"></i><i class="s-fm-bar" style="--w:76%"></i></i>').join('') + '</span>';
    case 'band': return '<span class="s-fm-band"><i class="s-fm-bar" style="--w:48%"></i><i class="s-fm-btn"></i></span>';
    case 'story': return '<span class="s-fm-story"><i class="s-fm-photo"></i><span><i class="s-fm-h" style="--w:88%"></i><i class="s-fm-bar" style="--w:76%"></i><i class="s-fm-bar" style="--w:60%"></i></span></span>';
    case 'text': return '<span class="s-fm-text"><i class="s-fm-h" style="--w:70%"></i><i class="s-fm-bar" style="--w:86%"></i><i class="s-fm-bar" style="--w:58%"></i></span>';
    case 'map': return '<span class="s-fm-mapdraw"><i></i></span>';
    case 'shop': return '<span class="s-fm-rows">' + [62, 48, 70, 54].map((w) => '<i class="s-fm-row"><i class="s-fm-thumb"></i><i class="s-fm-bar" style="--w:' + w + '%"></i><i class="s-fm-pill"></i></i>').join('') + '</span>';
  }
  return '';
}
function nodeLabel(n: MapNode) { return n.name + (n.secs ? ': ' + n.secs.map((s) => (s.label ? s.label[0] : s.tip[0])).join(', ') : ''); }
/** Not in the artifact: a brief node is read as it shows, its name and what happens there. */
const briefLabel = (n: MapNode, sub: string) => n.name + (sub ? ', ' + sub : '');
function noteHTML(x: MapNote) {
  /* Not in the artifact's markup: its pending piece (interview-v2 `.s-iv2-pending`) as a note. The state is its own: the question being asked
     is brighter, the ones the interview still holds open are raw, and the anchor's state never reaches it. The tooltip is the whole question. */
  if (x.kind === 'ask') return '<span class="s-fm-piece s-fm-ask" role="note" tabindex="0" data-note="' + esc(x.id) + '" data-key="note:' + esc(x.id) + '" data-label="' + esc(x.tip) + '" data-state="' + (x.asking ? 'ask' : 'raw') + '" data-trunc data-cinder-perch aria-label="' + esc(x.tip) + '" data-tip="' + esc(x.tip) + '"><span>' + esc(pick(x.t)) + '</span></span>';
  if (x.kind === 'rule') return '<button type="button" class="s-fm-piece s-fm-rule" data-note="' + x.id + '" data-key="note:' + x.id + '" data-label="' + esc(x.t[0]) + '" data-state="solid" aria-label="' + esc(x.t[0]) + '" data-tip="' + esc(x.tip) + '"><span>' + esc(pick(x.t)) + '</span></button>';
  return '<button type="button" class="s-fm-piece s-fm-badge" data-note="' + x.id + '" data-key="note:' + x.id + '" data-label="' + esc(x.tip) + '" data-state="solid" aria-label="' + esc(x.tip) + '" data-tip="' + esc(x.tip) + '">' + I(x.icon || '') + '<span>' + esc(pick(x.t)) + '</span></button>';
}
const LOOKV = ['canvas', 'surface', 'ink', 'muted', 'accent', 'on', 'soft', 'rule'] as const;
/** The app's look as --a-* on an element (the board for the default, a node for its own). */
function lookVars(e: HTMLElement, L: MapLook | null) {
  LOOKV.forEach((k) => { const v = L && L[k]; if (v) e.style.setProperty('--a-' + k, v); else e.style.removeProperty('--a-' + k); });
  if (L) { e.style.setProperty('--a-head', "'" + L.head + "'," + (L.serif ? 'serif' : 'sans-serif')); e.style.setProperty('--a-body', "'" + L.body + "',sans-serif"); }
  else { e.style.removeProperty('--a-head'); e.style.removeProperty('--a-body'); }
}

export class FlowMapEngine {
  readonly root: HTMLElement;
  readonly board: HTMLElement;
  data: MapData;
  /** The last lanes layout's numbers ({ NW, NH, G, CW, z, ... }). */
  grid: Grid | undefined;

  private o: FlowMapOptions;
  private M: { stage: MapStage; look: MapLook | null; st: Record<string, PieceState>; fill: Record<string, number | null | undefined>; wear: Record<string, Worn>; lit: string | string[] | null };
  private byId: Record<string, MapNode> = {};
  private noteById: Record<string, MapNote> = {};
  /** The tree's drop as the real map last drew it (what a preview keeps). */
  private realDrop: number | undefined;
  /** The pane the real map was last laid out for: its box, and the room inside it (a real map that pans has scrollbars in it). */
  private real: { ow: number; oh: number; aw: number; ah: number } | undefined;
  private all: string[] = [];
  private dir: 'v' | 'h' = 'v';
  private R: Record<string, Box | null> = {};
  private z = 1;
  private RM = reducedMotion();
  private unlitT = 0;   // passing over the ground between pieces keeps the lighting a beat, so it never flickers
  private cools = new Map<Element, number>();
  private pts = new WeakMap<Element, Pt[]>();
  private ro: ResizeObserver | null = null;
  private mo: MutationObserver;
  private dead = false;
  /** How many times the board has been drawn: a redraw asked for before another draw happened is not needed after it. */
  private drew = 0;
  /** A run has drawn on this map (`dress`). */
  private dressed = false;

  constructor(root: HTMLElement, o: FlowMapOptions) {
    this.root = root; this.o = o; this.data = o.data;
    this.M = { stage: o.stage || 'plan', look: o.look || null, st: {}, fill: {}, wear: {}, lit: null };
    this.index(o.state);

    /* events */
    root.addEventListener('pointerover', this.onOver);
    root.addEventListener('pointerleave', this.onLeave);
    root.addEventListener('focusin', this.onFocusIn);
    root.addEventListener('focusout', this.onFocusOut);
    root.addEventListener('click', this.onClick);
    // the artifact's shell:view: Simple/Technical changed. A microtask later: React's own flush of the same change is queued behind this callback, and a map it
    // takes away (a view that lays out its panes another way for Technical) is gone by then, so it never draws a picture that is thrown out in the same task
    // (and not at all if the board was drawn since: a view that draws its own content again for Technical has already drawn it, once, with this one's markup)
    this.mo = new MutationObserver(() => { const at = this.drew; queueMicrotask(() => { if (!this.dead && this.drew === at) { this.render(); this.layout(); } }); });
    this.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-view'] });
    if ('ResizeObserver' in window) { this.ro = new ResizeObserver(() => this.layout()); this.ro.observe(root); }
    if (document.fonts) void document.fonts.ready.then(() => this.layout());

    /* mount */
    root.classList.add('s-fm');
    root.innerHTML = '<div class="s-fm-board"></div>';
    this.board = root.firstChild as HTMLElement;
    this.render(); this.layout();
  }

  /** byId, notes and every piece id from the data; pieces without a state take theirs from init (default raw). */
  private index(init?: StateInit) {
    const D = this.data, M = this.M;
    this.byId = {}; D.nodes.forEach((n) => { this.byId[n.id] = n; });
    this.noteById = {}; (D.notes || []).forEach((n) => { this.noteById[n.id] = n; });
    this.all = D.nodes.map((n) => n.id).concat((D.records || []).map((r) => 'rec:' + r.id));
    this.all.forEach((id) => { if (!(id in M.st)) M.st[id] = typeof init === 'string' ? init : (init && init[id]) || 'raw'; });
    const live = new Set(this.all);   // not in the artifact: pieces that left the data (a plan's pages change between runs) leave no state behind
    for (const k of [M.st, M.fill, M.wear]) for (const id of Object.keys(k)) if (!live.has(id)) delete k[id];
  }

  private showsKeeps() { return this.M.stage !== 'brief' && !!(this.data.records && this.data.records.length); }
  private showsGate = (n: MapNode) => (n.gate ? this.M.stage !== 'brief' : true);

  /* ---------------- markup ---------------- */
  private secHTML(n: MapNode, s: MapSection, i: number) {
    const lim = this.M.fill[n.id], on = lim == null || i < lim, label = s.label ? pick(s.label) : '';
    return '<span class="s-fm-sec" data-sec="' + s.id + '" data-kind="' + s.kind + '" data-key="sec:' + n.id + '/' + s.id + '" data-label="' + esc(n.name + ' › ' + (label || pick(s.tip))) + '" data-state="' + (on ? 'in' : 'off') + '"' + (n.areas ? ' style="--a:' + s.id + '"' : '') + ' data-tip="' + esc(pick(s.tip)) + '">' +
      '<span class="s-fm-sec__in">' + (label ? '<span class="s-fm-sec__top"><span class="s-fm-sec__label">' + esc(label) + '</span>' + (s.flag ? '<span class="s-fm-sec__flag" data-tip="' + esc(s.flag) + '">' + I('warning', 'k-i--sm') + '<span class="k-sr">' + esc(s.flag) + '</span></span>' : '') + (s.n != null ? '<span class="s-fm-sec__n k-num">' + s.n + '</span>' : '') + '</span>' : '') +
      '<span class="s-fm-sec__draw" aria-hidden="true">' + drawHTML(s) + '</span></span></span>';
  }
  private planHTML(n: MapNode) {
    return '<span class="s-fm-plan"' + (n.areas ? ' style="--areas:' + esc(n.areas) + '"' : '') + '>' + n.secs.map((s, i) => this.secHTML(n, s, i)).join('') + '</span>' +
      '<span class="s-fm-sketch" aria-hidden="true"><i style="--w:72%"></i><i style="--w:54%"></i><i style="--w:64%"></i></span>';
  }
  private nodeHTML = (n: MapNode) => {
    const M = this.M, st = M.st[n.id], t = tech(), brief = M.stage === 'brief', sub = (t ? n.route : n.sub) ?? '';
    const custom = !brief && this.o.content ? this.o.content(n, M.stage) : null;
    const slot = brief ? '' : '<span class="s-fm-node__slot">' + (custom != null ? custom : this.planHTML(n)) + '</span>';
    return '<button type="button" class="s-fm-piece s-fm-node' + (n.gate ? ' s-fm-node--gate' : '') + '" data-node="' + n.id + '" data-key="node:' + n.id + '" data-label="' + esc(n.name) + '" data-state="' + st + '"' +
      (M.wear[n.id] ? ' data-look' : '') + ' data-cinder-perch aria-label="' + esc(brief ? briefLabel(n, sub) : nodeLabel(n)) + '">' +
      '<span class="s-fm-glow" aria-hidden="true"></span>' +
      '<span class="s-fm-node__head">' + I(n.icon, 'k-i--sm') + '<span class="s-fm-node__name" data-trunc>' + esc(brief ? n.name : t ? n.route : n.name) + '</span>' +
        (brief ? '<span class="s-fm-node__sub" data-trunc>' + esc(sub) + '</span>' : '<span class="s-fm-node__mark" aria-hidden="true">' + I('warning-circle', 'k-i--sm') + '</span>') + '</span>' +
      slot + '</button>';
  };
  private recRowsHTML(r: MapRecord) {
    const lim = this.M.fill['rec:' + r.id];
    if (tech()) return r.cols.map((c, i) => '<span class="s-fm-col" data-state="' + (lim == null || i < lim ? 'in' : 'off') + '"' + (c[2] ? ' data-new' : '') + '><span class="s-fm-col__n" data-trunc>' + esc(c[0]) + '</span><span class="s-fm-col__t">' + esc(c[1]) + '</span></span>').join('');
    return r.rows.map((x, i) => '<span class="s-fm-row1' + (x[3] ? '' : ' s-fm-row1--plain') + '" data-state="' + (lim == null || i < lim ? 'in' : 'off') + '">' + (x[3] ? '<span class="s-fm-av" style="--k-av:' + x[3] + '">' + esc(x[0]) + '</span>' : '') + '<span class="s-fm-row1__n" data-trunc>' + esc(x[1]) + '</span><span class="s-fm-row1__x">' + (x[4] ? I(x[4]) : '') + esc(x[2]) + '</span></span>').join('');
  }
  private recHTML = (r: MapRecord) => {
    const t = tech(), n = t ? r.cols.length : r.n;
    return '<button type="button" class="s-fm-piece s-fm-rec" data-rec="' + r.id + '" data-key="rec:' + r.id + '" data-label="' + esc(r.name) + '" data-state="' + this.M.st['rec:' + r.id] + '" data-cinder-perch aria-label="' + esc(r.name + ', ' + r.n + ' ' + (r.unit || 'examples')) + '"' + (r.tip ? ' data-tip="' + esc(r.tip) + '"' : '') + '>' +
      '<span class="s-fm-glow" aria-hidden="true"></span>' +
      '<span class="s-fm-rec__head"><span class="s-fm-rec__name" data-trunc>' + esc(t ? r.table : r.name) + '</span><span class="s-fm-rec__n" data-tip="' + n + (t ? ' columns' : ' examples') + '"><span class="k-num">' + n + '</span></span></span>' +
      '<span class="s-fm-rec__rows">' + this.recRowsHTML(r) + '</span>' +
      '<span class="s-fm-sketch" aria-hidden="true"><i style="--w:70%"></i><i style="--w:52%"></i><i style="--w:62%"></i></span></button>';
  };
  private render() {
    this.drew++;
    const D = this.data, M = this.M, board = this.board, keeps = this.showsKeeps();
    const lanes = (D.lanes || []).map((l, i) => '<div class="s-fm-lane" data-lane="' + i + '"><span class="s-fm-lane__name">' + esc(pick(l)) + '</span></div>').join('') +
      (keeps ? '<div class="s-fm-lane s-fm-lane--keeps" data-lane="keeps"><span class="s-fm-lane__name">' + esc(pick(D.keeps)) + '</span></div>' : '');
    const edges = (D.edges || []).map((e) => '<g class="s-fm-edge' + (e.kind ? ' s-fm-edge--' + e.kind : '') + '" data-edge="' + e.id + '" data-state="solid"><path class="s-fm-line"/><path class="s-fm-head"/></g>').join('');
    board.dataset.stage = M.stage; board.dataset.layout = D.layout || 'lanes';
    const fresh = document.createElement('template');
    fresh.innerHTML = lanes + '<svg class="s-fm-edges" aria-hidden="true">' + edges + '</svg>' +
      (D.verbs || []).map((v) => '<span class="s-fm-verb" data-verb="' + v.id + '" aria-hidden="true">' + esc(pick(v.t)) + '</span>').join('') +
      D.nodes.filter(this.showsGate).map(this.nodeHTML).join('') + (keeps ? D.records.map(this.recHTML).join('') : '') + (D.notes || []).map(noteHTML).join('');
    this.reconcile(fresh.content);
    this.setLook(M.look); Object.keys(M.wear).forEach((id) => { const w = M.wear[id]; if (w) this.wear(id, w); });
    this.derive(); if (M.lit) this.light(M.lit, false);   // a redraw keeps the lighting; nothing new to tell
  }
  /** The board takes the new markup without replacing a piece it already has: a node or record (`data-key`) keeps its element, and the focus and the hover on it, across a redraw; its attributes and what is inside are drawn again, as a new element's would be. */
  private reconcile(fresh: DocumentFragment) {
    const board = this.board, old = new Map<string, HTMLElement>(), kept = new Set<Node>();
    for (const c of Array.from(board.children) as HTMLElement[]) if (c.dataset.key) old.set(c.dataset.key, c);
    const next = (Array.from(fresh.children) as HTMLElement[]).map((n) => {
      const o = n.dataset.key ? old.get(n.dataset.key) : undefined;
      if (!o || o.tagName !== n.tagName) return n;
      // the new markup's attributes, in its order, as a drawn-again element would have them; one the element already has in its place is only set if its value changed (so `data-state` shows no change it did not make)
      const A = Array.from(o.attributes), B = Array.from(n.attributes);
      let i = 0;
      while (i < A.length && i < B.length && A[i].name === B[i].name) i++;
      for (const a of A.slice(i)) o.removeAttribute(a.name);
      for (const b of B) if (o.getAttribute(b.name) !== b.value) o.setAttribute(b.name, b.value);
      o.replaceChildren(...Array.from(n.childNodes));
      kept.add(o);
      return o;
    });
    for (const c of Array.from(board.childNodes)) if (!kept.has(c)) c.remove();   // the pieces that left, and the lanes, edges, verbs (no key): drawn again
    let at: ChildNode | null = board.firstChild;
    for (const n of next) if (n === at) at = at.nextSibling; else board.insertBefore(n, at);   // only what is out of its place moves
  }
  /** A part changed in words: the section (or row, or column) i is hot until the piece cools. */
  hot(id: string, i: number) {
    const e = this.el(id); if (!e) return;
    const p = $$(id.indexOf('rec:') === 0 ? '.s-fm-row1, .s-fm-col' : '.s-fm-sec', e)[i]; if (p) p.dataset.state = 'hot';
  }

  /* ---------------- states ---------------- */
  private el(id: string) {
    const b = this.board;
    return id.indexOf('rec:') === 0 ? $('[data-rec="' + id.slice(4) + '"]', b) : id.indexOf('note:') === 0 ? $('[data-note="' + id.slice(5) + '"]', b) : $('[data-node="' + id + '"]', b);
  }
  private stOf(id: string): PieceState | undefined { return id.indexOf('note:') === 0 ? 'planned' : this.M.st[id]; }
  /** Edges from their ends, verbs from their edge. */
  private derive() {
    const D = this.data, M = this.M, board = this.board;
    (D.edges || []).forEach((e) => {
      const g = $<SVGGElement>('[data-edge="' + e.id + '"]', board); if (!g) return;
      const ask = e.b.indexOf('note:') === 0 ? this.noteById[e.b.slice(5)] : undefined;   // the link to a question is dashed as interview-v2's q3c is: ask while it is the one being asked, raw while it is held
      const a = this.stOf(e.a), b = this.stOf(e.b), s = ask?.kind === 'ask' ? (ask.asking ? 'ask' : 'raw') : e.ghost ? 'ghost' : M.stage === 'brief' ? 'solid' : (a === 'firing' || b === 'firing') ? 'hot' : done(a) && done(b) ? 'solid' : 'raw';
      if (g.dataset.state !== s) { if (g.dataset.state === 'hot') this.cool(g); g.dataset.state = s; }
    });
    (D.verbs || []).forEach((v) => { const x = $('[data-verb="' + v.id + '"]', board), g = $<SVGGElement>('[data-edge="' + v.edge + '"]', board); if (x && g) x.dataset.state = g.dataset.state; });
    (D.notes || []).forEach((x) => { const n = this.el('note:' + x.id), a = this.stOf(x.anchor); if (n && x.kind !== 'ask') n.dataset.state = M.stage === 'brief' || done(a) || a === 'firing' ? 'solid' : 'raw'; });
  }
  private cool(e: Element) {
    e.setAttribute('data-cool', ''); clearTimeout(this.cools.get(e));
    this.cools.set(e, window.setTimeout(() => { e.removeAttribute('data-cool'); this.cools.delete(e); }, 1700));
  }
  state(id: string): PieceState | undefined;
  state(id: string, s: PieceState): void;
  state(id: string, s?: PieceState | null): PieceState | undefined {
    if (s == null) return this.M.st[id];
    const was = this.M.st[id]; this.M.st[id] = s;
    const e = this.el(id); if (!e) return;
    if (was === 'firing' && s !== 'firing') { this.cool(e); $$('[data-state="hot"]', e).forEach((x) => { x.dataset.state = 'in'; }); }
    e.dataset.state = s; this.derive();
  }
  fill(id: string, n?: number | null) {
    this.M.fill[id] = n;
    const e = this.el(id); if (!e) return;
    const parts = $$(id.indexOf('rec:') === 0 ? '.s-fm-row1, .s-fm-col' : '.s-fm-sec', e);
    parts.forEach((p, i) => {
      const want = n == null || i < n ? 'in' : 'off';
      if (want === 'in' && p.dataset.state === 'off') { p.dataset.state = this.M.st[id] === 'firing' ? 'hot' : 'in'; if (!this.RM) p.animate({ opacity: [0, 1], transform: ['translateY(4px)', 'none'] }, { duration: 200, easing: 'cubic-bezier(.23,1,.32,1)' }); }
      else if (want === 'in' && p.dataset.state === 'hot' && i < (n == null ? parts.length : n) - 1) p.dataset.state = 'in';
      else if (want === 'off') p.dataset.state = 'off';
    });
    if (id.indexOf('rec:') === 0) this.fitRows();
  }
  /** true: the default look; a look object: that look; false: Kiln's neutrals. */
  wear(id: string, L: MapLook | boolean | null) {
    this.M.wear[id] = L || null; const e = this.el(id); if (!e) return;
    e.toggleAttribute('data-look', !!L); lookVars(e, L && L !== true ? L : null);
  }
  setLook(L: MapLook | null) { this.M.look = L || null; lookVars(this.board, this.M.look); }

  /* ---------------- lighting: a record lights where it is shown; a screen or a section lights what it shows ---------------- */
  /** Not in the artifact: several keys light together (what one sentence of the brief names). */
  light(key: string | string[] | null, notify = true) {
    const keys = Array.isArray(key) ? key : key ? [key] : [], board = this.board;
    this.M.lit = keys.length ? key : null; clearTimeout(this.unlitT);
    $$('.is-lit', board).forEach((x) => x.classList.remove('is-lit'));
    board.toggleAttribute('data-lit', keys.length > 0);
    if (!keys.length) { if (notify) this.o.onLight?.(null); return; }
    keys.forEach((k) => this.lightOne(k));
    if (notify) this.o.onLight?.(keys.join(' '));
  }
  private lightOne(key: string) {
    const D = this.data, board = this.board;
    const add = (x: Element | null | undefined) => { if (x) x.classList.add('is-lit'); };
    let recs: string[] = [];
    const kind = key.split(':')[0], id = key.slice(kind.length + 1);
    if (kind === 'rec') {
      recs = [id];
      $$('.s-fm-sec', board).forEach((s) => {
        const n = this.byId[s.closest<HTMLElement>('[data-node]')?.dataset.node ?? ''], d = n && n.secs.find((x) => x.id === s.dataset.sec);
        if (d && d.uses.indexOf(id) >= 0 && s.dataset.state !== 'off') { add(s); add(s.closest('.s-fm-node')); }
      });
      (D.notes || []).forEach((x) => { if (x.uses.indexOf(id) >= 0) add(this.el('note:' + x.id)); });
      D.nodes.forEach((n) => { const e = this.el(n.id); if (e && !$('.s-fm-sec', e) && usesOf(n).indexOf(id) >= 0) add(e); });   // a node whose slot has other content (Build's miniature): lit by what its sections use
    } else if (kind === 'node') {
      const e = this.el(id); add(e); if (e) $$('.s-fm-sec', e).forEach(add); recs = this.byId[id] ? usesOf(this.byId[id]) : [];
      (D.notes || []).forEach((x) => { if (x.kind === 'ask' && x.anchor === id) add(this.el('note:' + x.id)); });   // not in the artifact: the questions about a screen stay lit with it
    } else if (kind === 'sec') {
      const p = id.split('/'), n = this.byId[p[0]], d = n && n.secs.find((x) => x.id === p[1]), e = this.el(p[0]);
      add(e); if (e) add($('[data-sec="' + p[1] + '"]', e)); recs = d ? d.uses : [];
    } else if (kind === 'note') {
      const x = this.noteById[id];
      add(this.el(key)); recs = x ? x.uses : [];
      if (x?.kind === 'ask') add(this.el(x.anchor));   // not in the artifact: a question lights the screen it is about
    }
    recs.forEach((r) => add(this.el('rec:' + r)));
  }

  /* ---------------- geometry ---------------- */
  private xy(p: Pt): Pt { return this.dir === 'v' ? [p[1], p[0]] : p; }
  private ab(r: Rect): Box { return this.dir === 'v' ? { u0: r.y, u1: r.y + r.h, v0: r.x, v1: r.x + r.w, uc: r.y + r.h / 2, vc: r.x + r.w / 2 } : { u0: r.x, u1: r.x + r.w, v0: r.y, v1: r.y + r.h, uc: r.x + r.w / 2, vc: r.y + r.h / 2 }; }
  private size(e: HTMLElement) { return this.dir === 'v' ? { u: e.offsetHeight, v: e.offsetWidth } : { u: e.offsetWidth, v: e.offsetHeight }; }
  private moveTo(e: HTMLElement, u: number, v: number) { const p = this.xy([u, v]); box4(e, p[0], p[1]); }
  /** Lane names wrap within their lane; the tallest sets the head row. */
  private names(maxW: number) {
    let h = 0;
    $$('.s-fm-lane__name', this.board).forEach((n) => { n.style.maxWidth = Math.round(maxW) + 'px'; h = Math.max(h, n.offsetHeight); });
    return h;
  }
  /** The grid for one orientation. */
  private fit(aw: number, ah: number, nl: number, nc: number, gate: boolean, vert: boolean): Grid {
    const P = K.pad;
    if (vert) {
      const HH = this.names(Math.max(K.NWmin, (aw - 2 * P) / nl - 2 * K.inset)) + 8;
      const top = P + HH + (gate ? K.GH : 0);
      const wMin = 2 * P + nl * (K.NWmin + 2 * K.inset), hMin = top + K.G + nc * K.NHmin + (nc - 1) * K.G + P;
      let z = Math.min(1, aw / wMin, ah / hMin); if (z < 0.85) z = 1;
      const lw = Math.max(aw / z, wMin), lh = Math.max(ah / z, hMin);
      const CW = (lw - 2 * P) / nl, NW = Math.min(K.NWmax, CW - 2 * K.inset);
      const avail = lh - top - P - nc * K.G;
      const NH = Math.min(K.NHmax, avail / nc), G = Math.min(K.Gmax, K.G + (avail - nc * NH) / nc);
      const y0 = top + G + Math.max(0, (lh - top - P - nc * (NH + G)) / 2);
      return { vert: true, HH, top, z, lw, lh, CW, NW, NH, G, y0, score: z * Math.min(NW / 176, NH / 128, 1.2) };
    }
    const L = K.L; this.names(K.L - 16); const HH = 0;
    const wMin2 = 2 * P + L + (gate ? K.GW + K.G : 0) + nc * K.NWmin + (nc - 1) * K.G, hMin2 = 2 * P + nl * (K.G + K.NHmin);
    let z = Math.min(1, aw / wMin2, ah / hMin2); if (z < 0.85) z = 1;
    const lw = Math.max(aw / z, wMin2), lh = Math.max(ah / z, hMin2);
    const LB = (lh - 2 * P) / nl, NH = Math.min(K.NHmax, LB - K.G - 4), G = K.G;
    const x0 = P + L + (gate ? K.GW + K.G : 0);
    const wav = lw - x0 - P, NW = Math.min(K.NWmax, (wav - (nc - 1) * K.G) / nc), G2 = Math.min(K.Gmax * 2, (wav - nc * NW) / Math.max(1, nc - 1));
    return { vert: false, L, HH, z, lw, lh, LB, NH, G, x0, NW, G2, score: z * Math.min(NW / 176, NH / 128, 1.2) };
  }
  /** A website: the home page on top, its pages in a row under it, what it collects in a band below (upright only). */
  private layoutTree(aw: number, ah: number) {
    const D = this.data, R = this.R, root = this.root, board = this.board;
    this.dir = 'v'; board.dataset.orient = 'v';
    const P = K.pad, kids = D.nodes.filter((n) => n.depth === 1), nk = D.held?.kids ?? kids.length, recs = D.records || [], RH = recs.length ? 112 : 0;   // `held`: the row is sized for the pages the real map has
    const NW = Math.max(K.NWmin, Math.min(260, (aw - 2 * P - 16 - (nk - 1) * K.G) / nk));
    const GS = Math.max(16, Math.min(K.G, (aw - 2 * P - 16 - nk * NW) / Math.max(1, nk - 1)));   // siblings close up before the map pans
    const HH = 24, avail = ah - 2 * P - (RH ? HH + RH + K.G : 0) - 2 * K.G;
    const NH = Math.max(K.NHmin, Math.min(232, avail / 2)), G = K.G;
    const brief = this.M.stage === 'brief';   // a brief node is the top strip of its plan cell, as in the lanes layout
    /* the questions the interview left open hang under their page, stacked. The home page's keep to the left of the line that runs down from it to
       the pages (so none sits on it) and may reach the row of pages, which then moves down to make room */
    const asks = (D.notes || []).filter((x) => x.kind === 'ask'), home = D.nodes.find((n) => n.depth === 0), above = new Map<string, Box>();
    asks.forEach((x) => { const e = this.el('note:' + x.id); if (e) e.style.maxWidth = Math.round(x.anchor === home?.id ? NW - 16 : NW) + 'px'; });
    const lead = (x: MapNote) => (x.asking ? ASK_LEAD : 8);   // the question being asked keeps 44px of air above it for Cinder, as a screen's top does
    const homeAsks = asks.filter((x) => x.anchor === home?.id).reduce((h, x, i) => { const e = this.el('note:' + x.id); return e ? h + (i ? 4 : lead(x)) + this.size(e).u : h; }, 0);
    // what the home page's questions push the row of pages down by; under a preview it is the real map's own (the preview's notes may be more, and the row of real pages must not move for them)
    const drop = D.held && this.realDrop !== undefined ? this.realDrop : homeAsks ? Math.max(0, (brief ? K.BH : NH) + homeAsks + 8 - (NH + G)) : 0;
    if (!D.held) this.realDrop = drop;
    const lw = Math.max(aw, 2 * P + 16 + nk * NW + (nk - 1) * GS), lh = Math.max(ah, 2 * P + 2 * NH + 2 * G + drop + (RH ? HH + RH + G : 0));
    this.z = 1; root.toggleAttribute('data-pan', lw > aw + 1 || lh > ah + 1);
    board.style.width = lw + 'px'; board.style.height = lh + 'px'; board.style.transform = 'none'; root.style.setProperty('--fm-z', '1');
    board.dataset.density = NW >= K.NWfull && NH >= K.NHfull ? 'full' : 'lite';
    if (NW < 132) board.dataset.narrow = '2'; else if (NW < 160) board.dataset.narrow = '1'; else board.removeAttribute('data-narrow');
    const used = 2 * NH + 2 * G + drop + (RH ? HH + RH + G : 0), y0 = P + G + Math.max(0, (lh - 2 * P - used) / 2), rowW = nk * NW + (nk - 1) * GS, x0 = (lw - rowW) / 2;
    let reach = lw;   // the board's width: a page a preview adds that finds no place in view lies past the row, and the board grows
    D.nodes.filter((n) => !n.free).forEach((n) => {
      const e = this.el(n.id), full = n.depth === 0 ? { x: (lw - NW) / 2, y: y0, w: NW, h: NH } : { x: x0 + (n.idx ?? 0) * (NW + GS), y: y0 + NH + G + drop, w: NW, h: NH };
      const c = brief ? { ...full, h: K.BH } : full;
      if (e) { box4(e, c.x, c.y, c.w, c.h); R[n.id] = this.ab(c); }
    });
    const hangs = new Map<string, Box>();   // what each question hangs from: its page, then the question above it
    const trunks = new Map<string, Pt[]>();   // the route of a line that is not the default (the pages a preview placed, the first question of a column of its own)
    /* under a preview the real row of pages keeps its place, so the home page's questions that the real map made no room for (the preview's own) must not run on
       into it: each takes the next column beside the first, to its left while the board has room there, then to the right of the line down to the pages (a question
       out of line with its page hangs from the page's side by an elbow). Past the last column that fits the stack runs on and reaches the row. */
    const rowTop = D.held ? Math.min(...D.nodes.filter((n) => !n.free && n.depth === 1 && R[n.id]).map((n) => R[n.id]!.u0)) : Infinity;
    const pitch = NW - 8, hc = home && R[home.id] ? R[home.id]!.vc : lw / 2, atLeft = Math.max(0, Math.floor((hc - 8 - (NW - 16) - P) / pitch)), atRight = Math.max(0, Math.floor((lw - P - hc - 8) / pitch));
    let col = 0;
    asks.forEach((x) => {
      const e = this.el('note:' + x.id); if (!e || !R[x.anchor]) return;
      const s = this.size(e), isHome = x.anchor === home?.id, last = hangs.get(x.anchor);
      let fresh = false;
      if (isHome && last && D.held && col < atLeft + atRight && last.u1 + 4 + s.u > rowTop - 8) { col++; fresh = true; hangs.delete(x.anchor); }
      const A = hangs.get(x.anchor) ?? R[x.anchor]!, u = A.u1 + (hangs.has(x.anchor) ? 4 : lead(x)), c = R[x.anchor]!.vc;   // c: the page's middle, where the line to its pages leaves it
      const right = col > atLeft, v0 = !isHome ? c - s.v / 2 : !col ? c - 8 - s.v : right ? c + 8 + (col - atLeft - 1) * pitch : c - 8 - col * pitch - s.v;
      const B: Box = { u0: u, u1: u + s.u, v0, v1: v0 + s.v, uc: u + s.u / 2, vc: !isHome ? c : right ? v0 + 10 : v0 + s.v - 10 };   // vc: where the quiet line meets it
      this.moveTo(e, u, v0); R['note:' + x.id] = B; hangs.set(x.anchor, B); above.set('note:' + x.id, A);
      const H = R[x.anchor]!;
      if (fresh && (B.vc < H.v0 || B.vc > H.v1)) trunks.set('note:' + x.id, [[H.uc, B.vc < H.v0 ? H.v0 - 3 : H.v1 + 3], [H.uc, B.vc], [B.u0 - 3, B.vc]]);
    });
    /* the pages a preview adds (`free`) sit on the grid the real pages are laid out on: the same width and gap, and never nearer a screen or a note than a
       question asked keeps (`ASK_LEAD`). Below the lowest piece, side by side in one row centred under the home page when the row fits wholly in view; else one
       to a row, every left edge on the column of the first real page. Only when even that does not fit in view do they run on below it and the board grows.
       One dashed trunk leaves the home page, runs down the gutter beside the first real page, and branches to each: along a bus into each one's top for a
       row, into each one's left side for a stack. */
    const bus = (y0 + (brief ? K.BH : NH) + y0 + NH + G + drop) / 2, rc = (b: Box): Rect => ({ x: b.v0, y: b.u0, w: b.v1 - b.v0, h: b.u1 - b.u0 });
    let reachDown = 0;
    const lands = D.nodes.filter((n) => n.free && n.depth === 1);
    if (lands.length && home && R[home.id]) {
      const pitch = NW + GS, hh = brief ? K.BH : NH, hcx = lw / 2, colX = nk ? x0 : hcx - NW / 2, m = lands.length, rowW = m * NW + (m - 1) * GS;
      const view = { x0: root.scrollLeft + P, x1: root.scrollLeft + aw - P, y0: root.scrollTop + P, y1: root.scrollTop + ah - P };
      const lowest = Math.max(...[...D.nodes.filter((n) => !n.free && R[n.id]).map((n) => rc(R[n.id]!)), ...[...hangs.values()].map(rc)].map((u) => u.y + u.h));
      const top = lowest + ASK_LEAD, whole = (r: Rect) => r.x >= view.x0 && r.x + r.w <= view.x1 && r.y >= view.y0 && r.y + r.h <= view.y1;
      const row = lands.map((_, i): Rect => ({ x: hcx - rowW / 2 + i * pitch, y: top, w: NW, h: hh }));
      const stack = lands.map((_, i): Rect => ({ x: colX, y: top + i * (hh + ASK_LEAD), w: NW, h: hh }));
      const side = row.every(whole), spots = side ? row : stack;
      const gutter = colX - GS / 2, ghostBus = top - ASK_LEAD / 2, homeU = R[home.id]!.u1;   // the gutter beside the first real page, and the bus over the row
      lands.forEach((n, i) => {
        const c = spots[i], e = this.el(n.id);
        if (e) { box4(e, c.x, c.y, c.w, c.h); R[n.id] = this.ab(c); }
        const into: Pt[] = side ? [[ghostBus, gutter], [ghostBus, c.x + NW / 2], [c.y - 3, c.x + NW / 2]] : [[c.y + hh / 2, gutter], [c.y + hh / 2, c.x - 3]];
        trunks.set(n.id, [[homeU, hcx], [bus, hcx], [bus, gutter], ...into]);
        reach = Math.max(reach, c.x + c.w + P);
        reachDown = Math.max(reachDown, c.y + c.h + P);
      });
    }
    const deep = Math.max(lh, reachDown, ...[...hangs.values()].map((b) => b.u1 + P));   // a page with many questions (or a stack that does not fit in view) reaches past the board: it grows to hold them
    if (deep > lh) { board.style.height = deep + 'px'; root.toggleAttribute('data-pan', true); }
    const ry = y0 + 2 * NH + G + drop + G, rw = Math.min(Math.max(NW, 140), 232), rx = (lw - (recs.length * rw + (recs.length - 1) * GS)) / 2;
    $$('.s-fm-lane--keeps', board).forEach((e) => { box4(e, P, ry, lw - 2 * P, RH + HH); const nm = e.firstChild as HTMLElement; nm.style.left = (rx - P) + 'px'; nm.style.top = '6px'; });
    recs.forEach((r, i) => { const e = this.el('rec:' + r.id), c = { x: rx + i * (rw + GS), y: ry + HH, w: rw, h: RH }; if (e) { box4(e, c.x, c.y, c.w, c.h); R['rec:' + r.id] = this.ab(c); } });
    this.fitRows();
    (D.edges || []).forEach((e) => {   // home to each page: down, along a bus, down into its top; a question hangs from its page (or the question above it) by a quiet line
      const B = R[e.b], A = above.get(e.b) ?? R[e.a], gEl = $<SVGGElement>('[data-edge="' + e.id + '"]', board); if (!A || !B || !gEl) return;
      const own = trunks.get(e.b), mid = (A.u1 + B.u0) / 2;   // a page a preview placed has its own route, down the gutter
      const pts: Pt[] = own ?? (e.kind === 'soft' ? [[A.u1, B.vc], [B.u0 - 3, B.vc]] : Math.abs(A.vc - B.vc) < 1 ? [[A.u1, A.vc], [B.u0 - 3, B.vc]] : [[A.u1, A.vc], [mid, A.vc], [mid, B.vc], [B.u0 - 3, B.vc]]);
      const r = route(pts.map((p) => this.xy(p)), e.kind !== 'soft'); gEl.children[0].setAttribute('d', r[0]); gEl.children[1].setAttribute('d', r[1]);
    });
    const svg = $<SVGSVGElement>('.s-fm-edges', board)!; svg.setAttribute('width', String(reach)); svg.setAttribute('height', String(deep));
  }
  layout() {
    if (this.dead) return;
    const D = this.data, R = this.R, root = this.root, board = this.board;
    // Under a preview the real pieces are laid out for the pane the real map was laid out for, whatever the preview's own board does to the scrollbars: a board that grows
    // for a piece past the map brings classic scrollbars in (or a second one), and measuring inside them would move every real piece by half of one (they are centred in the
    // width). The real map's pane is kept with the size of its box; a box of another size (the window moved) is laid out as the pane without scrollbars.
    const ow = root.offsetWidth, oh = root.offsetHeight;
    let aw = root.clientWidth, ah = root.clientHeight;
    if (!D.held) this.real = { ow, oh, aw, ah };
    else if (this.real && this.real.ow === ow && this.real.oh === oh) ({ aw, ah } = this.real);
    else { aw = ow; ah = oh; }
    if (!aw || !ah || !board.firstChild) return;
    if (D.layout === 'tree') return this.layoutTree(aw, ah);
    const keeps = D.records && D.records.length ? 1 : 0, nl = (D.held?.lanes ?? D.lanes.length) + keeps, nc = D.held?.cols ?? D.cols, gate = !!D.gate;   // the plan's grid, in every stage (`held`: the real map's, under a preview)
    const gv = this.fit(aw, ah, nl, nc, gate, true), gh = this.fit(aw, ah, nl, nc, gate, false);
    const g = gh.score > gv.score * 1.15 ? gh : gv;   // upright unless lanes fit clearly better
    this.dir = g.vert ? 'v' : 'h'; if (g.vert) this.names(g.CW - 2 * K.inset); else this.names(K.L - 16);
    const z = this.z = g.z; board.dataset.orient = this.dir;
    board.dataset.density = g.NW >= K.NWfull && g.NH >= K.NHfull ? 'full' : 'lite';
    if (g.NW < 132) board.dataset.narrow = '2'; else if (g.NW < 160) board.dataset.narrow = '1'; else board.removeAttribute('data-narrow');
    root.toggleAttribute('data-pan', g.lw * z > aw + 1 || g.lh * z > ah + 1);
    board.style.width = g.lw + 'px'; board.style.height = g.lh + 'px'; board.style.transform = z === 1 ? 'none' : 'scale(' + z + ')';
    root.style.setProperty('--fm-z', String(z));   // the map's own type reads this, so a zoomed-out board never draws it under 11px (set on the root: the board's markup stays the artifact's, piece for piece)
    const P = K.pad, brief = this.M.stage === 'brief', cell: Record<string, Rect> = {}, laneBox: number[] = [];   // a lane's start: x upright, y in lanes
    /* lanes and their names (the records lane is kept free in the brief stage, so nothing moves when it arrives) */
    const lanePos = (l: number) => P + l * (g.vert ? g.CW : g.LB);   // a lane's start, which is also where the gutter between it and the one before runs
    for (let li = 0; li < Math.max(nl, D.lanes.length + keeps); li++) laneBox[li] = lanePos(li);   // a lane the preview adds follows the real ones, past the grid
    $$('.s-fm-lane', board).forEach((e, i) => {
      const nm = e.firstChild as HTMLElement, lb = laneBox[i];
      if (g.vert) { box4(e, lb, P, g.CW, g.lh - 2 * P); nm.style.left = ((g.CW - g.NW) / 2) + 'px'; nm.style.top = '0px'; }
      else { box4(e, P, lb, g.lw - 2 * P, g.LB); nm.style.left = '0px'; nm.style.top = (K.G + g.NH / 2) + 'px'; }
    });
    /* cells: the plan's rectangle for every node and record; brief nodes are the top strip of theirs */
    const at = (lane: number, col: number): Rect => {
      if (g.vert) return { x: laneBox[lane] + (g.CW - g.NW) / 2, y: g.y0 + col * (g.NH + g.G), w: g.NW, h: g.NH };
      return { x: g.x0 + col * (g.NW + g.G2), y: laneBox[lane] + K.G, w: g.NW, h: g.NH };
    };
    D.nodes.forEach((n) => {
      if (n.gate && D.gate) {
        const a = laneBox[D.gate.from], b = laneBox[D.gate.to];
        cell[n.id] = g.vert ? { x: a + K.inset, y: P + g.HH, w: b + g.CW - K.inset - a - K.inset, h: K.GH - 8 } : { x: P + g.L, y: a + K.G, w: K.GW, h: b + K.G + g.NH - a - K.G };
      } else cell[n.id] = at(n.lane ?? 0, n.col ?? 0);
    });
    (D.records || []).forEach((r) => { cell['rec:' + r.id] = at(D.lanes.length, r.col); });
    /* a piece a preview adds takes the nearest row of its lane that is free and wholly in view (the board's visible part: no pan, no zoom for a preview);
       only when its lane has none does it stay where the data put it, past the grid, and the board grows */
    const free = D.nodes.filter((n) => n.free && !n.gate);
    if (free.length) {
      const inset = P, sx = root.scrollLeft / z, sy = root.scrollTop / z, vw = aw / z, vh = ah / z;
      const inView = (c: Rect) => c.x >= sx + inset && c.x + c.w <= sx + vw - inset && c.y >= sy + inset && c.y + (brief ? K.BH : c.h) <= sy + vh - inset;
      // a cell is taken by a real screen, a note, a run of the journey through it and the link of a note across it (the real map's: a ghost's own edges are drawn after it is placed)
      const real: MapData = { ...D, nodes: D.nodes.filter((n) => !n.free), edges: D.edges.filter((e) => ![e.a, e.b].some((id) => D.nodes.find((n) => n.id === id)?.free)) };
      const taken = new Set<string>([...D.nodes.filter((n) => !n.free && !n.gate).map((n) => `${n.lane ?? 0}:${n.col ?? 0}`), ...(D.notes ?? []).map((x) => `${x.lane ?? 0}:${x.col ?? 0}`), ...journeyCells(real), ...noteCells(real)]);
      for (const n of free) {
        const lane = n.lane ?? 0, want = n.col ?? 0, ok = (r: number) => r >= 0 && r < nc && !taken.has(`${lane}:${r}`) && inView(at(lane, r));
        let spot: number | undefined = ok(want) ? want : undefined;
        for (let d = 1; spot === undefined && d <= nc; d++) spot = [want + d, want - d].find(ok);   // nearest first, the later row on a tie
        if (spot !== undefined) cell[n.id] = at(lane, spot);
        taken.add(`${lane}:${spot ?? want}`);
      }
    }
    let lw = g.lw, lh = g.lh;   // under a preview, what falls outside the real map's grid grows the board
    const reach = (c: Rect) => { if (D.held) { lw = Math.max(lw, c.x + c.w + P); lh = Math.max(lh, c.y + c.h + P); } };
    Object.keys(cell).forEach((id) => {
      const e = this.el(id); let c = cell[id]; if (!e) { R[id] = null; return; }
      reach(c);
      if (brief && !/^rec:/.test(id)) c = { x: c.x, y: c.y, w: c.w, h: K.BH };
      box4(e, c.x, c.y, c.w, c.h); R[id] = this.ab(c);
    });
    this.fitRows();
    /* the notes the interview decided: the rule on the check-in line, below Today's middle; the badge in its lane, level with its anchor */
    const off = (r: Box) => Math.min(20, (r.u1 - r.u0) / 2 - 8);
    (D.notes || []).forEach((x) => {
      const ne = this.el('note:' + x.id), an = R[x.anchor]; if (!ne || !an) return;
      if (g.vert) ne.style.maxWidth = Math.round(g.CW - 2 * K.inset) + 'px'; else ne.style.maxWidth = Math.round(g.NW) + 'px';
      const s = this.size(ne);
      if (x.kind === 'ask') {   // an open question hangs in its cell, level with the screens' strips and centred on the lane (the artifact's q3c)
        const c = at(x.lane ?? 0, x.col ?? 0), cb = this.ab(brief ? { ...c, h: K.BH } : c); reach(c);
        this.moveTo(ne, cb.u0, cb.vc - s.v / 2); R['note:' + x.id] = { u0: cb.u0, u1: cb.u0 + s.u, v0: cb.vc - s.v / 2, v1: cb.vc + s.v / 2, uc: cb.u0 + s.u / 2, vc: cb.vc };
      } else if (x.kind === 'rule') {
        const on = this.edgeOf(x.on), src = on && R[on.a]; if (!src) return;
        const u = an.uc + Math.max(36, (an.u1 - an.uc) * 0.55);
        this.moveTo(ne, u, src.vc - s.v / 2); R['note:' + x.id] = { u0: u, u1: u + s.u, v0: src.vc - s.v / 2, v1: src.vc + s.v / 2, uc: u + s.u / 2, vc: src.vc, on: src };
      } else {
        const lane = laneBox[x.lane ?? 0], lv = g.vert ? lane + g.CW / 2 : lane + K.G + g.NH / 2, uu = an.u0 + (brief ? 0 : 4);
        this.moveTo(ne, uu, lv - s.v / 2); R['note:' + x.id] = { u0: uu, u1: uu + s.u, v0: lv - s.v / 2, v1: lv + s.v / 2, uc: uu + s.u / 2, vc: lv };
      }
    });
    /* edges */
    (D.edges || []).forEach((e) => {
      const A = R[e.a], B = R[e.b], gEl = $<SVGGElement>('[data-edge="' + e.id + '"]', board); if (!gEl) return;
      if (!A || !B) { gEl.style.display = 'none'; return; } gEl.style.display = '';
      let pts: Pt[] | undefined, head = e.kind !== 'soft' && e.kind !== 'dot';
      const near = (Q: Box, fromV: number) => (fromV < Q.vc ? Q.v0 - 3 : Q.v1 + 3);
      if (e.path === 'end-side') pts = [[A.u1 + 3, A.vc], [B.uc, A.vc], [B.uc, near(B, A.vc)]];
      else if (e.path === 'side-start') { const o1 = (e.off || 0) * off(A); pts = [[A.uc + o1, near(A, B.vc)], [A.uc + o1, B.vc], [B.u0 - 3, B.vc]]; }
      else if (e.path === 'u') pts = [[A.u1, A.vc], [B.u0, B.vc]];
      else if (e.path === 'v') { const o2 = (e.off || 0) * off(B), left = B.vc < A.vc; pts = [[B.uc + o2, left ? A.v0 : A.v1], [B.uc + o2, left ? B.v1 : B.v0]]; }
      else if (e.path === 'note') {
        if (B.on) { pts = [[A.uc - R8, B.vc], [B.u0 - 3, B.vc]]; head = true; }   // the rule: on along the line it hangs from
        else {
          const cu = Math.min(A.u0 + 14, B.uc), na = this.noteById[e.b.slice(5)], la = this.byId[e.a]?.lane ?? 0, lb = na?.lane ?? la, ahead = lb < la ? -1 : 1;
          if (na?.kind !== 'ask' || (lb !== la && Math.abs(B.u0 - A.u0) < 1)) pts = [[cu, A.vc < B.vc ? A.v1 : A.v0], [cu, B.vc < A.vc ? B.v1 : B.v0]];   // across the lanes in the note's row (the artifact's q3c: a badge's too)
          else { const cu1 = A.u0 + 14, gv = lanePos(ahead > 0 ? la + 1 : la) - ahead * 4; pts = [[cu1, ahead > 0 ? A.v1 : A.v0], [cu1, gv], [B.uc, gv], [B.uc, lb > la ? B.v0 : B.v1]]; }   // a question in another row: out of the screen's side into the gutter beside its lane (kept clear of every screen: questionNotes counts the cells it crosses), along it, and across to the note
        }
      }
      if (!pts) return;
      const r = route(pts.map((p) => this.xy(p)), head); gEl.children[0].setAttribute('d', r[0]); gEl.children[1].setAttribute('d', r[1]);
      this.pts.set(gEl, pts);
    });
    /* verbs ride the middle of their segment, cutting the line */
    (D.verbs || []).forEach((v) => {
      const ve = $('[data-verb="' + v.id + '"]', board), ed = this.edgeOf(v.edge), ge = $('[data-edge="' + v.edge + '"]', board), pts = ge && this.pts.get(ge); if (!ve || !pts) return;
      const a = pts[v.seg], b = pts[v.seg + 1], s = this.size(ve), last = v.seg + 1 === pts.length - 1;
      const t0 = v.seg === 0 ? 0 : R8, t1 = last ? 9 : R8;
      let mid: Pt;
      const alongU = Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]);
      if (alongU) { const dir = Math.sign(b[0] - a[0]); mid = [(a[0] + dir * t0 + b[0] - dir * t1) / 2, a[1]]; }
      else { const dv = Math.sign(b[1] - a[1]); mid = [a[0], (a[1] + dv * t0 + b[1] - dv * t1) / 2]; }
      ve.toggleAttribute('data-cramped', (alongU ? Math.abs(b[0] - a[0]) : Math.abs(b[1] - a[1])) - t0 - t1 < (alongU ? s.u : s.v));   // not in the artifact
      if (last && ed?.path === 'side-start') {   // entering a node's top: keep 44px of air above it for Cinder, so the verb rides higher when the run is short
        const lo = a[0] + R8 + s.u / 2; mid[0] = Math.max(lo, Math.min(mid[0], b[0] - 44 - s.u / 2));
      }
      this.moveTo(ve, mid[0] - s.u / 2, mid[1] - s.v / 2);
    });
    if (lw > g.lw || lh > g.lh) { board.style.width = lw + 'px'; board.style.height = lh + 'px'; root.toggleAttribute('data-pan', true); }
    const svg = $<SVGSVGElement>('.s-fm-edges', board)!; svg.setAttribute('width', String(lw)); svg.setAttribute('height', String(lh));
    this.grid = g;
  }
  private edgeOf(id: string | undefined) { return (this.data.edges || []).find((e) => e.id === id); }
  /** A record shows the rows that fit: never a cut row. */
  private fitRows() {
    $$('.s-fm-rec', this.board).forEach((r) => {
      const rows = $('.s-fm-rec__rows', r); if (!rows) return;
      const h = r.clientHeight - rows.offsetTop - 8, each = tech() ? 20 : 24, n = Math.max(0, Math.floor((h + 2) / each));
      $$(':scope > *', rows).forEach((x, i) => x.toggleAttribute('data-hide', i >= n));
    });
  }

  /* ---------------- events ---------------- */
  private keyOf(t: EventTarget | null) {
    const k = t instanceof Element ? t.closest<HTMLElement>('[data-key]') : null;
    return k && this.board.contains(k) && !k.closest('[data-state="off"]') ? k.dataset.key ?? null : null;
  }
  private onOver = (e: PointerEvent) => {
    const k = this.keyOf(e.target); clearTimeout(this.unlitT);
    if (k && k !== this.M.lit) this.light(k); else if (!k && this.M.lit) this.unlitT = window.setTimeout(() => this.light(null), 140);
  };
  private onLeave = () => this.light(null);
  private onFocusIn = (e: FocusEvent) => this.light(this.keyOf(e.target));
  private onFocusOut = (e: FocusEvent) => { if (!this.root.contains(e.relatedTarget as Node | null)) this.light(null); };
  private onClick = (e: MouseEvent) => {
    const t = e.target instanceof Element ? e.target.closest('[data-key]') : null; if (!t || !this.board.contains(t) || !this.o.onPick) return;
    const k = t.closest<HTMLElement>('.s-fm-piece'); if (k) this.o.onPick(k.dataset.key ?? '', k);
  };

  /* ---------------- API ---------------- */
  setStage(s: MapStage) { this.M.stage = s; this.render(); this.layout(); }
  stage() { return this.M.stage; }
  /** After a change to the data (a section, a row, a column): the same states, redrawn. */
  redraw() { this.render(); this.layout(); }
  setData(D: MapData, init?: StateInit) { this.data = D; this.index(init); this.redraw(); }
  /** Not in the artifact: the changes made in `fn` are drawn at once. Style is flushed with the transitions off before they are on again, so nothing the changes moved is eased (or ever drawn half way). */
  snap(fn: () => void) {
    const r = this.root, held = r.hasAttribute('data-snap');
    r.setAttribute('data-snap', '');
    try { fn(); void this.board.offsetWidth; } finally { if (!held) r.removeAttribute('data-snap'); }
  }
  /** Not in the artifact: `snap(fn)` for a map nothing has been drawn on, `fn()` for one that has (see the header). */
  dress(fn: () => void) {
    if (this.dressed) { fn(); return; }
    this.dressed = true;
    this.snap(fn);
  }
  slot(id: string) { const e = this.el(id); return e && $('.s-fm-node__slot', e); }
  node(id: string) { return this.el(id); }
  record(id: string) { return this.el('rec:' + id); }
  edge(id: string) { return $<SVGGElement>('[data-edge="' + id + '"]', this.board); }
  orient() { return this.dir; }
  states(): Record<string, PieceState> { return JSON.parse(JSON.stringify(this.M.st)); }
  ids() { return this.all.slice(); }
  /** A state swap in place: a 2px-blur crossfade around fn. */
  fade(fn: () => void): Promise<unknown> {
    if (this.RM) { fn(); return Promise.resolve(); }
    return this.board.animate({ opacity: [1, 0], filter: ['blur(0)', 'blur(2px)'] }, { duration: 140, easing: 'ease', fill: 'forwards' }).finished.then(() => {
      if (this.dead) return;
      fn(); return this.board.animate({ opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 220, easing: 'ease', fill: 'forwards' }).finished;
    });
  }
  destroy() {
    if (this.dead) return;
    this.dead = true;
    const root = this.root;
    this.ro?.disconnect(); this.mo.disconnect();
    root.removeEventListener('pointerover', this.onOver);
    root.removeEventListener('pointerleave', this.onLeave);
    root.removeEventListener('focusin', this.onFocusIn);
    root.removeEventListener('focusout', this.onFocusOut);
    root.removeEventListener('click', this.onClick);
    clearTimeout(this.unlitT); this.cools.forEach((t) => clearTimeout(t)); this.cools.clear();
    root.removeAttribute('data-pan'); root.innerHTML = '';
  }
}
