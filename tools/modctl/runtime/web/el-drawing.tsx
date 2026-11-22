'use client';

/**
 * Kit element `drawing`: a small picture made of plain shapes in the app's own colours, for the mark a look is known by: a rule that
 * bends, a stamp, a seal, a route line. Colours are names, never hex, so it follows light, dark and every tone. With no `label` it is
 * decoration and hidden from screen readers.
 */
import * as React from 'react';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';

export interface Shape {
  kind: 'rect' | 'circle' | 'ellipse' | 'line' | 'path' | 'polyline' | 'polygon' | 'text';
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  cx?: number;
  cy?: number;
  r?: number;
  rx?: number;
  ry?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  d?: string;
  points?: string;
  text?: string;
  size?: number;
  anchor?: 'start' | 'middle' | 'end';
  weight?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  strokeDasharray?: string;
  opacity?: number;
  round?: boolean;
}

const PAINT: Record<string, string> = {
  none: 'none',
  current: 'currentColor',
  foreground: 'var(--foreground)',
  muted: 'var(--muted-foreground)',
  background: 'var(--background)',
  surface: 'var(--muted)',
  card: 'var(--card)',
  border: 'var(--border)',
  primary: 'var(--primary)',
  'primary-foreground': 'var(--primary-foreground)',
  mark: 'var(--mark)',
};

function Drawn({ s }: { s: Shape }) {
  const common = {
    fill: PAINT[s.fill ?? (s.kind === 'line' || s.kind === 'polyline' ? 'none' : 'foreground')] ?? 'none',
    stroke: s.stroke ? PAINT[s.stroke] : undefined,
    strokeWidth: s.strokeWidth,
    strokeDasharray: s.strokeDasharray,
    strokeLinecap: s.round ? ('round' as const) : undefined,
    strokeLinejoin: s.round ? ('round' as const) : undefined,
    opacity: s.opacity,
  };
  switch (s.kind) {
    case 'rect':
      return <rect {...common} x={s.x} y={s.y} width={s.width} height={s.height} rx={s.rx} ry={s.ry} />;
    case 'circle':
      return <circle {...common} cx={s.cx} cy={s.cy} r={s.r} />;
    case 'ellipse':
      return <ellipse {...common} cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} />;
    case 'line':
      return <line {...common} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={PAINT[s.stroke ?? 'foreground']} />;
    case 'path':
      return <path {...common} d={s.d} />;
    case 'polyline':
      return <polyline {...common} points={s.points} />;
    case 'polygon':
      return <polygon {...common} points={s.points} />;
    case 'text':
      return (
        <text {...common} x={s.x} y={s.y} fontSize={s.size} textAnchor={s.anchor} fontWeight={s.weight}>
          {s.text}
        </text>
      );
  }
}

export function ElDrawing({
  viewBox,
  shapes,
  label,
  height,
  studio,
  parts,
  className,
}: ElBase & { viewBox: string; shapes: Shape[]; label?: string; height?: number }) {
  // with no height it takes the size its viewBox says, never wider than its column, so a small mark stays small
  const natural = height ? undefined : Number(viewBox.trim().split(/[\s,]+/)[2]);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      width={natural}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      style={height ? { height } : undefined}
      {...part('drawing', 'root', parts, cn('block h-auto max-w-full overflow-visible', height && 'w-auto', className))} data-studio={studio}
    >
      {shapes.map((s, i) => (
        <Drawn key={i} s={s} />
      ))}
    </svg>
  );
}
