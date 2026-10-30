'use client';

import { Check, X } from 'lucide-react';
import type { GateKey } from 'studio-shared';
import { cn } from '@/lib/utils';
import { Eyebrow } from '../primitives';
import { GATES, type Of } from './describe';

/** The five gates a build must pass, each pending, passed or failed. */
export function GateList({ gates, running }: { gates: Map<GateKey, Of<'gate'>>; running: boolean }) {
  const passed = GATES.filter((g) => gates.get(g.key)?.ok).length;
  return (
    <section aria-labelledby="gates-h">
      <div className="mb-2 flex items-baseline justify-between">
        <Eyebrow><span id="gates-h">Gates</span></Eyebrow>
        <span className="studio-num text-meta text-muted-foreground">{passed}/{GATES.length}</span>
      </div>
      <ul className="divide-y divide-border border-y border-border">
        {GATES.map((g) => {
          const e = gates.get(g.key);
          return (
            <li key={g.key} className="py-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2.5 text-sm">
                  {!e ? <span className={cn('size-1.5 rounded-full bg-border-strong', running && 'motion-safe:animate-pulse')} />
                    : e.ok ? <Check className="size-3.5 text-success" /> : <X className="size-3.5 text-danger" />}
                  <span className={cn(!e && 'text-muted-foreground', e && !e.ok && 'text-danger')}>{g.label}</span>
                </span>
                <span className="studio-num text-[0.75rem] text-muted-foreground">
                  {e ? <><span className={cn(e.errors > 0 && 'text-danger')}>{e.errors}</span> err · {e.warnings} warn</> : 'pending'}
                </span>
              </div>
              {e && !e.ok && e.detail && <p className="mt-1.5 pl-6 text-meta leading-relaxed text-danger/90">{e.detail}</p>}
              {e?.ok && e.detail && <p className="mt-1 pl-6 text-meta text-muted-foreground">{e.detail}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
