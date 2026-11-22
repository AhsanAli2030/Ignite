// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
'use client';

import { motion } from 'motion/react';
import { useRef } from 'react';
import { cn } from './cn';
import { aspectRatio } from './internal/aspect';
import { EASE, feel, useEntered, useReducedMotion } from './internal/motion';
import { Photo } from './Photo';

const CLIPPED = {
  up: 'inset(100% 0% 0% 0%)',
  down: 'inset(0% 0% 100% 0%)',
  left: 'inset(0% 0% 0% 100%)',
  right: 'inset(0% 100% 0% 0%)',
} as const;
const OPEN = 'inset(0% 0% 0% 0%)';

export interface ImageRevealProps {
  /** `unsplash:<id>`, `asset:<key>` or `/path`. */
  src: string;
  alt: string;
  /** '4/3', '16/9', … The space is held from the first paint. */
  aspect?: string;
  /** The way the wipe travels. */
  direction?: 'up' | 'down' | 'left' | 'right';
  sizes?: string;
  /** Load it first: use for the hero picture. */
  priority?: boolean;
  /** CSS object-position, e.g. 'center top'. */
  position?: string;
  delay?: number;
  once?: boolean;
  className?: string;
  imgClassName?: string;
}

/** A picture wiped open with a clip, its scale settling slowly behind the wipe. */
export function ImageReveal({ src, alt, aspect = '4/3', direction = 'up', sizes, priority, position, delay = 0, once = true, className, imgClassName }: ImageRevealProps) {
  // The outer box holds the space and is what gets watched: a fully clipped element can't be seen entering.
  const ref = useRef<HTMLSpanElement>(null);
  const entered = useEntered(ref, { once, amount: 0.25 });
  const reduced = useReducedMotion();
  const wipe = { duration: feel.duration * 1.5, ease: EASE, delay };
  const settle = { duration: feel.duration * 2.2, ease: EASE, delay };

  return (
    <span ref={ref} className={cn('relative block w-full', className)} style={{ aspectRatio: aspectRatio(aspect) }}>
      <motion.span
        data-reveal=""
        className="absolute inset-0 block overflow-hidden rounded-[inherit]"
        initial={{ clipPath: CLIPPED[direction] }}
        animate={{ clipPath: entered ? OPEN : CLIPPED[direction] }}
        transition={reduced ? { duration: 0 } : wipe}
      >
        <motion.span
          data-reveal=""
          className="absolute inset-0 block"
          initial={{ scale: 1.14 }}
          animate={{ scale: entered ? 1 : 1.14 }}
          transition={reduced ? { duration: 0 } : settle}
        >
          <Photo src={src} alt={alt} fill sizes={sizes} priority={priority} position={position} imgClassName={imgClassName} />
        </motion.span>
      </motion.span>
    </span>
  );
}
