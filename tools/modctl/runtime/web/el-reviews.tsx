'use client';

/**
 * Kit element `reviewSummary`: a rating at a glance — the score and the count, the stars, category meters with
 * icons, and for a guest favourite a laurel with the big score.
 */
import * as React from 'react';
import { starScore } from './kinds';
import { cn } from '@/lib/utils';
import { number, numOf, part, type ElBase, type IconComp } from './el-kit';
import { ElRating } from './el-rating';
import { t, tn } from './text';

/** A laurel branch — a curved stem with leaves along it (mirrored for the right side), in the current colour. */
function Laurel({ flip, className }: { flip?: boolean; className?: string }) {
  // leaves: where they sit on the stem, their angle and size
  const leaves = [
    [24, 54, -28, 1],
    [19, 46, -44, 1],
    [15.5, 37.5, -56, 0.95],
    [13.5, 28.5, -66, 0.9],
    [13.5, 19.5, -78, 0.85],
    [15.5, 11, -90, 0.78],
  ] as const;
  const leaf = 'M0 0C3 -2.8 8.5 -3 11.5 0 8.5 3 3 2.8 0 0Z';
  return (
    <svg viewBox="0 0 32 64" aria-hidden className={cn('h-16 w-8', flip && '-scale-x-100', className)} fill="currentColor">
      <path d="M27 61C17 55 11.5 45 11.5 32.5 11.5 22 14.5 13 20 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      {leaves.map(([x, y, r, k], i) => (
        <path key={i} d={leaf} transform={`translate(${x} ${y}) rotate(${r}) scale(${k})`} />
      ))}
      {leaves.slice(0, 5).map(([x, y, r, k], i) => (
        <path key={`o${i}`} d={leaf} transform={`translate(${x - 0.5} ${y - 1}) rotate(${r + 96}) scale(${k * 0.92})`} />
      ))}
    </svg>
  );
}

