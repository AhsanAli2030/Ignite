'use client';

/**
 * Kit element `splitView`: a list and the record chosen from it, side by side (mail, tickets, contacts, tasks). The
 * choice lives in the address (`?task=<id>`): links in the list set it, a page load reads it, Back and Escape clear it,
 * and the address can be shared or bookmarked. Its two children are the list, then the chosen record.
 * - `panes`: the two side by side with a handle between them that drags (or moves with the arrow keys); on a phone the
 *   record covers the list, with Back.
 * - `overlay`: the list stays full width; the record slides over it from the side.
 * - `stacked`: the record above the list, on every screen.
 */
import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { ArrowLeft, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { t } from './text';

export interface SplitViewProps extends ElBase {
  /** the query value that holds the chosen record's id (`task` for `?task=<id>`) */
  param: string;
  /** the chosen record (`$page.task`): what the second pane shows */
  record?: unknown;
  /** what the empty pane says when nothing is chosen */
  empty?: string;
  /** the list pane's share of the width, in percent (default 40) */
  size?: number;
  children?: React.ReactNode;
}

function useWide(): boolean {
  const [wide, setWide] = React.useState(true);
  React.useEffect(() => {
    const m = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

export function ElSplitView({ variant = 'panes', studio, parts, className, param, record, empty, size = 40, children }: SplitViewProps) {
  const [list, detail] = React.Children.toArray(children);
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const wide = useWide();
  const chosen = search.get(param);
  const pane = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => {
    const q = new URLSearchParams(search.toString());
    q.delete(param);
    router.replace(q.toString() ? `${pathname}?${q}` : pathname, { scroll: false });
  }, [search, param, router, pathname]);
  // a new choice is announced by moving to its pane (a screen reader hears it; the keyboard carries on from there)
  React.useEffect(() => {
    if (chosen && record) pane.current?.focus({ preventScroll: !wide || variant === 'panes' });
  }, [chosen, record, wide, variant]);
  React.useEffect(() => {
    if (!chosen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const open = document.querySelector('[role="dialog"],[role="menu"],[role="listbox"]');
      if (!open) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chosen, close]);

  // the chosen one is marked in the list, whatever draws it (a table, cards, links): its link says so, its row shows it
  const listRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const root = listRef.current;
    if (!root) return;
    const mark = () => {
      for (const a of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
        const href = a.getAttribute('href') ?? '';
        if (!href.includes(`${param}=`)) continue;
        const on = !!chosen && new URL(href, window.location.origin).searchParams.get(param) === chosen;
        if (on) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
        const row = a.closest('[data-part="row"],[data-part="card"],tr,li') ?? a;
        if (on) row.setAttribute('data-chosen', '');
        else row.removeAttribute('data-chosen');
      }
    };
    mark();
    // rows that arrive later (a page, a refetch) are marked too
    const watch = new MutationObserver(mark);
    watch.observe(root, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [chosen, param]);
  const loading = !!chosen && record === undefined;
  const body = !chosen ? (
    <div className="flex h-full min-h-[16rem] items-center justify-center p-8 text-center text-sm text-muted-foreground">{empty ?? t('el.split.empty')}</div>
  ) : loading ? (
    <div className="flex h-full min-h-[16rem] items-center justify-center" role="status">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label={t('common.loading')} />
    </div>
  ) : record === null ? (
    <div className="flex h-full min-h-[16rem] items-center justify-center p-8 text-sm text-muted-foreground">{t('el.split.gone')}</div>
  ) : (
    detail
  );
  const bar = (back: boolean) =>
    chosen ? (
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <button type="button" onClick={close} className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          {back ? <ArrowLeft className="h-4 w-4" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
          {back ? t('el.split.back') : t('el.split.close')}
        </button>
      </div>
    ) : null;
  const detailPane = (back: boolean, extra?: string) => (
    <section ref={pane} tabIndex={-1} aria-label={t('el.split.chosen')} {...part('splitView', 'detail', parts, cn('flex min-h-0 min-w-0 flex-col outline-none', extra))}>
      {bar(back)}
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">{body}</div>
    </section>
  );
  const listPane = (extra?: string) => (
    <div ref={listRef} {...part('splitView', 'list', parts, cn('min-h-0 min-w-0 overflow-y-auto [&_[data-chosen]]:bg-primary-soft [&_[data-chosen]]:shadow-[inset_3px_0_0_var(--primary)] [&_li[data-part=row]]:px-3 [&_div[data-part=row]]:px-3', extra))}>
      {list}
    </div>
  );

  if (variant === 'stacked') {
    return (
      <div data-variant="stacked" {...part('splitView', 'root', parts, cn('grid gap-4', className))} data-studio={studio}>
        {chosen && <div className="rounded-2xl border border-border bg-card">{detailPane(false)}</div>}
        {listPane()}
      </div>
    );
  }
  if (variant === 'overlay' || !wide) {
    // the record over the list: from the side on a wide screen, the whole screen on a phone
    return (
      <div data-variant={variant} {...part('splitView', 'root', parts, cn('relative', className))} data-studio={studio}>
        {listPane(chosen && !wide ? 'hidden' : undefined)}
        {chosen && (
          <div className={cn(wide ? 'fixed inset-y-0 right-0 z-40 w-full max-w-xl border-l border-border bg-card shadow-2xl' : 'rounded-2xl border border-border bg-card')}>
            {detailPane(!wide, wide ? 'h-full' : undefined)}
          </div>
        )}
      </div>
    );
  }
  return (
    <div data-variant="panes" {...part('splitView', 'root', parts, cn('h-[calc(100dvh-10rem)] min-h-[28rem] overflow-hidden rounded-2xl border border-border bg-card', className))} data-studio={studio}>
      <Group orientation="horizontal" className="h-full">
        <Panel defaultSize={`${size}`} minSize="25" className="min-w-0">
          {listPane('h-full p-2')}
        </Panel>
        <Separator
          aria-label={t('el.split.resize')}
          {...part('splitView', 'handle', parts, 'relative w-px bg-border outline-none transition-colors after:absolute after:inset-y-0 after:-left-1.5 after:w-3 hover:bg-primary/60 focus-visible:bg-primary data-[separator=active]:bg-primary')}
        />
        <Panel minSize="35" className="min-w-0">
          {detailPane(false, 'h-full')}
        </Panel>
      </Group>
    </div>
  );
}
