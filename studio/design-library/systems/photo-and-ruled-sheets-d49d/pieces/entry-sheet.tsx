import Link from 'next/link';
import { Stagger, StaggerItem, cn } from '@/kit';

export type EntrySheetEntry = {
  name: string;
  group: string;
  period: string;
  note?: string;
  href?: string;
};

const HEAD = 'py-3 pr-3 text-left align-bottom text-xs font-semibold uppercase tracking-[0.18em] text-muted';

/**
 * The items as a entry sheet. The first column is a running index, not a identifier.
 * `on` is the tone of the band it sits on, so the row hover flips to the other grey.
 * Keep several groups in one sheet, or one sheet per group under its own heading row.
 */
export function EntrySheet({
  entries,
  heads,
  on = 'canvas',
  className,
}: {
  entries: EntrySheetEntry[];
  heads: { order: string; subject: string; group: string; period: string };
  on?: 'canvas' | 'surface';
  className?: string;
}) {
  const hover = on === 'surface' ? 'hover:bg-canvas' : 'hover:bg-surface';

  return (
    <table className={cn('w-full table-fixed border-collapse text-left', className)}>
      <thead>
        <tr className="border-b-2 border-ink">
          <th scope="col" className={cn(HEAD, 'w-14 md:w-24')}>
            <span className="sr-only md:not-sr-only">{heads.order}</span>
          </th>
          <th scope="col" className={HEAD}>{heads.subject}</th>
          <th scope="col" className={cn(HEAD, 'hidden w-1/5 md:table-cell')}>{heads.group}</th>
          <th scope="col" className={cn(HEAD, 'w-24 md:w-1/5')}>{heads.period}</th>
        </tr>
      </thead>
      <Stagger as="tbody" gap={0.05}>
        {entries.map((entry, i) => (
          <StaggerItem
            as="tr"
            key={`${entry.group}-${entry.name}`}
            className={cn('border-b border-rule transition-colors duration-150', hover)}
          >
            <td className="py-3 pr-3 align-baseline font-heading text-3xl font-normal tabular-nums">
              {String(i + 1).padStart(2, '0')}
            </td>
            <th scope="row" className="py-3 pr-3 text-left align-baseline font-normal">
              <span className="block break-words font-heading text-2xl font-normal uppercase leading-none md:text-4xl">
                {entry.href ? (
                  <Link href={entry.href} className="underline-offset-4 hover:underline">
                    {entry.name}
                  </Link>
                ) : (
                  entry.name
                )}
              </span>
              <span className="mt-1 block text-xs font-semibold uppercase tracking-[0.18em] text-muted md:hidden">
                {entry.group}
              </span>
              {entry.note ? <span className="mt-1 block text-sm text-muted">{entry.note}</span> : null}
            </th>
            <td className="hidden py-3 pr-3 align-baseline text-xs font-semibold uppercase tracking-[0.18em] text-muted md:table-cell">
              {entry.group}
            </td>
            <td className="break-words py-3 pr-3 align-baseline font-heading text-xl font-normal tabular-nums md:text-3xl">
              {entry.period}
            </td>
          </StaggerItem>
        ))}
      </Stagger>
    </table>
  );
}
