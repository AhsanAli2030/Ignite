import type { ReactNode } from 'react';
import { cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

type Props = { caption: string; view?: number | string; children: ReactNode; className?: string };

/** One view on the drawing sheet: a thin ink viewport, its balloon and its caption. */
export function SheetView({ caption, view, children, className }: Props) {
  return (
    <figure className={cn('relative', className)}>
      <div className="relative rounded-site border border-ink">{children}</div>
      <figcaption className="mt-3 flex items-center gap-3 text-sm text-muted">
        {view !== undefined && <IdeaMark number={view} size="sm" leader="none" />}
        <span>{caption}</span>
      </figcaption>
    </figure>
  );
}
