import { cn } from '@/kit';

type Props = {
  /** How far along the page, 0 to 1. */
  progress?: number;
  /** Number of ticks along the line. */
  ticks?: number;
  /** Optional small caption under the line, e.g. "a short caption". */
  label?: string;
  className?: string;
};

const W = 400;
const H = 64;
const STEP = 12;

function yAt(x: number) {
  return 30 + Math.sin((x / W) * Math.PI * 2) * 8;
}

export function IdeaMark({ progress = 1, ticks = 8, label, className }: Props) {
  const p = Math.max(0, Math.min(1, progress));
  const stitches: string[] = [];
  for (let x = 10; x <= W - 10; x += STEP) {
    const y = yAt(x);
    stitches.push(`M${x - 4} ${(y - 4).toFixed(1)} L${x} ${(y + 3).toFixed(1)} L${x + 4} ${(y - 4).toFixed(1)}`);
  }
  const water: string[] = [];
  for (let x = 0; x <= W; x += 8) {
    water.push(`${x === 0 ? 'M' : 'L'}${x} ${(yAt(x) + 16).toFixed(1)}`);
  }
  const tickXs = Array.from({ length: Math.max(2, ticks) }, (_, i) => 10 + (i * (W - 20)) / (Math.max(2, ticks) - 1));
  const dotX = 10 + p * (W - 20);
  const dotY = yAt(dotX);

  return (
    <figure className={cn('w-full max-w-full', className)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={label ?? 'A drawn line mark'}>
        <path d={water.join(' ')} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeDasharray="2 6" className="text-muted" />
        <g className="text-ink" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          {stitches.map((d, i) => (
            <path key={i} d={d} opacity={10 + i * STEP <= dotX ? 1 : 0.3} />
          ))}
        </g>
        <g className="text-muted" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round">
          {tickXs.map((x) => (
            <line key={x} x1={x} x2={x} y1={yAt(x) - 14} y2={yAt(x) - 9} />
          ))}
        </g>
        <g className="text-mark">
          <circle cx={dotX} cy={dotY} r={9} fill="currentColor" opacity={0.25} />
          <circle cx={dotX} cy={dotY} r={5} fill="currentColor" />
        </g>
      </svg>
      {label ? <figcaption className="mt-2 text-sm font-medium text-muted">{label}</figcaption> : null}
    </figure>
  );
}
