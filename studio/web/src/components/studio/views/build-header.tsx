'use client';

/**
 * The Build view's head (build-view.tsx).
 *
 * An app's is the stage's progress (the Approve design §2), one glass bar across the top of the Build view, as the canvas's glass: the build's steps in order,
 * Database · Schema · Demo data · Look · Site map · Pages · Launch, each done (a tick drawn in), at work (a breathing dot), waited on (an ember ring) or still to
 * come (a hollow ring), with its count in the director's words ("12 tables", "64 rows", "18 of 24 pages"); the links between them fill as the build moves on,
 * and the line under them says what is happening now (the director's caption). Schema is the database's second half, worked out from when its tables are drawn
 * (the schedule's reveal): not a scene of its own. A step pressed flies the canvas to its scene. Under the steps, what the turn is doing (Building, Ready to build,
 * Stopped, Didn't finish, Live: one at a time) leads the line; at the right the clock, Stop (the composer's), the conversation (folded away by the stage: Show chat
 * brings it back for this visit) and, once it runs, Open the app. One layout at every width a desk has (the steps spread as the stage widens, nothing jumps); a
 * narrower panel shortens the links, then makes the steps marks with the one at work keeping its name, as a phone's.
 *
 * A website's is the same bar over its own scenes (site-stage.tsx): Design · Site map · Pages · Launch, with the clock, Stop, Show chat and Open the site.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type CSSProperties } from 'react';
import type { MapData } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { Mark } from '@/components/kiln/steps';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useGoogleFonts } from '@/components/studio/build/page-sketch';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import type { Turn } from '@/components/studio/thread/build';
import type { BuildRun } from '@/components/studio/thread/build-run';
import { usePlan } from '@/components/studio/thread/plan';
import type { PlanRun } from '@/components/studio/thread/plan-run';
import { useTicks } from '@/components/studio/thread/runs';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import type { Detail } from '@/lib/studio/detail';
import type { Frame, RailStatus, SceneKey } from '@/lib/studio/theater/types';
import type { SiteFrame, SiteScene } from '@/lib/studio/theater/site-director';
import type { Theater } from '@/lib/studio/theater/use-theater';
import type { SiteFilm } from '@/lib/studio/theater/use-site-film';
import type { BuildStage, Picked } from './build-canvas';
import { CrossText } from './cross-text';

const fmt = (s: number) => `${Math.floor(s / 60) ? `${Math.floor(s / 60)}m ` : ''}${Math.floor(s % 60)}s`;
const secsOf = (from?: string | null, to?: string | number | null) => (from ? Math.max(0, ((typeof to === 'number' ? to : to ? Date.parse(to) : Date.now()) - Date.parse(from)) / 1000) : 0);

/**
 * Where the build time starts: the Site map step (ms since Approve, as the film has it), and null before the run is there. The
 * steps before it (the database, its schema, the demo data, the look; a website's design) are not counted, and show no time.
 */
const clockStart = (start: number | null | undefined, t: number): number | null => (start != null && Number.isFinite(start) && t >= start ? Math.max(0, start) : null);

/** How long Studio has been building: from the Site map step. */
function Clock({ from }: { from: string | null | undefined }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  return <span className="s-build-clock k-num">{fmt(secsOf(from, now))}</span>;
}

/** What the turn is doing, as the head says it: building, a plan that waits, stopped, didn't finish, live. `pr`: the plan of this turn, while it is on the map. */
export function stateOf(run: BuildRun | null, pr: PlanRun | undefined, p: Project | undefined): HeadState {
  const planOver = !!pr && !pr.outcome?.ok && (pr.halted || pr.cancelled || !!pr.outcome);   // a plan that stopped or failed ends the turn, whatever its build has heard yet
  return planOver && (!run || run.live) ? (pr.halted || pr.cancelled ? 'stopped' : 'failed')
    : run ? (run.outcome?.ok ? 'done' : run.cancelled ? 'stopped' : run.outcome ? 'failed' : 'running')
    : pr ? (pr.outcome?.ok && p?.status === 'SPEC_READY' ? 'ready' : 'running')   // a plan that passed waits for its build only once it is truly waiting (views.ts `shown`)
    : null;
}
export type HeadState = 'running' | 'ready' | 'stopped' | 'failed' | 'done' | null;

