'use client';

import { motion, useScroll, useTransform } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { cn } from '../cn';
import { useDepth } from './internal';

export interface TiltRevealProps {
  /** How far it starts tipped back, in degrees. */
  angle?: number;
  /** bottom: tipped back from its foot; side: turned away from one side, like a door; fold: folded down from its top, like paper opened. */
  from?: 'bottom' | 'side' | 'fold';
  className?: string;
  children?: ReactNode;
}

/**
 * A block that tips up into place as it comes into view, like a page lifted from a table: rotated back in depth, then
 * flat by the time it reaches the reading line. For a picture, a card, a figure. Flat without JavaScript and under
 * reduced motion.
 */
export function TiltReveal({ angle = 26, from = 'bottom', className, children }: TiltRevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { on, phone } = useDepth();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 55%'] });
  const a = phone ? angle * 0.6 : angle;
  const rotateX = useTransform(scrollYProgress, [0, 1], [from === 'side' ? 0 : from === 'fold' ? -Math.min(80, a * 2.4) : a, 0]);
  const rotateY = useTransform(scrollYProgress, [0, 1], [from === 'side' ? a * 1.3 : 0, 0]);
  const z = useTransform(scrollYProgress, [0, 1], [-140, 0]);
  const y = useTransform(scrollYProgress, [0, 1], [48, 0]);
  return (
    <div ref={ref} data-depth="" className={cn(className)} style={{ perspective: '1200px' }}>
      <motion.div style={on ? { rotateX, rotateY, z, y, transformOrigin: from === 'side' ? '0% 50%' : from === 'fold' ? '50% 0%' : '50% 100%' } : undefined}>{children}</motion.div>
    </div>
  );
}
