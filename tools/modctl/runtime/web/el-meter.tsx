'use client';

/** Kit element `meter`: a value against its maximum — a bar, segments or a ring — with a label, a target and a tone. */
import * as React from 'react';
import { cn } from '@/lib/utils';
import { money, number, numOf, part, TONE, type ElBase } from './el-kit';
import { t } from './text';

type Format = 'number' | 'percent' | 'money' | 'rating' | 'hidden';

function show(value: number, max: number, format: Format, scale: number): string {
  if (format === 'hidden') return '';
  if (format === 'percent') return number(max ? value / max : 0, { style: 'percent', maximumFractionDigits: 0 });
  if (format === 'money') return money(value);
  if (format === 'rating') return number(value / scale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return number(value / scale, { maximumFractionDigits: scale > 1 ? 2 : 0 });
}

/** auto tone: measured against the target when there is one, else against the maximum */
function autoTone(value: number, max: number, target: number | undefined): string {
  const ratio = target ? value / target : max ? value / max : 0;
  return ratio >= 1 ? 'success' : ratio >= 0.75 ? 'primary' : ratio >= 0.5 ? 'warning' : 'danger';
}

export function ElMeter({
  value,
  max: maxRaw,
  label,
  hint,
  format = 'number',
  scale = 1,
  tone = 'primary',
  target: targetRaw,
  segments = 5,
  size = 'md',
  variant = 'bar',
  studio,
  parts,
  className,
}: ElBase & {
  value: unknown;
  max?: unknown;
  label?: string;
  hint?: string;
  format?: Format;
  scale?: number;
  tone?: string;
  target?: unknown;
  segments?: number;
  size?: string;
}) {
  const v = numOf(value);
  const max = numOf(maxRaw, 100) || 100;
  const target = targetRaw === undefined || targetRaw === null ? undefined : numOf(targetRaw);
  const pct = Math.max(0, Math.min(1, v / max));
  const tn = tone === 'auto' ? autoTone(v, max, target) : tone;
  const c = TONE[tn] ?? TONE.primary;
  const shown = show(v, max, format, scale);
  const aria = {
    role: 'meter',
    'aria-valuenow': v,
    'aria-valuemin': 0,
    'aria-valuemax': max,
    'aria-valuetext': shown || undefined,
    'aria-label': label,
  } as const;
  if (variant === 'ring') {
    const px = size === 'sm' ? 44 : size === 'lg' ? 96 : 64;
    const stroke = size === 'sm' ? 5 : size === 'lg' ? 9 : 7;
    const r = (px - stroke) / 2;
    const circ = 2 * Math.PI * r;
    return (
      <div {...aria} data-variant={variant} {...part('meter', 'root', parts, cn('inline-flex items-center gap-3', className), tn)} data-studio={studio}>
        <span className="relative inline-flex shrink-0" style={{ width: px, height: px }}>
          <svg width={px} height={px} viewBox={`0 0 ${px} ${px}`} className="-rotate-90" aria-hidden>
            <circle cx={px / 2} cy={px / 2} r={r} fill="none" strokeWidth={stroke} {...part('meter', 'track', parts, 'stroke-muted')} />
            <circle
              cx={px / 2}
              cy={px / 2}
              r={r}
              fill="none"
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={circ * (1 - pct)}
              {...part('meter', 'fill', parts, cn('transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none', c.ring))}
            />
          </svg>
          <span {...part('meter', 'value', parts, cn('absolute inset-0 flex items-center justify-center font-semibold tabular-nums', size === 'lg' ? 'text-lg' : 'text-xs'))}>{shown}</span>
        </span>
        {label || hint ? (
          <span className="min-w-0">
            {label ? <span {...part('meter', 'label', parts, 'block text-sm font-medium text-foreground')}>{label}</span> : null}
            {hint ? <span {...part('meter', 'hint', parts, 'block text-xs text-muted-foreground')}>{hint}</span> : null}
          </span>
        ) : null}
      </div>
    );
  }
  const h = size === 'sm' ? 'h-1' : size === 'lg' ? 'h-2.5' : 'h-1.5';
  return (
    <div {...aria} data-variant={variant} {...part('meter', 'root', parts, cn('grid gap-1.5', className), tn)} data-studio={studio}>
      {label || shown ? (
        <div className="flex items-baseline justify-between gap-3">
          {label ? <span {...part('meter', 'label', parts, 'truncate text-sm text-foreground')}>{label}</span> : <span />}
          {shown ? <span {...part('meter', 'value', parts, 'shrink-0 text-sm font-semibold tabular-nums text-foreground')}>{shown}</span> : null}
        </div>
      ) : null}
      {variant === 'segmented' ? (
        <div aria-hidden {...part('meter', 'track', parts, cn('grid gap-1', h))} style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}>
          {Array.from({ length: segments }, (_, i) => (
            <span key={i} className={cn('rounded-full transition-colors duration-500', i < Math.round(pct * segments) ? c.fill : 'bg-muted')} />
          ))}
        </div>
      ) : (
        <div aria-hidden {...part('meter', 'track', parts, cn('relative overflow-hidden rounded-full bg-muted', h))}>
          <span
            {...part('meter', 'fill', parts, cn('absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none', c.fill))}
            style={{ width: `${pct * 100}%` }}
          />
          {target !== undefined && max ? (
            <span
              title={t('el.meter.target', { value: show(target, max, format === 'hidden' ? 'number' : format, scale) })}
              {...part('meter', 'target', parts, 'absolute inset-y-0 w-0.5 bg-foreground/60')}
              style={{ left: `calc(${Math.min(1, target / max) * 100}% - 1px)` }}
            />
          ) : null}
        </div>
      )}
      {hint ? <span {...part('meter', 'hint', parts, 'text-xs text-muted-foreground')}>{hint}</span> : null}
    </div>
  );
}
