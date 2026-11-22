import { cn } from '@/kit';

type ReadingsLineProps = {
  /** Exact readings, e.g. ["Reading 14", "Reading 07:42", "12 units"]. */
  readings: string[];
  className?: string;
};

export function ReadingsLine({ readings, className }: ReadingsLineProps) {
  return (
    <p className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted tabular-nums', className)}>
      {readings.map((r, i) => (
        <span key={r} className="flex items-center gap-3">
          {i > 0 ? <span aria-hidden="true" className="size-1.5 rounded-full bg-mark" /> : null}
          <span>{r}</span>
        </span>
      ))}
    </p>
  );
}
