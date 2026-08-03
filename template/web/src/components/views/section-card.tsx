import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The chrome every view block sits in: heading, optional description and
 * action slot, and — the reason this exists — ONE place that decides what
 * loading and empty look like.
 *
 * Before this, each generated block rendered its own `<h2>` and its own
 * ad-hoc "Nothing here yet.", so a dashboard could show three different
 * empty states at once and a loading table beside a loading card grid that
 * didn't resemble each other.
 */
export function SectionCard({
  title,
  description,
  actions,
  loading = false,
  empty = false,
  emptyMessage = 'Nothing here yet.',
  bare = false,
  className,
  children,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  loading?: boolean;
  empty?: boolean;
  emptyMessage?: string;
  /** Skip the card shell — for blocks that bring their own (a DataTable is
   *  already a bordered surface; nesting it in another reads as a double
   *  border). Heading and states still apply. */
  bare?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const hasHeader = !!title || !!description || !!actions;
  return (
    <section className={cn('flex min-w-0 flex-col gap-3', className)}>
      {hasHeader && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="truncate text-sm font-medium text-foreground">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
      )}

      <div
        className={cn(
          'min-w-0 flex-1',
          !bare && 'rounded-lg border border-border bg-card p-4 shadow-[var(--shadow-sm)]',
        )}
      >
        {loading ? (
          <Skeleton />
        ) : empty ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{emptyMessage}</p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

/** Three shimmer bars — enough to hold the block's height without pretending
 *  to know its shape. */
function Skeleton() {
  return (
    <div className="space-y-2 py-2" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="h-4 animate-pulse rounded bg-muted"
          style={{ width: `${100 - i * 18}%`, animationDelay: `${i * 90}ms` }}
        />
      ))}
    </div>
  );
}
