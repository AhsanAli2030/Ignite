'use client';

/**
 * Kit element `signaturePad`: a signature drawn with a finger, a mouse or a pen and kept on a record's signature (or
 * image) field. Its own canvas, no library: pointer events (coalesced, so fast strokes stay smooth), quadratic
 * smoothing through the midpoints, a line that thins as the pen speeds up and follows a stylus's pressure. Undo the
 * last stroke, clear, or type the name instead (the keyboard path: it is set in a handwriting face on the same pad).
 * Kept as a trimmed PNG on a transparent ground, the ink in the theme's foreground colour, uploaded to the field and
 * saved on the record; afterwards the signature shows with when it was signed, and "Sign again".
 *
 * Variants (structure, not colour): `line` (no frame: a baseline with an ×, the tools beside the label, compact),
 * `box` (a framed pad with a toolbar strip under it), `sheet` (a tile that opens a full-width pad in a bottom sheet,
 * good on phones). `SignaturePadInput` is the same pad as a form control for a signature field.
 */
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Keyboard, Loader2, PenLine, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { api, errorMessage } from './api';
import type { KindControlProps, KindInfo } from './controls';
import { part, type ElBase } from './el-kit';
import { formatDateTime } from './format';
import { asFile, fileHref, type FileValue } from './kinds';
import { t } from './text';

const EL = 'signaturePad';
/**
 * A kept signature is ink on a clear ground, in the colour of the theme it was signed in; shown in another (dark after
 * light), that ink could vanish. These filters turn any ink black, then white in dark mode, so it always reads.
 */
const INK = '[filter:brightness(0)] dark:[filter:brightness(0)_invert(1)]';

// ── ink: shared with the sketch element ────────────────────────────────────────────────────────────

/** A point of a stroke: x and the line's width as a share of the pad's width, y as a share of its height. */
export interface InkPoint {
  x: number;
  y: number;
  w: number;
}

/** The colour a token class gives text here (`text-foreground`, `text-primary`): canvas drawing reads the theme this way. */
export function tokenColour(host: Element | null | undefined, cls: string, fallback = 'currentColor'): string {
  if (!host || typeof document === 'undefined') return fallback;
  const probe = document.createElement('span');
  probe.className = cls;
  probe.style.display = 'none';
  host.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c || fallback;
}

/** Calls `fn` when the theme may have changed (a class or attribute on <html>, the system's light or dark). */
export function useThemeChange(fn: () => void) {
  const latest = React.useRef(fn);
  latest.current = fn;
  React.useEffect(() => {
    const run = () => latest.current();
    const mo = new MutationObserver(run);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', run);
    return () => {
      mo.disconnect();
      mq.removeEventListener('change', run);
    };
  }, []);
}

