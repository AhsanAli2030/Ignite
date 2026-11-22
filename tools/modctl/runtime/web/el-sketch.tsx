'use client';

/**
 * Kit element `sketch`: freehand drawing on a blank board, or marks laid over a record's photo. Pen, highlighter,
 * arrow, rectangle, ellipse, text and an eraser (and numbered pins with notes in `markup`), in the theme's own colours
 * (foreground, primary, danger, warning, success: kept as names, so a drawing re-colours with the theme), three
 * widths, undo / redo, clear. The marks are a vector layer (SVG over the photo); saving flattens photo and marks into
 * a PNG kept on the record's image field and, with `layer`, keeps the shapes as JSON so the drawing stays editable.
 *
 * Keyboard: the board is focusable; the arrow keys move a cursor (Shift: further), Enter starts and finishes a shape
 * there (a pen line follows the cursor), Escape drops it. P pen, H highlighter, A arrow, R rectangle, O ellipse,
 * T text, E eraser, N pin; ⌘Z / Ctrl+Z undo, ⇧⌘Z / Ctrl+Y redo.
 *
 * Variants (structure): `canvas` (a blank board with a tool rail down its side), `annotate` (the photo full width,
 * the tools a floating bar on it), `markup` (a toolbar across the top, the photo, and a list of numbered pins and
 * their notes beside it).
 */
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Check, Circle, Eraser, Highlighter, Loader2, MapPin, Pencil, Redo2, Square, Trash2, Type, Undo2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import type { KindInfo } from './controls';
import { part, type ElBase } from './el-kit';
import { canvasFile, fileValueOf } from './el-signaturepad';
import { fileHref, asFile } from './kinds';
import { hasAny, SPEC } from './spec';
import { t, tn } from './text';

const EL = 'sketch';
const W = 1000;

type Tone = 'foreground' | 'primary' | 'danger' | 'warning' | 'success';
type Tool = 'pen' | 'highlighter' | 'arrow' | 'rect' | 'ellipse' | 'text' | 'eraser' | 'pin';
type P = [number, number];
interface Base {
  id: string;
  tone: Tone;
  size: number;
}
type Shape =
  | (Base & { kind: 'pen' | 'highlighter'; points: P[] })
  | (Base & { kind: 'arrow' | 'rect' | 'ellipse'; a: P; b: P })
  | (Base & { kind: 'text'; at: P; text: string })
  | (Base & { kind: 'pin'; at: P; note: string });

const TONES: Tone[] = ['foreground', 'primary', 'danger', 'warning', 'success'];
const SIZES = [3, 6, 12] as const;
const PAINTS = ['foreground', 'background', 'primary', 'primary-foreground', 'danger', 'warning', 'success'] as const;
const KEYS: Record<string, Tool> = { p: 'pen', h: 'highlighter', a: 'arrow', r: 'rect', o: 'ellipse', t: 'text', e: 'eraser', n: 'pin' };
const ICON: Record<Tool, React.ComponentType<{ className?: string }>> = { pen: Pencil, highlighter: Highlighter, arrow: ArrowUpRight, rect: Square, ellipse: Circle, text: Type, eraser: Eraser, pin: MapPin };

// the theme's own variable: Tailwind only writes `--color-*` out for colours some class uses, and a stroke is no class
const cssVar = (p: string) => `var(--${p}, var(--color-${p}))`;
const uid = () => Math.random().toString(36).slice(2, 10);
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The smooth path through a pen line's points (quadratic curves through the midpoints). */
function smooth(points: P[]): string {
  if (!points.length) return '';
  if (points.length < 3) return `M${points[0][0]},${points[0][1]} ${points.map((p) => `L${p[0]},${p[1]}`).join(' ')}`;
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const m: P = [(points[i][0] + points[i + 1][0]) / 2, (points[i][1] + points[i + 1][1]) / 2];
    d += ` Q${points[i][0]},${points[i][1]} ${m[0]},${m[1]}`;
  }
  const l = points[points.length - 1];
  return `${d} L${l[0]},${l[1]}`;
}

const textSize = (s: Base) => 14 + s.size * 3;

function segDist(p: P, a: P, b: P): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const k = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - (a[0] + k * dx), p[1] - (a[1] + k * dy));
}

