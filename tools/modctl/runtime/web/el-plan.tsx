'use client';

/**
 * Kit element `plan`: things placed on a layout — tables on a restaurant floor, desks in an office, seats in a hall,
 * rooms on a storey — drawn as SVG in the design's colours, from rows that keep their own place (`x`, `y`, optional
 * `w`, `h`, `shape`, `rotation`).
 *
 * Three modes (`mode`):
 *   edit  drag an item to move it (it snaps to the grid), pull its handles to resize it, R turns it, Delete removes it,
 *         and a palette adds new ones (`create`); the keyboard does all of it. Each change is saved on the row at once
 *         (`api.update`), shown before the server answers and put back with a message when it refuses.
 *   pick  choose one item, or several (`multiple`, at most `max`): taken ones (`status`) can't be chosen and say so; in a
 *         form the chosen id(s) go into an `input`.
 *   view  read only: hovering or focusing an item shows its details, and Enter or a click opens its page (`to`).
 * Pan by dragging the background (two fingers pinch), zoom with ctrl + wheel, the + / − buttons or the keys, fit to view;
 * an optional minimap and a floor-plan picture under it all (`background`).
 *
 * Three looks (`variant`), each its own arrangement:
 *   blueprint  a drawing board: grid lines, outlined shapes with their names inside, the tools floating on the canvas;
 *   filled     soft filled shapes on a plain canvas, the legend and the sections as chips above it, the tools under it;
 *   list       the plan with a list of the same items beside it (under it on a phone), the choice shared both ways.
 *
 * `usePanZoom` and `ZoomBar` are shared with the whiteboard.
 */
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Armchair, Circle, Lock, Maximize, Minus, Plus, RectangleHorizontal, RotateCw, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { heightOf, numOf, part, type ElBase, type ElForm } from './el-kit';
import { enumLabel, stateLabel } from './format';
import { entity as entitySpec, hasAny } from './spec';
import { t, tn } from './text';
import { useViewList, whereDefaults, type ViewQuery, type ViewRow } from './view-hooks';

// ── pan & zoom (shared with the whiteboard) ───────────────────────────────────────────────────────────

/** Where the world sits on screen: screen = world × k + (x, y). */
export interface PZView {
  x: number;
  y: number;
  k: number;
}
export interface PZBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Pan and zoom for a canvas: one pointer on the background pans, two pinch, ctrl / ⌘ + wheel (a trackpad pinch) zooms at
 * the pointer; a plain wheel still scrolls the page. A press that doesn't move is a tap (`onTap` gets what was pressed).
 * Anything marked `data-pz-skip` (buttons over the canvas) is left alone.
 */
export function usePanZoom(opts: { min?: number; max?: number; onTap?: (target: Element, e: React.PointerEvent) => void } = {}) {
  const { min = 0.15, max = 4 } = opts;
  const ref = React.useRef<HTMLDivElement>(null);
  const [view, setView] = React.useState<PZView>({ x: 0, y: 0, k: 1 });
  const [size, setSize] = React.useState({ w: 0, h: 0 });
  const [touched, setTouched] = React.useState(false);
  const live = React.useRef(view);
  live.current = view;
  const tapRef = React.useRef(opts.onTap);
  tapRef.current = opts.onTap;
  const clampK = React.useCallback((k: number) => Math.min(max, Math.max(min, k)), [min, max]);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const at = { x: e.clientX - r.left, y: e.clientY - r.top };
      const f = Math.exp(-e.deltaY * 0.0025);
      setTouched(true);
      setView((v) => {
        const k = Math.min(max, Math.max(min, v.k * f));
        return { k, x: at.x - (at.x - v.x) * (k / v.k), y: at.y - (at.y - v.y) * (k / v.k) };
      });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => (ro.disconnect(), el.removeEventListener('wheel', wheel));
  }, [min, max]);

  const zoomAt = React.useCallback(
    (f: number, at?: { x: number; y: number }) => {
      setTouched(true);
      setView((v) => {
        const p = at ?? { x: size.w / 2, y: size.h / 2 };
        const k = clampK(v.k * f);
        return { k, x: p.x - (p.x - v.x) * (k / v.k), y: p.y - (p.y - v.y) * (k / v.k) };
      });
    },
    [size.w, size.h, clampK],
  );
  const fit = React.useCallback(
    (b: PZBox, pad = 32) => {
      if (!size.w || !size.h || b.w <= 0 || b.h <= 0) return;
      const k = clampK(Math.min((size.w - pad * 2) / b.w, (size.h - pad * 2) / b.h, 1.6));
      setView({ k, x: (size.w - b.w * k) / 2 - b.x * k, y: (size.h - b.h * k) / 2 - b.y * k });
    },
    [size.w, size.h, clampK],
  );
  const panBy = React.useCallback((dx: number, dy: number) => {
    setTouched(true);
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  }, []);
  /** Brings a world box into view (the middle) when any of it is outside. */
  const reveal = React.useCallback(
    (b: PZBox) => {
      const v = live.current;
      const sx = b.x * v.k + v.x;
      const sy = b.y * v.k + v.y;
      if (sx >= 8 && sy >= 8 && sx + b.w * v.k <= size.w - 8 && sy + b.h * v.k <= size.h - 8) return;
      setView({ ...v, x: size.w / 2 - (b.x + b.w / 2) * v.k, y: size.h / 2 - (b.y + b.h / 2) * v.k });
    },
    [size.w, size.h],
  );
  /** The world point under the middle of the canvas. */
  const centre = React.useCallback(() => ({ x: (size.w / 2 - live.current.x) / live.current.k, y: (size.h / 2 - live.current.y) / live.current.k }), [size.w, size.h]);
  const toWorld = React.useCallback((clientX: number, clientY: number) => {
    const r = ref.current?.getBoundingClientRect();
    const v = live.current;
    return { x: (clientX - (r?.left ?? 0) - v.x) / v.k, y: (clientY - (r?.top ?? 0) - v.y) / v.k };
  }, []);

  const pts = React.useRef(new Map<number, { x: number; y: number }>());
  const g = React.useRef<{ start: PZView; a: { x: number; y: number }; dist?: number; mid?: { x: number; y: number }; moved: boolean; target: Element | null } | null>(null);
  const local = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const two = () => {
    const [p, q] = [...pts.current.values()];
    return { dist: Math.hypot(p.x - q.x, p.y - q.y) || 1, mid: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } };
  };
  const end = (e: React.PointerEvent, tap: boolean) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.delete(e.pointerId);
    const s = g.current;
    if (pts.current.size === 0) {
      g.current = null;
      if (tap && s && !s.moved && s.target) tapRef.current?.(s.target, e);
    } else if (pts.current.size === 1) {
      const [p] = [...pts.current.values()];
      g.current = { start: live.current, a: p, moved: true, target: null };
    }
  };
  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if ((e.target as Element).closest('[data-pz-skip]')) return;
      pts.current.set(e.pointerId, local(e));
      try {
        ref.current?.setPointerCapture(e.pointerId);
      } catch {
        /* a pointer that is already gone */
      }
      if (pts.current.size === 1) g.current = { start: live.current, a: local(e), moved: false, target: e.target as Element };
      else if (pts.current.size === 2) g.current = { start: live.current, a: local(e), ...two(), moved: true, target: null };
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!pts.current.has(e.pointerId)) return;
      pts.current.set(e.pointerId, local(e));
      const s = g.current;
      if (!s) return;
      if (pts.current.size >= 2 && s.dist && s.mid) {
        const now = two();
        const k = clampK((s.start.k * now.dist) / s.dist);
        const wx = (s.mid.x - s.start.x) / s.start.k;
        const wy = (s.mid.y - s.start.y) / s.start.k;
        setTouched(true);
        setView({ k, x: now.mid.x - wx * k, y: now.mid.y - wy * k });
        return;
      }
      const p = local(e);
      const dx = p.x - s.a.x;
      const dy = p.y - s.a.y;
      if (!s.moved && Math.hypot(dx, dy) < 4) return;
      s.moved = true;
      setTouched(true);
      setView({ ...s.start, x: s.start.x + dx, y: s.start.y + dy });
    },
    onPointerUp: (e: React.PointerEvent) => end(e, true),
    onPointerCancel: (e: React.PointerEvent) => end(e, false),
  };
  return { ref, view, setView, size, zoomAt, fit, panBy, reveal, centre, toWorld, handlers, touched, setTouched };
}

