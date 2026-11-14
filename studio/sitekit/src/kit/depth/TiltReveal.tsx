'use client';

import { motion, useScroll, useTransform } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { cn } from '../cn';
import { useDepth } from './internal';

export interface TiltRevealProps {
  /** How far it starts tipped back, in degrees. */
  angle?: number;
  className?: string;
  children?: ReactNode;
}

/**
 * A block that tips up into place as it comes into view, like a page lifted from a table: rotated back in depth, then
 * flat by the time it reaches the reading line. For a picture, a card, a figure. Flat without JavaScript and under
 * reduced motion.
 */
export function TiltReveal({ angle = 26, className, children }: TiltRevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { on, phone } = useDepth();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 55%'] });
  const a = phone ? angle * 0.6 : angle;
  const rotateX = useTransform(scrollYProgress, [0, 1], [a, 0]);
  const z = useTransform(scrollYProgress, [0, 1], [-140, 0]);
  const y = useTransform(scrollYProgress, [0, 1], [48, 0]);
  return (
    <div ref={ref} data-depth="" className={cn(className)} style={{ perspective: '1200px' }}>
      <motion.div style={on ? { rotateX, z, y, transformOrigin: '50% 100%' } : undefined}>{children}</motion.div>
    </div>
  );
}
