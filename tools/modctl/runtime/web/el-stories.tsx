'use client';

/**
 * Kit element `stories`: short updates told in pictures, as in Instagram. The rows of a `source` (a picture, a caption, a
 * time) are grouped by person or topic (`group`); each group is a circle, a card or the latest one on a banner, ringed
 * while it has stories this person hasn't seen. Opening one fills the screen: a bar per story fills as it plays (5 seconds
 * each), then the next one comes, and the next group after the last. Tap the right side or press → for the next, the left
 * side or ← for the one before; hold it, hover its caption, or focus its link to pause (Space pauses too); swipe down or
 * press Escape to close. What each person has seen is remembered (remember.ts), so the rings follow them.
 *
 * Variants: `circles` (round faces in a row that scrolls), `cards` (tall rounded cards showing each group's first picture)
 * and `strip` (one wide banner with the newest story, and dots for the next few).
 */
import * as React from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, ImageOff, Pause, Play, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { initials, part, tintOf, usePrefersReducedMotion, type ElBase } from './el-kit';
import { enumLabel, formatDateTime, recordLabel, timeAgo } from './format';
import { imageUrl } from './image';
import { asFile, fileHref } from './kinds';
import { useRemembered } from './remember';
import { entity as entitySpec } from './spec';
import { t } from './text';
import { useViewList, type ViewQuery, type ViewRow } from './view-hooks';

const EL = 'stories';
const SEEN_KEEP = 400;

interface Story {
  id: string;
  img?: string;
  title: string;
  text: string;
  at?: unknown;
  to?: string;
}
interface Group {
  key: string;
  label: string;
  avatar?: string;
  stories: Story[];
  latest: number;
}

export interface StoriesProps extends ElBase {
  source: ViewQuery;
  image?: string;
  title?: (r: ViewRow) => string;
  text?: (r: ViewRow) => string;
  at?: string;
  group?: string;
  avatar?: (r: ViewRow) => unknown;
  to?: (r: ViewRow) => string;
  duration?: number;
  label?: string;
}

const urlOf = (v: unknown, w: number) => {
  const f = asFile(Array.isArray(v) ? v[0] : v);
  return f ? (fileHref(f, w) ?? undefined) : undefined;
};
const when = (v: unknown) => {
  const n = v ? new Date(String(v)).getTime() : NaN;
  return Number.isFinite(n) ? n : 0;
};

/** One face: the group's avatar, its first picture, or its initials on a tint. */
function Face({ g, cls }: { g: Group; cls?: string }) {
  const src = g.avatar ?? g.stories[0]?.img;
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={imageUrl(src, 160)} alt="" className={cn('size-full rounded-full object-cover', cls)} />
  ) : (
    <span aria-hidden className={cn('flex size-full items-center justify-center rounded-full text-sm font-semibold text-foreground', tintOf(g.label), cls)}>
      {initials(g.label)}
    </span>
  );
}

