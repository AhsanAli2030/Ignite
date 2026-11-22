'use client';

import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/kit';

/**
 * The idea mark: a thick C-shaped block with a snap tab,
 * holding a small block that keeps going round. Any size, from header to hero.
 */
export function IdeaMark({
  size = 40,
  tone = 'accent',
  still = false,
  className,
}: {
  size?: number;
  tone?: 'accent' | 'ink';
  still?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const moving = !still && !reduce;

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      className={cn('block max-w-full shrink-0', className)}
    >
      <g className={tone === 'accent' ? 'text-accent' : 'text-ink'}>
        <path
          fill="currentColor"
          d="M9 4h46a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H34v3a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-3h-3v20h36a5 5 0 0 1 5 5v2a5 5 0 0 1-5 5H30v2a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-2H9a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5Z"
        />
      </g>
      <motion.g
        className="text-ink"
        animate={moving ? { x: [0, 8, 0] } : undefined}
        transition={moving ? { duration: 2.4, repeat: Infinity, ease: 'easeInOut' } : undefined}
      >
        <rect x="23" y="31" width="26" height="9" rx="3" fill="currentColor" />
      </motion.g>
    </svg>
  );
}
