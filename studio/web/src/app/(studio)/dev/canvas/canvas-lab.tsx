'use client';

/**
 * The canvas on its own (components/studio/theater/canvas.tsx), every region shown, from two worlds: Harbour Clinics (the
 * mock's Brief compiled as the Brief view compiles it, with the mock's look and demo rows) and Pawtrim (a real build's
 * stored events, lib/mock/studio/pawtrim-run.json, folded as the Build view folds them). Switches for the theme, Simple or
 * Technical, reduced motion and where the camera looks. Replay: Pawtrim plays its build as the director schedules it, with
 * the Build view's pieces around the canvas (the scenes, the controls, the close-up, the launch, the agents); Harbour has
 * its workflow changed three times, as an interview would (a state and a move added; a state and a move removed; a move's
 * roles changed), with the camera on it.
 * The interview's film (`film=1`): the Brief view's own canvas (views/brief-canvas.tsx) in a pane the size it has at a window 1440, 1100 or 390 px wide
 * (`pane`; 390 is a phone's, its scenes one under another), playing the Brief as the interviewer writes it, in the film's order: the app, its parts, its
 * people, what it keeps, its workflows, then the rest (`stream=1`: a part every 2.5 s, else all at once), and changed as the person would ask (the
 * workflow, a part renamed, a role added), with what the character would say beside it. Harbour's parts are named, Pawtrim's worked out from its records.
 * The Pawtrim replay with `made=1` is the Approve film (the Build film of the 2026-11-24 plan-mode design §6): the recorded run played as Approve starts it from
 * a finished interview, its plan and workflows made from the first frame (the interview's film drew them), then the database, the demo data and the look
 * performed as they happened, and the rest as recorded.
 * The URL sets the same: ?source=harbour|run &focus=intro|modules|roles|workflows|data|look|demo|pages &replay=1 &made=1 &from=<ms> &grown=1
 * &film=1 &stream=1 &pane=1440|1100|390 &motion=reduce &detail=simple|technical &theme=light|dark.
 */
import '@/components/studio/views/brief-view.css';

import { useSearchParams } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { accessSchema, contextSchema, type Brief } from 'studio-shared';
import { Seg, SegItem } from '@/components/kiln/seg';
import { foldBuild } from '@/components/studio/build/build-state';
import { BAD_END } from '@/components/studio/spec/workflow-model';
import { AgentsRail } from '@/components/studio/theater/agents-rail';
import { Canvas, type CameraAim, type CanvasProps } from '@/components/studio/theater/canvas';
import { CloseUp, Controls, LaunchSteps, SceneRail } from '@/components/studio/theater/hud';
import { BriefCanvas, type BriefCanvasApi } from '@/components/studio/views/brief-canvas';
import { BRIEFS } from '@/lib/mock/studio/fixtures';
import { HARBOUR_DIRECTION, HARBOUR_LOOK, HARBOUR_SEED } from '@/lib/mock/studio/harbour';
import { PAWTRIM_RUN } from '@/lib/mock/studio/pawtrim-run';
import { filmOf } from '@/lib/studio/brief/film';
import { stageOf, type Stage } from '@/lib/studio/brief/stage';
import { setDetail, useDetail, type Detail } from '@/lib/studio/detail';
import { compileSkeleton } from '@/lib/studio/skeleton';
import { foldSpec, type SpecState } from '@/lib/studio/spec-state';
import { agentTracks } from '@/lib/studio/theater/agents';
import { direct, sizesOf } from '@/lib/studio/theater/director';
import { foldBuilds } from '@/lib/studio/theater/fold';
import { asOf, milestonesOf, runEnd } from '@/lib/studio/theater/milestones';
import { designOf, mappersOf, revealOf } from '@/lib/studio/theater/reveal';
import { schedule } from '@/lib/studio/theater/schedule';
import { compressTimeline, pictureTimes, visibleCount } from '@/lib/studio/theater/timeline';
import { NO_DRAFTS, type Milestones, type RegionKey, type RunEvents, type SceneKey } from '@/lib/studio/theater/types';
import { useReducedMotion } from '@/lib/studio/theater/use-reduced-motion';
import { useTheaterClock } from '@/lib/studio/theater/use-theater-clock';

