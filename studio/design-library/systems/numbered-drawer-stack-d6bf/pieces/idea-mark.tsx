'use client';

import { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/kit';

const UNIT = 16;

export function IdeaMark({
  marks = 20,
  lit = 0,
  label,
  className,
}: {
  marks?: number;
  lit?: number;
  label?: string;
  className?: string;
}) {
  const still = useReducedMotion();
  const count = Math.max(1, Math.round(marks));
  const on = Math.min(count, Math.max(0, Math.round(lit)));

  return (
    <svg
      viewBox={`0 0 ${count * UNIT} 40`}
      className={cn('block h-auto w-full', className)}
      fill="currentColor"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {Array.from({ length: count }, (_, i) => {
        const x = i * UNIT + UNIT / 2;
        const tall = i % 5 === 0;
        const width = tall ? 4 : 2.5;
        const hash = (
          <rect x={x - width / 2} y={16} width={width} height={tall ? 24 : 12} />
        );

        if (i < on) {
          return (
            <motion.g
              key={i}
              className="text-mark"
              initial={still ? false : { opacity: 0.2 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.1, delay: i * 0.03 }}
            >
              <circle cx={x} cy={7} r={4.5} />
              {hash}
            </motion.g>
          );
        }

        return (
          <g key={i} className="text-muted opacity-40">
            <circle cx={x} cy={7} r={3.5} fill="none" stroke="currentColor" strokeWidth={1.5} />
            {hash}
          </g>
        );
      })}
    </svg>
  );
}

export function HazardTape({ className }: { className?: string }) {
  const still = useReducedMotion();
  const id = `hazard-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  return (
    <motion.svg
      aria-hidden="true"
      className={cn('block h-4 w-full origin-left text-ink', className)}
      initial={still ? false : { scaleX: 0.12 }}
      whileInView={{ scaleX: 1 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4, ease: [0.2, 0.9, 0.2, 1] }}
    >
      <defs>
        <pattern id={id} width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="12" height="24" className="fill-current" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </motion.svg>
  );
}
