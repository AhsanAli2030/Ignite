'use client';

/**
 * The Spec page's Look tab: the look the look agent designs beside the data model — and, while it decides, the
 * direction it works from, what it is weighing, and the colours and fonts as it writes them — then the look
 * itself, and a way to ask for another. Approving the spec approves the look, and the build writes every page
 * in it.
 */
import { Loader2, Shuffle } from 'lucide-react';
import type { DesignTokens } from 'studio-shared';
import { LOOK, LookView } from '@/components/studio/look/look-view';
import { useGoogleFonts } from '@/components/studio/build/page-sketch';
import { Dots, Eyebrow } from '@/components/studio/primitives';
import type { SpecState } from '@/lib/studio/spec-state';
import { cn } from '@/lib/utils';

const FACET: Record<string, string> = { yours: 'In your words', character: 'Character', navigation: 'Navigation', colour: 'Colour', type: 'Type', shape: 'Shape', density: 'Density', signIn: 'Sign-in', dashboard: 'Dashboard', list: 'Lists', record: 'Records', form: 'Forms' };
const face = (family?: string) => (family ? `"${family}"` : undefined);

/** A colour still being chosen: a shimmer, until the look agent writes it. */
function DecidingSwatch({ name, hex, delay }: { name: string; hex?: string; delay: number }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="relative h-20 overflow-hidden rounded-md border border-border transition-[background-color] duration-700" style={{ background: hex ?? 'transparent' }} aria-hidden>
        {!hex && <div className="build-shimmer absolute inset-0" style={{ animationDelay: `${delay}ms` }} />}
      </div>
      <div className="mt-2 text-sm">{name}</div>
      <div className="studio-num text-[0.6875rem] uppercase text-muted-foreground">{hex ?? 'choosing…'}</div>
    </div>
  );
}

/** The look while the agent decides it: its direction, its reasoning, and what it has written so far. */
function Deciding({ state, draft, thinking, appName }: { state: SpecState; draft: DesignTokens | null; thinking: string | null; appName: string }) {
  useGoogleFonts([draft?.fonts.headingFamily, draft?.fonts.bodyFamily]);
  const c = draft?.colors ?? {};
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="space-y-6">
        <Eyebrow className="flex items-center gap-2"><Dots className="text-primary" /> Deciding the look</Eyebrow>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {LOOK.map(([k, name], i) => <DecidingSwatch key={k} name={name} hex={c[k]} delay={i * 180} />)}
        </div>
        <div className="grid gap-6 rounded-lg border border-border p-6 transition-colors duration-700 sm:grid-cols-2" style={{ background: c.background, color: c.foreground }}>
          {(['heading', 'body'] as const).map((k) => {
            const family = k === 'heading' ? draft?.fonts.headingFamily : draft?.fonts.bodyFamily;
            return (
              <div key={k}>
                <div className="studio-eyebrow" style={{ color: c.mutedForeground }}>{k === 'heading' ? 'Headings' : 'Body'} · {family ?? 'choosing…'}</div>
                {family ? (
                  <p className="spec-node-in mt-2 text-[2.25rem] leading-none" style={{ fontFamily: face(family) }}>{k === 'heading' ? appName || 'Aa Bb Qq' : 'Aa Bb Qq'}</p>
                ) : (
                  <div className="relative mt-3 h-8 w-3/4 overflow-hidden rounded bg-muted/60" aria-hidden><div className="build-shimmer absolute inset-0" /></div>
                )}
              </div>
            );
          })}
        </div>
        {state.previousLook && <p className="text-meta text-faint">The look you had stays until this one is set.</p>}
      </div>
      <aside className="space-y-2.5" aria-live="polite">
        <Eyebrow>What it is weighing</Eyebrow>
        {thinking ? (
          <p key={thinking.slice(0, 40)} className="spec-node-in text-[0.875rem] leading-relaxed text-muted-foreground">{thinking}</p>
        ) : (
          <p className="flex items-center gap-2 text-[0.875rem] text-muted-foreground"><Dots className="text-primary" /> Reading the brief and the direction…</p>
        )}
      </aside>
    </div>
  );
}

