'use client';

/**
 * Kit element `leaderboard`: people (or teams) ranked by a score. The rows come from `source`, sorted by the score
 * `field` (highest first, or lowest with `order: "asc"` for times), or kept in their own order when there is none.
 * Ties share a place (1, 2, 2, 4); a `previous` field (the place last time) draws an arrow up or down; the signed-in
 * person's row is marked (`me`, or a `user` relation that is them), and when they are below the `limit` their own row
 * is kept under the list.
 *
 * Three looks (`variant`), each its own arrangement:
 *   podium   the top three on steps (second, first, third) with medals, everyone else as a list under them;
 *   table    a ranked table: place, change, name, score;
 *   compact  a narrow column for a sidebar: each row a bar as long as its share of the best score.
 */
import * as React from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, Medal, Minus, Sparkles, Trophy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { initials, part, tintOf, type ElBase } from './el-kit';
import { imageUrl } from './image';
import { entity as entitySpec } from './spec';
import { t } from './text';
import { fmt, useViewList, type ViewQuery, type ViewRow } from './view-hooks';

export interface LeaderboardProps extends ElBase {
  source: ViewQuery;
  /** the score field (rows are ranked by it) */
  field?: string;
  /** desc (default: the highest score leads) or asc (the lowest leads: times, strokes) */
  order?: 'desc' | 'asc';
  /** a row's score when there is no `field` */
  score?: (row: ViewRow) => unknown;
  /** the field holding each row's place last time */
  previous?: string;
  /** the name (the compiler passes a `name` prop as `personName`) */
  personName?: (row: ViewRow) => React.ReactNode;
  subtitle?: (row: ViewRow) => React.ReactNode;
  avatar?: (row: ViewRow) => unknown;
  /** true on the signed-in person's row */
  me?: (row: ViewRow) => unknown;
  /** a relation to User: the row whose user is the signed-in person is theirs */
  user?: string;
  format?: 'number' | 'money' | 'duration' | 'percent';
  limit?: number;
  to?: (row: ViewRow) => string | undefined;
  label?: string;
}

interface Ranked {
  row: ViewRow;
  id: string;
  rank: number;
  tied: boolean;
  score: number | null;
  shown: string;
  name: string;
  move: number | null | undefined;
  mine: boolean;
}

const EL = 'leaderboard';
const asText = (n: React.ReactNode) => (typeof n === 'string' || typeof n === 'number' ? String(n) : '');

