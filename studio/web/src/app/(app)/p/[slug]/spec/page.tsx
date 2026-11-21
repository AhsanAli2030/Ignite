'use client';

/**
 * The Spec stage. Approving the brief starts a Spec job: a schema agent, a workflows agent and a look agent
 * write the data model, the workflows and the app's look in parallel, then a screens agent plans every page;
 * the generator seeds demo data, checks it all and loads it into the app's database. This page shows that live,
 * following whichever agent is at work — the ERD filling in, each workflow drawn as it is written, the pages
 * appearing, the look being decided — and then lets the person ask for changes or approve the spec, which
 * starts the Build.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, use, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, ArrowRight, ArrowUp, Crosshair, Database, LayoutGrid, Loader2, Palette, RotateCcw, ShieldCheck, Sprout, Table2, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import { LOOK_REQUEST, type DesignTokens, type LaneKey, type LiveEvent, type RawEntity, type RawWorkflow, type ScreenPage, type StoredJobEvent } from 'studio-shared';
import { AgentLanes } from '@/components/studio/agent-lanes';
import { Dots, EmptyNote, Ghost, Kbd, ago, duration, money } from '@/components/studio/primitives';
import { ErdLive } from '@/components/studio/spec/erd-live';
import { SeedView } from '@/components/studio/spec/seed-view';
import { SpecFiles } from '@/components/studio/spec/spec-files';
import { SitemapView } from '@/components/studio/spec/sitemap-view';
import { SpecLook } from '@/components/studio/spec/spec-look';
import { WorkflowLive } from '@/components/studio/spec/workflow-live';
import { SitePlanPage } from '@/components/studio/site/plan';
import { TheaterDebug } from '@/components/studio/theater/debug-panel';
import { BuildTheater } from '@/components/studio/theater/build-theater';
import { SiteTheater } from '@/components/studio/theater/site-theater';
import { useTheaterOn } from '@/lib/studio/theater/use-theater-on';
import { RunStage, oneRunOf, useFollowingBuild } from '@/components/studio/run/run-stage';
import { keys, subscribeJob, useApproveSpec, useEditSpec, useJobAction, useJobs, useProject, useSpecModel, useTryLook } from '@/lib/studio/api';
import { emptySpec, foldSpec, fromModel, issueModel, issueWorkflow, type SpecState } from '@/lib/studio/spec-state';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';

const VIEWS = [
  { key: 'schema', label: 'Schema', icon: Table2 },
  { key: 'workflows', label: 'Workflows', icon: Workflow },
  { key: 'sitemap', label: 'Sitemap', icon: LayoutGrid },
  { key: 'look', label: 'Look', icon: Palette },
  { key: 'data', label: 'Demo data', icon: Sprout },
  { key: 'files', label: 'Files', icon: Database },
] as const;
type View = (typeof VIEWS)[number]['key'];
/** A one-run Build leads with its site map: the pages are where the work is. */
const RUN_VIEWS = [VIEWS[2], VIEWS[0], VIEWS[1], VIEWS[3], VIEWS[4], VIEWS[5]];
const NO_EVENTS: StoredJobEvent[] = [];

const LANES: { key: LaneKey; label: string; who: string; icon: typeof Table2 }[] = [
  { key: 'schema', label: 'Data model', who: 'Schema agent', icon: Table2 },
  { key: 'workflows', label: 'Workflows', who: 'Workflows agent', icon: Workflow },
  { key: 'screens', label: 'Screens', who: 'Screens agent', icon: LayoutGrid },
  { key: 'look', label: 'Look', who: 'Look agent', icon: Palette },
  { key: 'seed', label: 'Demo data', who: 'No AI', icon: Sprout },
  { key: 'check', label: 'Checker', who: 'app:check', icon: ShieldCheck },
];

