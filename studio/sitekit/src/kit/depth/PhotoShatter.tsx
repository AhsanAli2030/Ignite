'use client';

import { motion, useMotionValueEvent, useTransform, type MotionValue } from 'motion/react';
import { useMemo, useRef, useState } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { ease, seeded, span, useDepthCamera } from './camera';
import { PERSPECTIVE } from './internal';

export interface ShatterLine {
  title: string;
  text?: string;
}

export interface PhotoShatterProps {
  src: string;
  alt?: string;
  /** Two to four short statements, shown one after another in the gap the pieces leave. */
  lines: ShatterLine[];
  /** tiles: a grid of squares; strips: tall slices. */
  cut?: 'tiles' | 'strips';
  tone?: 'canvas' | 'surface' | 'ink' | 'cinema';
  className?: string;
}

function Piece({ src, i, cols, rows, p, seed, phone }: { src: string; i: number; cols: number; rows: number; p: MotionValue<number>; seed: string; phone: boolean }) {
  const c = i % cols, r = Math.floor(i / cols);
  const rnd = useMemo(() => seeded(`${seed}:${i}`), [seed, i]);
  // where it flies: out from the middle, towards or away from the camera, turning
  const fly = useMemo(() => {
    const dx = (c + 0.5) / cols - 0.5, dy = (r + 0.5) / rows - 0.5;
    const k = phone ? 0.6 : 1;
    return { x: dx * (90 + rnd() * 80) * k, y: dy * (70 + rnd() * 60) * k, z: (rnd() * 2 - 1) * 520 * k, rx: (rnd() * 2 - 1) * 70, ry: (rnd() * 2 - 1) * 80, gx: (rnd() * 2 - 1) * 1.6, gy: (rnd() * 2 - 1) * 1.6, rot: (rnd() * 2 - 1) * 3 };
  }, [c, r, cols, rows, rnd, phone]);
  // apart (0.08 to 0.36), held while the words show, then settled into a looser grid with gaps (0.72 to 0.95)
  const out = useTransform(p, (v) => ease(span(v, 0.08, 0.36)) * (1 - ease(span(v, 0.72, 0.95))));
  const settled = useTransform(p, (v) => ease(span(v, 0.72, 0.95)));
  const transform = useTransform([out, settled] as never, ([o, s]: number[]) =>
    `translate3d(${fly.x * o + fly.gx * s * 6}%, ${fly.y * o + fly.gy * s * 6}%, ${fly.z * o}px) rotateX(${fly.rx * o}deg) rotateY(${fly.ry * o}deg) rotateZ(${fly.rot * s}deg) scale(${1 - 0.08 * s})`);
  const w = 100 / cols, h = 100 / rows;
  return (
    <motion.div className="absolute overflow-hidden" style={{ left: `${c * w}%`, top: `${r * h}%`, width: `${w + 0.15}%`, height: `${h + 0.15}%`, transform, backfaceVisibility: 'hidden' }}>
      <div className="absolute" style={{ left: `${-c * 100}%`, top: `${-r * 100}%`, width: `${cols * 100}%`, height: `${rows * 100}%` }}>
        <Photo src={src} alt="" fill sizes="100vw" />
      </div>
    </motion.div>
  );
}

/**
 * A photo that breaks apart. The section pins; the picture splits into tiles (or strips) that fly out in 3D, turning,
 * and in the space they leave the lines appear one by one; then the pieces come back and settle into a looser grid, the
 * same picture with air between its parts. The photo and every line, plainly, without JavaScript and under reduced
 * motion. No `overflow-hidden` on any ancestor: it breaks the pin.
 */
export function PhotoShatter({ src, alt = '', lines, cut = 'tiles', tone = 'ink', className }: PhotoShatterProps) {
  const ref = useRef<HTMLElement>(null);
  const { on, phone, progress, raw } = useDepthCamera(ref, { offset: ['start start', 'end end'], look: false });
  const list = lines.slice(0, 4);
  const [step, setStep] = useState(-1);
  useMotionValueEvent(raw, 'change', (v) => setStep(v < 0.3 || v > 0.74 ? -1 : Math.min(list.length - 1, Math.floor(span(v, 0.3, 0.74) * list.length))));
  const cols = cut === 'strips' ? (phone ? 5 : 9) : phone ? 4 : 7;
  const rows = cut === 'strips' ? 1 : phone ? 5 : 4;
  const dim = useTransform(raw, [0.2, 0.34, 0.7, 0.8], [0, 0.55, 0.55, 0]);

  if (!on) {
    return (
      <section ref={ref} data-tone={tone} className={cn('relative py-[clamp(4rem,10vh,7rem)]', className)}>
        <div className="mx-auto grid max-w-[80rem] gap-10 px-[var(--gutter)] md:grid-cols-2 md:items-center">
          <div className="relative aspect-[4/3] overflow-hidden rounded-site"><Photo src={src} alt={alt} fill sizes="(min-width: 768px) 50vw, 100vw" /></div>
          <ul className="flex flex-col gap-6">
            {list.map((l, i) => <li key={i}><h3 className="font-heading text-title">{l.title}</h3>{l.text && <p className="mt-2 text-lede text-muted">{l.text}</p>}</li>)}
          </ul>
        </div>
      </section>
    );
  }

  return (
    <section ref={ref} data-tone={tone} data-depth="" className={cn('relative', className)} style={{ height: `${260 + list.length * 40}svh` }}>
      <div className="sticky top-0 flex h-svh items-center justify-center" style={{ perspective: `${PERSPECTIVE}px` }}>
        <div role="img" aria-label={alt || undefined} className="relative aspect-[4/5] w-[min(86vw,62svh)] md:aspect-[16/10] md:w-[min(78vw,120svh)]" style={{ transformStyle: 'preserve-3d' }}>
          {Array.from({ length: cols * rows }, (_, i) => <Piece key={i} src={src} i={i} cols={cols} rows={rows} p={progress} seed={src} phone={phone} />)}
        </div>
        <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-canvas" style={{ opacity: dim }} />
        <ol className="absolute inset-0 grid place-items-center px-[var(--gutter)]">
          {list.map((l, i) => (
            <li key={i} aria-current={i === step ? 'step' : undefined} data-fit-skip={i === step ? undefined : ''} className={cn('[grid-area:1/1] max-w-2xl text-center transition-[opacity,translate,filter] duration-500', i === step ? 'opacity-100' : 'pointer-events-none translate-y-4 opacity-0')}>
              <h3 className="font-heading text-[clamp(2rem,1rem+3.6vw,4.5rem)] leading-[0.95]">{l.title}</h3>
              {l.text && <p className="mx-auto mt-4 max-w-lg text-lede">{l.text}</p>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
