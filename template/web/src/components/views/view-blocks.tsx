import { cn } from '@/lib/utils';

/** Text colors matching the generated state badge/diagram color cycle, by
 *  state index — a stats tile and its state's badge agree by construction. */
export const STATE_TEXT_COLORS = ['text-primary', 'text-info', 'text-success', 'text-warning', 'text-danger'];

/** The same cycle as CSS colors, for the SVG/CSS charts (which take a color
 *  string, not a class). Index-aligned with STATE_TEXT_COLORS so a donut slice
 *  and the tile counting the same state are never different colors. */
export const STATE_CHART_COLORS = [
  'var(--primary)',
  'var(--info)',
  'var(--success)',
  'var(--warning)',
  'var(--danger)',
];

/** Count tiles for a view's stats block — presentation only. */
export function StatTiles({ items }: { items: { label: string; value: number; colorClass?: string }[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {items.map((it) => (
        <div key={it.label} className="rounded-lg border border-border bg-card p-3 shadow-[var(--shadow-sm)]">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{it.label}</p>
          <p className={cn('mt-1 text-2xl font-semibold tabular-nums', it.colorClass)}>{it.value}</p>
        </div>
      ))}
    </div>
  );
}
