'use client';

import { useMotionValueEvent, useScroll } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { cn } from './cn';
import { useReducedMotion } from './internal/motion';
import { resolveVideo, type VideoOverlay } from './internal/video';
import { Photo } from './Photo';

export interface ScrollVideoStep {
  title: string;
  text?: string;
}

export interface ScrollVideoProps {
  /** `video:<key>`: a clip chosen for the scroll (it has every frame ready to show). */
  src: string;
  /** Two to five captions, shown in turn as the clip plays. */
  steps: ScrollVideoStep[];
  overlay?: VideoOverlay;
  /** Where the captions sit. */
  align?: 'left' | 'center';
  className?: string;
}

/**
 * The scroll plays the clip: the section pins to the viewport, and scrolling through it moves the video forward and back
 * while its captions change. One per page at most. Without JavaScript, under reduced motion, or with no clip ready, it
 * is the poster with every caption on it, one after another.
 */
export function ScrollVideo({ src, steps, overlay = 'bottom', align = 'left', className }: ScrollVideoProps) {
  const clip = resolveVideo(src);
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const live = mounted && !reduced && Boolean(clip?.scrub ?? clip?.mp4);

  return live && clip ? <Pinned clip={clip} steps={steps} overlay={overlay} align={align} className={className} /> : (
    <section data-tone="cinema" className={cn('relative isolate overflow-hidden', className)}>
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {clip ? <Photo src={clip.poster} alt="" fill sizes="100vw" /> : <span className="absolute inset-0 bg-surface" />}
        {overlay !== 'none' && <span className="kit-video-scrim" data-strength="strong" />}
      </div>
      <ol className={cn('mx-auto flex w-full max-w-[80rem] flex-col gap-[clamp(3rem,10vh,7rem)] px-[var(--gutter)] py-[clamp(5rem,16vh,10rem)]', align === 'center' && 'items-center text-center')}>
        {steps.map((s, i) => (
          <li key={i} className="max-w-[40rem]">
            <h3 className="font-heading text-title">{s.title}</h3>
            {s.text && <p className="mt-4 text-lede">{s.text}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Pinned({ clip, steps, overlay, align, className }: { clip: NonNullable<ReturnType<typeof resolveVideo>>; steps: ScrollVideoStep[]; overlay: VideoOverlay; align: 'left' | 'center'; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(0);
  const target = useRef(0);
  const frame = useRef(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });

  // seeking is asked for once a frame, never queued up behind itself
  const seek = () => {
    frame.current = 0;
    const v = video.current;
    if (!v || !v.duration || v.seeking) {
      if (v?.seeking) frame.current = requestAnimationFrame(seek);
      return;
    }
    const t = Math.min(v.duration - 0.05, target.current * v.duration);
    if (Math.abs(v.currentTime - t) > 0.02) v.currentTime = t;
  };

  useMotionValueEvent(scrollYProgress, 'change', (p) => {
    target.current = p;
    if (!frame.current) frame.current = requestAnimationFrame(seek);
    setActive(Math.min(steps.length - 1, Math.floor(p * steps.length)));
  });

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return (
    // a screen of scrolling for each caption
    <section ref={ref} data-tone="cinema" data-video="" className={cn('relative', className)} style={{ height: `${Math.max(2, steps.length) * 100 + 40}svh` }}>
      <div className="sticky top-0 isolate h-svh overflow-hidden">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <Photo src={clip.poster} alt="" fill sizes="100vw" />
          <video ref={video} muted playsInline preload="auto" poster={clip.poster} src={clip.scrub ?? clip.mp4} className="absolute inset-0 h-full w-full object-cover" onLoadedMetadata={seek} />
          {overlay !== 'none' && <span className="kit-video-scrim" data-strength={overlay} />}
        </div>
        <ol className={cn('relative mx-auto grid h-full w-full max-w-[80rem] px-[var(--gutter)]', align === 'center' ? 'place-items-center text-center' : 'items-end pb-[clamp(3rem,12vh,8rem)]')}>
          {steps.map((s, i) => (
            <li
              key={i}
              aria-current={i === active ? 'step' : undefined}
              // shown in turn: the measurements read the one showing
              data-fit-skip={i === active ? undefined : ''}
              className={cn(
                'col-start-1 row-start-1 max-w-[40rem] transition-[opacity,translate] duration-700 ease-[cubic-bezier(0.2,0.7,0.2,1)]',
                i === active ? 'translate-y-0 opacity-100' : i < active ? '-translate-y-6 opacity-0' : 'translate-y-6 opacity-0',
              )}
            >
              <h3 className="font-heading text-title">{s.title}</h3>
              {s.text && <p className="mt-4 text-lede">{s.text}</p>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
