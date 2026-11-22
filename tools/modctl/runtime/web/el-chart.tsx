'use client';

/**
 * Kit element `chart`: a number over time — columns, an area or a line, by month, week or day — with the span's total,
 * the change against the span before it, a tooltip that follows the pointer and the arrow keys, and the same data as a
 * visually hidden table for screen readers. With a `type`, one of the kit's 16 drawings instead (chart-kit.tsx), over categories
 * or over time.
 *
 * Four frames (`variant`): card (the total and its change over the chart), bare (the drawing alone, a small caption), kpi (a
 * big number beside a sparkline) and split (the drawing beside the latest periods, each with its own bar). `mark`: columns,
 * an area or a line (`column` / `area` / `line` were once the variant).
 */
import * as React from 'react';
import { TrendingDownIcon, TrendingUpIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { money, number, numOf, part, type ElBase } from './el-kit';
import { MINOR, enumLabel, recordLabel, stateLabel } from './format';
import { SPEC } from './spec';
import { t } from './text';
import { locale, useTimeTotals, useViewList, type ViewQuery, type ViewRow } from './view-hooks';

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
/** A bucket's key as the server writes it: its first day, yyyy-mm-dd, on the reader's calendar (never through UTC) */
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const labelOf = (d: Date, by: By) =>
  d.toLocaleDateString(locale(), by === 'month' ? { month: 'short' } : { month: 'short', day: 'numeric' });

export type ChartLook = 'card' | 'bare' | 'kpi' | 'split';
type ChartProps = Omit<ElBase, 'variant'> & {
  /** the frame; column / area / line are the old names of `mark` */
  variant?: ChartLook | 'column' | 'area' | 'line';
  mark?: 'column' | 'area' | 'line';
  source?: ViewQuery;
  field?: string;
  date?: string;
  by?: By;
  periods?: number;
  format?: 'money' | 'number';
  title?: string;
  compare?: boolean;
  /** one of the kit's 16 drawings; left out, the columns, area or line over time */
  type?: string;
  /** with a `type`: the field whose values make the categories */
  group?: string;
  /** with a `type`: figures written out, instead of a source */
  rows?: Record<string, string>[];
  workflow?: string;
};

const ChartKit = React.lazy(() => import('./chart-kit'));

/** How a figure is handed to a drawing, which reads "$1,200" and writes it back that way: always in one locale, whatever the app's. */
function figure(n: number, format?: string): string {
  if (format !== 'money') return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: SPEC.app.currency, maximumFractionDigits: 0 }).format(n / MINOR);
}

/** One row of the data as its name on a chart: a state in the app's words, an enum's label, a related record's. */
function categoryOf(row: ViewRow, source: ViewQuery, group: string, workflow?: string): string {
  const raw = row[group];
  if (raw === null || raw === undefined || raw === '') return '';
  if (group === 'state') return stateLabel(workflow, String(raw), 'staff').text;
  if (typeof raw === 'object') return recordLabel(raw, []);
  return enumLabel(source.entity, group, String(raw)).text;
}

