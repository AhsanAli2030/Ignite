import { cn } from '@/kit';

export function IdeaMark({ className, flip = false, trail = true }: { className?: string; flip?: boolean; trail?: boolean }) {
  return (
    <svg
      viewBox="0 0 160 100"
      aria-hidden="true"
      focusable="false"
      className={cn('block h-auto max-w-full', flip && '-scale-x-100', className)}
    >
      {trail && (
        <path
          d="M4 88 C 30 90, 40 60, 64 62 S 90 74, 100 56"
          fill="none"
          strokeWidth="3"
          strokeDasharray="2 7"
          strokeLinecap="round"
          className="stroke-mark"
        />
      )}
      <path d="M156 8 L62 52 L84 62 Z" className="fill-accent stroke-ink" strokeWidth="3" strokeLinejoin="round" />
      <path d="M156 8 L84 62 L80 90 Z" className="fill-surface stroke-ink" strokeWidth="3" strokeLinejoin="round" />
      <path d="M84 62 L62 52 L80 90 Z" className="fill-mark stroke-ink" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}