function Viewer({
  groups,
  start,
  seen,
  markSeen,
  onClose,
  seconds,
  parts,
}: {
  groups: Group[];
  start: { g: number; s: number };
  seen: Set<string>;
  markSeen: (id: string) => void;
  onClose: () => void;
  seconds: number;
  parts?: Record<string, string>;
}) {
  const reduced = usePrefersReducedMotion();
  const [at, setAt] = React.useState(start);
  const [elapsed, setElapsed] = React.useState(0);
  const [userPaused, setUserPaused] = React.useState(false);
  const [held, setHeld] = React.useState(false);
  const [hover, setHover] = React.useState(false);
  const [focusIn, setFocusIn] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [broken, setBroken] = React.useState(false);
  const press = React.useRef<{ x: number; y: number; t: number } | null>(null);
  const stage = React.useRef<HTMLDivElement>(null);
  const g = groups[at.g];
  const story = g.stories[at.s];
  const total = seconds * 1000;
  // with reduced motion a story stays until it is moved on
  React.useEffect(() => setUserPaused(reduced), [reduced]);
  const paused = userPaused || held || hover || focusIn || (!!story.img && !loaded && !broken);

  const next = React.useCallback(() => {
    setElapsed(0);
    if (at.s < groups[at.g].stories.length - 1) return setAt({ g: at.g, s: at.s + 1 });
    if (at.g < groups.length - 1) {
      const first = groups[at.g + 1].stories.findIndex((s) => !seen.has(s.id));
      return setAt({ g: at.g + 1, s: first < 0 ? 0 : first });
    }
    onClose();
  }, [at, groups, onClose, seen]);
  const prev = React.useCallback(() => {
    setElapsed(0);
    if (at.s > 0) setAt({ g: at.g, s: at.s - 1 });
    else if (at.g > 0) setAt({ g: at.g - 1, s: groups[at.g - 1].stories.length - 1 });
  }, [at, groups]);
  const jumpGroup = (d: number) => {
    const ng = at.g + d;
    if (ng < 0) return;
    if (ng >= groups.length) return onClose();
    setElapsed(0);
    setAt({ g: ng, s: 0 });
  };

  React.useEffect(() => {
    setLoaded(false);
    setBroken(false);
    setElapsed(0);
    markSeen(story.id);
    // the next picture, ready before it is asked for
    const after = g.stories[at.s + 1] ?? groups[at.g + 1]?.stories[0];
    if (after?.img) new Image().src = imageUrl(after.img, 1080);
  }, [story.id]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (paused) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setElapsed((e) => e + dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, story.id]);
  React.useEffect(() => {
    if (elapsed >= total) next();
  }, [elapsed, total, next]);
  // a hidden tab doesn't play stories
  React.useEffect(() => {
    const on = () => document.visibilityState === 'hidden' && setUserPaused(true);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  const rtl = typeof document !== 'undefined' && document.dir === 'rtl';
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') rtl ? prev() : next();
    else if (e.key === 'ArrowLeft') rtl ? next() : prev();
    else if (e.key === 'ArrowDown') jumpGroup(1);
    else if (e.key === 'ArrowUp') jumpGroup(-1);
    else if ((e.key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON' && (e.target as HTMLElement).tagName !== 'A') || e.key.toLowerCase() === 'k') setUserPaused((p) => !p);
    else return;
    e.preventDefault();
  };
  const ratio = Math.min(1, elapsed / total);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        onKeyDown={onKey}
        aria-roledescription={t('el.stories.viewer')}
        {...part(EL, 'viewer', parts, 'flex h-svh max-h-svh w-screen max-w-none items-center justify-center gap-0 rounded-none border-0 bg-[var(--scrim,#000)] p-0 text-white sm:max-w-none')}
      >
        <DialogTitle className="sr-only">{g.label}</DialogTitle>
        <DialogDescription className="sr-only">{t('el.stories.help')}</DialogDescription>
        <button type="button" onClick={() => jumpGroup(-1)} disabled={at.g === 0} aria-label={t('el.stories.prevGroup')} className="absolute start-4 top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 outline-none hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white disabled:opacity-0 md:inline-flex">
          <ChevronLeft aria-hidden className="size-5 rtl:rotate-180" />
        </button>
        <button type="button" onClick={() => jumpGroup(1)} aria-label={t('el.stories.nextGroup')} className="absolute end-4 top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 outline-none hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white md:inline-flex">
          <ChevronRight aria-hidden className="size-5 rtl:rotate-180" />
        </button>
        <div ref={stage} {...part(EL, 'story', parts, 'relative flex h-full w-full flex-col overflow-hidden bg-black sm:h-[min(100svh,56rem)] sm:w-auto sm:max-w-full sm:aspect-[9/16] sm:rounded-2xl')} aria-live="polite">
          {/* the picture, its blurred self filling the frame behind it */}
          <div
            className="absolute inset-0 touch-none select-none"
            onPointerDown={(e) => {
              press.current = { x: e.clientX, y: e.clientY, t: performance.now() };
              setHeld(true);
            }}
            onPointerUp={(e) => {
              setHeld(false);
              const p = press.current;
              press.current = null;
              if (!p) return;
              const dx = e.clientX - p.x;
              const dy = e.clientY - p.y;
              if (dy > 80 && Math.abs(dy) > Math.abs(dx)) return onClose();
              if (Math.abs(dx) > 60) return jumpGroup(dx < 0 !== rtl ? 1 : -1);
              if (performance.now() - p.t > 280) return;
              const r = e.currentTarget.getBoundingClientRect();
              const left = (e.clientX - r.left) / r.width < 0.3;
              if (left !== rtl) prev();
              else next();
            }}
            onPointerCancel={() => ((press.current = null), setHeld(false))}
          >
            {story.img && !broken ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img aria-hidden src={imageUrl(story.img, 200)} alt="" className="absolute inset-0 size-full scale-110 object-cover opacity-50 blur-2xl" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  key={story.id}
                  src={imageUrl(story.img, 1080)}
                  alt={story.title || g.label}
                  draggable={false}
                  onLoad={() => setLoaded(true)}
                  onError={() => setBroken(true)}
                  {...part(EL, 'image', parts, cn('relative size-full object-contain transition-opacity duration-300 motion-reduce:transition-none', loaded ? 'opacity-100' : 'opacity-0'))}
                />
                {!loaded ? <span aria-hidden className="absolute inset-0 animate-pulse bg-white/5 motion-reduce:animate-none" /> : null}
              </>
            ) : story.img && broken ? (
              <span className="flex size-full flex-col items-center justify-center gap-2 text-sm text-white/70">
                <ImageOff aria-hidden className="size-8" />
                {t('el.stories.imageFailed')}
              </span>
            ) : (
              <span {...part(EL, 'textStory', parts, 'flex size-full items-center justify-center bg-gradient-to-br from-primary via-chart-3 to-chart-1 p-10 text-center text-2xl font-semibold text-primary-foreground')}>{story.title || story.text}</span>
            )}
          </div>
          {/* the bars, the group and the time, close */}
          <div className="pointer-events-none relative z-10 grid gap-3 bg-gradient-to-b from-black/60 to-transparent px-3 pb-8 pt-3">
            <div aria-hidden {...part(EL, 'progress', parts, 'flex gap-1')}>
              {g.stories.map((s, i) => (
                <span key={s.id} className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/35">
                  <span className="block h-full rounded-full bg-white" style={{ width: `${i < at.s ? 100 : i > at.s ? 0 : ratio * 100}%` }} />
                </span>
              ))}
            </div>
            <div className="flex items-center gap-2.5">
              <span className="size-8 shrink-0 overflow-hidden rounded-full ring-1 ring-white/40">
                <Face g={g} />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                {g.label}
                {story.at ? (
                  <time dateTime={String(story.at)} title={formatDateTime(story.at)} className="ms-2 text-xs font-normal text-white/75">
                    {timeAgo(story.at)}
                  </time>
                ) : null}
              </span>
              <button type="button" onClick={() => setUserPaused((p) => !p)} aria-pressed={userPaused} aria-label={userPaused ? t('el.stories.play') : t('el.stories.pause')} {...part(EL, 'pause', parts, 'pointer-events-auto inline-flex size-9 items-center justify-center rounded-full outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white')}>
                {userPaused ? <Play aria-hidden className="size-4" fill="currentColor" /> : <Pause aria-hidden className="size-4" fill="currentColor" />}
              </button>
              <button type="button" onClick={onClose} aria-label={t('el.stories.close')} {...part(EL, 'close', parts, 'pointer-events-auto inline-flex size-9 items-center justify-center rounded-full outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white')}>
                <X aria-hidden className="size-5" />
              </button>
            </div>
          </div>
          <span className="sr-only">{t('el.stories.storyOf', { at: String(at.s + 1), count: String(g.stories.length), title: story.title || story.text })}</span>
          <div className="flex-1" />
          {story.img && (story.title || story.text || story.to) ? (
            <div
              onPointerEnter={() => setHover(true)}
              onPointerLeave={() => setHover(false)}
              onFocus={() => setFocusIn(true)}
              onBlur={() => setFocusIn(false)}
              {...part(EL, 'caption', parts, 'relative z-10 grid gap-1.5 bg-gradient-to-t from-black/75 via-black/40 to-transparent px-4 pb-6 pt-12')}
            >
              {story.title ? <p className="text-base font-semibold">{story.title}</p> : null}
              {story.text ? <p className="line-clamp-4 text-sm text-white/85">{story.text}</p> : null}
              {story.to ? (
                <Link href={story.to} onClick={onClose} {...part(EL, 'more', parts, 'mt-2 inline-flex h-10 w-max items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-black outline-none hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black ds-pill')}>
                  {t('el.stories.seeMore')}
                  <ChevronRight aria-hidden className="size-4 rtl:rotate-180" />
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ElStories({ v, variant = 'circles', studio, parts, className, source, image, title, text, at, group, avatar, to, duration = 5, label }: StoriesProps) {
  const q = React.useMemo<ViewQuery>(() => ({ ...source, sort: source.sort ?? `${at ?? 'createdAt'}:desc`, limit: source.limit ?? 60 }), [source, at]);
  const list = useViewList(q);
  const [seenRaw, remember] = useRemembered(`stories:${source.entity}`, !!v.user);
  const [seenLocal, setSeenLocal] = React.useState<string[]>([]);
  const seen = React.useMemo(() => new Set([...(Array.isArray(seenRaw) ? (seenRaw as string[]) : []), ...seenLocal]), [seenRaw, seenLocal]);
  const seenRef = React.useRef(seen);
  seenRef.current = seen;
  const [open, setOpen] = React.useState<{ g: number; s: number } | null>(null);
  const [focus, setFocus] = React.useState(0);
  const [preview, setPreview] = React.useState(0);
  const opener = React.useRef<HTMLElement | null>(null);
  const rowRef = React.useRef<HTMLUListElement>(null);
  const isEnum = !!group && entitySpec(source.entity).fields[group]?.type === 'enum';

  const groups: Group[] = React.useMemo(() => {
    const m = new Map<string, Group>();
    for (const row of list.rows) {
      const gv = group ? row[group] : undefined;
      const key = !group ? String(row.id) : gv && typeof gv === 'object' ? String((gv as ViewRow).id ?? JSON.stringify(gv)) : String(gv ?? '');
      const glabel = !group ? (title?.(row) || recordLabel(row)) : gv && typeof gv === 'object' ? recordLabel(gv) : isEnum && gv ? enumLabel(source.entity, group, String(gv)).text : String(gv ?? '') || t('el.stories.other');
      const story: Story = { id: String(row.id), img: image ? urlOf(row[image], 1080) : undefined, title: title?.(row) ?? '', text: text?.(row) ?? '', at: at ? row[at] : row.createdAt, to: to?.(row) };
      let g = m.get(key);
      if (!g) m.set(key, (g = { key, label: glabel, avatar: avatar ? urlOf(avatar(row), 160) : undefined, stories: [], latest: 0 }));
      g.stories.push(story);
      g.latest = Math.max(g.latest, when(story.at));
    }
    // oldest first within a group (they play in the order they were told); groups with something new first
    const out = [...m.values()].map((g) => ({ ...g, stories: [...g.stories].sort((a, b) => when(a.at) - when(b.at)) }));
    return out;
  }, [list.rows, group, image, title, text, at, avatar, to, isEnum, source.entity]);
  const unseen = (g: Group) => g.stories.some((s) => !seen.has(s.id));
  // the order is fixed when the rows (and what was seen before) arrive, so groups don't jump about as they are watched
  const ordered = React.useMemo(() => [...groups].sort((a, b) => Number(unseen(b)) - Number(unseen(a)) || b.latest - a.latest), [groups, seenRaw]); // eslint-disable-line react-hooks/exhaustive-deps

  const pending = React.useRef<string[]>([]);
  const markSeen = React.useCallback((id: string) => {
    if (seenRef.current.has(id)) return;
    pending.current.push(id);
    setSeenLocal((s) => [...s, id]);
  }, []);
  const flush = () => {
    if (!pending.current.length) return;
    const all = [...(Array.isArray(seenRaw) ? (seenRaw as string[]) : []), ...seenLocal, ...pending.current];
    pending.current = [];
    void remember([...new Set(all)].slice(-SEEN_KEEP));
  };
  const openAt = (gi: number) => {
    if (document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
    const g = ordered[gi];
    const first = g.stories.findIndex((s) => !seen.has(s.id));
    setOpen({ g: gi, s: first < 0 ? 0 : first });
  };
  const close = () => {
    setOpen(null);
    flush();
    const el = opener.current;
    opener.current = null;
    if (el) requestAnimationFrame(() => el.isConnected && el.focus());
  };
  const heading = label ?? t('el.stories.label');

  // ← → move along the row (one tab stop), Home and End to its ends
  const roving = (e: React.KeyboardEvent) => {
    const n = ordered.length;
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    let i = focus;
    if (e.key === 'ArrowRight') i = (focus + (rtl ? -1 : 1) + n) % n;
    else if (e.key === 'ArrowLeft') i = (focus + (rtl ? 1 : -1) + n) % n;
    else if (e.key === 'Home') i = 0;
    else if (e.key === 'End') i = n - 1;
    else return;
    e.preventDefault();
    setFocus(i);
    rowRef.current?.querySelectorAll<HTMLElement>('[data-part="item"]')[i]?.focus();
  };

  const viewer = open ? <Viewer groups={ordered} start={open} seen={seen} markSeen={markSeen} onClose={close} seconds={Math.max(2, duration)} parts={parts} /> : null;

  if (list.loading) {
    return (
      <div role="status" aria-busy aria-label={t('el.stories.loading')} data-variant={variant} {...part(EL, 'root', parts, cn('flex gap-4 overflow-hidden', className), 'loading')} data-studio={studio}>
        {variant === 'strip' ? (
          <span className="h-44 w-full animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />
        ) : (
          Array.from({ length: 6 }, (_, i) => <span key={i} className={cn('shrink-0 animate-pulse bg-muted motion-reduce:animate-none', variant === 'cards' ? 'aspect-[9/16] w-28 rounded-2xl' : 'size-[4.5rem] rounded-full')} />)
        )}
      </div>
    );
  }
  if (!ordered.length) {
    return (
      <p data-variant={variant} {...part(EL, 'root', parts, cn('rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground', className), list.error ? 'error' : 'empty')} data-studio={studio} role={list.error ? 'alert' : undefined}>
        {list.error ? t('el.stories.failed') : t('el.stories.empty')}
      </p>
    );
  }

  if (variant === 'strip') {
    // the newest few stories, whoever told them
    const latest = ordered
      .flatMap((g, gi) => g.stories.map((s, si) => ({ s, gi, si, g })))
      .sort((a, b) => when(b.s.at) - when(a.s.at))
      .slice(0, 5);
    const cur = latest[Math.min(preview, latest.length - 1)];
    const fresh = !seen.has(cur.s.id);
    return (
      <section aria-label={heading} data-variant={variant} {...part(EL, 'root', parts, cn('relative', className))} data-studio={studio}>
        <button
          type="button"
          onClick={() => {
            if (document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
            setOpen({ g: cur.gi, s: cur.si });
          }}
          aria-label={t('el.stories.openStory', { title: cur.s.title || cur.g.label })}
          {...part(EL, 'banner', parts, 'group/banner relative flex h-44 w-full items-end overflow-hidden rounded-2xl bg-muted text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:h-52')}
        >
          {cur.s.img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl(cur.s.img, 1400)} alt="" className="absolute inset-0 size-full object-cover transition-transform duration-700 group-hover/banner:scale-[1.03] motion-reduce:transition-none" />
          ) : (
            <span aria-hidden className="absolute inset-0 bg-gradient-to-br from-primary via-chart-3 to-chart-1" />
          )}
          <span aria-hidden className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-transparent" />
          <span className="relative grid max-w-xl gap-1.5 p-5 pb-9 text-white sm:p-6 sm:pb-10">
            <span className="flex items-center gap-2 text-xs font-medium text-white/85">
              <span className={cn('size-7 overflow-hidden rounded-full p-[2px]', fresh ? 'bg-gradient-to-tr from-primary to-chart-2' : 'bg-white/40')}>
                <Face g={cur.g} cls="border border-black/20" />
              </span>
              {cur.g.label}
              {cur.s.at ? <span className="text-white/70">{`· ${timeAgo(cur.s.at)}`}</span> : null}
              {fresh ? <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-foreground">{t('el.stories.new')}</span> : null}
            </span>
            {cur.s.title ? <span {...part(EL, 'title', parts, 'line-clamp-1 text-lg font-semibold sm:text-xl')}>{cur.s.title}</span> : null}
            {cur.s.text ? <span {...part(EL, 'text', parts, 'line-clamp-2 text-sm text-white/85')}>{cur.s.text}</span> : null}
          </span>
          <span aria-hidden className="absolute end-4 top-4 inline-flex h-8 items-center gap-1 rounded-full bg-white/90 px-3 text-xs font-semibold text-black ds-pill">
            <Play className="size-3" fill="currentColor" />
            {t('el.stories.watch')}
          </span>
        </button>
        {latest.length > 1 ? (
          <div role="group" aria-label={t('el.stories.latest')} {...part(EL, 'dots', parts, 'absolute inset-x-0 bottom-3 flex justify-center gap-1.5')}>
            {latest.map((x, i) => (
              <button
                key={x.s.id}
                type="button"
                onClick={() => setPreview(i)}
                aria-pressed={i === preview}
                aria-label={t('el.stories.showLatest', { at: String(i + 1), count: String(latest.length) })}
                className={cn('h-1.5 rounded-full outline-none transition-[width,background-color] focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none', i === preview ? 'w-5 bg-white' : 'w-1.5 bg-white/55 hover:bg-white/80')}
              />
            ))}
          </div>
        ) : null}
        {viewer}
      </section>
    );
  }

  const cards = variant === 'cards';
  return (
    <section aria-label={heading} data-variant={variant} {...part(EL, 'root', parts, cn('min-w-0', className))} data-studio={studio}>
      <ul ref={rowRef} role="list" onKeyDown={roving} {...part(EL, 'list', parts, cn('flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', cards ? 'snap-x gap-3 pb-1' : 'gap-4 px-0.5 py-1'))}>
        {ordered.map((g, i) => {
          const fresh = unseen(g);
          const name = fresh ? t('el.stories.openGroupNew', { name: g.label, count: String(g.stories.length) }) : t('el.stories.openGroup', { name: g.label, count: String(g.stories.length) });
          return (
            <li key={g.key} className={cn('shrink-0', cards && 'snap-start')}>
              {cards ? (
                <button
                  type="button"
                  tabIndex={i === focus ? 0 : -1}
                  onFocus={() => setFocus(i)}
                  onClick={() => openAt(i)}
                  aria-label={name}
                  {...part(EL, 'item', parts, cn('group/card relative block aspect-[9/16] w-28 overflow-hidden rounded-2xl bg-muted text-start outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring sm:w-32', fresh ? 'ring-2 ring-primary' : 'ring-1 ring-border'), fresh ? 'unseen' : 'seen')}
                >
                  {g.stories[0]?.img ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={imageUrl(g.stories[g.stories.length - 1].img!, 400)} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover/card:scale-105 motion-reduce:transition-none" />
                  ) : (
                    <span aria-hidden className="absolute inset-0 bg-gradient-to-br from-primary/70 to-chart-2/70" />
                  )}
                  <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25" />
                  <span className={cn('absolute start-2 top-2 size-9 rounded-full p-[2px]', fresh ? 'bg-gradient-to-tr from-primary to-chart-2' : 'bg-white/50')}>
                    <Face g={g} cls="border-2 border-black/30" />
                  </span>
                  <span {...part(EL, 'name', parts, 'absolute inset-x-2 bottom-2 line-clamp-2 text-xs font-semibold text-white')}>{g.label}</span>
                </button>
              ) : (
                <button
                  type="button"
                  tabIndex={i === focus ? 0 : -1}
                  onFocus={() => setFocus(i)}
                  onClick={() => openAt(i)}
                  aria-label={name}
                  {...part(EL, 'item', parts, 'group/circle grid w-[4.75rem] justify-items-center gap-1.5 rounded-xl p-0.5 text-center outline-none focus-visible:ring-2 focus-visible:ring-ring', fresh ? 'unseen' : 'seen')}
                >
                  <span {...part(EL, 'ring', parts, cn('size-[4.5rem] rounded-full p-[3px] transition-transform group-hover/circle:scale-105 motion-reduce:transition-none', fresh ? 'bg-gradient-to-tr from-primary via-chart-3 to-chart-2' : 'bg-border'))}>
                    <Face g={g} cls="border-[3px] border-background" />
                  </span>
                  <span {...part(EL, 'name', parts, cn('w-full truncate text-xs', fresh ? 'font-semibold text-foreground' : 'text-muted-foreground'))}>{g.label}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {viewer}
    </section>
  );
}
