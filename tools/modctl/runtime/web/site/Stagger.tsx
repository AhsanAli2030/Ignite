// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
'use client';

import { motion, type Variants } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { cn } from './cn';
import { EASE, feel, inlineTags, useEntered, useReducedMotion, type KitTag, type PassThrough } from './internal/motion';

// Named so an agent's own `hidden` / `visible` variants inside a Stagger are left alone.
const HIDDEN = 'kit-hidden';
const SHOWN = 'kit-shown';

export interface StaggerProps extends PassThrough {
  as?: KitTag;
  /** Seconds between one item and the next. Defaults to the site's motion personality. */
  gap?: number;
  /** Seconds before the first item starts. */
  delay?: number;
  once?: boolean;
  amount?: number;
  className?: string;
  children?: ReactNode;
}

/** Reveals the StaggerItems inside it one after another when it scrolls into view. */
export function Stagger({ as = 'div', gap = feel.stagger, delay = 0, once = true, amount = 0.15, className, children, ...rest }: StaggerProps) {
  const ref = useRef<HTMLElement>(null);
  const entered = useEntered(ref, { once, amount });
  const reduced = useReducedMotion();
  const Tag = motion[as] as typeof motion.div;
  const variants: Variants = {
    [HIDDEN]: {},
    [SHOWN]: { transition: reduced ? { staggerChildren: 0 } : { staggerChildren: gap, delayChildren: delay } },
  };

  return (
    <Tag {...rest} ref={ref as never} className={className} variants={variants} initial={HIDDEN} animate={entered ? SHOWN : HIDDEN}>
      {children}
    </Tag>
  );
}

export interface StaggerItemProps extends PassThrough {
  as?: KitTag;
  className?: string;
  children?: ReactNode;
}

/** One item of a Stagger. Outside a Stagger it is simply visible. */
export function StaggerItem({ as = 'div', className, children, ...rest }: StaggerItemProps) {
  const reduced = useReducedMotion();
  const Tag = motion[as] as typeof motion.div;
  const variants: Variants = {
    [HIDDEN]: { opacity: 0, y: feel.distance },
    [SHOWN]: { opacity: 1, y: 0, transition: reduced ? { duration: 0 } : { duration: feel.duration, ease: EASE } },
  };

  return (
    <Tag {...rest} data-reveal="" className={inlineTags.has(as) ? cn('inline-block', className) : className} variants={variants}>
      {children}
    </Tag>
  );
}