type Source = 'harbour' | 'run';
type Focus = RegionKey | 'fit';
const FOCI: [Focus, string][] = [
  ['fit', 'All'], ['intro', 'App'], ['modules', 'Modules'], ['roles', 'Roles'], ['workflows', 'Workflows'], ['data', 'Database'], ['look', 'Look'], ['demo', 'Demo data'], ['pages', 'Site map'],
];
const aimOf = (f: Focus): CameraAim => (f === 'fit' ? 'fit' : { region: f });

/* ---------- Harbour: the Brief compiled, and changed as an interview would ---------- */

const H = BRIEFS.harbour;
/** Harbour's Brief after `n` of the three changes to its appointment workflow. */
function harbourAt(n: number): Brief {
  if (n === 0) return H;
  const lc = H.lifecycles[0];
  let states = [...lc.states.slice(0, 2), { key: 'RESCHEDULED', label: 'Rescheduled' }, ...lc.states.slice(2)];
  let moves = [...lc.moves.map((m) => (m.key === 'checkIn' ? { ...m, from: ['BOOKED', 'RESCHEDULED'] } : m)), { key: 'reschedule', label: 'Move to another day', from: ['BOOKED'], to: 'RESCHEDULED', roles: ['frontDesk', 'patient'] }];
  if (n >= 2) { moves = moves.filter((m) => m.key !== 'markMissed'); states = states.filter((s) => s.key !== 'MISSED'); }
  if (n >= 3) moves = moves.map((m) => (m.key === 'checkIn' ? { ...m, roles: ['frontDesk', 'patient'] } : m));
  return { ...H, lifecycles: [{ ...lc, states, moves }] } as unknown as Brief;
}
/** What the Brief view has once the look and the demo rows are made: the compiled skeleton, the mock's look and rows. */
function harbourSpec(b: Brief): SpecState {
  const c = compileSkeleton(b);
  if (!c?.ok) throw new Error(`Harbour does not compile: ${c?.ok === false ? c.issues.join('; ') : 'no skeleton'}`);
  return { ...c.state, look: { design: HARBOUR_LOOK, direction: HARBOUR_DIRECTION.summary }, direction: HARBOUR_DIRECTION, seed: { counts: HARBOUR_SEED.counts, rows: HARBOUR_SEED.rows, users: HARBOUR_SEED.users, demo: HARBOUR_SEED.demo, skipped: {}, final: true } };
}
const harbourInput = (n: number): CanvasProps['input'] => ({ spec: harbourSpec(harbourAt(n)), brief: harbourAt(n), drafted: null, built: [], name: 'Harbour Clinics', sample: HARBOUR_SEED.sample });

/** The three changes, 3.5 s apart, the camera on the workflow; then it holds. */
function HarbourEdits({ detail, reduced }: { detail: Detail; reduced: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const ids = [1, 2, 3].map((n) => setTimeout(() => setStep(n), n * 3500));
    return () => ids.forEach(clearTimeout);
  }, []);
  const input = useMemo(() => harbourInput(step), [step]);
  return (
    <>
      <Canvas input={input} detail={detail} reduced={reduced} camera={{ key: 'flow:appointmentFlow' }} />
      <p className="pointer-events-none absolute top-4 left-4 m-0 rounded-lg border border-border bg-card px-3 py-1.5 text-[13px] text-muted-foreground shadow-[var(--shadow-sm)]" aria-live="polite">
        {['The appointment workflow as the Brief has it', 'A state and a move added: Rescheduled', 'A state and a move removed: Missed', 'Check in: the patient can do it too'][step]}
      </p>
    </>
  );
}

/* ---------- Pawtrim: a real build, folded, and replayed as the director schedules it ---------- */

