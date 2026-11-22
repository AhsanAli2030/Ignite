import { cn } from '@/kit';

/** A drafting dimension line in signal orange: end ticks, a hairline and the measurement in the middle. */
export function DimensionLine({ label, className }: { label: string; className?: string }) {
  return (
    <span className={cn('flex w-full max-w-full items-center', className)} role="img" aria-label={label}>
      <span aria-hidden="true" className="h-3 w-px shrink-0 bg-mark" />
      <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-mark" />
      <span className="shrink-0 px-2 text-sm tabular-nums text-mark-text">{label}</span>
      <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-mark" />
      <span aria-hidden="true" className="h-3 w-px shrink-0 bg-mark" />
    </span>
  );
}
