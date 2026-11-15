import type { ReactNode } from 'react';
import { cn } from '@/kit';

type Props = { children: ReactNode; className?: string };

/** A small fact (a time, a level) in sentence case. Only for real facts. */
export function FactPill({ children, className }: Props) {
  return (
    <span className={cn('inline-flex items-center gap-2 rounded-full border border-current/30 px-3 py-1 text-sm font-medium tabular-nums', className)}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-mark" />
      {children}
    </span>
  );
}
