'use client';

/**
 * Where the interview ends: what Studio will build, in a few numbers, the look if it is already made, and Approve —
 * right in the conversation. The Brief opens beside it only if the person wants to read it all.
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, Loader2 } from 'lucide-react';
import { approveState } from '@/components/studio/brief/chrome';
import { useGoogleFonts } from '@/components/studio/build/page-sketch';
import { Dots, Ghost } from '@/components/studio/primitives';
import { useBrief, useJobs } from '@/lib/studio/api';
import { demoStateOf, lookStateOf } from '@/lib/studio/brief-prep';
import { compileSkeleton } from '@/lib/studio/skeleton';
import { useReducedMotion } from '@/lib/studio/theater/use-reduced-motion';
import { useApproveAndBuild } from '@/lib/studio/use-approve-and-build';
import { cn } from '@/lib/utils';

/** A number that counts up to its value once, as the card arrives. */
function CountUp({ to, delay = 0 }: { to: number; delay?: number }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced || to <= 1) { el.textContent = String(to); return; }
    let frame = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / 750));
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, delay, reduced]);
  return <span ref={ref}>{reduced ? to : 0}</span>;
}

const SWATCH_KEYS = ['background', 'card', 'primary', 'accent', 'foreground', 'border'];

export function BuildCard({ slug, decided, onOpenBrief }: { slug: string; decided: string[]; onOpenBrief: () => void }) {
  const { data: view } = useBrief(slug);
  const { data: jobs } = useJobs(slug);
  const approve = useApproveAndBuild(slug);
  const [open, setOpen] = useState(false);
  const b = view?.data;
  const compiled = useMemo(() => (b ? compileSkeleton(b) : null), [b]);
  const look = b ? lookStateOf(b, jobs) : null;
  useGoogleFonts([look?.kind === 'ready' ? look.tokens.fonts.headingFamily : undefined]);
  if (!view || !b || !look) return <Ghost className="h-56 w-full max-w-2xl" />;

  const state = approveState(view, true, jobs);
  const demo = demoStateOf(b);
  const tables = compiled?.ok ? compiled.entities.length : b.records.length;
  const flows = compiled?.ok ? compiled.workflows.filter((w) => w.kind === 'stateMachine').length : b.lifecycles.length;
  const facts: [number, string][] = [
    [b.roles.length, b.roles.length === 1 ? 'kind of user' : 'kinds of user'],
    [tables, tables === 1 ? 'table' : 'tables'],
    [flows, flows === 1 ? 'workflow' : 'workflows'],
    [b.screens.length, b.screens.length === 1 ? 'screen described' : 'screens described'],
    ...(demo.ready && demo.rows ? [[demo.rows, 'demo rows'] as [number, string]] : []),
  ];
  const oneRun = b.skeleton === 1;
  const heading = look.kind === 'ready' ? look.tokens.fonts.headingFamily : undefined;

  return (
    <section aria-label="Ready to build" className="studio-rise overflow-hidden rounded-2xl border border-border-strong bg-card shadow-[var(--shadow-md)]">
      <div className="space-y-4 px-6 pt-6 pb-5 sm:px-7">
        <div className="min-w-0 max-w-2xl space-y-2">
          <p className="text-[0.8125rem] text-muted-foreground">{state.kind === 'approved' ? 'Approved' : 'Ready to build'}</p>
          <h3 className="text-[2.125rem] leading-[1.05] text-foreground text-pretty" style={{ fontFamily: heading ? `"${heading}"` : 'var(--font-serif)' }}>{b.app.name}</h3>
          {b.app.oneLiner && <p className="line-clamp-2 text-[0.9375rem] leading-relaxed text-muted-foreground">{b.app.oneLiner}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3" aria-label="The look">
          {look.kind === 'ready' ? (
            <>
              <div className="flex gap-1">
                {SWATCH_KEYS.filter((k) => look.tokens.colors[k]).map((k, i) => (
                  <span key={k} className="world-pop size-6 rounded-md border border-border shadow-[var(--shadow-sm)]" style={{ background: look.tokens.colors[k], animationDelay: `${300 + i * 70}ms` }} title={look.tokens.colors[k]} />
                ))}
              </div>
              <p className="text-[0.8125rem] text-muted-foreground">{[look.tokens.fonts.headingFamily, look.tokens.fonts.bodyFamily].filter(Boolean).join(' · ') || 'The look'}</p>
            </>
          ) : look.kind === 'preparing' ? (
            <>
              <div className="flex gap-1" aria-hidden>{SWATCH_KEYS.map((k, i) => <span key={k} className="size-6 rounded-md bg-muted motion-safe:animate-pulse" style={{ animationDelay: `${i * 120}ms` }} />)}</div>
              <p className="flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground"><Dots className="text-primary" /> Designing the look</p>
            </>
          ) : (
            <p className="text-[0.8125rem] text-muted-foreground">The look is designed when you approve.</p>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 border-y border-border sm:grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))]">
        {facts.map(([n, label], i) => (
          <div key={label} className={cn('px-6 py-4 sm:px-7', i > 0 && 'border-l border-border', i >= 2 && 'border-t border-border sm:border-t-0')}>
            <dd className="studio-num text-[1.75rem] leading-none text-foreground"><CountUp to={n} delay={120 + i * 90} /></dd>
            <dt className="mt-1.5 text-[0.8125rem] text-muted-foreground">{label}</dt>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-3 px-6 py-5 sm:px-7">
        {state.kind === 'approved' ? (
          <Link href={`/p/${slug}/spec`} className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-[0.9375rem] text-primary-foreground hover:bg-primary-bright">
            <Check className="size-4" /> {oneRun ? 'Watch the build' : 'Open the spec'} <ArrowRight className="size-4" />
          </Link>
        ) : state.kind === 'ready' ? (
          <button type="button" onClick={() => void approve.approve()} disabled={approve.pending} className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-[0.9375rem] text-primary-foreground transition-colors hover:bg-primary-bright disabled:opacity-60">
            {approve.pending ? <><Loader2 className="size-4 motion-safe:animate-spin" /> Starting the build</> : <>{oneRun ? 'Approve and build' : 'Approve and write the spec'} <ArrowRight className="size-4" /></>}
          </button>
        ) : (
          <p className="text-[0.875rem] text-foreground">
            {state.kind === 'blocked' ? `${state.count} thing${state.count === 1 ? '' : 's'} to settle in the brief first.` : state.kind === 'short' ? `The brief needs ${state.need} more points before it can be built.` : 'An earlier version.'}
          </p>
        )}
        <button type="button" onClick={onOpenBrief} className={cn('inline-flex h-11 items-center gap-2 rounded-md px-4 text-[0.9375rem]', state.kind === 'ready' || state.kind === 'approved' ? 'border border-border-strong text-foreground hover:bg-muted' : 'bg-primary text-primary-foreground hover:bg-primary-bright')}>
          Open the brief
        </button>
        {decided.length > 0 && (
          <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} className="ml-auto inline-flex items-center gap-1 text-[0.8125rem] text-muted-foreground hover:text-foreground">
            Studio decided {decided.length} thing{decided.length === 1 ? '' : 's'} for you <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} />
          </button>
        )}
      </div>
      {open && (
        <ul className="studio-rise space-y-1.5 border-t border-border px-6 py-4 text-[0.875rem] leading-snug text-muted-foreground sm:px-7">
          {decided.map((d) => <li key={d} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />{d}</li>)}
        </ul>
      )}
    </section>
  );
}
