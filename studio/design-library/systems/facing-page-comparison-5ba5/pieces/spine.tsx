import { cn } from '@/kit';

/** The spine: first child of every positioned Section. Phones drop it; FacingPair draws the rule there instead. */
export function Spine({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('absolute inset-y-0 left-1/2 hidden w-0.5 -translate-x-1/2 bg-mark md:block', className)} />;
}

/** The short tail of spine under the sign-off line, running down into the footer. */
export function SpineTail({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('mx-auto hidden h-16 w-0.5 bg-mark md:block', className)} />;
}