const RUN = PAWTRIM_RUN;
const RUN_EVENTS: RunEvents = {
  t0: Date.parse(RUN.spec.job.approvedAt ?? RUN.spec.job.createdAt),
  spec: { job: RUN.spec.job, events: RUN.spec.events, ended: true },
  builds: [{ job: RUN.build.job, events: RUN.build.events, ended: true }],
  look: null, drafts: NO_DRAFTS, skew: 0,
};
const runInput = (): CanvasProps['input'] => ({ spec: foldSpec(RUN.spec.events), brief: RUN.brief.data, drafted: null, built: foldBuild(RUN.build.events).pages, name: RUN.project.name });
const REGION: Record<SceneKey, RegionKey | 'storyboard'> = { intro: 'data', data: 'data', workflows: 'workflows', look: 'look', demo: 'demo', sitemap: 'pages', pages: 'pages', launch: 'storyboard' };

/**
 * Pawtrim's run replayed as the director schedules it. `made`: as the Approve film (use-theater.ts `film`): the plan and the workflows made at 0, compiled from
 * the Brief, and everything after them performed as it happened (the database, the demo data, the look).
 */
function RunReplay({ detail, reduced, from, made }: { detail: Detail; reduced: boolean; from: number; made: boolean }) {
  const ev = RUN_EVENTS;
  const brief = RUN.brief.data;
  const name = RUN.project.name;
  const full = useMemo(() => milestonesOf(ev), [ev]);
  // the waits shortened, the performance and the moments that matter played as they were (as the Build view's replay)
  const map = useMemo(() => {
    const whole = schedule(sizesOf(foldSpec(ev.spec.events), brief, null), full, { skipAt: null, reduced: false });
    const keep: [number, number][] = whole.beats.filter((b) => b.mode === 'performed' || b.mode === 'cut-in').map((b) => [b.start, b.end]);
    for (const at of [full.frame, full.firstWriter, full.allPagesReady, full.done ?? full.stopped]) if (at !== null) keep.push([at - 1000, at + 9000]);
    return compressTimeline(pictureTimes(ev), keep);
  }, [ev, full, brief]);
  const hzOf = useCallback(() => 10, []);
  const clock = useTheaterClock({ mode: 'replay', t0: ev.t0, skew: 0, hzOf, map, startAt: from });
  const t = clock.t;
  const cut = ev.t0 + t;
  const specCount = visibleCount(ev.spec.events, cut);
  const buildCount = visibleCount(ev.builds[0].events, cut);
  const spec = useMemo(() => foldSpec(ev.spec.events.slice(0, specCount)), [ev, specCount]);
  const build = useMemo(() => foldBuilds(ev.builds, cut), [ev, buildCount]); // eslint-disable-line react-hooks/exhaustive-deps -- `buildCount` is what changes the picture
  const [skipAt, setSkipAt] = useState<number | null>(null);
  const seen = asOf(full, t);
  const m: Milestones = made ? { ...seen, plan: seen.plan ?? 0, workflowsDone: seen.workflowsDone ?? 0, compiled: true } : seen;
  const end = runEnd(m);
  const sc = schedule(sizesOf(spec, brief, null), m, { skipAt, reduced });
  const frame = direct({ t, spec, build, drafts: NO_DRAFTS, m, name, end }, sc);
  const tracks = useMemo(() => agentTracks(ev, cut, full.lookMode, end.kind === 'stopped'), [ev, cut, full.lookMode, end.kind]);
  const input = useMemo(() => runInput(), []);

  const [follow, setFollow] = useState(true);
  const [picked, setPicked] = useState<SceneKey | 'overview' | null>(null);
  const camera: CameraAim = picked ? (picked === 'overview' ? { region: 'storyboard' } : { region: REGION[picked] }) : frame.camera;
  const ended = frame.launch === 'ready' || frame.launch === 'stopped';
  const titleOf = (id: string) => { const p = input.spec.screens?.pages.find((x) => x.id === id); return p ? { title: p.title, path: p.path } : null; };
  return (
    <div className="grid h-full min-h-0 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="relative min-h-0">
        <Canvas
          input={input} detail={detail} reduced={reduced} t={t} reveal={revealOf({ schedule: sc, m, t, spec, drafts: NO_DRAFTS, build })}
          camera={camera} follow={follow} onTakeOver={() => setFollow(false)} insets={{ top: 96, right: 32, bottom: 80, left: 32 }}
          live={{
            design: designOf(spec, build, brief, NO_DRAFTS), accent: frame.accent, grown: frame.grown, mapPhase: frame.map.phase,
            pages: Object.fromEntries((build?.pages ?? []).map((p) => [p.id, p])), mapped: m.mapAt, focus: frame.pagesFocus, mappers: mappersOf(spec, tracks),
          }}
        />
        <div className="pointer-events-none absolute inset-0 [&>*]:pointer-events-auto">
          <SceneRail rail={frame.rail} onPick={(s) => { setPicked(s); setFollow(true); }} picked={picked && picked !== 'overview' ? picked : null} className="absolute top-4 right-4 left-4 w-fit max-w-[calc(100%-2rem)]" />
          {frame.scene === 'launch' && !ended && <LaunchSteps step={frame.launch} name={name} className="absolute top-24 right-4" />}
          {frame.scene === 'pages' && <CloseUp titleOf={titleOf} className="absolute right-4 bottom-20 hidden md:block" />}
          <Controls
            className="absolute right-4 bottom-4 left-4"
            follow={follow && !picked} onFollow={() => { setPicked(null); setFollow(true); }} onOverview={() => { setPicked('overview'); setFollow(true); }}
            canSkip={frame.canSkip} onSkip={() => setSkipAt(t)} replay clock={clock}
          />
        </div>
      </div>
      <aside className="hidden min-h-0 border-l border-border bg-card p-4 xl:flex">
        <AgentsRail tracks={tracks} t={t} until={(full.done ?? full.stopped ?? t) + 4000} className="w-full" />
      </aside>
    </div>
  );
}

