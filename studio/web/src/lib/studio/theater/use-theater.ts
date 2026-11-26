'use client';

/**
 * Everything the Build theater shows, at the moment its clock says: the run's jobs and events, the Spec and the Build
 * as they stood then, the milestones, the schedule, the frame (scene, camera, captions, rail), every agent's track and
 * the cost. Live by default; `watch` replays a finished run (idle stretches shortened, 1×/2×/4×); `sim` replays one
 * with nothing shortened, to see the live path again.
 * `run`: the run's jobs as the caller has them (the Build view's turn: its plan and its builds, made in one run or in two
 * steps); else the newest Spec and the Builds that follow it (`runJobsOf`). `fromBrief`: the world the run starts from (the
 * Brief's, from-brief.ts `briefSpec`; live only), with the plan's picture drawn over it (`overBrief`). `oneRun`: the run is the
 * one Approve started with its Brief (lib/studio/one-run.ts `oneRunOf`): the Build film (2026-11-24 plan-mode design §6.5). The
 * interview's film drew its workflows, so they and the plan are made at Approve; everything else is performed as it really
 * happens: the database as it is created, the demo data as it loads, the look (ready from the start when the Brief has one made
 * for it), the site map, the pages; cut only by Skip or a stop. Any other run over the Brief's world (a change to the plan, a plan
 * not approved yet or approved after it passed) performs nothing: all of it was made before, the stage goes straight to what is new.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Brief } from 'studio-shared';
import type { BuildState } from '@/components/studio/build/build-state';
import { buildsSeen, foldBuilds, lookSeen, withLook } from './fold';
import { keys, useBrief, useJobs, useProject, useSpecModel } from '@/lib/studio/api';
import { foldSpec, type SpecState } from '@/lib/studio/spec-state';
import { overBrief } from './from-brief';
import { agentTracks, type Track } from './agents';
import { direct, hzAt, liveTimes, shownBuild, shownKey, sizesOf } from './director';
import { asOf, milestonesOf, runEnd } from './milestones';
import { presentAt, schedule } from './schedule';
import { SAME, compressTimeline, costAt, pictureTimes, visibleCount, type Compressed } from './timeline';
import type { Drafts, Frame, Milestones, RunEnd, RunEvents, Schedule, Sizes } from './types';
import { useReducedMotion } from './use-reduced-motion';
import { runJobsOf, useRunEvents, type RunJobs } from './use-run-events';
import { useTheaterClock, type Clock, type ClockMode } from './use-theater-clock';

/**
 * The Pages Studio's view of the run (2026-11-26 film plan §A.2): the moment of the build its board shows (`at`, schedule.ts `presentAt`: the film's own
 * moment once it has met the build), how many times as fast it plays what the build did meanwhile (`k`) and whether it is doing so now (`catching`), and the
 * run as it stood then: the Spec (its site map, mapped page by page), every agent's track, the pages mapped by then. The Build at that moment is the
 * theater's `build`.
 */
export type Studio = { at: number; k: number; catching: boolean; spec: SpecState; tracks: Track[]; mapped: Record<string, number> };

export type Theater = {
  run: RunJobs;
  ev: RunEvents;
  mode: ClockMode;
  clock: Clock;
  map: Compressed;
  /** ms since the Approve */
  t: number;
  spec: SpecState;
  /** The Build as the film shows it: at the Pages Studio's moment (`studio.at`), the pages that turned ready together one after another. */
  build: BuildState | null;
  brief: Brief | null;
  m: Milestones;
  sizes: Sizes;
  schedule: Schedule;
  frame: Frame;
  end: RunEnd;
  /** the spec's first rows per table (when the Brief has no demo rows) */
  sample: Record<string, Record<string, unknown>[]> | null;
  tracks: Track[];
  studio: Studio;
  cost: number;
  reduced: boolean;
  skip(): void;
};

/** How long (ms) the demo data waits, once the database has its rows, for them to be known on the page before it plays its summary alone. */
const ROWS_WAIT = 20_000;
/** How long (ms) the look waits, once the run has it, for its colours to be drawn on the page before it plays all the same ("Studio is finishing the look"). */
const LOOK_WAIT = 20_000;
/** The board this far (ms) or more behind the build is catching up. */
const BEHIND = 400;

const skipKey = (id: string) => `studio:theater-skip:${id}`;
const readSkip = (id: string): number | null => {
  if (!id || typeof window === 'undefined') return null;
  try { const v = window.sessionStorage.getItem(skipKey(id)); return v ? Number(v) : null; } catch { return null; }
};

