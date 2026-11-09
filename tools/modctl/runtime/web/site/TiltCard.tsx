// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
'use client';

import { motion, useMotionValue, useSpring } from 'motion/react';
import type { PointerEvent, ReactNode } from 'react';
import { FOLLOW, useReducedMotion, type PassThrough } from './internal/motion';

export interface TiltCardProps extends PassThrough {
  /** Degrees at the card's edge. */
  max?: number;
  className?: string;
  children?: ReactNode;
}

/** A card that leans towards a mouse pointer. Does nothing on touch or with reduced motion. */
export function TiltCard({ max = 6, className, style, children, ...rest }: TiltCardProps) {
  const reduced = useReducedMotion();
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const rotateX = useSpring(rawX, FOLLOW);
  const rotateY = useSpring(rawY, FOLLOW);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (reduced || e.pointerType !== 'mouse') return;
    const box = e.currentTarget.getBoundingClientRect();
    rawX.set(-((e.clientY - box.top) / box.height - 0.5) * 2 * max);
    rawY.set(((e.clientX - box.left) / box.width - 0.5) * 2 * max);
  };
  const onLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  return (
    <motion.div {...rest} className={className} style={{ ...style, rotateX, rotateY, transformPerspective: 900 }} onPointerMove={onMove} onPointerLeave={onLeave}>
      {children}
    </motion.div>
  );
}
