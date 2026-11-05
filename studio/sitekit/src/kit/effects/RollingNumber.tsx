'use client';

import { useMemo, useRef } from 'react';
import { cn } from '../cn';
import { useEntered, useReducedMotion } from '../internal/motion';

export interface RollingNumberProps {
  /** The figure as it should finally read: "2,400", "£13.50", "24 h". */
  value: string | number;
  className?: string;
}

const DIGITS = '0123456789';

/**
 * A figure whose digits roll into place when it scrolls into view, each on its own wheel. The page's HTML holds the figure as
 * text for search and screen readers, so it reads correctly before, without and after any motion.
 */
export function RollingNumber({ value, className }: RollingNumberProps) {
  const text = String(value);
  const ref = useRef<HTMLSpanElement>(null);
  const entered = useEntered(ref, { once: true, amount: 0.5 });
  const reduced = useReducedMotion();
  const chars = useMemo(() => [...text], [text]);
  const rolling = entered && !reduced;
  return (
    <span ref={ref} className={cn('kit-roll inline-flex tabular-nums', className)} data-rolling={rolling ? '' : undefined}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-flex">
        {chars.map((c, i) => (DIGITS.includes(c) ? (
          <span key={i} className="kit-roll-wheel" style={{ '--to': Number(c), '--i': i } as React.CSSProperties}>
            {/* the wheel: only the final digit is laid out until it rolls, so the figure reads with no JavaScript */}
            <span className="kit-roll-final">{c}</span>
            <span className="kit-roll-digits" data-fit-skip="">{[...DIGITS].map((d) => <span key={d} className="h-[1em] leading-none">{d}</span>)}</span>
          </span>
        ) : <span key={i}>{c}</span>))}
      </span>
    </span>
  );
}