/** Is `p` on this shape (within `tol` board units)? */
function hits(s: Shape, p: P, tol: number): boolean {
  switch (s.kind) {
    case 'pen':
    case 'highlighter': {
      const r = tol + (s.kind === 'highlighter' ? s.size * 2 : s.size / 2);
      if (s.points.length === 1) return dist(p, s.points[0]) <= r;
      for (let i = 1; i < s.points.length; i++) if (segDist(p, s.points[i - 1], s.points[i]) <= r) return true;
      return false;
    }
    case 'arrow':
      return segDist(p, s.a, s.b) <= tol + s.size;
    case 'rect':
    case 'ellipse': {
      const [x0, x1] = [Math.min(s.a[0], s.b[0]) - tol, Math.max(s.a[0], s.b[0]) + tol];
      const [y0, y1] = [Math.min(s.a[1], s.b[1]) - tol, Math.max(s.a[1], s.b[1]) + tol];
      return p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
    }
    case 'text': {
      const fs = textSize(s);
      return p[0] >= s.at[0] - tol && p[0] <= s.at[0] + s.text.length * fs * 0.6 + tol && p[1] >= s.at[1] - fs - tol && p[1] <= s.at[1] + tol;
    }
    case 'pin':
      return dist(p, s.at) <= 20 + tol;
  }
}

/** One shape as SVG (`n`: a pin's number). Colours are theme variables, so it follows light and dark. */
function ShapeSvg({ s, n }: { s: Shape; n?: number }) {
  const c = cssVar(s.tone);
  switch (s.kind) {
    case 'pen':
      return <path d={smooth(s.points)} style={{ stroke: c, fill: 'none' }} strokeWidth={s.size} strokeLinecap="round" strokeLinejoin="round" />;
    case 'highlighter':
      return <path d={smooth(s.points)} style={{ stroke: c, fill: 'none' }} strokeOpacity={0.35} strokeWidth={s.size * 4} strokeLinecap="round" strokeLinejoin="round" />;
    case 'arrow': {
      const ang = Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]);
      const len = Math.max(16, s.size * 4.5);
      const h1: P = [s.b[0] - len * Math.cos(ang - 0.5), s.b[1] - len * Math.sin(ang - 0.5)];
      const h2: P = [s.b[0] - len * Math.cos(ang + 0.5), s.b[1] - len * Math.sin(ang + 0.5)];
      return <path d={`M${s.a[0]},${s.a[1]} L${s.b[0]},${s.b[1]} M${h1[0]},${h1[1]} L${s.b[0]},${s.b[1]} L${h2[0]},${h2[1]}`} style={{ stroke: c, fill: 'none' }} strokeWidth={s.size} strokeLinecap="round" strokeLinejoin="round" />;
    }
    case 'rect':
      return <rect x={Math.min(s.a[0], s.b[0])} y={Math.min(s.a[1], s.b[1])} width={Math.abs(s.b[0] - s.a[0])} height={Math.abs(s.b[1] - s.a[1])} rx={s.size} style={{ stroke: c, fill: 'none' }} strokeWidth={s.size} strokeLinejoin="round" />;
    case 'ellipse':
      return <ellipse cx={(s.a[0] + s.b[0]) / 2} cy={(s.a[1] + s.b[1]) / 2} rx={Math.abs(s.b[0] - s.a[0]) / 2} ry={Math.abs(s.b[1] - s.a[1]) / 2} style={{ stroke: c, fill: 'none' }} strokeWidth={s.size} />;
    case 'text':
      return (
        <text x={s.at[0]} y={s.at[1]} fontSize={textSize(s)} fontWeight={600} style={{ fill: c, stroke: cssVar('background'), paintOrder: 'stroke' }} strokeWidth={4} strokeLinejoin="round">
          {s.text}
        </text>
      );
    case 'pin':
      return (
        <g>
          <circle cx={s.at[0]} cy={s.at[1]} r={17} style={{ fill: c, stroke: cssVar('background') }} strokeWidth={3} />
          <text x={s.at[0]} y={s.at[1] + 6} textAnchor="middle" fontSize={17} fontWeight={700} style={{ fill: cssVar(s.tone === 'primary' ? 'primary-foreground' : 'background') }}>
            {n ?? ''}
          </text>
        </g>
      );
  }
}

function loadImage(src: string, cors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = src;
  });
}

/** The theme colour a CSS value comes to here (for a drawing turned into an image, where the page's variables don't reach). */
function resolve(host: Element, value: string): string {
  const probe = document.createElement('span');
  probe.style.color = value;
  probe.style.display = 'none';
  host.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
}

