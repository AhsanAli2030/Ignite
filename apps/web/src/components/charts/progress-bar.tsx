'use client';

/**
 * Progress bar — one value against a whole, with an optional target marker.
 * Thin, rounded, on a muted track.
 */

import { cn } from '@/lib/utils';

export function ProgressBar({
  value,
  max,
  color = 'var(--chart-1)',
  target,
  height = 8,
  className,
}: {
  value: number;
  max: number;
  color?: string;
  target?: number;
  height?: number;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
  const targetPct = target != null && max ? Math.max(0, Math.min(100, (target / max) * 100)) : null;

  return (
    <div className={cn('relative w-full rounded-full bg-muted', className)} style={{ height }}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, backgroundColor: color }} />
      {targetPct != null && (
        <span className="absolute top-1/2 h-[calc(100%+6px)] w-0.5 -translate-y-1/2 rounded bg-foreground/70" style={{ left: `${targetPct}%` }} />
      )}
    </div>
  );
}