/**
 * The turn's state as the film shows it, live: a build that has passed is still being made until the film reaches its end card (the film may lag the build,
 * which goes on meanwhile: theater `end`), so the head, the board and the end card agree with what is on the stage. Anything else as it is.
 */
export function filmState(th: Theater | null | undefined, state: HeadState): HeadState {
  return th && th.mode === 'live' && state === 'done' && th.end.kind !== 'ready' ? 'running' : state;
}

/**
 * The scenes as the head shows them (a replay shows its own moment: no state): a live app has every scene done (a part made before this run, its demo rows from an earlier plan, is
 * not waited for); a plan that waits has its site map planned, and nothing after it under way.
 */
export function railOf(rail: Frame['rail'], state: HeadState): Frame['rail'] {
  if (state === 'done') return rail.map((r) => (r.status === 'done' ? r : { ...r, status: 'done' }));
  if (state === 'stopped') return rail.map((r) => (r.status === 'failed' ? { ...r, status: 'upcoming' } : r));   // stopped by the person: what was not reached is not a failure
  if (state !== 'ready') return rail;
  return rail.map((r) => (r.scene === 'sitemap' ? { ...r, status: 'done' } : r.scene === 'pages' || r.scene === 'launch' ? { ...r, status: 'upcoming', text: '—' } : r));
}

/* ---------- an app's steps ---------- */

/** A step as the head draws it: the director's statuses, `playing` and `live` being one (at work), and where a stopped build stopped. */
export type StepState = 'done' | 'live' | 'waiting' | 'upcoming' | 'failed' | 'skipped' | 'stopped';
export type Step = { key: SceneKey | 'schema'; scene: SceneKey; label: string; s: StepState; text: string };
/** The schema as the clock has it: how many of its tables are drawn, of how many, its links, and whether it is seen whole (the overview). */
export type SchemaAt = { drawn: number; tables: number; links: number; whole: boolean };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const STEPS: { key: Step['key']; scene: SceneKey; label: string }[] = [
  { key: 'data', scene: 'data', label: 'Database' },
  { key: 'schema', scene: 'data', label: 'Schema' },
  { key: 'demo', scene: 'demo', label: 'Demo data' },
  { key: 'look', scene: 'look', label: 'Look' },
  { key: 'sitemap', scene: 'sitemap', label: 'Site map' },
  { key: 'pages', scene: 'pages', label: 'Pages' },
  { key: 'launch', scene: 'launch', label: 'Launch' },
];
const stepState = (s: RailStatus): StepState => (s === 'playing' ? 'live' : s);

/** A scene's count, for the head: the director's words, as a count reads under a step ("18 of 24 pages", "12 of 24 mapped"); none while there is nothing to count. */
function countOf(r: Frame['rail'][number]): string {
  const t = r.text.trim();
  if (!t || t === '—') return '';
  const of = /^(\d+) \/ (\d+)$/.exec(t);
  if (r.scene === 'pages' && of) return `${of[1]} of ${of[2]} pages`;
  const map = /^(\d+) pages? · (\d+) mapped$/.exec(t);
  if (r.scene === 'sitemap' && map) return r.status === 'done' ? `${map[1]} pages` : `${map[2]} of ${map[1]} mapped`;
  return t;
}

/**
 * The steps from the director's scenes (`rail`, as `railOf` made them for the turn): its database in two, Database (its card powering on, the database being
 * created: done once its tables are in it) and Schema (its tables drawn one after another, then seen whole: done with its scene, and never before the
 * database). `schema`: the schema at the clock's moment; `db`: the database on stage (none outside its scenes, and for a run that never tells it).
 */
