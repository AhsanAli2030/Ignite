// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import { Check, Minus } from 'lucide-react';
import { Reveal } from '../Reveal';
import { Frame, moves, type BlockBase } from './Frame';
import { RowTable } from './table';

export interface CompareTableProps extends BlockBase {
  /** What is being compared: "Hand-tied", "Studio", "Weekly". */
  columns: string[];
  /** The first cell names the thing compared. "yes" and "no" draw a tick and a dash; anything else is shown as written. */
  rows: string[][];
  /** The column to draw attention to, by index in `columns`. */
  highlight?: number;
  /** The heading of the first column. */
  corner?: string;
}

const YES = /^(yes|y|true|included|✓)$/i;
const NO = /^(no|n|false|—|-|✗)$/i;

/** One thing against another, feature by feature. */
export function CompareTable(p: CompareTableProps) {
  const { columns, rows, highlight, corner = '' } = p;
  const stagger = moves(p, 'stagger');
  const cell = (v: string) => {
    if (YES.test(v.trim())) return <span className="inline-flex"><Check aria-hidden="true" className="size-5 text-[color:var(--mark-text)]" /><span className="sr-only">Yes</span></span>;
    if (NO.test(v.trim())) return <span className="inline-flex"><Minus aria-hidden="true" className="size-5 text-muted-foreground" /><span className="sr-only">No</span></span>;
    return v;
  };
  const table = (
    <RowTable
      caption={p.heading}
      lines={p.lines !== false}
      stagger={stagger}
      columns={[{ label: corner || 'Feature' }, ...columns.map((label, i) => ({ label, align: 'center' as const, highlight: i === highlight }))]}
      rows={rows.map((r) => r.map((v, c) => (c === 0 ? v : cell(v))))}
    />
  );
  return <Frame {...p}>{moves(p, 'reveal') && !stagger ? <Reveal>{table}</Reveal> : table}</Frame>;
}
