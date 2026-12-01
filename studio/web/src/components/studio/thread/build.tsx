'use client';

/**
 * The build in the conversation (building.html, first-build.html, needs-help.html, technical-build.html): after the plan's
 * part, each build's steps (a page each, the checks, the start), Stop's note with Carry on, the ErrorCard when it needs help
 * (Fix it for me, Try again), and the line that says the app is running.
 *
 * `useBuildHost` (the frame, once) follows every Build job of the project: one subscription each, told by a BuildRun
 * (build-run.ts). So the build goes on, and stays in the thread, whatever view the panel shows; the Build view draws a run's
 * map and attaches it. A build that continues another (`job.ref`: Fix it for me, Carry on) is told in that one's turn, on the
 * same steps.
 */
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { MapData, Target } from 'studio-shared';
import { ErrorCard } from '@/components/kiln/error-card';
import { StudioLine, YouMsg } from '@/components/kiln/msg';
import { Notice } from '@/components/kiln/notice';
import { Steps, type StepItem } from '@/components/kiln/steps';
import { toast } from '@/components/kiln/toast';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import { keys, useJobAction, useJobs, useRequestChange } from '@/lib/studio/api';
import { actionFailed } from '@/lib/studio/failure';
import type { View } from '@/lib/studio/views';
import { BuildRun, detailsOf, errorSentence, type BuildStep, type StepSub } from './build-run';
import { fresh, followJob, Line, Runs, useQueuedWords } from './runs';
import { queuedKey } from '@/lib/use-kept-words';
import { SiteBuildRun } from './site-build-run';
import { PageCount } from './page-count';
import { usePlan } from './plan';

const RUNNING = 'It’s running. Try it, then tell me what to change.';
/** Builds in sandboxes: a finished project runs in its owner's browser (the App view's Open). */
const IN_BROWSER = 'It’s built. Open it to try it in your browser, then tell me what to change.';
const ASLEEP = 'It’s built and asleep. Wake it to try it, then tell me what to change.';
const LATER = 'I’ll make that change once the build is done.';
/** A build needs help this many times before Try again is gone (Technical: "attempt 1 of 3"). */
const ATTEMPTS = 3;

type Entry = { job: Job; run: BuildRun };
/** One build in the thread: its first run, and the runs that continued it. */
export type Turn = { runs: Entry[] };

