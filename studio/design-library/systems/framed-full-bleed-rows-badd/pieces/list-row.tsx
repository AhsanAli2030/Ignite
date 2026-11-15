import type { ReactNode } from 'react';
import { cn } from '@/kit';

export function ListRow({
  name,
  note,
  price,
  today = false,
  className,
}: {
  name: string;
  note?: string;
  price?: ReactNode;
  today?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-6 py-5',
        today && 'rounded-site bg-accent px-4 text-accent-ink',
        className,
      )}
    >
      <div className="min-w-0">
        <p className="text-lede font-heading">{name}</p>
        {note ? <p className={cn('mt-1', today ? 'text-accent-ink' : 'text-muted')}>{note}</p> : null}
      </div>
      {price ? <p className="shrink-0 text-lede tabular-nums">{price}</p> : null}
    </div>
  );
}