/* ---------- the interview's film: the Brief view's canvas while Studio writes the Brief ---------- */

type Pane = 1440 | 1100 | 390;
/** The Brief view's canvas at a window this wide (the panel beside the conversation; a phone's screen under its tabs, its scenes one under another). */
const PANES: Record<Pane, { w: number; h: number; narrow: boolean }> = { 1440: { w: 996, h: 803, narrow: false }, 1100: { w: 656, h: 704, narrow: false }, 390: { w: 374, h: 700, narrow: true } };
const paneOf = (v: string | null): Pane => (v === '1100' ? 1100 : v === '390' ? 390 : 1440);

/** Harbour's parts as the interviewer names them (the mock's own Harbour has them once its fixture does). */
const HARBOUR_PARTS: Brief['modules'] = [
  { key: 'bookings', label: 'Bookings', summary: 'Patients book online or at the desk; the week by physio and clinic', roles: ['patient', 'frontDesk', 'physio', 'manager'], records: ['appointment', 'patient'] },
  { key: 'clinics', label: 'Clinics', summary: 'Six sites, their hours and how busy they are', roles: ['manager'], records: ['clinic'] },
  { key: 'billing', label: 'Billing', summary: 'What each visit costs and how it was paid', roles: ['frontDesk', 'manager'], records: ['invoice'] },
];
/** The film's Briefs: Harbour with its parts named; Pawtrim's real run with none (the film works them out from its records). */
const FILM_BRIEF: Record<Source, Brief> = { harbour: H.modules?.length ? H : { ...H, modules: HARBOUR_PARTS }, run: RUN.brief.data };

/** A new project's Brief before Studio writes any of it: its name and its idea. */
const idea = (b: Brief): Brief => ({
  ...b, app: { ...b.app, audience: '' }, context: contextSchema.parse({}), modules: [], roles: [], access: accessSchema.parse({}), records: [], lifecycles: [], actions: [],
  rules: [], screens: [], components: [], notifications: [], reports: [], openQuestions: [], notNeeded: [], demo: { personas: [], volume: 'medium' }, skeleton: undefined, look: undefined,
});
/** The Brief as the interviewer writes it, in the film's order (prompt/interviewer.md): a step each `update_brief`. */
const STEPS: { said: string; write: (b: Brief, all: Brief) => Brief }[] = [
  { said: 'who it is for, how it is done today', write: (b, f) => ({ ...b, app: { ...b.app, audience: f.app.audience }, context: { ...b.context, ...f.context } }) },
  { said: 'its parts', write: (b, f) => ({ ...b, modules: f.modules ?? [] }) },
  { said: 'its people, and how they get in', write: (b, f) => ({ ...b, roles: f.roles, access: f.access ?? b.access }) },
  { said: 'what it keeps', write: (b, f) => ({ ...b, records: f.records }) },
  { said: 'its workflows and one-step actions', write: (b, f) => ({ ...b, lifecycles: f.lifecycles, actions: f.actions ?? [] }) },
  { said: 'its skeleton, compiled', write: (b, f) => ({ ...b, skeleton: f.skeleton }) },
  { said: 'its screens, notices, reports and demo people', write: (b, f) => ({ ...b, rules: f.rules, screens: f.screens, components: f.components ?? [], notifications: f.notifications, reports: f.reports, design: f.design, demo: f.demo }) },
];
const briefAt = (all: Brief, step: number) => STEPS.slice(0, step).reduce((b, s) => s.write(b, all), idea(all));

