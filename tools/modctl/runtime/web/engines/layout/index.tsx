'use client';

/**
 * The layout engine (dagre, MIT): lays a hierarchy out as boxes in ranks, top-down, and draws it — elbow lines from
 * each box to the boxes under it, the boxes themselves drawn by the element (`render`). The drawing pans (drag the
 * background, or one finger) and zooms (the + / − buttons, Ctrl or ⌘ with the wheel, two fingers), fits itself to the
 * box when the hierarchy changes, and brings a focused box into view, so a keyboard user never loses the focus off
 * screen. Lines are `currentColor` on a token-coloured layer: they follow the app's look in light and dark.
 */
import * as React from 'react';
import dagre from '@dagrejs/dagre';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { part } from '../../el-kit';
import { t } from '../../text';

export interface LayoutNode {
  id: string;
  /** the box above it (none: a top box) */
  parent: string | null;
}

export interface LayoutEngineProps {
  nodes: LayoutNode[];
  /** each box's size, in px */
  width: number;
  height: number;
  /** draws one box (the element's own markup: a treeitem) */
  render: (id: string) => React.ReactNode;
  /** the box that has the focus: brought into view when it moves */
  focusId?: string | null;
  /** what the drawing is, for the region's name */
  label: string;
  /** which way it runs: top-down (default) or left to right */
  direction?: 'TB' | 'LR';
  /** the element's name, for the parts' data-el */
  el?: string;
  parts?: Record<string, string>;
  className?: string;
  style?: React.CSSProperties;
  /** the role of the layer that holds the boxes (the element's `tree`), named by `label` */
  role?: string;
  /** what the layer says about using it (an id) */
  describedBy?: string;
  /** children laid over the drawing (the element's own controls) */
  children?: React.ReactNode;
}

interface Placed {
  id: string;
  x: number;
  y: number;
}

const MIN_K = 0.25;
const MAX_K = 2;
const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));

/** Where each box goes (its centre) and how big the whole drawing is. */
function lay(nodes: LayoutNode[], w: number, h: number, direction: 'TB' | 'LR'): { placed: Placed[]; width: number; height: number } {
  if (!nodes.length) return { placed: [], width: 0, height: 0 };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const g: any = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: direction, nodesep: direction === 'TB' ? 28 : 16, ranksep: direction === 'TB' ? 56 : 72, marginx: 24, marginy: 24, ranker: 'tight-tree' });
  g.setDefaultEdgeLabel(() => ({}));
  const ids = new Set(nodes.map((n) => n.id));
  for (const n of nodes) g.setNode(n.id, { width: w, height: h });
  for (const n of nodes) if (n.parent && ids.has(n.parent)) g.setEdge(n.parent, n.id);
  dagre.layout(g);
  const placed = nodes.map((n) => {
    const at = g.node(n.id) as { x: number; y: number };
    return { id: n.id, x: at.x, y: at.y };
  });
  const box = g.graph() as { width?: number; height?: number };
  return { placed, width: box.width ?? 0, height: box.height ?? 0 };
}

