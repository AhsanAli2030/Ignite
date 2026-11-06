'use client';

/**
 * The plan in the conversation (planning.html, plan-ready.html, technical-plan.html): after the interview's fold, each Plan
 * (SPEC) job's steps, Stop's note with "Carry on", what a change in words asked for and what Studio did, and "Approve the
 * plan and build" when the newest plan has passed; an ErrorCard when it failed.
 *
 * `usePlanHost` (the frame, once) follows every Plan job of the project: one subscription each, told by a PlanRun
 * (plan-run.ts). So the run goes on, and stays in the thread, whatever view the panel shows; the Plan view draws the newest
 * run's map and attaches it to that run.
 */
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Brief } from 'studio-shared';
import { ApprovalCard } from '@/components/kiln/approval';
import { ErrorCard } from '@/components/kiln/error-card';
import { StudioLine, YouMsg } from '@/components/kiln/msg';
import { Notice } from '@/components/kiln/notice';
import { Steps, type StepItem } from '@/components/kiln/steps';
import { toast } from '@/components/kiln/toast';
import type { MapData } from '@/components/studio/map/types';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import { keys, subscribeJob, useApproveSpec, useBrief, useEditSpec, useJobAction, useJobs, useSpecModel, useTryLook } from '@/lib/studio/api';
import { mapFromBrief, pascal } from '@/lib/studio/map/from-brief';
import { mapFromPlan } from '@/lib/studio/map/from-plan';
import { foldSpec, type SpecState } from '@/lib/studio/spec-state';
import type { View } from '@/lib/studio/views';
import { PlanRun, type RunStep } from './plan-run';

/** A replay arrives in one burst: the first events, each within this long of the one before, were already there. */
export const BURST = 300;
const INTRO = 'I’m planning each page where it sits on your map, starting with what the app keeps.';

/**
 * The map of a plan as it stands: the brief's screens until the plan has pages, then the plan's, in the same places. A record
 * with no example rows yet (they come with the finished plan) lists its details instead, so what it keeps still fills in.
 */
function planMap(b: Brief, s: SpecState, sample?: Record<string, Record<string, unknown>[]>): MapData {
  const d = s.screens
    ? mapFromPlan(b, s.screens, { roles: s.roles, entities: s.order.map((m) => s.entities[m]) }, { seed: { counts: s.seed?.counts, sample }, look: s.look?.design })
    : mapFromBrief(b);
  return { ...d, records: d.records.map((r) => (r.rows.length ? r : { ...r, rows: r.cols.map(([c, t]) => ['', c.replace(/_/g, ' '), t]) })) };
}
const hasPages = (r: PlanRun) => r.events.some((e) => e.type === 'spec.screens' || (e.type === 'spec.snapshot' && !!e.screens));

/**
 * The project's runs of one kind (Plan, Build), one per job, each with its subscription. React reads the set through
 * `subscribe`, which says only what the frame needs (a run added, an outcome, a stop); each run's own ticks go to who shows them.
 */
export class Runs<R> {
  private all = new Map<string, { run: R; off: () => void }>();
  private subs = new Set<() => void>();
  private version = 0;
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.version;
  changed = () => { this.version++; this.subs.forEach((f) => f()); };
  get = (id: string) => this.all.get(id)?.run;
  /** Runs for the jobs that have none yet, in order: each starts from where the one before it left the map. */
  sync(jobs: Job[], make: (job: Job, prev: R | null, changed: () => void) => { run: R; off: () => void }) {
    let prev: R | null = null;
    for (const j of jobs) {
      const have = this.all.get(j.id);
      if (!have) { const x = make(j, prev, this.changed); this.all.set(j.id, x); prev = x.run; this.changed(); } else prev = have.run;
    }
  }
  close() { for (const x of this.all.values()) x.off(); this.all.clear(); }
}

