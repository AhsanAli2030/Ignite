'use client';

import { motion, useMotionValueEvent, useTransform } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../cn';
import { resolveVideo } from '../internal/video';
import { ClipPoster, ClipVideo } from './clip';
import { useCinemaScroll } from './section';

export interface TitleKnockoutProps {
  /** `video:<key>`: the clip seen through the letters. */
  src: string;
  /** One word, up to ten letters: the page's heading, set huge, the clip playing inside it. */
  word: string;
  /** A short line under it. */
  line?: string;
  /** Scrolling flies into a letter until the clip fills the screen; `children` then arrive over it. */
  zoom?: boolean;
  /** The wall the word is cut from: the section's tone. */
  tone?: 'canvas' | 'surface' | 'ink' | 'accent';
  as?: 'h1' | 'h2';
  children?: ReactNode;
  className?: string;
}

/**
 * A giant word with the clip playing inside its letters, as if the film were seen through the type. The word is cut
 * from a wall in the section's own colour (drawn on a canvas in the site's heading font), so it reads in any palette.
 * With `zoom` the section pins and scrolling flies into one of the letters until the clip fills the screen, and what is
 * in `children` arrives. The word stays the page's real heading. Without JavaScript and under reduced motion: the word
 * over the clip's poster, plainly.
 */
export function TitleKnockout({ src, word, line, zoom = false, tone = 'canvas', as: Tag = 'h2', children, className }: TitleKnockoutProps) {
  const clip = resolveVideo(src);
  const ref = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const { progress, allowed, phone } = useCinemaScroll(ref);
  const [ready, setReady] = useState(false);
  const origin = useRef<[number, number]>([0.5, 0.5]);
  const text = word.toUpperCase().slice(0, 10);
  const live = allowed && !!clip;
  const wordsIn = useTransform(progress, [0.62, 0.78], [0, 1]);
  const lineOut = useTransform(progress, [0.04, 0.16], [1, 0]);
  const [through, setThrough] = useState(false);
  useMotionValueEvent(progress, 'change', (p) => setThrough(p > 0.7));

  // the wall, with the word cut out of it; scaled about a point inside a letter as the page scrolls
  const draw = useCallback((p: number) => {
    const c = canvas.current;
    const font = probe.current ? getComputedStyle(probe.current) : null;
    if (!c || !font) return;
    const w = c.clientWidth, h = c.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    const s = zoom ? Math.pow(48, Math.min(1, p / 0.62) ** 2.2) : 1;
    const fade = zoom ? Math.max(0, Math.min(1, (p - 0.5) / 0.14)) : 0;
    g.globalAlpha = 1 - fade;
    g.fillStyle = font.color;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-out';
    g.globalAlpha = 1;
    // as wide as the screen allows, in the heading font
    let size = Math.min(h * 0.5, (w * 0.92) / Math.max(2.2, text.length * 0.62));
    g.font = `800 ${size}px ${font.fontFamily}`;
    const measured = g.measureText(text).width;
    size *= Math.min(1, (w * 0.92) / Math.max(1, measured));
    g.font = `800 ${size}px ${font.fontFamily}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const [ox, oy] = origin.current;
    g.translate(ox * w, oy * h);
    g.scale(s, s);
    g.translate(-ox * w, -oy * h);
    g.fillText(text, w / 2, h * 0.46);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }, [text, zoom]);

  // where to fly in: the cut-out pixel nearest the middle of the word (inside a letter, not between two)
  useEffect(() => {
    if (!live) return;
    let gone = false;
    (document.fonts?.ready ?? Promise.resolve()).then(() => {
      if (gone) return;
      origin.current = [0.5, 0.46];
      draw(0);
      const c = canvas.current;
      const g = c?.getContext('2d');
      if (c && g) {
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let best = Infinity;
        const cx = c.width / 2, cy = c.height * 0.46;
        for (let y = Math.round(cy - c.height * 0.15); y < cy + c.height * 0.15; y += 3) for (let x = Math.round(cx - c.width * 0.2); x < cx + c.width * 0.2; x += 3) {
          if (d[(y * c.width + x) * 4 + 3] > 10) continue;
          const dist = (x - cx) ** 2 + (y - cy) ** 2;
          if (dist < best) { best = dist; origin.current = [x / c.width, y / c.height]; }
        }
      }
      draw(progress.get());
      setReady(true);
    });
    const resize = () => draw(progress.get());
    window.addEventListener('resize', resize);
    return () => { gone = true; window.removeEventListener('resize', resize); };
  }, [live, draw, progress, phone]);
  useMotionValueEvent(progress, 'change', (p) => { if (live && zoom) draw(p); });

  const heading = <Tag className="font-heading text-[clamp(4rem,1rem+14vw,15rem)] font-extrabold uppercase leading-none tracking-tight">{word}</Tag>;

  if (!live || !clip) {
    return (
      <section ref={ref} data-tone="cinema" className={cn('relative isolate flex min-h-[80svh] flex-col items-center justify-center overflow-hidden px-[var(--gutter)] py-24 text-center', className)}>
        {clip && <div aria-hidden="true" className="absolute inset-0 -z-10"><ClipPoster clip={clip} /><span className="kit-video-scrim" data-strength="strong" /></div>}
        {heading}
        {line && <p className="mt-4 max-w-xl text-lede">{line}</p>}
        {children && <div className="mt-10 w-full">{children}</div>}
      </section>
    );
  }

  return (
    <section ref={ref} data-cinema="" className={cn('relative', className)} style={{ height: zoom ? '300svh' : undefined }}>
      <div className={cn('relative isolate overflow-hidden', zoom ? 'sticky top-0 h-svh' : 'h-[min(100svh,56rem)] min-h-[30rem]')} data-tone="cinema">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <ClipPoster clip={clip} />
          <ClipVideo clip={clip} />
        </div>
        {/* the wall in the tone's background colour, with the word cut out; the probe carries that colour and the heading font */}
        <div data-tone={tone} className="pointer-events-none absolute inset-0 bg-transparent" aria-hidden="true" data-fit-skip="">
          <span ref={probe} className="font-heading text-canvas" hidden />
          <canvas ref={canvas} className={cn('absolute inset-0 h-full w-full transition-opacity duration-500', ready ? 'opacity-100' : 'opacity-0')} />
        </div>
        <div className="sr-only">{heading}</div>
        {line && <motion.p data-tone={tone} data-fit-skip={zoom && through ? '' : undefined} className="kit-knockout-line absolute inset-x-0 bottom-[clamp(2rem,8vh,5rem)] bg-transparent px-[var(--gutter)] text-center text-lede text-ink" style={zoom ? { opacity: lineOut } : undefined}>{line}</motion.p>}
        {zoom && children && (
          <motion.div className="absolute inset-0 flex flex-col justify-end pb-[clamp(3rem,8vh,5rem)]" data-fit-skip={through ? undefined : ''} style={{ opacity: wordsIn }}>
            <span className="kit-video-scrim -z-[1]" data-strength="bottom" />
            {children}
          </motion.div>
        )}
      </div>
      {!zoom && children && <div className="relative">{children}</div>}
    </section>
  );
}
