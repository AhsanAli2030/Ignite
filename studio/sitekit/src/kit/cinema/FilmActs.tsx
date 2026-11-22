'use client';

import { motion, useMotionValueEvent, useScroll, useTransform } from 'motion/react';
import { useRef, useState } from 'react';
import { cn } from '../cn';
import { useLiveProgress } from '../depth/camera';
import { resolveVideo } from '../internal/video';
import { ClipPoster, ClipVideo, useClipsAllowed } from './clip';
import { Film } from './Film';

export interface FilmAct {
  /** The act's name, on its title card: "Arrival". */
  title: string;
  /** Its line, as a subtitle at the foot of the scene. */
  text?: string;
  /** `video:<key>`: the act's clip. */
  media: string;
  /** What the card says above the title: by default "I", "II" … */
  label?: string;
}

export interface FilmActsProps {
  /** Three to five acts, in order. */
  acts: FilmAct[];
  /** Cinema bars that open as each act begins. */
  letterbox?: boolean;
  /** The grain and vignette of film over every scene. */
  film?: boolean;
  className?: string;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

function Act({ act, index, letterbox, film, allowed }: { act: FilmAct; index: number; letterbox: boolean; film: boolean; allowed: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const clip = resolveVideo(act.media);
  // from the moment this act pins until the next has slid over it
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const p = useLiveProgress(scrollYProgress);
  const card = useTransform(p, [0, 0.12, 0.26], [1, 1, 0]);
  const words = useTransform(p, [0.22, 0.34], [0, 1]);
  const bars = useTransform(p, [0.1, 0.32], ['14%', letterbox ? '10%' : '0%']);
  const sink = useTransform(p, [0.55, 1], [1, 0.9]);
  const dim = useTransform(p, [0.55, 1], [0, 0.6]);
  // its subtitle is measured only while it can be read
  const [said, setSaid] = useState(false);
  useMotionValueEvent(p, 'change', (v) => setSaid(v > 0.3 && v < 0.9));
  return (
    <div ref={ref} data-fit-allow="" className="relative h-[200svh] bg-black" style={{ zIndex: index + 1 }}>
      <motion.section data-tone="cinema" aria-label={act.title} className="sticky top-0 h-svh overflow-hidden" style={allowed ? { scale: sink } : undefined}>
        <div aria-hidden="true" className="absolute inset-0">
          {clip && <ClipPoster clip={clip} />}
          {clip && allowed && <ClipVideo clip={clip} />}
          <span className="kit-video-scrim" data-strength="bottom" />
        </div>
        {film && <Film grain vignette letterbox={false} />}
        {allowed && <motion.span aria-hidden="true" className="kit-film-bar absolute inset-x-0 top-0" style={{ height: bars }} />}
        {allowed && <motion.span aria-hidden="true" className="kit-film-bar absolute inset-x-0 bottom-0" style={{ height: bars }} />}
        <motion.div className="absolute inset-x-0 bottom-[clamp(3rem,13vh,7rem)] px-[var(--gutter)] text-center" data-fit-skip={allowed && !said ? '' : undefined} style={allowed ? { opacity: words } : undefined}>
          {act.text && <p className="kit-subtitle mx-auto max-w-3xl text-[clamp(1.05rem,0.9rem+0.6vw,1.45rem)] leading-snug">{act.text}</p>}
        </motion.div>
        {/* the title card: black, the act's number and name, dissolving into the scene */}
        <motion.div data-fit-allow="" className="kit-title-card absolute inset-0 flex flex-col items-center justify-center gap-3 px-[var(--gutter)] text-center" style={allowed ? { opacity: card } : { opacity: 0 }} data-fit-skip="">
          <span className="font-heading text-sm tracking-[0.4em] text-muted">{act.label ?? ROMAN[index] ?? String(index + 1)}</span>
          <span className="font-heading text-[clamp(2.4rem,1.2rem+4vw,5rem)] leading-none">{act.title}</span>
        </motion.div>
        {/* without the card (reduced motion, no JavaScript), the act's name sits with its subtitle */}
        {!allowed && <h3 className="absolute inset-x-0 top-[calc(var(--header-height,0px)+2rem)] px-[var(--gutter)] text-center font-heading text-title">{act.title}</h3>}
        {allowed && <motion.div data-fit-allow="" className="pointer-events-none absolute inset-0 bg-black" style={{ opacity: dim }} aria-hidden="true" />}
      </motion.section>
    </div>
  );
}

/**
 * The page as a film in acts. Each act is a full screen that pins: it opens on a black title card ("II · The fire")
 * that dissolves into its clip, cinema bars draw back, its line appears as a subtitle, and as the next act slides over
 * it the scene sinks back into the dark. Three to five acts. Without JavaScript and under reduced motion: each act's
 * poster with its name and its line. Once on a site, never first on a page. No `overflow-hidden` on any ancestor.
 */
export function FilmActs({ acts, letterbox = true, film = true, className }: FilmActsProps) {
  const { allowed } = useClipsAllowed();
  return (
    <div data-cinema="" className={cn('relative', className)}>
      {acts.slice(0, 5).map((a, i) => <Act key={i} act={a} index={i} letterbox={letterbox} film={film} allowed={allowed} />)}
    </div>
  );
}
