'use client';

/**
 * Kit element `dataTable`: rows of an entity as a table — columns of row templates and status pills, a link per row (the
 * first cell's, stretched over the row) and an empty state. Below `sm` each row stacks into a card of label: value.
 */
import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { ElStatus } from './el-status';
import { errorMessage } from './api';
import { t } from './text';
import { useViewList, type ViewQuery, type ViewRow } from './view-hooks';

interface Column {
  label: string;
  value?: (r: ViewRow) => string;
  status?: (r: ViewRow) => unknown;
  align?: 'start' | 'end';
  hide?: 'sm' | 'md' | 'lg';
}

const HIDE: Record<string, string> = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' };

export function ElTable({
  source,
  columns,
  to,
  empty,
  caption,
  workflow,
  variant = 'lined',
  parts,
  className,
}: ElBase & { source: ViewQuery; columns: Column[]; to?: (r: ViewRow) => string; empty?: string; caption?: string; workflow?: string }) {
  const list = useViewList(source);
  const cell = (c: Column, r: ViewRow) => (c.status ? <ElStatus v={undefined as never} value={c.status(r)} workflow={workflow} /> : (c.value?.(r) ?? ''));
  if (list.loading) {
    return (
      <div {...part('dataTable', 'root', parts, cn('grid gap-2', className))} aria-busy>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-12 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
        ))}
      </div>
    );
  }
  if (list.error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {errorMessage(list.error)}
      </p>
    );
  }
  if (!list.rows.length) {
    return <p {...part('dataTable', 'empty', parts, 'rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground')}>{empty ?? t('el.table.empty')}</p>;
  }
  const striped = variant === 'striped';
  const cards = variant === 'cards';
  // no box at all: rows with a rule between them, on a phone as well
  const plain = variant === 'rows';
  return (
    <div {...part('dataTable', 'root', parts, cn('w-full', className))}>
      {/* phones (and the cards variant): one card per row */}
      <ul className={cn('grid', plain ? 'divide-y divide-border' : 'gap-3', !cards && 'sm:hidden')} aria-label={caption}>
        {list.rows.map((r) => (
          <li key={String(r.id)} {...part('dataTable', 'card', parts, plain ? 'relative grid gap-1.5 py-3' : 'relative grid gap-2 rounded-xl border border-border bg-card p-4')}>
            {columns.map((c, i) => (
              <div key={c.label} className="flex items-baseline justify-between gap-4 text-sm">
                <span className="text-muted-foreground">{c.label}</span>
                <span className={cn('min-w-0 text-end text-foreground', i === 0 && 'font-semibold')}>
                  {i === 0 && to ? (
                    <Link href={to(r)} className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:ring-2 focus-visible:ring-ring">
                      {cell(c, r)}
                    </Link>
                  ) : (
                    cell(c, r)
                  )}
                </span>
              </div>
            ))}
          </li>
        ))}
      </ul>
      {cards ? null : (
        <div className={cn('hidden overflow-x-auto sm:block', !plain && 'rounded-xl border border-border')}>
          <table {...part('dataTable', 'table', parts, 'w-full border-collapse text-sm')}>
            {caption ? <caption className="sr-only">{caption}</caption> : null}
            <thead {...part('dataTable', 'head', parts, cn('text-start', !plain && 'bg-muted/50'))}>
              <tr>
                {columns.map((c) => (
                  <th key={c.label} scope="col" className={cn('px-4 py-3 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground', c.align === 'end' ? 'text-end' : 'text-start', c.hide && HIDE[c.hide])}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.rows.map((r) => (
                <tr key={String(r.id)} {...part('dataTable', 'row', parts, cn('relative border-t border-border transition-colors', to && 'hover:bg-muted/40', striped && 'even:bg-muted/30'))}>
                  {columns.map((c, i) => (
                    <td key={c.label} {...part('dataTable', 'cell', parts, cn('px-4 py-3 align-middle text-foreground', c.align === 'end' && 'text-end tabular-nums', i === 0 && 'font-medium', c.hide && HIDE[c.hide]))}>
                      {i === 0 && to ? (
                        <Link href={to(r)} className="rounded-sm outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring">
                          {cell(c, r)}
                        </Link>
                      ) : (
                        cell(c, r)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
