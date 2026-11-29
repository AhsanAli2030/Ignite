'use client';

import { useMotionValueEvent, useScroll } from 'motion/react';
import { useRef, useState } from 'react';
import { cn } from './cn';
import { ClipPoster, useClipsAllowed } from './cinema/clip';
import { Film } from './cinema/Film';
import { timecode, useDrawFrames, useScrub } from './cinema/scrub';
import { useLiveProgress } from './depth/camera';
import { resolveVideo, scrimOf, type VideoOverlayInput } from './internal/video';

export interface ScrollVideoStep {
  title: string;
  text?: string;
}

export interface ScrollVideoProps {
  /** `video:<key>`: a clip chosen for the scroll (it has every frame ready to show). */
  src: string;
  /** Two to five captions, shown in turn as the clip plays. */
  steps: ScrollVideoStep[];
  overlay?: VideoOverlayInput;
  /** Where the captions sit. */
  align?: 'left' | 'center';
  /** cards: a title and a line (default); subtitles: a film's lower-third subtitles, small and centred. */
  captions?: 'cards' | 'subtitles';
  /** Cinema bars over it (2.39:1). */
  letterbox?: boolean;
  /** A running timecode in the corner, like a cutting room. */
  timecode?: boolean;
  className?: string;
}

/**
 * The scroll plays the clip: the section pins to the viewport, and scrolling moves the film forward and back, eased so
 * it reads as film, while its captions change. A desktop seeks an all-keyframe file; a phone draws stills on a canvas.
 * Nothing loads until it is near. One per site. Without JavaScript, under reduced motion or with no clip ready, it is
 * the poster with every caption, one after another.
 */
export function ScrollVideo({ src, steps, overlay = 'bottom', align = 'left', captions = 'cards', letterbox = false, timecode: tc = false, className }: ScrollVideoProps) {
  const clip = resolveVideo(src);
  const ref = useRef<HTMLElement>(null);
  const { allowed, phone } = useClipsAllowed();
  const frames = useDrawFrames(clip, phone);
  const live = allowed && Boolean(clip && (clip.scrub || clip.frames));
  const { scrollYProgress: native } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const progress = useLiveProgress(native);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const [step, setStep] = useState(0);
  const list = steps.slice(0, 5);
  const scrub = useScrub(progress, live ? clip : null, { frames, box: ref, video, canvas, onTime: (t) => { if (clock.current) clock.current.textContent = timecode(t); } });
  useMotionValueEvent(progress, 'change', (p) => setStep(Math.min(list.length - 1, Math.floor(p * list.length))));

  if (!live || !clip) {
    return (
      <section ref={ref} data-tone="cinema" className={cn('relative isolate overflow-hidden', className)}>
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          {clip && <ClipPoster clip={clip} />}
          <span className="kit-video-scrim" data-strength="strong" />
        </div>
        <ol className={cn('mx-auto flex max-w-[64rem] flex-col gap-10 px-[var(--gutter)] py-[clamp(4rem,12vh,8rem)]', align === 'center' && 'text-center')}>
          {list.map((s, i) => (
            <li key={i}>
              <h3 className="font-heading text-title">{s.title}</h3>
              {s.text && <p className="mt-3 max-w-xl text-lede text-muted">{s.text}</p>}
            </li>
          ))}
        </ol>
      </section>
    );
  }

  const subs = captions === 'subtitles';
  return (
    <section ref={ref} data-tone="cinema" data-cinema="" className={cn('relative', className)} style={{ height: `${Math.max(2, list.length) * 100 + 40}svh` }}>
      <div className="sticky top-0 h-svh overflow-hidden">
        <div aria-hidden="true" className="absolute inset-0">
          <ClipPoster clip={clip} />
          {frames ? (
            <canvas ref={canvas} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: clip.focal ? `${clip.focal[0] * 100}% ${clip.focal[1] * 100}%` : undefined }} />
          ) : (
            <video ref={video} muted playsInline preload={scrub.near ? 'auto' : 'none'} onLoadedData={scrub.kick} tabIndex={-1} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: clip.focal ? `${clip.focal[0] * 100}% ${clip.focal[1] * 100}%` : undefined }}>
              <source src={clip.scrub ?? clip.mp4} type="video/mp4" />
            </video>
          )}
          {scrimOf(overlay) !== 'none' && <span className="kit-video-scrim" data-strength={subs ? 'bottom' : scrimOf(overlay)} />}
        </div>
        {(letterbox || subs) && <Film grain={false} vignette={subs} letterbox={letterbox ? 'still' : false} />}
        {tc && <span ref={clock} aria-hidden="true" className="absolute right-[var(--gutter)] top-[calc(var(--header-height,0px)+1rem)] font-mono text-xs tracking-widest text-muted tabular-nums">00:00:00:00</span>}
        <ol className={cn('absolute inset-x-0 grid px-[var(--gutter)]', subs ? 'bottom-[clamp(2.5rem,9vh,5rem)] justify-items-center text-center' : 'bottom-[clamp(3rem,10vh,6rem)]', !subs && align === 'center' && 'justify-items-center text-center')}>
          {list.map((s, i) => (
            <li
              key={i}
              aria-current={i === step ? 'step' : undefined}
              data-fit-skip={i === step ? undefined : ''}
              className={cn('[grid-area:1/1] transition-[opacity,translate] duration-700', i === step ? 'opacity-100' : 'pointer-events-none translate-y-3 opacity-0', subs ? 'max-w-3xl' : 'max-w-2xl')}
            >
              {subs ? (
                <p className="kit-subtitle text-[clamp(1.05rem,0.9rem+0.6vw,1.45rem)] leading-snug"><span className="font-semibold">{s.title}</span>{s.text && <span className="text-muted"> {s.text}</span>}</p>
              ) : (
                <>
                  <h3 className="font-heading text-title">{s.title}</h3>
                  {s.text && <p className="mt-3 text-lede text-muted">{s.text}</p>}
                </>
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
