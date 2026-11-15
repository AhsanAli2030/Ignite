import { cn } from '@/kit';

/** The recurring drawn mark. */
export function IdeaMark({
  size = 'sm',
  feet = false,
  className,
}: {
  size?: 'sm' | 'lg';
  feet?: boolean;
  className?: string;
}) {
  if (size === 'sm' && !feet) {
    return <span aria-hidden="true" className={cn('block h-2 w-24 bg-mark', className)} />;
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 320 96"
      preserveAspectRatio="xMidYMid meet"
      className={cn('block h-auto w-full max-w-full text-mark', size === 'sm' ? 'max-w-[10rem]' : '', className)}
    >
      <rect x="0" y="58" width="320" height="10" fill="currentColor" />
      {feet ? (
        <g fill="none" stroke="currentColor" strokeWidth="4">
          <ellipse cx="96" cy="44" rx="13" ry="30" transform="rotate(-20 96 44)" />
          <ellipse cx="212" cy="64" rx="13" ry="30" transform="rotate(-55 212 64)" />
        </g>
      ) : null}
    </svg>
  );
}
