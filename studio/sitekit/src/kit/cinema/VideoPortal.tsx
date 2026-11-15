'use client';

import { motion, useMotionValue, useMotionValueEvent, useTransform } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../cn';
import { resolveVideo } from '../internal/video';
import { ClipPoster, ClipVideo } from './clip';
import { Film } from './Film';
import { useCinemaScroll } from './section';

export interface VideoPortalProps {
  /** `video:<key>`. */
  src: string;
  /** The words beside the small window, before it opens: a heading, a line. */
  before?: ReactNode;
  /** circle, or a rounded rectangle (default). */
  shape?: 'frame' | 'circle';
  /** The film over it once it is open. */
  film?: boolean;
  /** What arrives once the clip fills the screen. */
  children?: ReactNode;
  className?: string;
}

/**
 * A small window of film in the page that grows, as the page scrolls, until the clip fills the screen; then the words
 * in `children` arrive on it. The section pins while it opens. Without JavaScript and under reduced motion: the words,
 * then the clip's poster with the closing words on it.
 */
export function VideoPortal({ src, before, shape = 'frame', film = true, children, className }: VideoPortalProps) {
  const clip = resolveVideo(src);
  const ref = useRef<HTMLElement>(null);
  const { progress, allowed } = useCinemaScroll(ref);
  // the window starts below the words above it, however tall they are (a display heading runs past 30% of the screen)
  const lead = useRef<HTMLDivElement>(null);
  const top = useMotionValue(0.3);
  useEffect(() => {
    const el = lead.current;
    if (!el) return;
    const measure = () => { const r = el.getBoundingClientRect(); top.set(Math.min(0.55, Math.max(0.3, (el.offsetTop + r.height) / innerHeight + 0.04))); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
    // the moving version (and its words) mounts only once motion is allowed: measure then
  }, [allowed, clip, top]);
  const clip_ = useTransform([progress, top], ([p, start]: number[]) => {
    const t = Math.min(1, Math.max(0, (p - 0.05) / 0.55));
    const e = (a: number, b: number) => a + (b - a) * t;
    if (shape === 'circle') return `circle(${e(16, 80)}% at 50% ${e(Math.max(55, start * 100 + 20), 50)}%)`;
    return `inset(${e(start * 100, 0)}% ${e(26, 0)}% ${e(18, 0)}% ${e(26, 0)}% round ${e(28, 0)}px)`;
  });
  const scale = useTransform(progress, [0.05, 0.6], [1.25, 1]);
  const beforeOut = useTransform(progress, [0.08, 0.3], [1, 0]);
  const afterIn = useTransform(progress, [0.62, 0.78], [0, 1]);
  const [stage, setStage] = useState(0);
  useMotionValueEvent(progress, 'change', (p) => setStage(p < 0.3 ? 0 : p < 0.7 ? 1 : 2));

  if (!allowed || !clip) {
    return (
      <section ref={ref} className={cn('relative', className)}>
        {before && <div className="mx-auto max-w-[72rem] px-[var(--gutter)] py-[clamp(3rem,8vh,5rem)]">{before}</div>}
        <div data-tone="cinema" className="relative isolate flex min-h-[70svh] flex-col justify-end overflow-hidden">
          {clip && <div aria-hidden="true" className="absolute inset-0 -z-10"><ClipPoster clip={clip} /><span className="kit-video-scrim" data-strength="bottom" /></div>}
          <div className="relative pb-[clamp(3rem,8vh,5rem)]">{children}</div>
        </div>
      </section>
    );
  }

  return (
    <section ref={ref} data-cinema="" className={cn('relative', className)} style={{ height: '280svh' }}>
      <div className="sticky top-0 h-svh overflow-hidden">
        {before && (
          <motion.div ref={lead} className="absolute inset-x-0 top-[calc(var(--header-height,0px)+clamp(1.5rem,6vh,4rem))] z-10 mx-auto max-w-[72rem] px-[var(--gutter)]" data-fit-skip={stage === 0 ? undefined : ''} style={{ opacity: beforeOut }}>
            {before}
          </motion.div>
        )}
        <motion.div data-tone="cinema" className="absolute inset-0" style={{ clipPath: clip_ }}>
          <motion.div aria-hidden="true" className="absolute inset-0" style={{ scale }}>
            <ClipPoster clip={clip} />
            <ClipVideo clip={clip} />
          </motion.div>
          {film && <Film letterbox={false} />}
          <motion.div className="absolute inset-0 flex flex-col justify-end pb-[clamp(3rem,8vh,5rem)]" data-fit-skip={stage === 2 ? undefined : ''} style={{ opacity: afterIn }}>
            <span className="kit-video-scrim -z-[1]" data-strength="bottom" />
            {children}
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
