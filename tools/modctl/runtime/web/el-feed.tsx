'use client';

/**
 * Kit element `feed`: posts as a social feed that keeps going. The rows of a `source` come page by page through the list
 * API's cursor (the next page starts after the last row shown, so a growing feed never repeats a post); the next page
 * loads as the end comes into view, or with "Load more" (the keyboard's way). Each post has its author and face, how long
 * ago, its words (long ones fold, "Show more"), its pictures, a like button with the count (`reactions`: one per person,
 * double-tap a picture to like it) and a link to its comments. When someone posts while the feed is open, a "New posts"
 * pill offers them instead of pushing the page about. Follows the WAI-ARIA feed pattern: Page Down / Page Up move between
 * posts.
 *
 * Variants: `cards` (each post its own card, pictures across its full width), `compact` (a dense list, a small picture on
 * the right) and `media` (pictures first in a grid, like a photo feed; the words come up on hover or focus).
 */
import * as React from 'react';
import Link from 'next/link';
import { useInfiniteQuery, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, Heart, Images, LoaderCircle, MessageCircle, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { api, reactions, type ReactionCounts } from './api';
import { initials, part, tintOf, type ElBase } from './el-kit';
import { formatDateTime, timeAgo } from './format';
import { imageUrl } from './image';
import { asFile, fileHref } from './kinds';
import { pollEvery } from './live';
import { entity as entitySpec } from './spec';
import { t, tn } from './text';
import type { ViewQuery, ViewRow } from './view-hooks';

const EL = 'feed';
const HEART = '❤️'; // text-lint-ignore

export interface FeedProps extends ElBase {
  source: ViewQuery;
  title?: (r: ViewRow) => string;
  text?: (r: ViewRow) => string;
  image?: string;
  author?: (r: ViewRow) => string;
  avatar?: (r: ViewRow) => unknown;
  at?: string;
  to?: (r: ViewRow) => string;
  comments?: (r: ViewRow) => unknown;
  like?: boolean;
  limit?: number;
  live?: number;
  label?: string;
}

/** The list API's params for the source, newest first; null while a filter value is still missing. */
function paramsOf(q: ViewQuery, at: string): Record<string, unknown> | null {
  const e = entitySpec(q.entity);
  const out: Record<string, unknown> = { sort: q.sort ?? `${at}:desc` };
  if (q.state?.length) out.state = q.state.join(',');
  for (const [k, v] of Object.entries(q.where ?? {})) {
    if (v === undefined || v === null || v === '') return null;
    const f = e.fields[k];
    out[f?.type === 'relation' ? f.fk! : k] = Array.isArray(v) ? v.join(',') : typeof v === 'object' ? String((v as ViewRow).id) : String(v);
  }
  for (const [k, v] of Object.entries(q.query ?? {})) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    out[k] = Array.isArray(v) ? v.join(',') : typeof v === 'object' ? String((v as ViewRow).id) : String(v);
  }
  return out;
}

type Page = { data: ViewRow[]; total: number; nextCursor?: string | null };

function filesOf(v: unknown): string[] {
  return (Array.isArray(v) ? v : v ? [v] : [])
    .map((x) => asFile(x))
    .map((f) => (f ? fileHref(f, 1200) : null))
    .filter((u): u is string => !!u)
    .slice(0, 4);
}

function Face({ name, src, cls }: { name: string; src?: string; cls: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={imageUrl(src, 96)} alt="" className={cn('shrink-0 rounded-full object-cover', cls)} />
  ) : (
    <span aria-hidden className={cn('flex shrink-0 items-center justify-center rounded-full text-xs font-semibold text-foreground', tintOf(name || '?'), cls)}>
      {initials(name) || '·'}
    </span>
  );
}