export function ElReviewSummary({
  rating,
  count,
  scale = 1,
  categories,
  favorite,
  favoriteText,
  variant = 'full',
  studio,
  parts,
  className,
  v,
}: ElBase & { rating: unknown; count: unknown; scale?: number; categories?: { label: string; value: unknown; icon?: IconComp }[]; favorite?: unknown; favoriteText?: string }) {
  const n = numOf(count);
  const score = starScore(numOf(rating), scale);
  const shown = number(score, { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  if (!n) {
    return (
      <div data-variant={variant} {...part('reviews', 'root', parts, cn('rounded-2xl border border-border p-6', className), 'empty')} data-studio={studio}>
        <p className="text-base font-semibold text-foreground">{t('el.reviews.noneTitle')}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t('el.reviews.noneText')}</p>
      </div>
    );
  }
  const cats = (categories ?? []).map((c) => ({ ...c, score: starScore(numOf(c.value), scale) }));
  const catGrid = cats.length ? (
    <div {...part('reviews', 'categories', parts, cn('grid gap-x-8 overflow-hidden', variant === 'hero' ? 'grid-cols-2 gap-y-4 @lg:grid-cols-3 @4xl:grid-cols-6 @4xl:gap-y-0' : 'grid-cols-1 @xl:grid-cols-2'))}>
      {cats.map((c) => {
        const Icon = c.icon;
        return variant === 'hero' ? (
          <div key={c.label} {...part('reviews', 'category', parts, 'flex flex-col justify-between gap-4 border-border py-3 @4xl:border-s @4xl:px-4 @4xl:first:border-s-0 @4xl:first:ps-0')}>
            <div>
              <p className="text-sm font-medium text-foreground">{c.label}</p>
              <p className="text-lg font-semibold tabular-nums text-foreground">{number(c.score, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</p>
            </div>
            {Icon ? <Icon aria-hidden className="size-7 text-foreground" /> : null}
          </div>
        ) : (
          <div key={c.label} {...part('reviews', 'category', parts, 'flex items-center gap-3 py-2')}>
            {Icon ? <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" /> : null}
            <span className="min-w-0 flex-1 truncate text-sm text-foreground @xs:w-32 @xs:flex-none">{c.label}</span>
            <span
              role="meter"
              aria-label={c.label}
              aria-valuenow={c.score}
              aria-valuemin={0}
              aria-valuemax={5}
              {...part('reviews', 'meter', parts, 'relative hidden h-1 flex-1 overflow-hidden rounded-full bg-muted @xs:block')}
            >
              <span className="absolute inset-y-0 start-0 rounded-full bg-[var(--sel,var(--foreground))]" style={{ width: `${(c.score / 5) * 100}%` }} />
            </span>
            <span className="w-8 text-end text-sm font-semibold tabular-nums text-foreground">{number(c.score, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
          </div>
        );
      })}
    </div>
  ) : null;
  if (variant === 'hero' || (variant === 'full' && favorite)) {
    return (
      <div data-variant={variant} {...part('reviews', 'root', parts, cn('@container grid gap-10', className), favorite ? 'favorite' : undefined)} data-studio={studio}>
        <div className="grid justify-items-center gap-3 text-center">
          <div {...part('reviews', 'laurel', parts, 'flex items-center gap-1 text-foreground')}>
            <Laurel className="h-20 w-10 sm:h-28 sm:w-14" />
            <span {...part('reviews', 'score', parts, 'ds-display text-6xl font-semibold leading-none tracking-tight tabular-nums sm:text-7xl')}>{shown}</span>
            <Laurel flip className="h-20 w-10 sm:h-28 sm:w-14" />
          </div>
          {favorite ? <p className="ds-display text-xl font-semibold text-foreground">{t('el.reviews.favorite')}</p> : null}
          <p className="max-w-sm text-sm text-muted-foreground">{favorite ? (favoriteText ?? t('el.reviews.favoriteText')) : tn('el.reviews.count', n)}</p>
        </div>
        {catGrid}
      </div>
    );
  }
  if (variant === 'bars') {
    // the score on one side, each category a standing bar on the other
    return (
      <div data-variant={variant} {...part('reviews', 'root', parts, cn('grid items-end gap-6 rounded-2xl bg-muted/50 p-6 sm:grid-cols-[auto_1fr]', className))}>
        <div className="grid gap-1.5">
          <span {...part('reviews', 'score', parts, 'ds-display text-5xl font-semibold leading-none tabular-nums text-foreground')}>{shown}</span>
          <span {...part('reviews', 'stars', parts)}>
            <ElRating v={v} value={rating} scale={scale} parts={{ value: 'sr-only' }} />
          </span>
          <span {...part('reviews', 'count', parts, 'text-sm text-muted-foreground')}>{tn('el.reviews.count', n)}</span>
        </div>
        {cats.length ? (
          <div {...part('reviews', 'categories', parts, 'flex h-40 items-end gap-2 sm:gap-4')}>
            {cats.map((c) => (
              <div key={c.label} role="meter" aria-label={c.label} aria-valuenow={c.score} aria-valuemin={0} aria-valuemax={5} {...part('reviews', 'category', parts, 'flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5')}>
                <span className="text-xs font-semibold tabular-nums text-foreground">{number(c.score, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
                <span {...part('reviews', 'meter', parts, 'w-full max-w-10 rounded-t-md bg-[var(--sel,var(--foreground))]')} style={{ height: `${Math.max(6, (c.score / 5) * 70)}%` }} />
                <span className="w-full truncate text-center text-[11px] text-muted-foreground">{c.label}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    );
  }
  if (variant === 'compact') {
    return (
      <div data-variant={variant} {...part('reviews', 'root', parts, cn('flex flex-wrap items-center gap-2', className))} data-studio={studio}>
        <ElRating v={v} value={rating} scale={scale} variant="compact" />
        <span aria-hidden className="text-muted-foreground">·</span>
        <span {...part('reviews', 'count', parts, 'text-sm font-medium text-foreground underline underline-offset-4')}>{tn('el.reviews.count', n)}</span>
      </div>
    );
  }
  return (
    <div data-variant={variant} {...part('reviews', 'root', parts, cn('@container grid gap-6', className))} data-studio={studio}>
      <div className="flex flex-wrap items-center gap-3">
        <span {...part('reviews', 'score', parts, 'ds-display text-3xl font-semibold tabular-nums text-foreground')}>{shown}</span>
        <span {...part('reviews', 'stars', parts)}>
          {/* the score is already shown big, so the stars' own number is for screen readers only */}
          <ElRating v={v} value={rating} scale={scale} parts={{ value: 'sr-only' }} />
        </span>
        <span {...part('reviews', 'count', parts, 'text-sm text-muted-foreground')}>{tn('el.reviews.count', n)}</span>
      </div>
      {catGrid}
    </div>
  );
}
