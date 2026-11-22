'use client';

/** Kit element `pagination`: pages of a list, kept in the URL — numbered with gaps, or previous / next with a count. */
import * as React from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import { number, part, type ElBase } from './el-kit';
import { t } from './text';
import { useViewList, type ViewQuery } from './view-hooks';

/** 1 … 4 5 [6] 7 8 … 20 */
function pageList(current: number, total: number): (number | 'gap')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out: (number | 'gap')[] = [1];
  const from = Math.max(2, current - 1);
  const to = Math.min(total - 1, current + 1);
  if (from > 2) out.push('gap');
  for (let i = from; i <= to; i++) out.push(i);
  if (to < total - 1) out.push('gap');
  out.push(total);
  return out;
}

export function ElPagination({ source, pageSize, param = 'page', variant = 'numbered', studio, parts, className }: ElBase & { source: ViewQuery; pageSize?: number; param?: string }) {
  const search = useSearchParams();
  const pathname = usePathname();
  const size = pageSize ?? source.limit ?? 20;
  const current = Math.max(1, Number(search.get(param)) || 1);
  // the same query as the list (its page comes from the URL), so the count is shared and never refetched twice
  const list = useViewList({ ...source, limit: size, query: { ...(source.query ?? {}), page: current } });
  const pages = Math.max(1, Math.ceil(list.total / size));
  if (list.total <= size && current === 1) return null;
  const href = (p: number) => {
    const q = new URLSearchParams(search.toString());
    if (p <= 1) q.delete(param);
    else q.set(param, String(p));
    return `${pathname}${q.toString() ? `?${q}` : ''}`;
  };
  const btn = 'inline-flex h-10 min-w-10 items-center justify-center rounded-full ds-shape px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring';
  const arrow = (dir: 'prev' | 'next') => {
    const target = dir === 'prev' ? current - 1 : current + 1;
    const off = target < 1 || target > pages;
    const Icon = dir === 'prev' ? ChevronLeftIcon : ChevronRightIcon;
    const label = dir === 'prev' ? t('el.pagination.previous') : t('el.pagination.next');
    const inner = (
      <>
        {dir === 'prev' ? <Icon aria-hidden className="size-4 rtl:rotate-180" /> : null}
        <span className={variant === 'numbered' ? 'sr-only sm:not-sr-only' : ''}>{label}</span>
        {dir === 'next' ? <Icon aria-hidden className="size-4 rtl:rotate-180" /> : null}
      </>
    );
    return off ? (
      <span aria-disabled {...part('pagination', dir, parts, cn(btn, 'gap-1.5 text-muted-foreground/50'))}>
        {inner}
      </span>
    ) : (
      <Link href={href(target)} scroll rel={dir} {...part('pagination', dir, parts, cn(btn, 'gap-1.5 text-foreground hover:bg-muted'))}>
        {inner}
      </Link>
    );
  };
  const from = (current - 1) * size + 1;
  const to = Math.min(current * size, list.total);
  return (
    <nav aria-label={t('el.pagination.label')} data-variant={variant} {...part('pagination', 'root', parts, cn('flex flex-wrap items-center justify-center gap-1', variant === 'simple' && 'justify-between', className))} data-studio={studio}>
      {arrow('prev')}
      {variant === 'simple' ? (
        <span {...part('pagination', 'summary', parts, 'text-sm text-muted-foreground tabular-nums')}>
          {t('el.pagination.range', { from: number(from), to: number(to), total: number(list.total) })}
        </span>
      ) : (
        pageList(current, pages).map((p, i) =>
          p === 'gap' ? (
            <span key={`g${i}`} aria-hidden {...part('pagination', 'gap', parts, 'px-1 text-muted-foreground')}>
              …
            </span>
          ) : p === current ? (
            <span key={p} aria-current="page" {...part('pagination', 'page', parts, cn(btn, 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))] tabular-nums'), 'current')}>
              {number(p)}
            </span>
          ) : (
            <Link key={p} href={href(p)} aria-label={t('el.pagination.page', { page: number(p) })} {...part('pagination', 'page', parts, cn(btn, 'text-foreground tabular-nums hover:bg-muted'))}>
              {number(p)}
            </Link>
          ),
        )
      )}
      {arrow('next')}
    </nav>
  );
}
