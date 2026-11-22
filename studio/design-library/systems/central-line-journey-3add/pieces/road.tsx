import type { ReactNode } from 'react';
import { cn } from '@/kit';

/**
 * The dashed road. First child of every Section and of the footer; its parent must be
 * `relative isolate`. A Section with the same tone directly below continues it unbroken.
 */
export function Road({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('absolute inset-y-0 left-1/2 -z-10 -translate-x-1/2 border-l-4 border-dashed border-rule', className)}
    />
  );
}

/**
 * Where the road stops: the last thing in a page's last section, which uses `pb-0`.
 * The dashes run down to the dot and no further; the closing sentence and button are its children.
 */
export function RoadEnd({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <div className={cn('mt-24 flex w-full flex-col items-center bg-canvas pb-20 text-center md:mt-40 md:pb-32', className)}>
      <span aria-hidden="true" className="size-3 rounded-full bg-accent" />
      <div className="mt-8 flex flex-col items-center gap-8 px-4">{children}</div>
    </div>
  );
}