/**
 * The first workflow changed as the person would ask, `n` of three ways, each on top of the last (0: as written): a state put on hold and back; then a way
 * out taken away (its last bad end); then someone else allowed to make its first move.
 */
function flowAt(b: Brief, n: number): Brief {
  const [lc, ...rest] = b.lifecycles;
  if (!n || !lc || lc.states.length < 2) return b;
  const start = lc.states[0].key, next = lc.moves.find((m) => m.from.includes(start))?.to ?? lc.states[1].key;
  const who = lc.moves[0]?.roles.length ? lc.moves[0].roles : b.roles.slice(0, 1).map((r) => r.key);
  let states = [lc.states[0], { key: 'ON_HOLD', label: 'On hold' }, ...lc.states.slice(1)];
  let moves = [...lc.moves, { key: 'hold', label: 'Put on hold', from: [start], to: 'ON_HOLD', roles: who }, { key: 'resume', label: 'Carry on', from: ['ON_HOLD'], to: next, roles: who }];
  const gone = n >= 2 ? [...lc.states].reverse().find((s) => s.final && BAD_END.test(s.key.toUpperCase()))?.key : undefined;
  if (gone) { states = states.filter((s) => s.key !== gone); moves = moves.filter((m) => m.to !== gone); }
  const more = n >= 3 ? b.roles.find((r) => !moves[0].roles.includes(r.key)) : undefined;
  if (more) moves = moves.map((m, i) => (i ? m : { ...m, roles: [...m.roles, more.key] }));
  return { ...b, lifecycles: [{ ...lc, states, moves }, ...rest] };
}
/** The first part renamed (a Brief with no parts of its own gets the film's, written down, the first renamed). */
function renamed(b: Brief): Brief {
  const parts = b.modules?.length ? b.modules : filmOf(b, null).modules.map(({ key, label, summary, roles, records }) => ({ key, label, summary, roles, records }));
  if (!parts.length) return b;
  return { ...b, modules: parts.map((m, i) => (i ? m : { ...m, label: m.label === 'Visits' ? 'Bookings' : 'Visits' })) };
}
/** A role added: invited, starting where the first of the team does, working in the first part. */
function withReception(b: Brief): Brief {
  if (!b.roles.length || b.roles.some((r) => r.key === 'reception')) return b;
  return {
    ...b,
    roles: [...b.roles, { key: 'reception', label: 'Reception', description: 'Answers the phone and books for callers', staff: true, landsOn: b.roles.find((r) => r.staff)?.landsOn }],
    access: { ...accessSchema.parse({}), ...b.access, signUp: [...(b.access?.signUp ?? []), { role: 'reception', how: 'invite' }] },
    modules: (b.modules ?? []).map((m, i) => (i ? m : { ...m, roles: [...m.roles, 'reception'] })),
  };
}

const noop = () => {};

/**
 * The Brief view's canvas in a pane of the size it has at `pane`, the Brief written step by step (`stream`) or at once; Play the film again, and three changes
 * to play. What the character would say shows over the pane (the lab has no character). `reduced`: the lab's switch (the URL's `motion=reduce` and the
 * person's setting reach the canvas on their own).
 */
