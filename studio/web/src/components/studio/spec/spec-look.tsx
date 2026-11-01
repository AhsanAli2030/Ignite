'use client';

/**
 * The Spec page's Look tab: the look the look agent designs beside the data model — live while it works —
 * the direction it was drawn from, and a way to ask for another. Approving the spec approves the look,
 * and the build writes every page in it.
 */
import { Loader2, Shuffle } from 'lucide-react';
import { LookView } from '@/components/studio/look/look-view';
import { Dots } from '@/components/studio/primitives';
import type { SpecState } from '@/lib/studio/spec-state';

export function SpecLook({ state, appName, busy, asking, onAnother }: {
  state: SpecState; appName: string; busy: boolean; asking: boolean; onAnother: () => void;
}) {
  const look = state.look;
  const working = state.live && state.lanes.look.state === 'working';
  return (
    <section aria-labelledby="look-h" className="space-y-6 rounded-lg border border-border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl space-y-2.5">
          <h3 id="look-h" className="studio-display text-[1.375rem]">The look</h3>
          <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">
            Designed here, beside the data model, so the build starts on the pages at once. Approving the spec approves the look.
          </p>
          {look?.direction && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Design direction">
              {look.direction.split(' · ').map((d) => <li key={d} className="rounded-full border border-border px-2 py-0.5 text-[0.6875rem] text-muted-foreground">{d}</li>)}
            </ul>
          )}
        </div>
        <button type="button" onClick={onAnother} disabled={busy || asking} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong px-3.5 text-sm hover:bg-muted disabled:opacity-40">
          {asking ? <Loader2 className="size-3.5 motion-safe:animate-spin" /> : <Shuffle className="size-3.5" />} Try another look
        </button>
      </div>
      {look ? (
        <LookView
          look={look.design}
          appName={appName}
          caption={working ? 'Still refining' : 'Designed by the look agent'}
          note="To change it, ask below in your own words (“warmer colours”, “a rounder feel”), or try another look."
        />
      ) : working ? (
        <p className="flex items-center justify-center gap-2.5 rounded-lg border border-dashed border-border-strong py-16 text-sm text-muted-foreground">
          <Dots className="text-primary" /> {state.lanes.look.text ?? 'Choosing the look…'}
        </p>
      ) : (
        <p className="rounded-lg border border-dashed border-border-strong px-5 py-10 text-center text-sm leading-relaxed text-muted-foreground">
          This spec was written before Studio chose the look in the Spec stage, so the build will choose it. Try another look to design one now.
        </p>
      )}
    </section>
  );
}