/** The + / − / fit buttons over a canvas. */
export function ZoomBar({ el, parts, onIn, onOut, onFit, className, children }: { el: string; parts?: Record<string, string>; onIn: () => void; onOut: () => void; onFit: () => void; className?: string; children?: React.ReactNode }) {
  const btn = 'inline-flex size-9 items-center justify-center text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';
  return (
    <div data-pz-skip role="group" aria-label={t('el.plan.zoom')} {...part(el, 'zoom', parts, cn('z-20 flex overflow-hidden rounded-lg border border-border bg-card shadow-sm', className))}>
      <button type="button" onClick={onIn} aria-label={t('el.plan.zoomIn')} title={t('el.plan.zoomIn')} className={btn}>
        <Plus aria-hidden className="size-4" />
      </button>
      <button type="button" onClick={onOut} aria-label={t('el.plan.zoomOut')} title={t('el.plan.zoomOut')} className={cn(btn, 'border-s border-border')}>
        <Minus aria-hidden className="size-4" />
      </button>
      <button type="button" onClick={onFit} aria-label={t('el.plan.fit')} title={t('el.plan.fit')} className={cn(btn, 'border-s border-border')}>
        <Maximize aria-hidden className="size-4" />
      </button>
      {children}
    </div>
  );
}

/** An id safe inside `url(#…)`. */
export const svgId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '');

/** Which of the items lies nearest in a direction (arrow-key moves between things on a canvas). */
export function nearestTo<T extends { id: string; cx: number; cy: number }>(items: T[], from: T, dir: 'left' | 'right' | 'up' | 'down'): T | undefined {
  let best: { it: T; score: number } | undefined;
  for (const it of items) {
    if (it.id === from.id) continue;
    const dx = it.cx - from.cx;
    const dy = it.cy - from.cy;
    const along = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy;
    const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
    if (along <= 0.5) continue;
    const score = along + across * 2;
    if (!best || score < best.score) best = { it, score };
  }
  return best?.it;
}

// ── the plan ──────────────────────────────────────────────────────────────────────────────────────────

type Shape = 'rect' | 'round' | 'seat';
type Mode = 'edit' | 'pick' | 'view';

export interface PlanProps extends ElBase, ElForm {
  source: ViewQuery;
  x?: string;
  y?: string;
  w?: string;
  h?: string;
  shape?: string;
  rotation?: string;
  label?: (row: ViewRow) => unknown;
  capacity?: string;
  status?: string;
  /** values of `status` that mean taken (default: booked, taken, occupied, reserved …; a yes/no field: yes) */
  taken?: string[];
  group?: string;
  mode?: Mode;
  create?: boolean;
  remove?: boolean;
  input?: string;
  multiple?: boolean;
  max?: unknown;
  to?: (row: ViewRow) => string | undefined;
  background?: unknown;
  grid?: number;
  minimap?: boolean;
  height?: string;
}

interface Geo {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
}
interface Item extends Geo {
  id: string;
  row: ViewRow;
  shape: Shape;
  name: string;
  cap?: number;
  statusText: string;
  taken: boolean;
  group: string;
  placed: boolean;
  cx: number;
  cy: number;
}

const EL = 'plan';
const SIZE: Record<Shape, [number, number]> = { rect: [96, 64], round: [72, 72], seat: [28, 28] };
const TAKEN = /^(taken|booked|occupied|reserved|busy|sold|held|unavailable|closed|in[_ -]?use|seated|full|blocked)$/i;
const SHAPE_ICON: Record<Shape, typeof RectangleHorizontal> = { rect: RectangleHorizontal, round: Circle, seat: Armchair };
const shapeOf = (v: unknown): Shape => {
  const s = String(v ?? '').toLowerCase();
  if (/seat|chair|stool|spot|place/.test(s)) return 'seat';
  if (/round|circle|oval|ellipse/.test(s)) return 'round';
  return 'rect';
};
const shapeWord = (s: Shape) => (s === 'round' ? t('el.plan.shapeRound') : s === 'seat' ? t('el.plan.shapeSeat') : t('el.plan.shapeRect'));

