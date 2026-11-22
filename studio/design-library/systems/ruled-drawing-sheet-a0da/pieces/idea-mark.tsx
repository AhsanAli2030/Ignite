'use client';

import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/kit';

/**
 * The site's one recurring drawn mark. Goes in flow at the top of a cell so the line starts on the sheet
 * line above it: `<IdeaMark className="-mt-5 md:-mt-10" />`.
 * `drop` is the length of the line in px, so it can be small or large.
 */
export function IdeaMark({
  drop = 120,
  foot = true,
  className,
}: {
  drop?: number;
  foot?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const tip = drop + 26;
  const base = tip + 6;
  const height = foot ? base + 1 : tip + 1;

  return (
    <div
      aria-hidden="true"
      className={cn('relative text-mark', className)}
      style={{ width: 40, height }}
    >
      <motion.div
        className="absolute inset-0"
        style={{ transformOrigin: '8px 0px' }}
        whileInView={reduce ? undefined : { rotate: [0, 5, -3.5, 2, -0.8, 0] }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 2.4, ease: 'easeInOut' }}
      >
        <svg width="40" height={height} viewBox={`0 0 40 ${height}`} fill="none" className="block">
          <line x1="8" y1="0" x2="8" y2={drop} stroke="currentColor" strokeWidth="1" />
          <path
            d={`M5.5 ${drop} h5 v4 l3 3 v5 L8 ${tip} L2.5 ${drop + 12} v-5 l3 -3 z`}
            fill="currentColor"
          />
        </svg>
      </motion.div>
      {foot ? (
        <svg
          width="40"
          height={height}
          viewBox={`0 0 40 ${height}`}
          fill="none"
          className="absolute inset-0 block"
        >
          <line x1="0" y1={base + 0.5} x2="40" y2={base + 0.5} stroke="currentColor" strokeWidth="1" />
          <path d={`M15 ${base} V${base - 7} H8`} stroke="currentColor" strokeWidth="1" />
        </svg>
      ) : null}
    </div>
  );
}
