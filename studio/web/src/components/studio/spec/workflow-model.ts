/**
 * A workflow as a diagram, without React: its moves and loops, the usual way through (the happy path), the size of
 * each state and label before it is drawn, and where ELK puts them. The canvas's world (lib/studio/theater/world.ts)
 * lays its workflows out with it.
 */
import ELK from 'elkjs/lib/elk.bundled.js';
import type { Machine, MachineTransition } from 'studio-shared';

export type Pt = { x: number; y: number };
/** ELK's route for one edge, and where it put the label (only the first edge of a move has one). */
export type Route = { points: Pt[]; label?: { x: number; y: number; w: number; h: number } };
export type Style = 'main' | 'happy' | 'exit' | 'auto';
/** One drawn move: a transition from one of its states (a move from several states is labelled on its first). */
export type Move = { t: MachineTransition; from: string; labelled: boolean };

export const BAD_END = /CANCEL|REJECT|DECLIN|FAIL|EXPIR|VOID|LOST|WITHDR|NO_SHOW|MISSED|ABANDON|DIED|DECEASED|REFUSED/;
export const human = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export const NODE_H = 44;
export const nodeWidth = (s: string) => Math.max(150, human(s).length * 8.6 + 60);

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

/** The label's width before layout, so ELK can keep room for it: its words, its marks, and a chip for every role that makes it. */
export const labelWidth = (t: MachineTransition) =>
  Math.min(440, 32 + t.label.length * 7.6 + (t.system ? 20 : 0) + (t.guarded ? 20 : 0) + Math.min(3, new Set(t.effects).size) * 20 + (t.timeout ? 20 : 0) + t.roles.reduce((w, r) => w + 26 + r.length * 7, 0));

export const COLOR: Record<Style, string> = { main: 'var(--muted-foreground)', happy: 'var(--foreground)', exit: 'var(--muted-foreground)', auto: 'var(--warning)' };
export const WIDTH: Record<Style, number> = { main: 2, happy: 2.5, exit: 1.75, auto: 1.75 };
export const DASH: Record<Style, string | undefined> = { main: undefined, happy: undefined, exit: '7 5', auto: '2 5' };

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

/** A filled arrowhead at the end of a route, pointing along its last segment. */
export function arrowHead(points: Pt[], size = 11): string {
  const tip = points[points.length - 1];
  const from = points[points.length - 2] ?? { x: tip.x, y: tip.y - 1 };
  const len = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
  const [ux, uy] = [(tip.x - from.x) / len, (tip.y - from.y) / len];
  const base = { x: tip.x - ux * size, y: tip.y - uy * size };
  const w = size * 0.48;
  return `M ${tip.x} ${tip.y} L ${base.x - uy * w} ${base.y + ux * w} L ${base.x + uy * w} ${base.y - ux * w} Z`;
}

/** ELK's options for one machine: layered top to bottom, orthogonal moves, labels in the middle of their move. */
export const MACHINE_LAYOUT = {
  'elk.algorithm': 'layered',
  'elk.direction': 'DOWN',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.spacing.nodeNode': '64',
  'elk.layered.spacing.nodeNodeBetweenLayers': '72',
  'elk.layered.spacing.edgeNodeBetweenLayers': '30',
  'elk.spacing.edgeEdge': '18',
  'elk.spacing.edgeLabel': '8',
  'elk.edgeLabels.placement': 'CENTER',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.padding': '[top=24,left=24,bottom=36,right=24]',
} as const;

let elk: InstanceType<typeof ELK> | null = null;

/** Where each state goes, each move's route (`e<i>`, in `machineMoves` order), and the machine's size. */
export async function layoutMachine(m: Machine, moves: Move[] = machineMoves(m)): Promise<{ positions: Record<string, Pt>; routes: Record<string, Route>; width: number; height: number }> {
  elk ??= new ELK();
  const graph = {
    id: 'root',
    layoutOptions: MACHINE_LAYOUT,
    children: m.states.map((s) => ({ id: s, width: nodeWidth(s), height: NODE_H })),
    edges: moves.map((x, i) => ({
      id: `e${i}`, sources: [x.from], targets: [x.t.to],
      ...(x.labelled ? { labels: [{ id: `l${i}`, text: x.t.label, width: labelWidth(x.t), height: 30 }] } : {}),
    })),
  };
  type Out = { width?: number; height?: number; children?: { id: string; x?: number; y?: number }[]; edges?: { id: string; sections?: { startPoint: Pt; endPoint: Pt; bendPoints?: Pt[] }[]; labels?: { x?: number; y?: number; width?: number; height?: number }[] }[] };
  const out = (await elk.layout(graph as never)) as unknown as Out;
  return {
    positions: Object.fromEntries((out.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }])),
    routes: Object.fromEntries((out.edges ?? []).map((e) => {
      const sec = e.sections?.[0];
      const l = e.labels?.[0];
      return [e.id, {
        points: sec ? [sec.startPoint, ...(sec.bendPoints ?? []), sec.endPoint] : [],
        ...(l ? { label: { x: l.x ?? 0, y: l.y ?? 0, w: l.width ?? 0, h: l.height ?? 0 } } : {}),
      }];
    })),
    width: out.width ?? 600,
    height: out.height ?? 500,
  };
}
