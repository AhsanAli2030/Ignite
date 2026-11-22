import { cn } from '@/kit';

type Props = {
  /** Number of dots on this stretch of path. */
  count?: number;
  /** End the path in an accent dot: the accent at the end of the path. */
  end?: boolean;
  className?: string;
};

export function PathDots({ count = 5, end = false, className }: Props) {
  const n = Math.max(1, Math.round(count));
  const step = 15;
  const h = n * step + (end ? 14 : 0);
  return (
    <svg
      width="10"
      height={h}
      viewBox={`0 0 10 ${h}`}
      aria-hidden
      className={cn('mx-auto block text-muted', className)}
    >
      {Array.from({ length: n }, (_, i) => (
        <circle key={i} cx="5" cy={1.5 + i * step} r="1.5" fill="currentColor" />
      ))}
      {end && <circle cx="5" cy={h - 5} r="4.5" className="fill-current text-mark" />}
    </svg>
  );
}
