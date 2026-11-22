'use client';

import { useMotionValueEvent } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '../cn';
import { ease, seeded, span } from '../depth/camera';
import { resolveVideo } from '../internal/video';
import { ClipPoster, ClipVideo, type ClipVideoHandle } from './clip';
import { useCinemaScroll } from './section';

export interface VideoMosaicProps {
  /** `video:<key>`. */
  src: string;
  /** Two to four short lines, shown in turn in the gaps as the tiles drift apart. */
  lines: { title: string; text?: string }[];
  className?: string;
}

/**
 * One clip broken into tiles: the section pins and, as the page scrolls, the playing film comes apart into a grid of
 * pieces that drift and turn, the lines appear one by one in the gaps, and the pieces come back together. One video
 * decoded once and drawn as tiles on a canvas (never a dozen videos). Without JavaScript and under reduced motion: the
 * poster beside every line.
 */
export function VideoMosaic({ src, lines, className }: VideoMosaicProps) {
  const clip = resolveVideo(src);
  const ref = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<ClipVideoHandle>(null);
  const { progress, allowed, phone } = useCinemaScroll(ref);
  const [step, setStep] = useState(-1);
  const list = lines.slice(0, 4);
  const cols = phone ? 3 : 5, rows = phone ? 4 : 3;
  const tiles = useMemo(() => {
    const rnd = seeded(`${src}:${cols}x${rows}`);
    return Array.from({ length: cols * rows }, (_, i) => ({ c: i % cols, r: Math.floor(i / cols), dx: rnd() * 2 - 1, dy: rnd() * 2 - 1, s: 0.55 + rnd() * 0.35, rot: (rnd() * 2 - 1) * 0.12 }));
  }, [src, cols, rows]);
  useMotionValueEvent(progress, 'change', (p) => setStep(p < 0.3 || p > 0.78 ? -1 : Math.min(list.length - 1, Math.floor(span(p, 0.3, 0.78) * list.length))));

  // drawn every frame while it can be seen: one decode, many tiles
  useEffect(() => {
    if (!allowed || !clip) return;
    let raf = 0, on = false;
    const c = canvas.current;
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on && !raf) raf = requestAnimationFrame(draw); });
    if (c) io.observe(c);
    function draw() {
      raf = 0;
      const v = player.current?.video;
      const g = c?.getContext('2d');
      if (!c || !g || !v || v.readyState < 2) { if (on) raf = requestAnimationFrame(draw); return; }
      const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
      if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const p = progress.get();
      const apart = ease(span(p, 0.06, 0.3)) * (1 - ease(span(p, 0.78, 0.97)));
      // the clip covers the canvas, as object-fit: cover would
      const vw = v.videoWidth, vh = v.videoHeight, k = Math.max(w / vw, h / vh);
      const sw = w / k, sh = h / k, sx0 = (vw - sw) / 2, sy0 = (vh - sh) / 2;
      const tw = w / cols, th = h / rows;
      for (const t of tiles) {
        const cx = (t.c + 0.5) / cols - 0.5, cy = (t.r + 0.5) / rows - 0.5;
        const ox = (cx * 0.9 + t.dx * 0.25) * w * apart, oy = (cy * 0.9 + t.dy * 0.25) * h * apart;
        const sc = 1 - (1 - t.s) * apart;
        g.save();
        g.translate(t.c * tw + tw / 2 + ox, t.r * th + th / 2 + oy);
        g.rotate(t.rot * apart);
        g.scale(sc, sc);
        g.drawImage(v, sx0 + (t.c * sw) / cols, sy0 + (t.r * sh) / rows, sw / cols, sh / rows, -tw / 2 - 0.5, -th / 2 - 0.5, tw + 1, th + 1);
        g.restore();
      }
      if (on) raf = requestAnimationFrame(draw);
    }
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [allowed, clip, tiles, cols, rows, progress]);

  if (!allowed || !clip) {
    return (
      <section ref={ref} data-tone="cinema" className={cn('relative py-[clamp(4rem,10vh,7rem)]', className)}>
        <div className="mx-auto grid max-w-[80rem] gap-10 px-[var(--gutter)] md:grid-cols-2 md:items-center">
          <div className="relative aspect-video overflow-hidden rounded-site">{clip && <ClipPoster clip={clip} />}</div>
          <ul className="flex flex-col gap-6">{list.map((l, i) => <li key={i}><h3 className="font-heading text-title">{l.title}</h3>{l.text && <p className="mt-2 text-lede text-muted">{l.text}</p>}</li>)}</ul>
        </div>
      </section>
    );
  }

  return (
    <section ref={ref} data-tone="cinema" data-cinema="" className={cn('relative', className)} style={{ height: `${260 + list.length * 40}svh` }}>
      <div className="sticky top-0 h-svh overflow-hidden">
        {/* the one decoder: hidden, drawn as tiles */}
        <div className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0" aria-hidden="true"><ClipVideo ref={player} clip={clip} margin="400px" /></div>
        <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full" />
        <ol className="absolute inset-0 grid place-items-center px-[var(--gutter)]">
          {list.map((l, i) => (
            <li key={i} aria-current={i === step ? 'step' : undefined} data-fit-skip={i === step ? undefined : ''} className={cn('kit-mosaic-line [grid-area:1/1] max-w-2xl rounded-site px-6 py-4 text-center transition-[opacity,translate] duration-500', i === step ? 'opacity-100' : 'pointer-events-none translate-y-4 opacity-0')}>
              <h3 className="font-heading text-[clamp(2rem,1rem+3.4vw,4.2rem)] leading-[0.95]">{l.title}</h3>
              {l.text && <p className="mx-auto mt-3 max-w-lg text-lede">{l.text}</p>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
