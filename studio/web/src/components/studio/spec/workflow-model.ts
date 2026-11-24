/**
 * A workflow as a diagram, without React: each state a box, each move a connector from the edge of one box to the edge of another. The usual way
 * through (the happy path) is one straight row of boxes, left to right, evenly spaced, each move a straight line between neighbours; the ways out (a
 * cancel, a no-show) drop from the bottom of the box they leave to their own boxes under the row; a move back or past a box arcs over the row. A row
 * that would make the drawing wider than `MAX_W` turns back on a second row under it: a workflow framed whole stays readable. Every box of a workflow
 * is as wide as its widest name asks (`boxWidth`) and as tall as the others: a row of equals. Here: its moves and loops, the happy path, the size of
 * each box and of each move's name, and where each goes. The canvas's world (lib/studio/theater/world.ts) lays its workflows out with it;
 * theater/nodes.tsx draws them.
 */
import type { Machine, MachineTransition } from 'studio-shared';

export type Pt = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };
/**
 * One move's route: its line from the edge of the box it leaves to the foot of its arrowhead (`points`, the corners of a line that bends; `d`, its
 * path), the arrowhead's tip on the edge of the box it arrives at and the way it points (`tip`, `dir`), and where its name is set (only a move's first
 * edge has one).
 */
export type Route = { points: Pt[]; d: string; tip: Pt; dir: Pt; label?: Rect; /** where `d` and `tip` are measured from (the world moves a drawing as a whole) */ at?: Pt };
export type Style = 'main' | 'happy' | 'exit' | 'auto';
/** One drawn move: a transition from one of its states (a move from several states is labelled on its first). */
export type Move = { t: MachineTransition; from: string; labelled: boolean };

export const BAD_END = /CANCEL|REJECT|DECLIN|FAIL|EXPIR|VOID|LOST|WITHDR|NO_SHOW|MISSED|ABANDON|DIED|DECEASED|REFUSED/;
export const human = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** A box: its name (15 px) over one quiet line (12 px), 12 px above and below. */
export const NODE_H = 64;
const BOX_MIN = 112;
const BOX_MAX = 232;
/** The first box's dot before its name, and the room it takes. */
const FIRST_DOT = 16;
/** What a name asks for: 8 px a letter (the widest letters' measure, so no name is cut short below `BOX_MAX`), 16 px each side and the hairline. */
const need = (s: string) => Math.round(Math.max(human(s).length * 8, s.length * 7)) + 34;
/**
 * The width a state's box asks for: its name (15 px), or its name in code (11 px mono, Technical), within reason (a longer name is cut short in its box,
 * whole in its facts). The world gives a state's node this width; theater/nodes.tsx draws its box as wide as the workflow's widest (`boxWidth`), around
 * the same middle.
 */
export const nodeWidth = (s: string) => Math.min(BOX_MAX, Math.max(BOX_MIN, need(s)));
/** The width of every box of a workflow: its widest name decides (the first's with room for its dot). */
export const boxWidth = (m: Pick<Machine, 'states' | 'initial'>) => Math.min(BOX_MAX, Math.max(BOX_MIN, ...m.states.map((s) => need(s) + (s === m.initial ? FIRST_DOT : 0))));
/** The arrowhead: from its foot to its tip, and half its width. */
export const ARROW = { len: 8, half: 4.5 } as const;

/** The moves from the initial state to a good final state (not a cancel or a rejection), shortest first. */
export function happyPath(m: Machine): MachineTransition[] {
  const prev = new Map<string, { t: MachineTransition; from: string } | null>([[m.initial, null]]);
  const queue = [m.initial];
  let goal: string | null = null;
  let fallback: string | null = null;
  while (queue.length) {
    const s = queue.shift()!;
    if (m.final.includes(s) && s !== m.initial) {
      if (!BAD_END.test(s)) { goal = s; break; }
      fallback ??= s;
    }
    for (const t of m.transitions) {
      if (!t.from.includes(s) || prev.has(t.to)) continue;
      prev.set(t.to, { t, from: s });
      queue.push(t.to);
    }
  }
  const path: MachineTransition[] = [];
  for (let s = goal ?? fallback; s && prev.get(s); s = prev.get(s)!.from) path.unshift(prev.get(s)!.t);
  return path;
}

