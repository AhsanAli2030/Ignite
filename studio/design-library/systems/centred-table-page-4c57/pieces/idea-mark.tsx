import { cn } from '@/kit';

const LABELS = ['1', '2', '4', '8', '15', '30', '60', '125', '250', '500', '1000'];

type Props = {
  mark?: string;
  size?: number;
  label?: string;
  className?: string;
};

function polar(r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: 100 + r * Math.cos(a), y: 100 + r * Math.sin(a) };
}

export function IdeaMark({ mark, size = 96, label, className }: Props) {
  const marks = Array.from({ length: 31 }, (_, i) => 180 + i * 6);
  const labels = LABELS.map((s, i) => ({ s, deg: 12 + i * (156 / (LABELS.length - 1)) }));
  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('mx-auto block h-auto max-w-full text-mark', className)}
    >
      <circle cx="100" cy="100" r="92" fill="none" stroke="currentColor" strokeWidth="1.25" />
      <circle cx="100" cy="100" r="64" fill="none" stroke="currentColor" strokeWidth="0.75" opacity="0.6" />
      <line x1="100" y1="6" x2="100" y2="22" stroke="currentColor" strokeWidth="1.25" />
      <line x1="100" y1="178" x2="100" y2="194" stroke="currentColor" strokeWidth="1.25" />
      {marks.map((d) => {
        const major = (d - 180) % 30 === 0;
        const a = polar(88, d);
        const b = polar(major ? 76 : 82, d);
        return <line key={d} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="currentColor" strokeWidth={major ? 1.5 : 0.75} />;
      })}
      {labels.map(({ s, deg }) => {
        const p = polar(77, deg);
        const t = polar(88, deg);
        const u = polar(84, deg);
        return (
          <g key={s}>
            <line x1={t.x} y1={t.y} x2={u.x} y2={u.y} stroke="currentColor" strokeWidth="1" />
            <text
              x={p.x}
              y={p.y}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="currentColor"
              className="font-mono"
              fontSize="7"
            >
              {s}
            </text>
          </g>
        );
      })}
      {mark ? (
        <text
          x="100"
          y="100"
          textAnchor="middle"
          dominantBaseline="middle"
          fill="currentColor"
          className="font-mono"
          fontSize="13"
          letterSpacing="1"
        >
          {mark}
        </text>
      ) : (
        <circle cx="100" cy="100" r="2.5" fill="currentColor" />
      )}
    </svg>
  );
}
