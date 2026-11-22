// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
'use client';

import { motion } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { cn } from './cn';
import { EASE, feel, inlineTags, useEntered, useReducedMotion, type KitTag, type PassThrough } from './internal/motion';

export interface RevealProps extends PassThrough {
  as?: KitTag;
  /** Seconds before it starts. */
  delay?: number;
  /** Pixels it travels up from. Defaults to the site's motion personality. */
  y?: number;
  /** Pixels it travels sideways from. */
  x?: number;
  /** Pixels of blur it clears from. */
  blur?: number;
  /** The scale it settles from, e.g. 0.96. */
  scale?: number;
  /** Stay shown after the first time (default), or hide again when it leaves. */
  once?: boolean;
  /** How much of it must show before it starts, 0 to 1. */
  amount?: number;
  className?: string;
  children?: ReactNode;
}

/** Fades and slides its content in when it scrolls into view. */
export function Reveal({ as = 'div', delay = 0, y, x = 0, blur = 0, scale = 1, once = true, amount = 0.2, className, children, ...rest }: RevealProps) {
  const ref = useRef<HTMLElement>(null);
  const entered = useEntered(ref, { once, amount });
  const reduced = useReducedMotion();
  const Tag = motion[as] as typeof motion.div;

  const hidden = { opacity: 0, x, y: y ?? feel.distance, scale, ...(blur ? { filter: `blur(${blur}px)` } : {}) };
  // A leftover filter would make this element the containing block of anything fixed inside it.
  const shown = { opacity: 1, x: 0, y: 0, scale: 1, ...(blur ? { filter: 'blur(0px)', transitionEnd: { filter: 'none' } } : {}) };

  return (
    <Tag
      {...rest}
      ref={ref as never}
      data-reveal=""
      className={inlineTags.has(as) ? cn('inline-block', className) : className}
      initial={hidden}
      animate={entered ? shown : hidden}
      transition={reduced ? { duration: 0 } : { duration: feel.duration, ease: EASE, delay }}
    >
      {children}
    </Tag>
  );
}
