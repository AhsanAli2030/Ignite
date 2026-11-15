import { cn } from '@/kit';

type IdeaMarkProps = {
  /** Where the marker sits along the line, 0 to 1. */
  at?: number;
  /** An exact reading set beside the marker, e.g. "Reading 07:42". */
  reading?: string;
  /** How many cycles the line crosses. */
  cycles?: number;
  className?: string;
};

const W = 400;
const H = 80;

function y(x: number, cycles: number) {
  return H / 2 - (H / 2 - 10) * Math.cos((2 * Math.PI * cycles * x) / W);
}

export function IdeaMark({ at = 0.3, reading, cycles = 1.5, className }: IdeaMarkProps) {
  const pts: string[] = [];
  for (let x = 0; x <= W; x += 5) pts.push(`${x === 0 ? 'M' : 'L'}${x} ${y(x, cycles).toFixed(2)}`);
  const bx = Math.min(Math.max(at, 0), 1) * W;
  const by = y(bx, cycles);
  return (
    <figure className={cn('w-full', className)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible text-mark" aria-hidden="true">
        <line x1="0" y1={H / 2} x2={W} y2={H / 2} className="stroke-rule" strokeWidth="1" strokeDasharray="2 6" />
        <path d={pts.join(' ')} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <circle cx={bx} cy={by} r="7" fill="currentColor" />
        <circle cx={bx} cy={by} r="12" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.4" />
      </svg>
      {reading ? <figcaption className="mt-3 text-sm text-muted">{reading}</figcaption> : null}
    </figure>
  );
}
