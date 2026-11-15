import { cn } from '@/kit';

/** A recurring drawn mark, as on a service sheet. */
export function IdeaMark({
  size = 40,
  angle = 18,
  label,
  className,
}: {
  size?: number;
  angle?: number;
  label?: string;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex max-w-full items-center gap-3 text-ink', className)}>
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        aria-hidden="true"
        className="h-auto max-w-full shrink-0"
        style={{ width: size, maxWidth: '100%' }}
      >
        <g className="text-muted" stroke="currentColor" strokeWidth="0.6" fill="none">
          <line x1="0" y1="24" x2="5" y2="24" />
          <line x1="43" y1="24" x2="48" y2="24" />
          <line x1="24" y1="0" x2="24" y2="5" />
          <line x1="24" y1="43" x2="24" y2="48" />
          <circle cx="24" cy="24" r="15" strokeDasharray="1.5 2" />
        </g>
        <circle cx="24" cy="24" r="19" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <g
          transform={`rotate(${angle} 24 24)`}
          className="text-mark"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="square"
        >
          <line x1="24" y1="14" x2="24" y2="34" />
          <line x1="14" y1="24" x2="34" y2="24" />
        </g>
      </svg>
      {label ? <span className="text-sm text-muted tabular-nums">{label}</span> : null}
    </span>
  );
}
