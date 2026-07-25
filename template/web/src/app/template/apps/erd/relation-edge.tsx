'use client';

/**
 * Crow's-foot relationship edge (matches Schema Atlas notation): a "one" tick on
 * the parent (referenced) end and a crow's-foot / "one" tick on the child (FK)
 * end, plus an optional-circle (○) when the FK is nullable. Cross-module links
 * are dashed indigo. `data.emphasis` drives the hover/selection highlight.
 */

import * as React from 'react';
import { getSmoothStepPath, Position, type EdgeProps } from '@xyflow/react';

export interface RelationEdgeData extends Record<string, unknown> {
  oneToOne?: boolean;
  optional?: boolean;
  crossModule?: boolean;
  emphasis?: 'normal' | 'hot' | 'dim';
}

const CROSS = '#6366F1';

/** Outward (away from the node) + perpendicular unit vectors for a handle side. */
function axes(pos: Position): [number, number, number, number] {
  switch (pos) {
    case Position.Left:
      return [-1, 0, 0, 1];
    case Position.Right:
      return [1, 0, 0, 1];
    case Position.Top:
      return [0, -1, 1, 0];
    default:
      return [0, 1, 1, 0]; // Bottom
  }
}

/** SVG marks for one end: "one" tick, or crow's foot ("many"), plus optional ○. */
function endGlyph(x: number, y: number, pos: Position, kind: 'one' | 'many', optional: boolean, key: string) {
  const [ox, oy, px, py] = axes(pos);
  const els: React.ReactNode[] = [];

  if (kind === 'many') {
    const ax = x + ox * 12;
    const ay = y + oy * 12;
    els.push(
      <line key={`${key}-f1`} x1={ax} y1={ay} x2={x + px * 6} y2={y + py * 6} />,
      <line key={`${key}-f2`} x1={ax} y1={ay} x2={x} y2={y} />,
      <line key={`${key}-f3`} x1={ax} y1={ay} x2={x - px * 6} y2={y - py * 6} />,
    );
  } else {
    const cx = x + ox * 8;
    const cy = y + oy * 8;
    els.push(<line key={`${key}-one`} x1={cx + px * 5} y1={cy + py * 5} x2={cx - px * 5} y2={cy - py * 5} />);
  }

  if (optional) {
    els.push(<circle key={`${key}-opt`} cx={x + ox * 18} cy={y + oy * 18} r={3.2} fill="var(--card)" />);
  }
  return els;
}

export function RelationEdge({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps) {
  const [path] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });

  const d = (data ?? {}) as RelationEdgeData;
  const emphasis = d.emphasis ?? 'normal';
  const color = emphasis === 'hot' ? 'var(--primary)' : d.crossModule ? CROSS : 'var(--border-strong)';
  const sw = emphasis === 'hot' ? 2 : 1.5;

  return (
    <g opacity={emphasis === 'dim' ? 0.12 : 1} style={{ transition: 'opacity .16s ease' }}>
      <path
        className="react-flow__edge-path"
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeDasharray={d.crossModule ? '6 4' : undefined}
      />
      <g stroke={color} strokeWidth={sw} fill="none" strokeLinecap="round">
        {/* source = child (FK holder) → "many" (or "one" for a unique FK) + optional ○ */}
        {endGlyph(sourceX, sourceY, sourcePosition, d.oneToOne ? 'one' : 'many', !!d.optional, 's')}
        {/* target = parent (referenced) → always "one" */}
        {endGlyph(targetX, targetY, targetPosition, 'one', false, 't')}
      </g>
    </g>
  );
}
