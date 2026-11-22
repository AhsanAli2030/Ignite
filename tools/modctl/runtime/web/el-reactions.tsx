'use client';

/**
 * Kit element `reactions`: emoji reactions under a record (a post, a comment, an update). Counts come from the API's
 * reactions feature (`/reactions/:entity/:id`: the counts and which are mine); tapping one adds or takes back mine at
 * once (optimistic, put back if the server refuses), counts move gently (still, with reduced motion), and each
 * button says it in words ("3 people reacted with ❤️, including you"). Quick emoji first; "more" opens the full
 * picker (the `emoji` engine). Signed out, the counts show and a tap says to sign in.
 *
 * Variants (structure): `chips` (a pill per emoji with its count, then an add button), `bar` (one add button that
 * opens a quick row in line, the counts as small text beside it), `stack` (overlapping emoji bubbles and a total,
 * opening a list of every reaction with its count).
 */
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronLeft, Plus, RotateCcw, SmilePlus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { errorMessage, reactions, type ReactionCounts } from './api';
import { number, part, type ElBase } from './el-kit';
import { EmojiMore, QuickBar, rememberEmoji } from './el-emoji';
import { t, tn } from './text';

const EL = 'reactions';
const QUICK_REACT = ['❤️', '👍', '🎉', '😂', '😮', '🙏'];
const EMPTY: ReactionCounts = { counts: {}, mine: [] };

