'use client';

/**
 * Stat tile — a metric that carries its own visualization. Label + value sit above
 * a real mini-chart of that same metric (sparkline / split / progress), so the tile
 * reads as a data module, not a KPI card. No icon chips, no accent bars.
 * Color lives in the viz and in a status tone; the rest stays ink.
 */

import { cn } from '@/lib/utils';

type Tone = 'default' | 'positive' | 'warning' | 'critical';

const TONE_CLASS: Record<Tone, string> = {
  default: 'text-foreground',
  positive: 'text-success',
  warning: 'text-warning',
  critical: 'text-destructive',
};

export interface StatTileProps {
  label: string;
  value: string | number;
  hint?: React.ReactNode;
  viz?: React.ReactNode;
  tone?: Tone;
  className?: string;
}

export function StatTile({ label, value, hint, viz, tone = 'default', className }: StatTileProps) {
  return (
    <div className={cn('flex flex-col rounded-md border bg-card p-4', className)}>
      <div className="text-[11px] font-bold uppercase tracking-[0.04em] text-muted-foreground">{label}</div>
      <div className={cn('mt-1.5 text-[26px] font-bold leading-none tabular-nums', TONE_CLASS[tone])}>{value}</div>
      {hint != null && <div className="mt-1 text-[12px] text-muted-foreground">{hint}</div>}
      {viz && <div className="mt-auto pt-4">{viz}</div>}
    </div>
  );
}
