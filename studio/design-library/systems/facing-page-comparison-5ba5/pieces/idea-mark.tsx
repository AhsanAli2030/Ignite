'use client';

import { useRef } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { cn } from '@/kit';

const SIZE = 320;
const HUB = SIZE / 2;
const START = 20;
const SWEEP = 140;
const TICKS = 10;

function point(angle: number, radius: number, side: -1 | 1) {
  const rad = (angle * Math.PI) / 180;
  return {
    x: (HUB + side * Math.sin(rad) * radius).toFixed(2),
    y: (HUB + Math.cos(rad) * radius).toFixed(2),
  };
}

function Half({ side, value, max, active, still }: { side: -1 | 1; value: number; max: number; active: boolean; still: boolean }) {
  const share = Math.min(Math.max(value / max, 0), 1);
  const angle = START + SWEEP * share;
  const rest = START;
  // A needle pointing straight down: clockwise (+) swings it left, anticlockwise (-) swings it right.
  const turn = side === -1 ? angle : -angle;
  const from = side === -1 ? rest : -rest;
  const kick = side === -1 ? angle + 6 : -(angle + 6);

  return (
    <g>
      {Array.from({ length: TICKS + 1 }, (_, i) => {
        const a = START + (SWEEP / TICKS) * i;
        const outer = point(a, 150, side);
        const inner = point(a, i % 5 === 0 ? 126 : 136, side);
        return (
          <line
            key={i}
            x1={outer.x}
            y1={outer.y}
            x2={inner.x}
            y2={inner.y}
            stroke="currentColor"
            strokeWidth={i >= TICKS - 1 ? 5 : 2.5}
            className={i >= TICKS - 1 ? 'text-mark' : 'text-ink'}
          />
        );
      })}
      <motion.g
        initial={{ rotate: turn }}
        animate={active && !still ? { rotate: [from, kick, turn] } : { rotate: turn }}
        transition={{ duration: 1.5, times: [0, 0.75, 1], ease: 'easeInOut' }}
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
      >
        <circle cx={HUB} cy={HUB} r={140} fill="none" stroke="none" />
        <line x1={HUB} y1={HUB} x2={HUB} y2={HUB + 118} stroke="currentColor" strokeWidth={4} className="text-ink" />
      </motion.g>
    </g>
  );
}

export function IdeaMark({
  then,
  now,
  max,
  thenLabel,
  nowLabel,
  label,
  className,
}: {
  then: number;
  now: number;
  max: number;
  thenLabel?: string;
  nowLabel?: string;
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const still = useReducedMotion() ?? false;

  return (
    <div ref={ref} className={cn('relative z-10 mx-auto w-full max-w-xs', className)}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label} className="block h-auto w-full">
        <Half side={-1} value={then} max={max} active={inView} still={still} />
        <Half side={1} value={now} max={max} active={inView} still={still} />
        <line x1={HUB} y1={0} x2={HUB} y2={SIZE} stroke="currentColor" strokeWidth={4} className="text-mark" />
        <circle cx={HUB} cy={HUB} r={9} fill="currentColor" className="text-ink" />
      </svg>
      {thenLabel || nowLabel ? (
        <div className="mt-3 grid grid-cols-2 tabular-nums">
          <p className="break-words pr-3 text-right font-heading text-lede">{thenLabel}</p>
          <p className="break-words pl-3 text-left font-body text-lede font-medium">{nowLabel}</p>
        </div>
      ) : null}
    </div>
  );
}
