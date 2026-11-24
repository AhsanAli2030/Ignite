/**
 * A workflow as a diagram, without React, drawn as a transit map: each role is a line in its own colour, each state a station, each move a stretch
 * of a line. The usual way through (the happy path) is one straight track, left to right, its stations evenly spaced; the ways out (a cancel, a
 * no-show) branch off below it to their own end stations; a move back or past a station arcs over the track. A track that would make the drawing
 * wider than `MAX_W` turns back on a second row under it, as a map's line does: a workflow framed whole stays readable. Here: its moves and loops, the happy path, the size of each station and of each move's name,
 * and where each goes. The canvas's world (lib/studio/theater/world.ts) lays its workflows out with it; theater/nodes.tsx draws them.
 */
import type { Machine, MachineTransition } from 'studio-shared';

export type Pt = { x: number; y: number };
/**
 * One move's route: its two ends (`points`), its path (`d`), where its name is set (only a move's first edge has one: `side` 'under' its stretch on the
 * track, 'on' it elsewhere), and whether it goes back (it carries a chevron where it arrives).
 */
export type Route = { points: Pt[]; d?: string; label?: { x: number; y: number; w: number; h: number }; side?: 'under' | 'on'; back?: boolean; /** where `d`'s origin is (the world moves a drawing as a whole) */ at?: Pt };
export type Style = 'main' | 'happy' | 'exit' | 'auto';
/** One drawn move: a transition from one of its states (a move from several states is labelled on its first). */
export type Move = { t: MachineTransition; from: string; labelled: boolean };

export const BAD_END = /CANCEL|REJECT|DECLIN|FAIL|EXPIR|VOID|LOST|WITHDR|NO_SHOW|MISSED|ABANDON|DIED|DECEASED|REFUSED/;
export const human = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** A station's box: its name over its dot on the track (under it on a branch), as wide as its name. */
export const NODE_H = 44;
export const nodeWidth = (s: string) => Math.max(88, Math.round(human(s).length * 8.4 + 28));
/** Where a station's dot is in its box: near its foot on the track (its name above), near its head off it (its name below). */
export const DOT_Y = { track: NODE_H - 10, branch: 10 } as const;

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

/** A move's name as it is set along its stretch: its words (13 px), its marks (by itself, checks a rule, what it does, a wait), a dot per role. */
export const labelWidth = (t: MachineTransition) =>
  Math.min(300, Math.round(16 + t.label.length * 7.2 + ((t.system ? 1 : 0) + (t.guarded ? 1 : 0) + Math.min(2, new Set(t.effects.filter((e) => e === 'notify' || e === 'create')).size) + (t.timeout ? 1 : 0)) * 16 + t.roles.length * 11));
export const LABEL_H = 22;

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

/** A small open chevron arriving at `tip` from `from` (a move that goes back: on the track, the way is the track's own). */
export function chevron(from: Pt, tip: Pt, size = 7): string {
  const len = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
  const [ux, uy] = [(tip.x - from.x) / len, (tip.y - from.y) / len];
  const b = { x: tip.x - ux * size, y: tip.y - uy * size }, w = size * 0.7;
  return `M ${b.x - uy * w} ${b.y + ux * w} L ${tip.x} ${tip.y} L ${b.x + uy * w} ${b.y - ux * w}`;
}

/* ---------- the map's measures (world px, in the drawing's own box) ---------- */
const PAD_X = 40;
/** The first row's track: the line through its dots. */
const TRACK_Y = 64;
/** A row's ways out end this far under its track. */
const BRANCH_DY = 150;
/** From one row's track to the next (a long track turned back). */
const ROW_DY = 300;
/** The fewest px between two stations on the track (a move's name and the two stations' names may ask for more). */
const STEP_MIN = 210;
/** The drawing's widest (world px): a longer track turns back on a row under it (the canvas frames a workflow whole at its zoom floor). */
export const MAX_W = 1100;
/** How far a second or third way out of one station is set to the right of the first (which drops straight down). */
const SPREAD = 190;
/** The drawing's least width: room for its card's head (its title, its roles, what a role can do). */
const MIN_W = 640;

/** A soft curve from `a` to `b`, leaving and arriving upright. */
const drop = (a: Pt, b: Pt) => {
  if (Math.abs(a.x - b.x) < 0.5) return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  const k = Math.abs(b.y - a.y) * 0.6, s = Math.sign(b.y - a.y) || 1;
  return `M ${a.x} ${a.y} C ${a.x} ${a.y + s * k} ${b.x} ${b.y - s * k} ${b.x} ${b.y}`;
};

/**
 * Where each station's box goes (its top left), each move's route (`e<i>`, in `machineMoves` order), and the drawing's size. Laid out here, not by
 * a layout engine: the track is one straight row (rows, turned back, for a long one), the ways out drop below the station they leave to their own end
 * stations, and what goes back or past a station arcs over the track. Async, as a layout engine's answer is (world.ts caches it as one).
 */
