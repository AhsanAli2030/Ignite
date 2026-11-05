import { cn } from '@/kit';

/**
 * A horizon that curves gently, with a small sun resting above it.
 * Colour follows the surrounding text; add `text-accent` for a stronger mark on canvas.
 */
export function IdeaMark({
  size = 56,
  sun = true,
  className,
}: {
  size?: number;
  sun?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 30"
      fill="none"
      aria-hidden="true"
      focusable="false"
      style={{ width: size, maxWidth: '100%', height: 'auto' }}
      className={cn('block', className)}
    >
      <path
        d="M3,10 C15,28 49,28 61,10"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {sun ? <circle cx="32" cy="8" r="5" fill="currentColor" /> : null}
    </svg>
  );
}
