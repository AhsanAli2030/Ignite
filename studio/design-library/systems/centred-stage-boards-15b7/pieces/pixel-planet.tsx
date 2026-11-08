'use client';

import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/kit';

const W = 16;
const H = 12;

const ringRow = (x: number) => Math.round(5.5 + (7.5 - x) * 0.3);
const inDisc = (x: number, y: number) => (x + 0.5 - 8) ** 2 + (y + 0.5 - 6) ** 2 <= 20;

type Cell = { x: number; y: number };

function build(ringed: boolean, banded: boolean) {
  const body: Cell[] = [];
  const bands: Cell[] = [];
  const ring: Cell[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const onRing = ringed && y === ringRow(x);
      const aboveRing = ringed && y === ringRow(x) - 1;
      if (onRing) ring.push({ x, y });
      else if (inDisc(x, y) && !aboveRing) (banded && (y === 2 || y === 9) ? bands : body).push({ x, y });
    }
  }
  return { body, bands, ring };
}

function Pixels({ cells }: { cells: Cell[] }) {
  return (
    <>
      {cells.map(({ x, y }) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="currentColor" />
      ))}
    </>
  );
}

/** A pixel planet that floats gently; `drift={false}` holds it still. Give the size through `className`. */
export function PixelPlanet({
  ringed = true,
  banded = false,
  drift = true,
  title,
  className,
}: {
  ringed?: boolean;
  banded?: boolean;
  drift?: boolean;
  title?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const { body, bands, ring } = build(ringed, banded);
  const floating = drift && !reduced;

  return (
    <motion.svg
      viewBox={`0 0 ${W} ${H}`}
      shapeRendering="crispEdges"
      className={cn('mx-auto h-auto w-full', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      animate={floating ? { y: [0, -6, 0] } : undefined}
      transition={floating ? { duration: 7, repeat: Infinity, ease: 'easeInOut' } : undefined}
    >
      <g>
        <Pixels cells={body} />
      </g>
      <g className="text-muted">
        <Pixels cells={bands} />
      </g>
      <g className="text-mark">
        <Pixels cells={ring} />
      </g>
    </motion.svg>
  );
}
