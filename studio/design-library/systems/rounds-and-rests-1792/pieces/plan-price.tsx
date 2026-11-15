import { cn } from '@/kit';

/** A price: the figure in the condensed face, its period beside it. */
export function PlanPrice({
  price,
  per,
  className,
}: {
  price: string;
  per?: string;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-2', className)}>
      <span className="font-heading text-3xl font-normal tabular-nums text-ink">{price}</span>
      {per ? <span className="text-base text-muted">{per}</span> : null}
    </span>
  );
}
