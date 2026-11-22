'use client';

/**
 * Kit element `range`: a two-handle slider for a min and a max, over a histogram of the data, with typed inputs that
 * stay in sync (APG slider, twice). At a bound a value is "any" and is left out of the query.
 */
import * as React from 'react';
import { cn } from '@/lib/utils';
import { money, number, numOf, part, type ElBase, type ElForm } from './el-kit';
import { t } from './text';
import { useViewList, type ViewQuery, type ViewRow } from './view-hooks';

/** Bucket counts of a field's values across [lo, hi]. */
export function useHistogram(source: ViewQuery | undefined, field: string | undefined, lo: number, hi: number, buckets = 32): number[] {
  const list = useViewList(source ? { ...source, limit: source.limit ?? 100 } : null);
  return React.useMemo(() => {
    const out = new Array<number>(buckets).fill(0);
    if (!field) return out;
    for (const r of list.rows as ViewRow[]) {
      const v = Number(r[field]);
      if (Number.isNaN(v)) continue;
      const i = Math.min(buckets - 1, Math.max(0, Math.floor(((v - lo) / (hi - lo)) * buckets)));
      out[i]++;
    }
    return out;
  }, [list.rows, field, lo, hi, buckets]);
}

/** The slider itself, controlled; `lo`/`hi` undefined = at the bound ("any"). Shared with the filters panel. */
export function RangeSlider({
  bounds,
  step = 1,
  low,
  high,
  onChange,
  format = 'number',
  histogram,
  studio,
  parts,
  label,
  showInputs = true,
  look = 'inputs',
}: {
  bounds: [number, number];
  step?: number;
  low?: number;
  high?: number;
  onChange(low: number | undefined, high: number | undefined): void;
  format?: 'number' | 'money';
  histogram?: number[];
  studio?: string;
  parts?: Record<string, string>;
  label?: string;
  showInputs?: boolean;
  /** inputs: typed boxes under the slider; slider: the values ride on the handles */
  look?: 'inputs' | 'slider';
}) {
  const [lo, hi] = bounds;
  const a = low ?? lo;
  const b = high ?? hi;
  const track = React.useRef<HTMLDivElement>(null);
  const drag = React.useRef<'a' | 'b' | null>(null);
  const fmt = (n: number) => (format === 'money' ? money(n) : number(n));
  const pct = (n: number) => ((n - lo) / (hi - lo)) * 100;
  const snap = (n: number) => Math.min(hi, Math.max(lo, Math.round((n - lo) / step) * step + lo));
  const emit = (na: number, nb: number) => onChange(na <= lo ? undefined : na, nb >= hi ? undefined : nb);
  const fromPointer = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const rtl = getComputedStyle(track.current!).direction === 'rtl';
    const x = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    return snap(lo + (rtl ? 1 - x : x) * (hi - lo));
  };
  const move = (which: 'a' | 'b', n: number) => {
    if (which === 'a') emit(Math.min(n, b - step), b);
    else emit(a, Math.max(n, a + step));
  };
  const onPointerDown = (e: React.PointerEvent) => {
    const n = fromPointer(e.clientX);
    const which = Math.abs(n - a) <= Math.abs(n - b) ? 'a' : 'b';
    drag.current = which;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    move(which, n);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (drag.current) move(drag.current, fromPointer(e.clientX));
  };
  const keys = (which: 'a' | 'b') => (e: React.KeyboardEvent) => {
    const cur = which === 'a' ? a : b;
    const big = step * 10;
    let n = cur;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') n = cur + step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') n = cur - step;
    else if (e.key === 'PageUp') n = cur + big;
    else if (e.key === 'PageDown') n = cur - big;
    else if (e.key === 'Home') n = lo;
    else if (e.key === 'End') n = hi;
    else return;
    e.preventDefault();
    move(which, snap(n));
  };
  const peak = Math.max(1, ...(histogram ?? [1]));
  const thumb = (which: 'a' | 'b') => {
    const val = which === 'a' ? a : b;
    return (
      <span
        role="slider"
        tabIndex={0}
        aria-label={which === 'a' ? t('el.range.minimum') : t('el.range.maximum')}
        // each thumb stops a step short of the other (the multi-thumb slider pattern)
        aria-valuemin={which === 'a' ? lo : a + step}
        aria-valuemax={which === 'a' ? b - step : hi}
        aria-valuenow={val}
        aria-valuetext={which === 'b' && val >= hi ? `${fmt(hi)}+` : fmt(val)}
        onKeyDown={keys(which)}
        {...part(
          'range',
          'thumb',
          parts,
          'absolute top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border border-border-strong bg-card shadow-md outline-none transition-transform active:scale-110 active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-ring rtl:translate-x-1/2',
        )}
        style={{ insetInlineStart: `${pct(val)}%` }}
      />
    );
  };
  return (
    <div {...part('range', 'root', parts, cn('grid gap-4', look === 'slider' && 'pt-9'))} data-studio={studio} data-variant={look} aria-label={label}>
      {histogram ? (
        <div aria-hidden {...part('range', 'histogram', parts, 'flex h-16 items-end gap-px px-3.5')}>
          {histogram.map((c, i) => {
            const mid = lo + ((i + 0.5) / histogram.length) * (hi - lo);
            const inside = mid >= a && mid <= b;
            return <span key={i} {...part('range', 'bar', parts, cn('flex-1 rounded-t-sm transition-colors', inside ? 'bg-primary/80' : 'bg-muted-foreground/25', !c && 'opacity-40'))} style={{ height: `${(c / peak) * 100}%`, minHeight: 2 }} />;
          })}
        </div>
      ) : null}
      <div className="px-3.5">
        <div ref={track} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => (drag.current = null)} className="relative h-7 touch-none select-none">
          <span {...part('range', 'track', parts, 'absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-border')} />
          <span {...part('range', 'range', parts, 'absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-[var(--sel,var(--foreground))]')} style={{ insetInlineStart: `${pct(a)}%`, insetInlineEnd: `${100 - pct(b)}%` }} />
          {thumb('a')}
          {thumb('b')}
          {look === 'slider'
            ? (['a', 'b'] as const).map((which) => {
                const val = which === 'a' ? a : b;
                return (
                  <span
                    key={which}
                    aria-hidden
                    {...part('range', 'value', parts, 'pointer-events-none absolute -top-9 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--sel,var(--foreground))] px-2.5 py-1 text-xs font-semibold tabular-nums text-[var(--sel-fg,var(--background))] shadow-sm rtl:translate-x-1/2')}
                    style={{ insetInlineStart: `${pct(val)}%` }}
                  >
                    {which === 'b' && val >= hi ? `${fmt(hi)}+` : fmt(val)}
                  </span>
                );
              })
            : null}
        </div>
      </div>
      {showInputs ? (
        <div {...part('range', 'inputs', parts, 'grid grid-cols-2 gap-4')}>
          {(['a', 'b'] as const).map((which) => {
            const val = which === 'a' ? a : b;
            const at = which === 'a' ? val <= lo : val >= hi;
            return (
              <label key={which} className="grid gap-1 rounded-2xl border border-border px-4 py-2 focus-within:ring-2 focus-within:ring-ring">
                <span className="text-xs text-muted-foreground">{which === 'a' ? t('el.range.minimum') : t('el.range.maximum')}</span>
                <input
                  inputMode="numeric"
                  value={at ? (which === 'b' ? `${fmt(hi)}+` : fmt(lo)) : fmt(val)}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^\d]/g, '');
                    const n = digits ? Number(digits) * (format === 'money' ? 100 : 1) : which === 'a' ? lo : hi;
                    move(which, Math.min(hi, Math.max(lo, n)));
                  }}
                  className="w-full bg-transparent text-sm font-medium text-foreground tabular-nums outline-none"
                />
              </label>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function ElRange({
  form,
  min,
  max,
  bounds,
  step,
  format = 'number',
  histogram,
  field,
  label,
  variant = 'inputs',
  studio,
  parts,
  className,
}: ElBase & ElForm & { min: string; max: string; bounds: number[]; step?: number; format?: 'number' | 'money'; histogram?: ViewQuery; field?: string; label?: string }) {
  const [lo, hi] = [bounds[0], bounds[1]];
  const hist = useHistogram(histogram, field, lo, hi);
  const low = form?.values[min] === undefined || form.values[min] === '' ? undefined : numOf(form.values[min]);
  const high = form?.values[max] === undefined || form.values[max] === '' ? undefined : numOf(form.values[max]);
  return (
    <div className={className}>
      <RangeSlider
        bounds={[lo, hi]}
        step={step}
        low={low}
        high={high}
        format={format}
        histogram={histogram ? hist : undefined}
        studio={studio}
        parts={parts}
        label={label}
        look={variant === 'slider' ? 'slider' : 'inputs'}
        showInputs={variant !== 'slider'}
        onChange={(a, b) => {
          form?.set(min, a);
          form?.set(max, b);
        }}
      />
    </div>
  );
}
