import { cn } from '@/kit';

type Row = { label: string; value: string };

type Props = {
  rows: Row[];
  className?: string;
};

/** The stamp in the corner of a drawing: label and value rows in a pencil box. Empty values are left out. */
export function TitleBlock({ rows, className }: Props) {
  const shown = rows.filter((r) => r.value);
  return (
    <dl className={cn('w-full max-w-sm border border-ink text-sm', className)}>
      {shown.map((r, i) => (
        <div
          key={r.label}
          className={cn('grid grid-cols-[7rem_1fr] gap-3 px-3 py-2', i > 0 && 'border-t border-rule')}
        >
          <dt className="text-muted">{r.label}</dt>
          <dd className="min-w-0 break-words text-ink tabular-nums">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}
