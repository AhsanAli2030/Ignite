import { cn } from '@/kit';

type Props = {
  /** Where the dot sits along the curve, 0 (start) to 1 (end). */
  at?: number;
  /** Optional time written beside the dot, e.g. "6:30". */
  time?: string;
  /** Number of waves across the width. */
  waves?: number;
  className?: string;
};

export function IdeaMark({ at = 0.18, time, waves = 2, className }: Props) {
  const w = 1200;
  const h = 120;
  const mid = 64;
  const amp = 34;
  const n = Math.max(1, Math.min(6, Math.round(waves)));
  const pts: string[] = [];
  for (let i = 0; i <= 120; i++) {
    const x = (i / 120) * w;
    const y = mid - Math.sin((i / 120) * Math.PI * 2 * n - Math.PI / 2) * amp * -1;
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  const t = Math.max(0, Math.min(1, at));
  const dx = t * w;
  const dy = mid - Math.sin(t * Math.PI * 2 * n - Math.PI / 2) * amp * -1;
  return (
    <div className={cn('relative w-full text-mark', className)} aria-hidden="true">
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="block h-auto w-full overflow-visible">
        <line x1="0" y1={mid} x2={w} y2={mid} stroke="currentColor" strokeOpacity="0.25" strokeWidth="1" vectorEffect="non-scaling-stroke" strokeDasharray="2 6" />
        <path d={pts.join(' ')} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
      </svg>
      <span
        className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-mark"
        style={{ left: `${(dx / w) * 100}%`, top: `${(dy / h) * 100}%` }}
      />
      {time ? (
        <span
          className="absolute -translate-x-1/2 font-body text-sm font-medium tabular-nums text-ink"
          style={{ left: `${(dx / w) * 100}%`, top: `calc(${(dy / h) * 100}% + 0.75rem)` }}
        >
          {time}
        </span>
      ) : null}
    </div>
  );
}
