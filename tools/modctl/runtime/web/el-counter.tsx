'use client';

/**
 * Kit element `counter`: steppers for counts that share a cap — adults, children, infants, pets — as rows, a compact
 * line, or a popover whose trigger summarises the party ("3 guests, 1 infant").
 */
import * as React from 'react';
import { ChevronDownIcon, MinusIcon, PlusIcon } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { number, numOf, part, type ElBase, type ElForm } from './el-kit';
import { t, tn } from './text';

export interface CounterRow {
  name: string;
  label: string;
  hint?: string;
  min?: number;
  max?: number;
  counts?: boolean;
}

/** Count values held by name (a form, or a search bar's own state). */
export interface CountStore {
  get(name: string): number;
  set(name: string, n: number): void;
}

/** The party in a line: "3 guests, 1 infant" — the rows that count are summed under the first counted row's label. */
export function partySummary(rows: CounterRow[], store: CountStore, empty?: string): string {
  const counted = rows.filter((r) => r.counts !== false);
  const total = counted.reduce((s, r) => s + store.get(r.name), 0);
  const bits: string[] = [];
  if (total > 0) bits.push(counted.length > 1 ? tn('el.counter.total', total) : `${number(total)} ${counted[0]?.label.toLowerCase() ?? ''}`.trim());
  for (const r of rows.filter((x) => x.counts === false)) {
    const n = store.get(r.name);
    if (n > 0) bits.push(`${number(n)} ${r.label.toLowerCase()}`);
  }
  return bits.length ? bits.join(', ') : (empty ?? t('el.counter.empty'));
}

/** The steppers themselves (also used by the search bar and the filters). */
export function CounterRows({ rows, store, max, parts, dense }: { rows: CounterRow[]; store: CountStore; max?: number; parts?: Record<string, string>; dense?: boolean }) {
  const counted = rows.filter((r) => r.counts !== false).reduce((s, r) => s + store.get(r.name), 0);
  return (
    <div {...part('counter', 'rows', parts, 'divide-y divide-border')}>
      {rows.map((r) => {
        const n = store.get(r.name);
        const min = r.min ?? 0;
        const rowMax = r.max ?? Number.POSITIVE_INFINITY;
        const capped = r.counts !== false && max !== undefined && counted >= max;
        const canDown = n > min;
        const canUp = n < rowMax && !capped;
        const id = `counter-${r.name}`;
        const set = (x: number) => store.set(r.name, Math.max(min, Math.min(rowMax, x)));
        const onKey = (e: React.KeyboardEvent) => {
          if (e.key === 'ArrowUp' && canUp) set(n + 1);
          else if (e.key === 'ArrowDown' && canDown) set(n - 1);
          else if (e.key === 'Home') set(min);
          else if (e.key === 'End' && Number.isFinite(rowMax) && !capped) set(rowMax);
          else return;
          e.preventDefault();
        };
        const step = 'inline-flex size-8 items-center justify-center rounded-full border border-border-strong text-foreground outline-none transition-colors hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-border-strong';
        return (
          <div key={r.name} {...part('counter', 'row', parts, cn('flex items-center justify-between gap-4', dense ? 'py-3' : 'py-4'))}>
            <div className="min-w-0">
              <div id={`${id}-label`} {...part('counter', 'label', parts, 'text-sm font-medium text-foreground')}>
                {r.label}
              </div>
              {r.hint ? <div {...part('counter', 'hint', parts, 'text-xs text-muted-foreground')}>{r.hint}</div> : null}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <button type="button" disabled={!canDown} onClick={() => set(n - 1)} aria-label={t('el.counter.decrease', { what: r.label })} {...part('counter', 'decrease', parts, step)}>
                <MinusIcon aria-hidden className="size-3.5" />
              </button>
              <span
                role="spinbutton"
                tabIndex={0}
                aria-labelledby={`${id}-label`}
                aria-valuenow={n}
                aria-valuemin={min}
                aria-valuemax={Number.isFinite(rowMax) ? rowMax : undefined}
                onKeyDown={onKey}
                {...part('counter', 'value', parts, 'w-6 rounded text-center text-sm font-semibold tabular-nums text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring')}
              >
                {number(n)}
              </span>
              <button type="button" disabled={!canUp} onClick={() => set(n + 1)} aria-label={t('el.counter.increase', { what: r.label })} {...part('counter', 'increase', parts, step)}>
                <PlusIcon aria-hidden className="size-3.5" />
              </button>
            </div>
          </div>
        );
      })}
      {max !== undefined && counted >= max ? (
        <p role="status" className="pt-3 text-xs text-muted-foreground">
          {t('el.counter.capped', { n: number(max) })}
        </p>
      ) : null}
    </div>
  );
}

export function ElCounter({ form, rows, max: maxRaw, summary, variant = 'rows', studio, parts, className }: ElBase & ElForm & { rows: CounterRow[]; max?: unknown; summary?: string }) {
  const max = maxRaw === undefined || maxRaw === null ? undefined : numOf(maxRaw);
  const store: CountStore = {
    get: (name) => numOf(form?.values[name], rows.find((r) => r.name === name)?.min ?? 0),
    set: (name, n) => form?.set(name, n),
  };
  // the minimums are values too: a fresh form starts at them
  React.useEffect(() => {
    for (const r of rows) if (r.min && form && (form.values[r.name] === undefined || form.values[r.name] === null)) form.set(r.name, r.min);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (variant === 'popover') {
    return (
      <Popover>
        <PopoverTrigger
          {...part(
            'counter',
            'trigger',
            parts,
            cn('flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-start outline-none transition-colors hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring', className),
          )}
          data-studio={studio}
        >
          <span {...part('counter', 'summary', parts, 'truncate text-sm text-foreground')}>{partySummary(rows, store, summary)}</span>
          <ChevronDownIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          // opening puts focus on the first count, where the arrow keys work
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            const box = e.currentTarget as HTMLElement;
            requestAnimationFrame(() => box.querySelector<HTMLElement>('[role="spinbutton"]')?.focus());
          }}
          {...part('counter', 'popover', parts, 'w-[min(22rem,calc(100vw-2rem))] rounded-2xl p-5')}
        >
          <CounterRows rows={rows} store={store} max={max} parts={parts} />
        </PopoverContent>
      </Popover>
    );
  }
  return (
    <div data-variant={variant} {...part('counter', 'root', parts, cn(variant === 'compact' && '[&_[data-part=row]]:py-2', className))} data-studio={studio}>
      <CounterRows rows={rows} store={store} max={max} parts={parts} dense={variant === 'compact'} />
    </div>
  );
}
