import { cn } from '@/kit';

type Props = {
  rows: { day: string; hours: string }[];
  className?: string;
};

/** Opening hours as a simple board: day left, times right. */
export function HoursBoard({ rows, className }: Props) {
  return (
    <dl className={cn('flex w-full flex-col gap-2', className)}>
      {rows.map((r) => (
        <div key={r.day} className="flex items-baseline justify-between gap-4">
          <dt className="font-semibold">{r.day}</dt>
          <dd className="text-right font-bold tabular-nums">{r.hours}</dd>
        </div>
      ))}
    </dl>
  );
}
