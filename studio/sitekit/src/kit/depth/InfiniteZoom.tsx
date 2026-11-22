'use client';

import { motion, useMotionValueEvent, useTransform, type MotionValue } from 'motion/react';
import { useRef, useState } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { useDepthCamera } from './camera';

export interface ZoomFrame {
  media: string;
  title?: string;
  text?: string;
}

export interface InfiniteZoomProps {
  /** Three to six pictures, outermost first: each opens into the next. */
  frames: ZoomFrame[];
  className?: string;
}

/** How much smaller each picture sits inside the one before it. */
const K = 3.2;

function Frame({ f, i, depth }: { f: ZoomFrame; i: number; depth: MotionValue<number> }) {
  // this frame's size on screen: K^(depth - i); hidden once it is far too big or still a speck
  const scale = useTransform(depth, (d) => K ** (d - i));
  const opacity = useTransform(depth, (d) => (d - i > 1.6 ? 0 : d - i < -2.2 ? 0 : 1));
  return (
    <motion.div className="absolute inset-0 grid place-items-center" style={{ scale, opacity, zIndex: i }}>
      <div className={cn('relative h-full w-full overflow-hidden', i > 0 && 'rounded-[calc(var(--radius-site)*3)] shadow-[0_30px_80px_rgb(0_0_0/0.45)]')}>
        <Photo src={f.media} alt="" fill sizes="100vw" />
      </div>
    </motion.div>
  );
}

/**
 * A dive through pictures: each one holds the next in its middle, and scrolling flies into it, and into the next, as if
 * the story kept opening inward. The section pins; each picture's words show as you arrive in it. Every picture and its
 * words in order without JavaScript and under reduced motion. Once on a site, never first on a page. No
 * `overflow-hidden` on any ancestor: it breaks the pin.
 */
export function InfiniteZoom({ frames, className }: InfiniteZoomProps) {
  const ref = useRef<HTMLElement>(null);
  const { on, raw } = useDepthCamera(ref, { offset: ['start start', 'end end'], look: false });
  const list = frames.slice(0, 6);
  const depth = useTransform(raw, [0, 1], [0, list.length - 1]);
  const [step, setStep] = useState(0);
  useMotionValueEvent(depth, 'change', (d) => setStep(Math.min(list.length - 1, Math.round(d))));

  if (!on) {
    return (
      <section ref={ref} data-tone="cinema" className={cn('relative py-[clamp(4rem,10vh,7rem)]', className)}>
        <ol className="mx-auto flex max-w-[64rem] flex-col gap-12 px-[var(--gutter)]">
          {list.map((f, i) => (
            <li key={i} className="grid gap-6 md:grid-cols-2 md:items-center">
              <div className="relative aspect-[4/3] overflow-hidden rounded-site"><Photo src={f.media} alt="" fill sizes="(min-width: 768px) 50vw, 100vw" /></div>
              <div>{f.title && <h3 className="font-heading text-title">{f.title}</h3>}{f.text && <p className="mt-3 text-lede text-muted">{f.text}</p>}</div>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  return (
    <section ref={ref} data-tone="cinema" data-depth="" className={cn('relative', className)} style={{ height: `${list.length * 110}svh` }}>
      <div className="sticky top-0 h-svh overflow-hidden">
        {/* each picture inside the last: the inner one is 1/K of the screen, in the middle */}
        {list.map((f, i) => <Frame key={i} f={f} i={i} depth={depth} />)}
        <span className="kit-video-scrim" data-strength="soft" style={{ zIndex: 20 }} />
        <ol className="absolute inset-x-0 bottom-0 z-30 grid px-[var(--gutter)] pb-[clamp(2.5rem,8vh,5rem)]">
          {list.map((f, i) => (
            <li key={i} aria-current={i === step ? 'step' : undefined} data-fit-skip={i === step ? undefined : ''} className={cn('[grid-area:1/1] max-w-2xl transition-[opacity,translate] duration-500', i === step ? 'opacity-100' : 'pointer-events-none translate-y-4 opacity-0')}>
              <p className="font-heading text-sm tabular-nums text-mark-text">{String(i + 1).padStart(2, '0')}</p>
              {f.title && <h3 className="mt-1 font-heading text-title">{f.title}</h3>}
              {f.text && <p className="mt-3 max-w-xl text-lede text-muted">{f.text}</p>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
