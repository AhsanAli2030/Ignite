import { Section, cn } from '@/kit';

type TableTileProps = {
  /** The item's name. */
  title: string;
  /** The small label above it. */
  label: string;
  /** Column headings, in sentence case. */
  columns: { item: string; time: string; height: string };
  /** One row for each entry. A dash until live data is connected. */
  rows: { item: string; time?: string; height?: string }[];
  tone?: 'surface' | 'ink';
  /** Grid spans and heights in the wall. */
  className?: string;
};

/** One small table of times and values, set on its own tile. */
export function TableTile({ title, label, columns, rows, tone = 'surface', className }: TableTileProps) {
  return (
    <Section as="div" tone={tone} pad="none" className={cn('col-span-2 min-w-0 rounded-site p-5 md:p-7', className)}>
      <div className="flex h-full flex-col justify-between gap-8">
        <div>
          <p className="text-sm text-muted">{label}</p>
          <h3 className="mt-1 font-heading text-xl font-semibold">{title}</h3>
        </div>
        <table className="w-full text-left">
          <caption className="sr-only">
            {label}: {title}
          </caption>
          <thead>
            <tr className="text-sm text-muted">
              <th scope="col" className="pb-2 pr-3 font-normal">{columns.item}</th>
              <th scope="col" className="pb-2 pr-3 font-normal">{columns.time}</th>
              <th scope="col" className="pb-2 font-normal">{columns.height}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={`${row.item}-${i}`}>
                <th scope="row" className="py-1 pr-3 text-sm font-normal">{row.item}</th>
                <td className="py-1 pr-3 font-heading text-xl font-medium tabular-nums">{row.time ?? '—'}</td>
                <td className="py-1 font-heading text-xl font-medium tabular-nums">{row.height ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
