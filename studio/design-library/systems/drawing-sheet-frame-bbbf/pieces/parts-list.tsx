import { Stagger, StaggerItem, cn } from '@/kit';

type Row = { no: number | string; part: string; material?: string; price?: string };

type Props = {
  rows: Row[];
  caption?: string;
  partHeading?: string;
  materialHeading?: string;
  priceHeading?: string;
  className?: string;
};

/** The bill of materials: part number, part, material, unit price. */
export function PartsList({
  rows,
  caption,
  partHeading = 'Part',
  materialHeading = 'Material',
  priceHeading = 'Price',
  className,
}: Props) {
  const hasMaterial = rows.some((r) => r.material);
  const hasPrice = rows.some((r) => r.price);
  return (
    <table className={cn('w-full text-sm tabular-nums', className)}>
      {caption && <caption className="mb-3 text-left text-sm text-muted">{caption}</caption>}
      <thead>
        <tr className="border-t border-ink text-left">
          <th scope="col" className="w-12 py-3 font-semibold">No.</th>
          <th scope="col" className="py-3 pr-4 font-semibold">{partHeading}</th>
          {hasMaterial && <th scope="col" className="hidden py-3 pr-4 font-semibold md:table-cell">{materialHeading}</th>}
          {hasPrice && <th scope="col" className="py-3 text-right font-semibold">{priceHeading}</th>}
        </tr>
      </thead>
      <Stagger as="tbody" className="divide-y divide-rule border-b border-rule">
        {rows.map((r) => (
          <StaggerItem as="tr" key={`${r.no}-${r.part}`}>
            <td className="w-12 py-3 align-top font-heading font-semibold text-mark-text">{r.no}</td>
            <td className="py-3 pr-4 align-top text-ink">{r.part}</td>
            {hasMaterial && <td className="hidden py-3 pr-4 align-top text-muted md:table-cell">{r.material ?? ''}</td>}
            {hasPrice && <td className="py-3 text-right align-top text-ink">{r.price ?? ''}</td>}
          </StaggerItem>
        ))}
      </Stagger>
    </table>
  );
}