function FilmLab({ source, pane, stream, detail, reduced }: { source: Source; pane: Pane; stream: boolean; detail: Detail; reduced: boolean }) {
  const all = FILM_BRIEF[source];
  const P = PANES[pane];
  const [step, setStep] = useState(0);
  const [flow, setFlow] = useState(0);
  const [rename, setRename] = useState(false);
  const [extra, setExtra] = useState(false);
  const [said, setSaid] = useState<{ key: string | null; words: string | null }>({ key: null, words: null });
  const api = useRef<BriefCanvasApi>(null);
  // the Brief written as the interviewer writes it: a step every 2.5 s, else all of it at once a moment after the idea
  useEffect(() => {
    const ids = stream ? STEPS.map((_, i) => setTimeout(() => setStep(i + 1), (i + 1) * 2500)) : [setTimeout(() => setStep(STEPS.length), 600)];
    return () => ids.forEach(clearTimeout);
  }, [stream]);
  const brief = useMemo(() => {
    const b = flowAt(briefAt(all, step), flow);
    return extra ? withReception(rename ? renamed(b) : b) : rename ? renamed(b) : b;
  }, [all, step, flow, rename, extra]);
  // what the Brief view draws of an app: the film (`stageOf`); the pane says whether it is laid out as a phone's (`narrow`, below)
  const stage = useMemo<Stage>(() => stageOf(brief, undefined), [brief]);
  const onShow = useCallback((key: string | null, _spark: boolean, words?: string) => setSaid({ key, words: words ?? null }), []);
  /** Play the film again: the canvas's own (its director's `replay`, as the button at its foot). */
  const again = () => api.current?.replay();
  const btn = (label: string, on: () => void, disabled = false) => (
    <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={on} disabled={disabled}><span className="k-btn__label">{label}</span></button>
  );
  const written = step >= STEPS.length;
  return (
    <div className="flex h-full min-h-0 flex-col items-center gap-3 overflow-auto p-4">
      <div className="flex w-full flex-wrap items-center justify-center gap-2" style={{ maxWidth: Math.max(P.w, 640) }}>
        <button type="button" className="k-btn k-btn--primary k-btn--sm" onClick={again}><span className="k-btn__label">Play the film again</span></button>
        {btn(`Change the workflow${flow ? ` (${flow} of 3)` : ''}`, () => setFlow((n) => (n % 3) + 1), !written)}
        {btn(rename ? 'Name the module back' : 'Rename a module', () => setRename((x) => !x), !written)}
        {btn(extra ? 'Take the role away' : 'Add a role', () => setExtra((x) => !x), !written)}
      </div>
      <p className="m-0 text-[13px] text-muted-foreground" aria-live="polite">
        {written ? 'The brief is written' : `Writing ${STEPS[step].said}`} · {said.words ? `says “${said.words}”` : said.key ? `on ${said.key}` : 'at rest'}
      </p>
      <div className="relative shrink-0 overflow-hidden rounded-xl border border-border bg-background" style={{ width: P.w, height: P.h }} data-testid="film-pane">
        <div className="grid h-full w-full">
          <BriefCanvas
            ref={api} stage={stage} preview={null} brief={brief} open={null} detail={detail} onLight={noop} onPress={noop}
            empty={<p className="s-brief-empty">Nothing written yet</p>} onShow={onShow} narrow={P.narrow} reduced={reduced}
          />
        </div>
      </div>
    </div>
  );
}

/* ---------- the page ---------- */

function Group({ label, children }: { label: string; children: ReactNode }) {
  return <Seg label={label} size="sm">{children}</Seg>;
}

