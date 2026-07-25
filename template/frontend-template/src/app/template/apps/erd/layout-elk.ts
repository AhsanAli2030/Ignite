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
const ROW_H = 26; // one column row (h-[26px])
const HEADER_H = 44; // table header (h-11)
const BODY_PAD = 8; // body py-1 (4px top + 4px bottom)
// header + body padding + node border (1px top+bottom, inside the border-box) + 2px slack.
const NODE_CHROME = HEADER_H + BODY_PAD + 2 + 2;

// Match the node's font stack (--font-geist-mono). System monos, so metrics are
// available immediately — no async font-load race.
const MONO = '"SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace';
const FONT_NAME = `12px ${MONO}`;
const FONT_TYPE = `11px ${MONO}`;
const FONT_HEAD = `600 13px ${MONO}`;

// Row/header chrome that surrounds the text (icon col + gaps + padding + slack).
const ROW_CHROME = 72;
const HEAD_CHROME = 30;

// Canvas measureText cache (PRD §8.1) — exact text widths so identifiers never clip.
const measureCache = new Map<string, number>();
let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, font: string): number {
  if (typeof document === 'undefined') return text.length * 8; // SSR estimate; re-measured on client
  const key = `${font}|${text}`;
  const hit = measureCache.get(key);
  if (hit !== undefined) return hit;
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx!.font = font;
  const w = measureCtx!.measureText(text).width;
  measureCache.set(key, w);
  return w;
}

export interface NodeSize {
  width: number;
  height: number;
}

/** Widest "name … type" row (both sit on one line). */
function widestRow(cols: ErdTable['columns']): number {
  return cols.reduce((m, c) => Math.max(m, textWidth(c.name, FONT_NAME) + textWidth(c.type, FONT_TYPE)), 0);
}

export function nodeSize(table: ErdTable, level: DetailLevel, ghost = false): NodeSize {
  const headW = HEAD_CHROME + textWidth(table.name, FONT_HEAD) + (ghost ? 64 : 0); // ghost carries a module badge
  if (ghost || level === 'compact') return { width: Math.ceil(clamp(160, headW, 360)), height: 44 };

  if (level === 'keys') {
    const keys = table.columns.filter((c) => c.isPrimaryKey || c.isForeignKey);
    const rows = Math.max(1, keys.length);
    const width = Math.ceil(clamp(200, Math.max(headW, ROW_CHROME + widestRow(keys)), 480));
    return { width, height: NODE_CHROME + ROW_H * rows };
  }

  // full
  const width = Math.ceil(clamp(220, Math.max(headW, ROW_CHROME + widestRow(table.columns)), 540));
  return { width, height: Math.min(NODE_CHROME + ROW_H * table.columns.length, 560) };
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
