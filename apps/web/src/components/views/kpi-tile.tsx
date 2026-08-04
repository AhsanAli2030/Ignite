import { cn } from '@/lib/utils';

/** How a KPI's raw number is rendered. `money` values are integer cents, the
 *  same convention the generated `money` field type uses everywhere else. */
export type KpiFormat = 'count' | 'money';

function formatValue(value: number, format: KpiFormat): string {
  if (format === 'money') {
    return (value / 100).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
  }
  return value.toLocaleString();
}

/**
 * One number from `/summary`, sized to lead a dashboard row.
 *
 * Distinct from a `StatTiles` cell on purpose: that renders the full set of
 * workflow states at uniform weight, this is a single metric a view chose to
 * put first. `tabular-nums` so a row of tiles doesn't jitter as values change.
 */
export function KpiTile({
  label,
  value,
  format = 'count',
  hint,
  colorClass,
  loading = false,
}: {
  label: string;
  value: number | undefined;
  format?: KpiFormat;
  hint?: string;
  colorClass?: string;
  loading?: boolean;
}) {
  return (
    <div className="flex h-full flex-col justify-between rounded-lg border border-border bg-card p-4 shadow-[var(--shadow-sm)]">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      {loading ? (
        <div className="mt-2 h-8 w-20 animate-pulse rounded bg-muted" aria-hidden />
      ) : (
        <p className={cn('mt-1 text-3xl font-semibold tabular-nums', colorClass)}>
          {formatValue(value ?? 0, format)}
        </p>
      )}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