/** The tab of the lane at work now, in the order the agents hand over: data model, workflows, screens, look. */
const FOLLOW: [LaneKey, View][] = [['schema', 'schema'], ['workflows', 'workflows'], ['screens', 'sitemap'], ['look', 'look'], ['seed', 'data']];
const following = (state: SpecState): View | null => FOLLOW.find(([l]) => state.lanes[l].state === 'working')?.[1] ?? null;
/** The tab of what changed last in this run (none touched: the schema). */
function lastTouched(state: SpecState): View {
  const [key] = Object.entries(state.touched).reduce<[string, number]>((a, b) => (b[1] > a[1] ? b : a), ['', 0]);
  return key === 'look' ? 'look' : key === 'screens' ? 'sitemap' : key.startsWith('workflow:') ? 'workflows' : 'schema';
}

/** What each agent is writing right now (live-only events): a workflow, the plan's pages, the look, its reasoning. */
type Drafts = { workflow: RawWorkflow | null; screens: ScreenPage[] | null; look: DesignTokens | null; thinking: string | null; entities: Record<string, RawEntity>; behaviours: PlanDraft | null };
const NO_DRAFTS: Drafts = { workflow: null, screens: null, look: null, thinking: null, entities: {}, behaviours: null };

/** What the rules-and-calculations step has written so far (a complex app is written down before it is designed). */
type PlanDraft = { rules: { id: string; text: string }[]; calculations: { id: string; name: string; formula: string | null }[]; journeys: number; cases: number };

/** The rules and calculations as they are written, so the wait before the first table is never a blank. */
function PlanLive({ plan }: { plan: PlanDraft }) {
  return (
    <section aria-live="polite" aria-label="What this app must do, as it is written" className="mb-4 grid gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-medium"><Dots className="text-primary" /> Writing down what this app must do</h3>
        <span className="studio-num text-meta text-muted-foreground">{plan.rules.length} rules · {plan.calculations.length} calculations · {plan.journeys} journeys · {plan.cases} cases</span>
      </div>
      <ul className="grid max-h-56 gap-1.5 overflow-y-auto pr-1 text-sm">
        {plan.rules.slice(-8).map((r) => (
          <li key={r.id} className="flex gap-2"><span className="studio-num w-8 shrink-0 text-muted-foreground">{r.id}</span><span>{r.text}</span></li>
        ))}
        {plan.calculations.slice(-4).map((c) => (
          <li key={c.id} className="flex gap-2"><span className="studio-num w-8 shrink-0 text-muted-foreground">{c.id}</span><span>{c.name}{c.formula ? <code className="ml-2 text-meta text-muted-foreground">{c.formula}</code> : null}</span></li>
        ))}
        {!plan.rules.length && !plan.calculations.length && <li className="text-muted-foreground">Reading the brief’s rules and working out the numbers…</li>}
      </ul>
      <p className="text-meta text-muted-foreground">The data model starts as soon as this is done. A bigger app has more to write down first.</p>
    </section>
  );
}