/**
 * One edge per (from, to); a move that starts from several states is labelled once, on its first edge (a machine still
 * being written may name a state it hasn't listed yet: that move waits for it).
 */
export const machineMoves = (m: Machine): Move[] =>
  m.transitions.flatMap((t) => t.from.filter((f) => f !== t.to && m.states.includes(f) && m.states.includes(t.to)).map((f, i) => ({ t, from: f, labelled: i === 0 })));

/** Moves that stay in their state, shown on it ("↻ Edit details"). */
export function machineLoops(m: Machine): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const t of m.transitions) if (t.from.includes(t.to)) (out[t.to] ??= []).push(t.label);
  return out;
}

export const styleOf = (t: MachineTransition, path: MachineTransition[]): Style => (path.includes(t) ? 'happy' : t.system ? 'auto' : BAD_END.test(t.to) ? 'exit' : 'main');

/** A move's name as it is set on its line: its words (13 px), a dot per role that makes it, on a plate a little wider. */
export const labelWidth = (t: MachineTransition) => Math.min(280, Math.round(16 + t.label.length * 6.8 + (t.roles.length ? 2 + t.roles.length * 11 : 0)));
export const LABEL_H = 24;

/** An orthogonal route with softened corners. */
export function rounded(points: Pt[], r = 10): string {
  if (points.length < 2) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const k1 = Math.min(r, Math.hypot(b.x - a.x, b.y - a.y) / 2);
    const k2 = Math.min(r, Math.hypot(c.x - b.x, c.y - b.y) / 2);
    const p1 = { x: b.x - Math.sign(b.x - a.x) * k1, y: b.y - Math.sign(b.y - a.y) * k1 };
    const p2 = { x: b.x + Math.sign(c.x - b.x) * k2, y: b.y + Math.sign(c.y - b.y) * k2 };
    d += ` L ${p1.x} ${p1.y} Q ${b.x} ${b.y} ${p2.x} ${p2.y}`;
  }
  const end = points[points.length - 1];
  return `${d} L ${end.x} ${end.y}`;
}

/* ---------- the drawing's measures (world px, in the drawing's own box) ---------- */
/** Left and right of the boxes: the card's own padding (the first box stands under the card's title). */
const PAD_X = 28;
/** Over the first row: room for what the roles pressed on the card can do (its lines run on just over the drawing). */
const PAD_TOP = 56;
const PAD_BOTTOM = 36;
/** From a row's boxes to its ways out (middle to middle). */
const BRANCH_DY = 156;
/** From one row to the next (a long row turned back). */
const ROW_DY = 312;
/** The least room between two boxes of a row; a move's name asks for more (its line shows on both sides of it). */
const GAP_MIN = 80;
const LINE_MIN = 20;
/** The drawing's widest (world px): a longer row turns back on a row under it (the canvas frames a workflow whole at its zoom floor). */
export const MAX_W = 1100;
/** The least room between two ways out on a row (their names may ask for more). */
const SPREAD_GAP = 56;
/** The drawing's least width: room for its card's head (its title, its roles, what a role can do). */
const MIN_W = 640;
/** An arc over the row: how far over the boxes it rises, and how much higher each next one on that row. */
const ARC_UP = 40;
const ARC_STEP = 28;
/** Where a line that bends or arcs leaves a box's top or bottom (off its middle, toward where it goes), and how far out of its side a turn to the next row goes. */
const PORT = 24;
const TURN = 36;

/** An arc from `a` up to `peak` and down to `b`, leaving and arriving upright. */
const arc = (a: Pt, b: Pt, peak: number) => {
  const cy = (peak - (a.y + b.y) / 8) / 0.75;
  return `M ${a.x} ${a.y} C ${a.x} ${cy} ${b.x} ${cy} ${b.x} ${b.y}`;
};

