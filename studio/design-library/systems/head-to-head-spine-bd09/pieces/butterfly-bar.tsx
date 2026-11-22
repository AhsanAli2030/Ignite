'use client';

import { useRef } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { cn } from '@/kit';

export function ButterflyBar({
  classic,
  modern,
  max,
  className,
}: {
  /** The classic's figure, from the plan. Grows left from the spine. */
  classic: number;
  /** The modern's figure, in the same unit. Grows right from the spine. */
  modern: number;
  /** The figure that fills a side. Defaults to the larger of the two. */
  max?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reduce = useReducedMotion();
  const top = max ?? Math.max(classic, modern);
  const share = (n: number) => (top > 0 ? Math.min(100, Math.max(0, (n / top) * 100)) : 0);
  const settled = inView || reduce;
  const transition = reduce
    ? { duration: 0 }
    : { duration: 1.1, ease: [0.16, 1, 0.3, 1] as const };

  return (
    <div ref={ref} aria-hidden className={cn('grid w-full grid-cols-2', className)}>
      <div className="flex justify-end">
        <motion.div
          className="h-3 origin-right bg-current"
          style={{ width: `${share(classic)}%` }}
          initial={{ scaleX: 0.08 }}
          animate={{ scaleX: settled ? 1 : 0.08 }}
          transition={transition}
        />
      </div>
      <div className="flex justify-start">
        <motion.div
          className="h-3 origin-left bg-mark"
          style={{ width: `${share(modern)}%` }}
          initial={{ scaleX: 0.08 }}
          animate={{ scaleX: settled ? 1 : 0.08 }}
          transition={transition}
        />
      </div>
    </div>
  );
}
