import { BarList } from '@/components/charts/bar-list';
import { ColumnChart } from '@/components/charts/column-chart';
import { DonutChart } from '@/components/charts/donut-chart';
import { Gauge } from '@/components/charts/gauge';
import { ProgressBar } from '@/components/charts/progress-bar';
import { SplitBar } from '@/components/charts/split-bar';
import { STATE_CHART_COLORS } from './view-blocks';

export type ChartKind = 'donut' | 'bar' | 'column' | 'gauge' | 'progress' | 'split';

/** SCREAMING_SNAKE -> "Title Case", matching the faceted filter's option
 *  labels so a chart legend and a filter dropdown read the same. */
function optionLabel(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Adapter, not a chart. `/summary` hands back `{ VALUE: count }` for a grouped
 * field; each of the six kinds below wants that same data in its own prop
 * shape. This maps between them and nothing else — the drawing all happens in
 * `components/charts/*`, which are hand-rolled CSS/SVG and pull in no charting
 * dependency.
 */
export function ChartBlock({
  kind,
  data,
  formatValue,
  height = 180,
}: {
  kind: ChartKind;
  data: Record<string, number>;
  formatValue?: (n: number) => string;
  height?: number;
}) {
  const entries = Object.entries(data ?? {});
  const total = entries.reduce((sum, [, v]) => sum + v, 0);

  if (entries.length === 0 || total === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">No data for this period.</p>;
  }

  const color = (i: number) => STATE_CHART_COLORS[i % STATE_CHART_COLORS.length];
  const segments = entries.map(([label, value], i) => ({ label: optionLabel(label), value, color: color(i) }));

  switch (kind) {
    case 'donut':
      return <DonutChart segments={segments} centerValue={total.toLocaleString()} centerLabel="total" />;

    case 'bar':
      return (
        <BarList
          data={entries.map(([label, value]) => ({ label: optionLabel(label), value }))}
          formatValue={formatValue ?? ((n) => n.toLocaleString())}
        />
      );

    case 'column':
      return (
        <ColumnChart
          data={entries.map(([label, value]) => ({ label: optionLabel(label), value }))}
          height={height}
          formatValue={formatValue ?? ((n) => n.toLocaleString())}
        />
      );

    case 'split':
      return <SplitBar segments={segments} legend />;

    case 'gauge':
    case 'progress': {
      // Both are single-value shapes fed a grouped map: the largest bucket
      // against the total is the only reading that makes sense without the
      // block naming a specific value.
      const [topLabel, topValue] = entries.reduce((best, e) => (e[1] > best[1] ? e : best));
      return kind === 'gauge' ? (
        <Gauge
          value={topValue}
          max={total}
          centerValue={`${Math.round((topValue / total) * 100)}%`}
          centerLabel={optionLabel(topLabel)}
        />
      ) : (
        <div className="space-y-2">
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-muted-foreground">{optionLabel(topLabel)}</span>
            <span className="tabular-nums text-foreground">
              {topValue.toLocaleString()} / {total.toLocaleString()}
            </span>
          </div>
          <ProgressBar value={topValue} max={total} />
        </div>
      );
    }
  }
}
