'use client';

/**
 * notificationCenter: the signed-in person's notifications, as a whole page or a panel.
 *
 * Four layouts that read differently, not one list recoloured:
 *   list   rows grouped by day, an icon per category, the unread ones marked;
 *   feed   a timeline: a spine down the side, who did it, the time on the right;
 *   cards  tiles in a grid, a tone stripe per category, the category named on each;
 *   split  the list beside a reading pane that shows the chosen one in full.
 *
 * Unread / all tabs, category chips (counted), cursor paging, mark read / unread, mark all read, remove with undo,
 * live arrivals (the live channel, or polling), an optional toast for new ones. A notification opens its link: a path,
 * or a page id filled with the record it is about.
 */
import * as React from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Bell, Check, CheckCheck, Circle, ExternalLink, Inbox, MailOpen, Mail, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from './api';
import { initials, part, tintOf, TONE, type ElBase, type IconComp } from './el-kit';
import { timeAgo } from './format';
import { useLive } from './live';
import { pathFor, SPEC } from './spec';
import { t, tn } from './text';
import { Spinner } from './ui';
import { locale } from './view-hooks';

export interface NotificationKind {
  key: string;
  label?: string;
  icon?: IconComp;
  tone?: 'auto' | 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
}

export interface NotificationCenterProps extends ElBase {
  kinds?: NotificationKind[];
  group?: 'day' | 'kind' | 'none';
  tabs?: boolean;
  chips?: boolean;
  limit?: number;
  toast?: boolean;
  title?: string;
  density?: 'comfortable' | 'compact';
}

interface Note {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  entity: string | null;
  recordId: string | null;
  kind: string | null;
  actorName: string | null;
  readAt: string | null;
  createdAt: string;
}

const EL = 'notificationCenter';
/** The `kind` filter that means "no kind" (the API's NO_KIND: a declared kind starts with a letter). */
const NO_KIND = '-';
const human = (k: string) => k.replace(/[-_]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

/** Where a notification leads: a path as written, or a page id filled with the record it is about. */
export function notificationHref(n: { link: string | null; recordId: string | null }): string | undefined {
  if (!n.link) return undefined;
  if (n.link.startsWith('/') || /^https?:/.test(n.link)) return n.link;
  if (SPEC.pages[n.link] || SPEC.flows[n.link]) {
    const path = (SPEC.pages[n.link] ?? SPEC.flows[n.link]).path;
    const names = [...path.matchAll(/\[([a-zA-Z0-9]+)\]/g)].map((m) => m[1]);
    return pathFor(n.link, Object.fromEntries(names.map((k) => [k, n.recordId ?? ''])));
  }
  return undefined;
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86_400_000);
  if (diff === 0) return t('el.notify.today');
  if (diff === 1) return t('el.notify.yesterday');
  return d.toLocaleDateString(locale(), { weekday: diff < 7 ? 'long' : undefined, month: 'long', day: 'numeric' });
}

