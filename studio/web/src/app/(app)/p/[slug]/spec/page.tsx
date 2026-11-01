'use client';

/**
 * The Spec stage. Approving the brief starts a Spec job: a schema agent, a workflows agent and a look agent
 * write the data model, the workflows and the app's look in parallel; the generator seeds demo data, checks
 * it all and loads it into the app's database. This page shows that live — the ERD filling in, the workflows
 * appearing, the look, the five lanes — and then lets the person ask for changes or approve the spec, which
 * starts the Build.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, use, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, ArrowUp, Database, Loader2, Palette, RotateCcw, ShieldCheck, Sprout, Table2, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import { LOOK_REQUEST, type LaneKey, type StoredJobEvent } from 'studio-shared';
import { Dots, EmptyNote, Ghost, Kbd, ago, duration } from '@/components/studio/primitives';
import { ErdLive } from '@/components/studio/spec/erd-live';
import { SeedView } from '@/components/studio/spec/seed-view';
import { SpecFiles } from '@/components/studio/spec/spec-files';
import { SpecLook } from '@/components/studio/spec/spec-look';
import { WorkflowLive } from '@/components/studio/spec/workflow-live';
import { keys, subscribeJob, useApproveSpec, useEditSpec, useJobAction, useJobs, useProject, useSpecModel, useTryLook } from '@/lib/studio/api';
import { emptySpec, foldSpec, fromModel, issueModel, issueWorkflow, type SpecState } from '@/lib/studio/spec-state';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';

const VIEWS = [
  { key: 'schema', label: 'Schema', icon: Table2 },
  { key: 'workflows', label: 'Workflows', icon: Workflow },
  { key: 'look', label: 'Look', icon: Palette },
  { key: 'data', label: 'Demo data', icon: Sprout },
  { key: 'files', label: 'Files', icon: Database },
] as const;
type View = (typeof VIEWS)[number]['key'];
const NO_EVENTS: StoredJobEvent[] = [];

const LANES: { key: LaneKey; label: string; who: string; icon: typeof Table2 }[] = [
  { key: 'schema', label: 'Data model', who: 'Schema agent', icon: Table2 },
  { key: 'workflows', label: 'Workflows', who: 'Workflows agent', icon: Workflow },
  { key: 'look', label: 'Look', who: 'Look agent', icon: Palette },
  { key: 'seed', label: 'Demo data', who: 'No AI', icon: Sprout },
  { key: 'check', label: 'Checker', who: 'app:check', icon: ShieldCheck },
];

/** The five things a Spec job does at once, side by side. */
function Lanes({ state }: { state: SpecState }) {
  return (
    <ol className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" aria-label="What Studio is doing">
      {LANES.map(({ key, label, who, icon: Icon }) => {
        const l = state.lanes[key];
        const working = l.state === 'working' && state.live;
        return (
          <li key={key} className={cn('rounded-lg border px-3.5 py-3 transition-colors duration-500', working ? 'border-primary/40 bg-primary/[0.04]' : l.state === 'failed' ? 'border-danger/40' : 'border-border bg-card')}>
            <div className="flex items-center gap-2">
              <span className="relative flex size-1.5">
                {working && <span className="absolute inset-0 rounded-full bg-primary opacity-60 motion-safe:animate-ping" />}
                <span className={cn('relative size-1.5 rounded-full', working ? 'bg-primary' : l.state === 'done' ? 'bg-success' : l.state === 'failed' ? 'bg-danger' : 'bg-faint')} />
              </span>
              <Icon className="size-3.5 text-muted-foreground" aria-hidden />
              <span className="text-sm text-foreground">{label}</span>
              <span className="ml-auto text-[0.6875rem] text-faint">{who}</span>
            </div>
            <p className={cn('mt-1.5 truncate text-meta', l.state === 'failed' ? 'text-danger' : 'text-muted-foreground')} title={l.text}>
              {l.text?.replace(/ · \d+ notes?$/, '') ?? (l.state === 'waiting' ? 'Waiting' : l.state === 'done' ? 'Done' : '…')}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

/** Where an issue is, in words: "Booking · totalPrice" or "Order fulfilment", never a JSON pointer. */
function place(state: SpecState, i: SpecState['issues'][number]): string {
  const model = issueModel(state, i.where);
  const field = /^(\w+)\.(\w+)\b/.exec(i.message);
  if (model) return field && field[1] === model ? `${model} · ${field[2]}` : model;
  const wf = issueWorkflow(i.where);
  if (wf) return state.workflows[wf]?.label ?? wf;
  return 'The spec';
}

/**
 * What the checker found, said for people: while the agents work, one line ("3 things to fix — the
 * agents are on it"); if a run ended with problems, what to do next. The checker's own words and its
 * notes (warnings) are for admins only, collapsed, with places named in words.
 */
function Issues({ state, admin }: { state: SpecState; admin: boolean }) {
  const [open, setOpen] = useState(false);
  const errors = state.issues.filter((i) => i.level === 'error');
  const notes = state.issues.filter((i) => i.level === 'warning');
  if (!errors.length && !(admin && notes.length)) return null;
  const shown = admin ? (errors.length ? errors : notes) : [];
  return (
    <section aria-label="What the checker found" className={cn('rounded-lg border px-4 py-3', errors.length ? (state.live ? 'border-primary/30 bg-primary/[0.04]' : 'border-danger/30 bg-danger/[0.04]') : 'border-border bg-card')}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {errors.length > 0 && state.live && <><Dots className="text-primary" /><span className="text-foreground">The checker found {errors.length} thing{errors.length === 1 ? '' : 's'} to fix</span><span className="text-muted-foreground">· the agents are on it</span></>}
        {errors.length > 0 && !state.live && <><AlertTriangle className="size-4 text-danger" /><span className="text-foreground">{errors.length} thing{errors.length === 1 ? '' : 's'} still need{errors.length === 1 ? 's' : ''} fixing</span><span className="text-muted-foreground">· run it again, or ask for a change below</span></>}
        {!errors.length && <span className="text-muted-foreground">Technical notes from the checker <span className="studio-num">({notes.length})</span> · admins only</span>}
        {admin && shown.length > 0 && (
          <button type="button" onClick={() => setOpen((v) => !v)} className="ml-auto text-meta text-muted-foreground underline underline-offset-4 hover:text-foreground">{open ? 'Hide details' : 'Details'}</button>
        )}
      </div>
      {admin && open && (
        <ul className="mt-2.5 space-y-1.5 border-t border-border pt-2.5">
          {shown.map((i, n) => (
            <li key={n} className="grid gap-x-3 text-meta sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
              <span className="truncate text-foreground">{place(state, i)}</span>
              <span className="min-w-0 break-words text-muted-foreground">{i.message}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ChangeBox({ slug, disabled, why, initial }: { slug: string; disabled: boolean; why?: string; initial?: string }) {
  // a request handed over from the Preview ("this needs a change to the data model") arrives filled in
  const [text, setText] = useState(initial ?? '');
  const edit = useEditSpec(slug);
  // …and is brought into view, ready to send, once the box can take it
  const box = useRef<HTMLTextAreaElement>(null);
  const handed = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!initial || disabled || handed.current || !el) return;
    handed.current = true;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [initial, disabled]);
  const send = async () => {
    const t = text.trim();
    if (t.length < 4 || disabled || edit.isPending) return;
    try {
      await edit.mutateAsync(t);
      setText('');
      toast('Studio is making the change — watch the diagrams.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The change couldn’t start');
    }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); send(); }} className={cn('rounded-lg border border-border-strong bg-card shadow-[var(--shadow-sm)] transition-colors focus-within:border-foreground/50', disabled && 'opacity-60')}>
      <label htmlFor="spec-change" className="sr-only">Ask for a change to the data or workflows</label>
      <textarea
        id="spec-change"
        ref={box}
        rows={2}
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
        placeholder={disabled ? why ?? 'Wait for the current run to finish…' : 'Ask for a change — “Add a Size table and keep stock per size”, “Let managers reopen a closed order”…'}
        className="block w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[0.9375rem] leading-relaxed placeholder:text-faint focus:outline-none"
      />
      <div className="flex items-center justify-between gap-3 px-3 pt-1 pb-2.5">
        <span className="hidden items-center gap-1 text-meta text-muted-foreground sm:inline-flex">The agents change only what you ask, then it’s checked and re-seeded · <Kbd>Enter</Kbd></span>
        <button type="submit" disabled={disabled || text.trim().length < 4 || edit.isPending} aria-label="Apply the change" className="ml-auto grid size-8 place-items-center rounded-md bg-primary text-primary-foreground transition-[opacity,background-color] hover:bg-primary-bright disabled:opacity-25">
          {edit.isPending ? <Loader2 className="size-4 motion-safe:animate-spin" /> : <ArrowUp className="size-4" />}
        </button>
      </div>
    </form>
  );
}

function SpecStage({ slug }: { slug: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: p } = useProject(slug);
  const { data: jobs, isLoading } = useJobs(slug);
  const specJob = jobs?.find((j) => j.kind === 'SPEC');
  const build = jobs?.find((j) => j.kind === 'BUILD');
  const running = !!specJob && (specJob.status === 'RUNNING' || specJob.status === 'QUEUED');
  const model = useSpecModel(slug, !running);
  const approve = useApproveSpec(slug);
  const action = useJobAction(slug);
  const tryLook = useTryLook(slug);
  const [view, setView] = useState<View>('schema');
  const ask = useSearchParams().get('ask');
  const admin = useAuthStore((st) => st.user?.roles?.includes('ADMIN') ?? false);
  // events belong to one job: a new run starts a new list rather than clearing the old one
  const [stream, setStream] = useState<{ id: string; events: StoredJobEvent[] }>({ id: '', events: [] });
  const buffer = useRef<StoredJobEvent[]>([]);
  const specId = specJob?.id;
  const events = stream.id === specId ? stream.events : NO_EVENTS;

  // The latest Spec job's events, replayed from the start and then live; batched per frame.
  useEffect(() => {
    if (!specId) return;
    const id = specId;
    buffer.current = [];
    const seen = new Set<number>();
    let frame = 0;
    const flush = () => {
      frame = 0;
      const next = buffer.current;
      buffer.current = [];
      setStream((prev) => ({ id, events: prev.id === id ? [...prev.events, ...next] : next }));
    };
    const stop = subscribeJob(id, (e) => {
      if (seen.has(e.seq)) return;
      seen.add(e.seq);
      buffer.current.push(e);
      frame ||= requestAnimationFrame(flush);
      if (e.type === 'done') {
        void qc.invalidateQueries({ queryKey: keys.spec(slug) });
        void qc.invalidateQueries({ queryKey: keys.project(slug) });
        void qc.invalidateQueries({ queryKey: keys.jobs(slug) });
      }
    });
    return () => { stop(); if (frame) cancelAnimationFrame(frame); };
  }, [specId, slug, qc]);

  const state = useMemo<SpecState | null>(() => {
    if (events.length) return foldSpec(events);
    if (running) return { ...emptySpec(), live: true };
    return model.data ? fromModel(model.data) : null;
  }, [events, running, model.data]);

  if (isLoading || (!state && model.isLoading)) {
    return <div className="space-y-4"><div className="grid gap-2.5 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Ghost key={i} className="h-16" />)}</div><Ghost className="h-[620px] w-full" /></div>;
  }
  if (!state) {
    return <EmptyNote title="No spec yet." action={<Link href={`/p/${slug}/brief`} className="text-sm underline underline-offset-4">Review the brief</Link>}>Approving the brief starts the Spec stage: the data model and workflows, designed in parallel and checked, for you to review here.</EmptyNote>;
  }

  const tables = state.order.length;
  const flows = state.wfOrder.length;
  const passed = specJob?.status === 'PASSED';
  const approved = !!specJob?.approvedAt;
  const onApprove = async () => {
    try {
      const r = await approve.mutateAsync();
      router.push(`/p/${slug}/build/${r.job.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The spec couldn’t be approved');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-1">
          <h2 className="studio-display text-[1.5rem] leading-tight">
            {running ? (specJob?.prompt === LOOK_REQUEST ? 'Designing another look' : specJob?.prompt ? 'Making your change' : 'Designing the data model, workflows and look') : state.error && !passed ? 'The spec needs attention' : 'The data model, workflows and look'}
          </h2>
          <p className="text-meta text-muted-foreground">
            {running
              ? <>{specJob?.prompt === LOOK_REQUEST ? 'The data model stays as it is; only the look changes.' : 'Three agents work in parallel; the demo data is checked and loaded into the database.'} {specJob?.startedAt && <span className="studio-num">{duration(specJob.startedAt, null)}</span>}</>
              : specJob?.prompt ? <>Last change: “{specJob.prompt.slice(0, 90)}{specJob.prompt.length > 90 ? '…' : ''}” · {ago(specJob.endedAt)}</>
              : specJob ? <>Written {ago(specJob.endedAt)}{state.usage ? <> · <span className="studio-num">{state.usage.turns}</span> turns</> : null}</>
              : 'Written by an earlier build.'}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          {running && specJob && (
            <button type="button" onClick={() => action.mutate({ id: specJob.id, action: 'cancel' })} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">Stop</button>
          )}
          {!running && specJob && !passed && (
            <button type="button" onClick={() => action.mutate({ id: specJob.id, action: 'retry' })} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm hover:bg-muted"><RotateCcw className="size-3.5" /> Run it again</button>
          )}
          {passed && !approved && (
            <>
              <span className="studio-num text-meta text-muted-foreground">{tables} tables · {flows} workflows{state.seed ? ` · ${state.seed.rows} demo rows` : ''}</span>
              <button type="button" onClick={onApprove} disabled={approve.isPending} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-40">
                {approve.isPending ? 'Starting the build…' : 'Approve spec and build'} <ArrowRight className="size-3.5" />
              </button>
            </>
          )}
          {approved && build && (
            <Link href={`/p/${slug}/build/${build.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong px-3.5 text-sm hover:bg-muted">Approved · Build #{build.number} <ArrowRight className="size-3.5" /></Link>
          )}
        </div>
      </div>

      <Lanes state={state} />
      {state.error && !running && !passed && <p className="rounded-lg border border-danger/30 bg-danger/[0.04] px-4 py-3 text-sm text-foreground">{state.error}</p>}
      <Issues state={state} admin={admin} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Spec view" className="inline-flex rounded-md border border-border-strong p-0.5">
          {VIEWS.map(({ key, label, icon: Icon }) => (
            <button key={key} role="tab" type="button" aria-selected={view === key} onClick={() => setView(key)} className={cn('inline-flex h-8 items-center gap-1.5 rounded-[4px] px-3 text-sm transition-colors', view === key ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>
              <Icon className="size-3.5" /> {label}
              {key === 'schema' && <span className="studio-num text-[0.6875rem] opacity-70">{tables}</span>}
              {key === 'workflows' && <span className="studio-num text-[0.6875rem] opacity-70">{flows}</span>}
            </button>
          ))}
        </div>
        {p?.status === 'SPECCING' && <span className="text-meta text-muted-foreground">Live — tables and workflows appear as the agents commit them</span>}
      </div>

      {view === 'schema' && <ErdLive state={state} admin={admin} />}
      {view === 'workflows' && <WorkflowLive state={state} />}
      {view === 'look' && (
        <SpecLook
          state={state}
          appName={p?.name ?? ''}
          busy={running || !state.order.length}
          asking={tryLook.isPending}
          onAnother={() => tryLook.mutate(undefined, { onError: (e) => toast.error(e instanceof Error ? e.message : 'Another look couldn’t start') })}
        />
      )}
      {view === 'data' && <SeedView state={state} sample={running ? undefined : model.data?.seed.sample} />}
      {view === 'files' && <SpecFiles slug={slug} />}

      <ChangeBox slug={slug} initial={ask ?? undefined} disabled={running || !state.order.length} why={running ? 'Wait for the current run to finish…' : 'There is nothing to change yet.'} />
    </div>
  );
}

export default function SpecPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return (
    <Suspense>
      <SpecStage slug={slug} />
    </Suspense>
  );
}
