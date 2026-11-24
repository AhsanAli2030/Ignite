'use client';

/**
 * The Build view's canvas (one-canvas design §3.6, §3.8 to §3.10): an app's build performed on the canvas (components/studio/theater/canvas.tsx), fed by
 * the Build theater's director and clock (lib/studio/theater/use-theater.ts) from the turn's plan and builds and their events.
 *
 * `useBuildStage` is the run as the view shows it at its clock: the theater, the world's input, when each piece appears, where the camera looks. At Approve
 * the world is the one the Brief view drew (lib/studio/theater/from-brief.ts: the workflows, the tables, the look and the demo rows, the Brief's screens as
 * the site map's areas): nothing of it is performed again, and the stage plays only what is new (the site map landing, the pages written live, the
 * launch). A replay ("Watch the build", `?watch=<plan job>`) and a project without a skeleton play the whole performance, the workflows first.
 *
 * `BuildCanvas` draws it with what sits on it: Skip, Follow, Overview and Watch the build at its foot, the close-up of the page being written, the
 * launch's steps, and the agents in a fold at its right edge (open from 1280 px in Simple, a button otherwise). The scenes are the view's head
 * (`SceneRail`, build-view.tsx). The person can pan and zoom at any time; Follow gives the camera back to the build. The character sits on what is being
 * made: the workflow or table being drawn, the site map's areas while it is planned, the page being written; it flares at the end, attends a page that
 * failed. A press on a piece opens its facts beside it (theater/inspect.tsx), and is the view's too (`onPress`: a piece in Technical opens its file); a
 * page's facts offer Open (`onOpen`: its zoom, from the card's box). The close-up keeps clear of the page being written: the camera frames it in the room the
 * close-up leaves (on the side that leaves more); minimized, the close-up is a chip in its corner and the camera has the whole canvas again.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Brief } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { AgentsRail } from '@/components/studio/theater/agents-rail';
import { Canvas, type CameraAim, type CanvasProps } from '@/components/studio/theater/canvas';
import { CloseUp, Controls, LaunchSteps } from '@/components/studio/theater/hud';
import { STOPPED } from '@/components/studio/theater/pages';
import { followWork, workOver } from '@/components/studio/workspace/follow-work';
import type { CinderApi } from '@/hooks/use-cinder';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import { useBrief, useJobs } from '@/lib/studio/api';
import type { Detail } from '@/lib/studio/detail';
import { emptySpec, foldSpec } from '@/lib/studio/spec-state';
import { foldBuilds } from '@/lib/studio/theater/fold';
import { briefShown, briefSpec, newOnly, overBrief } from '@/lib/studio/theater/from-brief';
import { DRAFTED, designOf, mappersOf, revealOf } from '@/lib/studio/theater/reveal';
import type { RegionKey, SceneKey } from '@/lib/studio/theater/types';
import { useReducedMotion } from '@/lib/studio/theater/use-reduced-motion';
import { runJobsOf, type RunJobs } from '@/lib/studio/theater/use-run-events';
import { useTheater, type Theater } from '@/lib/studio/theater/use-theater';
import { cn } from '@/lib/utils';

/** Where a scene of the rail flies the camera. */
const REGION: Record<SceneKey, RegionKey | 'storyboard'> = { intro: 'workflows', workflows: 'workflows', data: 'data', look: 'look', demo: 'demo', sitemap: 'pages', pages: 'pages', launch: 'storyboard' };
/** What the person chose to look at instead of what the build is doing: a scene of the rail, the whole of it, or a piece (a page named in the thread). */
export type Picked = SceneKey | 'overview' | { key: string } | null;
/** The thread asks for a page to be shown (a done step's link): the canvas flies to it. */
export const SHOW_PAGE = 'studio:show-page';

/** How long after Approve the world stays framed as the Brief view framed it before the camera goes to what is new (ms). */
const INTRO = 2500;
const byId = <T extends { id: string }>(xs: T[] | undefined) => Object.fromEntries((xs ?? []).map((x) => [x.id, x]));

/**
 * The run on the Build view: `plan` the plan on the canvas (its job), `builds` the turn's builds (the first, then those that continued it). `on`: an app's
 * Build view (a website keeps its map). Until the plan's job is known the canvas is the Brief's world alone, as the Brief view drew it.
 */