/** The tables the schema agent is writing right now, drawn as far as they are written (a saved table is never overdrawn). */
function withDraftTables(state: SpecState, drafts: Record<string, RawEntity>): SpecState {
  const fresh = Object.entries(drafts).filter(([model, e]) => !state.entities[model] && e && typeof e === 'object');
  if (!fresh.length) return state;
  const entities = { ...state.entities };
  const order = [...state.order];
  for (const [model, e] of fresh) {
    entities[model] = { ...e, model, fields: e.fields ?? {} } as RawEntity;
    order.push(model);
  }
  return { ...state, entities, order };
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
function Issues({ state, admin, passed = false }: { state: SpecState; admin: boolean; passed?: boolean }) {
  const [open, setOpen] = useState(false);
  const errors = state.issues.filter((i) => i.level === 'error');
  const notes = state.issues.filter((i) => i.level === 'warning');
  if (!errors.length && !(admin && notes.length)) return null;
  const shown = admin ? (errors.length ? errors : notes) : [];
  return (
    <section aria-label="What the checker found" className={cn('rounded-lg border px-4 py-3', errors.length ? (state.live ? 'border-primary/30 bg-primary/[0.04]' : passed ? 'border-warning/40 bg-warning-soft/40' : 'border-danger/30 bg-danger/[0.04]') : 'border-border bg-card')}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {errors.length > 0 && state.live && <><Dots className="text-primary" /><span className="text-foreground">The checker found {errors.length} thing{errors.length === 1 ? '' : 's'} to fix</span><span className="text-muted-foreground">· the agents are on it</span></>}
        {errors.length > 0 && !state.live && !passed && <><AlertTriangle className="size-4 text-danger" /><span className="text-foreground">{errors.length} thing{errors.length === 1 ? '' : 's'} still need{errors.length === 1 ? 's' : ''} fixing</span><span className="text-muted-foreground">· run it again, or ask for a change below</span></>}
        {/* a spec that passed with findings: rules its tests couldn't prove against the API, listed (they never hold the app back) */}
        {errors.length > 0 && !state.live && passed && <><AlertTriangle className="size-4 text-warning" /><span className="text-foreground">{errors.length} rule{errors.length === 1 ? '' : 's'} not proven against the API</span><span className="text-muted-foreground">· listed for you; ask for a change below if one matters</span></>}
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
  // the tab the person picked during this run (none: follow the agent at work)
  const [pick, setPick] = useState<{ id?: string; view: View | null }>({ view: null });
  const [drafts, setDrafts] = useState<{ id: string; d: Drafts }>({ id: '', d: NO_DRAFTS });
  const ask = useSearchParams().get('ask');
  const admin = useAuthStore((st) => st.user?.roles?.includes('ADMIN') ?? false);
  // events belong to one job: a new run starts a new list rather than clearing the old one
  const [stream, setStream] = useState<{ id: string; events: StoredJobEvent[] }>({ id: '', events: [] });
  const buffer = useRef<StoredJobEvent[]>([]);
  const specId = specJob?.id;
  const events = stream.id === specId ? stream.events : NO_EVENTS;
  // approved with its Brief: the Spec and the Build that follows it, as one run on this page
  const run = oneRunOf(specJob, jobs);
  // the run's newest Build: its companion, or one that continued it or built it again after it stopped (newest first)
  const runBuild = run.build ? jobs?.find((j) => j.kind === 'BUILD' && j.number >= run.build!.number) : undefined;
  const follow = useFollowingBuild(run.on ? runBuild?.id : undefined, slug);
  const companionRunning = !!runBuild && (runBuild.status === 'RUNNING' || runBuild.status === 'QUEUED');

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
    // what the agents are writing right now: kept apart from the stored events, newest wins
    const onLive = (e: LiveEvent) => setDrafts((prev) => {
      const d = prev.id === id ? prev.d : NO_DRAFTS;
      if (e.type === 'spec.thinking') return { id, d: { ...d, thinking: e.text } };
      if (e.type !== 'spec.draft') return prev;
      if (e.kind === 'workflow') return { id, d: { ...d, workflow: e.value as RawWorkflow } };
      if (e.kind === 'screens') return { id, d: { ...d, screens: e.value as ScreenPage[] } };
      if (e.kind === 'behaviours') return { id, d: { ...d, behaviours: e.value as PlanDraft } };
      if (e.kind === 'entity') return { id, d: { ...d, entities: { ...d.entities, [e.key]: e.value as RawEntity } } };
      return { id, d: { ...d, look: e.value as DesignTokens } };
    });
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
    }, onLive);
    return () => { stop(); if (frame) cancelAnimationFrame(frame); };
  }, [specId, slug, qc]);

  const state = useMemo<SpecState | null>(() => {
    if (events.length) return foldSpec(events);
    if (running) return { ...emptySpec(), live: true };
    return model.data ? fromModel(model.data) : null;
  }, [events, running, model.data]);
  const live = drafts.id === specId ? drafts.d : NO_DRAFTS;
  const picked = pick.id === specId ? pick.view : null;
  // the tab follows the agent at work; when none is, it stays on what changed last
  const view: View = picked ?? (run.on ? 'sitemap' : state ? (state.live ? following(state) : null) ?? lastTouched(state) : 'schema');

  if (isLoading || (!state && model.isLoading)) {
    return <div className="space-y-4"><div className="grid gap-2.5 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Ghost key={i} className="h-16" />)}</div><Ghost className="h-[620px] w-full" /></div>;
  }
  if (!state) {
    return <EmptyNote title="Nothing built yet." action={<Link href={`/p/${slug}/brief`} className="text-sm underline underline-offset-4">Review the brief</Link>}>Approving the brief starts the build: the data model, workflows, look and demo data from your brief, then the site map and every page, written side by side — all watched here.</EmptyNote>;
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

  const mapping = state.agents.some((a) => a.id.startsWith('map-') && a.state === 'working');
  const sitemap = (
    <SitemapView
      screens={state.screens}
      draft={live.screens}
      live={state.live || companionRunning}
      working={state.live && state.lanes.screens.state === 'working' && !state.screens}
      mapping={mapping}
      pages={run.on ? follow.s.pages : undefined}
      drafts={run.on ? follow.drafts : undefined}
      design={follow.s.design ?? state.look?.design ?? null}
      roleLabels={Object.fromEntries(state.roles.map((r) => [r.name, r.label ?? r.name]))}
      // the running app, once a page can be opened there (hidden when the build failed: its app is stopped)
      webUrl={run.on && runBuild?.status !== 'FAILED' ? follow.s.webUrl : null}
    />
  );
  const views = run.on ? RUN_VIEWS : VIEWS;
  const busy = running || companionRunning;

  return (
    <div className="space-y-6">
      {run.on && specJob && (
        <Link href={`/p/${slug}/spec`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
          <ArrowLeft className="size-3.5" /> Back to the build
        </Link>
      )}
      {run.on && specJob ? (
        <RunStage slug={slug} project={p} spec={specJob} build={runBuild} state={state} follow={follow} admin={admin} />
      ) : (
      <>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-1">
          <h2 className="studio-display text-[1.5rem] leading-tight">
            {running ? (specJob?.prompt === LOOK_REQUEST ? 'Designing another look' : specJob?.prompt ? 'Making your change' : 'Designing the data model, workflows, screens and look') : state.error && !passed ? 'The spec needs attention' : 'The data model, workflows, screens and look'}
          </h2>
          <p className="text-meta text-muted-foreground">
            {running
              ? <>{specJob?.prompt === LOOK_REQUEST ? 'The data model stays as it is; only the look changes.' : 'Four agents at work; the demo data is checked and loaded into the database.'} {specJob?.startedAt && <span className="studio-num">{duration(specJob.startedAt, null)}</span>}{state.usage ? <> · <span className="studio-num">{money(state.usage.costUsd)}</span> so far</> : null}</>
              : specJob?.prompt ? <>Last change: “{specJob.prompt.slice(0, 90)}{specJob.prompt.length > 90 ? '…' : ''}” · {ago(specJob.endedAt)}</>
              : specJob ? <>Written {ago(specJob.endedAt)}{state.usage ? <> · <span className="studio-num">{state.usage.turns}</span> turns · <span className="studio-num">{money(state.usage.costUsd)}</span></> : null}</>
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

      <AgentLanes
        lanes={LANES.map((l) => ({ ...l, state: state.lanes[l.key].state, text: state.lanes[l.key].text }))}
        live={state.live}
        label="What Studio is doing"
        className="2xl:grid-cols-6"
      />
      {state.error && !running && !passed && <p className="rounded-lg border border-danger/30 bg-danger/[0.04] px-4 py-3 text-sm text-foreground">{state.error}</p>}
      </>
      )}
      <Issues state={state} admin={admin} passed={passed} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Spec view" className="inline-flex max-w-full overflow-x-auto rounded-md border border-border-strong p-0.5">
          {views.map(({ key, label, icon: Icon }) => (
            <button key={key} role="tab" type="button" aria-selected={view === key} onClick={() => setPick({ id: specId, view: key })} className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[4px] px-3 text-sm transition-colors', view === key ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>
              <Icon className="size-3.5" /> {label}
              {key === 'schema' && <span className="studio-num text-[0.6875rem] opacity-70">{tables}</span>}
              {key === 'workflows' && <span className="studio-num text-[0.6875rem] opacity-70">{flows}</span>}
              {key === 'sitemap' && !!state.screens && <span className="studio-num text-[0.6875rem] opacity-70">{state.screens.pages.length}</span>}
            </button>
          ))}
        </div>
        {run.on ? (picked && picked !== 'sitemap' && busy
          ? <button type="button" onClick={() => setPick({ id: specId, view: null })} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-primary/50 bg-primary/10 px-2.5 text-sm text-foreground"><Crosshair className="size-3.5" /> Back to the pages</button>
          : null)
        : state.live && (picked
          ? <button type="button" onClick={() => setPick({ id: specId, view: null })} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-primary/50 bg-primary/10 px-2.5 text-sm text-foreground"><Crosshair className="size-3.5" /> Follow live</button>
          : <span className="flex items-center gap-2 text-meta text-muted-foreground"><Dots className="text-primary" /> Following the agent at work</span>)}
      </div>

      {view === 'schema' && (
        <>
          {state.live && live.behaviours && Object.keys(state.entities).length === 0 && <PlanLive plan={live.behaviours} />}
          <ErdLive state={withDraftTables(state, live.entities)} admin={admin} />
        </>
      )}
      {view === 'workflows' && <WorkflowLive state={state} draft={live.workflow} />}
      {view === 'sitemap' && sitemap}
      {view === 'look' && (
        <SpecLook
          source={model.data?.designSource}
          shared={model.data?.sharedLibrary}
          state={state}
          appName={p?.name ?? ''}
          busy={busy || !state.order.length}
          asking={tryLook.isPending}
          onAnother={() => tryLook.mutate(undefined, { onError: (e) => toast.error(e instanceof Error ? e.message : 'Another look couldn’t start') })}
          draft={live.look}
          thinking={live.thinking}
          onDisk={model.data?.look ?? null}
        />
      )}
      {view === 'data' && <SeedView state={state} sample={running ? undefined : model.data?.seed.sample} />}
      {view === 'files' && <SpecFiles slug={slug} />}

      <ChangeBox slug={slug} initial={ask ?? undefined} disabled={busy || !state.order.length} why={busy ? 'Wait for the current run to finish…' : 'There is nothing to change yet.'} />
    </div>
  );
}

/** A website's Spec stage is its Plan (pages, words, look); an app's is the data model and workflows. */
export default function SpecPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data: project } = useProject(slug);
  if (!project) return <div className="space-y-6"><Ghost className="h-8 w-80" /><Ghost className="h-72" /></div>;
  if (project.kind === 'SITE') return <Suspense><SitePlanOrTheater slug={slug} /></Suspense>;
  return (
    <Suspense>
      <StageOrTheater slug={slug} />
    </Suspense>
  );
}

/** A website approved with its Brief is planned and built in one run: its Build theater (`?view=details`: the Plan's tabs). */
function SitePlanOrTheater({ slug }: { slug: string }) {
  const theater = useTheaterOn(slug);
  if (theater) return <SiteTheater slug={slug} />;
  return <SitePlanPage slug={slug} />;
}

/**
 * The Build tab: the theater for an app built in one run from its Brief (`?view=details` shows the page below, with
 * every table, workflow, page and file), else the Spec page; `?theater=debug` is the theater's developer readout.
 */
function StageOrTheater({ slug }: { slug: string }) {
  const q = useSearchParams();
  const theater = useTheaterOn(slug);
  if (q.get('theater') === 'debug') return <TheaterDebug slug={slug} watch={q.get('watch')} sim={q.get('sim') === '1'} speed={Number(q.get('speed') ?? 1)} from={Number(q.get('from') ?? 0)} />;
  if (theater) return <BuildTheater slug={slug} />;
  return <SpecStage slug={slug} />;
}
