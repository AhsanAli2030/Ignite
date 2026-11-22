import { cn } from '@/kit';

type Head = 'bud' | 'seed' | 'grass';

const QUIET: { height: number; lean: number; head: Head }[] = [
  { height: 72, lean: -6, head: 'seed' },
  { height: 88, lean: 5, head: 'grass' },
  { height: 60, lean: 7, head: 'bud' },
  { height: 94, lean: -4, head: 'bud' },
  { height: 66, lean: -8, head: 'grass' },
  { height: 82, lean: 6, head: 'seed' },
];

const STEP = 36;
const BASE = 124;

function stemPath(x: number, topY: number, lean: number) {
  const span = BASE - topY;
  return `M ${x} ${BASE} C ${x - lean * 0.5} ${BASE - span * 0.35}, ${x + lean * 1.2} ${BASE - span * 0.7}, ${x + lean} ${topY}`;
}

function QuietHead({ x, y, head }: { x: number; y: number; head: Head }) {
  if (head === 'bud') {
    return <ellipse cx={x} cy={y - 3} rx={2.6} ry={4} fill="currentColor" />;
  }
  if (head === 'seed') {
    return (
      <g fill="currentColor">
        <circle cx={x} cy={y - 3} r={1.7} />
        <circle cx={x - 4} cy={y + 1} r={1.4} />
        <circle cx={x + 4} cy={y + 2} r={1.4} />
      </g>
    );
  }
  return (
    <g fill="none" stroke="currentColor" strokeWidth={1.25} strokeLinecap="round" vectorEffect="non-scaling-stroke">
      <path d={`M ${x} ${y} l -4 -6`} vectorEffect="non-scaling-stroke" />
      <path d={`M ${x} ${y + 5} l 4 -6`} vectorEffect="non-scaling-stroke" />
      <path d={`M ${x} ${y + 10} l -4 -6`} vectorEffect="non-scaling-stroke" />
    </g>
  );
}

/**
 * A row of quiet marks, one of them drawn differently.
 * Size it with a width class: `w-20` as a stamp, `w-full` across a column.
 * `marks={1}` gives the single distinct mark alone.
 */
export function IdeaMark({
  marks = 7,
  bloom,
  onAccent = false,
  className,
}: {
  marks?: number;
  bloom?: number;
  onAccent?: boolean;
  className?: string;
}) {
  const count = Math.max(1, Math.min(15, Math.round(marks)));
  const flowering = Math.max(0, Math.min(count - 1, bloom ?? Math.floor((count * 3) / 5)));
  const width = count * STEP;

  return (
    <svg
      viewBox={`0 0 ${width} ${BASE + 2}`}
      aria-hidden="true"
      focusable="false"
      className={cn('block h-auto w-full', className)}
    >
      {Array.from({ length: count }, (_, i) => {
        const x = STEP / 2 + i * STEP;

        if (i === flowering) {
          const lean = 5;
          const topY = 24;
          const cx = x + lean;
          return (
            <g key={i} className={onAccent ? 'text-ink' : 'text-accent'}>
              <path
                d={stemPath(x, topY, lean)}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              <path d={`M ${x + 1} 88 q 9 -3 12 -11 q -10 1 -12 11 z`} fill="currentColor" />
              {Array.from({ length: 10 }, (_, p) => (
                <ellipse
                  key={p}
                  cx={cx}
                  cy={topY - 9 + (p % 2)}
                  rx={2.8}
                  ry={p % 2 === 0 ? 7.5 : 6.5}
                  fill="currentColor"
                  opacity={p % 2 === 0 ? 1 : 0.65}
                  transform={`rotate(${p * 36} ${cx} ${topY})`}
                />
              ))}
              <circle cx={cx} cy={topY} r={3} className="fill-surface" />
              <circle cx={cx} cy={topY} r={1.6} fill="currentColor" />
            </g>
          );
        }

        const quiet = QUIET[i % QUIET.length];
        const topY = BASE - quiet.height;
        return (
          <g key={i} className="text-muted">
            <path
              d={stemPath(x, topY, quiet.lean)}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.25}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            <QuietHead x={x + quiet.lean} y={topY} head={quiet.head} />
          </g>
        );
      })}
    </svg>
  );
}
