import { cn } from '@/kit';

type IdeaMarkProps = {
  /** Words for the first marked point. Leave out for the small, unlabelled mark. */
  firstLabel?: string;
  /** Words for the second marked point. */
  secondLabel?: string;
  /** Words for the accent stroke. */
  nowLabel?: string;
  /** Where the stroke stands across the drawing, 0 to 1. */
  now?: number;
  /** What the drawing shows, for screen readers. Leave out if it is decoration. */
  title?: string;
  className?: string;
};

const W = 800;
const H = 300;
const MID = H / 2;
const AMP = 88;
const FIRST_PEAK = 0.2;
const CYCLES = 2;
const TROUGH = FIRST_PEAK + 0.5 / CYCLES;

function levelAt(t: number) {
  return MID - AMP * Math.cos(2 * Math.PI * CYCLES * (t - FIRST_PEAK));
}

function curve(from: number, to: number) {
  const steps = Math.max(2, Math.round((to - from) * 96));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = from + ((to - from) * i) / steps;
    return `${i === 0 ? 'M' : 'L'}${(t * W).toFixed(1)} ${levelAt(t).toFixed(1)}`;
  }).join(' ');
}

const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

/** The site's mark: a repeating wave drawn in one line, with one accent stroke at the current point. */
export function IdeaMark({ firstLabel, secondLabel, nowLabel, now = 0.58, title, className }: IdeaMarkProps) {
  const at = Math.min(0.92, Math.max(0.08, now));
  const x = at * W;
  const y = levelAt(at);
  const area = `${curve(0, at)} L${x.toFixed(1)} ${H} L0 ${H} Z`;

  return (
    <div className={cn('relative w-full', className)}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        fill="none"
        role={title ? 'img' : undefined}
        aria-label={title}
        aria-hidden={title ? undefined : true}
      >
        <path d={area} className="fill-current" opacity={0.12} />
        <path d={curve(0, 1)} className="stroke-current" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
        <g className="text-mark">
          <line x1={x} x2={x} y1={0} y2={H} className="stroke-current" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
          <circle cx={x} cy={y} r={9} className="fill-current" />
        </g>
      </svg>
      {firstLabel ? (
        <span className="absolute top-0 -translate-x-1/2 text-sm text-muted" style={{ left: pct(FIRST_PEAK) }}>
          {firstLabel}
        </span>
      ) : null}
      {secondLabel ? (
        <span className="absolute bottom-0 -translate-x-1/2 text-sm text-muted" style={{ left: pct(TROUGH) }}>
          {secondLabel}
        </span>
      ) : null}
      {nowLabel ? (
        <span className="absolute top-0 pl-2 text-sm font-semibold text-mark-text" style={{ left: pct(at) }}>
          {nowLabel}
        </span>
      ) : null}
    </div>
  );
}
