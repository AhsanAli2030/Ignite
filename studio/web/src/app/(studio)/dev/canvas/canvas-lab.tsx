'use client';

/**
 * The canvas on its own (components/studio/theater/canvas.tsx), every region shown, from two worlds: Harbour Clinics (the
 * mock's Brief compiled as the Brief view compiles it, with the mock's look and demo rows) and Pawtrim (a real build's
 * stored events, lib/mock/studio/pawtrim-run.json, folded as the Build view folds them). Switches for the theme, Simple or
 * Technical, reduced motion and where the camera looks. Replay: Pawtrim plays its build as the director schedules it, with
 * the Build view's pieces around the canvas (the scenes, the controls, the close-up, the launch, the agents); Harbour has
 * its workflow changed three times, as an interview would (a state and a move added; a state and a move removed; a move's
 * roles changed), with the camera on it.
 * The URL sets the same: ?source=harbour|run &focus=workflows|data|look|demo|pages &replay=1 &from=<ms> &grown=1
 * &motion=reduce &detail=simple|technical &theme=light|dark.
 */
import { useSearchParams } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Brief } from 'studio-shared';
import { Seg, SegItem } from '@/components/kiln/seg';
import { foldBuild } from '@/components/studio/build/build-state';
import { AgentsRail } from '@/components/studio/theater/agents-rail';
import { Canvas, type CameraAim, type CanvasProps } from '@/components/studio/theater/canvas';
import { CloseUp, Controls, LaunchSteps, SceneRail } from '@/components/studio/theater/hud';
import { BRIEFS } from '@/lib/mock/studio/fixtures';
import { HARBOUR_DIRECTION, HARBOUR_LOOK, HARBOUR_SEED } from '@/lib/mock/studio/harbour';
import { PAWTRIM_RUN } from '@/lib/mock/studio/pawtrim-run';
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
import { NO_DRAFTS, type RegionKey, type RunEvents, type SceneKey } from '@/lib/studio/theater/types';
import { useReducedMotion } from '@/lib/studio/theater/use-reduced-motion';
import { useTheaterClock } from '@/lib/studio/theater/use-theater-clock';

type Source = 'harbour' | 'run';
type Focus = RegionKey | 'fit';
const FOCI: [Focus, string][] = [['fit', 'All'], ['workflows', 'Workflows'], ['data', 'Data model'], ['look', 'Look'], ['demo', 'Demo data'], ['pages', 'Site map']];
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

function RunReplay({ detail, reduced, from }: { detail: Detail; reduced: boolean; from: number }) {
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
  const m = asOf(full, t);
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
  const grown = q.get('grown') === '1';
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
        <Group label="World">
          <SegItem pressed={source === 'harbour'} onClick={() => { setSource('harbour'); setReplay(false); }}>Harbour</SegItem>
          <SegItem pressed={source === 'run'} onClick={() => { setSource('run'); setReplay(false); }}>Pawtrim run</SegItem>
        </Group>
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
        {!replay && (
          <Group label="Camera">
            {FOCI.map(([f, label]) => <SegItem key={f} pressed={focus === f} onClick={() => setFocus(f)}>{label}</SegItem>)}
          </Group>
        )}
        <button type="button" className="k-btn k-btn--primary k-btn--sm" onClick={() => { setReplay(true); setRun((n) => n + 1); }}>
          <span className="k-btn__label">{replay ? 'Replay again' : 'Replay'}</span>
        </button>
        {replay && <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setReplay(false)}><span className="k-btn__label">Show everything</span></button>}
      </header>
      <main className="relative min-h-0 flex-1" data-testid="canvas-lab">
        {replay ? (
          source === 'run' ? <RunReplay key={run} detail={detail} reduced={reduced} from={from} /> : <HarbourEdits key={run} detail={detail} reduced={reduced} />
        ) : (
          <Canvas key={source} input={input} detail={detail} reduced={reduced} camera={aimOf(focus)} live={live} />
        )}
      </main>
    </div>
  );
}
