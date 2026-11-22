import { cn } from '@/kit';

/** An item's place in the drop, stamped like a box number: "03 / 06". */
export function LotNumber({
  number,
  of,
  label,
  className,
}: {
  number: number;
  of: number;
  label?: string;
  className?: string;
}) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <p className={cn('flex min-w-0 flex-col', className)}>
      {label ? <span className="text-sm text-muted">{label}</span> : null}
      <span className="font-heading text-title font-normal uppercase leading-none tabular-nums">
        <span className="text-mark">{pad(number)}</span>
        <span className="text-muted"> / {pad(of)}</span>
      </span>
    </p>
  );
}
