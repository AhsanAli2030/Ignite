'use client';

/** Kit element `rating`: stars that show a score (half stars, the count) or take one (hover preview, a word per star). */
import * as React from 'react';
import { starScore } from './kinds';
import { cn } from '@/lib/utils';
import { number, numOf, part, type ElBase, type ElForm } from './el-kit';
import { t, tn } from './text';

const STAR_PATH = 'M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55L2.48 9.42l6.58-.96L12 2.5z';
const SIZE: Record<string, string> = { sm: 'size-3.5', md: 'size-4.5', lg: 'size-7' };

/** One star, filled to `fill` (0–1) in the design's star colour. */
function Star({ fill, size, parts, state }: { fill: number; size: string; parts?: Record<string, string>; state?: string }) {
  const id = React.useId();
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...part('rating', 'star', parts, cn('shrink-0', SIZE[size] ?? SIZE.md), state)}>
      <defs>
        <linearGradient id={id}>
          <stop offset={`${fill * 100}%`} stopColor="var(--ds-star, currentColor)" />
          <stop offset={`${fill * 100}%`} stopColor="var(--color-muted, #d4d4d4)" />
        </linearGradient>
      </defs>
      <path d={STAR_PATH} fill={`url(#${id})`} stroke="var(--ds-star, currentColor)" strokeOpacity={fill > 0 ? 0 : 0.35} strokeWidth={1} />
    </svg>
  );
}

function Display({ value, scale, count, size, variant, parts, className, studio }: { value: unknown; scale: number; count?: unknown; size: string; variant: string; parts?: Record<string, string>; className?: string; studio?: string }) {
  const n = numOf(value, Number.NaN);
  const c = count === undefined || count === null ? undefined : numOf(count);
  // no score yet (or zero, which only a place without reviews has): "New"
  const score = Number.isNaN(n) || n === 0 ? undefined : starScore(n, scale);
  const label = score === undefined ? t('el.rating.new') : t('el.rating.outOf', { value: number(score, { maximumFractionDigits: 2 }) });
  const fullLabel = c !== undefined && score !== undefined ? `${label}, ${tn('el.rating.reviews', c)}` : label;
  if (score === undefined || c === 0) {
    return (
      <span data-variant={variant} {...part('rating', 'root', parts, cn('inline-flex items-center gap-1 text-sm font-medium text-foreground', className), 'new')} data-studio={studio}>
        <Star fill={1} size={size === 'lg' ? 'md' : 'sm'} parts={parts} />
        <span {...part('rating', 'value', parts)}>{t('el.rating.new')}</span>
      </span>
    );
  }
  const shown = number(score, { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  if (variant === 'compact' || variant === 'badge') {
    return (
      <span
        role="img"
        aria-label={fullLabel}
        data-variant={variant} {...part('rating', 'root', parts, cn('inline-flex items-center gap-1 text-sm', variant === 'badge' && 'rounded-full ds-shape bg-card px-2 py-0.5 shadow-sm ring-1 ring-border', className))}
        data-studio={studio}
      >
        <Star fill={1} size="sm" parts={parts} />
        <span {...part('rating', 'value', parts, 'font-semibold tabular-nums text-foreground')}>{shown}</span>
        {c !== undefined ? <span {...part('rating', 'count', parts, 'text-muted-foreground')}>({number(c)})</span> : null}
      </span>
    );
  }
  return (
    <span role="img" aria-label={fullLabel} data-variant={variant} {...part('rating', 'root', parts, cn('inline-flex items-center gap-2', className))} data-studio={studio}>
      <span className="inline-flex gap-0.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Star key={i} fill={Math.max(0, Math.min(1, score - i))} size={size} parts={parts} />
        ))}
      </span>
      <span {...part('rating', 'value', parts, 'text-sm font-semibold tabular-nums text-foreground')}>{shown}</span>
      {c !== undefined ? <span {...part('rating', 'count', parts, 'text-sm text-muted-foreground')}>{tn('el.rating.reviews', c)}</span> : null}
    </span>
  );
}

function Input({ form, name, labels, size, parts, className, studio }: { form: NonNullable<ElForm['form']>; name: string; labels?: string[]; size: string; parts?: Record<string, string>; className?: string; studio?: string }) {
  const value = numOf(form.values[name], 0);
  const [hover, setHover] = React.useState(0);
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const shown = hover || value;
  const pick = (n: number) => form.set(name, n);
  const word = (n: number) => labels?.[n - 1] ?? tn('el.rating.star', n);
  const onKey = (e: React.KeyboardEvent, n: number) => {
    let next = n;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(5, n + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(1, n - 1);
    else if (e.key === 'Home') next = 1;
    else if (e.key === 'End') next = 5;
    else return;
    e.preventDefault();
    pick(next);
    refs.current[next - 1]?.focus();
  };
  return (
    <div data-variant="input" {...part('rating', 'root', parts, cn('inline-flex flex-wrap items-center gap-3', className), value ? 'set' : 'empty')} data-studio={studio}>
      <div role="radiogroup" aria-label={t('el.rating.inputLabel')} className="inline-flex" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            ref={(el) => {
              refs.current[n - 1] = el;
            }}
            type="button"
            role="radio"
            data-cc-input={name}
            data-cc-value={n}
            aria-checked={value === n}
            aria-label={word(n)}
            tabIndex={value ? (value === n ? 0 : -1) : n === 1 ? 0 : -1}
            onClick={() => pick(n)}
            onMouseEnter={() => setHover(n)}
            onKeyDown={(e) => onKey(e, n)}
            className="rounded-md p-0.5 outline-none transition-transform focus-visible:ring-2 focus-visible:ring-ring hover:scale-110 motion-reduce:hover:scale-100"
          >
            <Star fill={n <= shown ? 1 : 0} size={size} parts={parts} state={n <= shown ? 'on' : 'off'} />
          </button>
        ))}
      </div>
      <span aria-live="polite" {...part('rating', 'label', parts, 'min-w-16 text-sm text-muted-foreground')}>
        {shown ? word(shown) : ''}
      </span>
    </div>
  );
}

export function ElRating({
  value,
  name,
  form,
  scale = 1,
  count,
  labels,
  size = 'md',
  variant = 'stars',
  studio,
  parts,
  className,
}: ElBase & ElForm & { value?: unknown; name?: string; scale?: number; count?: unknown; labels?: string[]; size?: string }) {
  if (name && form) return <Input form={form} name={name} labels={labels} size={size} parts={parts} className={className} studio={studio} />;
  return <Display value={value} scale={scale} count={count} size={size} variant={variant} parts={parts} className={className} studio={studio} />;
}
