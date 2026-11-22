import { RollingNumber, cn } from '@/kit';

export function ShowdownFigure({
  side,
  name,
  value,
  unit,
  className,
}: {
  /** Which side of the spine: the classic sits left, the modern right. */
  side: 'classic' | 'modern';
  /** The item's name, set as a tracked label. */
  name: string;
  /** The figure as it is read, from the plan: "2,400", "650". */
  value: string;
  /** Optional unit under the figure. */
  unit?: string;
  className?: string;
}) {
  const classic = side === 'classic';
  return (
    <div className={cn('min-w-0', classic ? 'pr-4 text-right' : 'pl-4 text-left', className)}>
      <p className="break-words text-xs font-semibold uppercase tracking-[0.2em] text-muted">{name}</p>
      <p
        className={cn(
          'mt-3 font-heading font-normal tabular-nums leading-none text-[clamp(2.5rem,12vw,10rem)]',
          classic ? 'text-ink' : 'text-mark',
        )}
      >
        <RollingNumber value={value} />
      </p>
      {unit ? <p className="mt-2 text-lede text-muted">{unit}</p> : null}
    </div>
  );
}