export function CanvasLab() {
  const q = useSearchParams();
  const { resolvedTheme, setTheme } = useTheme();
  const [detail] = useDetail();
  const asked = useReducedMotion();
  const [source, setSource] = useState<Source>(q.get('source') === 'run' ? 'run' : 'harbour');
  const [focus, setFocus] = useState<Focus>((FOCI.find(([f]) => f === q.get('focus'))?.[0]) ?? 'fit');
  const [replay, setReplay] = useState(q.get('replay') === '1');
  const [run, setRun] = useState(0);
  const [still, setStill] = useState(false);
  const reduced = asked || still;
  // the interview's film: the Brief view's canvas, in a pane of a window's size, the Brief written step by step or at once
  const [film, setFilm] = useState(q.get('film') === '1');
  const [pane, setPane] = useState<Pane>(paneOf(q.get('pane')));
  const [stream, setStream] = useState(q.get('stream') === '1');
  const grown = q.get('grown') === '1';
  const made = q.get('made') === '1';
  const from = Number(q.get('from') ?? 0) || 0;

  // the URL's theme and detail, once
  useEffect(() => {
    const th = q.get('theme');
    if (th === 'light' || th === 'dark') setTheme(th);
    const d = q.get('detail');
    if (d === 'simple' || d === 'technical') setDetail(d);
  }, [q, setTheme]);

  const input = useMemo(() => (source === 'harbour' ? harbourInput(0) : runInput()), [source]);
  const live = useMemo<CanvasProps['live']>(() => (source === 'run' ? {
    design: designOf(input.spec, null, input.brief, NO_DRAFTS), accent: true, grown, mapPhase: 'mapped',
    pages: Object.fromEntries(input.built.map((p) => [p.id, p])),
  } : { accent: true }), [source, input, grown]);

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-2.5">
        <h1 className="m-0 text-[15px] font-semibold">Canvas</h1>
        <Group label="Show">
          <SegItem pressed={!film} onClick={() => setFilm(false)}>The whole world</SegItem>
          <SegItem pressed={film} onClick={() => setFilm(true)}>The interview film</SegItem>
        </Group>
        <Group label="World">
          <SegItem pressed={source === 'harbour'} onClick={() => { setSource('harbour'); setReplay(false); }}>Harbour</SegItem>
          <SegItem pressed={source === 'run'} onClick={() => { setSource('run'); setReplay(false); }}>Pawtrim run</SegItem>
        </Group>
        {film && (
          <>
            <Group label="Window">
              {([1440, 1100, 390] as const).map((p) => <SegItem key={p} pressed={pane === p} onClick={() => setPane(p)}>{p}</SegItem>)}
            </Group>
            <Group label="Brief">
              <SegItem pressed={stream} onClick={() => { setStream(true); setRun((n) => n + 1); }}>Step by step</SegItem>
              <SegItem pressed={!stream} onClick={() => { setStream(false); setRun((n) => n + 1); }}>At once</SegItem>
            </Group>
          </>
        )}
        <Group label="Detail">
          <SegItem pressed={detail === 'simple'} onClick={() => setDetail('simple')}>Simple</SegItem>
          <SegItem pressed={detail === 'technical'} onClick={() => setDetail('technical')}>Technical</SegItem>
        </Group>
        <Group label="Theme">
          <SegItem pressed={resolvedTheme === 'light'} onClick={() => setTheme('light')}>Light</SegItem>
          <SegItem pressed={resolvedTheme === 'dark'} onClick={() => setTheme('dark')}>Dark</SegItem>
        </Group>
        <Group label="Motion">
          <SegItem pressed={!reduced} onClick={() => setStill(false)}>Full</SegItem>
          <SegItem pressed={reduced} onClick={() => setStill(true)}>Reduced</SegItem>
        </Group>
        {!replay && !film && (
          <Group label="Camera">
            {FOCI.map(([f, label]) => <SegItem key={f} pressed={focus === f} onClick={() => setFocus(f)}>{label}</SegItem>)}
          </Group>
        )}
        {!film && (
          <button type="button" className="k-btn k-btn--primary k-btn--sm" onClick={() => { setReplay(true); setRun((n) => n + 1); }}>
            <span className="k-btn__label">{replay ? 'Replay again' : 'Replay'}</span>
          </button>
        )}
        {replay && !film && <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setReplay(false)}><span className="k-btn__label">Show everything</span></button>}
      </header>
      <main className="relative min-h-0 flex-1" data-testid="canvas-lab">
        {film ? (
          <FilmLab key={`${source}-${run}`} source={source} pane={pane} stream={stream} detail={detail} reduced={reduced} />
        ) : replay ? (
          source === 'run' ? <RunReplay key={run} detail={detail} reduced={reduced} from={from} made={made} /> : <HarbourEdits key={run} detail={detail} reduced={reduced} />
        ) : (
          <Canvas key={source} input={input} detail={detail} reduced={reduced} camera={aimOf(focus)} live={live} />
        )}
      </main>
    </div>
  );
}