export default function LayoutEngine({ nodes, width, height, render, focusId, label, direction = 'TB', el = 'tree', parts, className, style, role = 'group', describedBy, children }: LayoutEngineProps) {
  const key = nodes.map((n) => `${n.id}<${n.parent ?? ''}`).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const layout = React.useMemo(() => lay(nodes, width, height, direction), [key, width, height, direction]);
  const at = React.useMemo(() => new Map(layout.placed.map((p) => [p.id, p])), [layout]);
  const view = React.useRef<HTMLDivElement>(null);
  const [size, setSize] = React.useState({ w: 0, h: 0 });
  const [cam, setCam] = React.useState({ x: 0, y: 0, k: 1 });
  const fitted = React.useRef('');
  const pointers = React.useRef(new Map<number, { x: number; y: number }>());
  const drag = React.useRef<{ x: number; y: number; cx: number; cy: number; d?: number; k?: number } | null>(null);

  React.useEffect(() => {
    const node = view.current;
    if (!node) return;
    const ro = new ResizeObserver(() => setSize({ w: node.clientWidth, h: node.clientHeight }));
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const fit = React.useCallback(() => {
    if (!size.w || !layout.width) return;
    const k = clampK(Math.min(1, (size.w - 16) / layout.width, (size.h - 16) / layout.height));
    setCam({ k, x: (size.w - layout.width * k) / 2, y: Math.max(8, (size.h - layout.height * k) / 2) });
  }, [size.w, size.h, layout.width, layout.height]);

  // fit when the hierarchy changes shape (a box opened or shut keeps the zoom, unless it no longer fits)
  React.useEffect(() => {
    if (!size.w || !layout.width) return;
    const first = !fitted.current;
    fitted.current = key;
    if (first) fit();
    else
      setCam((c) => {
        const w = layout.width * c.k;
        const h = layout.height * c.k;
        // keep it on screen
        return { ...c, x: Math.min(Math.max(c.x, size.w - w - 24), 24), y: Math.min(Math.max(c.y, size.h - h - 24), 24) };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, size.w > 0]);

  // the focused box comes into view
  React.useEffect(() => {
    if (!focusId || !size.w) return;
    const p = at.get(focusId);
    if (!p) return;
    setCam((c) => {
      const sx = p.x * c.k + c.x;
      const sy = p.y * c.k + c.y;
      const hw = (width * c.k) / 2 + 12;
      const hh = (height * c.k) / 2 + 12;
      let { x, y } = c;
      if (sx - hw < 0) x += hw - sx;
      else if (sx + hw > size.w) x -= sx + hw - size.w;
      if (sy - hh < 0) y += hh - sy;
      else if (sy + hh > size.h) y -= sy + hh - size.h;
      return x === c.x && y === c.y ? c : { ...c, x, y };
    });
  }, [focusId, at, size.w, size.h, width, height]);

  const zoomAt = (k: number, px = size.w / 2, py = size.h / 2) =>
    setCam((c) => {
      const nk = clampK(k);
      return { k: nk, x: px - ((px - c.x) / c.k) * nk, y: py - ((py - c.y) / c.k) * nk };
    });

  const lines = layout.placed
    .map((p) => {
      const n = nodes.find((x) => x.id === p.id);
      const up = n?.parent ? at.get(n.parent) : undefined;
      if (!up) return null;
      if (direction === 'LR') {
        const x1 = up.x + width / 2;
        const x2 = p.x - width / 2;
        const mid = (x1 + x2) / 2;
        return { id: p.id, d: `M${x1},${up.y} H${mid} V${p.y} H${x2}` };
      }
      const y1 = up.y + height / 2;
      const y2 = p.y - height / 2;
      const mid = (y1 + y2) / 2;
      // a rounded elbow: down, across, down
      const r = Math.min(8, Math.abs(p.x - up.x) / 2, (y2 - y1) / 4);
      if (r < 1) return { id: p.id, d: `M${up.x},${y1} V${y2}` };
      const dir = p.x > up.x ? 1 : -1;
      return { id: p.id, d: `M${up.x},${y1} V${mid - r} Q${up.x},${mid} ${up.x + dir * r},${mid} H${p.x - dir * r} Q${p.x},${mid} ${p.x},${mid + r} V${y2}` };
    })
    .filter((l): l is { id: string; d: string } => !!l);

  const btn = 'inline-flex size-9 items-center justify-center text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';

  return (
    <div
      ref={view}
      style={style}
      {...part(el, 'canvas', parts, cn('relative isolate touch-none select-none overflow-hidden rounded-lg border border-border bg-muted/30', className))}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('[data-part="zoom"],[data-tree-id]')) return;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        const ps = [...pointers.current.values()];
        if (ps.length === 2) drag.current = { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2, cx: cam.x, cy: cam.y, d: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y), k: cam.k };
        else drag.current = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y };
      }}
      onPointerMove={(e) => {
        if (!pointers.current.has(e.pointerId)) return;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const d = drag.current;
        if (!d) return;
        const ps = [...pointers.current.values()];
        if (ps.length === 2 && d.d && d.k) {
          const r = view.current!.getBoundingClientRect();
          const mx = (ps[0].x + ps[1].x) / 2 - r.left;
          const my = (ps[0].y + ps[1].y) / 2 - r.top;
          const nk = clampK((d.k * Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y)) / d.d);
          const ox = d.x - r.left;
          const oy = d.y - r.top;
          setCam({ k: nk, x: mx - ((ox - d.cx) / d.k) * nk, y: my - ((oy - d.cy) / d.k) * nk });
        } else setCam((c) => ({ ...c, x: d.cx + e.clientX - d.x, y: d.cy + e.clientY - d.y }));
      }}
      onPointerUp={(e) => {
        pointers.current.delete(e.pointerId);
        drag.current = null;
      }}
      onPointerCancel={(e) => {
        pointers.current.delete(e.pointerId);
        drag.current = null;
      }}
      onWheel={(e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        const r = view.current!.getBoundingClientRect();
        zoomAt(cam.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left, e.clientY - r.top);
      }}
    >
      <div role={role} aria-label={label} aria-describedby={describedBy} className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})`, width: layout.width, height: layout.height }}>
        <svg aria-hidden width={layout.width} height={layout.height} {...part(el, 'link', parts, 'pointer-events-none absolute inset-0 overflow-visible text-border')}>
          {lines.map((l) => (
            <path key={l.id} d={l.d} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
        {layout.placed.map((p) => (
          <div key={p.id} className="absolute" style={{ left: p.x - width / 2, top: p.y - height / 2, width, height }}>
            {render(p.id)}
          </div>
        ))}
      </div>
      <div {...part(el, 'zoom', parts, 'absolute end-2 top-2 z-10 grid overflow-hidden rounded-lg border border-border bg-card shadow-sm')}>
        <button type="button" onClick={() => zoomAt(cam.k * 1.25)} aria-label={t('el.tree.zoomIn')} className={btn}>
          <Plus aria-hidden className="size-4" />
        </button>
        <span className="h-px bg-border" />
        <button type="button" onClick={() => zoomAt(cam.k / 1.25)} aria-label={t('el.tree.zoomOut')} className={btn}>
          <Minus aria-hidden className="size-4" />
        </button>
        <span className="h-px bg-border" />
        <button type="button" onClick={fit} aria-label={t('el.tree.fit')} className={btn}>
          <Maximize2 aria-hidden className="size-4" />
        </button>
      </div>
      {children}
    </div>
  );
}