export function ElLeaderboard(props: LeaderboardProps) {
  const { v, variant = 'podium', studio, parts, className, source, field, order = 'desc', score, previous, personName, subtitle, avatar, me, user, format = 'number', limit = 10, to, label } = props;
  const e = entitySpec(source.entity);
  const sortable = field && (e.sortable ?? []).includes(field);
  const list = useViewList({ ...source, sort: source.sort ?? (sortable ? `${field}:${order}` : undefined), limit: Math.max(source.limit ?? 100, limit) });
  const userFk = user ? (e.fields[user]?.fk ?? user) : undefined;

  const ranked = React.useMemo<Ranked[]>(() => {
    const valueOf = (r: ViewRow): number | null => {
      const raw = field ? r[field] : score?.(r);
      return raw === null || raw === undefined || raw === '' || Number.isNaN(Number(raw)) ? null : Number(raw);
    };
    const rows = list.rows.map((r) => ({ r, s: valueOf(r) }));
    if (field) rows.sort((a, b) => (a.s === null ? 1 : b.s === null ? -1 : order === 'asc' ? a.s - b.s : b.s - a.s));
    const counts = new Map<number | null, number>();
    for (const x of rows) counts.set(x.s, (counts.get(x.s) ?? 0) + 1);
    let lastScore: number | null | undefined;
    let lastRank = 0;
    return rows.map((x, i) => {
      // competition ranking: ties share the place, the next one skips (1, 2, 2, 4)
      const rank = x.s !== null && x.s === lastScore ? lastRank : i + 1;
      lastScore = x.s;
      lastRank = rank;
      const prevRaw = previous ? x.r[previous] : undefined;
      const prev = prevRaw === null || prevRaw === undefined || prevRaw === '' ? null : Number(prevRaw);
      const mine = me ? !!me(x.r) : !!(userFk && v.user && String(x.r[userFk] ?? (x.r[user!] as ViewRow | undefined)?.id ?? '') === v.user.id);
      return {
        row: x.r,
        id: String(x.r.id ?? i),
        rank,
        tied: x.s !== null && (counts.get(x.s) ?? 0) > 1,
        score: x.s,
        shown: x.s === null ? '—' : format === 'money' ? fmt.money(x.s) : format === 'duration' ? fmt.duration(x.s) : format === 'percent' ? fmt.percent(x.s) : fmt.number(x.s),
        name: asText(personName?.(x.r)) || String(x.r._label ?? x.r.name ?? ''),
        move: previous ? (prev === null ? null : prev - rank) : undefined,
        mine,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.rows, field, order, previous, format, v.user?.id, userFk]);

  const top = ranked.slice(0, limit);
  const mineBelow = ranked.find((r) => r.mine && !top.includes(r));
  const best = Math.max(0, ...ranked.map((r) => Math.abs(r.score ?? 0)));
  const heading = label ?? t('el.leaderboard.label');

  const rootCls = { ...part(EL, 'root', parts, cn('@container min-w-0', variant === 'compact' ? 'grid max-w-sm gap-2' : 'grid gap-4', className)), 'data-studio': studio };
  if (list.loading)
    return (
      <div data-variant={variant} aria-busy {...rootCls}>
        <span className="sr-only" role="status">
          {t('el.leaderboard.loading')}
        </span>
        {variant === 'podium' ? (
          <div className="grid grid-cols-3 items-end gap-3">
            {[24, 32, 20].map((h, i) => (
              <div key={i} className="animate-pulse rounded-t-lg bg-muted motion-reduce:animate-none" style={{ height: `${h * 4}px` }} />
            ))}
          </div>
        ) : null}
        {Array.from({ length: variant === 'compact' ? 5 : 6 }, (_, i) => (
          <div key={i} className="h-12 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
        ))}
      </div>
    );
  if (list.error)
    return (
      <div data-variant={variant} {...rootCls}>
        <p role="alert" {...part(EL, 'error', parts, 'rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground')}>
          {t('el.leaderboard.error')}
        </p>
      </div>
    );
  if (!ranked.length)
    return (
      <div data-variant={variant} {...rootCls}>
        <div {...part(EL, 'empty', parts, 'grid justify-items-center gap-2 rounded-lg border border-dashed border-border p-8 text-center')}>
          <Trophy aria-hidden className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t('el.leaderboard.empty')}</p>
        </div>
      </div>
    );

  const face = (r: Ranked, size: string) => {
    const src = avatar?.(r.row);
    return typeof src === 'string' && src ? (
      <img src={imageUrl(src, 160)} alt="" loading="lazy" {...part(EL, 'avatar', parts, cn('shrink-0 rounded-full bg-muted object-cover', size))} />
    ) : (
      <span aria-hidden {...part(EL, 'avatar', parts, cn('inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-foreground', size, tintOf(r.name)))}>
        {initials(r.name)}
      </span>
    );
  };
  const moveMark = (r: Ranked) => {
    if (r.move === undefined) return null;
    const words = r.move === null ? t('el.leaderboard.new') : r.move > 0 ? t('el.leaderboard.up', { n: r.move }) : r.move < 0 ? t('el.leaderboard.down', { n: -r.move }) : t('el.leaderboard.same');
    return (
      <span
        title={words}
        {...part(
          EL,
          'move',
          parts,
          cn('inline-flex items-center gap-0.5 text-xs font-medium tabular-nums', r.move === null ? 'text-primary' : r.move > 0 ? 'text-success' : r.move < 0 ? 'text-danger' : 'text-muted-foreground'),
          r.move === null ? 'new' : r.move > 0 ? 'up' : r.move < 0 ? 'down' : 'same',
        )}
      >
        {r.move === null ? <Sparkles aria-hidden className="size-3.5" /> : r.move > 0 ? <ArrowUp aria-hidden className="size-3.5" /> : r.move < 0 ? <ArrowDown aria-hidden className="size-3.5" /> : <Minus aria-hidden className="size-3.5" />}
        {r.move ? <span aria-hidden>{Math.abs(r.move)}</span> : null}
        <span className="sr-only">{words}</span>
      </span>
    );
  };
  const rankText = (r: Ranked) => (r.tied ? t('el.leaderboard.tiedPlace', { n: r.rank }) : t('el.leaderboard.place', { n: r.rank }));
  const named = (r: Ranked, cls: string) => {
    const href = to?.(r.row);
    const inner = (
      <>
        {r.name}
        {r.mine ? <span {...part(EL, 'you', parts, 'ms-1.5 rounded-full bg-primary px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-primary-foreground')}>{t('el.leaderboard.you')}</span> : null}
      </>
    );
    return href ? (
      <Link href={href} {...part(EL, 'name', parts, cn(cls, 'rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring'))}>
        {inner}
      </Link>
    ) : (
      <span {...part(EL, 'name', parts, cls)}>{inner}</span>
    );
  };
  const rowLabel = (r: Ranked) => t('el.leaderboard.rowLabel', { place: rankText(r), name: r.name, score: r.shown });
  const listRow = (r: Ranked, extra?: string) => (
    <li
      key={r.id}
      aria-label={rowLabel(r)}
      aria-current={r.mine ? 'true' : undefined}
      {...part(
        EL,
        'row',
        parts,
        cn('flex min-h-[var(--ds-row,3rem)] items-center gap-3 rounded-lg px-3 py-2', r.mine ? 'bg-[var(--sel,var(--foreground))]/10 ring-1 ring-[var(--sel,var(--foreground))]/40' : 'odd:bg-muted/40', extra),
        r.mine ? 'mine' : undefined,
      )}
    >
      <span {...part(EL, 'rank', parts, 'w-8 shrink-0 text-center text-sm font-semibold tabular-nums text-muted-foreground')}>
        {r.tied ? t('el.leaderboard.tiedShort', { n: r.rank }) : r.rank}
      </span>
      {face(r, 'size-8 text-xs')}
      <span className="grid min-w-0 flex-1">
        {named(r, 'truncate text-sm font-medium text-foreground')}
        {subtitle ? <span {...part(EL, 'subtitle', parts, 'truncate text-xs text-muted-foreground')}>{subtitle(r.row)}</span> : null}
      </span>
      {moveMark(r)}
      <span {...part(EL, 'score', parts, 'shrink-0 text-sm font-semibold tabular-nums text-foreground')}>{r.shown}</span>
    </li>
  );
  const pinned = mineBelow ? (
    <div {...part(EL, 'pinned', parts, 'grid gap-1 border-t border-dashed border-border pt-2')}>
      <p className="ds-label px-3 text-xs text-muted-foreground">{t('el.leaderboard.yourPlace')}</p>
      <ul className="grid">{listRow(mineBelow)}</ul>
    </div>
  ) : null;

  if (variant === 'table')
    return (
      <div data-variant={variant} {...rootCls}>
        <div {...part(EL, 'frame', parts, 'overflow-x-auto rounded-lg border border-border bg-card')}>
          <table className="w-full min-w-[20rem] border-collapse text-sm">
            <caption className="sr-only">{heading}</caption>
            <thead>
              <tr {...part(EL, 'head', parts, 'border-b border-border bg-muted/50 text-start text-xs text-muted-foreground')}>
                <th scope="col" className="w-14 px-3 py-2 text-center font-medium">{t('el.leaderboard.rankCol')}</th>
                {previous ? <th scope="col" className="w-16 px-2 py-2 text-start font-medium">{t('el.leaderboard.moveCol')}</th> : null}
                <th scope="col" className="px-3 py-2 text-start font-medium">{t('el.leaderboard.nameCol')}</th>
                <th scope="col" className="px-3 py-2 text-end font-medium">{t('el.leaderboard.scoreCol')}</th>
              </tr>
            </thead>
            <tbody>
              {[...top, ...(mineBelow ? [mineBelow] : [])].map((r) => (
                <tr
                  key={r.id}
                  aria-current={r.mine ? 'true' : undefined}
                  {...part(EL, 'row', parts, cn('border-b border-border last:border-0', r.mine ? 'bg-[var(--sel,var(--foreground))]/10' : 'hover:bg-muted/40', r === mineBelow && 'border-t-2 border-t-border'), r.mine ? 'mine' : undefined)}
                >
                  <td {...part(EL, 'rank', parts, 'px-3 py-2 text-center font-semibold tabular-nums text-foreground')}>
                    <span className="sr-only">{rankText(r)}</span>
                    <span aria-hidden>{r.tied ? t('el.leaderboard.tiedShort', { n: r.rank }) : r.rank}</span>
                  </td>
                  {previous ? <td className="px-2 py-2">{moveMark(r)}</td> : null}
                  <td className="px-3 py-2">
                    <span className="flex min-w-0 items-center gap-2.5">
                      {face(r, 'size-8 text-xs')}
                      <span className="grid min-w-0">
                        {named(r, 'truncate font-medium text-foreground')}
                        {subtitle ? <span {...part(EL, 'subtitle', parts, 'truncate text-xs text-muted-foreground')}>{subtitle(r.row)}</span> : null}
                      </span>
                    </span>
                  </td>
                  <td {...part(EL, 'score', parts, 'px-3 py-2 text-end font-semibold tabular-nums text-foreground')}>{r.shown}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );

  if (variant === 'compact')
    return (
      <div data-variant={variant} {...rootCls}>
        <p {...part(EL, 'title', parts, 'ds-label text-xs font-semibold uppercase tracking-wide text-muted-foreground')}>{heading}</p>
        <ol aria-label={heading} className="grid gap-1.5">
          {top.map((r) => (
            <li key={r.id} aria-label={rowLabel(r)} aria-current={r.mine ? 'true' : undefined} {...part(EL, 'row', parts, cn('relative grid gap-1 rounded-md px-2 py-1.5', r.mine && 'ring-1 ring-[var(--sel,var(--foreground))]/50'), r.mine ? 'mine' : undefined)}>
              <span className="flex items-center gap-2 text-sm">
                <span {...part(EL, 'rank', parts, 'w-5 shrink-0 text-xs font-semibold tabular-nums text-muted-foreground')}>{r.rank}</span>
                {named(r, 'min-w-0 flex-1 truncate font-medium text-foreground')}
                {moveMark(r)}
                <span {...part(EL, 'score', parts, 'shrink-0 text-xs font-semibold tabular-nums text-foreground')}>{r.shown}</span>
              </span>
              <span aria-hidden {...part(EL, 'track', parts, 'ms-7 block h-1.5 overflow-hidden rounded-full bg-muted')}>
                <span
                  {...part(EL, 'bar', parts, cn('block h-full rounded-full motion-safe:transition-[width] motion-safe:duration-500', r.mine ? 'bg-[var(--sel,var(--foreground))]' : 'bg-primary'))}
                  style={{ width: `${best ? Math.max(2, (Math.abs(r.score ?? 0) / best) * 100) : 0}%` }}
                />
              </span>
            </li>
          ))}
        </ol>
        {pinned}
      </div>
    );

  // podium: second, first, third on steps, the rest as a list
  const podium = top.slice(0, 3);
  const rest = top.slice(3);
  const steps = [podium[1], podium[0], podium[2]];
  const stepCls = ['h-20 @md:h-24', 'h-28 @md:h-32', 'h-14 @md:h-16'];
  const medal = (r: Ranked) => (r.rank === 1 ? 'text-warning' : r.rank === 2 ? 'text-muted-foreground' : 'text-chart-3');
  return (
    <div data-variant={variant} {...rootCls}>
      <ol aria-label={heading} {...part(EL, 'podium', parts, 'grid grid-cols-3 items-end gap-2 @md:gap-4')}>
        {steps.map((r, i) =>
          r ? (
            <li key={r.id} aria-label={rowLabel(r)} aria-current={r.mine ? 'true' : undefined} className={cn('grid min-w-0 justify-items-center gap-2', i === 1 ? 'order-2' : i === 0 ? 'order-1' : 'order-3')}>
              <span className="relative">
                {face(r, i === 1 ? 'size-16 text-lg @md:size-20' : 'size-12 text-sm @md:size-14')}
                <Medal aria-hidden className={cn('absolute -bottom-1 -end-1 size-6 rounded-full bg-card p-0.5 shadow-sm', medal(r))} />
              </span>
              <span className="grid w-full min-w-0 justify-items-center text-center">
                {named(r, 'max-w-full truncate text-sm font-semibold text-foreground')}
                <span {...part(EL, 'score', parts, 'text-sm font-semibold tabular-nums text-muted-foreground')}>{r.shown}</span>
                {moveMark(r)}
              </span>
              <span
                aria-hidden
                {...part(
                  EL,
                  'step',
                  parts,
                  cn('flex w-full items-start justify-center rounded-t-lg pt-2 text-2xl font-bold tabular-nums', stepCls[i], r.rank === 1 ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground', r.mine && 'ring-2 ring-[var(--sel,var(--foreground))]'),
                  r.mine ? 'mine' : undefined,
                )}
              >
                {r.rank}
              </span>
            </li>
          ) : (
            <li key={`gap-${i}`} aria-hidden className={i === 1 ? 'order-2' : i === 0 ? 'order-1' : 'order-3'} />
          ),
        )}
      </ol>
      {rest.length ? (
        <ol start={4} aria-label={t('el.leaderboard.rest')} {...part(EL, 'list', parts, 'grid gap-1')}>
          {rest.map((r) => listRow(r))}
        </ol>
      ) : null}
      {pinned}
    </div>
  );
}