function KitChart({ type, source, field = 'count', date, group, by: byProp, periods: periodsProp, rows, format, title, workflow, parts, className }: ChartProps & { type: string }) {
  // a calendar heatmap is a square a day, over half a year unless the page says otherwise (a month a square shows nothing)
  const heat = type === 'calendarHeatmap';
  const by: By = heat ? 'day' : byProp ?? 'month';
  const periods = periodsProp ?? (heat ? 182 : 12);
  const timed = !rows && !group && !!date && !!source;
  const server = useTimeTotals(timed ? source! : null, date ?? '', by, field);
  const list = useViewList(source && !rows && !(timed && server.totals) ? { ...source, limit: Math.max(source.limit ?? 100, timed ? 500 : 100) } : null);
  const table = React.useMemo(() => {
    if (rows) return rows;
    const amount = (r: ViewRow) => (field === 'count' ? 1 : numOf(r[field]));
    if (group && source) {
      const totals = new Map<string, number>();
      for (const r of list.rows as ViewRow[]) {
        const name = categoryOf(r, source, group, workflow);
        if (name) totals.set(name, (totals.get(name) ?? 0) + amount(r));
      }
      return [...totals].sort((a, b) => b[1] - a[1]).map(([label, n]) => ({ label, value: figure(n, format) }));
    }
    if (!date) return [];
    const now = startOf(new Date(), by);
    const first = step(now, by, -(periods - 1));
    const b = Array.from({ length: periods }, (_, i) => ({ at: step(first, by, i), value: 0 }));
    if (server.totals) for (const x of b) x.value = server.totals.get(dayKey(x.at)) ?? 0;
    else
      for (const r of list.rows as ViewRow[]) {
        const d = r[date] ? new Date(r[date] as string) : null;
        if (!d || Number.isNaN(d.getTime())) continue;
        const i = b.findIndex((x) => x.at.getTime() === startOf(d, by).getTime());
        if (i >= 0) b[i].value += amount(r);
      }
    return b.map((x) => ({ label: heat ? dayKey(x.at) : labelOf(x.at, by), value: figure(x.value, format) }));
  }, [rows, list.rows, server.totals, group, source, field, date, by, periods, format, workflow, heat]);
  const [fit, setFit] = React.useState<Record<string, string>[] | null>(null);
  React.useEffect(() => {
    let on = true;
    void import('./chart-kit').then((m) => on && setFit(m.fitRows(type, table)));
    return () => { on = false; };
  }, [type, table]);
  return (
    <figure {...part('chart', 'root', parts, cn('grid min-w-0 gap-3', className), list.loading || server.loading ? 'loading' : undefined)} data-variant="card">
      {title ? <figcaption {...part('chart', 'title', parts, 'text-sm font-medium text-muted-foreground')}>{title}</figcaption> : null}
      {list.loading || server.loading ? (
        <div aria-hidden className="h-44 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
      ) : fit === null ? (
        <p {...part('chart', 'empty', parts, 'py-8 text-center text-sm text-muted-foreground')}>{t('el.table.empty')}</p>
      ) : (
        <React.Suspense fallback={<div aria-hidden className="h-44 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />}>
          <ChartKit type={type} rows={fit} title={title} />
        </React.Suspense>
      )}
    </figure>
  );
}

export function ElChart(props: ChartProps) {
  // a chart over time sets its own window (`by` × `periods`, back from today): a list's `range` (days from today
  // onwards) would leave every past bucket empty
  const source = props.source && props.date && !props.group ? { ...props.source, range: undefined } : props.source;
  return props.type ? <KitChart {...props} source={source} type={props.type} /> : <TimeChart {...props} source={source!} field={props.field!} date={props.date!} />;
}

function TimeChart({
  source,
  field,
  date,
  by = 'month',
  periods = 12,
  format = 'number',
  title,
  compare,
  variant,
  mark: markProp,
  studio,
  parts,
  className,
}: ChartProps & { source: ViewQuery; field: string; date: string }) {
  const legacy = variant === 'column' || variant === 'area' || variant === 'line' ? variant : undefined;
  const look: ChartLook = legacy || !variant ? 'card' : (variant as ChartLook);
  const mark = markProp ?? legacy ?? 'column';
  const server = useTimeTotals(source, date, by, field);
  const list = useViewList(server.totals ? null : { ...source, limit: Math.max(source.limit ?? 100, 500) });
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
    if (server.totals) {
      for (const x of b) x.value = server.totals.get(dayKey(x.at)) ?? 0;
      for (let at = before; at < first; at = step(at, by, 1)) previous += server.totals.get(dayKey(at)) ?? 0;
      return { buckets: b, total: b.reduce((s, x) => s + x.value, 0), prev: previous };
    }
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
  }, [list.rows, server.totals, by, periods, field, date]);
  const spark = look === 'kpi';
  const h = spark ? 72 : 180;
  const pad = spark ? { l: 2, r: 2, t: 6, b: 4 } : { l: 8, r: 8, t: 12, b: 24 };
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
  const deltaEl =
    delta !== undefined ? (
      <span
        {...part(
          'chart',
          'delta',
          parts,
          cn('inline-flex w-fit items-center gap-1 rounded-full ds-shape px-2.5 py-1 text-xs font-semibold', delta >= 0 ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'),
        )}
      >
        {delta >= 0 ? <TrendingUpIcon aria-hidden className="size-3.5" /> : <TrendingDownIcon aria-hidden className="size-3.5" />}
        {t('el.chart.delta', { pct: number(Math.abs(delta), { style: 'percent', maximumFractionDigits: 0 }) })}
      </span>
    ) : null;
  // the drawing itself, the same in every frame (only its height changes)
  const plotEl = () => (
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
          {mark === 'column'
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
          {mark !== 'column' ? (
            <>
              {mark === 'area' ? <path d={area} {...part('chart', 'area', parts, 'fill-chart-1/15')} /> : null}
              <path d={path} fill="none" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" className="stroke-chart-1" />
              {hover !== null ? <circle cx={x(hover)} cy={y(buckets[hover].value)} r={5} className="fill-card stroke-chart-1" strokeWidth={2.5} /> : null}
            </>
          ) : null}
          {buckets.map((b, i) =>
            !spark && (buckets.length <= 12 || i % Math.ceil(buckets.length / 8) === 0) ? (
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
            {...part('chart', 'tooltip', parts, 'pointer-events-none absolute -translate-x-1/2 rounded-xl bg-[var(--sel,var(--foreground))] px-3 py-2 text-xs text-[var(--sel-fg,var(--background))] shadow-lg')}
            style={{ left: Math.min(Math.max(x(hover), 60), w - 60), top: Math.max(0, y(buckets[hover].value) - 56) }}
          >
            <span className="block font-medium opacity-80">{labelOf(buckets[hover].at, by)}</span>
            <span className="block text-sm font-semibold tabular-nums">{fmt(buckets[hover].value)}</span>
          </div>
        ) : null}
      </div>
  );
  const latest = buckets.slice(-6).reverse();
  const peak = Math.max(1, ...latest.map((b) => b.value));
  return (
    <figure {...part('chart', 'root', parts, cn('@container grid min-w-0 gap-4', className), list.loading || server.loading ? 'loading' : undefined)} data-variant={look} data-studio={studio}>
      {look === 'kpi' ? (
        <div className="grid grid-cols-[minmax(0,auto)_1fr] items-end gap-6">
          <div {...part('chart', 'header', parts, 'grid gap-1.5')}>
            {title ? <figcaption {...part('chart', 'title', parts, 'text-sm font-medium text-muted-foreground')}>{title}</figcaption> : null}
            <p {...part('chart', 'total', parts, 'ds-display text-5xl font-semibold leading-none tabular-nums text-foreground')}>{fmt(total)}</p>
            {deltaEl}
          </div>
          {plotEl()}
        </div>
      ) : look === 'split' ? (
        <div className="grid gap-5 @2xl:grid-cols-[1fr_15rem]">
          {plotEl()}
          <aside {...part('chart', 'side', parts, 'grid content-start gap-3 rounded-xl bg-muted/50 p-4')}>
            {title ? <figcaption {...part('chart', 'title', parts, 'text-sm font-medium text-muted-foreground')}>{title}</figcaption> : null}
            <p {...part('chart', 'total', parts, 'ds-display text-2xl font-semibold tabular-nums text-foreground')}>{fmt(total)}</p>
            {deltaEl}
            <ol className="grid gap-2">
              {latest.map((b, i) => (
                <li key={i} {...part('chart', 'period', parts, 'grid gap-1')}>
                  <span className="flex justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">{labelOf(b.at, by)}</span>
                    <span className="font-semibold tabular-nums text-foreground">{fmt(b.value)}</span>
                  </span>
                  <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-border">
                    <span className="block h-full rounded-full bg-chart-1" style={{ width: `${(b.value / peak) * 100}%` }} />
                  </span>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      ) : look === 'bare' ? (
        <>
          {plotEl()}
          {title ? <figcaption {...part('chart', 'title', parts, 'text-xs text-muted-foreground')}>{title} · {fmt(total)}</figcaption> : null}
        </>
      ) : (
        <>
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
          {plotEl()}
        </>
      )}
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
