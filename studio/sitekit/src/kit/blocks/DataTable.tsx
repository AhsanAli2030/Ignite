import { cn } from '../cn';
import { Reveal } from '../Reveal';
import { Frame, moves, type BlockBase } from './Frame';
import { RowTable } from './table';

export interface DataTableProps extends BlockBase {
  columns: string[];
  rows: string[][];
  /** Columns of figures read better lined up on the right. */
  numeric?: number[];
  /** A column drawn with a small bar under each figure, to show its share of the largest. */
  meter?: number;
  caption?: string;
}

const number = (s: string) => { const n = parseFloat(s.replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? n : 0; };

/** Facts laid out in rows and columns, when that is honestly what they are: a stock list, opening times, a schedule. */
export function DataTable(p: DataTableProps) {
  const { columns, rows, meter, caption, classes } = p;
  const auto = columns.map((_, c) => c > 0 && rows.every((r) => /^[^a-zA-Z]*\d[\d,.\s]*[^a-zA-Z]{0,3}$/.test(r[c] ?? '')));
  const numeric = (c: number) => (p.numeric ? p.numeric.includes(c) : auto[c]);
  const top = meter === undefined ? 0 : Math.max(...rows.map((r) => number(r[meter] ?? ''))) || 1;
  const stagger = moves(p, 'stagger');
  const table = (
    <RowTable
      caption={caption ?? p.heading}
      lines={p.lines !== false}
      stagger={stagger}
      columns={columns.map((label, c) => ({ label, align: numeric(c) || c === meter ? 'right' : 'left' }))}
      cellClassName={classes?.text}
      rows={rows.map((r) => columns.map((_, c) => (c === meter ? (
        <span className="inline-flex w-full min-w-24 flex-col items-end gap-1 md:items-stretch">
          <span className="tabular-nums md:text-right">{r[c]}</span>
          <span aria-hidden="true" className="kit-meter block h-1 w-full rounded-site bg-[color-mix(in_oklab,var(--ink)_10%,transparent)]">
            <span className="block h-full rounded-site bg-mark" style={{ width: `${(number(r[c] ?? '') / top) * 100}%` }} />
          </span>
        </span>
      ) : <span className={cn(numeric(c) && 'tabular-nums')}>{r[c]}</span>)))}
    />
  );
  return <Frame {...p}>{moves(p, 'reveal') && !stagger ? <Reveal>{table}</Reveal> : table}</Frame>;
}
