'use client';

import { motion, useScroll, useSpring, useTransform } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { useReducedMotion, type PassThrough } from './internal/motion';

export interface ParallaxProps extends PassThrough {
  /**
   * How far it drifts against the scroll, as a share of the distance scrolled: 0.1 is subtle, 0.3 strong. Negative
   * drifts the other way.
   */
  speed?: number;
  className?: string;
  children?: ReactNode;
}

/**
 * Moves its content up and down as the page scrolls, resting in its normal place when centred in the viewport.
 * Vertical only, so it can't cause sideways overflow. Off for reduced motion.
 */
export function Parallax({ speed = 0.12, className, style, children, ...rest }: ParallaxProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  // Zero until the element exists, so the server's HTML carries no offset and nothing moves at hydration; and zero while
  // it is off screen, so a full-page screenshot (or a page opened further down) shows it where the layout put it.
  const drift = useTransform(scrollYProgress, (p) => {
    const el = ref.current;
    return el && p > 0 && p < 1 ? (0.5 - p) * (el.offsetHeight + window.innerHeight) * speed : 0;
  });
  const y = useSpring(drift, { stiffness: 140, damping: 30, mass: 0.4 });

  return (
    <motion.div {...rest} ref={ref} data-parallax="" className={className} style={reduced ? style : { ...style, y }}>
      {children}
    </motion.div>
  );
}