export function stepsOf(rail: Frame['rail'], schema: SchemaAt | null, db: Frame['db']): Step[] {
  const by = new Map(rail.map((r) => [r.scene, r]));
  const data = by.get('data');
  const d0: StepState = data ? stepState(data.status) : 'upcoming';
  const at = d0 === 'live' || d0 === 'waiting';   // the database's scene is playing, or waited on
  // the database: done once its tables are in it; being created, checked first, fixed after a refusal
  const dbStep: StepState = !at || !db ? d0 : db.state === 'loading' || db.state === 'ready' ? 'done' : db.state === 'waiting' ? 'waiting' : 'live';
  const dbText = !data ? '' : at && db?.state === 'failed' ? 'Fixing' : at && db?.state === 'waiting' ? 'Checking' : at && db?.state === 'creating' ? 'Being created' : countOf(data) === 'Next' ? 'Checking' : countOf(data);
  // the schema: drawn table after table, then whole; whole before the database is in, it is held there (at work) until it is
  const drawing = at && !!schema && schema.drawn > 0;
  const schemaStep: StepState = !at ? (d0 === 'failed' ? 'upcoming' : d0) : !drawing ? 'upcoming' : schema!.whole && dbStep === 'done' ? 'done' : 'live';
  const whole = schema ? (schema.links ? plural(schema.links, 'link') : plural(schema.tables, 'table')) : '';
  const schemaText = schemaStep === 'done' ? whole : drawing && !schema!.whole ? `${schema!.drawn} of ${plural(schema!.tables, 'table')}` : drawing ? whole : '';
  return STEPS.map(({ key, scene, label }): Step => {
    const r = by.get(scene);
    const x: Step = key === 'data' ? { key, scene, label, s: dbStep, text: dbText }
      : key === 'schema' ? { key, scene, label, s: schemaStep, text: schemaText }
      : { key, scene, label, s: r ? stepState(r.status) : 'upcoming', text: r ? countOf(r) : '' };
    // a step to come keeps what it will count ("71 rows", "0 of 24 pages"), never words that say it is at work (the director's "Designing", "Checking" are its scene's)
    return x.s === 'upcoming' && !/^\d/.test(x.text) ? { ...x, text: '' } : x;
  });
}

/** Before the build's events are on the page (or a turn with no theater): every step to come, or every one done for a finished build. */
const idleSteps = (state: HeadState): Step[] => STEPS.map(({ key, scene, label }) => ({ key, scene, label, s: state === 'done' ? 'done' : 'upcoming', text: '' }));

/** How a step is said aloud: its name, its count, and where it stands. */
const SAID: Record<StepState, string> = { done: 'done', live: 'at work', waiting: 'waiting', upcoming: 'to come', failed: 'didn’t finish', skipped: 'skipped', stopped: 'stopped here' };

/**
 * A turn that ended short, on its steps: a stopped one marks the step it stopped at (the director's, before `railOf` calls what was not reached "to come");
 * one that didn't finish marks the step that was at work. Nothing else changes: what was done stays done.
 */
export function endedOn(steps: Step[], state: HeadState, rail: Frame['rail']): Step[] {
  if (state === 'stopped') {
    const at = new Set(rail.filter((r) => r.status === 'failed' || r.status === 'playing' || r.status === 'live' || r.status === 'waiting').map((r) => r.scene));
    const first = steps.findIndex((x) => x.s !== 'done' && at.has(x.scene));   // (one mark: the first step it did not finish)
    return steps.map((x, i) => (i === first ? { ...x, s: 'stopped' } : i > first && first >= 0 && x.s !== 'done' ? { ...x, s: 'upcoming', text: '' } : x));
  }
  if (state === 'failed') return steps.map((x) => (x.s === 'live' || x.s === 'waiting' ? { ...x, s: 'failed' } : x));
  return steps;
}
/** The step's own share of the work done, for the link after it while it is at work ("5 of 12 tables": 5/12). */
const shareOf = (text: string) => { const m = /(\d+) of (\d+)/.exec(text); return m && +m[2] > 0 ? Math.min(1, +m[1] / +m[2]) : null; };

/** The words of the line under the steps, as a key: a new sentence comes in, a count changing in the same sentence does not. */
const shapeOf = (s: string) => s.replace(/\d+/g, '#');

type HeadProps = {
  run: BuildRun | null; job: Job | null; plan: { run: PlanRun; job: Job } | null; turn: Turn | null; data: MapData | null; detail: Detail; project: Project | undefined; onOpen: () => void;
  /** An app's: the build on the canvas, whose scenes are the head (a website's head counts its pages). */
  stage?: BuildStage; onPick?: (s: SceneKey) => void; picked?: Picked;
  /** A website's: its build film (lib/studio/theater/use-site-film.ts; null until its events are on the page), and the scene the person picked in the head. */
  film?: SiteFilm | null; onPickSite?: (s: SiteScene) => void; sitePicked?: SiteScene | null;
};

