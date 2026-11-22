'use client';

/**
 * Kit element `rail`: a horizontal row of the app's own cards or chips — snap scrolling, arrows that appear when there
 * is more to see, page dots and a "see all" link. Each child is an item; an `each` without a tag puts its rows straight in.
 */
import * as React from 'react';
import { ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { t } from './text';

export function ElRail({
  children,
  title,
  action,
  dots,
  label,
  variant = 'cards',
  studio,
  parts,
  className,
}: ElBase & { children?: React.ReactNode; title?: string; action?: { label: string; to: string }; dots?: boolean; label?: string }) {
  const viewport = React.useRef<HTMLDivElement>(null);
  const [edges, setEdges] = React.useState({ start: true, end: true });
  const [page, setPage] = React.useState({ at: 0, count: 1 });
  const measure = React.useCallback(() => {
    const el = viewport.current;
    if (!el) return;
    const x = Math.abs(el.scrollLeft);
    const max = el.scrollWidth - el.clientWidth;
    setEdges({ start: x <= 2, end: x >= max - 2 });
    const count = Math.max(1, Math.ceil(el.scrollWidth / Math.max(el.clientWidth, 1)));
    setPage({ at: Math.min(count - 1, Math.round(x / Math.max(el.clientWidth, 1))), count });
  }, []);
  React.useEffect(() => {
    measure();
    const el = viewport.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);
    return () => ro.disconnect();
  }, [measure, children]);
  const motion = (): ScrollBehavior => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  const scroll = (dir: 1 | -1) => {
    const el = viewport.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === 'rtl' ? -1 : 1;
    el.scrollBy({ left: dir * rtl * el.clientWidth * 0.9, behavior: motion() });
  };
  // the browser leaves a focused item half cut off (or under an edge fade): bring all of it into view
  const onFocus = (e: React.FocusEvent) => {
    const el = viewport.current;
    if (!el || e.target === el) return;
    let item = e.target as HTMLElement;
    while (item.parentElement && item.parentElement !== el) item = item.parentElement;
    const r = item.getBoundingClientRect();
    const v = el.getBoundingClientRect();
    const inset = parseFloat(getComputedStyle(el).scrollPaddingInlineStart) || 0;
    if (r.left < v.left + inset - 1 || r.right > v.right - inset + 1) item.scrollIntoView({ block: 'nearest', inline: 'start', behavior: motion() });
  };
  const name = label ?? title ?? t('el.rail.label');
  const arrow = (dir: 1 | -1) => {
    const off = dir === -1 ? edges.start : edges.end;
    const Icon = dir === -1 ? ChevronLeftIcon : ChevronRightIcon;
    return (
      <button
        type="button"
        onClick={() => scroll(dir)}
        disabled={off}
        aria-label={dir === -1 ? t('el.rail.previous') : t('el.rail.next')}
        {...part(
          'rail',
          dir === -1 ? 'prev' : 'next',
          parts,
          cn(
            'inline-flex size-8 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm outline-none transition-[opacity,transform] hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-0',
          ),
        )}
      >
        <Icon aria-hidden className="size-4 rtl:rotate-180" />
      </button>
    );
  };
  const hasHeader = !!(title || action);
  // a bare chip row (a category bar) keeps its arrows on its own edges, over a fade, instead of a header row
  const overlay = variant === 'chips' && !hasHeader;
  // a feature carousel: one item in the middle at a time, its neighbours peeking in at the sides, arrows over them
  const peek = variant === 'peek';
  const edge = (dir: 1 | -1) => (
    <div
      {...part(
        'rail',
        'edge',
        parts,
        cn(
          'pointer-events-none absolute top-0 bottom-2 hidden items-center transition-opacity sm:flex',
          dir === -1 ? 'start-0 bg-gradient-to-r from-background from-55% to-transparent pe-8 rtl:bg-gradient-to-l' : 'end-0 justify-end bg-gradient-to-l from-background from-55% to-transparent ps-8 rtl:bg-gradient-to-r',
          (dir === -1 ? edges.start : edges.end) && 'opacity-0',
        ),
      )}
    >
      <span className="pointer-events-auto">{arrow(dir)}</span>
    </div>
  );
  return (
    <section aria-label={name} data-variant={variant} {...part('rail', 'root', parts, cn('group/rail grid gap-4', (overlay || peek) && 'relative', className))} data-studio={studio}>
      {!overlay && (hasHeader || page.count > 1) ? (
        <div {...part('rail', 'header', parts, 'flex items-end justify-between gap-4')}>
          {title ? <h2 {...part('rail', 'title', parts, 'ds-display text-xl font-semibold text-foreground sm:text-2xl')}>{title}</h2> : <span />}
          <div className="flex shrink-0 items-center gap-3">
            {action ? (
              <Link href={action.to} {...part('rail', 'action', parts, 'inline-flex items-center gap-1.5 text-sm font-semibold text-foreground underline-offset-4 hover:underline')}>
                {action.label}
                <ArrowRightIcon aria-hidden className="size-4 rtl:rotate-180" />
              </Link>
            ) : null}
            {page.count > 1 && !peek ? (
              <div className="hidden items-center gap-2 sm:flex">
                {arrow(-1)}
                {arrow(1)}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
      <div
        ref={viewport}
        onScroll={measure}
        onFocus={onFocus}
        // focusable only while there is more to scroll to
        tabIndex={page.count > 1 ? 0 : undefined}
        aria-label={name}
        {...part(
          'rail',
          'viewport',
          parts,
          cn(
            '-mx-4 flex snap-x snap-mandatory scroll-px-4 overflow-x-auto rounded-lg px-4 pb-2 outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-ring sm:mx-0 sm:scroll-px-0 sm:px-0 [&::-webkit-scrollbar]:hidden',
            variant === 'chips' ? 'gap-2' : 'gap-4 sm:gap-6',
            // items snap (and scroll to on focus) clear of the edge fades
            overlay && 'sm:scroll-px-16',
            peek ? 'px-[8%] sm:px-[18%] [&>*]:w-[84%] [&>*]:shrink-0 [&>*]:snap-center sm:[&>*]:w-[64%]' : '[&>*]:shrink-0 [&>*]:snap-start',
          ),
        )}
      >
        {children}
      </div>
      {overlay && page.count > 1 ? (
        <>
          {edge(-1)}
          {edge(1)}
        </>
      ) : null}
      {peek && page.count > 1 ? (
        <div aria-hidden={false} className="pointer-events-none absolute inset-x-2 top-1/2 hidden -translate-y-1/2 justify-between sm:flex">
          <span className="pointer-events-auto">{arrow(-1)}</span>
          <span className="pointer-events-auto">{arrow(1)}</span>
        </div>
      ) : null}
      {(dots || peek) && page.count > 1 ? (
        <div aria-hidden {...part('rail', 'dots', parts, 'flex justify-center gap-1.5')}>
          {Array.from({ length: page.count }, (_, i) => (
            <span key={i} className={cn('h-1.5 rounded-full transition-all duration-300', i === page.at ? 'w-5 bg-[var(--sel,var(--foreground))]' : 'w-1.5 bg-border-strong')} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
