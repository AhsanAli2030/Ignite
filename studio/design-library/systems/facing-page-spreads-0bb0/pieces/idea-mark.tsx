import { cn } from '@/kit';

type Tone = 'ink' | 'muted' | 'accent' | 'mark';

const TONE: Record<Tone, string> = {
  ink: 'text-ink',
  muted: 'text-muted',
  accent: 'text-accent',
  mark: 'text-mark',
};

function markPath(): string {
  const r = 50;
  const side = 80;
  const arc = Math.PI * r;
  const bottom = 100;
  const total = side + arc + side + bottom;
  const n = 120;
  const tooth = 3.2;
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const d = (i / n) * total;
    let x = 0;
    let y = 0;
    let nx = 0;
    let ny = 0;
    if (d < side) {
      x = 0; y = 130 - d; nx = 1; ny = 0;
    } else if (d < side + arc) {
      const a = Math.PI - (d - side) / r;
      x = 50 + r * Math.cos(a);
      y = 50 - r * Math.sin(a);
      nx = -Math.cos(a); ny = Math.sin(a);
    } else if (d < side + arc + side) {
      x = 100; y = 50 + (d - side - arc); nx = -1; ny = 0;
    } else {
      x = 100 - (d - side - arc - side); y = 130; nx = 0; ny = -1;
    }
    const o = i % 2 === 0 ? 0 : tooth;
    pts.push(`${(x + nx * o).toFixed(2)},${(y + ny * o).toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}

const PATH = markPath();

/** The recurring drawn mark: an arch, cut with a notched edge. */
export function IdeaMark({
  tone = 'accent',
  sheen = true,
  label,
  className,
}: {
  tone?: Tone;
  sheen?: boolean;
  label?: string;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex flex-col items-center gap-3', className)}>
      <svg
        viewBox="-2 -2 104 134"
        className={cn('block h-auto w-full max-w-full', TONE[tone])}
        role={label ? 'img' : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
      >
        <path d={PATH} fill="currentColor" />
        {sheen ? (
          <g fill="none" stroke="currentColor" strokeLinecap="round" className="text-canvas">
            <path d="M22 118 C 20 80, 26 48, 44 28" strokeWidth="2.2" strokeOpacity="0.28" />
            <path d="M32 120 C 31 88, 36 62, 52 44" strokeWidth="1.4" strokeOpacity="0.18" />
          </g>
        ) : null}
      </svg>
      {label ? <span className="text-sm text-muted">{label}</span> : null}
    </span>
  );
}
