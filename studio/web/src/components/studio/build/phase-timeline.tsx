'use client';

import { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { StoredJobEvent } from 'studio-shared';
import { cn } from '@/lib/utils';
import { GATES, size, type PhaseView } from './describe';

/** One event as a sentence: what Studio did, not a log line. */
function EventLine({ e }: { e: StoredJobEvent }) {
  switch (e.type) {
    case 'note':
      return <p className="text-[0.9375rem] leading-relaxed text-foreground/85">{e.text}</p>;
    case 'file':
      return (
        <p className="flex items-baseline justify-between gap-4 text-[0.9375rem] text-muted-foreground">
          <span className="min-w-0 truncate">Wrote <span className="studio-num text-[0.8125rem] text-foreground">{e.path}</span></span>
          <span className="studio-num shrink-0 text-[0.75rem] text-faint">{size(e.bytes)}</span>
        </p>
      );
    case 'gate': {
      const label = GATES.find((g) => g.key === e.gate)?.label ?? e.gate;
      return (
        <div className="text-[0.9375rem]">
          <p className={cn('flex items-baseline gap-2', e.ok ? 'text-foreground/85' : 'text-danger')}>
            {e.ok ? <Check className="size-3.5 shrink-0 translate-y-0.5 text-success" /> : <X className="size-3.5 shrink-0 translate-y-0.5" />}
            <span>
              {label} {e.ok ? 'passed' : 'failed'}
              <span className="studio-num ml-2 text-[0.75rem] text-muted-foreground">{e.errors} errors · {e.warnings} warnings</span>
            </span>
          </p>
          {e.detail && <p className={cn('mt-1 pl-5.5 text-meta leading-relaxed', e.ok ? 'text-muted-foreground' : 'text-danger/90')}>{e.detail}</p>}
        </div>
      );
    }
    case 'error':
      return <p className="text-[0.9375rem] leading-relaxed text-danger">{e.message}</p>;
    default:
      return null;
  }
}

function Marker({ state }: { state: PhaseView['state'] }) {
  if (state === 'done') return <span className="grid size-5 place-items-center rounded-full border border-success/40 bg-success-soft"><Check className="size-3 text-success" /></span>;
  if (state === 'failed') return <span className="grid size-5 place-items-center rounded-full border border-danger/40 bg-danger-soft"><X className="size-3 text-danger" /></span>;
  if (state === 'current') {
    return (
      <span className="relative grid size-5 place-items-center">
        <span className="absolute size-3 rounded-full bg-primary/30 motion-safe:animate-ping" />
        <span className="relative size-2 rounded-full bg-primary" />
      </span>
    );
  }
  return <span className="grid size-5 place-items-center"><span className="size-1.5 rounded-full bg-border-strong" /></span>;
}

const FOLD_AT = 6;

/** A finished phase with many events shows its first few and folds the rest. */
function PhaseEvents({ events, fold }: { events: StoredJobEvent[]; fold: boolean }) {
  const [open, setOpen] = useState(false);
  const folded = fold && !open && events.length > FOLD_AT;
  const shown = folded ? events.slice(0, FOLD_AT - 2) : events;
  return (
    <div className="mt-2.5 space-y-2 border-l border-border pl-4">
      {shown.map((e) => <div key={e.seq} className="studio-rise"><EventLine e={e} /></div>)}
      {folded && (
        <button type="button" onClick={() => setOpen(true)} className="text-meta text-muted-foreground underline decoration-border-strong underline-offset-4 hover:text-foreground">
          Show {events.length - shown.length} more
        </button>
      )}
    </div>
  );
}

export function PhaseTimeline({ phases, activity }: { phases: PhaseView[]; activity?: string | null }) {
  return (
    <ol aria-label="Build phases">
      {phases.map((p, i) => {
        const last = i === phases.length - 1;
        return (
          <li key={p.key} className="relative grid grid-cols-[1.25rem_1fr] gap-x-4" aria-current={p.state === 'current' ? 'step' : undefined}>
            {!last && <span aria-hidden className={cn('absolute top-6 bottom-0 left-[0.6rem] w-px', p.state === 'done' ? 'bg-success/35' : 'bg-border')} />}
            <div className="pt-0.5"><Marker state={p.state} /></div>
            <div className={cn('min-w-0 pb-7', last && 'pb-0')}>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className={cn('text-[1rem]', p.state === 'pending' ? 'text-faint' : p.state === 'failed' ? 'text-danger' : 'text-foreground')}>{p.label}</h3>
                {p.state === 'current' && <span className="studio-eyebrow text-primary">Now</span>}
              </div>
              {p.events.length > 0 && p.state !== 'pending' && <PhaseEvents events={p.events} fold={p.state === 'done'} />}
              {p.state === 'current' && activity && (
                <p className="mt-2 flex items-center gap-2 text-meta text-muted-foreground" aria-live="polite">
                  <span className="size-1.5 shrink-0 rounded-full bg-primary motion-safe:animate-pulse" aria-hidden />
                  {activity}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
