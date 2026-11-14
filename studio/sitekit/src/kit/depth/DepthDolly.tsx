'use client';

import { motion, useMotionValueEvent, useScroll, useTransform, type MotionValue } from 'motion/react';
import { useRef, useState } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { PERSPECTIVE, useDepth } from './internal';

export interface DollyFrame {
  title: string;
  text?: string;
  /** `unsplash:<id>`, `asset:<key>` or `/path`: a picture beside the words. */
  media?: string;
}

export interface DepthDollyProps {
  /** Three to six frames, passed in order. */
  frames: DollyFrame[];
  /** The section's tone. */
  tone?: 'canvas' | 'surface' | 'ink' | 'accent' | 'cinema';
  className?: string;
}

/** How far apart the frames sit, in px. */
const GAP = 1500;

function Frame({ frame, index, count, progress, active, phone }: { frame: DollyFrame; index: number; count: number; progress: MotionValue<number>; active: boolean; phone: boolean }) {
  // the camera reaches frame i at progress i / (count - 1); it is clear a little before and gone a little after
  const at = count > 1 ? index / (count - 1) : 0;
  const step = count > 1 ? 1 / (count - 1) : 1;
  // every range inside 0 to 1 (the browser refuses anything else): the first frame is there from the start and only
  // leaves, the last only arrives and stays, the ones between do both
  const first = index === 0;
  const last = index === count - 1;
  // gone well before it reaches the camera, so no giant ghost hangs behind the next frame
  const leaving = useTransform(progress, [at + step * 0.04, at + step * 0.16], [1, 0]);
  const arriving = useTransform(progress, [Math.max(0, at - step * 0.75), Math.max(0.0001, at - step * 0.25)], [0, 1]);
  const passing = useTransform(progress, [Math.max(0, at - step * 0.75), at - step * 0.25, at + step * 0.04, Math.min(1, at + step * 0.16)], [0, 1, 1, 0]);
  const flip = index % 2 === 1;
  return (
    <motion.li
      aria-current={active ? 'step' : undefined}
      // shown in turn: the measurements read the one in front
      data-fit-skip={active ? undefined : ''}
      className="absolute inset-0 flex items-center justify-center px-[var(--gutter)]"
      style={{ z: -index * GAP * (phone ? 0.6 : 1), opacity: first ? leaving : last ? arriving : passing }}
    >
      <div className={cn('grid w-full max-w-[64rem] items-center gap-8 md:grid-cols-2 md:gap-14', !frame.media && 'md:grid-cols-1 md:text-center')}>
        {frame.media && <Photo src={frame.media} alt="" aspect="4/3" sizes="(min-width: 768px) 40vw, 90vw" className={cn('rounded-site', flip && 'md:order-2')} />}
        <div className={cn(!frame.media && 'mx-auto max-w-[42rem]')}>
          <h3 className="font-heading text-title">{frame.title}</h3>
          {frame.text && <p className="mt-4 text-lede text-muted">{frame.text}</p>}
        </div>
      </div>
    </motion.li>
  );
}

/**
 * A fly-through: the section pins, and scrolling carries the camera forward through frames set one behind another in
 * depth, each coming out of the distance, sharpening as it arrives and passing out of view as the next one comes. For
 * a journey, a process, the rooms of a place: once on a site. Without JavaScript or with reduced motion, the frames
 * one after another. No `overflow-hidden` on any ancestor: it breaks the pin.
 */
export function DepthDolly({ frames, tone = 'cinema', className }: DepthDollyProps) {
  const ref = useRef<HTMLElement>(null);
  const { on, phone } = useDepth();
  const list = frames.slice(0, 6);
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const travel = (list.length - 1) * GAP * (phone ? 0.6 : 1);
  const z = useTransform(scrollYProgress, [0, 1], [0, travel]);
  useMotionValueEvent(scrollYProgress, 'change', (p) => setActive(Math.min(list.length - 1, Math.round(p * (list.length - 1)))));

  if (!on) {
    return (
      <section data-tone={tone} className={cn('relative', className)}>
        <ol className="mx-auto flex w-full max-w-[64rem] flex-col gap-[clamp(3rem,10vh,6rem)] px-[var(--gutter)] py-[clamp(4rem,12vh,8rem)]">
          {list.map((f, i) => (
            <li key={i} className={cn('grid items-center gap-8 md:grid-cols-2 md:gap-14', !f.media && 'md:grid-cols-1')}>
              {f.media && <Photo src={f.media} alt="" aspect="4/3" sizes="(min-width: 768px) 40vw, 90vw" className="rounded-site" />}
              <div>
                <h3 className="font-heading text-title">{f.title}</h3>
                {f.text && <p className="mt-4 text-lede text-muted">{f.text}</p>}
              </div>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  return (
    // a screen and a half of scrolling for each frame
    <section ref={ref} data-tone={tone} data-depth="" className={cn('relative', className)} style={{ height: `${list.length * 150}svh` }}>
      <div className="sticky top-0 h-svh" style={{ perspective: `${PERSPECTIVE}px` }}>
        <motion.ol className="absolute inset-0" style={{ transformStyle: 'preserve-3d', z }}>
          {list.map((f, i) => <Frame key={i} frame={f} index={i} count={list.length} progress={scrollYProgress} active={i === active} phone={phone} />)}
        </motion.ol>
      </div>
    </section>
  );
}
