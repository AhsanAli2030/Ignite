'use client';

import { motion, useReducedMotion } from 'motion/react';
import { LinkButton } from '@/kit';

const BARS = [
  { height: 8, delay: 0 },
  { height: 16, delay: 0.14 },
  { height: 11, delay: 0.28 },
  { height: 18, delay: 0.42 },
  { height: 9, delay: 0.56 },
];

/** The action button: a link with bars pulsing beside its words. */
export function ActionPulse({
  href,
  label,
  size = 'lg',
  variant = 'solid',
  className,
}: {
  href: string;
  label: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'solid' | 'outline' | 'ghost';
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <LinkButton href={href} size={size} variant={variant} className={className}>
      <span className="inline-flex items-center gap-3">
        <span aria-hidden className="inline-flex h-[18px] items-center gap-[3px]">
          {BARS.map((bar) => (
            <motion.span
              key={bar.delay}
              className="block w-[3px] origin-center rounded-full bg-current"
              style={{ height: bar.height }}
              animate={reduce ? undefined : { scaleY: [1, 0.4, 1] }}
              transition={{ duration: 1, repeat: Infinity, ease: 'easeInOut', delay: bar.delay }}
            />
          ))}
        </span>
        {label}
      </span>
    </LinkButton>
  );
}
