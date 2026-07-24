/**
 * Deterministic node sizing (PRD §8.1) + ELK layered layout (§8.2).
 * Sizes are computed from the detail level BEFORE layout so the rendered node
 * exactly matches the box ELK positioned — guaranteeing non-overlap (§8.3).
 * Runs on the main thread here (small fixture); a Web Worker is the prod upgrade.
 */

import ELK from 'elkjs/lib/elk.bundled.js';
import type { DetailLevel, ErdTable } from '@/lib/mock/erd/schema';

const elk = new ELK();

const clamp = (min: number, v: number, max: number) => Math.max(min, Math.min(max, v));
const CH = 7.6; // approx width of one JetBrains-Mono char at 13px
const ROW_H = 26;

export interface NodeSize {
  width: number;
  height: number;
}

export function nodeSize(table: ErdTable, level: DetailLevel, ghost = false): NodeSize {
  const nameW = clamp(160, 28 + table.name.length * CH, 320);
  if (ghost || level === 'compact') return { width: nameW, height: 44 };

  if (level === 'keys') {
    const keys = table.columns.filter((c) => c.isPrimaryKey || c.isForeignKey);
    const rows = Math.max(1, keys.length);
    const widest = keys.reduce((m, c) => Math.max(m, (c.name.length + c.type.length + 4) * CH), 0);
    return { width: clamp(200, 48 + widest, 360), height: 40 + ROW_H * rows };
  }

  // full
  const widest = table.columns.reduce((m, c) => Math.max(m, (c.name.length + c.type.length + 4) * CH), 0);
  return { width: clamp(220, 48 + widest, 420), height: Math.min(40 + ROW_H * table.columns.length, 560) };
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutInput {
  nodes: { id: string; width: number; height: number }[];
  edges: { id: string; source: string; target: string }[];
}

const LAYOUT_OPTIONS: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.spacing.nodeNode': '60',
  'elk.layered.spacing.nodeNodeBetweenLayers': '120',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.separateConnectedComponents': 'true',
  'elk.spacing.componentComponent': '100',
};

/** Layered layout; deterministic because inputs are id-sorted before ELK sees them (§8.3). */
export async function layoutErd({ nodes, edges }: LayoutInput): Promise<Map<string, Box>> {
  const children = [...nodes]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((n) => ({ id: n.id, width: n.width, height: n.height }));

  // ELK self-loops are noisy; drop them from layout (rendered as a loop in the canvas).
  const elkEdges = [...edges]
    .filter((e) => e.source !== e.target)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] }));

  const res = await elk.layout({ id: 'root', layoutOptions: LAYOUT_OPTIONS, children, edges: elkEdges });

  const boxes = new Map<string, Box>();
  for (const c of res.children ?? []) {
    boxes.set(c.id, { x: c.x ?? 0, y: c.y ?? 0, width: c.width ?? 0, height: c.height ?? 0 });
  }
  return boxes;
}
