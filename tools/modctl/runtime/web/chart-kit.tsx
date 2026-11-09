'use client';

/**
 * The charts from Studio's kit (./site/charts), for the `chart` element's `type`. A page loads this file only if it draws one
 * of them, and each type's layout only when it is first needed: the font metrics and layouts are too much to send every page.
 * A chart stands on whatever is behind it, so it reads that, and reads it again when the theme changes.
 */
import * as React from 'react';
import { CHART_ADAPTERS, legendOf, type ChartRow } from './site/charts/adapters';
import { ChartView } from './site/charts/chartory/chart-view';
import type { ChartDef } from './site/charts/chartory/core/shell';
import { setSiteCorner } from './site/charts/chartory/core/render';
import './site/charts/chart.css';

const LAYOUTS: Record<string, () => Promise<{ def: ChartDef }>> = {
  bars: () => import('./site/charts/chartory/types/001-bars/layout'),
  stackedBars: () => import('./site/charts/chartory/types/003-stacked-bars/layout'),
  line: () => import('./site/charts/chartory/types/010-line/layout'),
  area: () => import('./site/charts/chartory/types/011-area/layout'),
  donut: () => import('./site/charts/chartory/types/017-donut/layout'),
  progressRing: () => import('./site/charts/chartory/types/020-progress-ring/layout'),
  gauge: () => import('./site/charts/chartory/types/021-gauge/layout'),
  radar: () => import('./site/charts/chartory/types/023-radar/layout'),
  calendarHeatmap: () => import('./site/charts/chartory/types/025-calendar-heatmap/layout'),
  treemap: () => import('./site/charts/chartory/types/030-treemap/layout'),
  sankey: () => import('./site/charts/chartory/types/031-sankey/layout'),
  funnel: () => import('./site/charts/chartory/types/032-funnel/layout'),
  waterfall: () => import('./site/charts/chartory/types/042-waterfall/layout'),
  slope: () => import('./site/charts/chartory/types/044-slope/layout'),
  milestoneTrack: () => import('./site/charts/chartory/types/079-milestone-track/layout'),
  starRatings: () => import('./site/charts/chartory/types/093-star-ratings/layout'),
};

/** The rows this type can draw at all; the drawing's own limit keeps the first of them. */
export function fitRows(type: string, rows: ChartRow[]): ChartRow[] | null {
  const { min, max } = CHART_ADAPTERS[type as keyof typeof CHART_ADAPTERS].shape;
  return rows.length < min ? null : rows.slice(0, max);
}

function groundOf(el: HTMLElement | null): string | undefined {
  for (let a = el?.parentElement; a; a = a.parentElement) {
    const c = getComputedStyle(a).backgroundColor;
    if (c && c !== 'transparent' && !/^rgba\(\d+, \d+, \d+, 0\)$/.test(c)) return c;
  }
  return undefined;
}

export default function ChartKit({ type, rows, title, summary, legend = true }: { type: string; rows: ChartRow[]; title?: string; summary?: string; legend?: boolean }) {
  const [def, setDef] = React.useState<ChartDef>();
  const [ground, setGround] = React.useState<string>();
  const box = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    let on = true;
    void LAYOUTS[type]().then((m) => on && setDef(m.def));
    return () => { on = false; };
  }, [type]);
  React.useEffect(() => {
    const read = () => setGround(groundOf(box.current));
    read();
    // and again once a theme's colours have finished changing: the first reading is taken as they start to
    let settled: ReturnType<typeof setTimeout> | undefined;
    const watch = new MutationObserver(() => {
      read();
      clearTimeout(settled);
      settled = setTimeout(read, 450);
    });
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    return () => {
      clearTimeout(settled);
      watch.disconnect();
    };
  }, [def]);
  const drawn = React.useMemo(() => {
    try { return CHART_ADAPTERS[type as keyof typeof CHART_ADAPTERS].adapt(rows); } catch { return undefined; }
  }, [type, rows]);
  if (!def) return <div aria-hidden className="h-44 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />;
  if (drawn === undefined) return null;
  const radius = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--radius')) * 16;
  setSiteCorner(Number.isFinite(radius) ? radius : 8);
  const head = rows[0] ? Object.keys(rows[0]) : [];
  const common = { def: { ...def, legend: legendOf(type as keyof typeof CHART_ADAPTERS, drawn) }, data: drawn, legend, describe: { title: title ?? type, summary: summary ?? '', table: { head, rows: rows.map((r) => head.map((k) => r[k] ?? '')) } } };
  return (
    <div ref={box} className="kit-chart" style={ground ? ({ '--chart-ground': ground } as React.CSSProperties) : undefined}>
      <div className="kit-chart-s"><ChartView {...common} size="s" /></div>
      <div className="kit-chart-m"><ChartView {...common} size="m" /></div>
      <div className="kit-chart-l"><ChartView {...common} size="l" /></div>
    </div>
  );
}
