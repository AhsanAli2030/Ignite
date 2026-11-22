import { Chart, type ChartType } from '../Chart';
import type { ChartRow } from '../charts/adapters';
import { Reveal } from '../Reveal';
import { Frame, moves, type BlockBase } from './Frame';

export interface ChartBlockProps extends BlockBase {
  chart: ChartType;
  /** The table it draws: see studio-shared's CHART_TYPES for each type's columns. */
  rows: ChartRow[];
  /** Tells two charts of one type on a page apart. */
  id?: string;
}

/** A section with one chart in it, drawn on the server from a table of real figures. */
export function ChartBlock(p: ChartBlockProps) {
  const { chart, rows, id, heading, body } = p;
  const drawn = <Chart type={chart} rows={rows} id={id} title={heading} summary={body} />;
  return <Frame {...p} head={p.head ?? 'top'}>{moves(p, 'reveal') ? <Reveal>{drawn}</Reveal> : drawn}</Frame>;
}