/** `giveBack`: words Studio couldn't take go back to the composer, with what they pointed at. `map`: the plan's map, which names a website's pages. */
export function useBuildHost(slug: string, p: Project | undefined, giveBack: (text: string, target?: Target) => void, map: MapData | null = null) {
  const qc = useQueryClient();
  const site = p?.kind === 'SITE';
  const { data: jobs } = useJobs(slug, !!p?.specApproved);
  const { mutate: act, isPending: acting, variables: doing } = useJobAction(slug);
  const { mutate: requestChange } = useRequestChange(slug);
  const [store] = useState(() => new Runs<BuildRun>());
  const version = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const nodes = useRef(map?.nodes ?? []);
  // a website's pages are told by path and named by the plan's keys, which the plan may still be choosing: when the map's pages
  // change, every run tells itself again with them
  useLayoutEffect(() => {
    nodes.current = map?.nodes ?? [];
    if (site) store.each((r) => r.reread());
  }, [map, site, store]);

  const builds = useMemo(() => (jobs ?? []).filter((j) => j.kind === 'BUILD').sort((a, b) => a.number - b.number), [jobs]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` says the runs changed
  const list = useMemo(() => builds.flatMap((j) => { const r = store.get(j.id); return r ? [{ job: j, run: r }] : []; }), [builds, store, version]);
  const turns = useMemo(() => {
    const out: Turn[] = [];
    for (const x of list) {
      const into = x.job.ref ? out.find((t) => t.runs.some((r) => r.job.id === x.job.ref)) : undefined;
      if (into) into.runs.push(x); else out.push({ runs: [x] });
    }
    return out;
  }, [list]);
  const newest = list[list.length - 1] ?? null;

  // words sent while it builds: shown now, sent as a change once the app runs; back to the composer if it doesn't
  const { pending, setPending, latest, returnQueued, queue } = useQueuedWords(giveBack, queuedKey(slug, 'build'));

  // one subscription per Build job, made once (once the project's name is there for "Start …"), kept for the page's life
  const ids = builds.map((j) => j.id).join(' ');
  const name = p?.name ?? '';
  useEffect(() => {
    if (!name) return;
    store.sync(builds, (j, _prev, changed) => {
      const base = j.ref ? store.get(j.ref) ?? null : null;   // its base's pages are read as they arrive
      const run = site ? new SiteBuildRun(j.id, name, base, changed, () => nodes.current) : new BuildRun(j.id, name, base, changed);
      const stop = followJob(j.id, (e, burst) => {
        run.push(e, burst);
        if (e.type !== 'done') return;
        for (const k of [keys.project(slug), keys.jobs(slug), keys.spec(slug)]) void qc.invalidateQueries({ queryKey: k });
        if (!e.ok && !burst && fresh(e)) returnQueued();   // a run that fails now gives words back; a failure replayed on load is old news
      });
      return { run, off: () => { stop(); run.dispose(); } };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the ids say which jobs there are
  }, [ids, name, slug, qc, store, returnQueued, site]);
  useEffect(() => () => store.close(), [store]);

  const sending = useRef(false);
  useEffect(() => {
    if (!pending || pending.sent || p?.status !== 'LIVE' || sending.current) return;
    sending.current = true;
    const text = pending.texts.join('\n');
    requestChange(pending.target ? { prompt: text, target: pending.target } : text, {
      onSuccess: () => setPending({ texts: pending.texts, sent: true, target: pending.target }),
      onError: (e) => { toast.error(actionFailed(e, 'Studio couldn’t start that change.')); setPending(null); latest.current.giveBack(text, pending.target); },
      onSettled: () => { sending.current = false; },
    });
  }, [pending, p?.status, requestChange, setPending, latest]);

  // Try again while tries are left: the builds that needed help since the last one that ran
  const tries = useMemo(() => {
    const since = builds.slice(builds.findLastIndex((j) => j.status === 'PASSED') + 1);
    return Math.max(0, ATTEMPTS - since.filter((j) => j.status === 'FAILED').length);
  }, [builds]);

  return useMemo(() => ({
    slug,
    runs: list,
    turns,
    newest,
    /** Words sent while it builds or needs help, as they were sent, until their change is in the thread; `waiting` while they wait for the app to run. */
    words: pending && !(pending.sent && jobs?.some((j) => j.kind === 'CHANGE' && j.prompt === pending.texts.join('\n'))) ? pending.texts : null,
    waiting: !!pending && !pending.sent,
    /** What the words in `words` pointed at. */
    target: pending?.target,
    tries,
    /** Which action is on its way: Fix it for me and Carry on are `continue`, Try again is `retry`. */
    acting: acting ? doing?.action ?? null : null,
    /** Stop the build: what is made is kept; words waiting for it go back to the composer. */
    stop: () => {
      const n = newest;
      if (!n?.run.live || acting) return;
      act({ id: n.job.id, action: 'cancel' }, { onSuccess: () => { n.run.halt(); returnQueued(); }, onError: (e) => toast.error(actionFailed(e, 'Studio couldn’t stop.', 'This run isn’t here any more.')) });
    },
    /** Fix it for me, Carry on: it goes on from the pages it had. */
    fix: () => { if (newest && !acting) act({ id: newest.job.id, action: 'continue' }, { onError: (e) => toast.error(actionFailed(e, 'Studio couldn’t carry on.', 'This run isn’t here any more.')) }); },
    retry: () => { if (newest && !acting) act({ id: newest.job.id, action: 'retry' }, { onError: (e) => toast.error(actionFailed(e, 'Studio couldn’t try again.', 'This run isn’t here any more.')) }); },
    /** A page named in a step: light its node on the map a moment (an app's canvas flies to it: build-canvas.tsx `SHOW_PAGE`). */
    show: (id: string) => { const r = list.find((x) => x.run.attached)?.run; if (r) r.light(id); else window.dispatchEvent(new CustomEvent('studio:show-page', { detail: id })); },
    /** Words sent while Studio builds (or while it needs help): shown now, made as a change when the app runs (several go as one). */
    queue,
  }), [slug, list, turns, newest, pending, jobs, tries, acting, doing, act, returnQueued, queue]);
}

export type BuildHost = ReturnType<typeof useBuildHost>;
export const BuildContext = createContext<BuildHost | null>(null);
export function useBuild(): BuildHost {
  const h = useContext(BuildContext);
  if (!h) throw new Error('useBuild is for components inside <WorkspaceFrame>');
  return h;
}

const subOf = (s: StepSub | null): ReactNode => {
  if (!s) return undefined;
  if (s.kind === 'fix') return <>Fixing <span className="k-num">{s.n}</span> small {s.n === 1 ? 'mistake' : 'mistakes'}</>;
  return s.kind === 'check' ? 'Checking it' : s.name;
};
const techOf = (s: BuildStep) => (s.state === 'done' && s.secs != null ? `${s.tool} · ${s.secs.toFixed(1)}s` : s.state === 'failed' && s.errors ? `${s.tool} · ${s.errors} ${s.errors === 1 ? 'error' : 'errors'}` : s.tool);

/** The build's part of the thread: every build in turn, then the words waiting for it. */
export function BuildThread({ project: p, setView }: { project: Project | undefined; setView: (v: View) => void }) {
  const build = useBuild();
  if (!p) return null;
  return (
    <>
      {build.turns.map((t, i) => <BuildTurn key={t.runs[0].job.id} turn={t} newest={i === build.turns.length - 1} project={p} setView={setView} />)}
      {build.words?.map((t, i) => <YouMsg key={i} text={t} target={i === build.words!.length - 1 ? build.target : undefined} />)}
      {build.waiting && <StudioLine text={LATER} />}
    </>
  );
}

function BuildTurn(props: { turn: Turn; newest: boolean; project: Project; setView: (v: View) => void }) {
  const { run } = props.turn.runs[props.turn.runs.length - 1];
  useSyncExternalStore(run.subscribe, run.snapshot, run.snapshot);   // its steps tick here, not in the frame
  return props.turn.runs[0].run.events.length ? <TurnBody {...props} /> : null;   // the steps arrive with its first event
}

function TurnBody({ turn, newest, project: p, setView }: { turn: Turn; newest: boolean; project: Project; setView: (v: View) => void }) {
  const build = useBuild();
  const plan = usePlan();
  const { run } = turn.runs[turn.runs.length - 1];
  const opener = turn.runs[0].run;
  const [watched] = useState(opener.watched);   // what was already there doesn't rise in again
  const show = (id: string) => { setView('build'); build.show(id); };
  const item = (s: BuildStep): StepItem => ({
    label: s.words[s.state === 'doing' ? 1 : s.state === 'done' ? 2 : 0], state: s.state, sub: subOf(s.sub), tech: techOf(s),
    ...(s.page && s.state === 'done' ? { href: `#${s.page}`, onOpen: () => show(s.page!) } : {}),
  });
  // the pages fold into one step in their place (page-count.tsx); the steps before them (a website's header and footer) and after them (the checks, the start) stay lines
  const first = run.steps.findIndex((s) => s.page), last = run.steps.findLastIndex((s) => s.page);
  const pages = first < 0 ? [] : run.steps.slice(first, last + 1);
  const before = first < 0 ? [] : run.steps.slice(0, first), after = first < 0 ? run.steps : run.steps.slice(last + 1);
  const lead = opener.opening;   // the turn opens with where the first build began, whichever run of the turn is showing

  // the run that needed help (the newest that failed in this turn), and how its card stands now
  const helped = [...turn.runs].reverse().find((x) => x.run.outcome && !x.run.outcome.ok && !x.run.cancelled);
  const failedPage = helped?.run.pages.find((x) => x.show === 'failed') ?? helped?.run.pages.find((x) => x.show === 'stopped');
  const sentence = errorSentence(helped?.run, failedPage);
  const fixing = newest && build.acting === 'continue';
  const card = !helped ? null : run.outcome?.ok ? 'fixed' : run.live || fixing || (newest && build.acting === 'retry') ? 'fixing' : run === helped.run ? 'error' : null;
  const stopped = run.cancelled && !run.outcome?.ok;
  // the app of a build that passed may be asleep by now (the project says so once it has settled: while it is still BUILDING it is about to run)
  const asleep = p.status === 'STOPPED' || (p.status === 'LIVE' && !p.preview?.awake);

  return (
    <>
      {lead && <Line text={`I’m starting with ${lead.title}${lead.because ? `, ${lead.because}` : ''}.`} stream={watched} />}
      <div className="s-build-steps">
        {before.length > 0 && <Steps steps={before.map(item)} enter={watched} />}
        {pages.length > 0 && <PageCount items={pages.map(item)} tones={pages.map((s) => plan.pageTones[s.page!] ?? null)} end={run.live ? null : run.cancelled ? 'stopped' : 'failed'} enter={watched} />}
        <Steps steps={after.map(item)} enter={watched} label="Build steps" />
      </div>
      {stopped && newest && !fixing && (
        <div className="s-build-notice">
          <Notice kind="info" action={build.acting ? undefined : { label: 'Carry on', onClick: () => build.fix() }}>{stopNote(run, p.name)}</Notice>
        </div>
      )}
      {helped && card && (newest || card === 'fixed') && (
        <ErrorCard
          title="The build didn’t finish" enter={helped.run.watched} piece={{ key: `job:${helped.job.id}`, label: 'The failed build' }}
          sentence={sentence}
          details={detailsOf(helped.run.error, helped.run.outcome?.stop?.detail, helped.run.outcome?.summary)}
          context={`build ${helped.job.number}${failedPage?.path ? ` · page ${failedPage.path}` : ''} · attempt ${ATTEMPTS - build.tries} of ${ATTEMPTS}`}
          state={card} verb={build.acting === 'retry' ? 'Trying again' : 'Fixing it'}
          work={failedPage ? `Writing the ${failedPage.title} page again` : 'Building it again'}
          tries={build.tries} safe="Every page made so far is kept" glyph
          fixed={failedPage ? { what: `made the ${failedPage.title} page`, tip: `Show the ${failedPage.title} page`, onOpen: () => show(failedPage.id) } : undefined}
          onFix={() => build.fix()} onRetry={build.retry}
        />
      )}
      {run.outcome?.ok && <Line text={p.preview?.runtime === 'browser' ? IN_BROWSER : asleep ? ASLEEP : RUNNING} stream={run.watched} />}
    </>
  );
}

/** What a stop left unmade, in one sentence (build-run.js stop()). */
function stopNote(run: BuildRun, app: string) {
  const cur = run.pages.find((x) => x.show === 'stopped'), left = run.pages.filter((x) => x.show === 'raw').length;
  if (cur) return `Stopped. ${cur.title}${left ? ` and the ${left === 1 ? 'page' : `${left} pages`} after it aren’t` : ' isn’t'} made yet. Nothing is lost.`;
  const started = run.steps.find((s) => s.key === 'start')?.state === 'stopped';
  return started ? `Stopped. Every page is made and checked; ${app} isn’t running yet.` : 'Stopped. Every page is made; the checks didn’t finish. Nothing is lost.';
}
