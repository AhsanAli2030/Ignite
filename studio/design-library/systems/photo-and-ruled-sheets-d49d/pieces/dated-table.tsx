import Link from 'next/link';
import { Stagger, StaggerItem, cn } from '@/kit';

export type DatedTableEntry = {
  year: string;
  subject: string;
  event: string;
  href?: string;
};

const HEAD = 'py-3 pr-3 text-left align-bottom text-xs font-semibold uppercase tracking-[0.18em] text-muted';

/**
 * History as a dated table: year, subject, what happened, one ruled row each.
 * `on` is the tone of the band it sits on, so the row hover flips to the other grey.
 */
export function DatedTable({
  entries,
  heads,
  on = 'canvas',
  className,
}: {
  entries: DatedTableEntry[];
  heads: { year: string; subject: string; event: string };
  on?: 'canvas' | 'surface';
  className?: string;
}) {
  const hover = on === 'surface' ? 'hover:bg-canvas' : 'hover:bg-surface';

  return (
    <table className={cn('w-full table-fixed border-collapse text-left', className)}>
      <thead>
        <tr className="border-b-2 border-ink">
          <th scope="col" className={cn(HEAD, 'w-20 md:w-32')}>{heads.year}</th>
          <th scope="col" className={cn(HEAD, 'w-[30%]')}>{heads.subject}</th>
          <th scope="col" className={HEAD}>{heads.event}</th>
        </tr>
      </thead>
      <Stagger as="tbody" gap={0.05}>
        {entries.map((entry) => (
          <StaggerItem
            as="tr"
            key={`${entry.year}-${entry.subject}-${entry.event}`}
            className={cn('border-b border-rule transition-colors duration-150', hover)}
          >
            <th scope="row" className="py-3 pr-3 text-left align-baseline font-heading text-3xl font-normal tabular-nums">
              {entry.year}
            </th>
            <td className="break-words py-3 pr-3 align-baseline font-heading text-xl font-normal uppercase leading-none md:text-3xl">
              {entry.href ? (
                <Link href={entry.href} className="underline-offset-4 hover:underline">
                  {entry.subject}
                </Link>
              ) : (
                entry.subject
              )}
            </td>
            <td className="py-3 pr-3 align-baseline text-sm md:text-base">{entry.event}</td>
          </StaggerItem>
        ))}
      </Stagger>
    </table>
  );
}
