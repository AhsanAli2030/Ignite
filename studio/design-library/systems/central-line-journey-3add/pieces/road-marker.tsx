'use client';

import { motion, useReducedMotion, useScroll, useTransform, useVelocity } from 'motion/react';
import { cn } from '@/kit';

/**
 * You, on the road: a red dot that rides the line at mid-screen on long pages,
 * stretching a little with the speed of the scroll and slipping behind the words.
 * Put it directly in a Section, right after Road. No overflow-hidden on any ancestor.
 */
export function RoadMarker({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  const { scrollY } = useScroll();
  const speed = useVelocity(scrollY);
  const stretch = useTransform(speed, [-2400, 0, 2400], [2.2, 1, 2.2]);

  return (
    <motion.div
      aria-hidden="true"
      style={reduced ? undefined : { scaleY: stretch }}
      className={cn('sticky top-1/2 -z-[5] mx-auto -mb-3 size-3 rounded-full bg-accent', className)}
    />
  );
}
