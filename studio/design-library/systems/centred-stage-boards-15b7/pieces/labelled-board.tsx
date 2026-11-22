import { Stagger, StaggerItem, cn } from '@/kit';
import { IdeaMark, type FigureCoat, type FigureMarkings } from '@/components/idea-mark';

export type BoardRow = {
  name: string;
  details: string[];
  sprite?: { coat?: FigureCoat; markings?: FigureMarkings; helmet?: boolean };
};

/**
 * The board for every repeated thing. `columns` runs: first cell, name, then one per detail.
 * Columns from `phoneColumns` onward appear only from `md`. The row number shows order only.
 */
export function LabelledBoard({
  caption,
  columns,
  rows,
  phoneColumns = 3,
  className,
}: {
  caption: string;
  columns: string[];
  rows: BoardRow[];
  phoneColumns?: number;
  className?: string;
}) {
  const responsive = (i: number) => (i >= phoneColumns ? 'hidden md:table-cell' : undefined);

  return (
    <table className={cn('mx-auto w-full max-w-4xl table-fixed text-center', className)}>
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          {columns.map((label, i) => (
            <th
              key={label}
              scope="col"
              className={cn(
                'border-b-2 border-accent px-1 pb-3 text-xs font-normal uppercase tracking-[0.25em] text-mark-text break-words',
                i === 0 && 'w-16 md:w-24',
                responsive(i),
              )}
            >
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <Stagger as="tbody" amount={0.1}>
        {rows.map((row, r) => (
          <StaggerItem as="tr" key={row.name} className="border-b border-dashed border-rule">
            <td className="px-1 py-4 break-words">
              {row.sprite ? (
                <IdeaMark {...row.sprite} className="mx-auto h-10 w-10" />
              ) : (
                <span className="text-mark-text">{String(r + 1).padStart(2, '0')}</span>
              )}
            </td>
            <td className={cn('px-1 py-4 font-heading text-lede break-words', responsive(1))}>{row.name}</td>
            {row.details.map((detail, d) => (
              <td key={d} className={cn('px-1 py-4 text-muted break-words', responsive(d + 2))}>
                {detail}
              </td>
            ))}
          </StaggerItem>
        ))}
      </Stagger>
    </table>
  );
}
