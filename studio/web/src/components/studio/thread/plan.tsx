'use client';

/**
 * The plan in the conversation (planning.html, technical-plan.html): after the interview's fold, each Plan (SPEC) job's steps,
 * Stop's note with "Carry on", what a change in words asked for and what Studio did, then the plan's one line ("Planned · 8
 * pages"), which the build's steps follow as one turn of work; an ErrorCard when it failed. "Approve the plan and build" waits
 * only for a plan that is truly waiting (an old project, or a build the API would not start: views.ts `shown`).
 *
 * `usePlanHost` (the frame, once) follows every Plan job of the project: one subscription each, told by a PlanRun
 * (plan-run.ts). So the run goes on, and stays in the thread, whatever view the panel shows; the Build view draws the newest
 * run's map and attaches it to that run, beside the build's. An app's map is the Brief's canvas (lib/studio/brief/canvas.ts,
 * what the Brief view drew) until the plan has pages of its own, and an app's first plan starts from it.
 */
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { type Brief, type DesignTokens, type Extras, kebab, lookFromTokens, type MapData, mapFromPlan, type PieceState, pascal, readSiteMap, screenOf, type SiteBrief, type Target, withDetails } from 'studio-shared';
import { ApprovalCard } from '@/components/kiln/approval';
import { ErrorCard } from '@/components/kiln/error-card';
import { StudioLine, YouMsg } from '@/components/kiln/msg';
import { Notice } from '@/components/kiln/notice';
import { Steps, type StepItem } from '@/components/kiln/steps';
import { toast } from '@/components/kiln/toast';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import { keys, useApproveSpec, useBrief, useEditSpec, useJobAction, useJobs, useSiteBrief, useSpecList, useSpecModel, useTryLook } from '@/lib/studio/api';
import { actionFailed } from '@/lib/studio/failure';
import { useRead } from '@/lib/studio/reads';
import { foldSitePlan, siteSize } from '@/lib/studio/site-plan';
import { foldSpec, type SpecState } from '@/lib/studio/spec-state';
import { roleBook, rolesIn, toneOf, type RoleTone } from '@/lib/studio/theater/roles';
import { useDetail } from '@/lib/studio/detail';
import { versionSaid } from '@/lib/studio/spec/versions';
import type { View } from '@/lib/studio/views';
import { briefMap, useCanvas } from '@/lib/studio/brief/canvas';
import { withOpenQuestions } from '@/lib/studio/brief/map-notes';
import { PlanRun, type RunStep, type Start } from './plan-run';
import { fresh, followJob, Line, Runs, Streamed, useQueuedWords } from './runs';
import { queuedKey } from '@/lib/use-kept-words';
import { SitePlanRun } from './site-plan-run';
import { detailsOf } from './build-run';

const INTRO = 'I’m planning each page where it sits on your map, starting with what the app keeps.';
const INTRO_KEPT = 'I’m planning each page where it sits on your map.';   // what the app keeps was made from the brief
const SITE_INTRO = 'I’m writing each page where it sits on your map, and choosing the look beside it.';

/**
 * The map of a plan as it stands: the Brief's canvas until the plan has pages (lib/studio/brief/canvas.ts: what the Brief view drew, from `made`, the data model and
 * the demo rows made from the Brief, wearing its look), then the plan's pages, in the same places. What the plan has told of the data model, the demo rows and the look
 * is drawn over what the Brief made. A record with no example rows lists its details instead, so what it keeps still fills in.
 */
function planMap(b: Brief, s: SpecState, made: Extras, look: DesignTokens | null, sample?: Record<string, Record<string, unknown>[]>): MapData {
  const entities = [...(made.model?.entities ?? []).filter((e) => !s.entities[e.model]), ...s.order.map((m) => s.entities[m])];
  const x = { seed: { counts: s.seed?.counts ?? made.seed?.counts, sample: sample ?? made.seed?.sample }, look: s.look?.design ?? look ?? undefined };
  if (!s.screens) return briefMap(b, false, null, { model: { entities }, seed: x.seed, look: x.look && lookFromTokens(x.look) });
  return withOpenQuestions(withDetails(mapFromPlan(b, s.screens, { roles: s.roles, entities }, x)), b, false);   // what the interview left undecided stays on the map (spec §11.1: the same map, from the Brief on)
}

