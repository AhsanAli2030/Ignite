import Link from 'next/link';
import { Photo, Stagger, StaggerItem, cn } from '@/kit';

export type ScheduleRow = {
  no: string;
  work: string;
  covers: string;
  href?: string;
  plate?: { src: string; alt: string };
};

/**
 * The drawing set's schedule: services, steps, questions and projects as a real
 * table. `columns` are the three heads, e.g. ["Item", "Work", "What it covers"].
 * `plateHead` adds a first column of small plates, for project schedules: give
 * every row a `plate` when you use it.
 */
export function WorkSchedule({
  columns,
  rows,
  caption,
  plateHead,
  className,
}: {
  columns: [string, string, string];
  rows: ScheduleRow[];
  caption: string;
  plateHead?: string;
  className?: string;
}) {
  const withPlates = Boolean(plateHead);
  const head = 'py-3 pr-6 text-xs font-normal uppercase tracking-[0.18em] text-muted';

  return (
    <table className={cn('w-full border-collapse text-left', className)}>
      <caption className="sr-only">{caption}</caption>
      <thead className="sr-only md:not-sr-only">
        <tr>
          {withPlates ? <th scope="col" className={head}>{plateHead}</th> : null}
          {columns.map((column) => (
            <th key={column} scope="col" className={head}>{column}</th>
          ))}
        </tr>
      </thead>
      <Stagger as="tbody">
        {rows.map((row) => (
          <StaggerItem
            as="tr"
            key={row.no}
            className={cn(
              'grid gap-x-3 border-t border-rule py-4 md:table-row md:py-0',
              withPlates ? 'grid-cols-[6rem_1fr]' : 'grid-cols-[2.5rem_1fr]',
            )}
          >
            {withPlates ? (
              <td className="row-span-3 min-w-0 align-top md:py-4 md:pr-6">
                {row.plate ? (
                  <div className="w-24 border border-rule p-1 md:w-40">
                    <Photo src={row.plate.src} alt={row.plate.alt} aspect="4/3" sizes="(min-width: 768px) 160px, 96px" />
                  </div>
                ) : null}
              </td>
            ) : null}
            <td className={cn('align-top tabular-nums text-muted md:py-4 md:pr-6', withPlates && 'col-start-2')}>
              {row.no}
            </td>
            <td className={cn('min-w-0 align-top font-heading text-lg md:py-4 md:pr-6', withPlates && 'col-start-2')}>
              {row.href ? (
                <Link href={row.href} className="underline underline-offset-4 hover:text-mark-text">
                  {row.work}
                </Link>
              ) : (
                row.work
              )}
            </td>
            <td className="col-start-2 mt-1 min-w-0 align-top text-muted md:mt-0 md:py-4 md:pr-6">
              {row.covers}
            </td>
          </StaggerItem>
        ))}
      </Stagger>
    </table>
  );
}