/** The panel's head: an app's stage, or a website's counts. It follows both runs' every tick. `plan`: the plan of this turn, while it is on the map (with its job, whose start is the turn's). */
export function BuildHeader(props: HeadProps) {
  const { run, plan } = props;
  useTicks(run);
  useTicks(plan?.run);
  useGoogleFonts([run?.design?.fonts.headingFamily, run?.design?.fonts.bodyFamily]);   // the pages are drawn in the app's own faces
  // (a project still being read is drawn as an app's: the stage's steps, all to come)
  return props.project?.kind === 'SITE' ? <SiteHead {...props} /> : <StageHead {...props} />;
}

/** A build that has ended, as its job says it, for a run that has not heard its end yet (a finished build opened, its events on their way). */
const ENDED: Partial<Record<Job['status'], HeadState>> = { PASSED: 'done', CANCELLED: 'stopped', FAILED: 'failed' };

function StageHead({ run, job, plan, turn, detail, project: p, onOpen, stage, onPick, picked }: HeadProps) {
  const { stop } = useWorkspace();
  const told = stateOf(run, plan?.run, p);
  const th = stage?.th ?? null;
  // (so a finished build is never "Building" for the moment its events take to arrive, its steps never all to come and then all done; and, live, it is
  // "Building" until the film reaches its end card)
  const state = filmState(th, told === 'running' && run && !run.outcome && job ? ENDED[job.status] ?? told : told);
  const tech = detail === 'technical';
  // the build time counts from the Site map step (clockStart): none before it
  const mapAt = th ? clockStart(th.schedule.intro.sitemap, th.t) : null;
  const from = th && mapAt !== null ? new Date(th.ev.t0 + mapAt).toISOString() : null;
  const reveal = th?.schedule.reveal.data;
  const schema = th && reveal ? { drawn: reveal.tables.filter((x) => x.at <= th.t).length, tables: reveal.tables.length, links: reveal.relations.length, whole: th.t >= reveal.overviewAt } : null;
  // (a replay shows its own moment: before its events are on the page it is at its start, never the build's end)
  const live = th?.mode === 'live';
  const steps = th ? endedOn(stepsOf(railOf(th.frame.rail, live ? state : null), schema, th.frame.db), live ? state : null, th.frame.rail) : idleSteps(stage?.watch ? null : state);
  // the step at work now (the furthest, should two be: the database being created while its tables are drawn), else the one waited on; else the last done
  const lastOf = (f: (x: Step) => boolean) => steps.reduce((k, x, i) => (f(x) ? i : k), -1);
  const working = lastOf((x) => x.s === 'live'), waited = lastOf((x) => x.s === 'waiting');
  const current = working >= 0 ? working : waited;
  const shown = current >= 0 ? current : Math.max(0, lastOf((x) => x.s === 'done'));   // (the one a phone keeps its name for)
  const pickedScene = typeof picked === 'string' && picked !== 'overview' ? picked : null;
  const caption = th?.frame.caption;
  // what the turn cost: every run of its build and the plan it was started from (Technical's). Not the look, which is made while the brief is written, before Approve
  const cost = (turn?.runs.reduce((c, x) => c + x.job.costUsd, 0) ?? 0) + (plan?.job.costUsd ?? 0);
  const took = state === 'done' && from && job?.endedAt ? fmt(secsOf(from, job.endedAt)) : null;
  const running = state === 'running';
  return (
    <header className="s-build-head s-bh" data-state={state ?? ''}>
      <h2 className="k-sr">Build</h2>
      <State state={state} />
      <ol className="s-build-rail s-bh__steps" aria-label="The steps of the build">
        {steps.map((x, i) => {
          const before = steps[i - 1];
          const link = !before ? null : before.s === 'done' ? 'done' : before.s === 'live' || before.s === 'waiting' ? 'live' : 'upcoming';
          const share = link === 'live' ? shareOf(before!.text) : null;
          return (
            <li key={x.key} className="s-bh__step" data-s={x.s} data-step={x.key} data-now={i === shown ? '' : undefined} style={{ '--i': i } as CSSProperties}>
              {link && <span className="s-bh__link" data-s={link} style={share !== null ? ({ '--bh-share': share } as CSSProperties) : undefined} aria-hidden="true" />}
              <button
                type="button" className="s-bh__btn" onClick={() => onPick?.(x.scene)}
                aria-current={i === current ? 'step' : undefined} aria-pressed={pickedScene === x.scene}
                aria-label={`${x.label}${x.text ? `, ${x.text}` : ''}, ${SAID[x.s]}`}
              >
                <span className="s-bh__node" aria-hidden="true">
                  <svg className="s-bh__tick" viewBox="0 0 18 18"><path d="M5.2 9.4l2.6 2.6 5-5.6" pathLength={1} /></svg>
                </span>
                <span className="s-bh__words">
                  <span className="s-bh__label">{x.label}</span>
                  <span className="s-bh__n k-num">{x.text}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="s-bh__caption">
        {caption && <>
          <CrossText className="s-bh__title" text={caption.title} />
          <CrossText className="s-bh__line" text={caption.line} k={shapeOf(caption.line)} />
        </>}
      </p>
      <span className="k-sr" aria-live="polite">{caption?.title}</span>{/* (the scene is said as it changes; its line, which counts as it goes, is read where it is) */}
      <div className="s-bh__end">
        {running ? from && <span className="s-bh__time" {...tip('Since the site map')}><Icon name="timer" size="sm" />{th && th.mode !== 'live' && mapAt !== null ? <span className="s-build-clock k-num">{fmt((th.t - mapAt) / 1000)}</span> : <Clock from={from} />}</span>
          : took && <span className="s-bh__time" data-over=""><Icon name="timer" size="sm" /><span className="k-num">Built in {took}</span></span>}
        {tech && <span className="s-bh__cost s-build-cost k-num" aria-live="off" data-k-fade>${cost.toFixed(2)}</span>}
        {running && stop && (
          <button type="button" className="k-btn k-btn--secondary k-btn--sm s-bh__stop" onClick={stop} aria-label="Stop the build" {...tip('Stop the build. Everything made so far is kept')}>
            <span className="k-btn__label"><Icon name="stop" size="sm" /><span className="s-bh__btn-words">Stop</span></span>
          </button>
        )}
        {state === 'done' && stage?.th && <Replay spec={stage.th.mode === 'live' ? stage.th.run.spec.id : null} />}
        {p?.status === 'SPEC_READY' && <ApproveWaiting />}
        {state === 'done' && <button type="button" className="k-btn k-btn--primary k-btn--sm s-build-open" onClick={onOpen}><span className="k-btn__label">Open the app</span></button>}
      </div>
    </header>
  );
}

/** A plan that waits to be built (an older project): Approve and build, here, since the Build view shows no conversation. */
function ApproveWaiting({ site }: { site?: boolean }) {
  const { setView, enterBuild } = useWorkspace();
  const plan = usePlan();
  return (
    <button
      type="button" className="k-btn k-btn--primary k-btn--sm" aria-busy={plan.approving || undefined}
      onClick={() => plan.approve((r) => (site ? setView('build') : enterBuild({ job: r.job, project: { specApproved: true, status: 'BUILDING' } })))}
    >
      <span className="k-btn__label">Approve and build</span><span className="k-spinner" />
    </button>
  );
}

/** Watch the build: the run played again from its Approve (a replay has its own controls under the live window, so none here). */
function Replay({ spec }: { spec: string | null }) {
  const router = useRouter(), q = useSearchParams();
  if (!spec) return null;
  const watch = () => {
    const p = new URLSearchParams(q.toString());
    p.set('watch', spec); p.delete('from'); p.delete('speed');
    router.replace(`?${p.toString()}`, { scroll: false });
  };
  return (
    <button type="button" className="k-btn k-btn--ghost k-btn--sm s-bh__watch" onClick={watch} aria-label="Watch the build" {...tip('Watch the build again, from Approve')}>
      <span className="k-btn__label"><Icon name="play-circle" size="sm" /><span className="s-bh__btn-words">Watch the build</span></span>
    </button>
  );
}

/** What the turn is doing: one word at a time, each coming in as it changes (the e2e reads each by its class). */
function State({ state }: { state: HeadState }) {
  return (
    <div className="s-build-state" data-state={state ?? ''}>
      <span className="s-build-state__run"><span className="k-live s-build-state__live" aria-hidden="true" /><span>Building</span></span>
      <span className="s-build-state__ready"><Icon name="list-checks" size="sm" className="s-build-state__ready-i" /><span>Ready to build</span></span>
      <span className="s-build-state__stop"><Icon name="stop" size="sm" className="s-build-state__stop-i" /><span>Stopped</span></span>
      <span className="s-build-state__fail"><Icon name="warning-circle" size="sm" className="s-build-state__fail-i" /><span>Didn’t finish</span></span>
      <span className="s-build-state__done"><span className="s-build-state__done-i"><Mark s="done" className="s-build-state__light" /></span><span>Live</span></span>
    </div>
  );
}

/** A website's step as the head draws it: the film's statuses in the app's words (a scene playing is at work). */
const siteStepState = (s: SiteFrame['rail'][number]['status']): StepState => (s === 'playing' ? 'live' : s);
/** A website scene's count, as the head says it ("8 pages", "3 of 8 pages", "2 of 4 checks"); none while there is nothing to count. */
function siteCount(r: SiteFrame['rail'][number]): string {
  const t = r.text.trim();
  if (!t || t === '—') return '';
  const of = /^(\d+) \/ (\d+)$/.exec(t);
  if (of) return r.scene === 'pages' ? `${of[1]} of ${of[2]} pages` : `${of[1]} of ${of[2]} checks`;
  return t;
}

/**
 * A website's head: the film's scenes in order (Design · Site map · Pages · Launch) as an app's steps are drawn (the same glass bar: each done, at work,
 * waited on or still to come, with its count), the line under them saying what is happening now, what the turn is doing (Building, Ready to build,
 * Stopped, Didn't finish, Live), the clock, Stop, the conversation, and Open the site once it runs. A step pressed goes to its scene. Before the film is
 * there (its events not on the page yet) every step is to come, or done for a finished build.
 */
function SiteHead({ run, job, plan, turn, detail, project: p, onOpen, film, onPickSite, sitePicked }: HeadProps) {
  const { stop } = useWorkspace();
  const told = stateOf(run, plan?.run, p);
  const tech = detail === 'technical';
  const replay = !!film && film.mode !== 'live';
  const base = told === 'running' && run && !run.outcome && job ? ENDED[job.status] ?? told : told;
  // a build that has passed is being made until the film reaches its end card; a replay shows its own moment
  const state: HeadState = film && replay ? (film.frame.end === 'running' ? 'running' : film.frame.end === 'ready' ? 'done' : film.frame.end === 'failed' ? 'failed' : 'stopped')
    : film && base === 'done' && film.frame.end !== 'ready' ? 'running' : base;
  // the build time counts from the Site map step (clockStart): none during the design
  const mapAt = film ? clockStart(film.schedule.mapStart, film.t) : null;
  const from = film && mapAt !== null ? new Date(film.ev.t0 + mapAt).toISOString() : null;
  const rail = film?.frame.rail;
  let steps: Step[] = rail
    ? rail.map((r) => ({ key: r.scene as Step['key'], scene: r.scene as SceneKey, label: r.label, s: siteStepState(r.status), text: siteCount(r) }))
    : SITE_STEPS.map(({ key, label }) => ({ key: key as Step['key'], scene: key as SceneKey, label, s: state === 'done' ? 'done' as const : 'upcoming' as const, text: '' }));
  if (state === 'done') steps = steps.map((x) => ({ ...x, s: 'done' }));
  else if (state === 'ready') steps = steps.map((x) => { const k: string = x.key; return k === 'design' || k === 'sitemap' ? { ...x, s: 'done' } : k === 'pages' || k === 'launch' ? { ...x, s: 'upcoming', text: '' } : x; });
  else if (state === 'stopped') {
    const first = steps.findIndex((x) => x.s === 'live' || x.s === 'waiting' || x.s === 'failed');
    steps = steps.map((x, i) => (i === first ? { ...x, s: 'stopped' } : i > first && first >= 0 && x.s !== 'done' ? { ...x, s: 'upcoming', text: '' } : x));
  } else if (state === 'failed') steps = steps.map((x) => (x.s === 'live' || x.s === 'waiting' ? { ...x, s: 'failed' } : x));
  const lastOf = (f: (x: Step) => boolean) => steps.reduce((k, x, i) => (f(x) ? i : k), -1);
  const working = lastOf((x) => x.s === 'live'), waited = lastOf((x) => x.s === 'waiting');
  const current = working >= 0 ? working : waited;
  const shown = current >= 0 ? current : Math.max(0, lastOf((x) => x.s === 'done'));
  const caption = film?.frame.caption;
  const cost = (turn?.runs.reduce((c, x) => c + x.job.costUsd, 0) ?? 0) + (plan?.job.costUsd ?? 0);
  // from the Site map step to the Build's end (the film's own clock, where it has it)
  const end = film?.state?.end;
  const took = state !== 'done' || mapAt === null ? null : end?.kind === 'ready' && end.at !== null ? fmt(Math.max(0, end.at - mapAt) / 1000) : from && job?.endedAt ? fmt(secsOf(from, job.endedAt)) : null;
  const running = state === 'running';
  return (
    <header className="s-build-head s-bh" data-state={state ?? ''}>
      <h2 className="k-sr">Build</h2>
      <State state={state} />
      <ol className="s-build-rail s-bh__steps" aria-label="The steps of the build">
        {steps.map((x, i) => {
          const before = steps[i - 1];
          const link = !before ? null : before.s === 'done' ? 'done' : before.s === 'live' || before.s === 'waiting' ? 'live' : 'upcoming';
          const share = link === 'live' ? shareOf(before!.text) : null;
          return (
            <li key={x.key} className="s-bh__step" data-s={x.s} data-step={x.key} data-now={i === shown ? '' : undefined} style={{ '--i': i } as CSSProperties}>
              {link && <span className="s-bh__link" data-s={link} style={share !== null ? ({ '--bh-share': share } as CSSProperties) : undefined} aria-hidden="true" />}
              <button
                type="button" className="s-bh__btn" onClick={() => onPickSite?.(x.key as SiteScene)}
                aria-current={i === current ? 'step' : undefined} aria-pressed={sitePicked === x.key}
                aria-label={`${x.label}${x.text ? `, ${x.text}` : ''}, ${SAID[x.s]}`}
              >
                <span className="s-bh__node" aria-hidden="true">
                  <svg className="s-bh__tick" viewBox="0 0 18 18"><path d="M5.2 9.4l2.6 2.6 5-5.6" pathLength={1} /></svg>
                </span>
                <span className="s-bh__words">
                  <span className="s-bh__label">{x.label}</span>
                  <span className="s-bh__n k-num">{x.text}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="s-bh__caption">
        {caption && <>
          <CrossText className="s-bh__title" text={caption.title} />
          <CrossText className="s-bh__line" text={caption.line} k={shapeOf(caption.line)} />
        </>}
      </p>
      <span className="k-sr" aria-live="polite">{caption?.title}</span>
      <div className="s-bh__end">
        {running ? from && mapAt !== null && <span className="s-bh__time" {...tip('Since the site map')}><Icon name="timer" size="sm" />{replay && film ? <span className="s-build-clock k-num">{fmt((film.t - mapAt) / 1000)}</span> : <Clock from={from} />}</span>
          : took && <span className="s-bh__time" data-over=""><Icon name="timer" size="sm" /><span className="k-num">Built in {took}</span></span>}
        {tech && <span className="s-bh__cost s-build-cost k-num" aria-live="off" data-k-fade>${cost.toFixed(2)}</span>}
        {running && stop && (
          <button type="button" className="k-btn k-btn--secondary k-btn--sm s-bh__stop" onClick={stop} aria-label="Stop the build" {...tip('Stop the build. Everything made so far is kept')}>
            <span className="k-btn__label"><Icon name="stop" size="sm" /><span className="s-bh__btn-words">Stop</span></span>
          </button>
        )}
        {p?.status === 'SPEC_READY' && <ApproveWaiting site />}
        {state === 'done' && <button type="button" className="k-btn k-btn--primary k-btn--sm s-build-open" onClick={onOpen}><span className="k-btn__label">Open the site</span></button>}
      </div>
    </header>
  );
}
const SITE_STEPS = [{ key: 'design', label: 'Design' }, { key: 'sitemap', label: 'Site map' }, { key: 'pages', label: 'Pages' }, { key: 'launch', label: 'Launch' }];