export function SpecLook({ state, appName, busy, asking, onAnother, draft, thinking, onDisk, source, shared }: {
  state: SpecState; appName: string; busy: boolean; asking: boolean; onAnother: () => void;
  /** The look as the agent writes it (live), and its reasoning. */
  draft: DesignTokens | null; thinking: string | null;
  /** The look on disk, for a run that never touched it (an edit). */
  onDisk: DesignTokens | null;
  /** On disk: where the design came from, and whether a finished build added it to the shared library. */
  source?: { kind: 'reused' | 'new'; text: string } | null;
  shared?: { saved: boolean; text: string } | null;
}) {
  const working = state.live && state.lanes.look.state === 'working';
  // a look set in this run is new; one from the snapshot is the spec's earlier look
  const fresh = !!state.touched.look;
  const look = (fresh || !working) ? state.look?.design ?? onDisk : null;
  const facets = state.direction?.facets ?? state.look?.direction.split(' · ').map((text) => ({ key: '', text })) ?? [];
  const origin = state.direction?.source ?? source;
  return (
    <section aria-labelledby="look-h" className="space-y-6 rounded-lg border border-border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-2.5">
          <h3 id="look-h" className="studio-display text-[1.375rem]">The look</h3>
          <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">
            Designed here, beside the data model, so the build starts on the pages at once. Approving the spec approves the look.
          </p>
          {origin && (
            <dl className="space-y-1.5 rounded-md border border-border px-3.5 py-2.5 text-[0.875rem] leading-relaxed">
              <div><dt className="text-[0.75rem] font-medium text-faint">Design</dt><dd className="text-foreground">{origin.text}</dd></div>
              <div><dt className="text-[0.75rem] font-medium text-faint">Shared library</dt><dd className="text-muted-foreground">{shared?.text ?? (origin.kind === 'reused' ? 'Not added again: it comes from the library.' : 'Decided when the build finishes.')}</dd></div>
            </dl>
          )}
          {state.look?.art && (
            <dl className="space-y-2.5 pt-1 text-[0.9375rem] leading-relaxed">
              <div><dt className="text-[0.75rem] font-medium text-faint">The idea</dt><dd className="text-foreground">{state.look.art.idea}</dd></div>
              <div><dt className="text-[0.75rem] font-medium text-faint">Design language</dt><dd className="text-muted-foreground">{state.look.art.language}</dd></div>
            </dl>
          )}
          {!!facets.length && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Design direction">
              {facets.map((f, i) => (
                <li key={`${f.key}-${i}`} className={cn('rounded-full border px-2 py-0.5 text-[0.6875rem]', f.key === 'yours' ? 'border-primary/40 text-foreground' : 'border-border text-muted-foreground')} title={f.text}>
                  {FACET[f.key] ? <span className="text-faint">{FACET[f.key]} · </span> : null}{f.text.length > 70 ? `${f.text.slice(0, 68)}…` : f.text}
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" onClick={onAnother} disabled={busy || asking} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong px-3.5 text-sm hover:bg-muted disabled:opacity-40">
          {asking ? <Loader2 className="size-3.5 motion-safe:animate-spin" /> : <Shuffle className="size-3.5" />} Try another look
        </button>
      </div>
      {look ? (
        <div className={cn(fresh && working && 'spec-node-in')}>
          <LookView
            look={look}
            appName={appName}
            caption={working ? 'Still refining' : origin?.kind === 'reused' ? 'Made from a saved design' : 'Designed by the look agent'}
            note="To change it, ask below in your own words (“warmer colours”, “a rounder feel”), or try another look."
          />
        </div>
      ) : working || (state.live && state.lanes.look.state === 'waiting') ? (
        <Deciding state={state} draft={draft} thinking={thinking} appName={appName} />
      ) : (
        <p className="rounded-lg border border-dashed border-border-strong px-5 py-10 text-center text-sm leading-relaxed text-muted-foreground">
          {state.lanes.look.state === 'failed' ? 'The look agent stopped before setting a look, so the build will choose it.' : 'This spec has no look yet, so the build will choose it.'} Try another look to design one now.
        </p>
      )}
    </section>
  );
}