export function useTheater({ slug, watch, sim, from, speed, run: given, fromBrief, oneRun }: { slug: string; watch?: string | null; sim?: boolean; from?: number; speed?: number; run?: RunJobs | null; fromBrief?: SpecState | null; oneRun?: boolean }): Theater | null {
  const { data: jobs } = useJobs(slug);
  const { data: project } = useProject(slug);
  const listed = useMemo(() => (given === undefined ? runJobsOf(jobs, watch) : null), [given, jobs, watch]);
  const run = given === undefined ? listed : given;
  const ev = useRunEvents(run);
  const { data: briefView } = useBrief(slug, run?.spec.briefVersion, !!run);
  const brief = (run && briefView?.data) ? briefView.data as Brief : null;   // (read only for a run: a website's brief under the same key is not an app's)
  const reduced = useReducedMotion();
  const mode: ClockMode = sim ? 'sim' : watch ? 'replay' : 'live';

  // the run as a whole (every event the page has): milestones and the replay's time line
  const full = useMemo(() => (ev ? milestonesOf(ev) : null), [ev]);
  // a replay shortens the waits (none of the performance): the performed scenes as the whole run schedules them,
  // and the moments the site map, the first page and the end arrive, are played as they were
  const finalSpec = useMemo(() => (ev && mode === 'replay' ? withLook(foldSpec(ev.spec.events), ev.look, ev.t0, Number.POSITIVE_INFINITY) : null), [ev, mode]);
  const map = useMemo<Compressed>(() => {
    if (!ev || !full || !finalSpec || mode !== 'replay') return SAME;
    const whole = schedule(sizesOf(finalSpec, brief, null), full, { skipAt: null, reduced: false });
    const keep: [number, number][] = whole.beats.filter((b) => b.mode === 'performed' || b.mode === 'cut-in').map((b) => [b.start, b.end]);
    for (const at of [full.frame, full.firstWriter, full.allPagesReady, full.done ?? full.stopped]) if (at !== null) keep.push([at - 1000, at + 9000]);
    // and the Pages Studio's part as the film plays it (the board revealed, what the build did meanwhile played in fast motion until the board meets it, the
    // burst, the pages shown ready one after another; the launch and the end card): never shortened, so a replay plays the same film. (The wait for the site
    // map between the canvas's film and the board, the stage holding the look, is a wait like any other)
    const x = whole.intro, last = Math.max(x.pages ?? 0, x.caught ?? 0, ...Object.values(x.released));
    if (Number.isFinite(x.sitemap)) keep.push([x.sitemap - 500, x.sitemap + 1500]);
    if (x.boardAt !== null) keep.push([x.boardAt - 1000, Math.max(x.boardAt, last) + 2000]);
    if (x.launch !== null) keep.push([x.launch - 1000, (x.end ?? x.launch) + 5000]);
    return compressTimeline(pictureTimes(ev), keep);
  }, [ev, full, finalSpec, brief, mode]);

  // fast while something is performed (the canvas's film, the board's reveal and the burst, the pages finished meanwhile shown, the launch), slow while the
  // pages are only being written, still once the end has been seen: from the newest schedule (`paced`, set as it is made)
  const paced = useRef<Schedule | null>(null);
  // a Build that passed with its last pictures still to come (its `done` says `late`, and no `late.done` yet): the clock goes on, slowly, after the end, so
  // each picture taken after the launch reaches its card as it arrives (a still clock showed them only once the page was opened again)
  const lastBuild = ev?.builds[ev.builds.length - 1]?.events, lastCount = lastBuild?.length ?? 0;
  const lateOpen = useMemo(() => !!lastBuild?.some((e) => e.type === 'done' && e.ok && e.late) && !lastBuild.some((e) => e.type === 'late.done'),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the events change by being added to
    [lastBuild, lastCount]);
  const hzOf = useCallback((at: number) => {
    if (!full) return 2;
    const over = full.done ?? full.stopped;
    const sc = paced.current;
    const hz = !sc ? (over !== null && at > over + 4000 ? 0 : 10) : hzAt(sc, at, over);
    return hz === 0 && lateOpen && mode === 'live' ? 1 : hz;
  }, [full, lateOpen, mode]);
  // (a replay's clock waits for its events: it starts from the beginning of the run, never part-way through)
  const clock = useTheaterClock({ mode, t0: mode === 'live' || ev?.spec.events.length ? ev?.t0 ?? 0 : 0, skew: ev?.skew ?? 0, hzOf, map, startAt: from ?? 0, speed: speed === 2 || speed === 4 ? speed : 1 });
  const t = clock.t;
  const cut = (ev?.t0 ?? 0) + t;

  // the Spec as it stood at `t` (with the look the job preparing it made, where the Spec has none yet): folded again only when an event comes into view
  const specCount = ev ? visibleCount(ev.spec.events, cut) : 0;
  const lookCount = lookSeen(ev?.look ?? null, cut);
  const specEvents = ev?.spec.events;
  const builds = ev?.builds;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `specCount` and `lookCount` are what change the picture, not `cut`
  const folded = useMemo(() => (ev ? withLook(foldSpec((specEvents ?? []).slice(0, specCount)), ev.look, ev.t0, cut) : foldSpec([])), [ev, specEvents, specCount, lookCount]);
  const spec = useMemo(() => (fromBrief && mode === 'live' ? overBrief(folded, fromBrief) : folded), [folded, fromBrief, mode]);

  // Skip, per run: kept for the tab's session, so a reload doesn't perform again what was skipped
  const specId = run?.spec.id ?? '';
  const skipId = `${mode}:${specId}`;
  const [skips, setSkips] = useState<Record<string, number>>({});
  const skipAt = mode === 'live' ? (skips[skipId] ?? readSkip(specId)) : (skips[skipId] ?? null);
  const skip = useCallback(() => {
    setSkips((x) => ({ ...x, [skipId]: t }));
    if (specId && mode === 'live') try { window.sessionStorage.setItem(skipKey(specId), String(Math.round(t))); } catch { /* a private window */ }
  }, [t, skipId, specId, mode]);

  // the spec's own first rows, for a Brief that doesn't carry its demo rows (read once they are made)
  const seeded = !!full && (full.seedMade !== null || full.done !== null || full.stopped !== null);
  const model = useSpecModel(slug, seeded && !brief?.demo.seed);
  const sample = model.data?.seed.sample && Object.keys(model.data.seed.sample).length ? model.data.seed.sample : null;
  // (a Brief approved while its look job was still at work gets its demo rows only when that job ends, after the database has them: the spec's own rows are read
  // again as the run moves on, until they are there, so each table's rows type in on the schema live as they do in a replay)
  const { refetch } = model;
  const moment = full ? [full.seedMade, full.dbPushed, full.seedLoaded, full.done].join(',') : '';
  useEffect(() => { if (seeded && !brief?.demo.seed && !sample) void refetch(); }, [moment]); // eslint-disable-line react-hooks/exhaustive-deps -- `moment` says when to read again
  // (and the Brief, by the version the run was approved with, once that look job has ended: it then carries the rows and the look)
  const qc = useQueryClient();
  const lookEnded = !!ev?.look?.ended;
  useEffect(() => { if (lookEnded) void qc.invalidateQueries({ queryKey: keys.brief(slug).slice(0, 3) }); }, [lookEnded, qc, slug]);

  // when this page first knew the demo rows (live: the Brief's, or the spec's first rows), so the demo data is never played before them: 0 for rows known
  // when the run was first seen (a reload, a replay), else the moment they came (`ROWS_WAIT` at most after the database had them: then its summary plays)
  const expectRows = (spec.seed?.rows ?? 0) > 0 || (brief?.demo.seed?.rows ?? 0) > 0;
  const rowsKnown = !expectRows || [...Object.values(brief?.demo.seed?.catalog ?? {}), ...Object.values(sample ?? {})].some((x) => Array.isArray(x) && x.length > 0);
  const [known, setKnown] = useState<{ id: string; at: number | null } | null>(null);
  const runId = run?.spec.id ?? null;
  if (runId && known?.id !== runId) setKnown({ id: runId, at: rowsKnown ? 0 : null });
  else if (runId && known && known.at === null && rowsKnown) setKnown({ id: runId, at: t });
  const knownAt = known?.id === runId ? known.at : null;
  // when this page could first draw the look (its colours: the Spec's, the look job's, the Brief's once that job has written it): 0 for one it could when the
  // run was first seen, else the moment it could (the run's own moment for it, when that is the one: a reload and a replay agree)
  const lookDrawn = !!(spec.look?.design ?? ev?.drafts.look);
  const [painted, setPainted] = useState<{ id: string; at: number | null } | null>(null);
  if (runId && painted?.id !== runId) setPainted({ id: runId, at: lookDrawn ? 0 : null });
  else if (runId && painted && painted.at === null && lookDrawn) setPainted({ id: runId, at: full?.look != null && full.look <= t && t - full.look < 800 ? full.look : t });
  const paintedAt = painted?.id === runId ? painted.at : null;

  const result = useMemo(() => {
    if (!run || !ev || !full) return null;
    const seen = asOf(full, t);
    // from the Brief's world: what the Brief made was there at Approve. The Approve run (`oneRun`) has its plan and its workflows made (the
    // interview's film drew them) and the look the Brief has, and performs the rest as it happens; any other run performs none of it
    const made = !!fromBrief && mode === 'live';
    const film = made && !!oneRun;
    // (made at Approve is made at 0, whenever the run tells it: a scene ready only after a Skip or a stop would play then, as one that lands late)
    const m: Milestones = film
      ? { ...seen, plan: seen.plan ?? 0, workflowsDone: seen.workflowsDone ?? 0, compiled: true, look: fromBrief.look ? 0 : seen.look, seedMade: seen.seedMade ?? (fromBrief.seed ? 0 : null) }
      : made ? {
        ...seen, plan: 0, workflowsDone: 0, schemaDone: 0, look: fromBrief.look || seen.look !== null ? 0 : null, seedMade: seen.seedMade ?? (fromBrief.seed ? 0 : null),
        // (its database is there too, with the demo rows in it)
        dbStart: 0, dbPushed: 0, seedLoaded: 0, dbTold: true,
      } : seen;
    // (live, the demo data waits for its rows to be known on this page: until then the stage holds on the schema while they load, for `ROWS_WAIT` at most)
    if (film && expectRows && m.seedLoaded !== null) {
      const loaded = m.seedLoaded;
      if (knownAt === null) { if (t < loaded + ROWS_WAIT) m.seedLoaded = null; }
      else if (knownAt <= loaded + ROWS_WAIT) m.seedLoaded = Math.max(loaded, knownAt);
    }
    // (and the look for its colours to be drawn here (2026-11-26 film plan §A.1): until then the stage says Studio is finishing it, for `LOOK_WAIT` at most;
    // the look then plays whole from when they came, every entrance seen)
    if (film && m.look !== null && m.look > 0) {
      const ready = m.look;
      if (paintedAt === null) m.look = t < ready + LOOK_WAIT ? null : ready + LOOK_WAIT;
      else if (paintedAt > ready) m.look = Math.min(paintedAt, ready + LOOK_WAIT);
    }
    const lookAt = film && paintedAt !== null && m.look !== null && paintedAt > m.look ? paintedAt : null;
    const end = runEnd(m);
    const sizes = sizesOf(spec, brief, sample);
    // a stop ends the performance where it is, as a Skip would: what was made is shown, nothing waits for the rest
    const cutAt = made && !film ? 0 : end.kind === 'stopped' && end.at !== null ? Math.min(skipAt ?? Number.POSITIVE_INFINITY, end.at) : skipAt;
    const sc = schedule(sizes, m, { skipAt: cutAt, reduced, lookAt });
    // the end as the film shows it: once its end card's moment comes (the film may lag the build, which goes on meanwhile)
    const at = liveTimes(sc, m).end;
    const shownEnd: RunEnd = end.kind === 'running' || at === null || t < at ? { kind: 'running', at: null } : { kind: end.kind, at };
    return { m, end: shownEnd, sizes, sc };
  }, [run, ev, full, t, spec, brief, sample, skipAt, reduced, fromBrief, mode, oneRun, expectRows, knownAt, paintedAt]);
  useEffect(() => { paced.current = result?.sc ?? null; });

  // the Pages Studio's moment (schedule.ts `presentAt`): the board shows the run as it stood then, what the build did meanwhile played in fast motion; the
  // Build, the Spec and the agents folded there again only when an event comes into view there
  const P = result ? presentAt(result.sc.intro, t) : t;
  const behind = P < t;
  const atP = (ev?.t0 ?? 0) + P;
  const buildCount = ev ? buildsSeen(ev.builds, atP) : 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `buildCount` is what changes the picture, not the moment
  const build = useMemo(() => (builds ? foldBuilds(builds, atP) : null), [builds, buildCount]);
  const specCountP = ev ? visibleCount(ev.spec.events, atP) : 0, lookCountP = lookSeen(ev?.look ?? null, atP);
  const boardSpec = useMemo(() => {
    if (!ev || (specCountP === specCount && lookCountP === lookCount)) return spec;
    const f = withLook(foldSpec(ev.spec.events.slice(0, specCountP)), ev.look, ev.t0, ev.t0 + P);
    return fromBrief && mode === 'live' ? overBrief(f, fromBrief) : f;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the counts at the board's moment are what change it, not the moment
  }, [ev, spec, specCount, lookCount, specCountP, lookCountP, fromBrief, mode]);
  // the Build as the film shows it: the same object while what it shows is the same (`shownKey`)
  const key = result ? shownKey(result.sc, t) : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` says when what it shows changes, not `t` or the schedule (new on every tick)
  const shown = useMemo(() => (result ? shownBuild(build, result.sc, t) : build), [build, key]);
  // a page's draft is its writer's words while the page is being written: a draft is kept only while its page's build says it is being written (a draft
  // outlives its writing: the page written, or a build made again that has it planned), so a card, the close-up and the director's focus read writing only then;
  // and only once the board has met the build (a draft is live: the board's fast motion shows what was written then, not now)
  const writing = behind ? '' : shown?.pages.filter((p) => p.state === 'writing').map((p) => p.id).join(' ') ?? '';
  const drawn = useMemo(() => {
    if (!ev) return null;
    const ids = new Set(writing.split(' '));
    return { ...ev.drafts, pages: Object.fromEntries(Object.entries(ev.drafts.pages).filter(([id]) => ids.has(id))) };
  }, [ev, writing]);
  // a simulation shows the site map being drafted as it would have been live (drafts are never stored): the frame's
  // pages arriving one by one over the 35 s before it landed
  const framePages = useMemo(() => (mode === 'sim' ? (specEvents ?? []).find((e) => e.type === 'spec.screens') : undefined), [mode, specEvents]);
  const draftCount = framePages && full?.frame != null && t < full.frame
    ? Math.floor(((framePages as Extract<typeof framePages, { type: 'spec.screens' }>).plan.pages.length) * Math.min(1, Math.max(0, (t - (full.frame - 35000)) / 35000)))
    : -1;
  const drafts = useMemo<Drafts | null>(() => {
    if (!drawn) return null;
    if (draftCount < 0 || !framePages) return drawn;
    return { ...drawn, screens: (framePages as Extract<typeof framePages, { type: 'spec.screens' }>).plan.pages.slice(0, draftCount) };
  }, [drawn, draftCount, framePages]);
  const frame = useMemo(() => (result && ev ? direct({ t, spec, build: shown, drafts: drafts ?? ev.drafts, m: result.m, name: project?.name ?? 'Your app', end: result.end, board: boardSpec }, result.sc) : null),
    [result, ev, t, spec, shown, drafts, project?.name, boardSpec]);

  const stopped = result?.end.kind === 'stopped';
  const tracks = useMemo(() => (ev && full ? agentTracks(ev, cut, full.lookMode, stopped) : []), [ev, full, cut, stopped]);
  const met = behind ? null : tracks;
  const boardTracks = useMemo(() => met ?? (ev && full ? agentTracks(ev, ev.t0 + P, full.lookMode, stopped) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the events in view at the board's moment are what change them (`tracks` once it has met the build)
    [met, ev, full, specCountP, buildCount, stopped]);
  const mapN = full ? Object.values(full.mapAt).filter((x) => x <= P).length : 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- how many are mapped by then is what changes it
  const mapped = useMemo(() => (full ? Object.fromEntries(Object.entries(full.mapAt).filter(([, x]) => x <= P)) : {}), [full, mapN]);
  const intro = result?.sc.intro;
  const studio = useMemo<Studio>(() => ({ at: P, k: intro?.k ?? 1, catching: !!intro && intro.revealEnd !== null && t > intro.revealEnd && P < t - BEHIND, spec: boardSpec, tracks: boardTracks, mapped }),
    [P, t, intro, boardSpec, boardTracks, mapped]);
  const cost = useMemo(() => (ev ? costAt(ev, cut) : 0), [ev, cut]);

  if (!run || !ev || !result || !frame) return null;
  const shownEv = drafts ? { ...ev, drafts } : ev;
  return { run, ev: shownEv, mode, clock, map, t, spec, build: shown, brief, m: result.m, sizes: result.sizes, schedule: result.sc, frame, end: result.end, sample, tracks, studio, cost, reduced, skip };
}
