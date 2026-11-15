'use client';

import { motion, useMotionValueEvent, useTransform } from 'motion/react';
import { useRef, useState } from 'react';
import { cn } from '../cn';
import { resolveVideo } from '../internal/video';
import { ClipPoster, ClipVideo } from './clip';
import { useCinemaScroll } from './section';

export interface SplitSide {
  /** `video:<key>`. */
  media: string;
  title: string;
  text?: string;
}

export interface SplitReelProps {
  /** Two sides: two places, two moments, before and after. */
  sides: [SplitSide, SplitSide];
  /** Which side takes the screen at the end. */
  winner?: 0 | 1;
  className?: string;
}

/**
 * Two clips side by side, a diptych: the section pins and, as the page scrolls, the line between them slides until one
 * fills the screen. Each side's words sit on it. Stacked, one above the other, on a phone. Without JavaScript and under
 * reduced motion: the two posters side by side with their words.
 */
export function SplitReel({ sides, winner = 1, className }: SplitReelProps) {
  const ref = useRef<HTMLElement>(null);
  const { progress, allowed, phone } = useCinemaScroll(ref);
  const at = useTransform(progress, [0.25, 0.85], [50, winner === 1 ? 0 : 100]);
  const leftClip = useTransform(at, (v) => `inset(0 ${100 - v}% 0 0)`);
  const rightClip = useTransform(at, (v) => `inset(0 0 0 ${v}%)`);
  const line = useTransform(at, (v) => `${v}%`);
  const [lead, setLead] = useState(-1);
  useMotionValueEvent(at, 'change', (v) => setLead(v < 20 ? 1 : v > 80 ? 0 : -1));
  const a = resolveVideo(sides[0].media), b = resolveVideo(sides[1].media);

  const words = (s: SplitSide, i: number) => (
    <div className={cn('absolute bottom-[clamp(2rem,8vh,5rem)] max-w-md px-[var(--gutter)]', i === 0 ? 'left-0' : 'right-0 text-right')}>
      <h3 className="font-heading text-title">{s.title}</h3>
      {s.text && <p className="mt-2 text-lede text-muted">{s.text}</p>}
    </div>
  );

  if (!allowed || phone || !a || !b) {
    return (
      <section ref={ref} data-tone="cinema" className={cn('relative grid md:grid-cols-2', className)}>
        {sides.map((s, i) => {
          const c = i === 0 ? a : b;
          return (
            <div key={i} className="relative isolate flex min-h-[60svh] flex-col justify-end overflow-hidden">
              <div aria-hidden="true" className="absolute inset-0 -z-10">{c && <ClipPoster clip={c} />}{c && allowed && <ClipVideo clip={c} />}<span className="kit-video-scrim" data-strength="bottom" /></div>
              <div className="px-[var(--gutter)] pb-[clamp(2rem,6vh,4rem)]"><h3 className="font-heading text-title">{s.title}</h3>{s.text && <p className="mt-2 text-lede text-muted">{s.text}</p>}</div>
            </div>
          );
        })}
      </section>
    );
  }

  return (
    <section ref={ref} data-tone="cinema" data-cinema="" className={cn('relative', className)} style={{ height: '240svh' }}>
      <div className="sticky top-0 h-svh overflow-hidden">
        {[a, b].map((c, i) => (
          <motion.div key={i} className="absolute inset-0" style={{ clipPath: i === 0 ? leftClip : rightClip }}>
            <div aria-hidden="true" className="absolute inset-0"><ClipPoster clip={c} /><ClipVideo clip={c} /><span className="kit-video-scrim" data-strength="bottom" /></div>
            <div data-fit-skip={lead === -1 || lead === i ? undefined : ''}>{words(sides[i], i)}</div>
          </motion.div>
        ))}
        <motion.span aria-hidden="true" className="kit-split-line absolute inset-y-0 w-px" style={{ left: line }} />
      </div>
    </section>
  );
}
