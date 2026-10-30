'use client';

/**
 * Semicircle gauge — a single ratio against a whole (e.g. working-day coverage).
 * One value arc over a muted track; hero number + label centered beneath the arc.
 */

interface GaugeProps {
  value: number;
  max: number;
  centerValue: string | number;
  centerLabel: string;
  color?: string;
}

const R = 40;
const ARC_LEN = Math.PI * R; // length of the semicircle path

export function Gauge({ value, max, centerValue, centerLabel, color = 'var(--chart-1)' }: GaugeProps) {
  const ratio = Math.max(0, Math.min(1, max ? value / max : 0));
  const filled = ratio * ARC_LEN;

  return (
    <div className="relative w-full max-w-[220px]">
      <svg viewBox="0 0 100 56" className="w-full">
        {/* track */}
        <path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke="var(--muted)" strokeWidth="9" strokeLinecap="round" />
        {/* value */}
        <path
          d="M10 50 A40 40 0 0 1 90 50"
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${ARC_LEN}`}
        />
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
        <span className="text-2xl font-bold leading-none tabular-nums">{centerValue}</span>
        <span className="mt-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">{centerLabel}</span>
      </div>
    </div>
  );
}
