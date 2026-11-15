'use client';

import { motion, useMotionValueEvent, useTransform } from 'motion/react';
import { useRef, useState, type ReactNode } from 'react';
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
  const clip_ = useTransform(progress, [0.05, 0.6], shape === 'circle'
    ? ['circle(16% at 50% 55%)', 'circle(80% at 50% 50%)']
    : ['inset(30% 26% 18% 26% round 28px)', 'inset(0% 0% 0% 0% round 0px)']);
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
          <motion.div className="absolute inset-x-0 top-[calc(var(--header-height,0px)+clamp(1.5rem,6vh,4rem))] z-10 mx-auto max-w-[72rem] px-[var(--gutter)]" data-fit-skip={stage === 0 ? undefined : ''} style={{ opacity: beforeOut }}>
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