/**
 * `giveBack`: words Studio couldn't take go back to the composer, with what they pointed at. `onward`: words that waited for a plan
 * that went on to build by itself (no plan gate) wait for the app instead (the build's queue).
 */
export function usePlanHost(slug: string, p: Project | undefined, giveBack: (text: string, target?: Target) => void, onward: (text: string, target?: Target) => void) {
  const qc = useQueryClient();
  const site = p?.kind === 'SITE';
  const planned = !!p && p.briefApproved;   // an app's and a website's plan are the same stage
  const jobsRead = useJobs(slug, planned);
  const { data: jobs } = jobsRead;
  const app = p?.kind === 'APP';
  const appBriefRead = useBrief(slug, undefined, app);   // one endpoint: the server answers with the brief the project has
  const siteBriefRead = useSiteBrief(slug, undefined, site);
  const { data: appBrief } = appBriefRead, { data: siteBrief } = siteBriefRead;
  const read = useRead(site ? siteBriefRead : appBriefRead, jobsRead);   // what the plan and the build draw from; the views say when it is not there
  const running = p?.status === 'SPECCING' || p?.status === 'READY';
  const { data: model } = useSpecModel(slug, app && planned && !running);
  const { mutate: act, isPending: retrying } = useJobAction(slug);
  const { mutate: editSpec, mutateAsync: editSpecAsync } = useEditSpec(slug);
  const { mutate: approveSpec, isPending: approvePending, isSuccess: approved } = useApproveSpec(slug);
  const { mutate: tryLook } = useTryLook(slug);
  const [store] = useState(() => new Runs<PlanRun>());
  const version = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const words = useQueuedWords(giveBack, queuedKey(slug, 'plan'));
  const { pending, setPending, returnQueued } = words;

  const specs = useMemo(() => (jobs ?? []).filter((j) => j.kind === 'SPEC').sort((a, b) => a.number - b.number), [jobs]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` says the runs changed
  const list = useMemo(() => specs.flatMap((j) => { const r = store.get(j.id); return r ? [{ job: j, run: r }] : []; }), [specs, store, version]);
  const newest = list[list.length - 1] ?? null;
  // an app's spec versions are what the picker lists: each is a passed Plan, Build or Change job, and every number the thread says is its rank there. A plan's own `done`
  // says its number; the list is read only for one that doesn't (an older run), not on every view
  const unnumbered = list.some((x) => x.run.outcome?.ok && x.run.outcome.version === undefined);
  const [versionList, behind] = useSpecList(slug, app && planned && unnumbered);
  const versions = versionList.data?.versions;
  const reading = versionList.isFetching;

  /*
   * The plan's map: the newest run that has pages (a run that starts again from nothing keeps the last plan until it has its
   * own), else the newest. It is made again only when what it is made of changes, so an event that changes nothing on it
   * (a lane, the cost, a layout only the composers see) redraws nothing.
   */
  const from = [...list].reverse().find((x) => x.run.hasPages)?.run ?? newest?.run;
  const seen = from?.events.length ?? 0;   // a run's events only grow: their count says when to fold again
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `seen` stands for the events
  const fold = useMemo(() => (site ? null : foldSpec(from?.events ?? [])), [from, seen, site]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `seen` stands for the events
  const siteFold = useMemo(() => (site ? foldSitePlan(from?.events ?? []) : null), [from, seen, site]);
  const brief = site ? siteBrief?.data : app ? appBrief?.data : undefined, sample = model?.seed.sample;   // until the project says which it is, there is no brief to draw
  // what the Brief view drew for the approved Brief: an app's map until the plan has pages of its own, and where its first plan starts
  const canvas = useCanvas(app ? (brief as Brief | undefined) : undefined, false, null, jobs);
  const made = canvas?.made, tokens = canvas?.tokens ?? null, known = !!jobs;
  const shape = useMemo(() => JSON.stringify(fold ? [fold.screens, fold.roles, fold.order.map((m) => fold.entities[m]), fold.seed?.counts, fold.look?.design] : null), [fold]);
  const unwritten = !list.some((x) => x.run.outcome?.ok);   // until a plan has passed, it may still reach the pages it has not written
  // drawn once the jobs are read too, so the run the map is drawn for is there on its first frame (it is made as the jobs are read: below)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `shape` is everything of the plan's that an app's map is made of
  const appMap = useMemo(() => (brief && fold && made && known ? planMap(brief as Brief, fold, made, tokens, sample) : null), [brief, sample, shape, made, tokens, known]);
  // the canvas's pieces as the Brief view draws them (planned once the Brief says enough about them), and its look, for the first plan to start from
  const start = useMemo((): Start | null => (canvas ? {
    pieces: Object.fromEntries([...canvas.data.nodes.map((n) => n.id), ...canvas.data.records.map((r) => `rec:${r.id}`)].map((id): [string, PieceState] => [id, canvas.settled.has(id) ? 'planned' : 'raw'])),
    look: canvas.look, entities: canvas.made.model?.entities ?? [], preparing: canvas.preparing,
  } : null), [canvas?.data, canvas?.settled, canvas?.look, canvas?.made, canvas?.preparing]);   // eslint-disable-line react-hooks/exhaustive-deps -- its parts are what it is made of
  // a website's map is made again when its plan, its look or its brief change (an event, an edit), never on a render; and it is the
  // same map while what it draws is the same (a layout only the composers see changes nothing on it)
  const siteRead = useMemo(() => (brief && siteFold ? readSiteMap(brief as SiteBrief, siteFold.plan, siteFold.look, unwritten) : null), [brief, siteFold, unwritten]);
  const siteKey = useMemo(() => (siteRead ? JSON.stringify(siteRead.data) : ''), [siteRead]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the map's own words are its identity
  const siteStable = useMemo(() => siteRead, [siteKey]);
  const unreadable = !!siteStable?.bad;
  useEffect(() => { if (siteStable?.bad) console.error('The site’s plan didn’t read, so the map shows the brief’s pages:', siteStable.bad); }, [siteStable?.bad]);   // once per plan that doesn't
  const siteMap = useMemo(() => (siteStable && brief ? withOpenQuestions(siteStable.data, brief as SiteBrief, true) : siteStable?.data ?? null), [siteStable, brief]);
  const map = site ? siteMap : appMap;
  // each planned page's role, as the canvas colours its card (lib/studio/theater/world.ts: the page's own roles, else its area's; a public page has none)
  const screens = fold?.screens ?? null, specRoles = fold?.roles;
  const pageTones = useMemo((): Record<string, RoleTone | null> => {
    if (!screens || !app) return {};
    const book = roleBook(brief as Brief | undefined, specRoles);
    return Object.fromEntries(screens.pages.map((pg) => {
      const area = screens.surfaces[pg.surface], role = rolesIn(pg.roles ?? (area?.access === 'public' ? '' : area?.access))[0];
      return [pg.id, role ? toneOf(book, role) : null];
    }));
  }, [screens, specRoles, brief, app]);

  const latest = useRef({ map, brief, start });
  useLayoutEffect(() => { latest.current = { map, brief, start }; });

  // one subscription per Plan job, made once (once the brief is there to name the records), kept for the page's life. Made before the frame is painted, so the
  // Build view's map is drawn for its run from its first frame (a map with no run would be drawn raw)
  const ids = specs.map((j) => j.id).join(' ');
  const ready = !!brief;
  useLayoutEffect(() => {
    if (!ready) return;
    store.sync(specs, (j, prev, changed) => {
      const b = () => latest.current.brief as Brief | undefined;
      const board = {
        data: () => latest.current.map, recOf: (m: string) => b()?.records?.find((r) => pascal(r.label) === m || pascal(r.key) === m)?.key ?? null,
        canvas: () => latest.current.start, was: (page: { id: string; title: string }) => { const at = b() && screenOf(b()!, page); return at ? kebab(at.key) : null; },
      };
      const run = site ? new SitePlanRun(j.id, j.prompt, board, prev?.pieces, prev?.worn, changed) : new PlanRun(j.id, j.prompt, board, prev?.pieces, prev?.worn, changed);
      const off = followJob(j.id, (e, burst) => {
        run.push(e, burst);
        if (e.type !== 'done') return;
        for (const k of [keys.project(slug), keys.jobs(slug), keys.spec(slug)]) void qc.invalidateQueries({ queryKey: k });
        if (!e.ok && !burst && fresh(e)) returnQueued();   // a run that fails now gives words back; a failure replayed on load is old news
      });
      return { run, off };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the ids say which jobs there are
  }, [ids, ready, slug, qc, store, returnQueued, site]);
  useEffect(() => () => store.close(), [store]);

  // words sent while it planned: shown until their job is in the thread, sent (together) once the plan is ready; a plan that is built by
  // itself hands them to the build, which makes them a change once the app runs
  const sending = useRef(false);
  const goneOn = !!p && BUILT.has(p.status) && !!newest?.run.outcome?.ok;
  useEffect(() => {
    if (!pending || pending.sent || !goneOn) return;
    setPending(null);
    onward(pending.texts.join('\n'), pending.target);
  }, [pending, goneOn, setPending, onward]);
  useEffect(() => {
    if (!pending || pending.sent || p?.status !== 'SPEC_READY' || sending.current) return;
    sending.current = true;
    const text = pending.texts.join('\n');
    editSpec(pending.target ? { prompt: text, target: pending.target } : text, {
      onSuccess: () => setPending({ texts: [text], sent: true, target: pending.target }),
      onError: (e) => { toast.error(actionFailed(e, 'Studio couldn’t start that change.')); setPending(null); words.latest.current.giveBack(text, pending.target); },
      onSettled: () => { sending.current = false; },
    });
  }, [pending, p?.status, editSpec, setPending, words.latest]);

  const waiting = useMemo(() => (pending && !specs.some((j) => j.prompt === pending.texts.join('\n')) ? pending.texts : null), [pending, specs]);
  return useMemo(() => ({
    slug,
    runs: list,
    newest,
    /** The number of the spec version a Plan job made (its rank among the app's passed jobs, as the picker lists it); none for a job that did not pass, or before the list is read. */
    versionOf: (jobId: string): number | undefined => versions?.find((v) => v.jobId === jobId)?.version,
    /**
     * Whether that list can be trusted for a job whose `done` did not say its version (an older run): not while it is being read, and not while the
     * list that was read lacks the job and is being read again (a job that passed a moment ago). Such a line waits; it never grows.
     */
    lookup: (jobId: string): 'loading' | 'ready' | 'failed' => (!app || !planned ? 'ready'
      : !versions ? (versionList.error ? 'failed' : 'loading')
      : !versions.some((v) => v.jobId === jobId) && (reading || behind || jobs?.find((j) => j.id === jobId)?.status !== 'PASSED') ? 'loading' : 'ready'),
    /** Words waiting for the plan, each as it was sent, and what they pointed at. */
    pending: waiting,
    pendingTarget: pending?.target,
    map,
    /** Each planned page's role colour by its id, as the canvas has it (none for a website, a page everyone sees, or before the plan has pages). */
    pageTones,
    /** The brief and the jobs this is made from: loading, or why not. */
    read,
    /** A website's plan did not read (an event that doesn't fit it): the map is the brief's pages. */
    unreadable,
    /** A website's look, as the plan has it so far (its typefaces are loaded for the map). */
    look: siteFold?.look ?? null,
    /** Stop the run: what is made is kept; words waiting for it go back to the composer. */
    stop: () => {
      const n = newest;
      if (!n?.run.live || retrying) return;
      act({ id: n.job.id, action: 'cancel' }, { onSuccess: () => { n.run.halt(); returnQueued(); }, onError: (e) => toast.error(actionFailed(e, 'Studio couldn’t stop.', 'This run isn’t here any more.')) });
    },
    carryOn: () => { if (newest && !retrying) act({ id: newest.job.id, action: 'retry' }, { onError: (e) => toast.error(actionFailed(e, 'Studio couldn’t carry on.', 'This run isn’t here any more.')) }); },
    retrying,
    /** A change in words: re-plans what it touches. `target`: what they pointed at. Resolves false when it couldn't start. */
    edit: (text: string, target?: Target) => editSpecAsync(target ? { prompt: text, target } : text).then(() => true, (e) => { toast.error(actionFailed(e, 'Studio couldn’t start that change.')); return false; }),
    /** Words sent while Studio plans: shown now, sent when the plan is ready (several go as one change). */
    queue: words.queue,
    /** Approves the plan and queues its build; `onDone` is given what the approval made (the build's job). */
    approve: (onDone: (r: { spec: Job; job: Job }) => void) => approveSpec(undefined, { onSuccess: (r) => onDone(r), onError: (e) => toast.error(actionFailed(e, 'The plan wasn’t approved.')) }),
    approving: approvePending || approved,
    anotherLook: () => tryLook(undefined, { onError: (e) => toast.error(actionFailed(e, 'Another look couldn’t start.')) }),
  }), [slug, list, newest, versions, reading, behind, jobs, app, planned, versionList.error, waiting, pending?.target, map, pageTones, read, unreadable, siteFold, act, retrying, editSpecAsync, approveSpec, approvePending, approved, tryLook, returnQueued, words.queue]);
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

/** A number and its noun ("1 page", "8 pages"), the number in Kiln's figures. */
export const countOf = (n: number, one: string, many: string) => <><span className="k-num">{n}</span> {n === 1 ? one : many}</>;

/** The plan's part of the thread: every Plan job in turn, then the words waiting for the plan to be ready. */
export function PlanThread({ project: p, setView }: { project: Project | undefined; setView: (v: View) => void }) {
  const plan = usePlan();
  if (!p) return null;
  // once the build has its plan, the plans before the newest are put away, and the newest is its one line, "Planned · 8 pages"
  // (building.html, first-build.html), unless it is being made, or was made while you watched: then its steps and the build's are one turn
  const folded = p.specApproved && BUILT.has(p.status);
  return (
    <>
      {plan.runs.map(({ job, run }, i) => (folded && i < plan.runs.length - 1 ? null
        : <Turn key={job.id} job={job} run={run} index={i + 1} next={plan.runs[i + 1]?.run} newest={i === plan.runs.length - 1} folded={folded} project={p} setView={setView} />))}
      {plan.pending?.map((t, i) => <YouMsg key={i} text={t} target={i === plan.pending!.length - 1 ? plan.pendingTarget : undefined} />)}
    </>
  );
}

const BUILT = new Set<Project['status']>(['BUILDING', 'FAILED', 'LIVE', 'STOPPED', 'ARCHIVED']);

function Turn({ job, run, index, next, newest, folded, project: p, setView }: { job: Job; run: PlanRun; index: number; next?: PlanRun; newest: boolean; folded: boolean; project: Project; setView: (v: View) => void }) {
  const plan = usePlan();
  const { enterBuild } = useWorkspace();
  const [detail] = useDetail();
  useSyncExternalStore(run.subscribe, run.snapshot, run.snapshot);   // its steps tick here, not in the frame
  const [arrived] = useState(() => !run.outcome);   // the card rises in only when the plan becomes ready while you are here
  const site = p.kind === 'SITE';
  const size = sizeOf(plan.map), pieces = siteSize(plan.map);
  const n = run.events.length;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `n` says the events changed
  const fold = useMemo(() => (site ? null : foldSpec(run.events)), [run, n, site]);
  const tables = fold?.order.length ?? 0;
  const checked = run instanceof SitePlanRun ? run.checkFailed : !!fold && ((fold.check && !fold.check.ok) || fold.lanes.check.state === 'failed');
  const sizes = site ? <>{countOf(pieces.pages, 'page', 'pages')} · {countOf(pieces.sections, 'section', 'sections')} · {countOf(pieces.forms, 'form', 'forms')}</>
    : <>{countOf(size.pages, 'page', 'pages')} · {countOf(size.things, 'kind of thing', 'kinds of things')} · {countOf(size.details, 'detail', 'details')}</>;
  const cost = plan.runs.slice(0, index).reduce((c, x) => c + x.job.costUsd, 0);
  const ok = run.outcome?.ok;
  // an app's number is the picker's for this job: its `done` says it, else the list does (and the line waits for the list: it never grows); a run that
  // did not pass has none. A website's plan keeps its own count of plans.
  const said = site ? index : ok ? versionSaid(run.outcome!.version, plan.versionOf(job.id), plan.lookup(job.id)) : undefined;
  const version = typeof said === 'number' ? said : undefined;
  const specTag = version === undefined ? 'spec' : <>spec v<span className="k-num">{version}</span></>;
  const stopped = !ok && (run.halted || run.cancelled);
  const say = run instanceof SitePlanRun ? run.say : null;   // what the plan says of its own choices: after Studio's intro, before the steps (site-plan.html)

  const card = (() => {
    if (!ok || said === 'wait') return null;
    if (next) {
      return <ApprovalCard kind="plan" state="done" title="The plan is ready" facts={null} done={{ text: next.kind === 'look' ? 'Asked for another look' : 'Asked for a change', rest: version === undefined ? undefined : <>version <span className="k-num">{version}</span></> }} onApprove={() => {}} onOpen={() => setView('build')} />;
    }
    if (!newest) return null;
    if (job.approvedAt || p.specApproved && p.status !== 'SPEC_READY') {
      return <ApprovalCard kind="plan" state="done" title="The plan is ready" facts={null} done={{ text: 'Planned', rest: detail === 'technical' ? (site ? <>plan v<span className="k-num">{version}</span></> : specTag) : countOf(site ? pieces.pages : size.pages, 'page', 'pages') }} onApprove={() => {}} onOpen={() => setView('build')} />;
    }
    if (p.status !== 'SPEC_READY') return null;
    return (
      <ApprovalCard
        kind="plan" state={plan.approving ? 'busy' : 'open'} enter={arrived}
        title="The plan is ready"
        facts={sizes}
        detail={site ? `plan v${version} · ${pieces.pages} pages · ${pieces.sections} sections · ${pieces.forms} forms · $${cost.toFixed(2)}`
          : `${version === undefined ? 'spec' : `spec v${version}`} · ${size.pages} routes · ${tables} tables · ${size.details} columns · $${cost.toFixed(2)}`}
        // an app's build takes the stage (`enterBuild`: the Build view at once, the conversation sliding away); a website's opens its Build view
        onApprove={() => plan.approve((r) => (site ? setView('build') : enterBuild({ job: r.job, project: { specApproved: true, status: 'BUILDING' } })))}
        onSecondary={plan.anotherLook}
      />
    );
  })();

  if (folded && !run.live && !run.watched) return card;
  return (
    <>
      {run.kind === 'edit' && job.prompt && <YouMsg text={job.prompt} target={job.target ?? undefined} />}
      {run.kind === 'first' && run.watched && <Streamed text={site ? SITE_INTRO : run.kept ? INTRO_KEPT : INTRO} />}
      {say && <Line text={say} stream={run.watched} />}
      <Steps steps={stepItems(run.steps)} enter={run.watched} />
      {stopped && !next && (
        <div className="s-plan-notice">
          <Notice kind="info" action={newest && !plan.retrying ? { label: 'Carry on', onClick: plan.carryOn } : undefined}>Stopped. Everything made so far is kept.</Notice>
        </div>
      )}
      {run.outcome && !ok && !stopped && newest && (
        <ErrorCard
          title="The plan didn’t finish" enter={run.watched} piece={{ key: `job:${job.id}`, label: 'The failed plan' }}
          sentence={checked ? 'The plan didn’t pass its checks, so it can’t be built yet.' : 'Studio couldn’t finish the plan, so it can’t be built yet.'}
          details={detailsOf(run.error ?? run.outcome.summary, ...(fold?.issues.map((x) => `${x.where}: ${x.message}`) ?? []))}
          // a run that did not pass is not a version: an app's says so; a website's plan keeps its count
          context={`${site ? `plan v${index}` : 'not a version'} · ${job.status === 'CANCELLED' ? 'stopped' : job.status.toLowerCase()}`}
          onFix={plan.carryOn}
        />
      )}
      {ok && run.kind !== 'first' && said !== 'wait' && <StudioLine text={version === undefined ? run.outcome!.summary : `${run.outcome!.summary} That’s version ${version}.`} />}
      {card}
    </>
  );
}
