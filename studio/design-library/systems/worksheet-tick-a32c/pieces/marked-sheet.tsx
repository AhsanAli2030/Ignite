'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { cn } from '@/kit';
import { OpenMark, Tick } from '@/components/idea-mark';

type SheetRow = {
  item: string;
  /** The entry it is matched against. */
  match: string;
  amount: string;
  /** Leaves the stroke short and the row highlighted: an exception awaiting a decision. */
  flagged?: boolean;
  /** A short reason, shown under the item on a flagged row. */
  note?: string;
};

const STEP = 0.55;
const EASE = [0.2, 0.7, 0.2, 1] as const;

/**
 * The mark played out: each item meets its match, the stroke closes, the tick lands,
 * and the sheet ends on a double-ruled last row. A flagged row's stroke stops short and stays open.
 * Fully drawn without JavaScript or with reduced motion. At phone width: invoice, amount and mark only.
 */
export function MarkedSheet({
  tableLabel,
  itemHeading,
  matchHeading,
  amountHeading,
  markHeading,
  matchedLabel,
  flaggedLabel,
  rows,
  totalLabel,
  totalAmount,
  caption,
  className,
}: {
  tableLabel: string;
  itemHeading: string;
  matchHeading: string;
  amountHeading: string;
  markHeading: string;
  matchedLabel: string;
  flaggedLabel: string;
  rows: SheetRow[];
  totalLabel: string;
  totalAmount?: string;
  /** Always `Illustrative sample, not client data`, or the site's wording of it. */
  caption: string;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.25 });
  const reduce = useReducedMotion();
  const [stage, setStage] = useState<'rest' | 'armed' | 'playing'>('rest');
  const [active, setActive] = useState<number | null>(null);
  const count = rows.length;

  useEffect(() => {
    if (!reduce) setStage('armed');
  }, [reduce]);

  useEffect(() => {
    if (stage !== 'armed' || !inView) return;
    const frame = requestAnimationFrame(() => setStage('playing'));
    return () => cancelAnimationFrame(frame);
  }, [stage, inView]);

  useEffect(() => {
    if (stage !== 'playing' || count === 0) return;
    let current = 0;
    setActive(0);
    const timer = setInterval(() => {
      current += 1;
      if (current >= count) {
        setActive(null);
        clearInterval(timer);
      } else {
        setActive(current);
      }
    }, STEP * 1000);
    return () => clearInterval(timer);
  }, [stage, count]);

  const armed = stage === 'armed';
  const timing = (delay: number, duration = 0.35) =>
    stage === 'playing' ? { duration, delay, ease: EASE } : { duration: 0 };

  return (
    <figure ref={ref} className={cn('min-w-0', className)}>
      <table className="w-full border-collapse">
        <caption className="sr-only">{tableLabel}</caption>
        <thead>
          <tr className="border-b border-ink bg-surface">
            <th scope="col" className="py-2 pl-2 pr-4 text-left text-sm font-medium text-muted">{itemHeading}</th>
            <td aria-hidden="true" className="hidden w-20 md:table-cell" />
            <th scope="col" className="hidden py-2 pr-4 text-left text-sm font-medium text-muted md:table-cell">{matchHeading}</th>
            <th scope="col" className="py-2 pr-4 text-right text-sm font-medium text-muted">{amountHeading}</th>
            <th scope="col" className="w-12 py-2 pr-2 text-left text-sm font-medium text-muted">{markHeading}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const start = i * STEP;
            return (
              <tr key={i} className={cn('border-b border-rule', (row.flagged || active === i) && 'bg-surface')}>
                <th scope="row" className="py-3 pl-2 pr-4 text-left align-top font-medium">
                  {row.item}
                  {row.flagged && row.note ? (
                    <span className="mt-1 block text-sm font-normal text-muted">{row.note}</span>
                  ) : null}
                </th>
                <td aria-hidden="true" className="hidden py-3 pr-2 align-top md:table-cell">
                  <motion.span
                    initial={false}
                    animate={{ scaleX: armed ? 0 : row.flagged ? 0.45 : 1 }}
                    transition={timing(start + 0.15)}
                    className={cn('mt-3 block h-0.5 w-full origin-left', row.flagged ? 'bg-ink' : 'bg-accent')}
                  />
                </td>
                <td className="hidden py-3 pr-4 align-top md:table-cell">
                  <motion.span
                    initial={false}
                    animate={armed ? { opacity: 0.35, x: 14 } : { opacity: 1, x: 0 }}
                    transition={timing(start)}
                    className="block"
                  >
                    {row.match}
                  </motion.span>
                </td>
                <td className="py-3 pr-4 text-right align-top tabular-nums">{row.amount}</td>
                <td className="py-3 pr-2 align-top">
                  <motion.span
                    initial={false}
                    animate={armed ? { opacity: 0, scale: 0.5 } : { opacity: 1, scale: 1 }}
                    transition={timing(start + 0.35, 0.25)}
                    className="inline-block"
                  >
                    {row.flagged ? <OpenMark label={flaggedLabel} /> : <Tick label={matchedLabel} />}
                  </motion.span>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <motion.tr
            initial={false}
            animate={armed ? { opacity: 0 } : { opacity: 1 }}
            transition={timing(count * STEP + 0.2, 0.45)}
            className="border-b-4 border-double border-ink font-semibold"
          >
            <th scope="row" className="py-3 pl-2 pr-4 text-left align-top font-semibold">{totalLabel}</th>
            <td aria-hidden="true" className="hidden md:table-cell" />
            <td aria-hidden="true" className="hidden md:table-cell" />
            <td className="py-3 pr-4 text-right align-top tabular-nums">{totalAmount}</td>
            <td className="py-3 pr-2 align-top"><Tick /></td>
          </motion.tr>
        </tfoot>
      </table>
      <figcaption className="mt-3 text-sm text-muted">{caption}</figcaption>
    </figure>
  );
}
