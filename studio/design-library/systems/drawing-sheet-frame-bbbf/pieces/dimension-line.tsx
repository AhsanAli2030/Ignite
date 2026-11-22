import { cn } from '@/kit';

type Props = { value: string; label?: string; className?: string };

/** A drawing's dimension line in the accent colour, with its measurement in the middle. */
export function DimensionLine({ value, label, className }: Props) {
  return (
    <div className={cn('w-full', className)}>
      <div className="flex items-center text-mark" aria-hidden="true">
        <span className="block h-4 w-px bg-mark" />
        <span className="block h-0 w-0 border-y-[4px] border-r-[7px] border-y-transparent border-r-current" />
        <span className="block h-px flex-1 bg-mark" />
        <span className="px-3 font-heading text-lg font-semibold tabular-nums text-mark-text">{value}</span>
        <span className="block h-px flex-1 bg-mark" />
        <span className="block h-0 w-0 border-y-[4px] border-l-[7px] border-y-transparent border-l-current" />
        <span className="block h-4 w-px bg-mark" />
      </div>
      <span className="sr-only">{value}</span>
      {label && <p className="mt-2 text-sm text-muted">{label}</p>}
    </div>
  );
}
