'use client';

import { motion, useScroll, useTransform } from 'motion/react';
import { useRef } from 'react';
import { cn } from '../cn';
import { useDepth } from './internal';

export interface DepthFloorProps {
  /** The grid's spacing in px. */
  gap?: number;
  className?: string;
}

/**
 * A floor of lines running away to the horizon behind a section, its grid travelling towards you as the page scrolls.
 * Put it first inside a `Section` (it fills the section, behind the words). Still under reduced motion; the same floor,
 * not moving, without JavaScript.
 */
export function DepthFloor({ gap = 64, className }: DepthFloorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { on } = useDepth();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const shift = useTransform(scrollYProgress, [0, 1], ['0px', `${gap * 6}px`]);
  return (
    <div ref={ref} aria-hidden="true" data-fit-allow="" className={cn('pointer-events-none absolute inset-0 -z-10 overflow-hidden', className)} style={{ perspective: '520px', perspectiveOrigin: '50% 0%' }}>
      <motion.div
        className="kit-depth-floor absolute inset-x-[-50%] top-[38%] h-[160%]"
        style={{ '--floor-gap': `${gap}px`, transform: 'rotateX(74deg)', transformOrigin: '50% 0%', ...(on ? { backgroundPositionY: shift } : {}) } as never}
      />
    </div>
  );
}