/**
 * Where each state's node goes (its top left, as wide as `nodeWidth`, its box around the same middle), each move's route (`e<i>`, in `machineMoves`
 * order), and the drawing's size. Laid out here, not by a layout engine: the happy path is one straight row (rows, turned back, for a long one), the
 * ways out drop under the box they leave to their own boxes, and what goes back or past a box arcs over the row. Async, as a layout engine's answer is
 * (world.ts caches it as one).
 */
export async function layoutMachine(m: Machine, moves: Move[] = machineMoves(m)): Promise<{ positions: Record<string, Pt>; routes: Record<string, Route>; width: number; height: number }> {
  const path = happyPath(m);
  const track = [m.initial, ...path.map((t) => t.to)].filter((s, i, a) => m.states.includes(s) && a.indexOf(s) === i);
  const W = boxWidth(m), hw = W / 2, hh = NODE_H / 2;
  const c: Record<string, Pt> = {};
  // the row: each box a step after the last, as far as the move's name between them asks; where the next would take the drawing past `MAX_W`, the row
  // turns back on a row under it (the next box under the last, the row running the other way). Rows that turn keep room past their ends for the turn
  // and its name.
  const R = MAX_W - 2 * PAD_X - W, reach = TURN + Math.max(0, ...path.map(labelWidth)) / 2;
  const place = (lo: number, hi: number) => {
    const row: number[] = [], across: number[] = [];
    let x = 0, r = 0;
    track.forEach((s, i) => {
      if (i > 0) {
        const mv = path[i - 1], nx = x + (r % 2 ? -1 : 1) * (W + Math.max(GAP_MIN, (mv ? labelWidth(mv) : 0) + 2 * LINE_MIN));
        if (nx > hi || nx < lo) r += 1; else x = nx;
      }
      row[i] = r; across[i] = x;
    });
    return { row, across, rows: r + 1 };
  };
  let laid = place(0, R);
  if (laid.rows > 1) laid = place(reach, R - reach);
  const { row, across, rows } = laid;
  const firstFrom = (s: string) => track.find((t) => moves.some((mv) => mv.from === t && mv.t.to === s));
  const backTo = (s: string) => track.find((t) => moves.some((mv) => mv.from === s && mv.t.to === t));
  // a detour: a state off the first row that leads back onto it (rescheduled, on hold) is drawn over the row, a bridge from the box that leads there to
  // the box it leads back to (over and right of the box it leaves, when it leads back there)
  const detour = new Map<string, { from: string; to: string }>();
  for (const s of m.states) {
    const from = firstFrom(s), to = backTo(s);
    if (!track.includes(s) && !m.final.includes(s) && from && to && row[track.indexOf(from)] === 0 && row[track.indexOf(to)] === 0) detour.set(s, { from, to });
  }
  // the detours and the arcs over the first row ask for room over it
  // ponytail: a workflow with both draws its arcs through its detours' lines; set the arcs over the detours if one ever has both
  const over = moves.filter((mv) => { const ia = track.indexOf(mv.from), ib = track.indexOf(mv.t.to); return ia >= 0 && ib >= 0 && ib !== ia + 1 && row[ia] === 0 && row[ib] === 0; }).length;
  const top = PAD_TOP + hh + Math.max(detour.size ? BRANCH_DY : 0, over ? ARC_UP + LABEL_H / 2 + (over - 1) * ARC_STEP : 0);
  track.forEach((s, i) => { c[s] = { x: across[i], y: top + row[i] * ROW_DY }; });
  let before = -Infinity;
  for (const [s, { from, to }] of detour) {
    c[s] = { x: Math.min(R, Math.max(from === to ? c[from].x + W + SPREAD_GAP : (c[from].x + c[to].x) / 2, before)), y: top - BRANCH_DY };
    before = c[s].x + W + SPREAD_GAP;
  }
  // the ways out: a box off the row hangs under the first box on it that leads there (a second way out of one box is set to its right, as far as their
  // names ask); what nothing on the row leads to goes after them on the last row
  const at = (s: string) => { const f = firstFrom(s); return f ? track.indexOf(f) : track.length; };
  const named = (s: string) => { const mv = moves.find((x) => x.t.to === s && x.labelled); return mv ? labelWidth(mv.t) : 0; };
  const last = new Map<number, { x: number; w: number }>(), count = new Map<string, number>();
  for (const s of m.states.filter((st) => !c[st]).sort((a, b) => at(a) - at(b))) {
    const from = firstFrom(s), src = from ? c[from] : null, br = src ? Math.round((src.y - top) / ROW_DY) : rows - 1;
    const j = from ? count.get(from) ?? 0 : 0;
    if (from) count.set(from, j + 1);
    const prev = last.get(br), lw = named(s);
    // ponytail: a way out pushed past the drawing's widest is pulled back in, even onto the last one; spread them on a second row if a workflow ever has that many
    const bx = Math.min(R, Math.max(src ? src.x + j * (W + SPREAD_GAP) : -Infinity, prev ? prev.x + Math.max(W + SPREAD_GAP, (prev.w + lw) / 2 + 20) : -Infinity));
    c[s] = { x: Number.isFinite(bx) ? bx : 0, y: top + br * ROW_DY + BRANCH_DY };
    last.set(br, { x: c[s].x, w: lw });
  }

  // each move from the edge of one box to the edge of the other: along the row a straight line from side to side (its name in its middle); to the next
  // row out of the side and down past the row's end; back or past a box an arc over the row (its name at its top, each next arc on a row a little
  // higher); a way out down from the bottom of one box to the top of the other, straight where one is over the other, else bent with rounded corners
  // (its name just over the box it arrives at); a detour's bridge up from its box's top and across into the detour's side, then across out of its other
  // side and down onto the box it leads back to (their names on their upright parts); anything else as a way out, up or down, or side to side
  type Geo = { pts: Pt[]; tip: Pt; dir: Pt; lc: Pt; peak?: number; r?: number };
  const foot = (tip: Pt, dir: Pt) => ({ x: tip.x - dir.x * ARROW.len, y: tip.y - dir.y * ARROW.len });
  const arcs = new Map<number, number>(), bends = new Map<string, number>();
  const geos = moves.map((mv): Geo => {
    const a = c[mv.from], b = c[mv.t.to], ia = track.indexOf(mv.from), ib = track.indexOf(mv.t.to), k = Math.sign(b.x - a.x) || 1;
    const across = (): Geo => { const p = { x: a.x + k * hw, y: a.y }, tip = { x: b.x - k * hw, y: b.y }, dir = { x: k, y: 0 }; return { pts: [p, foot(tip, dir)], tip, dir, lc: { x: (p.x + tip.x) / 2, y: a.y } }; };
    if (ia >= 0 && ib >= 0 && a.y === b.y && ib === ia + 1) return across();
    if (ia >= 0 && ib >= 0 && a.y === b.y) {
      const n = arcs.get(row[ia]) ?? 0, peak = a.y - hh - ARC_UP - n * ARC_STEP;
      arcs.set(row[ia], n + 1);
      const p = { x: a.x + k * PORT, y: a.y - hh }, tip = { x: b.x - k * PORT, y: b.y - hh }, dir = { x: 0, y: 1 };
      return { pts: [p, foot(tip, dir)], tip, dir, lc: { x: (p.x + tip.x) / 2, y: peak }, peak };
    }
    if (a.y === b.y) return across();
    if (ia >= 0 && ib === ia + 1) {
      const out = row[ia] % 2 ? -1 : 1, sx = a.x + out * (hw + TURN), tip = { x: b.x + out * hw, y: b.y }, dir = { x: -out, y: 0 };
      return { pts: [{ x: a.x + out * hw, y: a.y }, { x: sx, y: a.y }, { x: sx, y: b.y }, foot(tip, dir)], tip, dir, lc: { x: sx, y: (a.y + b.y) / 2 }, r: 16 };
    }
    const into = detour.get(mv.t.to), back = detour.get(mv.from);
    if (into?.from === mv.from) {
      const tip = { x: b.x - k * hw, y: b.y }, dir = { x: k, y: 0 };
      return { pts: [{ x: a.x, y: a.y - hh }, { x: a.x, y: b.y }, foot(tip, dir)], tip, dir, lc: { x: a.x, y: (a.y - hh + b.y + hh) / 2 }, r: 12 };
    }
    if (back?.to === mv.t.to && back.from !== back.to) {
      const tip = { x: b.x, y: b.y - hh }, dir = { x: 0, y: 1 };
      return { pts: [{ x: a.x + k * hw, y: a.y }, { x: b.x, y: a.y }, foot(tip, dir)], tip, dir, lc: { x: b.x, y: (a.y + hh + b.y - hh) / 2 }, r: 12 };
    }
    if (back?.to === mv.t.to) {
      // (back into the box it left: down from its bottom and across onto that box's top, off its middle, clear of the line that left it)
      const tip = { x: b.x + hw - 14, y: b.y - hh }, dir = { x: 0, y: 1 }, bus = b.y - hh - 24;
      return { pts: [{ x: a.x, y: a.y + hh }, { x: a.x, y: bus }, { x: tip.x, y: bus }, foot(tip, dir)], tip, dir, lc: { x: a.x, y: (a.y + hh + bus) / 2 }, r: 12 };
    }
    const s = b.y > a.y ? 1 : -1, tip = { x: b.x, y: b.y - s * hh }, dir = { x: 0, y: s }, lc = { x: b.x, y: tip.y - s * (LABEL_H / 2 + 18) };
    if (Math.abs(b.x - a.x) < 1) return { pts: [{ x: a.x, y: a.y + s * hh }, foot(tip, dir)], tip, dir, lc };
    // (one that bends leaves the box off its middle, turns halfway to its name and runs on over the box it arrives at; a second from one box leaves a
    // little further along and turns a little sooner, so two lines never start on one point or cross)
    const n = bends.get(mv.from) ?? 0;
    bends.set(mv.from, n + 1);
    const p = { x: a.x + k * Math.min(hw - 12, PORT + n * 16), y: a.y + s * hh }, bus = p.y + s * Math.max(10, Math.abs(lc.y - s * LABEL_H / 2 - p.y) / 2 - n * 8);
    return { pts: [p, { x: p.x, y: bus }, { x: b.x, y: bus }, foot(tip, dir)], tip, dir, lc, r: 12 };
  });

  // the drawing's box: from the leftmost box, line or name to the rightmost; from the top of its first row to the foot of its lowest box or name
  const lw = moves.map((mv) => (mv.labelled ? labelWidth(mv.t) : 0));
  const xs = [...m.states.flatMap((s) => [c[s].x - hw, c[s].x + hw]), ...geos.flatMap((g, i) => [...g.pts.map((p) => p.x), g.lc.x - lw[i] / 2, g.lc.x + lw[i] / 2])];
  const dx = PAD_X - Math.min(...xs);
  const width = Math.max(MIN_W, Math.max(...xs) + dx + PAD_X);
  const height = Math.max(...m.states.map((s) => c[s].y + hh), ...geos.map((g) => g.lc.y + LABEL_H / 2)) + PAD_BOTTOM;
  const sh = (p: Pt) => ({ x: p.x + dx, y: p.y });
  const positions = Object.fromEntries(m.states.map((s) => [s, { x: c[s].x + dx - nodeWidth(s) / 2, y: c[s].y - hh }]));
  const routes = Object.fromEntries(geos.map((g, i): [string, Route] => {
    const pts = g.pts.map(sh), w = lw[i];
    const d = g.peak !== undefined ? arc(pts[0], pts[1], g.peak) : rounded(pts, g.r);
    return [`e${i}`, { points: pts, d, tip: sh(g.tip), dir: g.dir, ...(moves[i].labelled ? { label: { x: g.lc.x + dx - w / 2, y: g.lc.y - LABEL_H / 2, w, h: LABEL_H } } : {}) }];
  }));
  return { positions, routes, width, height };
}
