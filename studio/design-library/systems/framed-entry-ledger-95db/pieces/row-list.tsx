import Link from 'next/link';
import { Reveal, cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

/**
 * The site's row list: where items are compared and action on. Full Container width.
 * Phones keep three columns: Ref, Item, and Value with the Open link beneath the price.
 *
 * <RowList
 *   columns={{ entry: 'Ref', item: 'Item', detailA: 'Detail A', detailB: 'Detail B', price: 'Value', action: 'Open' }}
 *   actionLabel="Open"
 *   entries={[{ entry: '12', item: '…', detailA: '…', detailB: '…', price: '…', closes: '…', src: 'unsplash:…', alt: '…', href: '#action' }]}
 * />
 * Leave `src` out for a drawn framed mark. `closes` is a short tracked line under the item's name.
 */
export function RowList({
  columns,
  actionLabel,
  entries,
  className,
}: {
  columns: { entry: string; item: string; detailA: string; detailB: string; price: string; action: string };
  actionLabel: string;
  entries: {
    entry: string;
    item: string;
    detailA?: string;
    detailB?: string;
    price?: string;
    closes?: string;
    src?: string;
    alt?: string;
    href: string;
  }[];
  className?: string;
}) {
  const th = 'border-b border-rule pb-3 pr-3 align-bottom text-xs font-semibold uppercase tracking-[0.18em] text-muted';
  const actionLink =
    'font-semibold underline underline-offset-4 transition-[text-decoration-thickness] hover:decoration-2';
  return (
    <Reveal className={className}>
      <table className="w-full table-fixed border-collapse text-left">
        <thead>
          <tr>
            <th scope="col" className={cn(th, 'w-14 md:w-24')}>{columns.entry}</th>
            <th scope="col" className={th}>{columns.item}</th>
            <th scope="col" className={cn(th, 'hidden w-20 md:table-cell')}>{columns.detailA}</th>
            <th scope="col" className={cn(th, 'hidden w-28 md:table-cell')}>{columns.detailB}</th>
            <th scope="col" className={cn(th, 'w-24 md:w-36')}>{columns.price}</th>
            <th scope="col" className={cn(th, 'hidden w-20 md:table-cell')}>{columns.action}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((l) => (
            <tr key={l.entry} className="border-b border-rule align-middle transition-colors hover:bg-surface">
              <td className="py-4 pr-3 font-heading text-xl tabular-nums">{l.entry}</td>
              <td className="py-4 pr-3">
                <div className="flex items-center gap-3 md:gap-4">
                  <IdeaMark
                    thumb
                    src={l.src}
                    alt={l.alt ?? ''}
                    aspect="4/3"
                    sizes="(min-width: 768px) 112px, 80px"
                    className="w-20 shrink-0 md:w-28"
                  />
                  <div className="min-w-0">
                    <p className="break-words font-heading text-xl leading-tight">{l.item}</p>
                    {l.closes ? (
                      <p className="mt-1 text-xs font-semibold uppercase tracking-[0.18em] text-muted">{l.closes}</p>
                    ) : null}
                  </div>
                </div>
              </td>
              <td className="hidden py-4 pr-3 tabular-nums md:table-cell">{l.detailA}</td>
              <td className="hidden py-4 pr-3 tabular-nums md:table-cell">{l.detailB}</td>
              <td className="py-4 pr-3">
                <p className="font-heading text-xl tabular-nums">{l.price}</p>
                <Link href={l.href} className={cn(actionLink, 'mt-1 inline-block md:hidden')}>
                  {actionLabel}
                </Link>
              </td>
              <td className="hidden py-4 md:table-cell">
                <Link href={l.href} className={actionLink}>
                  {actionLabel}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Reveal>
  );
}
