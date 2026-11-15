import { cn } from '@/kit';

type Props = {
  /** Values along the path, left to right. */
  values?: number[];
  /** Index of the value where the accent mark sits; defaults to the highest. */
  accent?: number;
  /** How many layers, 1 to 3: the far ones paler. */
  layers?: number;
  /** Describes the profile for screen readers; without it the drawing is decoration. */
  title?: string;
  className?: string;
};

const DEFAULT = [420, 640, 910, 1155, 980, 1309, 1080, 760, 540];
const W = 1200;
const H = 320;

function path(hs: number[], amp: number, base: number, min: number, max: number) {
  const n = hs.length;
  const pts = hs.map((h, i) => [
    (i / (n - 1)) * W,
    H - base - ((h - min) / Math.max(1, max - min)) * amp,
  ]);
  let d = `M0 ${H} L${pts[0][0]} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    d += ` Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`;
  }
  const last = pts[n - 1];
  d += ` L${last[0]} ${last[1].toFixed(1)} L${W} ${H} Z`;
  return { d, pts };
}

export function IdeaMark({ values = DEFAULT, accent, layers = 3, title, className }: Props) {
  const hs = values.length >= 2 ? values : DEFAULT;
  const max = Math.max(...hs);
  const min = Math.min(...hs) * 0.6;
  const count = Math.min(3, Math.max(1, Math.round(layers)));
  const far = [...hs.slice(2), ...hs.slice(0, 2)].map((h) => h * 0.92);
  const mid = [...hs.slice(hs.length - 2), ...hs.slice(0, hs.length - 2)].map((h) => h * 0.96);
  const front = path(hs, 190, 20, min, max);
  const e = accent ?? hs.indexOf(max);
  const [ex, ey] = front.pts[Math.min(Math.max(0, e), hs.length - 1)];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={cn('block h-auto w-full', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {count >= 3 && <path d={path(far, 150, 130, min, max).d} className="fill-current text-muted opacity-30" />}
      {count >= 2 && <path d={path(mid, 170, 75, min, max).d} className="fill-current text-ink opacity-50" />}
      <path d={front.d} className="fill-current text-ink" />
      <circle cx={ex} cy={ey - 14} r={22} className="fill-current text-mark opacity-25" />
      <circle cx={ex} cy={ey - 14} r={7} className="fill-current text-mark" />
    </svg>
  );
}
