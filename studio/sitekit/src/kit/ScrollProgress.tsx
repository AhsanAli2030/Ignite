'use client';

import { motion, useScroll } from 'motion/react';
import { cn } from './cn';

/** A thin bar across the top of the viewport that fills as the page is read. It follows the scroll, so it isn't animation. */
export function ScrollProgress({ className }: { className?: string }) {
  const { scrollYProgress } = useScroll();
  return (
    <motion.div
      aria-hidden="true"
      className={cn('pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] origin-left bg-accent', className)}
      style={{ scaleX: scrollYProgress }}
    />
  );
}