/** Photo and marks as one PNG: the marks' SVG carries the theme's colours as its own variables. */
async function flatten(svg: SVGSVGElement, H: number, photo: string | null): Promise<{ file: File | null; photoLost: boolean }> {
  const outW = 1600;
  const outH = Math.round((outW * H) / W);
  const c = document.createElement('canvas');
  c.width = outW;
  c.height = outH;
  const ctx = c.getContext('2d');
  if (!ctx) return { file: null, photoLost: false };
  let photoLost = false;
  if (photo) {
    try {
      const img = await loadImage(photo, true);
      ctx.drawImage(img, 0, 0, outW, outH);
      ctx.getImageData(0, 0, 1, 1); // throws if the photo's server didn't allow reading it
    } catch {
      photoLost = true;
      ctx.clearRect(0, 0, outW, outH);
    }
  }
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll('[data-ui]').forEach((n) => n.remove());
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(outW));
  clone.setAttribute('height', String(outH));
  const vars = PAINTS.map((p) => `--color-${p}:${resolve(svg, cssVar(p))}`).join(';');
  clone.setAttribute('style', `${vars};font-family:${getComputedStyle(svg).fontFamily.replace(/"/g, "'")}`);
  const xml = new XMLSerializer().serializeToString(clone);
  const marks = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`, false);
  ctx.drawImage(marks, 0, 0, outW, outH);
  return { file: await canvasFile(c, 'sketch.png'), photoLost };
}

/** The shapes a json layer holds (a string or the object; anything else is no drawing). */
function readLayer(v: unknown): { shapes: Shape[]; h?: number } {
  let x = v;
  if (typeof x === 'string') {
    try {
      x = JSON.parse(x);
    } catch {
      return { shapes: [] };
    }
  }
  const o = x as { shapes?: unknown; h?: unknown } | null;
  const shapes = Array.isArray(o?.shapes) ? (o!.shapes as Shape[]).filter((s) => s && typeof s === 'object' && typeof (s as Shape).kind === 'string') : [];
  return { shapes, h: typeof o?.h === 'number' ? o.h : undefined };
}

type Status = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export function ElSketch({
  record,
  entity,
  info,
  layer,
  photo,
  label,
  hint,
  readOnly: readOnlyProp,
  save = 'button',
  variant = 'canvas',
  studio,
  parts,
  className,
  v,
}: ElBase & { record?: any; entity?: string; field?: string; info?: KindInfo; layer?: string; photo?: string; label?: string; hint?: string; readOnly?: boolean; save?: 'auto' | 'button' }) {
  const qc = useQueryClient();
  // someone who may not change the record sees the drawing, never a tool whose Save the server refuses
  const roles = (v as { roles?: string[] } | undefined)?.roles;
  const known = entity ? SPEC.entities[entity] : undefined;
  const readOnly = !!readOnlyProp || (!!known && !!roles && !hasAny(roles, known.access.update));
  const id = React.useId();
  const name = info?.name ?? '';
  const stored = readLayer(layer ? record?.[layer] : undefined);
  const flat = asFile(record?.[name]);
  // the ground: the photo; or, with no editable layer kept, the image saved last time (the marks are in it)
  const ground = photo ? asFile(record?.[photo]) : !layer || !stored.shapes.length ? flat : null;
  const groundHref = ground ? fileHref(ground, 1600) : null;
  const [shapes, setShapes] = React.useState<Shape[]>(stored.shapes);
  const [past, setPast] = React.useState<Shape[][]>([]);
  const [future, setFuture] = React.useState<Shape[][]>([]);
  const [tool, setTool] = React.useState<Tool>(variant === 'markup' ? 'pin' : variant === 'annotate' ? 'arrow' : 'pen');
  const [tone, setTone] = React.useState<Tone>(variant === 'canvas' ? 'foreground' : 'danger');
  const [size, setSize] = React.useState<number>(SIZES[1]);
  const [draft, setDraftState] = React.useState<Shape | null>(null);
  const liveDraft = React.useRef<Shape | null>(null);
  const setDraft = (d: Shape | null) => {
    liveDraft.current = d;
    setDraftState(d);
  };
  const [cursor, setCursor] = React.useState<P | null>(null);
  const [typing, setTypingState] = React.useState<{ at: P; text: string } | null>(null);
  const liveTyping = React.useRef<{ at: P; text: string } | null>(null);
  const setTyping = (x: { at: P; text: string } | null) => {
    liveTyping.current = x;
    setTypingState(x);
  };
  const [aspect, setAspect] = React.useState(() => (stored.h ? W / stored.h : 4 / 3));
  const [status, setStatus] = React.useState<Status>('idle');
  const [error, setError] = React.useState<string | null>(null);
  const [note, setNote] = React.useState<string | null>(null);
  const [said, setSaid] = React.useState('');
  const svg = React.useRef<SVGSVGElement>(null);
  const board = React.useRef<HTMLDivElement>(null);
  const erasing = React.useRef<Shape[] | null>(null);
  const latest = React.useRef<Shape[]>([]);
  const H = Math.round(W / aspect);
  latest.current = shapes;
  const layerKey = layer ? JSON.stringify(record?.[layer] ?? null) : '';
  // a reloaded record replaces the drawing only while nothing is waiting to be saved
  React.useEffect(() => {
    if (status === 'dirty' || status === 'saving') return;
    const l = readLayer(layer ? record?.[layer] : undefined);
    setShapes(l.shapes);
    if (l.h) setAspect(W / l.h);
  }, [layerKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (next: Shape[]) => {
    setPast((xs) => [...xs.slice(-60), shapes]);
    setFuture([]);
    setShapes(next);
    setStatus('dirty');
  };
  const undo = () => {
    if (!past.length) return;
    setFuture((xs) => [shapes, ...xs]);
    setShapes(past[past.length - 1]);
    setPast((xs) => xs.slice(0, -1));
    setStatus('dirty');
    setSaid(t('el.sketch.didUndo'));
  };
  const redo = () => {
    if (!future.length) return;
    setPast((xs) => [...xs, shapes]);
    setShapes(future[0]);
    setFuture((xs) => xs.slice(1));
    setStatus('dirty');
    setSaid(t('el.sketch.didRedo'));
  };
  const clear = () => {
    if (!shapes.length) return;
    change([]);
    setSaid(t('el.sketch.didClear'));
  };
  const pins = shapes.filter((s): s is Extract<Shape, { kind: 'pin' }> => s.kind === 'pin');
  const pinNo = (sid: string) => pins.findIndex((p) => p.id === sid) + 1;
  const toolName = (x: Tool) => t(`el.sketch.tool.${x}` as 'el.sketch.tool.pen');

  const persist = React.useCallback(async () => {
    if (!svg.current || !entity || !record?.id) return;
    setStatus('saving');
    setError(null);
    setNote(null);
    try {
      const { file, photoLost } = await flatten(svg.current, H, groundHref);
      if (!file) throw new Error(t('el.sketch.failed'));
      const up = await api.uploadField(entity, name, file, { recordId: record.id });
      const body: Record<string, unknown> = { [name]: fileValueOf(up) };
      if (layer) body[layer] = { v: 1, w: W, h: H, shapes };
      await api.update(entity, record.id, body);
      void qc.invalidateQueries();
      setStatus('saved');
      if (photoLost) setNote(t('el.sketch.photoLost'));
    } catch (err) {
      setStatus('error');
      setError(errorMessage(err, t('el.sketch.failed')));
    }
  }, [entity, record?.id, name, layer, shapes, H, groundHref, qc]);
  React.useEffect(() => {
    if (layer || status !== 'saved') return;
    setShapes([]);
    setPast([]);
    setFuture([]);
  }, [flat?.url]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (save !== 'auto' || status !== 'dirty' || draft || typing) return;
    const timer = setTimeout(() => void persist(), 2500);
    return () => clearTimeout(timer);
  }, [save, status, draft, typing, persist]);

  if (!info || !entity) return null;
  const heading = label ?? info.label;

  // ── placing shapes (pointer and keyboard share these) ──
  const begin = (p: P) => {
    if (tool === 'pen' || tool === 'highlighter') setDraft({ id: uid(), kind: tool, tone, size, points: [p] });
    else if (tool === 'arrow' || tool === 'rect' || tool === 'ellipse') setDraft({ id: uid(), kind: tool, tone, size, a: p, b: p });
    else if (tool === 'text') {
      setTyping({ at: p, text: '' });
      requestAnimationFrame(() => document.getElementById(`${id}-text`)?.focus());
    } else if (tool === 'pin') {
      const pin: Shape = { id: uid(), kind: 'pin', tone, size, at: p, note: '' };
      change([...shapes, pin]);
      setSaid(t('el.sketch.didPin', { n: pins.length + 1 }));
      requestAnimationFrame(() => document.getElementById(`${id}-note-${pin.id}`)?.focus({ preventScroll: true }));
    } else if (tool === 'eraser') erase(p, 14);
  };
  const extend = (p: P) => {
    const d = liveDraft.current;
    if (!d) return;
    if (d.kind === 'pen' || d.kind === 'highlighter') {
      if (dist(d.points[d.points.length - 1], p) >= 1.5) setDraft({ ...d, points: [...d.points, p] });
    } else if (d.kind === 'arrow' || d.kind === 'rect' || d.kind === 'ellipse') setDraft({ ...d, b: p });
  };
  const finish = () => {
    const d = liveDraft.current;
    setDraft(null);
    if (!d) return;
    if ((d.kind === 'arrow' || d.kind === 'rect' || d.kind === 'ellipse') && dist(d.a, d.b) < 4) return;
    change([...shapes, d]);
    setSaid(t('el.sketch.didPlace', { tool: toolName(d.kind) }));
  };
  const erase = (p: P, tol: number, sweep = false) => {
    const cur = latest.current;
    const hit = [...cur].reverse().find((s) => hits(s, p, tol));
    if (!hit) return false;
    const next = cur.filter((s) => s.id !== hit.id);
    latest.current = next;
    if (sweep) {
      setShapes(next);
      setStatus('dirty');
    } else change(next);
    setSaid(t('el.sketch.didErase', { tool: toolName(hit.kind) }));
    return true;
  };
  const pointOf = (e: { clientX: number; clientY: number }): P => {
    const r = svg.current!.getBoundingClientRect();
    return [Math.max(0, Math.min(W, ((e.clientX - r.left) / r.width) * W)), Math.max(0, Math.min(H, ((e.clientY - r.top) / r.height) * H))];
  };
  const unitsPerPx = () => W / (svg.current?.getBoundingClientRect().width || W);
  const pickTool = (x: Tool) => {
    setTool(x);
    setDraft(null);
    setSaid(t('el.sketch.picked', { tool: toolName(x) }));
  };
  const commitText = () => {
    const ty = liveTyping.current;
    if (!ty) return;
    setTyping(null);
    if (ty.text.trim()) {
      change([...shapes, { id: uid(), kind: 'text', tone, size, at: ty.at, text: ty.text.trim() }]);
      setSaid(t('el.sketch.didPlace', { tool: toolName('text') }));
    }
    setTyping(null);
    board.current?.focus({ preventScroll: true });
  };

  const onKey = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || readOnly) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'z') {
      e.preventDefault();
      return e.shiftKey ? redo() : undo();
    }
    if (mod && k === 'y') {
      e.preventDefault();
      return redo();
    }
    if (!mod && !e.altKey && KEYS[k] && (KEYS[k] !== 'pin' || variant === 'markup')) {
      e.preventDefault();
      return pickTool(KEYS[k]);
    }
  };
  const onBoardKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (readOnly) return;
    const step = e.shiftKey ? 50 : 10;
    const move: Record<string, P> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const c = cursor ?? [W / 2, H / 2];
    if (move[e.key]) {
      e.preventDefault();
      const next: P = [Math.max(0, Math.min(W, c[0] + move[e.key][0])), Math.max(0, Math.min(H, c[1] + move[e.key][1]))];
      setCursor(next);
      if (liveDraft.current) extend(next);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!cursor) setCursor(c);
      if (liveDraft.current) return finish();
      begin(c);
      if (tool === 'pen' || tool === 'highlighter' || tool === 'arrow' || tool === 'rect' || tool === 'ellipse') setSaid(t('el.sketch.started', { tool: toolName(tool) }));
      return;
    }
    if (e.key === 'Escape' && draft) {
      e.preventDefault();
      setDraft(null);
      setSaid(t('el.sketch.cancelled'));
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && cursor) {
      e.preventDefault();
      if (!erase(c, 20)) setSaid(t('el.sketch.nothingHere'));
    }
  };

  const tools: Tool[] = ['pen', 'highlighter', 'arrow', 'rect', 'ellipse', 'text', 'eraser', ...(variant === 'markup' ? (['pin'] as Tool[]) : [])];
  const vertical = variant === 'canvas';
  const btn = (on: boolean) =>
    cn(
      'inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40',
      on && 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))] hover:bg-[var(--sel,var(--foreground))]',
    );
  const sep = <span aria-hidden className={cn('shrink-0 bg-border', vertical ? 'max-sm:h-6 max-sm:w-px sm:h-px sm:w-6' : 'h-6 w-px')} />;
  const toolbar = (
    <div role="toolbar" aria-label={t('el.sketch.tools')} aria-orientation={vertical ? 'vertical' : 'horizontal'} onKeyDown={onKey} {...part(EL, 'toolbar', parts, cn('flex items-center gap-1', vertical ? 'flex-wrap sm:flex-col' : 'flex-wrap'))}>
      {tools.map((x) => {
        const Icon = ICON[x];
        return (
          <button key={x} type="button" aria-pressed={tool === x} title={`${toolName(x)} (${(Object.keys(KEYS).find((k) => KEYS[k] === x) ?? '').toUpperCase()})`} onClick={() => pickTool(x)} {...part(EL, 'tool', parts, btn(tool === x), tool === x ? 'on' : undefined)}>
            <Icon className="size-4" aria-hidden />
            <span className="sr-only">{toolName(x)}</span>
          </button>
        );
      })}
      {sep}
      <div role="group" aria-label={t('el.sketch.colour')} {...part(EL, 'swatches', parts, cn('flex items-center gap-1', vertical && 'sm:flex-col'))}>
        {TONES.map((x) => (
          <button key={x} type="button" aria-pressed={tone === x} onClick={() => setTone(x)} {...part(EL, 'swatch', parts, 'inline-flex size-9 items-center justify-center rounded-lg transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', tone === x ? 'on' : undefined)}>
            <span aria-hidden className={cn('size-5 rounded-full border border-border', tone === x && 'ring-2 ring-ring ring-offset-2 ring-offset-background')} style={{ background: cssVar(x) }} />
            <span className="sr-only">{t(`el.sketch.tone.${x}` as 'el.sketch.tone.primary')}</span>
          </button>
        ))}
      </div>
      {sep}
      <div role="group" aria-label={t('el.sketch.width')} {...part(EL, 'widths', parts, cn('flex items-center gap-1', vertical && 'sm:flex-col'))}>
        {SIZES.map((x, i) => (
          <button key={x} type="button" aria-pressed={size === x} onClick={() => setSize(x)} {...part(EL, 'width', parts, btn(size === x))}>
            <span aria-hidden className="rounded-full bg-current" style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
            <span className="sr-only">{t(`el.sketch.size.${['thin', 'medium', 'thick'][i]}` as 'el.sketch.size.thin')}</span>
          </button>
        ))}
      </div>
      {sep}
      <button type="button" onClick={undo} disabled={!past.length} {...part(EL, 'undo', parts, btn(false))}>
        <Undo2 aria-hidden className="size-4" />
        <span className="sr-only">{t('el.sketch.undo')}</span>
      </button>
      <button type="button" onClick={redo} disabled={!future.length} {...part(EL, 'redo', parts, btn(false))}>
        <Redo2 aria-hidden className="size-4" />
        <span className="sr-only">{t('el.sketch.redo')}</span>
      </button>
      <button type="button" onClick={clear} disabled={!shapes.length} {...part(EL, 'clear', parts, btn(false))}>
        <Trash2 aria-hidden className="size-4" />
        <span className="sr-only">{t('el.sketch.clear')}</span>
      </button>
    </div>
  );

  const shown = draft ? [...shapes, draft] : shapes;
  const boardEl = (
    <div
      ref={board}
      tabIndex={readOnly ? undefined : 0}
      role={readOnly ? 'img' : 'application'}
      aria-roledescription={readOnly ? undefined : t('el.sketch.role')}
      aria-label={t('el.sketch.boardLabel', { label: heading })}
      aria-describedby={readOnly ? undefined : `${id}-keys`}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        onKey(e);
        if (!e.defaultPrevented) onBoardKey(e);
      }}
      onFocus={(e) => e.target === e.currentTarget && !cursor && e.currentTarget.matches(':focus-visible') && setCursor([W / 2, H / 2])}
      onBlur={(e) => e.target === e.currentTarget && setCursor(null)}
      {...part(
        EL,
        'board',
        parts,
        cn(
          'relative w-full touch-none select-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring',
          variant === 'canvas' && 'rounded-lg border border-border bg-card bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] [background-size:20px_20px]',
          variant === 'annotate' && 'rounded-lg bg-muted',
          variant === 'markup' && 'bg-muted',
          !readOnly && (tool === 'eraser' ? 'cursor-cell' : tool === 'text' ? 'cursor-text' : 'cursor-crosshair'),
        ),
        draft ? 'drawing' : undefined,
      )}
      style={{ aspectRatio: `${W} / ${H}` }}
    >
      {groundHref ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={groundHref}
          alt=""
          draggable={false}
          onLoad={(e) => {
            const im = e.currentTarget;
            if (im.naturalWidth && im.naturalHeight && !(layer && stored.h)) setAspect(im.naturalWidth / im.naturalHeight);
          }}
          {...part(EL, 'photo', parts, 'pointer-events-none absolute inset-0 size-full object-cover')}
        />
      ) : null}
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        aria-hidden
        {...part(EL, 'layer', parts, 'absolute inset-0 size-full')}
        onPointerDown={(e) => {
          if (readOnly || (e.pointerType === 'mouse' && e.button !== 0)) return;
          e.preventDefault();
          board.current?.focus({ preventScroll: true });
          setCursor(null);
          if (liveTyping.current) return commitText();
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = pointOf(e);
          if (tool === 'eraser') {
            // one sweep is one undo step
            erasing.current = shapes;
            erase(p, 10 * unitsPerPx(), true);
            return;
          }
          begin(p);
        }}
        onPointerMove={(e) => {
          if (readOnly) return;
          if (tool === 'eraser') {
            if (erasing.current && e.buttons) erase(pointOf(e), 10 * unitsPerPx(), true);
            return;
          }
          if (!liveDraft.current) return;
          const evs = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
          for (const ev of evs.length ? evs : [e.nativeEvent]) extend(pointOf(ev));
        }}
        onPointerUp={() => {
          const before = erasing.current;
          erasing.current = null;
          if (before && before !== latest.current) {
            setPast((xs) => [...xs.slice(-60), before]);
            setFuture([]);
          }
          if (liveDraft.current) finish();
        }}
        onPointerCancel={() => {
          erasing.current = null;
          setDraft(null);
        }}
      >
        {shown.map((s) => (
          <g key={s.id} data-shape={s.id}>
            <ShapeSvg s={s} n={s.kind === 'pin' ? pinNo(s.id) || pins.length + 1 : undefined} />
          </g>
        ))}
        {cursor && !readOnly ? (
          <g data-ui="cursor" style={{ stroke: cssVar('foreground') }} strokeWidth={2}>
            <circle cx={cursor[0]} cy={cursor[1]} r={10} fill="none" />
            <path d={`M${cursor[0] - 18},${cursor[1]} H${cursor[0] - 6} M${cursor[0] + 6},${cursor[1]} H${cursor[0] + 18} M${cursor[0]},${cursor[1] - 18} V${cursor[1] - 6} M${cursor[0]},${cursor[1] + 6} V${cursor[1] + 18}`} />
          </g>
        ) : null}
      </svg>
      {typing ? (
        <input
          id={`${id}-text`}
          value={typing.text}
          aria-label={t('el.sketch.textLabel')}
          onChange={(e) => setTyping({ ...typing, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitText();
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              setTyping(null);
              board.current?.focus({ preventScroll: true });
            }
          }}
          onBlur={commitText}
          {...part(EL, 'text', parts, 'absolute z-10 h-8 w-48 max-w-[60%] -translate-y-full rounded-md border border-ring bg-background px-2 text-sm font-semibold text-foreground shadow-md outline-none')}
          style={{ left: `${(typing.at[0] / W) * 100}%`, top: `${(typing.at[1] / H) * 100}%` }}
        />
      ) : null}
      {!shapes.length && !draft && !groundHref && !readOnly ? (
        <span aria-hidden {...part(EL, 'empty', parts, 'pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground')}>
          {t('el.sketch.emptyBoard')}
        </span>
      ) : null}
    </div>
  );

  const statusLine = (
    <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
      <p role="status" aria-live="polite" {...part(EL, 'status', parts, cn('inline-flex items-center gap-1.5 text-xs', status === 'error' ? 'text-danger' : 'text-muted-foreground'), status)}>
        {status === 'saving' ? <Loader2 aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" /> : status === 'saved' ? <Check aria-hidden className="size-3.5 text-success" /> : null}
        {status === 'saving' ? t('el.sketch.saving') : status === 'saved' ? (note ?? t('el.sketch.saved')) : status === 'error' ? error : status === 'dirty' ? t('el.sketch.unsaved') : tn('el.sketch.count', shapes.length)}
      </p>
      {save === 'button' || status === 'error' ? (
        <button type="button" onClick={() => void persist()} disabled={status === 'saving' || status === 'idle' || status === 'saved' || !record?.id} {...part(EL, 'save', parts, 'ds-shape inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50')}>
          {status === 'saving' ? <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> : <Check aria-hidden className="size-4" />}
          {status === 'error' ? t('el.sketch.retry') : t('el.sketch.save')}
        </button>
      ) : null}
    </div>
  );
  const keysHelp = (
    <>
      <span id={`${id}-keys`} className="sr-only">
        {t('el.sketch.keys')}
      </span>
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
    </>
  );
  const title = (
    <div className="grid gap-0.5">
      <span {...part(EL, 'label', parts, 'ds-label text-sm font-medium text-foreground')}>{heading}</span>
      {hint ? <span {...part(EL, 'hint', parts, 'text-xs text-muted-foreground')}>{hint}</span> : null}
    </div>
  );

  if (readOnly) {
    const img = flat ? fileHref(flat, 1600) : null;
    return (
      <figure data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-2', className), 'readonly')} data-studio={studio}>
        <figcaption>{title}</figcaption>
        {layer && stored.shapes.length ? boardEl : img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={t('el.sketch.imageAlt', { label: heading })} {...part(EL, 'photo', parts, 'w-full rounded-lg border border-border bg-card object-contain')} />
        ) : (
          <p {...part(EL, 'empty', parts, 'rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground')}>{t('el.sketch.nothing')}</p>
        )}
      </figure>
    );
  }

  if (variant === 'annotate')
    return (
      <div role="group" aria-label={heading} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-2', className), status)} data-studio={studio}>
        {title}
        <div className="relative">
          {boardEl}
          <div {...part(EL, 'dock', parts, 'z-10 mt-2 rounded-2xl border border-border bg-background/95 p-1 shadow-lg backdrop-blur sm:absolute sm:inset-x-3 sm:bottom-3 sm:mx-auto sm:mt-0 sm:w-fit sm:rounded-full sm:px-2')}>{toolbar}</div>
        </div>
        {statusLine}
        {keysHelp}
      </div>
    );
  if (variant === 'markup')
    return (
      <div role="group" aria-label={heading} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-2', className), status)} data-studio={studio}>
        {title}
        <div {...part(EL, 'frame', parts, 'overflow-hidden rounded-lg border border-border bg-card')}>
          <div className="border-b border-border bg-muted/40 p-1.5">{toolbar}</div>
          <div className="grid lg:grid-cols-[minmax(0,1fr)_18rem]">
            {boardEl}
            <aside aria-label={t('el.sketch.pins')} {...part(EL, 'pins', parts, 'grid content-start gap-2 border-t border-border p-3 lg:max-h-[36rem] lg:overflow-y-auto lg:border-s lg:border-t-0')}>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tn('el.sketch.pinCount', pins.length)}</h4>
              {pins.length ? (
                <ol className="grid gap-2">
                  {pins.map((p, i) => (
                    <li key={p.id} {...part(EL, 'pin', parts, 'grid grid-cols-[auto_1fr_auto] items-start gap-2')}>
                      <span aria-hidden className="mt-1 flex size-6 items-center justify-center rounded-full text-xs font-bold" style={{ background: cssVar(p.tone), color: cssVar(p.tone === 'primary' ? 'primary-foreground' : 'background') }}>
                        {i + 1}
                      </span>
                      <textarea
                        id={`${id}-note-${p.id}`}
                        rows={2}
                        value={p.note}
                        aria-label={t('el.sketch.noteLabel', { n: i + 1 })}
                        placeholder={t('el.sketch.notePlaceholder')}
                        onChange={(e) => {
                          const v = e.target.value;
                          setShapes((xs) => xs.map((s) => (s.id === p.id && s.kind === 'pin' ? { ...s, note: v } : s)));
                          setStatus('dirty');
                        }}
                        {...part(EL, 'note', parts, 'min-h-14 w-full resize-y rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40')}
                      />
                      <button type="button" onClick={() => change(shapes.filter((s) => s.id !== p.id))} className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <X aria-hidden className="size-4" />
                        <span className="sr-only">{t('el.sketch.removePin', { n: i + 1 })}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">{t('el.sketch.noPins')}</p>
              )}
            </aside>
          </div>
        </div>
        {statusLine}
        {keysHelp}
      </div>
    );
  return (
    <div role="group" aria-label={heading} data-variant={variant} {...part(EL, 'root', parts, cn('grid gap-2', className), status)} data-studio={studio}>
      {title}
      <div className="grid items-start gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
        <div {...part(EL, 'rail', parts, 'rounded-lg border border-border bg-card p-1 sm:sticky sm:top-20')}>{toolbar}</div>
        <div className="grid gap-2">
          {boardEl}
          {statusLine}
        </div>
      </div>
      {keysHelp}
    </div>
  );
}
