import Link from 'next/link';
import { Stagger, StaggerItem } from '@/kit';

export type LedgerRow = {
  before: string;
  after: string;
  /** Makes the words of the left cell a link to where this row leads. */
  href?: string;
  /** A plain line under the before, e.g. marking a placeholder entry. */
  note?: string;
  /** A text link under the after, e.g. the category it belongs to. */
  link?: { label: string; href: string };
};

export function BeforeAndAfterLedger({
  beforeLabel,
  afterLabel,
  caption,
  rows,
}: {
  beforeLabel: string;
  afterLabel: string;
  caption?: string;
  rows: LedgerRow[];
}) {
  return (
    <table className="block w-full table-fixed border-separate border-spacing-0 md:table">
      {caption ? <caption className="sr-only">{caption}</caption> : null}
      <thead className="hidden md:table-header-group">
        <tr className="border-t">
          <th
            scope="col"
            className="border-t border-r px-[var(--gutter)] py-6 text-left align-top text-sm font-normal text-muted md:w-1/2"
          >
            <span className="block md:pr-16">{beforeLabel}</span>
          </th>
          <th
            scope="col"
            className="border-t px-[var(--gutter)] py-6 text-left align-top text-sm font-normal text-muted md:w-1/2"
          >
            <span className="block md:pl-16">{afterLabel}</span>
          </th>
        </tr>
      </thead>
      <Stagger as="tbody" gap={0.14} amount={0.05} className="block md:table-row-group">
        {rows.map((row, index) => (
          <StaggerItem as="tr" key={index} className="block border-t md:table-row md:border-t-0">
            <td className="block px-[var(--gutter)] py-8 align-top text-lede text-muted md:table-cell md:w-1/2 md:border-t md:border-r md:py-12">
              <div className="max-w-[46ch] md:pr-16">
                <span className="mb-2 block text-sm text-muted md:hidden">{beforeLabel}</span>
                {row.href ? (
                  <Link
                    href={row.href}
                    className="underline-offset-4 hover:underline focus-visible:underline"
                  >
                    {row.before}
                  </Link>
                ) : (
                  <p>{row.before}</p>
                )}
                {row.note ? <p className="mt-3 text-base text-muted">{row.note}</p> : null}
              </div>
            </td>
            <td className="block px-[var(--gutter)] py-8 align-top text-lede text-ink md:table-cell md:w-1/2 md:border-t md:py-12">
              <div className="max-w-[46ch] md:pl-16">
                <span className="mb-2 block text-sm text-muted md:hidden">{afterLabel}</span>
                <p>{row.after}</p>
                {row.link ? (
                  <Link
                    href={row.link.href}
                    className="mt-4 inline-block text-base text-mark-text underline underline-offset-4 hover:decoration-2"
                  >
                    {row.link.label}
                  </Link>
                ) : null}
              </div>
            </td>
          </StaggerItem>
        ))}
      </Stagger>
    </table>
  );
}