/** Words that fold after a few lines, with "Show more" when they run on. */
function Words({ text, lines, id, parts }: { text: string; lines: 2 | 4; id: string; parts?: Record<string, string> }) {
  const ref = React.useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = React.useState(false);
  const [long, setLong] = React.useState(false);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (el && !open) setLong(el.scrollHeight > el.clientHeight + 2);
  }, [text, open]);
  return (
    <div className="grid justify-items-start gap-0.5">
      <p ref={ref} id={id} {...part(EL, 'text', parts, cn('whitespace-pre-line break-words text-sm text-foreground', !open && (lines === 2 ? 'line-clamp-2' : 'line-clamp-4')))}>
        {text}
      </p>
      {long || open ? (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={id} className="rounded text-xs font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          {open ? t('el.feed.showLess') : t('el.feed.showMore')}
        </button>
      ) : null}
    </div>
  );
}

export function ElFeed({ v, variant = 'cards', studio, parts, className, source, title, text, image, author, avatar, at = 'createdAt', to, comments, like = true, limit = 10, live = 30, label }: FeedProps) {
  const qc = useQueryClient();
  const root = React.useRef<HTMLDivElement>(null);
  const feedRef = React.useRef<HTMLDivElement>(null);
  const sentinel = React.useRef<HTMLDivElement>(null);
  const after = React.useRef<HTMLDivElement>(null);
  const baseId = React.useId();
  const params = React.useMemo(() => paramsOf(source, at), [source, at]);
  const list = (p: Record<string, unknown>) => (source.public ? api.publicList(source.entity, p) : api.list(source.entity, p)) as Promise<Page>;
  const key = ['feed', source.entity, source.public ? 'public' : 'api', params, limit] as const;
  const feed = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => list({ ...params!, limit, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: '',
    getNextPageParam: (last: Page) => last.nextCursor || undefined,
    enabled: params !== null,
  });
  // the newest row, read again when the live channel says the table changed (or every `live` seconds without it)
  const head = useQuery({
    queryKey: ['view', source.entity, 'feed-head', params],
    queryFn: () => list({ ...params!, limit: 1 }),
    enabled: params !== null && !!feed.data,
    refetchInterval: pollEvery(live),
  });
  const pages = feed.data?.pages ?? [];
  const rows = React.useMemo(() => {
    const seen = new Set<string>();
    const out: ViewRow[] = [];
    for (const p of pages) for (const r of p.data) if (!seen.has(String(r.id))) (seen.add(String(r.id)), out.push(r));
    return out;
  }, [pages]);
  const total = pages[0]?.total ?? rows.length;
  const headRow = head.data?.data?.[0];
  const fresh = !!headRow && !!rows.length && !rows.some((r) => r.id === headRow.id);
  const freshCount = Math.max(0, (head.data?.total ?? 0) - total);

  // likes: the counts for each loaded page, and this person's changes laid over them until the server answers
  const signedIn = !!v.user;
  const counts = useQueries({
    queries: pages.map((p) => {
      const ids = p.data.map((r) => String(r.id));
      return { queryKey: ['reactions', source.entity, ids.join(',')], queryFn: () => reactions.many(source.entity, ids), enabled: like && signedIn && ids.length > 0, staleTime: 30_000 };
    }),
  });
  const [mine, setMine] = React.useState<Record<string, ReactionCounts>>({});
  const countsOf = (id: string): ReactionCounts => mine[id] ?? counts.find((c) => c.data?.[id])?.data?.[id] ?? { counts: {}, mine: [] };
  const [burst, setBurst] = React.useState<string | null>(null);
  const toggleLike = async (id: string, only?: 'on') => {
    if (!signedIn) return;
    const cur = countsOf(id);
    const liked = cur.mine.includes(HEART);
    if (only === 'on' && liked) return;
    const n = cur.counts[HEART] ?? 0;
    setMine((m) => ({ ...m, [id]: { counts: { ...cur.counts, [HEART]: Math.max(0, n + (liked ? -1 : 1)) }, mine: liked ? cur.mine.filter((x) => x !== HEART) : [...cur.mine, HEART] } }));
    try {
      const res = await reactions.toggle(source.entity, id, HEART);
      setMine((m) => ({ ...m, [id]: res }));
    } catch {
      setMine((m) => ({ ...m, [id]: cur }));
      toast.error(t('el.feed.likeFailed'));
    }
  };

  // the next page as the end comes into view
  React.useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting) && feed.hasNextPage && !feed.isFetchingNextPage && !feed.isFetchNextPageError) void feed.fetchNextPage();
    }, { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [feed.hasNextPage, feed.isFetchingNextPage, feed.isFetchNextPageError, feed.fetchNextPage, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const showNew = async () => {
    await qc.resetQueries({ queryKey: key });
    root.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    requestAnimationFrame(() => feedRef.current?.querySelector<HTMLElement>('article')?.focus({ preventScroll: true }));
  };

  // the feed pattern: Page Down / Page Up between posts, Ctrl+End past the feed, Ctrl+Home before it
  const onKey = (e: React.KeyboardEvent) => {
    const posts = [...(feedRef.current?.querySelectorAll<HTMLElement>(':scope > article, :scope > li > article') ?? [])];
    const cur = posts.findIndex((p) => p.contains(document.activeElement));
    const go = (i: number) => {
      e.preventDefault();
      posts[i]?.focus();
    };
    if (e.key === 'PageDown') go(Math.min(posts.length - 1, cur + 1));
    else if (e.key === 'PageUp') go(Math.max(0, cur - 1));
    else if (e.key === 'End' && e.ctrlKey) {
      e.preventDefault();
      after.current?.querySelector<HTMLElement>('button, a')?.focus() ?? after.current?.focus();
    } else if (e.key === 'Home' && e.ctrlKey) {
      e.preventDefault();
      root.current?.focus();
    }
  };

  const heading = label ?? t('el.feed.label');
  if (params === null || feed.isLoading) {
    return (
      <div role="status" aria-busy aria-label={t('el.feed.loading')} data-variant={variant} {...part(EL, 'root', parts, cn(variant === 'media' ? 'grid grid-cols-2 gap-1 sm:grid-cols-3' : 'mx-auto grid w-full max-w-xl gap-4', className), 'loading')} data-studio={studio}>
        {Array.from({ length: variant === 'media' ? 6 : 3 }, (_, i) =>
          variant === 'media' ? (
            <span key={i} className="aspect-square animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
          ) : (
            <span key={i} className="grid gap-3 rounded-xl border border-border bg-card p-4">
              <span className="flex items-center gap-3">
                <span className="size-10 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
                <span className="h-3 w-32 animate-pulse rounded bg-muted motion-reduce:animate-none" />
              </span>
              <span className="h-3 w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
              <span className="h-3 w-2/3 animate-pulse rounded bg-muted motion-reduce:animate-none" />
              {variant === 'cards' ? <span className="aspect-[4/3] animate-pulse rounded-lg bg-muted motion-reduce:animate-none" /> : null}
            </span>
          ),
        )}
      </div>
    );
  }
  if (feed.isError && !rows.length) {
    return (
      <div role="alert" data-variant={variant} {...part(EL, 'root', parts, cn('mx-auto grid w-full max-w-xl justify-items-center gap-3 rounded-xl border border-border bg-card p-8 text-center', className), 'error')} data-studio={studio}>
        <p className="text-sm font-medium text-foreground">{t('el.feed.failed')}</p>
        <button type="button" onClick={() => void feed.refetch()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
          <RotateCcw aria-hidden className="size-4" />
          {t('el.feed.retry')}
        </button>
      </div>
    );
  }
  if (!rows.length) {
    return (
      <div data-variant={variant} {...part(EL, 'root', parts, cn('mx-auto grid w-full max-w-xl justify-items-center gap-2 rounded-xl border border-dashed border-border p-10 text-center', className), 'empty')} data-studio={studio}>
        <MessageCircle aria-hidden className="size-7 text-muted-foreground" />
        <p className="text-sm font-medium text-foreground">{t('el.feed.empty')}</p>
        <p className="text-xs text-muted-foreground">{t('el.feed.emptyHint')}</p>
      </div>
    );
  }

  const likeBtn = (id: string, small: boolean, onDark = false) => {
    if (!like) return null;
    const c = countsOf(id);
    const n = c.counts[HEART] ?? 0;
    const liked = c.mine.includes(HEART);
    return (
      <button
        type="button"
        onClick={() => void toggleLike(id)}
        disabled={!signedIn}
        aria-pressed={liked}
        aria-label={signedIn ? t('el.feed.like') : t('el.feed.signInToLike')}
        aria-describedby={`${baseId}-${id}-likes`}
        {...part(EL, 'like', parts, cn('group/like inline-flex items-center gap-1.5 rounded-full font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default motion-reduce:transition-none', small ? 'h-8 px-2 text-xs' : 'h-9 px-3 text-sm', onDark ? 'text-white hover:bg-white/15' : 'text-muted-foreground hover:bg-muted hover:text-foreground', liked && (onDark ? 'text-white' : 'text-danger hover:text-danger')), liked ? 'on' : 'off')}
      >
        <Heart aria-hidden className={cn(small ? 'size-4' : 'size-[1.125rem]', 'transition-transform group-active/like:scale-90 motion-reduce:transition-none', liked && 'fill-current')} />
        <span id={`${baseId}-${id}-likes`} className="tabular-nums">
          <span aria-hidden>{n ? n.toLocaleString() : ''}</span>
          <span className="sr-only">{tn('el.feed.likes', n)}</span>
        </span>
      </button>
    );
  };
  const commentLink = (row: ViewRow, small: boolean, onDark = false) => {
    const href = to?.(row);
    if (!href) return null;
    const raw = comments?.(row);
    const n = raw === undefined || raw === null || raw === '' ? null : Number(raw);
    return (
      <Link href={href} aria-label={n === null ? t('el.feed.openComments') : tn('el.feed.comments', n)} {...part(EL, 'comments', parts, cn('inline-flex items-center gap-1.5 rounded-full font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none', small ? 'h-8 px-2 text-xs' : 'h-9 px-3 text-sm', onDark ? 'text-white hover:bg-white/15' : 'text-muted-foreground hover:bg-muted hover:text-foreground'))}>
        <MessageCircle aria-hidden className={small ? 'size-4' : 'size-[1.125rem]'} />
        {n !== null && Number.isFinite(n) ? <span className="tabular-nums">{n.toLocaleString()}</span> : null}
      </Link>
    );
  };
  const timeOf = (row: ViewRow, cls: string) => {
    const when = row[at];
    if (!when) return null;
    const href = to?.(row);
    const el = (
      <time dateTime={String(when)} title={formatDateTime(when)} {...part(EL, 'time', parts, cls)}>
        {timeAgo(when)}
      </time>
    );
    return href ? (
      <Link href={href} className="rounded outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
        {el}
      </Link>
    ) : (
      el
    );
  };
  const pics = (id: string, urls: string[], alt: string, cls: string) => (
    <div
      onDoubleClick={() => {
        if (!like || !signedIn) return;
        void toggleLike(id, 'on');
        setBurst(id);
        setTimeout(() => setBurst((b) => (b === id ? null : b)), 800);
      }}
      {...part(EL, 'media', parts, cn('relative grid gap-0.5 overflow-hidden bg-muted', urls.length > 1 && 'grid-cols-2', cls))}
    >
      {urls.map((u, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={u + i} src={imageUrl(u, urls.length > 1 ? 700 : 1200)} alt={urls.length > 1 ? t('el.feed.photoOf', { at: String(i + 1), count: String(urls.length), title: alt }) : alt} loading="lazy" className={cn('size-full object-cover', urls.length === 1 ? 'max-h-[34rem]' : 'aspect-square', urls.length === 3 && i === 0 && 'row-span-2 aspect-auto')} />
      ))}
      {burst === id ? (
        <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center motion-reduce:hidden">
          <Heart className="size-24 animate-ping fill-white text-white drop-shadow-lg [animation-iteration-count:1]" />
        </span>
      ) : null}
    </div>
  );

  const posts = rows.map((row, i) => {
    const id = String(row.id);
    const who = author?.(row) ?? '';
    const face = avatar ? (() => {
      const f = asFile(avatar(row));
      return f ? (fileHref(f, 96) ?? undefined) : undefined;
    })() : undefined;
    const heading_ = title?.(row) ?? '';
    const words = text?.(row) ?? '';
    const urls = image ? filesOf(row[image]) : [];
    const ids = { who: `${baseId}-${id}-who`, words: `${baseId}-${id}-words` };
    const common = {
      'aria-posinset': i + 1,
      'aria-setsize': feed.hasNextPage ? total || -1 : rows.length,
      'aria-labelledby': who ? ids.who : undefined,
      'aria-label': who ? undefined : heading_ || t('el.feed.post'),
      'aria-describedby': words ? ids.words : undefined,
      tabIndex: 0,
    };
    if (variant === 'media') {
      return (
        <article key={id} {...common} {...part(EL, 'post', parts, 'group/post relative aspect-square overflow-hidden rounded-md bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2')}>
          {urls.length ? (
            <>
              {pics(id, urls.slice(0, 1), heading_ || words || who, 'absolute inset-0')}
              {urls.length > 1 ? <Images aria-label={t('el.feed.photos', { count: String(urls.length) })} className="absolute end-2 top-2 size-4 text-white drop-shadow" /> : null}
            </>
          ) : (
            <span className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-muted to-primary/15 p-4 text-center">
              <span className="line-clamp-6 text-sm font-medium text-foreground">{heading_ || words}</span>
            </span>
          )}
          <div {...part(EL, 'overlay', parts, 'absolute inset-0 flex flex-col justify-end gap-1.5 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-3 text-white opacity-0 transition-opacity duration-200 group-hover/post:opacity-100 group-focus-within/post:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100')}>
            <div className="flex min-w-0 items-center gap-2 text-xs">
              {who ? <Face name={who} src={face} cls="size-6 ring-1 ring-white/50" /> : null}
              {who ? <span id={ids.who} className="truncate font-semibold">{who}</span> : null}
              {timeOf(row, 'shrink-0 text-white/75')}
            </div>
            {urls.length && (heading_ || words) ? <p id={ids.words} className="line-clamp-2 text-xs text-white/90">{heading_ || words}</p> : null}
            <div className="-ms-2 flex items-center">
              {likeBtn(id, true, true)}
              {commentLink(row, true, true)}
            </div>
          </div>
        </article>
      );
    }
    if (variant === 'compact') {
      return (
        <article key={id} {...common} {...part(EL, 'post', parts, 'flex gap-3 p-3 outline-none focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-4')}>
          {who ? <Face name={who} src={face} cls="size-9" /> : null}
          <div className="grid min-w-0 flex-1 content-start gap-1">
            <div className="flex min-w-0 items-baseline gap-1.5 text-sm">
              {who ? <span id={ids.who} {...part(EL, 'author', parts, 'truncate font-semibold text-foreground')}>{who}</span> : null}
              {timeOf(row, 'shrink-0 text-xs text-muted-foreground')}
            </div>
            {heading_ ? <h3 {...part(EL, 'title', parts, 'text-sm font-semibold text-foreground')}>{to ? <Link href={to(row)} className="rounded outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">{heading_}</Link> : heading_}</h3> : null}
            {words ? <Words text={words} lines={2} id={ids.words} parts={parts} /> : null}
            <div className="-ms-2 flex items-center">
              {likeBtn(id, true)}
              {commentLink(row, true)}
            </div>
          </div>
          {urls.length ? (
            <span className="relative shrink-0">
              {pics(id, urls.slice(0, 1), heading_ || words || who, 'size-16 rounded-lg sm:size-20')}
              {urls.length > 1 ? <span className="absolute -bottom-1 -end-1 rounded-full border border-border bg-card px-1.5 text-[10px] font-semibold tabular-nums text-foreground">{`+${urls.length - 1}`}</span> : null}
            </span>
          ) : null}
        </article>
      );
    }
    return (
      <article key={id} {...common} {...part(EL, 'post', parts, 'overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
        <header {...part(EL, 'head', parts, 'flex items-center gap-3 p-[var(--ds-pad,1rem)] pb-2')}>
          {who ? <Face name={who} src={face} cls="size-10" /> : null}
          <div className="grid min-w-0">
            {who ? <span id={ids.who} {...part(EL, 'author', parts, 'truncate text-sm font-semibold text-foreground')}>{who}</span> : null}
            {timeOf(row, 'text-xs text-muted-foreground')}
          </div>
        </header>
        <div className="grid gap-1.5 px-[var(--ds-pad,1rem)] pb-3">
          {heading_ ? <h3 {...part(EL, 'title', parts, 'text-base font-semibold text-foreground')}>{to ? <Link href={to(row)} className="rounded outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">{heading_}</Link> : heading_}</h3> : null}
          {words ? <Words text={words} lines={4} id={ids.words} parts={parts} /> : null}
        </div>
        {urls.length ? pics(id, urls, heading_ || words || who, '') : null}
        {like || to ? (
          <footer {...part(EL, 'actions', parts, 'flex items-center gap-1 border-t border-border px-2 py-1')}>
            {likeBtn(id, false)}
            {commentLink(row, false)}
          </footer>
        ) : null}
      </article>
    );
  });

  return (
    <section ref={root} tabIndex={-1} aria-label={heading} data-variant={variant} {...part(EL, 'root', parts, cn('relative outline-none', variant !== 'media' && 'mx-auto w-full max-w-xl', className))} data-studio={studio}>
      {fresh ? (
        <div className="pointer-events-none sticky top-3 z-20 flex justify-center">
          <button type="button" onClick={() => void showNew()} {...part(EL, 'newPosts', parts, 'pointer-events-auto inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-lg outline-none animate-in fade-in-0 slide-in-from-top-2 hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:animate-none ds-pill')}>
            <ArrowUp aria-hidden className="size-4" />
            {freshCount > 0 ? tn('el.feed.newCount', freshCount) : t('el.feed.newPosts')}
          </button>
        </div>
      ) : null}
      <div
        ref={feedRef}
        role="feed"
        aria-busy={feed.isFetching}
        aria-label={heading}
        onKeyDown={onKey}
        {...part(EL, 'list', parts, variant === 'media' ? 'grid grid-cols-2 gap-1 sm:grid-cols-3 sm:gap-2' : variant === 'compact' ? 'divide-y divide-border overflow-hidden rounded-xl border border-border bg-card' : 'grid gap-4')}
      >
        {posts}
      </div>
      <div ref={sentinel} aria-hidden className="h-px" />
      <div ref={after} tabIndex={-1} {...part(EL, 'end', parts, 'flex justify-center py-4 outline-none')}>
        {feed.isFetchingNextPage ? (
          <span role="status" className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
            {t('el.feed.loadingMore')}
          </span>
        ) : feed.isFetchNextPageError ? (
          <span role="alert" className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            {t('el.feed.moreFailed')}
            <button type="button" onClick={() => void feed.fetchNextPage()} className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
              <RotateCcw aria-hidden className="size-3.5" />
              {t('el.feed.retry')}
            </button>
          </span>
        ) : feed.hasNextPage ? (
          <button type="button" onClick={() => void feed.fetchNextPage()} {...part(EL, 'more', parts, 'inline-flex h-9 items-center rounded-full border border-border bg-background px-4 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring ds-pill')}>
            {t('el.feed.loadMore')}
          </button>
        ) : (
          <span className="text-xs text-muted-foreground">{t('el.feed.caughtUp')}</span>
        )}
      </div>
    </section>
  );
}
