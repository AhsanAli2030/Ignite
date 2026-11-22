import { cn } from '@/kit';

const GROOVES = [94, 83, 72, 61, 50, 39];

/**
 * The recurring mark: concentric rings with part of the circle
 * cut away. Grooves take the current text colour; the centre spot is the mark.
 * Rotate it with className (`rotate-45`), size it with className (`w-full`, `w-16`).
 */
export function IdeaMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 200 200"
      fill="none"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn('block aspect-square h-auto w-full', className)}
    >
      {GROOVES.map((r) => (
        <circle
          key={r}
          cx="100"
          cy="100"
          r={r}
          stroke="currentColor"
          strokeWidth="6"
          pathLength={100}
          strokeDasharray="80 20"
        />
      ))}
      <g className="text-mark">
        <circle cx="100" cy="100" r="25" fill="currentColor" />
      </g>
      <circle cx="100" cy="100" r="5" fill="currentColor" />
    </svg>
  );
}