/** Strokes on a 2D canvas: each a run of quadratic curves through the midpoints of its points, its width following them. */
export function drawInk(ctx: CanvasRenderingContext2D, strokes: readonly (readonly InkPoint[])[], W: number, H: number, colour: string) {
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) {
    if (!s.length) continue;
    const P = s.map((p) => ({ x: p.x * W, y: p.y * H, w: Math.max(0.6, p.w * W) }));
    if (P.length === 1) {
      ctx.beginPath();
      ctx.arc(P[0].x, P[0].y, P[0].w / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    let from = { x: P[0].x, y: P[0].y };
    for (let i = 1; i < P.length - 1; i++) {
      const to = { x: (P[i].x + P[i + 1].x) / 2, y: (P[i].y + P[i + 1].y) / 2 };
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(P[i].x, P[i].y, to.x, to.y);
      ctx.lineWidth = (P[i - 1].w + P[i].w) / 2;
      ctx.stroke();
      from = to;
    }
    const last = P[P.length - 1];
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(last.x, last.y);
    ctx.lineWidth = last.w;
    ctx.stroke();
  }
}

/** A canvas as a PNG file. */
export function canvasFile(c: HTMLCanvasElement, name: string): Promise<File | null> {
  return new Promise((resolve) => {
    try {
      c.toBlob((b) => resolve(b ? new File([b], name, { type: 'image/png' }) : null), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

/** An uploaded file as a field's value. */
export const fileValueOf = (up: { id: string; name: string; size: number; mime: string; kind: string; url: string; width?: number; height?: number }): FileValue =>
  ({ id: up.id, name: up.name, size: up.size, mime: up.mime, kind: up.kind, url: up.url, ...(up.width ? { width: up.width, height: up.height } : {}) }) as FileValue;

// a handwriting face the device already has (no font is downloaded); the generic `cursive` last
const SCRIPT = '"Segoe Script", "Snell Roundhand", "Brush Script MT", "Lucida Handwriting", "Apple Chancery", cursive';

/** The typed name in the handwriting face, sized to fit the pad, sitting on its line; returns the box it covers. */
function drawTyped(ctx: CanvasRenderingContext2D, text: string, W: number, H: number, colour: string, baseline: number) {
  let size = Math.min(H * 0.46, 72);
  ctx.font = `${size}px ${SCRIPT}`;
  while (size > 12 && ctx.measureText(text).width > W * 0.86) {
    size -= 2;
    ctx.font = `${size}px ${SCRIPT}`;
  }
  const m = ctx.measureText(text);
  const x = W * 0.07;
  const y = H * baseline;
  ctx.fillStyle = colour;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
  return { x0: x - 2, y0: y - (m.actualBoundingBoxAscent || size * 0.8), x1: x + m.width + 2, y1: y + (m.actualBoundingBoxDescent || size * 0.3) };
}

// ── the pad ─────────────────────────────────────────────────────────────────────────────────────────

export interface PadHandle {
  /** the signature as a trimmed PNG (null when the pad is empty) */
  file(): Promise<File | null>;
  clear(): void;
}

type Layout = 'line' | 'box' | 'sheet';

/**
 * The drawing surface and its tools. `onChange(empty)` after every stroke, undo, clear or typed letter; `onIdle` a
 * moment after the person stops (auto saving listens to it).
 */
function Pad({
  layout,
  label,
  disabled,
  handle,
  onChange,
  onIdle,
  idleMs = 1800,
  parts,
  footer,
  className,
}: {
  layout: Layout;
  label: string;
  disabled?: boolean;
  handle: React.RefObject<PadHandle | null>;
  onChange?: (empty: boolean) => void;
  onIdle?: () => void;
  idleMs?: number;
  parts?: Record<string, string>;
  footer?: React.ReactNode;
  className?: string;
}) {
  const id = React.useId();
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const [strokes, setStrokes] = React.useState<InkPoint[][]>([]);
  const [mode, setMode] = React.useState<'draw' | 'type'>('draw');
  const [typed, setTyped] = React.useState('');
  const live = React.useRef<InkPoint[] | null>(null);
  const last = React.useRef<{ x: number; y: number; t: number; w: number } | null>(null);
  const frame = React.useRef(0);
  const size = React.useRef({ w: 0, h: 0 });
  const idle = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const state = React.useRef({ strokes, mode, typed });
  state.current = { strokes, mode, typed };
  const baseline = layout === 'box' ? 0.62 : 0.7;
  const empty = mode === 'type' ? !typed.trim() : !strokes.length;

  const paint = React.useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const { w, h } = size.current;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const ink = tokenColour(c, 'text-foreground');
    const s = state.current;
    if (s.mode === 'type') {
      if (s.typed.trim()) drawTyped(ctx, s.typed.trim(), w, h, ink, baseline);
    } else drawInk(ctx, live.current ? [...s.strokes, live.current] : s.strokes, w, h, ink);
  }, [baseline]);
  const schedule = React.useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(paint);
  }, [paint]);
  React.useEffect(() => schedule(), [strokes, mode, typed, schedule]);
  useThemeChange(schedule);
  // the canvas follows its box (and the screen's density)
  React.useEffect(() => {
    const el = box.current;
    const c = canvas.current;
    if (!el || !c) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      size.current = { w: r.width, h: r.height };
      c.width = Math.max(1, Math.round(r.width * dpr));
      c.height = Math.max(1, Math.round(r.height * dpr));
      paint();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, [paint]);
  React.useEffect(() => () => void (idle.current && clearTimeout(idle.current)), []);

  const changed = (isEmpty: boolean) => {
    onChange?.(isEmpty);
    if (idle.current) clearTimeout(idle.current);
    if (!isEmpty && onIdle) idle.current = setTimeout(onIdle, idleMs);
  };

  const add = (e: { clientX: number; clientY: number; timeStamp: number; pressure: number; pointerType: string }) => {
    const c = canvas.current;
    if (!c || !live.current) return;
    const r = c.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const base = Math.max(1.8, Math.min(3.6, r.width / 230));
    const prev = last.current;
    let w: number;
    if (e.pointerType === 'pen' && e.pressure > 0) w = base * (0.35 + e.pressure * 1.3);
    else if (!prev) w = base;
    else {
      const dist = Math.hypot(x - prev.x, y - prev.y);
      if (dist < 0.8) return;
      const v = dist / Math.max(1, e.timeStamp - prev.t);
      const target = base * Math.min(1.45, Math.max(0.5, 1.45 - v * 0.55));
      w = prev.w * 0.65 + target * 0.35;
    }
    if (prev && e.pointerType === 'pen' && Math.hypot(x - prev.x, y - prev.y) < 0.6) return;
    last.current = { x, y, t: e.timeStamp, w };
    live.current.push({ x: x / r.width, y: y / r.height, w: w / r.width });
  };
  const end = () => {
    const s = live.current;
    live.current = null;
    last.current = null;
    if (s?.length) {
      setStrokes((xs) => [...xs, s]);
      changed(false);
    }
  };
  const drawing = mode === 'draw' && !disabled;
  const handlers = drawing
    ? {
        onPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          live.current = [];
          last.current = null;
          add(e.nativeEvent);
          if (idle.current) clearTimeout(idle.current);
          schedule();
        },
        onPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => {
          if (!live.current) return;
          const evs = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
          for (const ev of evs.length ? evs : [e.nativeEvent]) add(ev);
          schedule();
        },
        onPointerUp: end,
        onPointerCancel: end,
        onLostPointerCapture: end,
      }
    : {};

  const undo = () => {
    if (mode === 'type') {
      setTyped('');
      return changed(true);
    }
    const next = strokes.slice(0, -1);
    setStrokes(next);
    changed(!next.length);
  };
  const clear = () => {
    setStrokes([]);
    setTyped('');
    changed(true);
  };
  React.useImperativeHandle(handle, () => ({
    clear,
    async file() {
      const s = state.current;
      const { w: W, h: H } = size.current;
      const c = canvas.current;
      if (!c || !W || !H) return null;
      const ink = tokenColour(c, 'text-foreground');
      // the box the ink covers, so the image is trimmed to the signature
      let b: { x0: number; y0: number; x1: number; y1: number };
      const probe = document.createElement('canvas').getContext('2d');
      if (!probe) return null;
      if (s.mode === 'type') {
        if (!s.typed.trim()) return null;
        b = drawTyped(probe, s.typed.trim(), W, H, ink, baseline);
      } else {
        if (!s.strokes.length) return null;
        b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
        for (const st of s.strokes)
          for (const p of st) {
            const r = (p.w * W) / 2 + 1;
            b = { x0: Math.min(b.x0, p.x * W - r), y0: Math.min(b.y0, p.y * H - r), x1: Math.max(b.x1, p.x * W + r), y1: Math.max(b.y1, p.y * H + r) };
          }
      }
      const padPx = 6;
      const scale = 2;
      const x0 = Math.max(0, b.x0 - padPx);
      const y0 = Math.max(0, b.y0 - padPx);
      const bw = Math.max(1, Math.min(W, b.x1 + padPx) - x0);
      const bh = Math.max(1, Math.min(H, b.y1 + padPx) - y0);
      const out = document.createElement('canvas');
      out.width = Math.ceil(bw * scale);
      out.height = Math.ceil(bh * scale);
      const ctx = out.getContext('2d');
      if (!ctx) return null;
      ctx.scale(scale, scale);
      ctx.translate(-x0, -y0);
      if (s.mode === 'type') drawTyped(ctx, s.typed.trim(), W, H, ink, baseline);
      else drawInk(ctx, s.strokes, W, H, ink);
      return canvasFile(out, 'signature.png');
    },
  }));

  const tool = 'inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40';
  const tools = (
    <div role="toolbar" aria-label={t('el.signaturePad.tools')} aria-controls={`${id}-pad`} {...part(EL, 'toolbar', parts, cn('flex flex-wrap items-center gap-1', layout === 'line' && 'gap-0.5'))}>
      <button type="button" onClick={undo} disabled={disabled || empty} {...part(EL, 'undo', parts, tool)}>
        <Undo2 aria-hidden className="size-4" />
        <span className={cn(layout === 'line' && 'sr-only')}>{t('el.signaturePad.undo')}</span>
      </button>
      <button type="button" onClick={clear} disabled={disabled || empty} {...part(EL, 'clear', parts, tool)}>
        <Trash2 aria-hidden className="size-4" />
        <span className={cn(layout === 'line' && 'sr-only')}>{t('el.signaturePad.clear')}</span>
      </button>
      <button
        type="button"
        aria-pressed={mode === 'type'}
        disabled={disabled}
        onClick={() => {
          const next = mode === 'type' ? 'draw' : 'type';
          setMode(next);
          changed(next === 'type' ? !typed.trim() : !strokes.length);
          if (next === 'type') requestAnimationFrame(() => document.getElementById(`${id}-typed`)?.focus());
        }}
        {...part(EL, 'mode', parts, cn(tool, 'aria-pressed:bg-muted'))}
      >
        {mode === 'type' ? <PenLine aria-hidden className="size-4" /> : <Keyboard aria-hidden className="size-4" />}
        <span className={cn(layout === 'line' && 'max-sm:sr-only')}>{mode === 'type' ? t('el.signaturePad.drawInstead') : t('el.signaturePad.typeInstead')}</span>
      </button>
    </div>
  );
  const typedRow =
    mode === 'type' ? (
      <div {...part(EL, 'typed', parts, 'grid gap-1')}>
        <label htmlFor={`${id}-typed`} className="text-xs font-medium text-muted-foreground">
          {t('el.signaturePad.typeLabel')}
        </label>
        <input
          id={`${id}-typed`}
          value={typed}
          disabled={disabled}
          autoComplete="name"
          onChange={(e) => {
            setTyped(e.target.value);
            changed(!e.target.value.trim());
          }}
          className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
        />
      </div>
    ) : null;
  const surface = (
    <div
      ref={box}
      {...part(
        EL,
        'pad',
        parts,
        cn(
          'relative w-full select-none overflow-hidden',
          layout === 'line' && 'h-32',
          layout === 'box' && 'h-48 bg-card sm:h-56',
          layout === 'sheet' && 'min-h-56 flex-1 rounded-lg border border-border bg-card',
          drawing ? 'cursor-crosshair' : '',
          disabled && 'opacity-60',
        ),
        empty ? 'empty' : 'inked',
      )}
    >
      <canvas
        ref={canvas}
        id={`${id}-pad`}
        role="img"
        aria-label={empty ? t('el.signaturePad.padEmpty', { label }) : t('el.signaturePad.padInked', { label })}
        aria-describedby={`${id}-how`}
        className="absolute inset-0 size-full touch-none text-foreground"
        {...handlers}
      />
      <span id={`${id}-how`} className="sr-only">
        {t('el.signaturePad.how')}
      </span>
      {layout !== 'box' ? (
        <span aria-hidden {...part(EL, 'baseline', parts, 'pointer-events-none absolute inset-x-4 flex items-end gap-2 border-b border-foreground/35 pb-1 text-muted-foreground')} style={{ top: `calc(${baseline * 100}% - 1.75rem)`, height: '1.75rem' }}>
          <span className="text-lg leading-none">×</span>
        </span>
      ) : null}
      {empty ? (
        <span aria-hidden {...part(EL, 'placeholder', parts, cn('pointer-events-none absolute flex items-center gap-2 text-sm text-muted-foreground', layout === 'box' ? 'inset-0 justify-center' : 'end-4 top-3'))}>
          {layout === 'box' ? <PenLine className="size-4" /> : null}
          {mode === 'type' ? t('el.signaturePad.typeHint') : layout === 'box' ? t('el.signaturePad.signHere') : t('el.signaturePad.signAbove')}
        </span>
      ) : null}
    </div>
  );
  if (layout === 'line')
    return (
      <div className={cn('grid gap-1.5', className)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span {...part(EL, 'label', parts, 'ds-label text-sm font-medium text-foreground')}>{label}</span>
          {tools}
        </div>
        {surface}
        {typedRow}
        {footer}
      </div>
    );
  if (layout === 'box')
    return (
      <div className={cn('grid gap-2', className)}>
        <div {...part(EL, 'frame', parts, 'overflow-hidden rounded-lg border border-border bg-card shadow-xs')}>
          {surface}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-2 py-1.5">
            {tools}
            {footer}
          </div>
        </div>
        {typedRow}
      </div>
    );
  return (
    <div className={cn('flex min-h-0 flex-1 flex-col gap-3', className)}>
      {surface}
      {typedRow}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {tools}
        {footer}
      </div>
    </div>
  );
}

// ── what a kept signature looks like ───────────────────────────────────────────────────────────────

function Signed({ file, label, when, onAgain, parts, compact }: { file: FileValue; label: string; when?: string; onAgain?: () => void; parts?: Record<string, string>; compact?: boolean }) {
  const href = fileHref(file, 640);
  return (
    <figure {...part(EL, 'signed', parts, cn('grid gap-2', compact ? '' : 'rounded-lg border border-border bg-card p-3'), 'signed')}>
      <div className={cn('flex min-h-20 items-center justify-center rounded-md', compact ? 'border-b border-foreground/35 pb-1' : 'bg-muted/30 p-2')}>
        {href ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={href} alt={t('el.signaturePad.imageAlt', { label })} {...part(EL, 'image', parts, cn('max-h-28 w-auto max-w-full object-contain', INK))} />
        ) : null}
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span {...part(EL, 'when', parts, 'inline-flex items-center gap-1.5 text-xs text-muted-foreground')}>
          <Check aria-hidden className="size-3.5 text-success" />
          {when ? t('el.signaturePad.signedAt', { when }) : t('el.signaturePad.signed')}
        </span>
        {onAgain ? (
          <button type="button" onClick={onAgain} {...part(EL, 'again', parts, 'inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
            <RotateCcw aria-hidden className="size-3.5" />
            {t('el.signaturePad.again')}
          </button>
        ) : null}
      </figcaption>
    </figure>
  );
}

type Status = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

function StatusLine({ id, status, error, parts, onRetry }: { id: string; status: Status; error?: string | null; parts?: Record<string, string>; onRetry?: () => void }) {
  return (
    <p id={id} role="status" aria-live="polite" {...part(EL, 'status', parts, cn('inline-flex min-h-5 items-center gap-1.5 text-xs', status === 'error' ? 'text-danger' : 'text-muted-foreground'), status)}>
      {status === 'saving' ? <Loader2 aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" /> : status === 'saved' ? <Check aria-hidden className="size-3.5 text-success" /> : null}
      {status === 'saving' ? t('el.signaturePad.saving') : status === 'saved' ? t('el.signaturePad.saved') : status === 'error' ? (error ?? t('el.signaturePad.failed')) : ''}
      {status === 'error' && onRetry ? (
        <button type="button" onClick={onRetry} className="ms-1 font-medium text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {t('el.signaturePad.retry')}
        </button>
      ) : null}
    </p>
  );
}

/**
 * The pad, the kept signature and the status, whichever way the file is kept (`keep` uploads it and returns its
 * value). Shared by the element (it also saves the record) and the form control (it hands the value to the form).
 */
function SignatureCore({
  value,
  keep,
  label,
  hint,
  readOnly,
  disabled,
  save,
  variant,
  signedAt,
  studio,
  parts,
  className,
  describedBy,
  invalid,
  controlId,
  bare,
}: {
  bare?: boolean;
  value: FileValue | null;
  keep: (file: File) => Promise<void>;
  label: string;
  hint?: string;
  readOnly?: boolean;
  disabled?: boolean;
  save: 'auto' | 'button';
  variant: Layout;
  signedAt?: string;
  studio?: string;
  parts?: Record<string, string>;
  className?: string;
  describedBy?: string;
  invalid?: boolean;
  controlId?: string;
}) {
  const id = React.useId();
  const pad = React.useRef<PadHandle | null>(null);
  const [editing, setEditing] = React.useState(!value);
  const [status, setStatus] = React.useState<Status>('idle');
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  const [empty, setEmpty] = React.useState(true);
  const hadValue = React.useRef(!!value);
  // a record that loads later (or is replaced) shows its signature
  React.useEffect(() => {
    if (status === 'idle' && !!value !== hadValue.current) setEditing(!value);
    hadValue.current = !!value;
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = async (after?: () => void) => {
    const file = await pad.current?.file();
    if (!file) return;
    setStatus('saving');
    setError(null);
    try {
      await keep(file);
      setStatus('saved');
      after?.();
    } catch (err) {
      setStatus('error');
      setError(errorMessage(err, t('el.signaturePad.failed')));
    }
  };
  const statusId = `${id}-status`;
  const hintId = hint ? `${id}-hint` : undefined;
  const root = (children: React.ReactNode, state: string) => (
    <div
      role="group"
      id={controlId}
      aria-labelledby={bare && controlId ? `${controlId}-label` : `${id}-label`}
      aria-describedby={cn(hintId, statusId, describedBy) || undefined}
      aria-invalid={invalid || undefined}
      data-variant={variant}
      {...part(EL, 'root', parts, cn('grid w-full gap-2', className), state)}
      data-studio={studio}
    >
      {bare ? null : variant !== 'line' || !editing || readOnly ? (
        <span id={`${id}-label`} {...part(EL, 'label', parts, 'ds-label text-sm font-medium text-foreground')}>
          {label}
        </span>
      ) : (
        <span id={`${id}-label`} className="sr-only">
          {label}
        </span>
      )}
      {children}
      {hint ? (
        <p id={hintId} {...part(EL, 'hint', parts, 'text-xs text-muted-foreground')}>
          {hint}
        </p>
      ) : null}
    </div>
  );
  if (readOnly)
    return root(
      value ? (
        <Signed file={value} label={label} when={signedAt} parts={parts} compact={variant === 'line'} />
      ) : (
        <p {...part(EL, 'empty', parts, 'rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground')}>{t('el.signaturePad.notSigned')}</p>
      ),
      'readonly',
    );
  const again = disabled ? undefined : () => (variant === 'sheet' ? setOpen(true) : (setEditing(true), setStatus('idle')));
  const saveButton = (onClick: () => void, words: string) => (
    <button type="button" onClick={onClick} disabled={disabled || empty || status === 'saving'} {...part(EL, 'save', parts, 'ds-shape inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50')}>
      {status === 'saving' ? <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> : <Check aria-hidden className="size-4" />}
      {words}
    </button>
  );
  if (variant === 'sheet') {
    return root(
      <>
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          {...part(EL, 'trigger', parts, cn('group flex min-h-28 w-full items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-card px-4 py-3 text-sm font-medium text-foreground transition hover:border-foreground/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60', value && 'border-solid'))}
        >
          {value && fileHref(value, 640) ? (
            <span className="grid w-full justify-items-center gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fileHref(value, 640)!} alt={t('el.signaturePad.imageAlt', { label })} {...part(EL, 'image', parts, cn('max-h-20 w-auto max-w-full object-contain', INK))} />
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Check aria-hidden className="size-3.5 text-success" />
                {signedAt ? t('el.signaturePad.signedAt', { when: signedAt }) : t('el.signaturePad.signed')}
                <span aria-hidden>·</span>
                {t('el.signaturePad.again')}
              </span>
            </span>
          ) : (
            <>
              <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <PenLine className="size-5" />
              </span>
              {t('el.signaturePad.tapToSign')}
            </>
          )}
        </button>
        <StatusLine id={statusId} status={status} error={error} parts={parts} onRetry={() => setOpen(true)} />
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="bottom" className="flex h-[88svh] max-h-[48rem] flex-col gap-3 rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8">
            <div className="grid gap-1 pe-8">
              <SheetTitle className="text-base font-semibold text-foreground">{label}</SheetTitle>
              <SheetDescription className="text-sm text-muted-foreground">{t('el.signaturePad.sheetHelp')}</SheetDescription>
            </div>
            <Pad
              layout="sheet"
              label={label}
              handle={pad}
              disabled={status === 'saving'}
              onChange={(e) => setEmpty(e)}
              parts={parts}
              footer={
                <div className="ms-auto flex items-center gap-2">
                  <button type="button" onClick={() => setOpen(false)} className="inline-flex h-10 items-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {t('el.signaturePad.cancel')}
                  </button>
                  {saveButton(() => void commit(() => setOpen(false)), t('el.signaturePad.use'))}
                </div>
              }
            />
          </SheetContent>
        </Sheet>
      </>,
      value ? 'signed' : 'empty',
    );
  }
  if (!editing && value) return root(<Signed file={value} label={label} when={signedAt} onAgain={again} parts={parts} compact={variant === 'line'} />, 'signed');
  const footer = (
    <div className={cn('flex flex-wrap items-center gap-2', variant === 'box' ? 'ms-auto' : 'justify-between')}>
      <StatusLine id={statusId} status={status === 'idle' && !empty && save === 'button' ? 'dirty' : status} error={error} parts={parts} onRetry={() => void commit()} />
      {save === 'button' ? saveButton(() => void commit(() => setEditing(false)), t('el.signaturePad.save')) : null}
    </div>
  );
  return root(
    <Pad
      layout={variant}
      label={label}
      handle={pad}
      disabled={disabled || status === 'saving'}
      onChange={(e) => {
        setEmpty(e);
        if (status === 'saved' || status === 'error') setStatus('idle');
      }}
      onIdle={save === 'auto' ? () => void commit() : undefined}
      parts={parts}
      footer={footer}
    />,
    status === 'saving' ? 'saving' : empty ? 'empty' : 'inked',
  );
}

// ── the element: a record's signature field ────────────────────────────────────────────────────────

export function ElSignaturePad({
  record,
  entity,
  info,
  label,
  hint,
  readOnly,
  save = 'auto',
  variant = 'box',
  studio,
  parts,
  className,
}: ElBase & { record?: any; entity?: string; field?: string; info?: KindInfo; label?: string; hint?: string; readOnly?: boolean; save?: 'auto' | 'button' }) {
  const qc = useQueryClient();
  const name = info?.name ?? '';
  const [value, setValue] = React.useState<FileValue | null>(() => asFile(record?.[name]));
  const [signedAt, setSignedAt] = React.useState<string | undefined>(undefined);
  React.useEffect(() => setValue(asFile(record?.[name])), [record, name]);
  if (!info || !entity) return null;
  const heading = label ?? info.label;
  const keep = async (file: File) => {
    const up = await api.uploadField(entity, name, file, { recordId: record?.id });
    const next = fileValueOf(up);
    if (record?.id) {
      const saved = await api.update(entity, record.id, { [name]: next });
      setValue(asFile(saved?.[name]) ?? next);
      void qc.invalidateQueries();
    } else setValue(next);
    setSignedAt(formatDateTime(new Date()));
  };
  const stamped = signedAt ?? (record?.signedAt ? formatDateTime(record.signedAt) : undefined);
  return <SignatureCore value={value} keep={keep} label={heading} hint={hint} readOnly={readOnly} save={save} variant={(['line', 'box', 'sheet'].includes(variant) ? variant : 'box') as Layout} signedAt={stamped} studio={studio} parts={parts} className={className} />;
}

/** A form's control for a signature field: the framed pad; the drawing is uploaded when the person stops, the form keeps the file. */
export function SignaturePadInput(p: KindControlProps) {
  const value = asFile(p.value);
  const latest = React.useRef(p.onChange);
  latest.current = p.onChange;
  const keep = async (file: File) => {
    const up = await api.uploadField(p.info.entity ?? '', p.info.name, file, { recordId: p.info.recordId });
    latest.current(fileValueOf(up));
  };
  return <SignatureCore value={value} keep={keep} label={p.info.label} disabled={p.disabled} save="auto" variant="box" describedBy={p.describedBy} invalid={p.invalid} controlId={p.id} bare />;
}