export async function layoutMachine(m: Machine, moves: Move[] = machineMoves(m)): Promise<{ positions: Record<string, Pt>; routes: Record<string, Route>; width: number; height: number }> {
  const path = happyPath(m);
  const track = [m.initial, ...path.map((t) => t.to)].filter((s, i, a) => m.states.includes(s) && a.indexOf(s) === i);
  const on = new Set(track);
  const dot: Record<string, Pt> = {};
  // the track: each station a step after the last, as wide as the move's name and the two stations' names ask; where the next would take the drawing
  // past `MAX_W`, the line turns back on a row under it (the next station under the last, the row running the other way)
  const row: number[] = [], across: number[] = [];
  const h0 = nodeWidth(track[0]) / 2, right = MAX_W - 2 * PAD_X - h0;
  let x = 0, r = 0;
  track.forEach((s, i) => {
    if (i > 0) {
      const mv = path[i - 1], need = Math.max(STEP_MIN, (mv ? labelWidth(mv) : 0) + 48, (nodeWidth(track[i - 1]) + nodeWidth(s)) / 2 + 36), half = nodeWidth(s) / 2;
      const nx = x + (r % 2 ? -need : need);
      if (nx + half > right || nx - half < -h0) r += 1; else x = nx;
    }
    row[i] = r; across[i] = x;
  });
  const rows = r + 1;
  // the arcs over the first row ask for room over it
  const over = moves.filter((mv) => { const ia = track.indexOf(mv.from), ib = track.indexOf(mv.t.to); return ia >= 0 && ib >= 0 && ib !== ia + 1 && row[ia] === 0 && row[ib] === 0; }).length;
  const top = TRACK_Y + (over ? 64 + (over - 1) * 28 : 0);
  track.forEach((s, i) => { dot[s] = { x: across[i], y: top + row[i] * ROW_DY }; });
  // the ways out: a station off the track hangs under the first station on it that leads there (a second way out of one station is set to its right),
  // never closer to the one before than its name allows; what nothing on the track leads to goes after them on the last row
  const firstFrom = (s: string) => track.find((t) => moves.some((mv) => mv.from === t && mv.t.to === s));
  const at = (s: string) => { const f = firstFrom(s); return f ? track.indexOf(f) : track.length; };
  const free = new Map<number, number>(), count = new Map<string, number>();
  for (const s of m.states.filter((st) => !on.has(st)).sort((a, b) => at(a) - at(b))) {
    const from = firstFrom(s), src = from ? dot[from] : null, br = src ? Math.round((src.y - top) / ROW_DY) : rows - 1;
    const j = from ? count.get(from) ?? 0 : 0;
    if (from) count.set(from, j + 1);
    // ponytail: a way out pushed past the drawing's widest is pulled back in, even onto the last one's name; spread them on a second row if a workflow ever has that many
    const bx = Math.min(right - nodeWidth(s) / 2 + h0, Math.max(src ? src.x + j * SPREAD : -Infinity, (free.get(r) ?? -Infinity) + nodeWidth(s) / 2));
    dot[s] = { x: Number.isFinite(bx) ? bx : 0, y: top + br * ROW_DY + BRANCH_DY };
    free.set(br, dot[s].x + Math.max(nodeWidth(s) / 2 + 28, 120));
  }
  // the drawing's box: from the leftmost name to the rightmost, the names over the first row to the names under the last ways out
  const shift = PAD_X - Math.min(...m.states.map((s) => dot[s].x - nodeWidth(s) / 2));
  for (const s of m.states) dot[s] = { x: dot[s].x + shift, y: dot[s].y };
  const width = Math.max(MIN_W, Math.max(...m.states.map((s) => dot[s].x + nodeWidth(s) / 2)) + PAD_X);
  const height = Math.max(top + 72, ...m.states.map((s) => dot[s].y + (on.has(s) ? 52 : NODE_H + 8)));
  const positions = Object.fromEntries(m.states.map((s) => [s, { x: dot[s].x - nodeWidth(s) / 2, y: dot[s].y - (on.has(s) ? DOT_Y.track : DOT_Y.branch) }]));

  // along the track a straight stretch (its name under it); to the next row a bend past the row's end; a way out a curve down (its name on it, near its
  // end); back or past a station an arc over the track (its name at its top, each arc on a row a little higher); anything else a curve
  const arcs = new Map<number, number>();
  const routes = Object.fromEntries(moves.map((mv, i): [string, Route] => {
    const a = dot[mv.from], b = dot[mv.t.to], w = labelWidth(mv.t), ia = track.indexOf(mv.from), ib = track.indexOf(mv.t.to);
    const with_ = (r: Route, cx: number, cy: number): Route => (mv.labelled ? { ...r, label: { x: cx - w / 2, y: cy - LABEL_H / 2, w, h: LABEL_H } } : r);
    if (ia >= 0 && ib === ia + 1 && a.y === b.y) return [`e${i}`, with_({ points: [a, b], d: `M ${a.x} ${a.y} L ${b.x} ${b.y}`, side: 'under' }, (a.x + b.x) / 2, a.y + 22)];
    if (ia >= 0 && ib === ia + 1) {
      const dir = row[ia] % 2 ? -1 : 1, out = a.x + dir * 56;
      return [`e${i}`, with_({ points: [a, b], d: `M ${a.x} ${a.y} L ${out} ${a.y} C ${out + dir * 70} ${a.y} ${out + dir * 70} ${b.y} ${out} ${b.y} L ${b.x} ${b.y}`, side: 'on' }, out + dir * 52, (a.y + b.y) / 2)];
    }
    if (ia >= 0 && ib >= 0 && a.y === b.y) {
      const n = arcs.get(row[ia]) ?? 0, top = a.y - 78 - n * 28;
      arcs.set(row[ia], n + 1);
      return [`e${i}`, with_({ points: [a, b], d: `M ${a.x} ${a.y} C ${a.x} ${top - 14} ${b.x} ${top - 14} ${b.x} ${b.y}`, side: 'on', back: ib < ia }, (a.x + b.x) / 2, top - 4)];
    }
    // (its name on the upright part near where it arrives: two ways out of one station keep their names apart)
    const up = b.y > a.y;
    return [`e${i}`, with_({ points: [a, b], d: drop(a, b), side: 'on', back: !up }, b.x, up ? b.y - 48 : b.y + 48)];
  }));
  return { positions, routes, width, height };
}
