import Link from 'next/link';
import type { ReactNode } from 'react';
import { CountUp, Stagger, StaggerItem, cn } from '@/kit';

export type HeadToHeadRow = {
  spec: string;
  then: string;
  now: string;
  thenHref?: string;
  nowHref?: string;
  count?: boolean;
};

function Value({ value, href, count }: { value: string; href?: string; count?: boolean }): ReactNode {
  const body = count ? <CountUp value={value} /> : value;
  if (!href) return body;
  return (
    <Link href={href} className="underline decoration-2 underline-offset-4 hover:text-mark-text">
      {body}
    </Link>
  );
}

export function HeadToHead({
  thenName,
  nowName,
  rows,
  caption,
  specHeading = 'Specification',
  className,
}: {
  thenName: string;
  nowName: string;
  rows: HeadToHeadRow[];
  caption: string;
  specHeading?: string;
  className?: string;
}) {
  return (
    <table className={cn('relative w-full table-fixed border-collapse tabular-nums', className)}>
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-rule">
          <th scope="col" className="break-words px-2 py-4 text-right font-heading text-lede md:pl-0 md:pr-12">{thenName}</th>
          <th scope="col" className="w-24 bg-canvas py-4 md:w-40"><span className="sr-only">{specHeading}</span></th>
          <th scope="col" className="break-words px-2 py-4 text-left font-body text-lede font-medium md:pl-12 md:pr-0">{nowName}</th>
        </tr>
      </thead>
      <Stagger as="tbody">
        {rows.map((row) => (
          <StaggerItem as="tr" key={row.spec} className="group border-b border-rule transition-colors hover:bg-surface">
            <td className="break-words px-2 py-4 text-right font-heading text-lede md:pl-0 md:pr-12 md:text-title">
              <Value value={row.then} href={row.thenHref} count={row.count} />
            </td>
            <th scope="row" className="w-24 break-words bg-canvas px-1 py-4 text-center text-xs font-normal uppercase tracking-[0.2em] text-muted transition-colors group-hover:bg-surface md:w-40">
              {row.spec}
            </th>
            <td className="break-words px-2 py-4 text-left font-body text-lede font-medium md:pl-12 md:pr-0 md:text-title">
              <Value value={row.now} href={row.nowHref} count={row.count} />
            </td>
          </StaggerItem>
        ))}
      </Stagger>
    </table>
  );
}