export function ElReactions({ v, record, entity, quick, max = 6, label, variant = 'chips', studio, parts, className }: ElBase & { record?: any; entity?: string; quick?: string[]; max?: number; label?: string }) {
  const id = React.useId();
  const qc = useQueryClient();
  const rid = record?.id ? String(record.id) : '';
  const key = React.useMemo(() => ['reactions', entity, rid], [entity, rid]);
  const q = useQuery({ queryKey: key, queryFn: () => reactions.one(entity!, rid), enabled: !!(entity && rid), staleTime: 30_000 });
  const [open, setOpen] = React.useState(false);
  const [full, setFull] = React.useState(false);
  const [expanded, setExpanded] = React.useState(false);
  const [said, setSaid] = React.useState('');
  const quickList = (quick?.length ? quick : QUICK_REACT).slice(0, 8);
  const data = q.data ?? EMPTY;
  const signedIn = v.user !== null;
  const heading = label ?? t('el.reactions.label');

  const words = (emoji: string, n: number, mine: boolean) => (mine ? tn('el.reactions.withYou', n, { emoji, others: n - 1 }) : tn('el.reactions.people', n, { emoji }));
  const toggle = async (emoji: string) => {
    if (!entity || !rid) return;
    if (!signedIn) {
      toast(t('el.reactions.signIn'));
      return;
    }
    const prev = (qc.getQueryData<ReactionCounts>(key) ?? EMPTY) as ReactionCounts;
    const was = prev.mine.includes(emoji);
    const counts = { ...prev.counts, [emoji]: Math.max(0, (prev.counts[emoji] ?? 0) + (was ? -1 : 1)) };
    if (!counts[emoji]) delete counts[emoji];
    qc.setQueryData<ReactionCounts>(key, { counts, mine: was ? prev.mine.filter((x) => x !== emoji) : [...prev.mine, emoji] });
    setSaid(was ? t('el.reactions.removed', { emoji }) : t('el.reactions.added', { emoji }));
    if (!was) rememberEmoji(emoji);
    try {
      const res = await reactions.toggle(entity, rid, emoji);
      if (res && typeof res === 'object' && 'counts' in res) qc.setQueryData(key, res);
    } catch (err) {
      qc.setQueryData(key, prev);
      setSaid('');
      toast.error(errorMessage(err, t('el.reactions.failed')));
    }
  };
  if (!entity) return null;

  // the reactions there are, the most first (ties in the quick order)
  const order = (e: string) => {
    const i = quickList.indexOf(e);
    return i < 0 ? 99 : i;
  };
  const list = Object.entries(data.counts)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || order(a[0]) - order(b[0]));
  const total = list.reduce((s, [, n]) => s + n, 0);
  const mineOf = (e: string) => data.mine.includes(e);

  const count = (n: number) => (
    <span key={n} aria-hidden {...part(EL, 'count', parts, 'tabular-nums motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200')}>
      {number(n)}
    </span>
  );
  const chip = (e: string, n: number, small?: boolean) => {
    const mine = mineOf(e);
    return (
      <button
        key={e}
        type="button"
        aria-pressed={mine}
        aria-label={words(e, n, mine)}
        onClick={() => void toggle(e)}
        {...part(
          EL,
          'chip',
          parts,
          cn(
            'inline-flex items-center gap-1 rounded-full border text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:active:scale-95',
            small ? 'h-7 px-2 text-xs' : 'h-8 px-2.5',
            mine ? 'border-primary/50 bg-primary/10 text-primary' : 'border-border bg-background text-foreground hover:bg-muted',
          ),
          mine ? 'mine' : undefined,
        )}
      >
        <span aria-hidden className={small ? 'text-sm' : 'text-base'}>
          {e}
        </span>
        {count(n)}
      </button>
    );
  };
  // the add popover: the quick row, then the full picker on "more"
  const adder = (trigger: React.ReactNode) => (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setFull(false);
      }}
    >
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className={cn('p-1', full ? 'w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden p-0' : 'w-auto')}>
        {full ? (
          <div className="grid">
            <button type="button" onClick={() => setFull(false)} className="m-1 inline-flex h-8 w-fit items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <ChevronLeft aria-hidden className="size-3.5" />
              {t('el.reactions.back')}
            </button>
            <EmojiMore
              el={EL}
              parts={parts}
              onPick={(e) => {
                setOpen(false);
                setFull(false);
                void toggle(e);
              }}
            />
          </div>
        ) : (
          <QuickBar
            el={EL}
            parts={parts}
            emoji={quickList}
            label={t('el.reactions.quick')}
            pressed={mineOf}
            describe={(e) => (mineOf(e) ? t('el.reactions.takeBack', { emoji: e }) : t('el.reactions.reactWith', { emoji: e }))}
            onPick={(e) => {
              setOpen(false);
              void toggle(e);
            }}
            more={
              <button type="button" tabIndex={-1} onClick={() => setFull(true)} {...part(EL, 'more', parts, 'inline-flex size-10 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
                <Plus aria-hidden className="size-4" />
                <span className="sr-only">{t('el.reactions.more')}</span>
              </button>
            }
          />
        )}
      </PopoverContent>
    </Popover>
  );
  const addBtn = (cls: string, withWords?: boolean) => (
    <button type="button" aria-haspopup="dialog" aria-expanded={open} {...part(EL, 'add', parts, cn('inline-flex items-center justify-center gap-1.5 rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', cls))}>
      <SmilePlus aria-hidden className="size-4" />
      <span className={withWords ? 'text-sm font-medium' : 'sr-only'}>{t('el.reactions.add')}</span>
    </button>
  );
  const live = (
    <span role="status" aria-live="polite" className="sr-only">
      {said}
    </span>
  );
  const rootProps = (state: string) => ({ role: 'group' as const, 'aria-labelledby': `${id}-label`, 'aria-busy': q.isLoading || undefined, 'data-variant': variant, ...part(EL, 'root', parts, cn('flex flex-wrap items-center gap-1.5', className), state), 'data-studio': studio });
  const srLabel = (
    <span id={`${id}-label`} className="sr-only">
      {heading}
    </span>
  );
  if (q.isLoading)
    return (
      <div {...rootProps('loading')}>
        {srLabel}
        {[0, 1, 2].map((i) => (
          <span key={i} aria-hidden className="h-8 w-12 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
        ))}
      </div>
    );
  if (q.isError)
    return (
      <div {...rootProps('error')}>
        {srLabel}
        <button type="button" onClick={() => void q.refetch()} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <RotateCcw aria-hidden className="size-3.5" />
          {t('el.reactions.retry')}
        </button>
      </div>
    );

  if (variant === 'bar')
    return (
      <div {...rootProps(expanded ? 'open' : list.length ? 'some' : 'none')}>
        {srLabel}
        <button type="button" aria-expanded={expanded} aria-controls={`${id}-bar`} onClick={() => setExpanded(!expanded)} {...part(EL, 'add', parts, cn('inline-flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', expanded && 'bg-muted text-foreground'))}>
          <SmilePlus aria-hidden className="size-4" />
          <span className="sr-only">{t('el.reactions.add')}</span>
        </button>
        <div id={`${id}-bar`} hidden={!expanded} {...part(EL, 'bar', parts, 'rounded-full border border-border bg-card p-0.5 shadow-sm motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-left-2')}>
          {expanded ? (
            <QuickBar
              el={EL}
              parts={parts}
              emoji={quickList}
              size="sm"
              label={t('el.reactions.quick')}
              pressed={mineOf}
              describe={(e) => (mineOf(e) ? t('el.reactions.takeBack', { emoji: e }) : t('el.reactions.reactWith', { emoji: e }))}
              onPick={(e) => {
                setExpanded(false);
                void toggle(e);
              }}
              more={adder(
                <button type="button" tabIndex={-1} onClick={() => setFull(true)} {...part(EL, 'more', parts, 'inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
                  <Plus aria-hidden className="size-4" />
                  <span className="sr-only">{t('el.reactions.more')}</span>
                </button>,
              )}
            />
          ) : null}
        </div>
        {list.length ? (
          <span {...part(EL, 'counts', parts, 'inline-flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground')}>
            {list.slice(0, max).map(([e, n]) => (
              <button key={e} type="button" aria-pressed={mineOf(e)} aria-label={words(e, n, mineOf(e))} onClick={() => void toggle(e)} className={cn('inline-flex items-center gap-0.5 rounded px-1 py-0.5 transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', mineOf(e) && 'font-semibold text-primary')}>
                <span aria-hidden>{e}</span>
                {count(n)}
              </button>
            ))}
            {list.length > max ? <span>{t('el.reactions.moreCount', { n: list.length - max })}</span> : null}
          </span>
        ) : !expanded ? (
          <span className="text-xs text-muted-foreground">{t('el.reactions.beFirst')}</span>
        ) : null}
        {live}
      </div>
    );

  if (variant === 'stack') {
    const top = list.slice(0, Math.min(3, max));
    const meToo = data.mine.length > 0;
    return (
      <div {...rootProps(list.length ? 'some' : 'none')}>
        {srLabel}
        <Popover
          open={open}
          onOpenChange={(o) => {
            setOpen(o);
            if (!o) setFull(false);
          }}
        >
          <PopoverTrigger asChild>
            <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={list.length ? tn(meToo ? 'el.reactions.totalYou' : 'el.reactions.total', total) : t('el.reactions.add')} {...part(EL, 'stack', parts, 'group inline-flex h-9 items-center gap-2 rounded-full border border-border bg-background ps-1 pe-3 text-sm text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
              {top.length ? (
                <span aria-hidden className="flex">
                  {top.map(([e], i) => (
                    <span key={e} {...part(EL, 'bubble', parts, cn('flex size-7 items-center justify-center rounded-full bg-card text-base shadow-sm ring-2 ring-background', i > 0 && '-ms-2'))} style={{ zIndex: 3 - i }}>
                      {e}
                    </span>
                  ))}
                </span>
              ) : (
                <span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <SmilePlus className="size-4" />
                </span>
              )}
              <span aria-hidden {...part(EL, 'total', parts, cn('tabular-nums', meToo && 'font-semibold text-primary'))}>
                {list.length ? (meToo ? tn('el.reactions.youAnd', total - 1) : number(total)) : t('el.reactions.react')}
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className={cn('p-0', full ? 'w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden' : 'w-64')}>
            {full ? (
              <div className="grid">
                <button type="button" onClick={() => setFull(false)} className="m-1 inline-flex h-8 w-fit items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <ChevronLeft aria-hidden className="size-3.5" />
                  {t('el.reactions.back')}
                </button>
                <EmojiMore
                  el={EL}
                  parts={parts}
                  onPick={(e) => {
                    setFull(false);
                    void toggle(e);
                  }}
                />
              </div>
            ) : (
              <div className="grid gap-1 p-1">
                {list.length ? (
                  <ul {...part(EL, 'list', parts, 'grid max-h-60 overflow-y-auto')}>
                    {list.map(([e, n]) => (
                      <li key={e}>
                        <button type="button" aria-pressed={mineOf(e)} aria-label={words(e, n, mineOf(e))} onClick={() => void toggle(e)} className={cn('flex h-9 w-full items-center gap-2 rounded-md px-2 text-sm transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', mineOf(e) && 'bg-primary/10 text-primary')}>
                          <span aria-hidden className="text-lg">
                            {e}
                          </span>
                          <span aria-hidden className="flex-1 text-start text-xs text-muted-foreground">
                            {mineOf(e) ? t('el.reactions.yours') : ''}
                          </span>
                          {count(n)}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-2 py-1.5 text-xs text-muted-foreground">{t('el.reactions.beFirst')}</p>
                )}
                <div className="border-t border-border pt-1">
                  <QuickBar
                    el={EL}
                    parts={parts}
                    emoji={quickList.slice(0, 5)}
                    size="sm"
                    label={t('el.reactions.quick')}
                    pressed={mineOf}
                    describe={(e) => (mineOf(e) ? t('el.reactions.takeBack', { emoji: e }) : t('el.reactions.reactWith', { emoji: e }))}
                    onPick={(e) => void toggle(e)}
                    more={
                      <button type="button" tabIndex={-1} onClick={() => setFull(true)} {...part(EL, 'more', parts, 'inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
                        <Plus aria-hidden className="size-4" />
                        <span className="sr-only">{t('el.reactions.more')}</span>
                      </button>
                    }
                  />
                </div>
              </div>
            )}
          </PopoverContent>
        </Popover>
        {live}
      </div>
    );
  }

  // chips
  const shown = list.slice(0, max);
  const hidden = list.slice(max);
  return (
    <div {...rootProps(list.length ? 'some' : 'none')}>
      {srLabel}
      {shown.map(([e, n]) => chip(e, n))}
      {hidden.length ? (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" {...part(EL, 'overflow', parts, 'inline-flex h-8 items-center rounded-full border border-border px-2.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
              {t('el.reactions.moreCount', { n: hidden.length })}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="flex w-auto max-w-72 flex-wrap gap-1.5 p-2">
            {hidden.map(([e, n]) => chip(e, n, true))}
          </PopoverContent>
        </Popover>
      ) : null}
      {adder(addBtn(cn('h-8 border border-dashed border-border', list.length ? 'w-10' : 'px-3'), !list.length))}
      {live}
    </div>
  );
}
