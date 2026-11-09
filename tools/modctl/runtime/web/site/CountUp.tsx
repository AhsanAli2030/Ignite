// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
'use client';

import { animate } from 'motion/react';
import { useEffect, useMemo, useRef } from 'react';
import { cn } from './cn';
import { EASE, useEntered, useReducedMotion } from './internal/motion';

interface Parsed {
  before: string;
  after: string;
  value: number;
  decimals: number;
  group: string;
  point: string;
}

/** Finds the number in "2,400", "£13.50" or "24 h", and how it was written. */
function parse(text: string): Parsed | null {
  const match = /\d+(?:[.,   ]\d{3})*(?:[.,]\d+)?/.exec(text);
  if (!match) return null;
  const raw = match[0];
  const parts = /^(\d+(?:([.,   ])\d{3})*)(?:([.,])(\d+))?$/.exec(raw);
  if (!parts) return null;
  const [, whole, group = '', point = '', fraction = ''] = parts;
  return {
    before: text.slice(0, match.index),
    after: text.slice(match.index + raw.length),
    value: Number(`${whole.replace(/\D/g, '')}.${fraction || 0}`),
    decimals: fraction.length,
    group,
    point,
  };
}

function format(p: Parsed, n: number): string {
  const [whole, fraction] = n.toFixed(p.decimals).split('.');
  const grouped = p.group ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, p.group) : whole;
  return `${p.before}${grouped}${fraction ? p.point + fraction : ''}${p.after}`;
}

export interface CountUpProps {
  /** The figure as it should finally read: 38, "2,400", "£13.50", "24 h". */
  value: string | number;
  /** Seconds. */
  duration?: number;
  className?: string;
}

/**
 * Counts up to a figure when it scrolls into view. The HTML holds the final text. The box is held at the final text's
 * size while it counts, so nothing beside it moves.
 */
export function CountUp({ value, duration = 1.6, className }: CountUpProps) {
  const text = String(value);
  const parsed = useMemo(() => parse(text), [text]);
  const ref = useRef<HTMLSpanElement>(null);
  const entered = useEntered(ref, { once: true, amount: 0.6 });
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || !parsed || !entered || reduced) return;
    const { width, height } = el.getBoundingClientRect();
    el.style.minWidth = `${width}px`;
    el.style.minHeight = `${height}px`;
    el.textContent = format(parsed, 0);
    const finish = () => {
      el.textContent = text;
      el.style.minWidth = '';
      el.style.minHeight = '';
    };
    const run = animate(0, parsed.value, {
      duration,
      ease: EASE,
      onUpdate: (n) => {
        el.textContent = format(parsed, n);
      },
      onComplete: finish,
    });
    return () => {
      run.stop();
      finish();
    };
  }, [entered, reduced, parsed, text, duration]);

  return (
    <span
      ref={ref}
      data-reveal={parsed ? '' : undefined}
      className={cn('inline-block max-w-full tabular-nums transition-opacity duration-300', className)}
      // Hidden until it starts counting, so the final figure doesn't flash before the count begins.
      style={parsed ? { opacity: entered ? 1 : 0 } : undefined}
    >
      {text}
    </span>
  );
}
