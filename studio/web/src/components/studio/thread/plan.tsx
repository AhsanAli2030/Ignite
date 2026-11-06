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
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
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
const BURST = 300;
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

/** The project's Plan runs, one per Plan job, each with its subscription: React reads them through `subscribe`. */
class Runs {
  private all = new Map<string, { run: PlanRun; off: () => void }>();
  private subs = new Set<() => void>();
  private version = 0;
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.version;
  changed = () => { this.version++; this.subs.forEach((f) => f()); };
  get = (id: string) => this.all.get(id)?.run;
  /** Runs for the jobs that have none yet, in order: each starts from where the one before it left the map. */
  sync(jobs: Job[], make: (job: Job, prev: PlanRun | null) => { run: PlanRun; off: () => void }) {
    let prev: PlanRun | null = null;
    for (const j of jobs) {
      const have = this.all.get(j.id);
      if (!have) { const x = make(j, prev); this.all.set(j.id, x); x.run.subscribe(this.changed); prev = x.run; this.changed(); } else prev = have.run;
    }
  }
  close() { for (const x of this.all.values()) x.off(); this.all.clear(); }
}

export function usePlanHost(slug: string, p: Project | undefined) {
  const qc = useQueryClient();
  const app = p?.kind === 'APP' && p.briefApproved;
  const { data: jobs } = useJobs(slug, !!app);
  const { data: briefView } = useBrief(slug);
  const running = p?.status === 'SPECCING' || p?.status === 'READY';
  const { data: model } = useSpecModel(slug, !!app && !running);
  const action = useJobAction(slug);
  const editSpec = useEditSpec(slug);
  const approveSpec = useApproveSpec(slug);
  const tryLook = useTryLook(slug);
  const [store] = useState(() => new Runs());
  useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);

  const specs = (jobs ?? []).filter((j) => j.kind === 'SPEC').sort((a, b) => a.number - b.number);
  const list = specs.flatMap((j) => { const r = store.get(j.id); return r ? [{ job: j, run: r }] : []; });
  const newest = list[list.length - 1] ?? null;

  /*
   * The plan's map: the newest run that has pages (a run that starts again from nothing keeps the last plan until it has its
   * own), else the newest. It is made again only when what it is made of changes, so an event that changes nothing on it
   * (a lane, the cost) redraws nothing.
   */
  const from = [...list].reverse().find((x) => hasPages(x.run))?.run ?? newest?.run;
  const fold = foldSpec(from?.events ?? []);
  const brief = briefView?.data, sample = model?.seed.sample;
  const shape = JSON.stringify([fold.screens, fold.roles, fold.order.map((m) => fold.entities[m]), fold.seed?.counts, fold.look?.design]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `shape` is everything the map is made of
  const map = useMemo(() => (brief ? planMap(brief, fold, sample) : null), [brief, sample, shape]);
  const latest = useRef({ map, brief });
  useLayoutEffect(() => { latest.current = { map, brief }; });

  // one subscription per Plan job, made once, kept for the page's life
  const ids = specs.map((j) => j.id).join(' ');
  useEffect(() => {
    store.sync(specs, (j, prev) => {
      const board = { data: () => latest.current.map, recOf: (m: string) => latest.current.brief?.records.find((r) => pascal(r.label) === m || pascal(r.key) === m)?.key ?? null };
      const run = new PlanRun(j.id, j.prompt, board, prev?.pieces, prev?.worn);
      let burst = true, timer = 0;
      const stop = subscribeJob(j.id, (e) => {
        if (burst) { clearTimeout(timer); timer = window.setTimeout(() => { burst = false; }, BURST); }
        run.push(e, burst);
        if (e.type === 'done') for (const k of [keys.project(slug), keys.jobs(slug), keys.spec(slug)]) void qc.invalidateQueries({ queryKey: k });
      });
      return { run, off: () => { clearTimeout(timer); stop(); } };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the ids say which jobs there are
  }, [ids, slug, qc, store]);
  useEffect(() => () => store.close(), [store]);

  // words sent while it planned: shown until their job is in the thread, sent once the plan is ready
  const [pending, setPending] = useState<{ text: string; sent: boolean } | null>(null);
  const sending = useRef(false);
  useEffect(() => {
    if (!pending || pending.sent || p?.status !== 'SPEC_READY' || sending.current) return;
    sending.current = true;
    editSpec.mutate(pending.text, {
      onSuccess: () => setPending({ ...pending, sent: true }),
      onError: () => { toast.error('Studio couldn’t start that change.'); setPending(null); },
      onSettled: () => { sending.current = false; },
    });
  }, [pending, p?.status, editSpec]);

  return {
    slug,
    runs: list,
    newest,
    pending: pending && !specs.some((j) => j.prompt === pending.text) ? pending.text : null,
    map,
    /** Stop the run: what is made is kept. */
    stop: () => {
      const n = newest;
      if (!n?.run.live) return;
      action.mutate({ id: n.job.id, action: 'cancel' }, { onSuccess: () => n.run.halt(), onError: () => toast.error('Studio couldn’t stop.') });
    },
    carryOn: () => { if (newest) action.mutate({ id: newest.job.id, action: 'retry' }, { onError: () => toast.error('Studio couldn’t carry on.') }); },
    retrying: action.isPending,
    /** A change in words: re-plans what it touches. Resolves false when it couldn't start. */
    edit: (text: string) => editSpec.mutateAsync(text).then(() => true, () => { toast.error('Studio couldn’t start that change.'); return false; }),
    /** Words sent while Studio plans: shown now, sent when the plan is ready. */
    queue: (text: string) => setPending({ text, sent: false }),
    approve: (onDone: () => void) => approveSpec.mutate(undefined, { onSuccess: onDone, onError: () => toast.error('The plan wasn’t approved.') }),
    approving: approveSpec.isPending || approveSpec.isSuccess,
    anotherLook: () => tryLook.mutate(undefined, { onError: () => toast.error('Another look couldn’t start.') }),
  };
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

/** Studio's opening line, written in word by word the first time it is said. */
function Intro() {
  const words = INTRO.split(' ');
  const [n, setN] = useState(matchMedia('(prefers-reduced-motion: reduce)').matches ? words.length : 0);
  useEffect(() => {
    if (n >= words.length) return;
    const t = window.setTimeout(() => setN(n + 1), 32);
    return () => clearTimeout(t);
  }, [n, words.length]);
  return <StudioLine text={words.slice(0, n).join(' ')} streaming={n < words.length} />;
}

const plural = (n: number, one: string, many: string) => <><span className="k-num">{n}</span> {n === 1 ? one : many}</>;

/** The plan's part of the thread: every Plan job in turn, then the words waiting for the plan to be ready. */
export function PlanThread({ project: p, setView }: { project: Project | undefined; setView: (v: View) => void }) {
  const plan = usePlan();
  if (!p || p.kind !== 'APP') return null;
  return (
    <>
      {plan.runs.map(({ job, run }, i) => <Turn key={job.id} job={job} run={run} version={i + 1} next={plan.runs[i + 1]?.run} newest={i === plan.runs.length - 1} project={p} setView={setView} />)}
      {plan.pending && <YouMsg text={plan.pending} />}
    </>
  );
}

function Turn({ job, run, version, next, newest, project: p, setView }: { job: Job; run: PlanRun; version: number; next?: PlanRun; newest: boolean; project: Project; setView: (v: View) => void }) {
  const plan = usePlan();
  const [arrived] = useState(() => !run.outcome);   // the card rises in only when the plan becomes ready while you are here
  const size = sizeOf(plan.map);
  const tables = foldSpec(run.events).order.length;
  const cost = plan.runs.slice(0, version).reduce((n, x) => n + x.job.costUsd, 0);
  const ok = run.outcome?.ok;
  const stopped = !ok && (run.halted || run.cancelled);

  const card = (() => {
    if (!ok) return null;
    if (next) {
      return <ApprovalCard kind="plan" state="done" title="The plan is ready" facts={null} done={{ text: next.kind === 'look' ? 'Asked for another look' : 'Asked for a change', rest: <>version <span className="k-num">{version}</span></> }} onApprove={() => {}} onOpen={() => setView('plan')} />;
    }
    if (!newest) return null;
    if (job.approvedAt || p.specApproved && p.status !== 'SPEC_READY') {
      return <ApprovalCard kind="plan" state="done" title="The plan is ready" facts={null} done={{ rest: plural(size.pages, 'page', 'pages') }} onApprove={() => {}} onOpen={() => setView('build')} />;
    }
    if (p.status !== 'SPEC_READY') return null;
    return (
      <ApprovalCard
        kind="plan" state={plan.approving ? 'busy' : 'open'} enter={arrived}
        title="The plan is ready"
        facts={<>{plural(size.pages, 'page', 'pages')} · {plural(size.things, 'kind of thing', 'kinds of things')} · {plural(size.details, 'detail', 'details')}</>}
        detail={`spec v${version} · ${size.pages} routes · ${tables} tables · ${size.details} columns · $${cost.toFixed(2)}`}
        onApprove={() => plan.approve(() => setView('build'))}
        onSecondary={plan.anotherLook}
      />
    );
  })();

  return (
    <>
      {run.kind === 'edit' && job.prompt && <YouMsg text={job.prompt} />}
      {run.kind === 'first' && run.watched && <Intro />}
      <Steps steps={stepItems(run.steps)} enter={run.watched} />
      {stopped && !next && (
        <div className="s-plan-notice">
          <Notice kind="info" action={newest && !plan.retrying ? { label: 'Carry on', onClick: plan.carryOn } : undefined}>Stopped. Everything made so far is kept.</Notice>
        </div>
      )}
      {run.outcome && !ok && !stopped && newest && (
        <ErrorCard
          title="The plan didn’t finish" enter={run.watched}
          sentence="The plan didn’t pass its checks, so it can’t be built yet."
          details={[run.error ?? run.outcome.summary, ...foldSpec(run.events).issues.map((x) => `${x.where}: ${x.message}`)].join('\n')}
          context={`spec v${version} · ${job.status.toLowerCase()}`}
          onFix={plan.carryOn}
        />
      )}
      {ok && run.kind !== 'first' && <StudioLine text={`${run.outcome!.summary} That’s version ${version}.`} />}
      {card}
    </>
  );
}
