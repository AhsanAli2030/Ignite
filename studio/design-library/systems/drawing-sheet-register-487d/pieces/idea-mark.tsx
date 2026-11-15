import { cn } from '@/kit';

type Props = {
  /** Width and height in px. */
  size?: number;
  /** Bearing of the ray, in degrees. */
  bearing?: number;
  /** Optional short label set beside the mark, e.g. the sheet reference. */
  label?: string;
  className?: string;
};

/** The recurring drawn mark on every sheet. */
export function IdeaMark({ size = 44, bearing = 200, label, className }: Props) {
  const rad = ((bearing - 90) * Math.PI) / 180;
  const x1 = 50 + Math.cos(rad) * 12;
  const y1 = 56 + Math.sin(rad) * 12;
  const x2 = 50 + Math.cos(rad) * 42;
  const y2 = 56 + Math.sin(rad) * 42;
  return (
    <span className={cn('inline-flex max-w-full items-center gap-3 text-ink', className)}>
      <svg
        viewBox="0 0 100 106"
        width={size}
        height={size}
        aria-hidden="true"
        className="h-auto max-w-full shrink-0 overflow-visible"
      >
        <text x="50" y="10" textAnchor="middle" fontSize="11" fill="currentColor" className="font-body">
          N
        </text>
        <circle cx="50" cy="56" r="34" fill="none" stroke="currentColor" strokeWidth="1.25" />
        <line x1="50" y1="18" x2="50" y2="94" stroke="currentColor" strokeWidth="0.75" />
        <path d="M50 22 L58 62 L50 55 L42 62 Z" fill="currentColor" />
        <g className="text-mark">
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth="2.5" strokeLinecap="square" />
          <circle cx={x2} cy={y2} r="4.5" fill="currentColor" />
        </g>
      </svg>
      {label ? <span className="text-sm text-muted">{label}</span> : null}
    </span>
  );
}
