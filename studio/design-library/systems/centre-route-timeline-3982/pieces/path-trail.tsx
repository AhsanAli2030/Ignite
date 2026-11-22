import type { ReactNode } from 'react';
import { cn } from '@/kit';

type Props = {
  children: ReactNode;
  className?: string;
};

/** The dotted path down the centre; PathStage entries hang from it. */
export function PathTrail({ children, className }: Props) {
  return (
    <div className={cn('relative', className)}>
      <svg
        aria-hidden
        className="absolute left-1/2 top-0 hidden h-full w-[4px] -translate-x-1/2 text-muted md:block"
        preserveAspectRatio="none"
      >
        <line
          x1="2"
          y1="0"
          x2="2"
          y2="100%"
          stroke="currentColor"
          strokeWidth="2"
          strokeDasharray="2 10"
          strokeLinecap="round"
        />
      </svg>
      <div className="relative space-y-16 md:space-y-20">{children}</div>
    </div>
  );
}
