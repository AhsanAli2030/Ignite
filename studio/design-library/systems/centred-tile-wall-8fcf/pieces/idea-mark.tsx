import { cn } from '@/kit';

type Props = {
  label?: string;
  size?: 'sm' | 'lg';
  className?: string;
};

/** The recurring drawn mark, with an optional label. */
export function IdeaMark({ label, size = 'sm', className }: Props) {
  const lg = size === 'lg';
  return (
    <span className={cn('inline-flex max-w-full items-center', className)}>
      <svg
        viewBox="0 0 28 24"
        aria-hidden="true"
        fill="none"
        className={cn('shrink-0 text-mark', lg ? 'h-10 w-12' : 'h-5 w-6')}
      >
        <path
          d="M2 4c6-4 12 2 9 8s6 10 15 0"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      <span
        className={cn(
          'relative inline-flex min-w-0 items-center bg-accent font-heading font-semibold text-accent-ink',
          lg
            ? 'rounded-[14px] py-3 pl-12 pr-6 text-xl'
            : 'rounded-[10px] py-1 pl-7 pr-3 text-sm',
          !label && (lg ? 'h-14 w-24' : 'h-7 w-12')
        )}
        style={{ clipPath: 'polygon(14% 0, 100% 0, 100% 100%, 14% 100%, 0 50%)' }}
      >
        <span
          aria-hidden="true"
          className={cn(
            'absolute top-1/2 -translate-y-1/2 rounded-full bg-canvas',
            lg ? 'left-5 h-3 w-3' : 'left-3 h-2 w-2'
          )}
        />
        {label ? <span className="truncate">{label}</span> : null}
      </span>
    </span>
  );
}
