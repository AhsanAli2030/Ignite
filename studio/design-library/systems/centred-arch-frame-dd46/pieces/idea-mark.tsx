import { cn } from '@/kit';

/** The site's drawn mark, set between sections and as a crown. */
export function IdeaMark({ size = 'sm', className }: { size?: 'sm' | 'lg'; className?: string }) {
  return (
    <svg
      viewBox="0 0 120 48"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.2}
      strokeLinecap="round"
      className={cn('mx-auto block h-auto text-mark', size === 'lg' ? 'w-40 md:w-48' : 'w-24', className)}
    >
      <path d="M44 46 V24 a16 16 0 0 1 32 0 V46" />
      <path d="M50 46 V25 a10 10 0 0 1 20 0 V46" />
      <path d="M60 36 c-5 -5 -5 -11 0 -16 c5 5 5 11 0 16 z" fill="currentColor" stroke="none" />
      <circle cx="60" cy="4" r="1.6" fill="currentColor" stroke="none" />
      <path d="M4 34 H38 M82 34 H116" />
      <path d="M30 34 c-6 0 -9 -6 -5 -9 c4 -3 9 1 7 5" />
      <path d="M90 34 c6 0 9 -6 5 -9 c-4 -3 -9 1 -7 5" />
      <circle cx="12" cy="40" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="20" cy="40" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="100" cy="40" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="108" cy="40" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}
