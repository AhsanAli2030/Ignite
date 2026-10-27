'use client';

/**
 * Donut — part-to-whole for a small number of categories (≤4).
 * Stroke-arc segments with a 2px surface gap between them; center hero number;
 * legend direct-labels each segment (identity + value never color-alone).
 */

interface Segment {
  label: string;
  value: number;
  color: string; // CSS color / var()
}

interface DonutChartProps {
  segments: Segment[];
  centerValue: string | number;
  centerLabel: string;
}

const R = 42;
const C = 2 * Math.PI * R;
const GAP = 3; // path-unit gap between segments (dataviz: 2px surface gap)

export function DonutChart({ segments, centerValue, centerLabel }: DonutChartProps) {
  const total = Math.max(1, segments.reduce((s, x) => s + x.value, 0));
  // Precompute each segment's start offset without render-time mutation.
  const arcs = segments.map((s, i) => {
    const before = segments.slice(0, i).reduce((sum, x) => sum + (x.value / total) * C, 0);
    return { ...s, offset: before, len: (s.value / total) * C };
  });

  return (
    <div className="flex items-center gap-6">
      <div className="relative h-40 w-40 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={R} fill="none" stroke="var(--muted)" strokeWidth="12" />
          {arcs.map((s) => {
            const dash = Math.max(0, s.len - GAP);
            return (
              <circle
                key={s.label}
                cx="50"
                cy="50"
                r={R}
                fill="none"
                stroke={s.color}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={`${dash} ${C - dash}`}
                strokeDashoffset={-s.offset}
              >
                <title>{`${s.label}: ${s.value}`}</title>
              </circle>
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold tabular-nums">{centerValue}</span>
          <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{centerLabel}</span>
        </div>
      </div>

      <ul className="space-y-2">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-[13px]">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} />
            <span className="text-foreground">{s.label}</span>
            <span className="tabular-nums font-medium text-muted-foreground">
              {s.value} · {Math.round((s.value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
