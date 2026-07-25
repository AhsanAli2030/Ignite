'use client';

/**
 * Split bar — a single thin 100%-stacked proportion bar with a 2px surface gap
 * between segments. Optional inline legend direct-labels each part.
 */

import { cn } from '@/lib/utils';

export interface Split {
  label: string;
  value: number;
  color: string;
}

export function SplitBar({ segments, height = 8, legend = false, className }: { segments: Split[]; height?: number; legend?: boolean; className?: string }) {
  const total = Math.max(1, segments.reduce((s, x) => s + x.value, 0));
  const shown = segments.filter((s) => s.value > 0);

  return (
    <div className={cn('w-full', className)}>
      <div className="flex w-full gap-[2px]" style={{ height }}>
        {shown.map((s) => (
          <div
            key={s.label}
            title={`${s.label}: ${Math.round((s.value / total) * 100)}%`}
            className="h-full rounded-[2px] first:rounded-l-full last:rounded-r-full"
            style={{ width: `${(s.value / total) * 100}%`, backgroundColor: s.color }}
          />
        ))}
      </div>
      {legend && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {shown.map((s) => (
            <span key={s.label} className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: s.color }} />
              {s.label} <span className="tabular-nums text-foreground">{Math.round((s.value / total) * 100)}%</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
