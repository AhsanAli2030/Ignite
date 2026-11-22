import { cn } from './cn';
import { ChartView } from './charts/chartory/chart-view';
import { def as bars } from './charts/chartory/types/001-bars/layout';
import { def as stackedBars } from './charts/chartory/types/003-stacked-bars/layout';
import { def as line } from './charts/chartory/types/010-line/layout';
import { def as area } from './charts/chartory/types/011-area/layout';
import { def as donut } from './charts/chartory/types/017-donut/layout';
import { def as progressRing } from './charts/chartory/types/020-progress-ring/layout';
import { def as gauge } from './charts/chartory/types/021-gauge/layout';
import { def as radar } from './charts/chartory/types/023-radar/layout';
import { def as calendarHeatmap } from './charts/chartory/types/025-calendar-heatmap/layout';
import { def as treemap } from './charts/chartory/types/030-treemap/layout';
import { def as sankey } from './charts/chartory/types/031-sankey/layout';
import { def as funnel } from './charts/chartory/types/032-funnel/layout';
import { def as waterfall } from './charts/chartory/types/042-waterfall/layout';
import { def as slope } from './charts/chartory/types/044-slope/layout';
import { def as milestoneTrack } from './charts/chartory/types/079-milestone-track/layout';
import { def as starRatings } from './charts/chartory/types/093-star-ratings/layout';
import { CHART_ADAPTERS, legendOf, type ChartRow } from './charts/adapters';
import { setSiteCorner } from './charts/chartory/core/render';
import { site } from '@/site/config';
import './charts/chart.css';

const TYPES = { bars, stackedBars, line, area, donut, progressRing, gauge, radar, calendarHeatmap, treemap, sankey, funnel, waterfall, slope, milestoneTrack, starRatings };

export type ChartType = keyof typeof TYPES;

export interface ChartProps {
  /** Which chart. */
  type: ChartType;
  /** The figures as a table of words, the way a Plan holds them: see adapters.ts for what each type's rows hold. */
  rows?: ChartRow[];
  /** Or the figures in the type's own shape. With neither, its sample is drawn: only the kit's gallery should do that. */
  data?: unknown;
  /** Two charts of one type on a page need different ids. */
  id?: string;
  /** Show its legend, when the type has one. */
  legend?: boolean;
  /** What a screen reader gets instead of the drawing: its title and a sentence. The table comes from `rows`. */
  title?: string;
  summary?: string;
  describe?: { title: string; summary: string; table: { head: string[]; rows: (string | number)[][] } };
  className?: string;
}

/**
 * A chart, drawn on the server as SVG in the site's own colours and body face, on any tone. It needs no JavaScript to show
 * (a thin client layer plays its entrance and hover). It fills its column, and a narrower column gets its own layout. Only
 * ever from a server component: the layout code and font metrics must stay out of the browser.
 */
export function Chart({ type, rows, data, id, legend = true, title, summary, describe, className }: ChartProps) {
  setSiteCorner(site.shape?.radius ?? 8);
  const drawn = rows ? CHART_ADAPTERS[type].adapt(rows) : data;
  const head = rows?.[0] ? Object.keys(rows[0]) : [];
  const told = describe ?? (rows ? { title: title ?? type, summary: summary ?? '', table: { head, rows: rows.map((r) => head.map((k) => r[k] ?? '')) } } : undefined);
  const common = { def: rows ? { ...TYPES[type], legend: legendOf(type, drawn) } : TYPES[type], data: drawn, id, legend, describe: told };
  return (
    <div className={cn('kit-chart', className)}>
      <div className="kit-chart-s">
        <ChartView {...common} size="s" />
      </div>
      <div className="kit-chart-m">
        <ChartView {...common} size="m" />
      </div>
      <div className="kit-chart-l">
        <ChartView {...common} size="l" />
      </div>
    </div>
  );
}
