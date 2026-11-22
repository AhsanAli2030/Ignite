import { CountUp, cn } from '@/kit';

type Props = {
  /** The figure as it is read: "a figure", "a unit". */
  value: string;
  /** One plain line under it. */
  line: string;
  className?: string;
};

export function FactRow({ value, line, className }: Props) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <p className="font-heading text-display font-bold leading-[0.9] tracking-tight tabular-nums text-ink">
        <CountUp value={value} />
      </p>
      <p className="max-w-xl text-lede text-muted">{line}</p>
    </div>
  );
}
