import { cn } from '@/kit';

/** The drawing's title block: a small bordered grid of what this sheet shows. */
export function TitleBlock({
  title,
  part,
  scale = '1:1',
  revision,
  sheet,
  rows = [],
  className,
}: {
  title: string;
  part?: string;
  scale?: string;
  revision?: string;
  sheet?: string;
  rows?: { label: string; value: string }[];
  className?: string;
}) {
  const cells = [
    part ? { label: 'Part', value: part } : null,
    scale ? { label: 'Scale', value: scale } : null,
    revision ? { label: 'Revision', value: revision } : null,
    sheet ? { label: 'Sheet', value: sheet } : null,
    ...rows,
  ].filter(Boolean) as { label: string; value: string }[];
  return (
    <dl className={cn('grid max-w-full grid-cols-2 border border-rule bg-surface text-sm text-ink', className)}>
      <div className="col-span-2 border-b border-rule px-3 py-2">
        <dt className="text-muted">Drawing</dt>
        <dd className="font-heading font-semibold tracking-tight">{title}</dd>
      </div>
      {cells.map((c, i) => (
        <div
          key={c.label}
          className={cn('min-w-0 border-rule px-3 py-2', i % 2 === 0 && 'border-r', i < cells.length - 2 && 'border-b')}
        >
          <dt className="text-muted">{c.label}</dt>
          <dd className="break-words tabular-nums">{c.value}</dd>
        </div>
      ))}
    </dl>
  );
}
