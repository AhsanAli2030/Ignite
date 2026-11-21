'use client';

/**
 * The demo data the generator made from the data model (no AI): rows per table, the first rows of
 * the one you pick, and the sign-ins the demo starts with.
 */
import { useMemo, useState } from 'react';
import { fieldInfo } from 'studio-shared';
import { CopyButton } from '@/components/studio/preview/copy';
import { Ghost } from '@/components/studio/primitives';
import { cn } from '@/lib/utils';
import type { SpecState } from '@/lib/studio/spec-state';

/** A seed value as a person reads it: money in units (it is stored in cents), relative dates in words. */
export function cell(v: unknown, type?: string) {
  if (v === null || v === undefined) return '—';
  if (type === 'money' && typeof v === 'number') return (v / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (typeof v === 'string') {
    const m = /^now(?:([+-])(\d+)d)?(?:@(\d{1,2}:\d{2}))?$/.exec(v);
    if (m) {
      const n = Number(m[2] ?? 0);
      const day = !n ? 'today' : m[1] === '-' ? (n === 1 ? 'yesterday' : `${n} days ago`) : n === 1 ? 'tomorrow' : `in ${n} days`;
      return m[3] ? `${day}, ${m[3]}` : day;
    }
    return v;
  }
  return String(v);
}

export function SeedView({ state, sample }: { state: SpecState; sample?: Record<string, Record<string, unknown>[]> }) {
  const tables = useMemo(() => Object.entries(state.seed?.counts ?? {}).sort((a, b) => b[1] - a[1]), [state.seed]);
  const max = Math.max(1, ...tables.map(([, n]) => n));
  const [pick, setPick] = useState<string | null>(null);
  const current = pick ?? tables[0]?.[0] ?? null;
  const rows = useMemo(() => (current ? sample?.[current] ?? [] : []), [current, sample]);
  const cols = useMemo(() => [...new Set(rows.flatMap((r) => Object.keys(r)))].slice(0, 8), [rows]);
  const types = useMemo(() => {
    const e = current ? state.entities[current] : undefined;
    return Object.fromEntries(Object.entries(e?.fields ?? {}).map(([k, f]) => [k, fieldInfo(k, f).type]));
  }, [current, state.entities]);

  if (!state.seed) {
    return (
      <div className="grid h-[420px] place-items-center rounded-lg border border-dashed border-border text-center text-sm text-muted-foreground">
        <p>The demo data is generated from the tables as soon as the schema agent finishes —<br />no AI, the same data every time.</p>
      </div>
    );
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)_17rem]">
      <ul className="space-y-1" aria-label="Tables">
        {tables.map(([t, n]) => (
          <li key={t}>
            <button type="button" onClick={() => setPick(t)} className={cn('w-full rounded-md px-2.5 py-1.5 text-left transition-colors', current === t ? 'bg-card-raised' : 'hover:bg-muted')}>
              <div className="flex items-baseline justify-between gap-2 text-sm"><span className="truncate text-foreground">{t}</span><span className="studio-num text-meta text-muted-foreground">{n}</span></div>
              <div className="mt-1 h-[3px] rounded-full bg-border"><div className="h-full rounded-full bg-primary/70 transition-[width] duration-500" style={{ width: `${(n / max) * 100}%` }} /></div>
            </button>
          </li>
        ))}
        {Object.entries(state.seed.skipped).map(([t, why]) => (
          <li key={t} className="px-2.5 py-1.5 text-meta text-faint" title={why}>{t} — not seeded</li>
        ))}
      </ul>

      <section className="min-w-0" aria-label={current ? `First rows of ${current}` : 'Rows'}>
        {!sample ? (
          <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Ghost key={i} className="h-8 w-full" />)}</div>
        ) : rows.length ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-[0.8125rem]">
              <thead className="bg-muted/50 text-muted-foreground"><tr>{cols.map((c) => <th key={c} className="studio-num px-3 py-2 font-normal whitespace-nowrap">{c}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">
                {rows.map((r, i) => (
                  <tr key={i} className="spec-row-in" style={{ animationDelay: `${i * 40}ms` }}>
                    {cols.map((c) => <td key={c} className={cn('max-w-[16rem] truncate px-3 py-2 whitespace-nowrap text-foreground/90', types[c] === 'money' && 'studio-num text-right')}>{cell(r[c], types[c])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No rows for this table.</p>
        )}
        <p className="mt-3 text-meta text-faint">{state.seed.rows} rows in {tables.length} tables · dates are relative to the day the app is seeded.</p>
      </section>

      <aside aria-label="Demo sign-ins">
        <div className="studio-eyebrow mb-2">Demo sign-ins</div>
        <ul className="divide-y divide-border border-y border-border">
          {state.seed.demo.map((u) => (
            <li key={u.email} className="py-2.5">
              <div className="text-meta text-muted-foreground">{u.firstName} {u.lastName} · {u.role.toLowerCase().replace(/_/g, ' ')}</div>
              <div className="flex items-center justify-between gap-2"><span className="studio-num truncate text-[0.8125rem]">{u.email}</span><CopyButton value={u.email} label={`Copy ${u.email}`} /></div>
              <div className="studio-num text-[0.8125rem] text-muted-foreground">{u.password}</div>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
