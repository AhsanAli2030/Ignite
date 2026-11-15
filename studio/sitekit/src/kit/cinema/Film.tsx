'use client';

import { motion, useScroll, useTransform } from 'motion/react';
import { useEffect, useRef } from 'react';
import { cn } from '../cn';
import { observeViewport, useReducedMotion } from '../internal/motion';
import { usePaused } from './motion';

export interface FilmProps {
  /** Moving film grain (still under reduced motion). */
  grain?: boolean;
  /** Darkened corners. */
  vignette?: boolean;
  /** Cinema bars, 2.39:1: `open` slides them away as the section scrolls into view, `still` keeps them. */
  letterbox?: 'still' | 'open' | false;
  /** Warm light leaks drifting across. */
  leaks?: boolean;
  className?: string;
}

/**
 * The film over a picture or a clip: grain, vignette, cinema bars, light leaks. Laid on in the page (never baked into
 * the footage, where grain would ruin the compression). Put it inside a positioned section, over its clip and under its
 * words; it never takes a click.
 */
export function Film({ grain = true, vignette = true, letterbox = false, leaks = false, className }: FilmProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start start'] });
  const bar = useTransform(scrollYProgress, [0.4, 1], ['12.2%', '0%']);
  const live = letterbox === 'open' && !reduced;
  const grainRef = useRef<HTMLSpanElement>(null);
  const paused = usePaused();
  // the grain shivers like film, a few times a second, while it can be seen and the page's motion isn't paused
  useEffect(() => {
    const el = grainRef.current;
    if (!el || reduced || paused || !grain) return;
    let timer = 0;
    const tick = () => { el.style.transform = `translate(${(Math.random() * 12 - 6).toFixed(1)}%, ${(Math.random() * 12 - 6).toFixed(1)}%)`; };
    const io = observeViewport(([e]) => {
      window.clearInterval(timer);
      if (e.isIntersecting) timer = window.setInterval(tick, 110);
    });
    io.observe(el);
    return () => { io.disconnect(); window.clearInterval(timer); };
  }, [reduced, paused, grain]);
  return (
    <div ref={ref} aria-hidden="true" data-fit-allow="" className={cn('kit-film pointer-events-none absolute inset-0 overflow-hidden', className)}>
      {vignette && <span className="kit-film-vignette absolute inset-0" />}
      {leaks && <span className="kit-film-leak absolute inset-0" />}
      {grain && <span ref={grainRef} className="kit-film-grain absolute -inset-[50%]" />}
      {letterbox && (
        <>
          <motion.span className="kit-film-bar absolute inset-x-0 top-0" style={{ height: live ? bar : '12.2%' }} />
          <motion.span className="kit-film-bar absolute inset-x-0 bottom-0" style={{ height: live ? bar : '12.2%' }} />
        </>
      )}
    </div>
  );
}
