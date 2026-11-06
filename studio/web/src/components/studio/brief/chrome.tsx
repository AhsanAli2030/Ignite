'use client';

/** What lint found in a brief, as a panel: a website's brief page (site/brief.tsx) still uses it. */
import { useState } from 'react';
import type { LintItem } from 'studio-shared';
import { cn } from '@/lib/utils';
import { Eyebrow } from '../primitives';

export function LintPanel({ items }: { items: LintItem[] }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const blocking = items.filter((i) => i.level === 'blocking');
  const advisory = items.filter((i) => i.level === 'advisory');
  const shownAdvisory = all ? advisory : advisory.slice(0, Math.max(0, 4 - blocking.length));
  return (
    <section aria-label="Before you approve" className="rounded-lg border border-border bg-card px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Eyebrow>Before you approve</Eyebrow>
        <span className="text-meta text-muted-foreground max-sm:basis-full">
          {blocking.length ? <span className="text-danger">{blocking.length} blocking</span> : 'Nothing blocking'}
          {advisory.length > 0 && <> · {advisory.length} to consider</>}
        </span>
      </div>
      <ul className="mt-3 space-y-2">
        {[...blocking, ...shownAdvisory].map((i, n) => (
          <li key={n} className="grid grid-cols-[0.75rem_1fr] items-baseline gap-x-2 gap-y-0.5 text-sm sm:grid-cols-[0.75rem_8rem_1fr]">
            <span className={cn('size-1.5 translate-y-[-1px] rounded-full', i.level === 'blocking' ? 'bg-danger' : 'bg-faint')} aria-label={i.level} />
            <span className="studio-eyebrow truncate">{i.section}</span>
            <span className={cn('col-start-2 sm:col-start-3', i.level === 'blocking' ? 'text-foreground' : 'text-muted-foreground')}>{i.message}</span>
          </li>
        ))}
      </ul>
      {advisory.length > shownAdvisory.length && (
        <button type="button" onClick={() => setAll(true)} className="mt-3 text-meta text-foreground underline decoration-border-strong underline-offset-4">Show all {advisory.length}</button>
      )}
    </section>
  );
}
