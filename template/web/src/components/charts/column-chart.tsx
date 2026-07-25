'use client';

/**
 * Column trend — magnitude over an ordered sequence (e.g. hours per day, per weekday).
 * Thin columns with 4px-rounded tops on a baseline; x-labels aligned to columns.
 * With `highlightIndex`, all bars recede to a muted fill except the highlighted one
 * (accent), which also shows its value above — the "peak" pattern.
 */

interface ColumnDatum {
  label: string;
  value: number;
  title?: string;
}

interface ColumnChartProps {
  data: ColumnDatum[];
  color?: string;
  height?: number;
  formatValue?: (n: number) => string;
  highlightIndex?: number;
  mutedColor?: string;
}

export function ColumnChart({
  data,
  color = 'var(--chart-1)',
  height = 132,
  formatValue = String,
  highlightIndex,
  mutedColor = 'var(--secondary)',
}: ColumnChartProps) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const useHighlight = highlightIndex != null;
  // ponytail: cap x-axis at ~12 labels; hidden ticks stay reachable via hover tooltip
  const labelStep = Math.ceil(data.length / 12);
  const gap = data.length > 24 ? 2 : 6;

  if (!data.length) return <p className="text-[13px] text-muted-foreground">No data.</p>;

  return (
    <div className="min-w-0">
      <div className="flex items-end" style={{ height: height + (useHighlight ? 20 : 0), columnGap: gap }}>
        {data.map((d, i) => {
          const active = useHighlight && i === highlightIndex;
          const fill = useHighlight ? (active ? color : mutedColor) : color;
          const activeLabel = useHighlight && i === highlightIndex ? d.title ?? formatValue(d.value) : null;
          return (
            <div key={i} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5" style={{ height: '100%' }}>
              {activeLabel && <span className="text-[12px] font-semibold tabular-nums text-foreground">{activeLabel}</span>}
              <div
                className="group relative w-full rounded-t-sm transition-opacity hover:opacity-80"
                style={{ height: `${Math.max(2, (d.value / max) * 100)}%`, backgroundColor: fill, minHeight: 2 }}
              >
                {!useHighlight && (
                  <span className="pointer-events-none absolute -top-6 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-sm bg-foreground px-1.5 py-0.5 text-[11px] font-medium text-background opacity-0 transition-opacity group-hover:opacity-100">
                    {d.title ?? formatValue(d.value)}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex" style={{ columnGap: gap }}>
        {data
          .filter((_, i) => i % labelStep === 0)
          .map((d, t) => {
            const i = t * labelStep;
            return (
              <span
                key={i}
                style={{ flex: Math.min(labelStep, data.length - i) }}
                className={`min-w-0 truncate text-center text-[10px] tabular-nums ${useHighlight && i === highlightIndex ? 'font-semibold text-primary' : 'text-muted-foreground'}`}
              >
                {d.label}
              </span>
            );
          })}
      </div>
    </div>
  );
}