export function ElPlan(props: PlanProps) {
  const {
    v,
    variant = 'blueprint',
    studio,
    parts,
    className,
    form,
    source,
    x: xF = 'x',
    y: yF = 'y',
    w: wF,
    h: hF,
    shape: shapeF,
    rotation: rotF,
    label,
    capacity: capF,
    status: statusF,
    taken: takenValues,
    group: groupF,
    mode: modeProp = 'view',
    create,
    remove,
    input,
    multiple,
    max: maxProp,
    to,
    background,
    grid = 8,
    minimap,
    height,
  } = props;
  const look = variant === 'filled' || variant === 'list' ? variant : 'blueprint';
  const e = entitySpec(source.entity);
  const qc = useQueryClient();
  const router = useRouter();
  const list = useViewList({ ...source, limit: source.limit ?? 500 });
  const mayUpdate = hasAny(v.roles, e.access.update);
  const mode: Mode = modeProp === 'edit' && !mayUpdate ? 'view' : modeProp;
  const readOnlyEdit = modeProp === 'edit' && !mayUpdate && !!v.user;
  const canCreate = mode === 'edit' && create === true && hasAny(v.roles, e.access.create);
  const canRemove = mode === 'edit' && remove !== false && hasAny(v.roles, e.access.delete);
  const max = maxProp === undefined || maxProp === null || maxProp === '' ? undefined : Math.max(1, numOf(maxProp, 1));
  const uid = svgId(React.useId());
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [say, setSay] = React.useState('');
  const announce = (s: string) => setSay((p) => (p === s ? `${s} ` : s));

  // ── rows → items (with changes still on their way laid over them) ──
  const [draft, setDraft] = React.useState<Record<string, Partial<Geo>>>({});
  const [gone, setGone] = React.useState<Set<string>>(new Set());
  const sized = (s: Shape, r: ViewRow): [number, number] => [numOf(wF ? r[wF] : undefined, 0) || SIZE[s][0], numOf(hF ? r[hF] : undefined, 0) || SIZE[s][1]];
  const groupKey = React.useCallback(
    (r: ViewRow): string => {
      if (!groupF) return '';
      const f = e.fields[groupF];
      if (f?.type === 'relation') return String(r[f.fk!] ?? (r[groupF] as ViewRow | undefined)?.id ?? '');
      return r[groupF] === null || r[groupF] === undefined ? '' : String(r[groupF]);
    },
    [groupF, e],
  );
  const statusText = (r: ViewRow): string => {
    if (!statusF) return '';
    const val = r[statusF];
    if (val === null || val === undefined || val === '') return '';
    if (typeof val === 'boolean') return val ? t('el.plan.taken') : t('el.plan.free');
    if (statusF === 'state' && e.workflow) return stateLabel(e.workflow, String(val), v.audience).text;
    if (e.fields[statusF]?.type === 'enum') return enumLabel(source.entity, statusF, String(val)).text;
    return String(val);
  };
  const isTaken = (r: ViewRow): boolean => {
    if (!statusF) return false;
    const val = r[statusF];
    if (typeof val === 'boolean') return val;
    if (val === null || val === undefined || val === '') return false;
    return takenValues?.length ? takenValues.includes(String(val)) : TAKEN.test(String(val));
  };
  const items: Item[] = React.useMemo(() => {
    const rows = list.rows.filter((r) => !gone.has(String(r.id)));
    const out: Item[] = [];
    let maxY = 0;
    for (const r of rows) {
      const yy = numOf(r[yF], Number.NaN);
      const hh = numOf(hF ? r[hF] : undefined, 0) || SIZE[shapeOf(shapeF ? r[shapeF] : undefined)][1];
      if (Number.isFinite(yy)) maxY = Math.max(maxY, yy + hh);
    }
    // with no size fields, a thing is drawn no bigger than the gap to its nearest neighbour allows (bar stools set
    // 40 apart don't overlap as if each were a table)
    const room = new Map<string, number>();
    if (!wF || !hF) {
      const at = rows.map((r) => ({ id: String(r.id), x: numOf(r[xF], Number.NaN), y: numOf(r[yF], Number.NaN) })).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
      for (const a of at) {
        let near = Infinity;
        for (const b of at) if (b !== a) near = Math.min(near, Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)));
        if (Number.isFinite(near) && near > 0) room.set(a.id, near * 0.85);
      }
    }
    let shelf = 0;
    for (const r of rows) {
      const id = String(r.id);
      const shape = shapeOf(shapeF ? r[shapeF] : undefined);
      let [w0, h0] = sized(shape, r);
      const fit = room.get(id);
      if (fit !== undefined && (!wF || !hF) && Math.max(w0, h0) > fit) {
        const k = fit / Math.max(w0, h0);
        if (!wF) w0 = Math.max(grid, Math.round(w0 * k));
        if (!hF) h0 = Math.max(grid, Math.round(h0 * k));
      }
      const x0 = numOf(r[xF], Number.NaN);
      const y0 = numOf(r[yF], Number.NaN);
      const placed = Number.isFinite(x0) && Number.isFinite(y0);
      // rows with no place yet wait on a shelf under the plan, to be dragged into place
      const base: Geo = placed ? { x: x0, y: y0, w: w0, h: h0, rot: numOf(rotF ? r[rotF] : undefined, 0) } : { x: shelf, y: maxY + grid * 6, w: w0, h: h0, rot: 0 };
      if (!placed) shelf += w0 + grid * 3;
      const g = { ...base, ...draft[id] };
      const name = String(label?.(r) ?? r._label ?? r.name ?? r.title ?? '');
      const cap = capF && r[capF] !== null && r[capF] !== undefined && r[capF] !== '' ? numOf(r[capF], 0) : undefined;
      out.push({ ...g, id, row: r, shape, name, cap, statusText: statusText(r), taken: isTaken(r), group: groupKey(r), placed: placed || !!draft[id], cx: g.x + g.w / 2, cy: g.y + g.h / 2 });
    }
    return out.sort((a, b) => a.y - b.y || a.x - b.x);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.rows, draft, gone, xF, yF, wF, hF, shapeF, rotF, capF, statusF, groupF, label, grid, JSON.stringify(takenValues)]);

  // sections (a zone, a room, a floor): chips that show one at a time
  const groups = React.useMemo(() => {
    if (!groupF) return [] as { key: string; name: string }[];
    const f = e.fields[groupF];
    const seen = new Map<string, string>();
    for (const it of items) {
      if (seen.has(it.group)) continue;
      const rel = it.row[groupF] as ViewRow | string | undefined;
      seen.set(it.group, !it.group ? t('el.plan.noGroup') : f?.type === 'relation' ? String((rel as ViewRow | undefined)?._label ?? it.group) : f?.type === 'enum' ? enumLabel(source.entity, groupF, it.group).text : it.group);
    }
    return [...seen.entries()].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [items, groupF, e, source.entity]);
  const [only, setOnly] = React.useState<string | null>(null);
  const shown = only === null ? items : items.filter((it) => it.group === only);

  // a floor-plan picture under everything, at its own size in layout units
  const bgUrl = typeof background === 'string' && background ? background : undefined;
  const [bgSize, setBgSize] = React.useState<{ w: number; h: number } | null>(null);
  React.useEffect(() => {
    if (!bgUrl) return;
    const img = new Image();
    img.onload = () => setBgSize({ w: img.naturalWidth || 800, h: img.naturalHeight || 600 });
    img.src = bgUrl;
  }, [bgUrl]);

  const bounds = React.useMemo((): PZBox => {
    const boxes = shown.map((it) => ({ x: it.x, y: it.y, w: it.w, h: it.h }));
    if (bgUrl && bgSize && only === null) boxes.push({ x: 0, y: 0, ...bgSize });
    if (!boxes.length) return { x: 0, y: 0, w: 480, h: 320 };
    const x0 = Math.min(...boxes.map((b) => b.x)) - grid * 2;
    const y0 = Math.min(...boxes.map((b) => b.y)) - grid * 2;
    const x1 = Math.max(...boxes.map((b) => b.x + b.w)) + grid * 2;
    const y1 = Math.max(...boxes.map((b) => b.y + b.h)) + grid * 2;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }, [shown, bgUrl, bgSize, only, grid]);

  // ── selection, focus, choice ──
  const [active, setActive] = React.useState<string | null>(null);
  const [sel, setSel] = React.useState<string | null>(null);
  const [hover, setHover] = React.useState<string | null>(null);
  const [kbd, setKbd] = React.useState(false);
  const [focused, setFocused] = React.useState<string | null>(null);
  const [localChosen, setLocalChosen] = React.useState<string[]>([]);
  const formVal = input && form ? form.values[input] : undefined;
  const chosen: string[] = input && form ? (Array.isArray(formVal) ? formVal.map(String) : formVal ? [String(formVal)] : []) : localChosen;
  const setChosen = (ids: string[]) => {
    if (input && form) form.set(input, multiple ? ids : (ids[0] ?? null));
    else setLocalChosen(ids);
  };
  const byId = React.useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const current = (active && shown.find((it) => it.id === active)) || shown[0];

  const pz = usePanZoom({
    onTap: (target) => {
      const id = (target.closest('[data-item-id]') as HTMLElement | null)?.dataset.itemId;
      setKbd(false);
      if (!id) {
        setSel(null);
        return;
      }
      const it = byId.get(id);
      if (it) activate(it);
    },
  });
  // fit when the items first arrive, a section is chosen, or the canvas changes size, until the viewer moves it
  const fitKey = `${shown.length ? 1 : 0}:${only}:${pz.size.w}x${pz.size.h}:${bgSize?.w ?? 0}:${pz.touched}`;
  React.useEffect(() => {
    if (!pz.touched) pz.fit(bounds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);
  React.useEffect(() => {
    pz.setTouched(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only]);
  const doFit = () => {
    pz.fit(bounds);
    pz.setTouched(false);
  };

  // keyboard focus follows `active`
  const focusItem = (id: string) => {
    setActive(id);
    requestAnimationFrame(() => {
      const el = rootRef.current?.querySelector<SVGGElement>(`[data-item-id="${CSS.escape(id)}"]`);
      el?.focus({ preventScroll: true });
      const it = byId.get(id);
      if (it) pz.reveal(it);
    });
  };

  // ── saving ──
  const versions = React.useRef(new Map<string, number>());
  const timers = React.useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; patch: Partial<Geo>; say?: string }>());
  const commit = async (id: string, patch: Partial<Geo>, said?: string) => {
    const n = (versions.current.get(id) ?? 0) + 1;
    versions.current.set(id, n);
    const body: Record<string, unknown> = {};
    if (patch.x !== undefined) body[xF] = Math.round(patch.x);
    if (patch.y !== undefined) body[yF] = Math.round(patch.y);
    if (patch.w !== undefined && wF) body[wF] = Math.round(patch.w);
    if (patch.h !== undefined && hF) body[hF] = Math.round(patch.h);
    if (patch.rot !== undefined && rotF) body[rotF] = Math.round(patch.rot);
    if (!Object.keys(body).length) return;
    try {
      await api.update(source.entity, id, body);
      if (said) announce(said);
    } catch (err) {
      toast.error(errorMessage(err));
      announce(errorMessage(err));
    } finally {
      await qc.invalidateQueries({ queryKey: ['view', source.entity] });
      if (versions.current.get(id) === n)
        setDraft((d) => {
          const x = { ...d };
          delete x[id];
          return x;
        });
    }
  };
  /** Shows a change at once and saves it a moment after the keys stop (one request for a run of arrow presses). */
  const change = (id: string, patch: Partial<Geo>, said?: string, wait = 450) => {
    setDraft((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
    const was = timers.current.get(id);
    if (was) clearTimeout(was.timer);
    const merged = { ...was?.patch, ...patch };
    const timer = setTimeout(() => {
      timers.current.delete(id);
      void commit(id, merged, said);
    }, wait);
    timers.current.set(id, { timer, patch: merged, say: said });
  };
  React.useEffect(
    () => () => {
      // leaving the page with a change still waiting: save it now
      for (const [id, w] of timers.current) {
        clearTimeout(w.timer);
        void commit(id, w.patch);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const snap = (n: number) => Math.round(n / grid) * grid;

  const removeItem = async (it: Item) => {
    setGone((g) => new Set(g).add(it.id));
    setSel(null);
    const next = nearestTo(shown, it, 'right') ?? nearestTo(shown, it, 'left') ?? nearestTo(shown, it, 'down') ?? nearestTo(shown, it, 'up');
    if (next) focusItem(next.id);
    try {
      await api.remove(source.entity, it.id);
      announce(t('el.plan.deleted', { name: it.name }));
      await qc.invalidateQueries({ queryKey: ['view', source.entity] });
    } catch (err) {
      toast.error(errorMessage(err));
      announce(errorMessage(err));
    } finally {
      setGone((g) => {
        const n = new Set(g);
        n.delete(it.id);
        return n;
      });
    }
  };

  const [adding, setAdding] = React.useState(false);
  const shapeValues: { shape: Shape; value?: string }[] = React.useMemo(() => {
    const f = shapeF ? e.fields[shapeF] : undefined;
    if (f?.values?.length) return f.values.map((val) => ({ shape: shapeOf(val), value: val }));
    if (shapeF) return (['rect', 'round', 'seat'] as Shape[]).map((s) => ({ shape: s, value: s }));
    return [{ shape: 'rect' }];
  }, [shapeF, e]);
  const addItem = async (s: { shape: Shape; value?: string }) => {
    const c = pz.centre();
    const [w0, h0] = SIZE[s.shape];
    const body: Record<string, unknown> = { [xF]: snap(c.x - w0 / 2), [yF]: snap(c.y - h0 / 2) };
    if (wF) body[wF] = w0;
    if (hF) body[hF] = h0;
    if (shapeF && s.value !== undefined) body[shapeF] = s.value;
    if (groupF && only) {
      const f = e.fields[groupF];
      body[f?.type === 'relation' ? f.fk! : groupF] = only;
    }
    // the record's other required fields (no default) get a first value the person then renames or changes: a new
    // table can't be refused for a name nobody was asked for ("label: expected string, received undefined")
    const word = shapeWord(s.shape);
    const names = new Set(items.map((it) => String(it.name ?? '')));
    let n = items.length + 1;
    while (names.has(`${word} ${n}`)) n++;
    for (const [k, f] of Object.entries(e.fields)) {
      if (f.optional || f.system || k in body || (f.fk && f.fk in body)) continue;
      if (f.type === 'string' || f.type === 'text') body[k] = `${word} ${n}`;
      else if (f.type === 'int' || f.type === 'decimal' || f.type === 'money') body[k] = k === capF ? 2 : 1;
      else if (f.type === 'boolean') body[k] = false;
      else if (f.type === 'enum' && f.values?.length) body[k] = f.values[0];
    }
    setAdding(true);
    try {
      const made = (await api.create(source.entity, { ...whereDefaults(source), ...body })) as ViewRow | undefined;
      await qc.invalidateQueries({ queryKey: ['view', source.entity] });
      announce(t('el.plan.created', { name: shapeWord(s.shape) }));
      if (made?.id) {
        setSel(String(made.id));
        focusItem(String(made.id));
      }
    } catch (err) {
      toast.error(errorMessage(err));
      announce(errorMessage(err));
    } finally {
      setAdding(false);
    }
  };

  // ── choosing / opening ──
  function activate(it: Item) {
    setActive(it.id);
    if (mode === 'edit') {
      setSel(it.id);
      return;
    }
    if (mode === 'pick') {
      if (it.taken && !chosen.includes(it.id)) {
        announce(t('el.plan.isTaken', { name: it.name }));
        return;
      }
      if (chosen.includes(it.id)) {
        setChosen(chosen.filter((x) => x !== it.id));
        announce(t('el.plan.unpicked', { name: it.name }));
      } else if (multiple) {
        if (max !== undefined && chosen.length >= max) {
          announce(t('el.plan.max', { n: max }));
          toast.info(t('el.plan.max', { n: max }));
          return;
        }
        setChosen([...chosen, it.id]);
        announce(t('el.plan.picked', { name: it.name }));
      } else {
        setChosen([it.id]);
        announce(t('el.plan.picked', { name: it.name }));
      }
      return;
    }
    const href = to?.(it.row);
    if (href) router.push(href);
    else setHover(it.id);
  }

  // ── keyboard on an item ──
  const onItemKey = (ev: React.KeyboardEvent, it: Item) => {
    setKbd(true);
    const k = ev.key;
    const dir = k === 'ArrowLeft' ? 'left' : k === 'ArrowRight' ? 'right' : k === 'ArrowUp' ? 'up' : k === 'ArrowDown' ? 'down' : null;
    const go = (target?: Item) => target && focusItem(target.id);
    if (mode === 'edit' && dir && !ev.altKey) {
      const step = ev.ctrlKey || ev.metaKey ? grid * 4 : grid;
      const dx = dir === 'left' ? -step : dir === 'right' ? step : 0;
      const dy = dir === 'up' ? -step : dir === 'down' ? step : 0;
      setSel(it.id);
      if (ev.shiftKey) {
        const w = Math.max(grid * 2, it.w + dx);
        const h = Math.max(grid * 2, it.h + dy);
        change(it.id, { w, h }, t('el.plan.resized', { name: it.name, w: Math.round(w), h: Math.round(h) }));
      } else change(it.id, { x: it.x + dx, y: it.y + dy }, t('el.plan.moved', { name: it.name }));
    } else if (dir) go(nearestTo(shown, it, dir));
    else if (k === 'Home') go(shown[0]);
    else if (k === 'End') go(shown[shown.length - 1]);
    else if (mode === 'edit' && (k === 'r' || k === 'R')) {
      const rot = (((it.rot + (ev.shiftKey ? -15 : 15)) % 360) + 360) % 360;
      setSel(it.id);
      change(it.id, { rot }, t('el.plan.rotated', { name: it.name, deg: rot }));
    } else if (mode === 'edit' && (k === 'Delete' || k === 'Backspace') && canRemove) void removeItem(it);
    else if (k === 'Enter' || k === ' ') activate(it);
    else if (k === 'Escape') {
      setSel(null);
      setHover(null);
    } else return;
    ev.preventDefault();
    ev.stopPropagation();
  };
  const onCanvasKey = (ev: React.KeyboardEvent) => {
    const k = ev.key;
    if (k === '+' || k === '=') pz.zoomAt(1.25);
    else if (k === '-' || k === '_') pz.zoomAt(0.8);
    else if (k === '0') doFit();
    else return;
    ev.preventDefault();
  };

  // ── dragging and resizing (edit) ──
  const held = React.useRef<{ id: string; how: 'move' | 'e' | 's' | 'se'; sx: number; sy: number; g: Geo; moved: boolean; pointer: number } | null>(null);
  const grab = (ev: React.PointerEvent, it: Item, how: 'move' | 'e' | 's' | 'se') => {
    if (mode !== 'edit') return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    ev.stopPropagation();
    (ev.currentTarget as Element).setPointerCapture(ev.pointerId);
    held.current = { id: it.id, how, sx: ev.clientX, sy: ev.clientY, g: { x: it.x, y: it.y, w: it.w, h: it.h, rot: it.rot }, moved: false, pointer: ev.pointerId };
    setKbd(false);
    setSel(it.id);
    setActive(it.id);
  };
  const drag = (ev: React.PointerEvent) => {
    const h = held.current;
    if (!h || ev.pointerId !== h.pointer) return;
    const k = pz.view.k;
    const dx = (ev.clientX - h.sx) / k;
    const dy = (ev.clientY - h.sy) / k;
    if (!h.moved && Math.hypot(dx * k, dy * k) < 3) return;
    h.moved = true;
    if (h.how === 'move') {
      setDraft((d) => ({ ...d, [h.id]: { ...d[h.id], x: snap(h.g.x + dx), y: snap(h.g.y + dy) } }));
      return;
    }
    // a handle pulls in the item's own (turned) frame
    const r = (-h.g.rot * Math.PI) / 180;
    const lx = dx * Math.cos(r) - dy * Math.sin(r);
    const ly = dx * Math.sin(r) + dy * Math.cos(r);
    const w = h.how === 's' ? h.g.w : Math.max(grid * 2, snap(h.g.w + lx));
    const hh = h.how === 'e' ? h.g.h : Math.max(grid * 2, snap(h.g.h + ly));
    setDraft((d) => ({ ...d, [h.id]: { ...d[h.id], w, h: hh } }));
  };
  const drop = (ev: React.PointerEvent) => {
    const h = held.current;
    if (!h || ev.pointerId !== h.pointer) return;
    held.current = null;
    if (!h.moved) return;
    const it = byId.get(h.id);
    if (!it) return;
    const patch = h.how === 'move' ? { x: it.x, y: it.y } : { w: it.w, h: it.h };
    void commit(h.id, patch, h.how === 'move' ? t('el.plan.moved', { name: it.name }) : t('el.plan.resized', { name: it.name, w: Math.round(it.w), h: Math.round(it.h) }));
  };

  // ── drawing ──
  const hint = mode === 'edit' ? t('el.plan.editHint') : mode === 'pick' ? t('el.plan.pickHint') : t('el.plan.viewHint');
  const hintId = `${uid}-hint`;
  const counts = { free: items.filter((it) => !it.taken).length, taken: items.filter((it) => it.taken).length };
  const outlined = look === 'blueprint';

  const shapeEl = (it: Item, cls: string, style?: React.CSSProperties) =>
    it.shape === 'round' ? (
      <ellipse cx={it.w / 2} cy={it.h / 2} rx={it.w / 2} ry={it.h / 2} className={cls} style={style} />
    ) : (
      <rect width={it.w} height={it.h} rx={it.shape === 'seat' ? Math.min(it.w, it.h) * 0.3 : Math.min(8, Math.min(it.w, it.h) / 4)} className={cls} style={style} />
    );
  /** Chairs round a table, one per seat it holds (up to twelve). */
  const chairs = (it: Item) => {
    if (it.shape === 'seat' || !it.cap || it.cap > 12) return null;
    const n = it.cap;
    const pts: { x: number; y: number }[] = [];
    if (it.shape === 'round') {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        pts.push({ x: it.w / 2 + Math.cos(a) * (it.w / 2 + 8), y: it.h / 2 + Math.sin(a) * (it.h / 2 + 8) });
      }
    } else {
      const top = Math.ceil(n / 2);
      const bottom = n - top;
      for (let i = 0; i < top; i++) pts.push({ x: ((i + 0.5) / top) * it.w, y: -8 });
      for (let i = 0; i < bottom; i++) pts.push({ x: ((i + 0.5) / bottom) * it.w, y: it.h + 8 });
    }
    return pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={5} className={outlined ? 'fill-background stroke-foreground/50' : 'fill-muted-foreground/25'} strokeWidth={outlined ? 1.25 : 0} vectorEffect="non-scaling-stroke" />);
  };

  const itemEl = (it: Item) => {
    const isChosen = chosen.includes(it.id);
    const isSel = sel === it.id && mode === 'edit';
    const state = isChosen ? 'chosen' : isSel ? 'selected' : it.taken ? 'taken' : !it.placed ? 'unplaced' : 'free';
    const filled = isChosen || isSel;
    const disabled = mode === 'pick' && it.taken && !isChosen;
    const fs = Math.max(8, Math.min(15, Math.min(it.w, it.h) * 0.28));
    const words = [it.name, it.statusText, it.cap !== undefined ? tn('el.plan.capacity', it.cap) : '', groupF && it.group ? groups.find((g) => g.key === it.group)?.name : '', !it.placed ? t('el.plan.unplaced') : ''].filter(Boolean).join(', ');
    const fillCls = filled
      ? ''
      : it.taken
        ? outlined
          ? 'fill-muted'
          : 'fill-muted'
        : outlined
          ? 'fill-background'
          : statusF
            ? 'fill-success/20'
            : 'fill-primary/15';
    const strokeCls = filled ? '' : it.taken ? 'stroke-muted-foreground/60' : outlined ? 'stroke-foreground/80' : statusF ? 'stroke-success/40' : 'stroke-primary/40';
    const role = mode === 'pick' ? 'option' : mode === 'view' && to?.(it.row) ? 'link' : 'button';
    return (
      <g
        key={it.id}
        data-item-id={it.id}
        role={role}
        tabIndex={current?.id === it.id ? 0 : -1}
        aria-label={words}
        aria-describedby={hintId}
        {...(mode === 'pick' ? { 'aria-selected': isChosen, 'aria-disabled': disabled || undefined } : {})}
        {...(mode === 'edit' ? { 'aria-pressed': isSel } : {})}
        aria-roledescription={mode === 'edit' ? t('el.plan.movable') : undefined}
        transform={`translate(${it.x} ${it.y}) rotate(${it.rot} ${it.w / 2} ${it.h / 2})`}
        onKeyDown={(ev) => onItemKey(ev, it)}
        onFocus={() => {
          setFocused(it.id);
          setActive(it.id);
        }}
        onBlur={() => setFocused((f) => (f === it.id ? null : f))}
        onPointerDown={mode === 'edit' ? (ev) => grab(ev, it, 'move') : undefined}
        onPointerEnter={(ev) => ev.pointerType === 'mouse' && setHover(it.id)}
        onPointerLeave={() => setHover((h) => (h === it.id ? null : h))}
        {...part(EL, 'item', parts, cn('outline-none', mode === 'edit' ? 'cursor-move' : disabled ? 'cursor-not-allowed' : 'cursor-pointer'), state)}
      >
        {chairs(it)}
        {shapeEl(
          it,
          cn(fillCls, strokeCls, 'transition-[fill] motion-reduce:transition-none', !it.placed && '[stroke-dasharray:4_3]'),
          { strokeWidth: outlined || filled ? 1.5 : 1, vectorEffect: 'non-scaling-stroke', ...(filled ? { fill: 'var(--sel,var(--foreground))', stroke: 'var(--sel,var(--foreground))' } : {}) },
        )}
        {it.taken && !filled ? shapeEl(it, 'pointer-events-none', { fill: `url(#${uid}-hatch)` }) : null}
        {it.shape !== 'seat' || it.w >= 24 ? (
          <text
            x={it.w / 2}
            y={it.h / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={fs}
            className={cn('pointer-events-none select-none font-medium', filled ? '' : it.taken ? 'fill-muted-foreground' : 'fill-foreground')}
            style={filled ? { fill: 'var(--sel-fg,var(--background))' } : undefined}
          >
            {it.name.length > Math.max(3, Math.floor(it.w / (fs * 0.6))) ? `${it.name.slice(0, Math.max(2, Math.floor(it.w / (fs * 0.6)) - 1))}…` : it.name}
          </text>
        ) : null}
        {focused === it.id && kbd ? (
          <rect x={-4} y={-4} width={it.w + 8} height={it.h + 8} rx={8} fill="none" className="stroke-ring" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        ) : null}
        {isSel ? (
          <>
            <rect x={-2} y={-2} width={it.w + 4} height={it.h + 4} fill="none" className="pointer-events-none stroke-primary" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
            {(
              [
                ['e', it.w, it.h / 2, 'cursor-ew-resize'],
                ['s', it.w / 2, it.h, 'cursor-ns-resize'],
                ['se', it.w, it.h, 'cursor-nwse-resize'],
              ] as const
            ).map(([how, hx, hy, cur]) => (
              <rect
                key={how}
                aria-hidden
                {...part(EL, 'handle', parts, cn('fill-background stroke-primary', cur))}
                x={hx - 5 / pz.view.k}
                y={hy - 5 / pz.view.k}
                width={10 / pz.view.k}
                height={10 / pz.view.k}
                rx={2 / pz.view.k}
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
                onPointerDown={(ev) => grab(ev, it, how)}
              />
            ))}
          </>
        ) : null}
      </g>
    );
  };

  // outlines round each section when every section shows (blueprint)
  const sectionBoxes =
    outlined && groupF && only === null && groups.length > 1
      ? groups.map((g) => {
          const mine = items.filter((it) => it.group === g.key && it.placed);
          if (!mine.length) return null;
          const x0 = Math.min(...mine.map((it) => it.x)) - grid * 2;
          const y0 = Math.min(...mine.map((it) => it.y)) - grid * 3.5;
          const x1 = Math.max(...mine.map((it) => it.x + it.w)) + grid * 2;
          const y1 = Math.max(...mine.map((it) => it.y + it.h)) + grid * 2;
          return (
            <g key={`sec-${g.key}`} aria-hidden {...part(EL, 'section', parts, 'pointer-events-none')}>
              <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx={10} fill="none" className="stroke-muted-foreground/50" strokeDasharray="6 5" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <text x={x0 + 8} y={y0 + grid * 1.6} fontSize={11} className="fill-muted-foreground font-semibold uppercase tracking-wider">
                {g.name}
              </text>
            </g>
          );
        })
      : null;

  const tip = (() => {
    const id = (kbd && focused) || hover;
    const it = id ? shown.find((x) => x.id === id) : undefined;
    if (!it || held.current) return null;
    const k = pz.view.k;
    const left = Math.min(Math.max((it.x + it.w / 2) * k + pz.view.x, 90), Math.max(90, pz.size.w - 90));
    const top = it.y * k + pz.view.y - 10;
    const href = to?.(it.row);
    return (
      <div
        role="tooltip"
        {...part(EL, 'details', parts, 'pointer-events-none absolute z-30 w-max max-w-52 -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md')}
        style={{ left, top: Math.max(top, 64) }}
      >
        <p className="text-sm font-semibold">{it.name}</p>
        {it.statusText ? <p className={cn('font-medium', it.taken ? 'text-muted-foreground' : 'text-success')}>{it.statusText}</p> : null}
        {it.cap !== undefined ? <p className="text-muted-foreground">{tn('el.plan.capacity', it.cap)}</p> : null}
        {groupF && it.group ? <p className="text-muted-foreground">{groups.find((g) => g.key === it.group)?.name}</p> : null}
        {!it.placed ? <p className="text-muted-foreground">{t('el.plan.unplaced')}</p> : null}
        {href && mode === 'view' ? <p className="pt-0.5 font-medium text-primary">{t('el.plan.openHint')}</p> : null}
      </div>
    );
  })();

  const legend = (floating: boolean) =>
    statusF || mode === 'pick' ? (
      <ul aria-label={t('el.plan.legend')} {...part(EL, 'legend', parts, cn('flex flex-wrap items-center gap-1.5 text-xs', floating && 'pointer-events-auto rounded-lg border border-border bg-card/95 p-1.5 shadow-sm'))}>
        {[
          { key: 'free', text: t('el.plan.free'), n: counts.free, sw: outlined ? 'border border-foreground/70 bg-background' : statusF ? 'bg-success/30' : 'bg-primary/20' },
          ...(statusF ? [{ key: 'taken', text: t('el.plan.taken'), n: counts.taken, sw: 'bg-muted border border-muted-foreground/50' }] : []),
          ...(mode === 'pick' ? [{ key: 'chosen', text: t('el.plan.chosen'), n: chosen.length, sw: 'bg-[var(--sel,var(--foreground))]' }] : []),
        ].map((l) => (
          <li key={l.key} className="inline-flex items-center gap-1.5 rounded-full ds-pill bg-muted/60 px-2 py-0.5 font-medium text-foreground">
            <span aria-hidden className={cn('size-2.5 rounded-sm', l.sw)} />
            {l.text}
            <span className="tabular-nums text-muted-foreground">{l.n}</span>
          </li>
        ))}
      </ul>
    ) : null;

  const sections =
    groups.length > 1 ? (
      <div role="radiogroup" aria-label={t('el.plan.groups')} {...part(EL, 'groups', parts, 'flex flex-wrap gap-1.5')}>
        {[{ key: null as string | null, name: t('el.plan.all') }, ...groups].map((g) => {
          const on = only === g.key;
          return (
            <button
              key={String(g.key)}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setOnly(g.key)}
              className={cn(
                'inline-flex h-8 items-center rounded-full ds-pill border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                on ? 'border-transparent bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'border-border bg-card text-foreground hover:bg-muted',
              )}
            >
              {g.name}
            </button>
          );
        })}
      </div>
    ) : null;

  const selItem = sel ? byId.get(sel) : undefined;
  const tools =
    mode === 'edit' ? (
      <div data-pz-skip {...part(EL, 'toolbar', parts, cn('flex flex-wrap items-center gap-1.5', look === 'blueprint' && 'pointer-events-auto rounded-lg border border-border bg-card/95 p-1.5 shadow-sm'))}>
        {canCreate ? (
          <div role="group" aria-label={t('el.plan.palette')} {...part(EL, 'palette', parts, 'flex flex-wrap items-center gap-1')}>
            {shapeValues.map((s, i) => {
              const Icon = SHAPE_ICON[s.shape];
              const word = s.value && e.fields[shapeF ?? '']?.values ? enumLabel(source.entity, shapeF!, s.value).text : shapeWord(s.shape);
              return (
                <button
                  key={`${s.value ?? s.shape}-${i}`}
                  type="button"
                  disabled={adding}
                  onClick={() => void addItem(s)}
                  aria-label={t('el.plan.add', { shape: word })}
                  title={t('el.plan.add', { shape: word })}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  <Icon aria-hidden className="size-3.5" />
                  <span className="hidden sm:inline">{word}</span>
                </button>
              );
            })}
          </div>
        ) : null}
        {selItem ? (
          <>
            <span className="mx-1 hidden text-xs text-muted-foreground tabular-nums sm:inline">
              {t('el.plan.size', { w: Math.round(selItem.w), h: Math.round(selItem.h) })}
            </span>
            {rotF ? (
              <button
                type="button"
                onClick={() => change(selItem.id, { rot: (selItem.rot + 15) % 360 }, t('el.plan.rotated', { name: selItem.name, deg: (selItem.rot + 15) % 360 }), 300)}
                aria-label={t('el.plan.rotate')}
                title={t('el.plan.rotate')}
                className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-background text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RotateCw aria-hidden className="size-4" />
              </button>
            ) : null}
            {canRemove ? (
              <button
                type="button"
                onClick={() => void removeItem(selItem)}
                aria-label={t('el.plan.delete')}
                title={t('el.plan.delete')}
                className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-background text-danger outline-none hover:bg-danger-soft focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 aria-hidden className="size-4" />
              </button>
            ) : null}
          </>
        ) : null}
      </div>
    ) : readOnlyEdit ? (
      <span {...part(EL, 'readonly', parts, 'inline-flex items-center gap-1.5 rounded-full ds-pill bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground')}>
        <Lock aria-hidden className="size-3" />
        {t('el.plan.readOnly')}
      </span>
    ) : null;

  const sizedH = heightOf(height, look === 'list' ? 'h-[24rem]' : 'h-[28rem]');
  const loading = list.loading;
  const failed = !!list.error;
  const empty = !loading && !failed && !items.length;

  // the minimap: every item, and the part in view
  const mini = (() => {
    if (!minimap || !items.length || !pz.size.w) return null;
    const W = 150;
    const s = Math.min(W / bounds.w, 100 / bounds.h);
    const vb = { x: -pz.view.x / pz.view.k, y: -pz.view.y / pz.view.k, w: pz.size.w / pz.view.k, h: pz.size.h / pz.view.k };
    return (
      <svg
        data-pz-skip
        aria-hidden
        width={bounds.w * s}
        height={bounds.h * s}
        viewBox={`${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`}
        onPointerDown={(ev) => {
          const r = (ev.currentTarget as SVGSVGElement).getBoundingClientRect();
          const wx = bounds.x + (ev.clientX - r.left) / s;
          const wy = bounds.y + (ev.clientY - r.top) / s;
          pz.setTouched(true);
          pz.setView((v0) => ({ ...v0, x: pz.size.w / 2 - wx * v0.k, y: pz.size.h / 2 - wy * v0.k }));
        }}
        {...part(EL, 'minimap', parts, cn('absolute bottom-3 z-20 hidden cursor-pointer rounded-md border border-border bg-card/95 shadow-sm sm:block', look === 'filled' ? 'start-3' : 'end-3'))}
      >
        {shown.map((it) => (
          <rect key={it.id} x={it.x} y={it.y} width={it.w} height={it.h} className={chosen.includes(it.id) ? 'fill-primary' : 'fill-muted-foreground/40'} />
        ))}
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="none" className="stroke-primary" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
    );
  })();

  const k = pz.view.k;
  const canvas = (
    <div
      ref={pz.ref}
      {...pz.handlers}
      onPointerMove={(ev) => {
        drag(ev);
        pz.handlers.onPointerMove(ev);
      }}
      onPointerUp={(ev) => {
        drop(ev);
        pz.handlers.onPointerUp(ev);
      }}
      onKeyDown={onCanvasKey}
      style={sizedH.style}
      {...part(
        EL,
        'canvas',
        parts,
        cn(
          'relative isolate min-w-0 touch-none select-none overflow-hidden rounded-lg',
          sizedH.cls,
          look === 'blueprint' ? 'border border-border bg-background' : look === 'filled' ? 'bg-muted/50' : 'border border-border bg-card',
        ),
        loading ? 'loading' : failed ? 'error' : empty ? 'empty' : undefined,
      )}
    >
      <svg
        role={mode === 'pick' ? 'listbox' : 'group'}
        aria-label={t('el.plan.label')}
        aria-multiselectable={mode === 'pick' ? !!multiple : undefined}
        aria-busy={loading || undefined}
        className="absolute inset-0 size-full"
      >
        <defs>
          <pattern id={`${uid}-grid`} width={grid} height={grid} patternUnits="userSpaceOnUse" patternTransform={`translate(${pz.view.x} ${pz.view.y}) scale(${k})`}>
            <path d={`M ${grid} 0 L 0 0 0 ${grid}`} fill="none" stroke="currentColor" className="text-border" strokeWidth={0.75} vectorEffect="non-scaling-stroke" />
          </pattern>
          <pattern id={`${uid}-major`} width={grid * 5} height={grid * 5} patternUnits="userSpaceOnUse" patternTransform={`translate(${pz.view.x} ${pz.view.y}) scale(${k})`}>
            <path d={`M ${grid * 5} 0 L 0 0 0 ${grid * 5}`} fill="none" stroke="currentColor" className="text-muted-foreground/30" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          </pattern>
          <pattern id={`${uid}-hatch`} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1={0} y1={0} x2={0} y2={6} stroke="currentColor" className="text-muted-foreground/40" strokeWidth={2} />
          </pattern>
        </defs>
        {look === 'blueprint' && k * grid >= 5 ? (
          <g aria-hidden {...part(EL, 'grid', parts)}>
            <rect width="100%" height="100%" fill={`url(#${uid}-grid)`} />
            <rect width="100%" height="100%" fill={`url(#${uid}-major)`} />
          </g>
        ) : null}
        <g transform={`translate(${pz.view.x} ${pz.view.y}) scale(${k})`}>
          {bgUrl ? <image aria-hidden href={bgUrl} x={0} y={0} width={bgSize?.w ?? 800} height={bgSize?.h ?? 600} opacity={look === 'blueprint' ? 0.55 : 0.8} {...part(EL, 'background', parts)} /> : null}
          {sectionBoxes}
          {shown.map(itemEl)}
        </g>
      </svg>
      {tip}
      {loading ? (
        <div role="status" aria-label={t('el.plan.loading')} className="absolute inset-0 grid grid-cols-4 content-center gap-6 p-10 motion-safe:animate-pulse">
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className={cn('h-14 bg-muted', i % 3 === 1 ? 'rounded-full' : 'rounded-lg')} />
          ))}
        </div>
      ) : failed ? (
        <div role="alert" {...part(EL, 'error', parts, 'absolute inset-x-4 top-1/2 mx-auto max-w-sm -translate-y-1/2 rounded-lg border border-border bg-card p-4 text-center text-sm text-foreground shadow-sm')}>
          <p className="font-medium">{t('el.plan.error')}</p>
          <p className="mt-1 text-xs text-muted-foreground">{errorMessage(list.error)}</p>
        </div>
      ) : empty ? (
        <div {...part(EL, 'empty', parts, 'absolute inset-x-4 top-1/2 mx-auto max-w-sm -translate-y-1/2 rounded-lg border border-dashed border-border bg-card/90 p-5 text-center text-sm text-muted-foreground')}>
          <p className="font-medium text-foreground">{t('el.plan.empty')}</p>
          {canCreate ? <p className="mt-1">{t('el.plan.emptyEdit')}</p> : null}
        </div>
      ) : null}
      {look === 'blueprint' ? (
        <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-start gap-2">{tools}</div>
          <ZoomBar el={EL} parts={parts} onIn={() => pz.zoomAt(1.25)} onOut={() => pz.zoomAt(0.8)} onFit={doFit} className="pointer-events-auto" />
        </div>
      ) : (
        <ZoomBar el={EL} parts={parts} onIn={() => pz.zoomAt(1.25)} onOut={() => pz.zoomAt(0.8)} onFit={doFit} className={cn('absolute end-3', look === 'filled' ? 'bottom-3' : 'top-3')} />
      )}
      {look === 'blueprint' && (legend(true) || sections) ? (
        <div data-pz-skip className="pointer-events-none absolute bottom-3 start-3 z-20 grid max-w-[calc(100%-11rem)] gap-1.5 [&>*]:pointer-events-auto">
          {sections ? <div className="rounded-lg border border-border bg-card/95 p-1.5 shadow-sm">{sections}</div> : null}
          {legend(true)}
        </div>
      ) : null}
      {mini}
    </div>
  );

  const live = (
    <>
      <p id={hintId} className="sr-only">
        {hint}
      </p>
      <p className="sr-only" aria-live="polite">
        {say}
      </p>
    </>
  );

  if (look === 'filled')
    return (
      <div ref={rootRef} data-variant={look} {...part(EL, 'root', parts, cn('grid min-w-0 gap-3', className))} data-studio={studio}>
        {legend(false) || sections ? (
          <div {...part(EL, 'header', parts, 'flex flex-wrap items-center justify-between gap-2')}>
            {legend(false)}
            {sections}
          </div>
        ) : null}
        {canvas}
        {tools ? <div className="flex flex-wrap items-center justify-between gap-2">{tools}</div> : null}
        {live}
      </div>
    );

  if (look === 'list') {
    const ordered = [...shown].sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    return (
      <div ref={rootRef} data-variant={look} {...part(EL, 'root', parts, cn('@container min-w-0', className))} data-studio={studio}>
        <div className="grid gap-4 @2xl:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="grid min-w-0 content-start gap-2">
            {tools}
            {canvas}
          </div>
          <div {...part(EL, 'side', parts, 'grid min-w-0 content-start gap-2')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground" aria-live="polite">
                {mode === 'pick' ? tn('el.plan.chosenCount', chosen.length) : tn('el.plan.count', shown.length)}
              </p>
            </div>
            {sections}
            {legend(false)}
            {loading ? (
              <ul className="grid gap-1.5" aria-hidden>
                {Array.from({ length: 5 }, (_, i) => (
                  <li key={i} className="h-11 rounded-lg bg-muted motion-safe:animate-pulse" />
                ))}
              </ul>
            ) : (
              <ul
                role={mode === 'pick' ? 'listbox' : 'list'}
                aria-label={t('el.plan.list')}
                aria-multiselectable={mode === 'pick' ? !!multiple : undefined}
                {...part(EL, 'list', parts, 'grid max-h-[24rem] content-start gap-1 overflow-y-auto pe-1 @max-2xl:max-h-72')}
              >
                {ordered.map((it) => {
                  const on = chosen.includes(it.id) || (mode === 'edit' && sel === it.id) || (mode !== 'pick' && active === it.id);
                  const Icon = SHAPE_ICON[it.shape];
                  const disabled = mode === 'pick' && it.taken && !chosen.includes(it.id);
                  const href = mode === 'view' ? to?.(it.row) : undefined;
                  const body = (
                    <>
                      <Icon aria-hidden className={cn('size-4 shrink-0', on ? '' : 'text-muted-foreground')} />
                      <span className="min-w-0 flex-1 truncate font-medium">{it.name}</span>
                      {it.cap !== undefined ? <span className={cn('shrink-0 text-xs tabular-nums', on ? '' : 'text-muted-foreground')}>{tn('el.plan.capacity', it.cap)}</span> : null}
                      {it.statusText ? (
                        <span className={cn('shrink-0 rounded-full ds-pill px-2 py-0.5 text-[11px] font-medium', on ? 'bg-background/20' : it.taken ? 'bg-muted text-muted-foreground' : 'bg-success-soft text-success')}>{it.statusText}</span>
                      ) : null}
                    </>
                  );
                  const cls = cn(
                    'flex min-h-[var(--ds-row,2.75rem)] w-full items-center gap-2.5 rounded-lg px-2.5 text-start text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                    on ? 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'text-foreground hover:bg-muted',
                    disabled && 'cursor-not-allowed opacity-60',
                  );
                  const sync = () => {
                    setActive(it.id);
                    pz.reveal(it);
                  };
                  return (
                    <li key={it.id} role={mode === 'pick' ? 'none' : undefined} {...part(EL, 'row', parts, undefined, on ? 'active' : it.taken ? 'taken' : undefined)}>
                      {href ? (
                        <a href={href} onClick={(ev) => (ev.preventDefault(), router.push(href))} onFocus={sync} onMouseEnter={() => setHover(it.id)} onMouseLeave={() => setHover(null)} className={cls}>
                          {body}
                        </a>
                      ) : (
                        <button
                          type="button"
                          role={mode === 'pick' ? 'option' : undefined}
                          aria-selected={mode === 'pick' ? chosen.includes(it.id) : undefined}
                          aria-pressed={mode === 'edit' ? sel === it.id : undefined}
                          aria-disabled={disabled || undefined}
                          onFocus={sync}
                          onMouseEnter={() => setHover(it.id)}
                          onMouseLeave={() => setHover(null)}
                          onClick={() => {
                            sync();
                            activate(it);
                          }}
                          className={cls}
                        >
                          {body}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
        {live}
      </div>
    );
  }

  return (
    <div ref={rootRef} data-variant={look} {...part(EL, 'root', parts, cn('min-w-0', className))} data-studio={studio}>
      {canvas}
      {live}
    </div>
  );
}