/** `giveBack`: words Studio couldn't take go back to the composer. */
export function usePlanHost(slug: string, p: Project | undefined, giveBack: (text: string) => void) {
  const qc = useQueryClient();
  const app = p?.kind === 'APP' && p.briefApproved;
  const { data: jobs } = useJobs(slug, !!app);
  const { data: briefView } = useBrief(slug);
  const running = p?.status === 'SPECCING' || p?.status === 'READY';
  const { data: model } = useSpecModel(slug, !!app && !running);
  const { mutate: act, isPending: retrying } = useJobAction(slug);
  const { mutate: editSpec, mutateAsync: editSpecAsync } = useEditSpec(slug);
  const { mutate: approveSpec, isPending: approvePending, isSuccess: approved } = useApproveSpec(slug);
  const { mutate: tryLook } = useTryLook(slug);
  const [store] = useState(() => new Runs<PlanRun>());
  const version = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);

  const specs = useMemo(() => (jobs ?? []).filter((j) => j.kind === 'SPEC').sort((a, b) => a.number - b.number), [jobs]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` says the runs changed
  const list = useMemo(() => specs.flatMap((j) => { const r = store.get(j.id); return r ? [{ job: j, run: r }] : []; }), [specs, store, version]);
  const newest = list[list.length - 1] ?? null;

  /*
   * The plan's map: the newest run that has pages (a run that starts again from nothing keeps the last plan until it has its
   * own), else the newest. It is made again only when what it is made of changes, so an event that changes nothing on it
   * (a lane, the cost) redraws nothing.
   */
  const from = [...list].reverse().find((x) => hasPages(x.run))?.run ?? newest?.run;
  const seen = from?.events.length ?? 0;   // a run's events only grow: their count says when to fold again
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `seen` stands for the events
  const fold = useMemo(() => foldSpec(from?.events ?? []), [from, seen]);
  const brief = briefView?.data, sample = model?.seed.sample;
  const shape = useMemo(() => JSON.stringify([fold.screens, fold.roles, fold.order.map((m) => fold.entities[m]), fold.seed?.counts, fold.look?.design]), [fold]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `shape` is everything the map is made of
  const map = useMemo(() => (brief ? planMap(brief, fold, sample) : null), [brief, sample, shape]);

  // words sent while it planned: shown until their job is in the thread, sent (together) once the plan is ready
  const [pending, setPending] = useState<{ texts: string[]; sent: boolean } | null>(null);
  const latest = useRef({ map, brief, pending, giveBack });
  useLayoutEffect(() => { latest.current = { map, brief, pending, giveBack }; });
  /** The plan failed or was stopped: words waiting for it go back to the composer. */
  const returnQueued = useCallback(() => {
    const q = latest.current.pending;
    if (!q || q.sent) return;
    setPending(null);
    latest.current.giveBack(q.texts.join('\n'));
  }, []);

  // one subscription per Plan job, made once (once the brief is there to name the records), kept for the page's life
  const ids = specs.map((j) => j.id).join(' ');
  const ready = !!brief;
  useEffect(() => {
    if (!ready) return;
    store.sync(specs, (j, prev, changed) => {
      const board = { data: () => latest.current.map, recOf: (m: string) => latest.current.brief?.records.find((r) => pascal(r.label) === m || pascal(r.key) === m)?.key ?? null };
      const run = new PlanRun(j.id, j.prompt, board, prev?.pieces, prev?.worn, changed);
      let burst = true, timer = 0;
      const stop = subscribeJob(j.id, (e) => {
        if (burst) { clearTimeout(timer); timer = window.setTimeout(() => { burst = false; }, BURST); }
        run.push(e, burst);
        if (e.type !== 'done') return;
        for (const k of [keys.project(slug), keys.jobs(slug), keys.spec(slug)]) void qc.invalidateQueries({ queryKey: k });
        if (!e.ok) returnQueued();
      });
      return { run, off: () => { clearTimeout(timer); stop(); } };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the ids say which jobs there are
  }, [ids, ready, slug, qc, store, returnQueued]);
  useEffect(() => () => store.close(), [store]);

  const sending = useRef(false);
  useEffect(() => {
    if (!pending || pending.sent || p?.status !== 'SPEC_READY' || sending.current) return;
    sending.current = true;
    const text = pending.texts.join('\n');
    editSpec(text, {
      onSuccess: () => setPending({ texts: [text], sent: true }),
      onError: () => { toast.error('Studio couldn’t start that change.'); setPending(null); latest.current.giveBack(text); },
      onSettled: () => { sending.current = false; },
    });
  }, [pending, p?.status, editSpec]);

  const waiting = useMemo(() => (pending && !specs.some((j) => j.prompt === pending.texts.join('\n')) ? pending.texts : null), [pending, specs]);
  return useMemo(() => ({
    slug,
    runs: list,
    newest,
    /** Words waiting for the plan, each as it was sent. */
    pending: waiting,
    map,
    /** Stop the run: what is made is kept; words waiting for it go back to the composer. */
    stop: () => {
      const n = newest;
      if (!n?.run.live) return;
      act({ id: n.job.id, action: 'cancel' }, { onSuccess: () => { n.run.halt(); returnQueued(); }, onError: () => toast.error('Studio couldn’t stop.') });
    },
    carryOn: () => { if (newest) act({ id: newest.job.id, action: 'retry' }, { onError: () => toast.error('Studio couldn’t carry on.') }); },
    retrying,
    /** A change in words: re-plans what it touches. Resolves false when it couldn't start. */
    edit: (text: string) => editSpecAsync(text).then(() => true, () => { toast.error('Studio couldn’t start that change.'); return false; }),
    /** Words sent while Studio plans: shown now, sent when the plan is ready (several go as one change). */
    queue: (text: string) => setPending((q) => (q && !q.sent ? { texts: [...q.texts, text], sent: false } : { texts: [text], sent: false })),
    approve: (onDone: () => void) => approveSpec(undefined, { onSuccess: onDone, onError: () => toast.error('The plan wasn’t approved.') }),
    approving: approvePending || approved,
    anotherLook: () => tryLook(undefined, { onError: () => toast.error('Another look couldn’t start.') }),
  }), [slug, list, newest, waiting, map, act, retrying, editSpecAsync, approveSpec, approvePending, approved, tryLook, returnQueued]);
}

export type PlanHost = ReturnType<typeof usePlanHost>;
export const PlanContext = createContext<PlanHost | null>(null);
export function usePlan(): PlanHost {
  const h = useContext(PlanContext);
  if (!h) throw new Error('usePlan is for components inside <WorkspaceFrame>');
  return h;
}

/** The plan's size, as the head and the card count it: pages, kinds of things, details (routes, tables, columns). */
export function sizeOf(d: MapData | null) {
  return { pages: d?.nodes.length ?? 0, things: d?.records.length ?? 0, details: d?.records.reduce((n, r) => n + r.cols.length, 0) ?? 0 };
}

function stepItems(steps: RunStep[]): StepItem[] {
  return steps.map((s) => ({
    label: s.words[s.state === 'doing' ? 1 : s.state === 'done' ? 2 : 0],
    state: s.state,
    sub: s.state === 'doing' && s.sub?.name ? <>{s.sub.name}{s.sub.i != null && <> · <span className="k-num">{s.sub.i}</span> of <span className="k-num">{s.sub.n}</span></>}</> : undefined,
    tech: s.state === 'done' && s.t0 && s.t1 ? `${s.tool} · ${((s.t1 - s.t0) / 1000).toFixed(1)}s` : s.tool,
  }));
}

/** A line of Studio's, written in word by word the first time it is said. */
export function Streamed({ text }: { text: string }) {
  const words = text.split(' ');
  const [n, setN] = useState(matchMedia('(prefers-reduced-motion: reduce)').matches ? words.length : 0);
  useEffect(() => {
    if (n >= words.length) return;
    const t = window.setTimeout(() => setN(n + 1), 32);
    return () => clearTimeout(t);
  }, [n, words.length]);
  return <StudioLine text={words.slice(0, n).join(' ')} streaming={n < words.length} />;
}

/** A number and its noun ("1 page", "8 pages"), the number in Kiln's figures. */
const countOf = (n: number, one: string, many: string) => <><span className="k-num">{n}</span> {n === 1 ? one : many}</>;

/** The plan's part of the thread: every Plan job in turn, then the words waiting for the plan to be ready. */
export function PlanThread({ project: p, setView }: { project: Project | undefined; setView: (v: View) => void }) {
  const plan = usePlan();
  if (!p || p.kind !== 'APP') return null;
  return (
    <>
      {plan.runs.map(({ job, run }, i) => <Turn key={job.id} job={job} run={run} version={i + 1} next={plan.runs[i + 1]?.run} newest={i === plan.runs.length - 1} project={p} setView={setView} />)}
      {plan.pending?.map((t, i) => <YouMsg key={i} text={t} />)}
    </>
  );
}

function Turn({ job, run, version, next, newest, project: p, setView }: { job: Job; run: PlanRun; version: number; next?: PlanRun; newest: boolean; project: Project; setView: (v: View) => void }) {
  const plan = usePlan();
  useSyncExternalStore(run.subscribe, run.snapshot, run.snapshot);   // its steps tick here, not in the frame
  const [arrived] = useState(() => !run.outcome);   // the card rises in only when the plan becomes ready while you are here
  const size = sizeOf(plan.map);
  const n = run.events.length;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `n` says the events changed
  const fold = useMemo(() => foldSpec(run.events), [run, n]);
  const tables = fold.order.length;
  const checked = (fold.check && !fold.check.ok) || fold.lanes.check.state === 'failed';
  const cost = plan.runs.slice(0, version).reduce((c, x) => c + x.job.costUsd, 0);
  const ok = run.outcome?.ok;
  const stopped = !ok && (run.halted || run.cancelled);

  const card = (() => {
    if (!ok) return null;
    if (next) {
      return <ApprovalCard kind="plan" state="done" title="The plan is ready" facts={null} done={{ text: next.kind === 'look' ? 'Asked for another look' : 'Asked for a change', rest: <>version <span className="k-num">{version}</span></> }} onApprove={() => {}} onOpen={() => setView('plan')} />;
    }
    if (!newest) return null;
    if (job.approvedAt || p.specApproved && p.status !== 'SPEC_READY') {
      return <ApprovalCard kind="plan" state="done" title="The plan is ready" facts={null} done={{ rest: countOf(size.pages, 'page', 'pages') }} onApprove={() => {}} onOpen={() => setView('build')} />;
    }
    if (p.status !== 'SPEC_READY') return null;
    return (
      <ApprovalCard
        kind="plan" state={plan.approving ? 'busy' : 'open'} enter={arrived}
        title="The plan is ready"
        facts={<>{countOf(size.pages, 'page', 'pages')} · {countOf(size.things, 'kind of thing', 'kinds of things')} · {countOf(size.details, 'detail', 'details')}</>}
        detail={`spec v${version} · ${size.pages} routes · ${tables} tables · ${size.details} columns · $${cost.toFixed(2)}`}
        onApprove={() => plan.approve(() => setView('build'))}
        onSecondary={plan.anotherLook}
      />
    );
  })();

  return (
    <>
      {run.kind === 'edit' && job.prompt && <YouMsg text={job.prompt} />}
      {run.kind === 'first' && run.watched && <Streamed text={INTRO} />}
      <Steps steps={stepItems(run.steps)} enter={run.watched} />
      {stopped && !next && (
        <div className="s-plan-notice">
          <Notice kind="info" action={newest && !plan.retrying ? { label: 'Carry on', onClick: plan.carryOn } : undefined}>Stopped. Everything made so far is kept.</Notice>
        </div>
      )}
      {run.outcome && !ok && !stopped && newest && (
        <ErrorCard
          title="The plan didn’t finish" enter={run.watched}
          sentence={checked ? 'The plan didn’t pass its checks, so it can’t be built yet.' : 'Studio couldn’t finish the plan, so it can’t be built yet.'}
          details={[run.error ?? run.outcome.summary, ...fold.issues.map((x) => `${x.where}: ${x.message}`)].join('\n')}
          context={`spec v${version} · ${job.status.toLowerCase()}`}
          onFix={plan.carryOn}
        />
      )}
      {ok && run.kind !== 'first' && <StudioLine text={`${run.outcome!.summary} That’s version ${version}.`} />}
      {card}
    </>
  );
}
