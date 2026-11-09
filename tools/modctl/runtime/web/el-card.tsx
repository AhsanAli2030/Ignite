'use client';

/**
 * Kit element `card`: a thing to open — a photo, a title, a line or two, a badge, a rating and a price — linked as
 * one. The title is the link, stretched over the card, so a card is one tab stop; controls in `overlay` (a save
 * toggle) sit above it and stay reachable.
 */
import * as React from 'react';
import Link from 'next/link';
import { StarIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { framedBy, money, number, numOf, part, type ElBase } from './el-kit';
import { ElStatus } from './el-status';
import { imageSet, imageUrl } from './image';
import { t, tn } from './text';

type Parts = Record<string, string> | undefined;

const RATIO: Record<string, string> = {
  square: 'aspect-square',
  landscape: 'aspect-[4/3]',
  portrait: 'aspect-[3/4]',
  wide: 'aspect-[16/9]',
};

/** The widest each variant draws its photo, in CSS px (picks the CDN size). */
const WIDTH: Record<string, number> = { stacked: 640, horizontal: 360, overlay: 960, compact: 160 };

function Rating({ value, scale, count, parts, light }: { value: unknown; scale: number; count: unknown; parts: Parts; light?: boolean }) {
  const n = numOf(count, -1);
  const score = numOf(value, 0) / scale;
  if (n === 0 || (!score && n < 0)) {
    return (
      <span {...part('card', 'rating', parts, cn('inline-flex shrink-0 items-center gap-1 text-sm', light ? 'text-white' : 'text-foreground'))}>
        <StarIcon aria-hidden className="size-3.5 fill-[var(--ds-star,currentColor)] stroke-0" />
        {t('el.card.new')}
      </span>
    );
  }
  const shown = number(score, { minimumFractionDigits: score % 1 ? 2 : 1, maximumFractionDigits: 2 });
  return (
    <span
      aria-label={n > 0 ? tn('el.card.rated', n, { value: shown }) : t('el.card.score', { value: shown })}
      {...part('card', 'rating', parts, cn('inline-flex shrink-0 items-center gap-1 text-sm tabular-nums', light ? 'text-white' : 'text-foreground'))}
    >
      <StarIcon aria-hidden className="size-3.5 fill-[var(--ds-star,currentColor)] stroke-0" />
      {shown}
      {n > 0 ? <span className={light ? 'text-white/75' : 'text-muted-foreground'}>({number(n)})</span> : null}
    </span>
  );
}

export function ElCard({
  title,
  to,
  image,
  alt,
  subtitle,
  meta,
  badge,
  badgeWhen,
  status,
  audience,
  workflow,
  rating,
  ratingScale = 1,
  ratingCount,
  price,
  priceNote,
  ratio = 'landscape',
  overlay,
  children,
  variant = 'stacked',
  parts,
  className,
}: ElBase & {
  title: string;
  to?: string;
  image?: unknown;
  alt?: string;
  subtitle?: string;
  meta?: string;
  badge?: string;
  badgeWhen?: unknown;
  status?: unknown;
  audience?: 'staff' | 'customer';
  workflow?: string;
  rating?: unknown;
  ratingScale?: number;
  ratingCount?: unknown;
  price?: unknown;
  priceNote?: string;
  ratio?: string;
  overlay?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const src = typeof image === 'string' && image ? image : undefined;
  const width = WIDTH[variant] ?? WIDTH.stacked;
  const onPhoto = variant === 'overlay';
  const horizontal = variant === 'horizontal' || variant === 'compact';
  const showBadge = !!badge && (badgeWhen === undefined || !!badgeWhen);
  const hasRating = rating !== undefined || ratingCount !== undefined;
  const priced = price !== undefined && price !== null && price !== '';
  const heading = to ? (
    <Link href={to} className="rounded-sm outline-none after:absolute after:inset-0 after:z-[1] after:rounded-[inherit] focus-visible:ring-2 focus-visible:ring-ring">
      {title}
    </Link>
  ) : (
    title
  );
  const media = (
    <div
      {...part(
        'card',
        'media',
        parts,
        cn(
          'relative overflow-hidden bg-muted',
          onPhoto ? 'absolute inset-0' : variant === 'compact' ? 'size-16 shrink-0 rounded-lg' : variant === 'horizontal' ? 'w-36 shrink-0 self-stretch rounded-xl sm:w-44' : cn('rounded-xl', RATIO[ratio] ?? RATIO.landscape),
        ),
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl(src, width)}
          srcSet={imageSet(src, width)}
          sizes={`${width}px`}
          alt={alt ?? ''}
          loading="lazy"
          {...part('card', 'image', parts, 'size-full object-cover transition-transform duration-500 group-hover/card:scale-[1.03] motion-reduce:transition-none')}
        />
      ) : null}
      {onPhoto ? <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" /> : null}
      {status !== undefined && variant !== 'compact' ? (
        <span className="absolute start-3 top-3 z-[2]">
          <ElStatus v={undefined as never} value={status} workflow={workflow} audience={audience} parts={{ root: 'bg-background/95 shadow-sm' }} />
        </span>
      ) : null}
      {showBadge && status === undefined && variant !== 'compact' ? (
        <span {...part('card', 'badge', parts, 'ds-pill absolute start-3 top-3 z-[2] rounded-full bg-background/95 px-2.5 py-1 text-xs font-semibold text-foreground shadow-sm')}>{badge}</span>
      ) : null}
      {overlay && variant !== 'compact' ? <div {...part('card', 'overlay', parts, 'absolute end-3 top-3 z-[2]')}>{overlay}</div> : null}
    </div>
  );
  const body = (
    <div {...part('card', 'body', parts, cn('grid min-w-0 content-start gap-0.5', onPhoto ? 'relative z-0 mt-auto p-5 text-white' : framedBy(parts?.root) ? 'p-4' : horizontal ? 'py-1' : 'pt-3'))}>
      <div className="flex items-start justify-between gap-3">
        <h3 {...part('card', 'title', parts, cn('min-w-0 font-semibold leading-snug', onPhoto ? 'text-lg text-white' : 'text-[15px] text-foreground', variant === 'compact' ? 'truncate' : 'line-clamp-2'))}>{heading}</h3>
        {hasRating && !onPhoto ? <Rating value={rating} scale={ratingScale} count={ratingCount} parts={parts} /> : null}
      </div>
      {subtitle ? <p {...part('card', 'subtitle', parts, cn('truncate text-sm', onPhoto ? 'text-white/85' : 'text-muted-foreground'))}>{subtitle}</p> : null}
      {meta ? <p {...part('card', 'meta', parts, cn('truncate text-sm', onPhoto ? 'text-white/75' : 'text-muted-foreground'))}>{meta}</p> : null}
      {hasRating && onPhoto ? <Rating value={rating} scale={ratingScale} count={ratingCount} parts={parts} light /> : null}
      {priced ? (
        <p {...part('card', 'price', parts, cn('mt-1 text-sm', onPhoto ? 'text-white' : 'text-foreground'))}>
          <span className="font-semibold tabular-nums">{money(price)}</span>
          {priceNote ? <span> {priceNote}</span> : null}
        </p>
      ) : null}
      {children ? <div {...part('card', 'footer', parts, 'relative z-[2] mt-2')}>{children}</div> : null}
    </div>
  );
  return (
    <article
      {...part(
        'card',
        'root',
        parts,
        cn(
          'group/card relative isolate',
          onPhoto && cn('flex flex-col justify-end overflow-hidden rounded-2xl', RATIO[ratio] ?? RATIO.portrait),
          horizontal && 'flex items-start gap-4',
          className,
        ),
      )}
    >
      {media}
      {body}
    </article>
  );
}
