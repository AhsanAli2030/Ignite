'use client';

import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/kit';

const BAR = 6;
const STEP = 10;
const PEAK_WIDTH = 70;
const WATER_TOP = 56;
const WATER_HEIGHT = 4;
const HEIGHTS = [6, 14, 30, 56, 30, 14, 6];
const DAYS = [0, 1, 2];
const BEAT = 60 / 124;

function peakX(day: number) {
  return day * (PEAK_WIDTH + 6);
}

/**
 * The drawn mark: three spikes on a baseline, mirrored below it.
 * Takes its colour from the text colour around it. Size it with className: `h-[1em] w-auto` or `w-full`.
 */
export function IdeaMark({ className, still = false }: { className?: string; still?: boolean }) {
  const reduced = useReducedMotion();
  const beating = !still && !reduced;

  const beat = (day: number) =>
    beating
      ? {
          animate: { scaleY: [1, 0.4, 0.4] },
          transition: {
            duration: BEAT * 3,
            times: [0, 0.33, 1],
            ease: 'easeOut' as const,
            repeat: Infinity,
            delay: day * BEAT,
          },
        }
      : {};

  return (
    <svg
      viewBox="0 0 218 90"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={cn('block h-[1em] w-auto max-w-full', className)}
    >
      {DAYS.map((day) => (
        <motion.g
          key={`spike-${day}`}
          style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
          {...beat(day)}
        >
          {HEIGHTS.map((h, i) => (
            <rect key={i} x={peakX(day) + i * STEP} y={WATER_TOP - h} width={BAR} height={h} />
          ))}
        </motion.g>
      ))}
      <rect x="0" y={WATER_TOP} width="218" height={WATER_HEIGHT} />
      {DAYS.map((day) => (
        <motion.g
          key={`mirror-${day}`}
          opacity={0.45}
          style={{ transformBox: 'fill-box', transformOrigin: '50% 0%' }}
          {...beat(day)}
        >
          {HEIGHTS.map((h, i) => (
            <rect
              key={i}
              x={peakX(day) + i * STEP}
              y={WATER_TOP + WATER_HEIGHT + 2}
              width={BAR}
              height={Math.max(h * 0.5, 3)}
            />
          ))}
        </motion.g>
      ))}
    </svg>
  );
}
