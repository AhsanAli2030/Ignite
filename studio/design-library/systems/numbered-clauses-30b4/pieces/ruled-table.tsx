import Link from 'next/link';
import { Stagger, StaggerItem } from '@/kit';

type Row = { name: string; text?: string; figure?: string; href?: string };

export function RuledTable({ columns, rows, caption }: { columns: string[]; rows: Row[]; caption?: string }) {
  return (
    <table className="block w-full text-left md:table">
      {caption ? <caption className="sr-only">{caption}</caption> : null}
      <thead className="hidden text-sm text-muted md:table-header-group">
        <tr>
          {columns.map((c) => (
            <th key={c} scope="col" className="pb-3 pr-8 font-normal">{c}</th>
          ))}
        </tr>
      </thead>
      <Stagger as="tbody" className="block md:table-row-group">
        {rows.map((r) => (
          <StaggerItem as="tr" key={r.name} className="block border-t border-rule md:table-row">
            <th scope="row" className="block pt-5 pb-1 pr-8 font-heading text-lede font-normal md:table-cell md:py-5 md:align-top">
              {r.href ? <Link href={r.href} className="underline-offset-4 hover:underline">{r.name}</Link> : r.name}
            </th>
            <td className="block pb-5 pr-8 text-muted md:table-cell md:py-5 md:align-top">{r.text}</td>
            {columns.length > 2 ? <td className="block pb-5 font-heading text-lede md:table-cell md:py-5 md:align-top">{r.figure}</td> : null}
          </StaggerItem>
        ))}
      </Stagger>
    </table>
  );
}