export function useBuildStage({ slug, project, plan, builds, on }: { slug: string; project: Project | undefined; plan: Job | null; builds: Job[]; on: boolean }) {
  const q = useSearchParams();
  const watch = on ? q.get('watch') : null;
  const { data: jobs } = useJobs(slug, on);
  const read = useBrief(slug, undefined, on).data?.data as Brief | undefined;   // the brief the project has, as the plan's host reads it (one read)
  const brief = on ? read : undefined;   // (a website's brief, read under the same key elsewhere, is not an app's)
  // the turn's jobs, and the look job that was still at work when it was approved (`runJobsOf`); a replay of another plan is that plan's run
  const ids = [plan, ...builds].map((j) => (j ? `${j.id}:${j.status}` : '')).join(' ');
  const run = useMemo((): RunJobs | null | undefined => {
    if (!on || !plan) return null;
    if (watch && watch !== plan.id) return undefined;
    return { ...(runJobsOf(jobs, plan.id) ?? { look: null }), spec: plan, builds };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ids` (the jobs and their states) say what the run is
  }, [on, ids, watch, jobs]);
  const shown = useMemo(() => (brief ? briefShown(brief, jobs) : null), [brief, jobs]);
  const world = useMemo(() => (brief && !watch ? briefSpec(brief, jobs) : null), [brief, jobs, watch]);
  const th = useTheater({
    slug, watch, sim: q.get('sim') === '1', from: Number(q.get('from') ?? 0) || 0, speed: Number(q.get('speed') ?? 1), run,
    fromBrief: world,
  });

  // the world, from everything the page has (when each piece shows is the director's call, not the layout's): the plan's picture over the Brief's
  const specEvents = th?.ev.spec.events, buildRuns = th?.ev.builds;
  const specAll = useMemo(() => foldSpec(specEvents ?? []), [specEvents]);
  const buildAll = useMemo(() => (buildRuns ? foldBuilds(buildRuns, Number.POSITIVE_INFINITY) : null), [buildRuns]);
  const name = project?.name ?? 'Your app';
  // the planner's draft is drawn as it is written, except over the Brief's world: there the Brief's screens stand until the site map lands, so none of
  // them leaves and comes back while the draft grows (its progress is the head's and the agents')
  const drafted = th && !world && !specAll.screens && th.ev.drafts.screens?.length ? th.ev.drafts.screens : null;
  const sample = th?.sample ?? null, running = !!th;
  const input = useMemo<CanvasProps['input'] | null>(() => {
    if (!shown) return null;
    const spec = world ? overBrief(specAll, world) : running ? specAll : emptySpec();
    return { spec, brief: shown, drafted, built: buildAll?.pages ?? [], name, sample };
  }, [shown, world, specAll, drafted, buildAll, name, sample, running]);

  // when each piece appears: none of what the Brief drew (only what the plan brings is new); a page first seen while the site map was drafted keeps that moment
  const [seen] = useState(() => new Map<string, number>());
  const [shownAt] = useState(() => new Map<string, number>());
  let reveal: Record<string, number> | 'shown' = 'shown';
  if (th) {
    const all = revealOf({ schedule: th.schedule, m: th.m, t: th.t, spec: th.spec, drafts: world ? { ...th.ev.drafts, screens: null } : th.ev.drafts, build: th.build });
    const r = world && shown ? newOnly(all, shown) : all;
    // a table the plan has told that the director has not timed yet (it times the tables it has sized) waits for it: never drawn in by the
    // canvas on its own, then hidden again
    if (!world && input) for (const m of [...input.spec.order, ...input.spec.plan.entities.map((e) => e.model)]) r[`table:${m}`] ??= Number.POSITIVE_INFINITY;   // (the plan's first list of its tables too: drawn before they are written)
    // live, what has been shown stays shown: the director times a run from what it has so far, and a time it moves later never hides a piece
    // again (a replay keeps its own times: it can be played again from the start)
    if (th.mode === 'live') for (const [k, v] of Object.entries(r)) {
      const was = shownAt.get(k);
      if (was !== undefined && v > was) r[k] = was;
      else if (v <= th.t) shownAt.set(k, v);
    }
    for (const [k, v] of Object.entries(r)) {
      if (!k.startsWith('page:') && !k.startsWith('area:')) continue;
      const first = seen.get(k);
      if (v === DRAFTED) { if (first === undefined) seen.set(k, th.t); r[k] = first ?? th.t; }
      else if (first !== undefined && first < v) r[k] = first;
    }
    reveal = r;
  }
  const live: CanvasProps['live'] = th ? {
    design: designOf(th.spec, th.build, world ? null : shown, th.ev.drafts) ?? world?.look?.design ?? null,
    accent: th.frame.accent, grown: th.frame.grown, mapPhase: th.frame.map.phase, pages: byId(th.frame.launch === 'stopped' ? th.build?.pages.map((p) => (p.state === 'writing' || p.state === 'checking' || p.state === 'fixing' ? { ...p, state: STOPPED } : p)) : th.build?.pages), drafts: th.frame.launch === 'stopped' ? {} : th.ev.drafts.pages, mapped: th.m.mapAt,
    focus: th.frame.pagesFocus, thinking: th.ev.drafts.thinking, mappers: mappersOf(th.spec, th.tracks),
  } : undefined;
  return { th, input, reveal, live, fromBrief: !!world, watch, name, brief: shown };
}
export type BuildStage = ReturnType<typeof useBuildStage>;

/**
 * The camera's aim: what the person picked, else the director's (from the Brief's world, the whole of it as the Brief view framed it for the first moments after
 * Approve, then where the build is). While the pages are written, the wall of pages where it can be read whole, else the page being written (`current`, the
 * one begun last; else the director's close-up's): the camera follows it down the wall.
 */
export function aimOf(stage: BuildStage, picked: Picked, current: string | null = null): CameraAim {
  if (picked) return picked === 'overview' ? { region: 'storyboard' } : typeof picked === 'object' ? picked : { region: REGION[picked] };
  const th = stage.th;
  if (!th) return 'fit';
  if (stage.fromBrief && th.mode === 'live' && th.t < INTRO) return 'fit';
  const cam = th.frame.camera, page = current ?? th.frame.pagesFocus;
  return th.frame.scene === 'pages' && cam.region === 'pages' && cam.zoom === 'region' && page ? { ...cam, focus: page } : cam;
}

/** The piece the character sits on now: what is being drawn, planned or written. */
function perchOf(th: Theater, current: string | null): { key: string; say: string } | null {
  const f = th.frame;
  if (f.launch === 'ready' || f.launch === 'stopped') return null;
  switch (f.scene) {
    case 'workflows': { const k = f.camera.focus ?? th.sizes.machines[0]?.key; return k ? { key: `flow:${k}`, say: 'Drawing the workflows' } : null; }
    case 'data': { const k = f.camera.focus ?? th.sizes.tables[0]; return k ? { key: `table:${k}`, say: 'Drawing the data model' } : null; }
    case 'look': return { key: 'look', say: 'Painting the look' };
    case 'demo': return { key: 'counts', say: 'Laying out the demo data' };
    // the site map's first area, whichever it is as it is drafted and lands (a key ending in ':' is the first piece of its kind)
    case 'sitemap': return { key: 'area:', say: f.map.phase === 'mapping' ? 'Mapping the pages' : 'Planning the site map' };
    case 'pages': { const p = current ?? f.pagesFocus; const t = p && th.build?.pages.find((x) => x.id === p)?.title; return p ? { key: `page:${p}`, say: t ? `Building ${t}` : 'Building the pages' } : null; }
    case 'launch': return f.camera.focus ? { key: `page:${f.camera.focus}`, say: 'Starting the app' } : null;
    default: return null;
  }
}

/** The element the character stands on for a key: the piece's own perch (a node's head, a table's card), else the piece. */
const perchEl = (root: HTMLElement | null, key: string) => {
  const el = root?.querySelector<HTMLElement>(key.endsWith(':') ? `[data-key^="${CSS.escape(key)}"]` : `[data-key="${CSS.escape(key)}"]`);
  return el ? (el.matches('[data-cinder-perch]') ? el : el.querySelector<HTMLElement>('[data-cinder-perch]') ?? el) : null;
};

/** The character on the canvas: it works on the piece being made, flares when the build passes while it is watched, attends a page that failed, rests when it is stopped. */
function useCharacter(root: RefObject<HTMLElement | null>, stage: BuildStage, cinder: CinderApi | null, current: string | null, live: Props['outcome'], watched: boolean, failedPage: string | null) {
  const th = stage.th;
  // a replay is watched as it was built: the character works on what is being drawn until the replay reaches its end
  const outcome: Props['outcome'] = th && th.mode !== 'live' ? (th.end.kind === 'running' ? 'running' : th.end.kind === 'ready' ? 'ok' : 'stopped') : live;
  const perch = th ? perchOf(th, current) : null;
  const runId = th?.run.spec.id ?? '';
  // (the first area is another one once the planner's draft, then the site map, replace the Brief's screens)
  const key = `${perch?.key ?? ''}${perch?.key === 'area:' ? (th?.spec.screens ? 'frame' : th?.ev.drafts.screens?.length ? 'draft' : 'brief') : ''}`;
  const [tries, setTries] = useState(0);
  // a piece not drawn yet (its time has not come, or the canvas is laid out again) is looked for again in a moment
  useEffect(() => {
    if (!cinder || !perch || outcome !== 'running') return;
    const el = perchEl(root.current, perch.key);
    if (!el) { const id = setTimeout(() => setTries((n) => n + 1), 400); return () => clearTimeout(id); }
    void followWork(el, { run: runId, key: perch.key, say: perch.say });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the piece's key says where it goes; `tries` looks again
  }, [cinder, key, runId, outcome, tries]);
  const ended = useRef<string | null>(null);
  useEffect(() => {
    if (!cinder || outcome === 'running' || ended.current === `${runId}:${outcome}`) return;
    ended.current = `${runId}:${outcome}`;
    workOver(runId);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (outcome === 'ok') { cinder.mood('idle'); void cinder.home(); if (watched && !still) void cinder.react('done'); return; }
    if (outcome === 'stopped') { cinder.mood('idle'); void cinder.home(); return; }
    cinder.mood('help');
    const id = setTimeout(() => {
      const el = failedPage ? perchEl(root.current, `page:${failedPage}`) : null;
      if (!el) return;
      cinder.attend(el, 1800);
      if (!still) void cinder.react('startle');
    }, watched ? 200 : 700);
    return () => clearTimeout(id);
  }, [cinder, outcome, runId, watched, failedPage, root]);
}

type Props = {
  stage: BuildStage;
  detail: Detail;
  picked: Picked;
  setPicked: (p: Picked) => void;
  follow: boolean;
  setFollow: (on: boolean) => void;
  /** The run's end as the view's head says it. */
  outcome: 'running' | 'ok' | 'failed' | 'stopped';
  /** The page the build is writing now (the one begun last), whether the run was watched as it went, and the page it could not finish. */
  current: string | null;
  watched: boolean;
  failedPage: string | null;
  cinder: CinderApi | null;
  onPress: (key: string, el: HTMLElement) => void;
  onOpen?: (page: string, el: HTMLElement) => void;
  /** The element the page zoom moves and fades (the canvas's own), for the view to hand it. */
  rootRef: RefObject<HTMLDivElement | null>;
  className?: string;
};

export function BuildCanvas({ stage, detail, picked, setPicked, follow, setFollow, outcome, current, watched, failedPage, cinder, onPress, onOpen, rootRef, className }: Props) {
  const { th, input, reveal, live, name } = stage;
  const router = useRouter();
  const q = useSearchParams();
  const reduced = useReducedMotion();
  const wide = useWide();
  const [agents, setAgents] = useState<boolean | null>(null);   // the person's choice; until then, open where there is room
  const open = agents ?? (wide && detail === 'simple');
  useCharacter(rootRef, stage, cinder, current, outcome, watched, failedPage);
  // the close-up: whether the person minimized it, and its size and the canvas's while it is drawn (the camera keeps clear of it)
  const [mini, setMini] = useState(false);
  const [closeUp, setCloseUp] = useState<{ w: number; h: number; W: number; H: number } | null>(null);
  const seeCloseUp = useCallback((el: HTMLDivElement | null) => {
    const pane = rootRef.current;
    if (!el || !pane) return;
    const ro = new ResizeObserver(() => setCloseUp(el.offsetHeight ? { w: el.offsetWidth, h: el.offsetHeight, W: pane.clientWidth, H: pane.clientHeight } : null));
    ro.observe(el); ro.observe(pane);
    return () => { ro.disconnect(); setCloseUp(null); };
  }, [rootRef]);

  // a page named in the thread: the camera flies to it, and Follow gives it back
  useEffect(() => {
    const show = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (id) setPicked({ key: `page:${id}` }); };
    window.addEventListener(SHOW_PAGE, show);
    return () => window.removeEventListener(SHOW_PAGE, show);
  }, [setPicked]);

  const setParams = useCallback((next: Record<string, string | null>) => {
    const p = new URLSearchParams(q.toString());
    for (const [k, v] of Object.entries(next)) { if (v === null) p.delete(k); else p.set(k, v); }
    router.replace(`?${p.toString()}`, { scroll: false });
  }, [q, router]);

  if (!input) return <div className={cn('s-bc', className)} ref={rootRef}><div className="grid h-full place-items-center text-[14px] text-muted-foreground">Opening the build</div></div>;
  const replay = !!th && th.mode !== 'live';
  const ended = !!th && (th.frame.launch === 'ready' || th.frame.launch === 'stopped');
  const titleOf = (id: string) => { const p = input.spec.screens?.pages.find((x) => x.id === id) ?? th?.build?.pages.find((x) => x.id === id); return p ? { title: p.title, path: p.path ?? '' } : null; };
  const working = th?.tracks.filter((x) => x.state === 'working' && x.kind === 'ai').length ?? 0;
  const until = th ? (th.m.done ?? th.m.stopped ?? th.t) + 4000 : 0;
  const RAIL_W = 304;
  // the room the camera keeps clear of: the foot's controls and the agents' fold; and, while it is drawn, the close-up (on its side or above it, whichever
  // leaves the larger frame), which moves the frame but never the layout
  const ins = { top: 24, right: open ? RAIL_W + 32 : 24, bottom: 72, left: 24 };
  let clear: typeof ins | undefined;
  if (closeUp && !mini && th?.frame.scene === 'pages') {
    const { W, H } = closeUp, side = { ...ins, right: ins.right + closeUp.w }, above = { ...ins, bottom: 64 + closeUp.h + 16 };
    clear = (W - side.left - side.right) * (H - side.top - side.bottom) >= (W - above.left - above.right) * (H - above.top - above.bottom) ? side : above;
  }
  return (
    <div className={cn('s-bc', className)} data-agents={open ? 'open' : 'folded'}>
      <div className="s-bc__canvas" ref={rootRef}>
        <Canvas
          input={input} detail={detail} reduced={reduced} t={th?.t} reveal={reveal}
          camera={aimOf(stage, picked, current)} follow={follow} onTakeOver={() => setFollow(false)}
          insets={ins} clear={clear}
          live={live} onPress={onPress} onOpen={onOpen}
        />
      </div>
      {th && (
        <div className="s-bc__hud" style={{ right: open ? RAIL_W + 12 : 0 }}>
          {th.frame.scene === 'launch' && !ended && <LaunchSteps step={th.frame.launch} name={name} className="s-bc__launch" />}
          {th.frame.scene === 'pages' && <div ref={seeCloseUp} className="s-bc__closeup pointer-events-none [&>*]:pointer-events-auto"><CloseUp titleOf={titleOf} minimized={mini} onMinimize={setMini} className="w-full" /></div>}
          <Controls
            className="s-bc__foot"
            follow={follow && !picked} onFollow={() => { setPicked(null); setFollow(true); }} onOverview={() => { setPicked('overview'); setFollow(true); }}
            canSkip={!replay && th.frame.canSkip} onSkip={th.skip}
            replay={replay} clock={th.clock}
            onWatch={ended && !replay ? () => setParams({ watch: th.run.spec.id, from: null, speed: null }) : undefined}
            onDone={() => setParams({ watch: null, sim: null, from: null, speed: null })}
            extra={!open ? (
              <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setAgents(true)} aria-expanded={false} aria-controls="s-bc-agents">
                <span className="k-btn__label"><Icon name="users-three" size="sm" />Agents{working ? <span className="k-num"> · {working}</span> : null}</span>
              </button>
            ) : undefined}
          />
        </div>
      )}
      {th && open && (
        <aside id="s-bc-agents" className="s-bc__agents" aria-label="Agents" style={{ width: RAIL_W }}>
          <button type="button" className="k-iconbtn k-iconbtn--xs s-bc__fold" aria-label="Fold the agents" aria-expanded onClick={() => setAgents(false)}><Icon name="caret-right" size="sm" /></button>
          <AgentsRail tracks={th.tracks} t={th.t} until={until} className="h-full w-full min-w-0" />
        </aside>
      )}
    </div>
  );
}

/** The window is wide enough for the agents to stand open beside the canvas (1280 px). */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const m = matchMedia('(min-width: 1280px)');
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}
