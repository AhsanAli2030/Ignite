import Link from 'next/link';
import { cn } from '@/kit';

type Row = { cells: string[]; href?: string };

type Props = {
  columns: string[];
  rows: Row[];
  caption?: string;
  className?: string;
};

export function JobSheet({ columns, rows, caption, className }: Props) {
  const three = columns.length > 2;
  return (
    <table className={cn('w-full text-left', className)}>
      {caption ? <caption className="mb-4 text-center text-sm text-muted">{caption}</caption> : null}
      <thead>
        <tr className="border-b border-rule bg-surface">
          <th scope="col" className="px-3 py-3 text-sm font-normal text-muted">{columns[0]}</th>
          <th scope="col" className="px-3 py-3 text-sm font-normal text-muted">{columns[1]}</th>
          {three ? (
            <th scope="col" className="hidden px-3 py-3 text-sm font-normal text-muted md:table-cell">{columns[2]}</th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-rule align-top">
            <th scope="row" className="px-3 py-3 font-body font-normal text-ink">
              {r.href ? (
                <Link href={r.href} className="underline decoration-rule underline-offset-4 hover:decoration-mark">
                  {r.cells[0]}
                </Link>
              ) : (
                r.cells[0]
              )}
            </th>
            <td className="px-3 py-3 font-mono text-sm tabular-nums text-ink">
              {r.cells[1]}
              {three && r.cells[2] ? <span className="mt-1 block text-muted md:hidden">{r.cells[2]}</span> : null}
            </td>
            {three ? (
              <td className="hidden px-3 py-3 font-mono text-sm tabular-nums text-ink md:table-cell">{r.cells[2]}</td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
