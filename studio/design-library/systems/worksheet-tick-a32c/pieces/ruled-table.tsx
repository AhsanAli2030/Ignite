'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { cn } from '@/kit';
import { OpenMark, Tick } from '@/components/idea-mark';

type LedgerColumn = {
  label: string;
  /** 'right' for figures: right aligned, tabular numerals. */
  align?: 'left' | 'right';
  /** Set true to drop this column at phone width; its text repeats under the first cell. */
  desktopOnly?: boolean;
};

type LedgerRow = {
  /** One string per column, in column order. */
  cells: string[];
  /** Makes the first cell a link to this page. */
  href?: string;
  /** Marks the row in the mark column: a tick, or an open ring for an item awaiting a decision. */
  mark?: 'tick' | 'open';
  /** What the mark means, for screen readers. */
  markLabel?: string;
  /** Highlights the row with the surface tint: the row being matched or flagged. */
  highlight?: boolean;
};

/**
 * The site's one way of showing anything repeated: features, steps, controls, questions, plans, people.
 * Rows stagger in by themselves, so don't wrap it in Stagger. Rows are fully visible without JavaScript.
 * Give `markColumn` a heading to add a narrow column of ticks.
 */
export function RuledTable({
  caption,
  columns,
  rows,
  markColumn,
  className,
}: {
  caption: string;
  columns: LedgerColumn[];
  rows: LedgerRow[];
  markColumn?: string;
  className?: string;
}) {
  const ref = useRef<HTMLTableElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.1 });
  const reduce = useReducedMotion();
  const [stage, setStage] = useState<'rest' | 'armed' | 'playing'>('rest');

  useEffect(() => {
    if (!reduce) setStage('armed');
  }, [reduce]);

  useEffect(() => {
    if (stage !== 'armed' || !inView) return;
    const frame = requestAnimationFrame(() => setStage('playing'));
    return () => cancelAnimationFrame(frame);
  }, [stage, inView]);

  return (
    <table ref={ref} className={cn('w-full border-collapse', className)}>
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-ink bg-surface">
          {columns.map((column, c) => (
            <th
              key={column.label}
              scope="col"
              className={cn(
                'py-2 pr-4 align-bottom text-sm font-medium text-muted',
                c === 0 && 'pl-2',
                column.align === 'right' ? 'text-right' : 'text-left',
                column.desktopOnly && 'hidden md:table-cell',
              )}
            >
              {column.label}
            </th>
          ))}
          {markColumn ? (
            <th scope="col" className="w-12 py-2 pr-2 text-left align-bottom text-sm font-medium text-muted">
              {markColumn}
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, r) => (
          <motion.tr
            key={r}
            initial={false}
            animate={stage === 'armed' ? { opacity: 0, y: 8 } : { opacity: 1, y: 0 }}
            transition={
              stage === 'playing'
                ? { duration: 0.4, delay: Math.min(r, 8) * 0.07, ease: [0.2, 0.7, 0.2, 1] }
                : { duration: 0 }
            }
            className={cn('border-b border-rule', row.highlight && 'bg-surface')}
          >
            {columns.map((column, c) => {
              const text = row.cells[c] ?? '';
              if (c === 0) {
                return (
                  <th key={column.label} scope="row" className="py-3 pl-2 pr-4 text-left align-top font-medium">
                    {row.href ? (
                      <Link href={row.href} className="font-medium underline underline-offset-4 hover:text-accent">
                        {text}
                      </Link>
                    ) : (
                      text
                    )}
                    {columns.map((other, o) =>
                      other.desktopOnly && row.cells[o] ? (
                        <span key={other.label} className="mt-1 block text-sm font-normal text-muted md:hidden">
                          {row.cells[o]}
                        </span>
                      ) : null,
                    )}
                  </th>
                );
              }
              return (
                <td
                  key={column.label}
                  className={cn(
                    'py-3 pr-4 align-top',
                    column.align === 'right' && 'text-right tabular-nums',
                    column.desktopOnly && 'hidden md:table-cell',
                  )}
                >
                  {text}
                </td>
              );
            })}
            {markColumn ? (
              <td className="py-3 pr-2 align-top">
                {row.mark === 'tick' ? <Tick label={row.markLabel} /> : null}
                {row.mark === 'open' ? <OpenMark label={row.markLabel} /> : null}
              </td>
            ) : null}
          </motion.tr>
        ))}
      </tbody>
    </table>
  );
}
