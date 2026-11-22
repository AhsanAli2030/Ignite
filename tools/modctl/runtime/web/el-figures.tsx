'use client';

/**
 * Kit element `figures`: the numbers a screen leads with, live from the app's own data, in four arrangements: tiles, a ruled
 * strip with no boxes, a line of words, or one lead figure with the rest beside it. Each one is its own query, so one that fails
 * shows a dash and the others stand.
 */
import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { TrendingDownIcon, TrendingUpIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from './api';
import { money, number, numOf, part, type ElBase } from './el-kit';
import { t } from './text';

export interface Figure {
  label: string;
  /** Live: an entity and what to read of it. */
  entity?: string;
  metric?: string;
  period?: string;
  state?: string[];
  compare?: boolean;
  /** Or a value the page already has. */
  value?: unknown;
  format?: 'count' | 'money';
  hint?: string;
  to?: string;
}

function read(data: any, metric: string): number {
  if (!data) return 0;
  if (metric === 'total') return data.total ?? 0;
  const [kind, field, value] = metric.split('.');
  if (kind === 'sum') return data.sum?.[field] ?? 0;
  if (kind === 'avg') return data.avg?.[field] ?? 0;
  if (kind === 'by') return value ? (data.by?.[field]?.[value] ?? 0) : Object.values(data.by?.[field] ?? {}).reduce((s: number, n: any) => s + Number(n), 0);
  return 0;
}

function useFigure(f: Figure) {
  const compare = !!f.compare && !!f.period && f.period !== 'all';
  const params = { period: f.period, ...(f.state?.length ? { state: f.state.join(',') } : {}), ...(compare ? { compare: '1' } : {}) };
  const q = useQuery({ queryKey: ['summary', f.entity, params], queryFn: () => api.summary(f.entity!, params), enabled: !!f.entity });
  const metric = f.metric ?? 'total';
  const live = f.entity ? read(q.data, metric) : numOf(f.value);
  const before = compare && q.data?.previous ? read({ ...q.data.previous, by: {}, avg: {} }, metric) : undefined;
  const delta = before !== undefined && before > 0 ? (live - before) / before : before === 0 && live > 0 ? 1 : undefined;
  return { value: live, delta, loading: !!f.entity && q.isLoading, failed: !!f.entity && !!q.error };
}

/** Text as it stands, when the value a page passes isn't a number. */
const shown = (f: Figure, n: number) => (f.format === 'money' ? money(n) : number(n));

function Value({ f, parts, className }: { f: Figure; parts?: Record<string, string>; className?: string }) {
  const r = useFigure(f);
  if (r.loading) return <span aria-hidden {...part('figures', 'value', parts, cn('inline-block h-[1em] w-16 animate-pulse rounded bg-muted align-baseline motion-reduce:animate-none', className))} />;
  const text = r.failed ? '—' : !f.entity && typeof f.value === 'string' && Number.isNaN(Number(f.value)) ? f.value : shown(f, r.value);
  return <span {...part('figures', 'value', parts, cn('tabular-nums', className))}>{text}</span>;
}

function Delta({ f, parts }: { f: Figure; parts?: Record<string, string> }) {
  const { delta } = useFigure(f);
  if (delta === undefined) return null;
  const Icon = delta >= 0 ? TrendingUpIcon : TrendingDownIcon;
  return (
    <span {...part('figures', 'delta', parts, cn('inline-flex items-center gap-1 text-xs font-medium', delta >= 0 ? 'text-success' : 'text-danger'))}>
      <Icon aria-hidden className="size-3.5" />
      {t('el.chart.delta', { pct: number(Math.abs(delta), { style: 'percent', maximumFractionDigits: 0 }) })}
    </span>
  );
}

/** The whole figure is the link when it goes somewhere. */
function Item({ f, parts, className, children }: { f: Figure; parts?: Record<string, string>; className?: string; children: React.ReactNode }) {
  const look = part('figures', 'item', parts, cn('min-w-0', f.to && 'group rounded-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', className));
  return f.to ? <Link href={f.to} {...look}>{children}</Link> : <div {...look}>{children}</div>;
}

const COLUMNS: Record<number, string> = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4', 5: 'sm:grid-cols-3 lg:grid-cols-5', 6: 'sm:grid-cols-3 lg:grid-cols-6' };

export function ElFigures({ items, variant = 'ruled', studio, parts, className }: ElBase & { items: Figure[] }) {
  const cols = COLUMNS[items.length] ?? COLUMNS[4];
  const label = (f: Figure, extra?: string) => <span {...part('figures', 'label', parts, cn('block text-sm text-muted-foreground', extra))}>{f.label}</span>;
  const hint = (f: Figure) => (f.hint ? <span {...part('figures', 'hint', parts, 'block text-xs text-muted-foreground')}>{f.hint}</span> : null);

  if (variant === 'inline') {
    return (
      <div data-variant={variant} {...part('figures', 'root', parts, cn('flex flex-wrap items-baseline gap-x-6 gap-y-2', className))} data-studio={studio}>
        {items.map((f) => (
          <Item key={f.label} f={f} parts={parts} className={cn('inline-flex items-baseline gap-1.5', f.to && 'hover:text-primary')}>
            <Value f={f} parts={parts} className="font-semibold text-foreground" />
            {label(f, 'inline')}
          </Item>
        ))}
      </div>
    );
  }

  if (variant === 'lead') {
    const [first, ...rest] = items;
    return (
      <div data-variant={variant} {...part('figures', 'root', parts, cn('grid gap-x-10 gap-y-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:items-end', className))} data-studio={studio}>
        <Item f={first} parts={parts} className="grid gap-2">
          {label(first)}
          <Value f={first} parts={parts} className="ds-display block text-[length:var(--type-display)] leading-none font-semibold text-foreground" />
          <Delta f={first} parts={parts} />
          {hint(first)}
        </Item>
        <div className="grid divide-y divide-border">
          {rest.map((f) => (
            <Item key={f.label} f={f} parts={parts} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
              {label(f)}
              <Value f={f} parts={parts} className="text-lg font-semibold text-foreground" />
            </Item>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'tiles') {
    return (
      <div data-variant={variant} {...part('figures', 'root', parts, cn('grid gap-3', cols, className))} data-studio={studio}>
        {items.map((f) => (
          <Item key={f.label} f={f} parts={parts} className={cn('grid content-start gap-1 rounded-xl border border-border bg-card p-5', f.to && 'hover:border-border-strong')}>
            {label(f)}
            <Value f={f} parts={parts} className="ds-display text-3xl font-semibold leading-tight text-foreground" />
            <Delta f={f} parts={parts} />
            {hint(f)}
          </Item>
        ))}
      </div>
    );
  }

  return (
    <div data-variant={variant} {...part('figures', 'root', parts, cn('grid divide-y divide-border border-y border-border sm:divide-y-0', cols, className))} data-studio={studio}>
      {items.map((f, i) => (
        <Item key={f.label} f={f} parts={parts} className={cn('grid content-start gap-1 py-4 sm:px-6 sm:first:ps-0 sm:last:pe-0', i > 0 && 'sm:border-s sm:border-border', f.to && 'hover:bg-muted/40')}>
          {label(f)}
          <Value f={f} parts={parts} className="ds-display text-3xl font-semibold leading-tight text-foreground" />
          <Delta f={f} parts={parts} />
          {hint(f)}
        </Item>
      ))}
    </div>
  );
}
