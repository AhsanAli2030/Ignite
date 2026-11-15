'use client';

import { useMotionValueEvent } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '../cn';
import { useDepthCamera } from './camera';
import { depthModel } from './media';

export interface TurnCaption {
  title: string;
  text?: string;
}

export interface ScrollTurnProps {
  /** `model:<key>`: a model Studio rendered as a turn. */
  model: string;
  /** Two to five captions, shown in turn as the object comes round. */
  captions: TurnCaption[];
  heading?: string;
  /** How far it turns over the whole scroll: one full turn, or half (a front to a back). */
  turns?: 1 | 0.5;
  tone?: 'canvas' | 'surface' | 'ink' | 'cinema';
  className?: string;
}

/**
 * An object turned by the scroll, frame by frame, like a product page that rotates the thing as you read: the section
 * pins, the stills (rendered by Studio from the model) are drawn one after another on a canvas as the page moves, and
 * the captions change beside it. Phones get smaller stills. The first still shows at once and is all there is without
 * JavaScript and under reduced motion, with every caption. Once on a site, never first on a page.
 */
export function ScrollTurn({ model, captions, heading, turns = 1, tone = 'canvas', className }: ScrollTurnProps) {
  const ref = useRef<HTMLElement>(null);
  const { on, phone, raw } = useDepthCamera(ref, { offset: ['start start', 'end end'], look: false });
  const m = depthModel(model);
  const turn = m?.turn;
  const list = captions.slice(0, 5);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frames = useRef<HTMLImageElement[]>([]);
  const [step, setStep] = useState(0);
  const shown = useRef(-1);
  // the still underneath goes once the canvas draws: the turned object is see-through around its edges
  const [ready, setReady] = useState(false);
  const count = turn ? Math.max(1, Math.round(turn.frames * turns)) : 0;
  const src = (i: number) => `${turn!.base}${phone ? 'm' : ''}${i}.webp`;

  const paint = (p: number) => {
    const c = canvas.current;
    if (!c || !turn) return;
    const i = Math.min(count - 1, Math.max(0, Math.round(p * (count - 1))));
    // the nearest still that has arrived, so a fast scroll never shows a blank
    let k = i;
    for (let d = 0; d < count; d++) {
      const a = frames.current[(i - d + turn.frames) % turn.frames], b = frames.current[(i + d) % turn.frames];
      if (a?.complete && a.naturalWidth) { k = (i - d + turn.frames) % turn.frames; break; }
      if (b?.complete && b.naturalWidth) { k = (i + d) % turn.frames; break; }
    }
    if (k === shown.current) return;
    const img = frames.current[k];
    if (!img?.complete || !img.naturalWidth) return;
    const g = c.getContext('2d');
    if (!g) return;
    if (c.width !== img.naturalWidth) { c.width = img.naturalWidth; c.height = img.naturalHeight; }
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0);
    if (shown.current < 0) setReady(true);
    shown.current = k;
  };

  // the stills load once the section is near, the ones it shows first first
  useEffect(() => {
    if (!on || !turn) return;
    const el = ref.current;
    if (!el) return;
    let started = false;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || started) return;
      started = true;
      const order = [0, ...Array.from({ length: turn.frames - 1 }, (_, i) => i + 1)];
      frames.current = [];
      order.forEach((i, n) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => paint(raw.get());
        // a few at a time, so the first ones are not held up by the rest
        setTimeout(() => { img.src = src(i); }, n < 6 ? 0 : n * 12);
        frames.current[i] = img;
      });
    }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [on, turn, phone]); // eslint-disable-line react-hooks/exhaustive-deps

  useMotionValueEvent(raw, 'change', (p) => {
    if (!on) return;
    paint(p);
    setStep(Math.min(list.length - 1, Math.floor(p * list.length)));
  });

  if (!m) return null;
  const poster = turn ? `${turn.base}0.webp` : m.poster;

  const words = (
    <div className="flex flex-col gap-4">
      {heading && <h2 className="font-heading text-title">{heading}</h2>}
      <ol className="relative grid">
        {list.map((c, i) => (
          <li
            key={i}
            aria-current={on && i === step ? 'step' : undefined}
            data-fit-skip={on && i !== step ? '' : undefined}
            className={cn('[grid-area:1/1] transition-[opacity,translate] duration-500', on && i !== step && 'pointer-events-none translate-y-3 opacity-0', !on && 'mb-6')}
            style={!on ? { gridArea: 'auto' } : undefined}
          >
            <p className="font-heading text-sm tabular-nums text-mark-text">{String(i + 1).padStart(2, '0')} / {String(list.length).padStart(2, '0')}</p>
            <h3 className="mt-2 font-heading text-[clamp(1.5rem,1rem+1.6vw,2.4rem)] leading-tight">{c.title}</h3>
            {c.text && <p className="mt-3 max-w-md text-lede text-muted">{c.text}</p>}
          </li>
        ))}
      </ol>
    </div>
  );

  const stage = (
    <div className="relative mx-auto aspect-square w-full max-w-[min(78svh,44rem)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={poster} alt={m.alt} className={cn('absolute inset-0 h-full w-full object-contain', ready && 'opacity-0')} decoding="async" />
      {on && turn && <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full object-contain" />}
    </div>
  );

  if (!on || !turn) {
    return (
      <section ref={ref} data-tone={tone} data-depth="" className={cn('relative py-[clamp(4rem,10vh,7rem)]', className)}>
        <div className="mx-auto grid w-full max-w-[80rem] items-center gap-10 px-[var(--gutter)] md:grid-cols-[1.15fr_1fr]">{stage}{words}</div>
      </section>
    );
  }

  return (
    <section ref={ref} data-tone={tone} data-depth="" className={cn('relative', className)} style={{ height: `${(list.length + 1) * 90}svh` }}>
      <div className="sticky top-0 flex h-svh items-center">
        <div className="mx-auto grid w-full max-w-[80rem] items-center gap-6 px-[var(--gutter)] pt-[var(--header-height,0px)] md:grid-cols-[1.15fr_1fr] md:gap-12">
          <div className="max-md:mx-auto max-md:w-[min(100%,50svh)]">{stage}</div>
          {words}
        </div>
      </div>
    </section>
  );
}
