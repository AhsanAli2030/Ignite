import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface QueueItem {
  id: string;
  title: string;
  badge?: { label: string; className?: string };
  /** Inline secondary facts. Kept short — this is a scanning surface. */
  meta?: { label: string; value: ReactNode }[];
  /** The row's workflow transitions. Generated code passes the module's own
   *  `<Wf>Actions`, so a queue never grows a second transition menu. */
  actions?: ReactNode;
}

/**
 * A dense, ACTIONABLE list — the block that makes an operational view feel
 * operational.
 *
 * The card grid it sits beside is for browsing; this is for working a
 * backlog: one row per record, the facts you triage on inline, and the
 * legal transitions right there. Its whole reason to exist is that staff
 * shouldn't have to leave a "waiting room" view and find the row again in a
 * table to check someone in.
 */
export function QueueList({ items, emptyMessage = 'Nothing waiting.' }: { items: QueueItem[]; emptyMessage?: string }) {
  if (items.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">{emptyMessage}</p>;
  }

  return (
    <ul className="divide-y divide-border">
      {items.map((item) => (
        <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-medium text-foreground">{item.title}</span>
              {item.badge && (
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em]',
                    item.badge.className ?? 'bg-muted text-muted-foreground',
                  )}
                >
                  {item.badge.label}
                </span>
              )}
            </div>
            {item.meta && item.meta.length > 0 && (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {item.meta.map((m, i) => (
                  <span key={m.label}>
                    {i > 0 && <span className="mx-1.5 opacity-50">·</span>}
                    <span className="opacity-70">{m.label}:</span> {m.value}
                  </span>
                ))}
              </p>
            )}
          </div>
          {item.actions && <div className="shrink-0">{item.actions}</div>}
        </li>
      ))}
    </ul>
  );
}
