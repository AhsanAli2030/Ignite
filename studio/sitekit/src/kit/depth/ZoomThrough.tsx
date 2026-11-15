'use client';

import { motion, useMotionValueEvent, useTransform } from 'motion/react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { useDepthCamera } from './camera';

export interface ZoomThroughProps {
  /** The picture you pass into. */
  media: string;
  /** A short word (up to about eight letters) to fly through, or leave it out and give `shape`. */
  word?: string;
  /** A window to fly through when there is no word. */
  shape?: 'arch' | 'circle' | 'keyhole' | 'frame';
  /** What waits on the other side: a heading, a line, an action. */
  children?: ReactNode;
  /** The colour of the wall the word is cut from: the section's tone. */
  tone?: 'canvas' | 'surface' | 'ink' | 'accent';
  alt?: string;
  className?: string;
}

const SHAPES: Record<NonNullable<ZoomThroughProps['shape']>, string> = {
  arch: 'M38 74 L38 46 A12 12 0 0 1 62 46 L62 74 Z',
  circle: 'M50 38 A13 13 0 1 1 49.99 38 Z',
  keyhole: 'M50 34 A9 9 0 0 1 55 50.5 L58 70 L42 70 L45 50.5 A9 9 0 0 1 50 34 Z',
  frame: 'M36 36 L64 36 L64 66 L36 66 Z',
};

/**
 * A wall with a word (or a window) cut through it, and a picture behind. The section pins; the word grows towards you
 * until you pass through one of its letters into the picture, and what is in `children` arrives on the other side.
 * For the threshold of a place, or the turn of a story: once on a site, never first on a page. The picture and the
 * words, plainly, without JavaScript and under reduced motion. No `overflow-hidden` on any ancestor: it breaks the pin.
 */
export function ZoomThrough({ media, word, shape = 'arch', children, tone = 'canvas', alt, className }: ZoomThroughProps) {
  const ref = useRef<HTMLElement>(null);
  const id = useId().replace(/:/g, '');
  const { on, phone, raw } = useDepthCamera(ref, { offset: ['start start', 'end end'], look: false });
  const scale = useTransform(raw, [0, 0.62], [1, phone ? 26 : 38], { ease: (t) => t * t * t });
  const wall = useTransform(raw, [0.5, 0.64], [1, 0]);
  const picture = useTransform(raw, [0, 0.7], [1.35, 1]);
  const words = useTransform(raw, [0.62, 0.78], [0, 1]);
  const wordsY = useTransform(raw, [0.62, 0.8], [40, 0]);
  const text = (word ?? '').toUpperCase().slice(0, 10);
  // the words wait on the far side of the wall: measured only once there
  const [through, setThrough] = useState(false);
  useMotionValueEvent(raw, 'change', (v) => setThrough(v > 0.7));

  if (!on) {
    return (
      <section ref={ref} data-tone="cinema" className={cn('relative isolate flex min-h-[80svh] flex-col justify-end overflow-hidden', className)}>
        <div className="absolute inset-0 -z-10"><Photo src={media} alt={alt ?? ''} fill sizes="100vw" /><span className="kit-video-scrim" data-strength="soft" /></div>
        <div className="relative pb-[clamp(3rem,8vh,5rem)]">{children}</div>
      </section>
    );
  }

  return (
    <section ref={ref} data-depth="" className={cn('relative', className)} style={{ height: '320svh' }}>
      <div className="sticky top-0 h-svh overflow-hidden" data-tone="cinema">
        <motion.div className="absolute inset-0" style={{ scale: picture }}>
          <Photo src={media} alt={alt ?? ''} fill sizes="100vw" />
        </motion.div>
        <span className="kit-video-scrim" data-strength="soft" />
        <motion.div className="relative flex h-full flex-col justify-end pb-[clamp(3rem,8vh,5rem)]" data-fit-skip={through ? undefined : ''} style={{ opacity: words, y: wordsY }}>
          {children}
        </motion.div>
        {/* the wall: the tone's own colour with the word cut out of it, flown through */}
        <motion.div aria-hidden="true" data-tone={tone} data-fit-skip="" className="pointer-events-none absolute inset-0 bg-transparent" style={{ opacity: wall }}>
          <motion.svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" style={{ scale, transformOrigin: '50% 50%' }}>
            <defs>
              <mask id={`${id}-m`} maskUnits="userSpaceOnUse" x="-50" y="-50" width="200" height="200">
                <rect x="-50" y="-50" width="200" height="200" fill="white" />
                {text ? (
                  <text x="50" y="50" textAnchor="middle" dominantBaseline="central" fill="black" className="font-heading" style={{ fontSize: `${Math.min(30, 150 / Math.max(3, text.length))}px`, fontWeight: 800, letterSpacing: '-0.02em' }}>{text}</text>
                ) : (
                  <path d={SHAPES[shape]} fill="black" />
                )}
              </mask>
            </defs>
            <rect x="-50" y="-50" width="200" height="200" mask={`url(#${id}-m)`} className="kit-zoom-wall" />
          </motion.svg>
        </motion.div>
      </div>
    </section>
  );
}
