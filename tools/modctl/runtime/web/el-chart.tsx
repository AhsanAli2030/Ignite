'use client';

/**
 * Kit element `chart`: a number over time — columns, an area or a line, by month, week or day — with the span's total,
 * the change against the span before it, a tooltip that follows the pointer and the arrow keys, and the same data as a
 * visually hidden table for screen readers.
 */
import * as React from 'react';
import { TrendingDownIcon, TrendingUpIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { money, number, numOf, part, type ElBase } from './el-kit';
import { t } from './text';
import { locale, useViewList, type ViewQuery, type ViewRow } from './view-hooks';

type By = 'month' | 'week' | 'day';

function startOf(d: Date, by: By): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (by === 'month') x.setDate(1);
  if (by === 'week') x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
function step(d: Date, by: By, n: number): Date {
  const x = new Date(d);
  if (by === 'month') x.setMonth(x.getMonth() + n);
  else x.setDate(x.getDate() + n * (by === 'week' ? 7 : 1));
  return x;
}
const labelOf = (d: Date, by: By) =>
  d.toLocaleDateString(locale(), by === 'month' ? { month: 'short' } : { month: 'short', day: 'numeric' });

export function ElChart({
  source,
  field,
  date,
  by = 'month',
  periods = 12,
  format = 'number',
  title,
  compare,
  variant = 'column',
  mark,
  parts,
  className,
}: ElBase & { source: ViewQuery; field: string; date: string; by?: By; periods?: number; format?: 'money' | 'number'; title?: string; compare?: boolean }) {
  const list = useViewList({ ...source, limit: Math.max(source.limit ?? 100, 100) });
  // measured from the box (never from the drawing), so the chart always fits its column
  const [w, setW] = React.useState(0);
  const box = React.useRef<HTMLDivElement>(null);
  const [hover, setHover] = React.useState<number | null>(null);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fmt = (n: number) => (format === 'money' ? money(n) : number(n));
  const { buckets, total, prev } = React.useMemo(() => {
    const now = startOf(new Date(), by);
    const first = step(now, by, -(periods - 1));
    const before = step(first, by, -periods);
    const b = Array.from({ length: periods }, (_, i) => ({ at: step(first, by, i), value: 0 }));
    let previous = 0;
    for (const r of list.rows as ViewRow[]) {
      const d = r[date] ? new Date(r[date] as string) : null;
      if (!d || Number.isNaN(d.getTime())) continue;
      const amount = field === 'count' ? 1 : numOf(r[field]);
      if (d >= before && d < first) previous += amount;
      const s = startOf(d, by);
      const i = b.findIndex((x) => x.at.getTime() === s.getTime());
      if (i >= 0) b[i].value += amount;
    }
    return { buckets: b, total: b.reduce((s, x) => s + x.value, 0), prev: previous };
  }, [list.rows, by, periods, field, date]);
  const h = 180;
  const pad = { l: 8, r: 8, t: 12, b: 24 };
  const max = Math.max(1, ...buckets.map((x) => x.value));
  const nice = (() => {
    const p = 10 ** Math.floor(Math.log10(max));
    return Math.ceil(max / p) * p;
  })();
  const cw = (w - pad.l - pad.r) / buckets.length;
  const y = (val: number) => pad.t + (h - pad.t - pad.b) * (1 - val / nice);
  const x = (i: number) => pad.l + cw * i + cw / 2;
  const delta = compare && prev > 0 ? (total - prev) / prev : undefined;
  const path = buckets.map((b, i) => `${i ? 'L' : 'M'}${x(i)},${y(b.value)}`).join(' ');
  const area = `${path} L${x(buckets.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') setHover((hv) => Math.min(buckets.length - 1, (hv ?? -1) + 1));
    else if (e.key === 'ArrowLeft') setHover((hv) => Math.max(0, (hv ?? buckets.length) - 1));
    else if (e.key === 'Escape') setHover(null);
    else return;
    e.preventDefault();
  };
  return (
    <figure {...part('chart', 'root', parts, cn('grid min-w-0 gap-4', className), list.loading ? 'loading' : undefined)} data-studio={mark}>
      <div {...part('chart', 'header', parts, 'flex flex-wrap items-end justify-between gap-3')}>
        <div>
          {title ? <figcaption {...part('chart', 'title', parts, 'text-sm font-medium text-muted-foreground')}>{title}</figcaption> : null}
          <p {...part('chart', 'total', parts, 'ds-display text-3xl font-semibold tabular-nums text-foreground')}>{fmt(total)}</p>
        </div>
        {delta !== undefined ? (
          <span
            {...part(
              'chart',
              'delta',
              parts,
              cn('inline-flex items-center gap-1 rounded-full ds-shape px-2.5 py-1 text-xs font-semibold', delta >= 0 ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'),
            )}
          >
            {delta >= 0 ? <TrendingUpIcon aria-hidden className="size-3.5" /> : <TrendingDownIcon aria-hidden className="size-3.5" />}
            {t('el.chart.delta', { pct: number(Math.abs(delta), { style: 'percent', maximumFractionDigits: 0 }) })}
          </span>
        ) : null}
      </div>
      <div
        ref={box}
        className="relative w-full min-w-0 overflow-hidden rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
        tabIndex={0}
        onKeyDown={onKey}
        onMouseLeave={() => setHover(null)}
        aria-label={title ?? t('el.chart.label')}
        role="img"
      >
        {w > 0 ? (
        <svg width={w} height={h} {...part('chart', 'plot', parts, 'block overflow-visible')} aria-hidden>
          {[0, 0.5, 1].map((f) => (
            <line key={f} x1={pad.l} x2={w - pad.r} y1={y(nice * f)} y2={y(nice * f)} {...part('chart', 'axis', parts, 'stroke-border')} strokeDasharray={f ? '3 4' : undefined} />
          ))}
          {variant === 'column'
            ? buckets.map((b, i) => (
                <rect
                  key={i}
                  x={x(i) - Math.min(28, cw * 0.62) / 2}
                  y={y(b.value)}
                  width={Math.min(28, cw * 0.62)}
                  height={Math.max(0, y(0) - y(b.value))}
                  rx={4}
                  {...part('chart', 'bar', parts, cn('transition-opacity', hover === null || hover === i ? 'fill-chart-1' : 'fill-chart-1 opacity-40'))}
                />
              ))
            : null}
          {variant !== 'column' ? (
            <>
              {variant === 'area' ? <path d={area} {...part('chart', 'area', parts, 'fill-chart-1/15')} /> : null}
              <path d={path} fill="none" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" className="stroke-chart-1" />
              {hover !== null ? <circle cx={x(hover)} cy={y(buckets[hover].value)} r={5} className="fill-card stroke-chart-1" strokeWidth={2.5} /> : null}
            </>
          ) : null}
          {buckets.map((b, i) =>
            buckets.length <= 12 || i % Math.ceil(buckets.length / 8) === 0 ? (
              <text key={i} x={x(i)} y={h - 6} textAnchor="middle" className="fill-muted-foreground text-[10px]">
                {labelOf(b.at, by)}
              </text>
            ) : null,
          )}
          {buckets.map((_, i) => (
            <rect key={`h${i}`} x={pad.l + cw * i} y={0} width={Math.max(0, cw)} height={h} fill="transparent" onMouseEnter={() => setHover(i)} />
          ))}
        </svg>
        ) : (
          <div style={{ height: h }} aria-hidden />
        )}
        {hover !== null ? (
          <div
            aria-hidden
            {...part('chart', 'tooltip', parts, 'pointer-events-none absolute -translate-x-1/2 rounded-xl bg-foreground px-3 py-2 text-xs text-background shadow-lg')}
            style={{ left: Math.min(Math.max(x(hover), 60), w - 60), top: Math.max(0, y(buckets[hover].value) - 56) }}
          >
            <span className="block font-medium opacity-80">{labelOf(buckets[hover].at, by)}</span>
            <span className="block text-sm font-semibold tabular-nums">{fmt(buckets[hover].value)}</span>
          </div>
        ) : null}
      </div>
      {/* the period the arrow keys are on, read out (kept mounted, outside the image, so it is announced) */}
      <p aria-live="polite" className="sr-only">
        {hover !== null && buckets[hover] ? `${labelOf(buckets[hover].at, by)}, ${fmt(buckets[hover].value)}` : ''}
      </p>
      <table className="sr-only">
        <caption>{title ?? t('el.chart.label')}</caption>
        <tbody>
          {buckets.map((b, i) => (
            <tr key={i}>
              <th scope="row">{labelOf(b.at, by)}</th>
              <td>{fmt(b.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
