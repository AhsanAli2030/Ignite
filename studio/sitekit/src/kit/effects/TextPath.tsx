'use client';

import { useEffect, useId, useRef } from 'react';
import { cn } from '../cn';
import { useEntered, useReducedMotion } from '../internal/motion';

const PATHS = {
  wave: { d: 'M -100 110 C 150 10, 350 10, 600 110 S 1050 210, 1300 110', height: 220 },
  arc: { d: 'M -100 200 Q 600 -60 1300 200', height: 220 },
  rise: { d: 'M -100 190 C 300 190, 800 40, 1300 30', height: 220 },
} as const;

export interface TextPathProps {
  /** A short phrase: it repeats along the line. */
  text: string;
  path?: keyof typeof PATHS;
  /** Pixels a second. */
  speed?: number;
  className?: string;
}

/** A phrase running along a drawn curve, in the heading face and the current colour. Still, with reduced motion or no JavaScript. */
export function TextPath({ text, path = 'wave', speed = 36, className }: TextPathProps) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const run = useRef<SVGTextPathElement>(null);
  const inView = useEntered(svg, { once: false, amount: 0.1 });
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = run.current;
    if (!inView || reduced || !el) return;
    let frame = 0;
    let last = 0;
    let at = Number(el.getAttribute('startOffset') ?? 0);
    const one = el.getComputedTextLength() / 8;
    const tick = (t: number) => {
      at = (at - ((t - (last || t)) / 1000) * speed) % (one || 1);
      last = t;
      el.setAttribute('startOffset', String(at));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [inView, reduced, speed]);

  const p = PATHS[path];
  return (
    <div className={cn('w-full overflow-hidden', className)}>
      <p className="sr-only">{text}</p>
      <svg ref={svg} viewBox={`0 0 1200 ${p.height}`} aria-hidden="true" className="block h-auto w-full overflow-visible">
        <defs>
          <path id={id} d={p.d} fill="none" />
        </defs>
        <text data-fit-skip="" className="fill-current font-heading text-[clamp(2.25rem,5vw,4.5rem)]">
          <textPath ref={run} href={`#${id}`} startOffset="0">
            {Array.from({ length: 8 }, () => `${text}  ·  `).join('')}
          </textPath>
        </text>
      </svg>
    </div>
  );
}
