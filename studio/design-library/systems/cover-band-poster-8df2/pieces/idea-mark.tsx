import { cn } from '@/kit';

/** Two overlapping circles with a filled lens where they meet. */
export function IdeaMark({ className, label, strokeWidth = 2.5 }: { className?: string; label?: string; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={cn('block h-auto w-12 max-w-full', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path className="text-mark" fill="currentColor" d="M50 22.5 A30 30 0 0 1 50 77.5 A30 30 0 0 1 50 22.5 Z" />
      <g className="text-ink" fill="none" stroke="currentColor" strokeWidth={strokeWidth} vectorEffect="non-scaling-stroke">
        <circle cx="38" cy="50" r="30" vectorEffect="non-scaling-stroke" />
        <circle cx="62" cy="50" r="30" vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}
