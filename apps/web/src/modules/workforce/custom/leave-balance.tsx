'use client';

/**
 * [owned] Bespoke component for the "workforce" module, mounted by a
 * `custom` view block. Scaffolded once — never regenerated — so the body
 * is yours (or an LLM's) to write. Compose the module's GENERATED pieces
 * (../workforce.hooks, ../workforce.schema, ../*.machine) rather than
 * fetching by hand, and never edit a [gen] file from here.
 *
 * This one is the hybrid seam's worked example: a leave-days budget the JSON
 * vocabulary can't express (arithmetic across rows, a policy constant),
 * built entirely on the generated list hook + machine states.
 */
import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { useLeaveRequestList } from '../workforce.hooks';

/** Annual allowance, in days. A real deployment would read this from a
 *  policy table; the point here is that bespoke rules live in owned code. */
const ANNUAL_ALLOWANCE_DAYS = 25;

function days(startDate: Date | string, endDate: Date | string): number {
  const start = new Date(startDate).getTime();
  const end = new Date(endDate).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 0;
  return Math.round((end - start) / 86_400_000) + 1; // inclusive
}

export function LeaveBalance() {
  // `own: 1` is the generated server-side scope — the caller's rows only.
  const { data, isLoading } = useLeaveRequestList({ limit: 100, own: 1 });

  const { taken, pending } = useMemo(() => {
    const rows = data?.data ?? [];
    return {
      taken: rows
        .filter((r) => r.state === 'APPROVED')
        .reduce((sum, r) => sum + days(r.startDate, r.endDate), 0),
      pending: rows
        .filter((r) => r.state === 'SUBMITTED')
        .reduce((sum, r) => sum + days(r.startDate, r.endDate), 0),
    };
  }, [data]);

  const remaining = ANNUAL_ALLOWANCE_DAYS - taken;
  const usedPct = Math.min(100, Math.round((taken / ANNUAL_ALLOWANCE_DAYS) * 100));

  return (
    <div className="rounded-lg border border-border bg-card p-4 shadow-[var(--shadow-sm)]">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-muted-foreground">Remaining this year</p>
        <p className="text-2xl font-semibold tabular-nums text-foreground">
          {isLoading ? '—' : remaining}
          <span className="ml-1 text-sm font-normal text-muted-foreground">/ {ANNUAL_ALLOWANCE_DAYS} days</span>
        </p>
      </div>

      <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
        <div
          className={cn('h-full rounded-full transition-all', remaining < 5 ? 'bg-danger' : 'bg-primary')}
          style={{ width: `${usedPct}%` }}
        />
      </div>

      <dl className="mt-3 flex gap-6 text-sm">
        <div className="flex items-baseline gap-1.5">
          <dt className="text-muted-foreground">Taken</dt>
          <dd className="font-medium tabular-nums text-foreground">{taken}</dd>
        </div>
        <div className="flex items-baseline gap-1.5">
          <dt className="text-muted-foreground">Awaiting approval</dt>
          <dd className="font-medium tabular-nums text-foreground">{pending}</dd>
        </div>
      </dl>
    </div>
  );
}