export function ElNotificationCenter({ v, variant = 'list', studio, parts, className, kinds = [], group, tabs = true, chips = true, limit = 20, toast: toastNew = false, title, density = 'comfortable' }: NotificationCenterProps) {
  const qc = useQueryClient();
  const router = useRouter();
  const [tab, setTab] = React.useState<'all' | 'unread'>('all');
  const [kind, setKind] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [hidden, setHidden] = React.useState<Set<string>>(() => new Set());
  const [focus, setFocus] = React.useState(0);
  const listRef = React.useRef<HTMLUListElement>(null);
  const hintId = React.useId();
  const detailRef = React.useRef<HTMLElement>(null);
  const signedIn = !!v.user;
  const kindOf = React.useMemo(() => new Map(kinds.map((k) => [k.key, k])), [kinds]);
  const grouping = group ?? (variant === 'cards' ? 'none' : variant === 'split' ? 'none' : 'day');
  const compact = density === 'compact';

  const feed = useInfiniteQuery({
    queryKey: ['notifications', 'center', tab, kind, limit],
    enabled: signedIn,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.notificationsPage({ limit, unread: tab === 'unread' ? 1 : undefined, kind: kind ?? undefined, before: pageParam ?? undefined }),
    getNextPageParam: (last) => last.next ?? null,
  });
  const counts = useQuery({ queryKey: ['notifications', 'kinds'], queryFn: () => api.notificationKinds(), enabled: signedIn && chips });
  const unread = useQuery({ queryKey: ['unread'], queryFn: () => api.unreadCount(), enabled: signedIn });

  useLive(signedIn ? 'notifications' : null, (m) => {
    if (toastNew && m.type === 'notification.new' && m.data?.title) toast(m.data.title, { icon: <Bell className="size-4" aria-hidden /> });
  });

  const rows = React.useMemo(() => (feed.data?.pages.flatMap((p) => p.data as Note[]) ?? []).filter((n) => !hidden.has(n.id)), [feed.data, hidden]);
  const total = feed.data?.pages[0]?.total ?? 0;
  const current = rows.find((r) => r.id === selected) ?? (variant === 'split' ? rows[0] : undefined);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['notifications'] });
    void qc.invalidateQueries({ queryKey: ['unread'] });
  };
  const markRead = async (n: Note, read = true) => {
    if (!!n.readAt === read) return;
    await (read ? api.markRead(n.id) : api.markUnread(n.id)).catch(() => undefined);
    refresh();
  };
  const open = async (n: Note) => {
    setSelected(n.id);
    await markRead(n);
    const href = notificationHref(n);
    // in split the pane shows it; when the element is too narrow for the pane, the link opens as in a list
    const paneShown = variant === 'split' && !!detailRef.current && detailRef.current.offsetParent !== null;
    if (href && !paneShown) router.push(href);
  };
  const remove = (n: Note) => {
    // gone at once, and really removed only if not undone within a few seconds
    setHidden((h) => new Set(h).add(n.id));
    let undone = false;
    toast(t('el.notify.removed'), {
      action: { label: t('el.notify.undo'), onClick: () => ((undone = true), setHidden((h) => { const x = new Set(h); x.delete(n.id); return x; })) },
      duration: 5000,
      onAutoClose: () => void (!undone && api.removeNotification(n.id).then(refresh).catch(() => undefined)),
      onDismiss: () => void (!undone && api.removeNotification(n.id).then(refresh).catch(() => undefined)),
    });
  };
  const readAll = async () => {
    await api.markAllRead(kind ?? undefined);
    refresh();
  };

  // roving focus over the rows: ↑↓ Home End move, Enter opens, R marks read or unread, Delete removes
  const onKey = (e: React.KeyboardEvent) => {
    if (!rows.length) return;
    const go = (i: number) => {
      const next = Math.max(0, Math.min(rows.length - 1, i));
      setFocus(next);
      if (variant === 'split') setSelected(rows[next].id);
      // only the copies on screen (a timeline lays each card out once per width)
      requestAnimationFrame(() => [...(listRef.current?.querySelectorAll<HTMLElement>('[data-part="item"]') ?? [])].filter((el) => el.offsetParent !== null)[next]?.focus());
    };
    if (e.key === 'ArrowDown' || (variant === 'cards' && e.key === 'ArrowRight')) return e.preventDefault(), go(focus + 1);
    if (e.key === 'ArrowUp' || (variant === 'cards' && e.key === 'ArrowLeft')) return e.preventDefault(), go(focus - 1);
    if (e.key === 'Home') return e.preventDefault(), go(0);
    if (e.key === 'End') return e.preventDefault(), go(rows.length - 1);
    const n = rows[focus];
    if (!n) return;
    if (e.key === 'Delete' || e.key === 'Backspace') return e.preventDefault(), remove(n);
    if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey) return e.preventDefault(), void markRead(n, !n.readAt);
  };

  if (!signedIn) return null;

  const kindLabel = (k: string | null) => (k ? (kindOf.get(k)?.label ?? human(k)) : t('el.notify.general'));
  const kindTone = (k: string | null) => TONE[(k && kindOf.get(k)?.tone && kindOf.get(k)!.tone !== 'auto' ? kindOf.get(k)!.tone : 'primary') as keyof typeof TONE] ?? TONE.primary;
  const KindIcon = ({ k, className: c }: { k: string | null; className?: string }) => {
    const I = (k && kindOf.get(k)?.icon) || Bell;
    return <I className={c} aria-hidden />;
  };

  const groups: { label: string | null; items: Note[] }[] = [];
  if (grouping === 'none') groups.push({ label: null, items: rows });
  else
    for (const n of rows) {
      const label = grouping === 'day' ? dayLabel(n.createdAt) : kindLabel(n.kind);
      const g = groups.find((x) => x.label === label);
      if (g) g.items.push(n);
      else groups.push({ label, items: [n] });
    }

  const header = (
    <div {...part(EL, 'header', parts, cn('flex flex-wrap items-center gap-x-4 gap-y-3', variant === 'feed' ? 'pb-2' : 'border-b border-border pb-3'))}>
      <h2 {...part(EL, 'title', parts, 'mr-auto text-lg font-semibold tracking-tight text-foreground')}>
        {title ?? t('el.notify.title')}
        {(unread.data?.count ?? 0) > 0 && <span className="ml-2 align-middle text-sm font-normal text-muted-foreground">{tn('el.notify.unreadCount', unread.data!.count)}</span>}
      </h2>
      {tabs && (
        <div {...part(EL, 'tabs', parts, 'inline-flex rounded-lg bg-muted p-0.5 text-sm')} role="tablist" aria-label={t('el.notify.show')}>
          {(['all', 'unread'] as const).map((x) => (
            <button
              key={x}
              type="button"
              role="tab"
              aria-selected={tab === x}
              onClick={() => setTab(x)}
              {...part(EL, 'tab', parts, cn('rounded-md px-3 py-1 font-medium transition-colors', tab === x ? 'bg-background font-semibold text-foreground shadow-sm' : 'text-foreground hover:bg-background/60'), tab === x && 'active')}
            >
              {t(x === 'all' ? 'el.notify.all' : 'el.notify.unread')}
            </button>
          ))}
        </div>
      )}
      <button type="button" onClick={readAll} disabled={!(unread.data?.count ?? 0)} {...part(EL, 'readAll', parts, 'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-primary hover:bg-primary-soft disabled:pointer-events-none disabled:opacity-40')}>
        <CheckCheck className="size-4" aria-hidden />
        {t('el.notify.markAllRead')}
      </button>
      {chips && (counts.data?.length ?? 0) > 1 && (
        <div {...part(EL, 'chips', parts, 'flex w-full flex-wrap gap-1.5')} role="group" aria-label={t('el.notify.kinds')}>
          {/* "everything" is no filter; the notifications with no kind are a chip of their own ("general", filtered by NO_KIND) */}
          {[{ filter: null as string | null, label: t('el.notify.everything'), total: counts.data!.reduce((s, x) => s + x.total, 0), unread: 0 }, ...counts.data!.map((x) => ({ filter: x.kind ?? NO_KIND, label: kindLabel(x.kind), total: x.total, unread: x.unread }))].map((c) => {
            const on = kind === c.filter;
            return (
              <button
                key={c.filter ?? '*'}
                type="button"
                aria-pressed={on}
                onClick={() => setKind(c.filter)}
                {...part(EL, 'chip', parts, cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors', on ? 'border-[var(--sel,var(--foreground))] bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'border-border text-foreground hover:border-foreground/40'), on && 'active')}
              >
                {c.label}
                <span className="tabular-nums">{c.unread || c.total}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const actions = (n: Note) => (
    <span {...part(EL, 'itemActions', parts, 'flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100')}>
      <button type="button" tabIndex={-1} onClick={(e) => (e.stopPropagation(), void markRead(n, !n.readAt))} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={t(n.readAt ? 'el.notify.markUnread' : 'el.notify.markRead')} title={t(n.readAt ? 'el.notify.markUnread' : 'el.notify.markRead')}>
        {n.readAt ? <Mail className="size-4" aria-hidden /> : <MailOpen className="size-4" aria-hidden />}
      </button>
      <button type="button" tabIndex={-1} onClick={(e) => (e.stopPropagation(), remove(n))} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-danger" aria-label={t('el.notify.remove')} title={t('el.notify.remove')}>
        <Trash2 className="size-4" aria-hidden />
      </button>
    </span>
  );

  const label = (n: Note) => `${n.readAt ? '' : `${t('el.notify.unread')}: `}${n.title}${n.body ? `. ${n.body}` : ''}. ${timeAgo(n.createdAt)}`;
  let index = -1;
  const item = (n: Note) => {
    index++;
    const i = index;
    const unreadOne = !n.readAt;
    const common = {
      tabIndex: i === focus ? 0 : -1,
      'aria-label': label(n),
      'aria-current': variant === 'split' && current?.id === n.id ? (true as const) : undefined,
      onFocus: () => setFocus(i),
      onClick: () => void open(n),
      onKeyDown: (e: React.KeyboardEvent) => e.key === 'Enter' && (e.preventDefault(), void open(n)),
      role: 'article' as const,
      'aria-describedby': hintId,
    };
    const tone = kindTone(n.kind);
    if (variant === 'feed') {
      // a timeline down the middle: entries take turns on either side of it, each a card with who did it, its time on the
      // other side of the line; in a narrow space they all sit on one side
      const left = i % 2 === 0;
      const when = new Date(n.createdAt).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
      const card = (
        <div {...common} {...part(EL, 'item', parts, cn('group flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-card p-3 text-card-foreground outline-none transition-shadow hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring', compact && 'p-2.5', left && '@2xl:flex-row-reverse @2xl:text-right'), unreadOne ? 'unread' : 'read')}>
          <span {...part(EL, 'avatar', parts, cn('flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold', n.actorName ? cn(tintOf(n.actorName), 'text-foreground') : cn(tone.bg, tone.text)))} aria-hidden>
            {n.actorName ? initials(n.actorName) : <KindIcon k={n.kind} className="size-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <p {...part(EL, 'itemTitle', parts, cn('text-sm leading-snug text-foreground', unreadOne && 'font-semibold'))}>
              {n.actorName && !n.title.startsWith(n.actorName) && <span className="font-semibold">{n.actorName} · </span>}
              {n.title}
            </p>
            {n.body && !compact && <p {...part(EL, 'text', parts, 'mt-1 line-clamp-2 text-sm text-muted-foreground')}>{n.body}</p>}
            <p className="mt-1.5 text-xs text-muted-foreground">{kindLabel(n.kind)}</p>
          </div>
          {actions(n)}
        </div>
      );
      const stamp = (
        <time {...part(EL, 'time', parts, cn('pt-3.5 text-xs tabular-nums text-muted-foreground', left ? '@2xl:text-left' : '@2xl:text-right'))} dateTime={n.createdAt}>
          {when} · {timeAgo(n.createdAt)}
        </time>
      );
      return (
        <li key={n.id} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 @2xl:grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] @2xl:gap-x-4">
          <div className={cn('hidden @2xl:block', left ? '' : '@2xl:order-1')}>{left ? card : stamp}</div>
          <span className="relative flex justify-center @2xl:order-2" aria-hidden>
            <span {...part(EL, 'spine', parts, 'absolute inset-y-0 w-px bg-border')} />
            <span {...part(EL, 'dot', parts, cn('relative mt-4 size-3 rounded-full ring-4 ring-background', unreadOne ? tone.fill : 'bg-muted-foreground/40'))} />
          </span>
          <div className={cn('pb-4 @2xl:order-3')}>
            <div className="@2xl:hidden">{card}</div>
            <div className="hidden @2xl:block">{left ? stamp : card}</div>
          </div>
        </li>
      );
    }
    if (variant === 'cards') {
      return (
        <li key={n.id} className="min-w-0">
          <div {...common} {...part(EL, 'item', parts, cn('group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-xl border border-border bg-card p-4 pt-5 text-card-foreground outline-none transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring', !unreadOne && 'opacity-80'), unreadOne ? 'unread' : 'read')}>
            <span {...part(EL, 'stripe', parts, cn('absolute inset-x-0 top-0 h-1', tone.fill))} aria-hidden />
            <div className="flex items-center gap-2">
              <span {...part(EL, 'kind', parts, 'inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground')}>
                <KindIcon k={n.kind} className={cn('size-3', tone.text)} />
                {kindLabel(n.kind)}
              </span>
              {unreadOne && <Circle className="size-2 fill-primary text-primary" aria-hidden />}
              <span className="ml-auto">{actions(n)}</span>
            </div>
            <p {...part(EL, 'itemTitle', parts, cn('mt-3 text-[15px] leading-snug text-foreground', unreadOne ? 'font-semibold' : 'font-medium'))}>{n.title}</p>
            {n.body && <p {...part(EL, 'text', parts, 'mt-1.5 line-clamp-3 flex-1 text-sm text-muted-foreground')}>{n.body}</p>}
            <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
              {n.actorName && <span className="truncate">{n.actorName}</span>}
              <time {...part(EL, 'time', parts, 'ml-auto shrink-0 tabular-nums')} dateTime={n.createdAt}>{timeAgo(n.createdAt)}</time>
            </div>
          </div>
        </li>
      );
    }
    // list and split share the row; split marks the chosen one and opens it beside
    return (
      <li key={n.id}>
        <div
          {...common}
          {...part(
            EL,
            'item',
            parts,
            cn(
              'group flex cursor-pointer items-start gap-3 px-3 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
              compact ? 'py-2' : 'py-3',
              variant === 'split' && current?.id === n.id && 'bg-card shadow-sm ring-1 ring-inset ring-border',
              variant === 'list' && 'rounded-lg',
            ),
            unreadOne ? 'unread' : 'read',
          )}
        >
          <span {...part(EL, 'icon', parts, cn('mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full', unreadOne ? cn(tone.bg, tone.text) : 'bg-muted text-muted-foreground', compact && 'size-7'))} aria-hidden>
            <KindIcon k={n.kind} className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span {...part(EL, 'itemTitle', parts, cn('block text-sm leading-snug text-foreground', unreadOne && 'font-semibold'))}>{n.title}</span>
            {n.body && !compact && <span {...part(EL, 'text', parts, cn('mt-0.5 block text-sm text-muted-foreground', variant === 'split' ? 'line-clamp-1' : 'line-clamp-2'))}>{n.body}</span>}
            <span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              <time {...part(EL, 'time', parts, 'tabular-nums')} dateTime={n.createdAt}>{timeAgo(n.createdAt)}</time>
              {n.kind && <span aria-hidden>·</span>}
              {n.kind && <span>{kindLabel(n.kind)}</span>}
            </span>
          </span>
          {unreadOne && <span {...part(EL, 'unreadDot', parts, 'mt-2 size-2 shrink-0 rounded-full bg-primary')} aria-hidden />}
          {actions(n)}
        </div>
      </li>
    );
  };

  const empty = !feed.isLoading && rows.length === 0 && (
    <div {...part(EL, 'empty', parts, 'flex flex-col items-center justify-center gap-2 py-16 text-center')}>
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Inbox className="size-5" aria-hidden />
      </span>
      <p className="text-sm font-medium text-foreground">{tab === 'unread' ? t('el.notify.noUnread') : t('el.notify.empty')}</p>
      {tab === 'unread' && total === 0 && (
        <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => setTab('all')}>
          {t('el.notify.showAll')}
        </button>
      )}
    </div>
  );

  const list = (
    <div className="min-w-0">
      {feed.isLoading && (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      )}
      {feed.isError && (
        <div className="flex flex-col items-center gap-2 py-12 text-sm text-muted-foreground">
          {t('el.notify.error')}
          <button type="button" className="font-medium text-primary hover:underline" onClick={() => void feed.refetch()}>
            {t('el.notify.retry')}
          </button>
        </div>
      )}
      {empty}
      <p id={hintId} className="sr-only">{t('el.notify.keys')}</p>
      <ul ref={listRef} role="feed" {...part(EL, 'list', parts, cn(variant === 'cards' ? 'grid gap-3 @md:grid-cols-2 @3xl:grid-cols-3' : 'flex flex-col', variant === 'feed' && 'gap-0', variant === 'split' && 'divide-y divide-border'))} onKeyDown={onKey} aria-label={title ?? t('el.notify.title')} aria-busy={feed.isFetching}>
        {groups.map((g) =>
          g.label ? (
            <li key={g.label} {...part(EL, 'group', parts, cn(variant === 'cards' && 'col-span-full'))}>
              <p {...part(EL, 'groupLabel', parts, cn('px-3 pb-1 pt-4 text-xs font-semibold text-muted-foreground', variant === 'feed' && 'pl-[6.75rem]'))}>{g.label}</p>
              <ul className={cn(variant === 'cards' ? 'grid gap-3 @md:grid-cols-2 @3xl:grid-cols-3' : 'flex flex-col')}>{g.items.map(item)}</ul>
            </li>
          ) : (
            g.items.map(item)
          ),
        )}
      </ul>
      {feed.hasNextPage && (
        <div className="flex justify-center pt-4">
          <button type="button" onClick={() => void feed.fetchNextPage()} disabled={feed.isFetchingNextPage} {...part(EL, 'more', parts, 'inline-flex items-center gap-2 rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-60')}>
            {feed.isFetchingNextPage && <Spinner className="size-4" />}
            {t('el.notify.more')}
          </button>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {feed.isFetched ? tn('el.notify.shown', rows.length) : ''}
      </p>
    </div>
  );

  return (
    <section {...part(EL, 'root', parts, cn('@container flex flex-col gap-3', className))} data-studio={studio} data-variant={variant} aria-label={title ?? t('el.notify.title')}>
      {header}
      {variant === 'split' ? (
        <div className="grid min-h-[28rem] overflow-hidden rounded-xl border border-border @2xl:grid-cols-[minmax(0,22rem)_1fr]">
          <div className="max-h-[70vh] overflow-y-auto border-border @2xl:border-r">{list}</div>
          <article ref={detailRef} {...part(EL, 'detail', parts, 'hidden min-w-0 flex-col gap-4 bg-card p-6 text-card-foreground @2xl:flex')} aria-live="polite">
            {current ? (
              <>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-foreground">
                    <KindIcon k={current.kind} className={cn('size-3', kindTone(current.kind).text)} />
                    {kindLabel(current.kind)}
                  </span>
                  <time className="ml-auto text-xs text-muted-foreground" dateTime={current.createdAt}>
                    {new Date(current.createdAt).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}
                  </time>
                </div>
                <h3 className="text-xl font-semibold leading-tight text-foreground">{current.title}</h3>
                {current.actorName && (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span className={cn('flex size-7 items-center justify-center rounded-full text-[11px] font-semibold text-foreground', tintOf(current.actorName))} aria-hidden>
                      {initials(current.actorName)}
                    </span>
                    {current.actorName}
                  </p>
                )}
                {current.body && <p className="whitespace-pre-line text-[15px] leading-relaxed text-foreground/90">{current.body}</p>}
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  {notificationHref(current) && (
                    <button type="button" onClick={() => router.push(notificationHref(current)!)} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                      <ExternalLink className="size-4" aria-hidden />
                      {t('el.notify.open')}
                    </button>
                  )}
                  <button type="button" onClick={() => void markRead(current, !current.readAt)} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted">
                    {current.readAt ? <Mail className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
                    {t(current.readAt ? 'el.notify.markUnread' : 'el.notify.markRead')}
                  </button>
                  <button type="button" onClick={() => remove(current)} className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-danger">
                    <Trash2 className="size-4" aria-hidden />
                    {t('el.notify.remove')}
                  </button>
                </div>
              </>
            ) : (
              <p className="m-auto text-sm text-muted-foreground">{t('el.notify.pick')}</p>
            )}
          </article>
        </div>
      ) : (
        list
      )}
    </section>
  );
}
