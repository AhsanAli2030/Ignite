import Link from 'next/link';
import { cn } from '@/kit';
import { ButterflyBar } from '@/components/butterfly-bar';

function Side({ text, href }: { text: string; href?: string }) {
  if (!href) return <>{text}</>;
  return (
    <Link href={href} className="hover:underline hover:underline-offset-4">
      {text}
    </Link>
  );
}

/** One or two `<tr>`s for a `<table className="w-full table-fixed border-collapse">`: classic, label on the spine, modern. */
export function ContestRow({
  classic,
  label,
  modern,
  classicHref,
  modernHref,
  classicValue,
  modernValue,
  backing = 'bg-canvas',
}: {
  /** Left cell: the classic's value, or an item's name. */
  classic: string;
  /** Centre cell: a stat's name, a group or a year. */
  label: string;
  /** Right cell: the modern's value, the other side's item, or the year's other event. */
  modern: string;
  classicHref?: string;
  modernHref?: string;
  /** Both figures from the plan draw a butterfly bar under the row. */
  classicValue?: number;
  modernValue?: number;
  /** The band's own background, so the label interrupts the spine. */
  backing?: string;
}) {
  const bar = classicValue !== undefined && modernValue !== undefined;
  const cell = 'py-4 align-baseline font-heading font-normal text-lede tabular-nums break-words';
  return (
    <>
      <tr className={bar ? undefined : 'border-b border-rule'}>
        <td className={cn(cell, 'pr-2 text-right md:pr-6')}>
          <Side text={classic} href={classicHref} />
        </td>
        <td className="w-[28%] break-words py-4 text-center align-baseline text-sm text-muted">
          <span className={cn('px-2', backing)}>{label}</span>
        </td>
        <td className={cn(cell, 'pl-2 text-left text-mark-text md:pl-6')}>
          <Side text={modern} href={modernHref} />
        </td>
      </tr>
      {bar ? (
        <tr className="border-b border-rule">
          <td colSpan={3} className="pb-4">
            <ButterflyBar classic={classicValue} modern={modernValue} />
          </td>
        </tr>
      ) : null}
    </>
  );
}
