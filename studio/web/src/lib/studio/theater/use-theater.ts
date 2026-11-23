'use client';

/**
 * Everything the Build theater shows, at the moment its clock says: the run's jobs and events, the Spec and the Build
 * as they stood then, the milestones, the schedule, the frame (scene, camera, captions, rail), every agent's track and
 * the cost. Live by default; `watch` replays a finished run (idle stretches shortened, 1×/2×/4×); `sim` replays one
 * with nothing shortened, to see the live path again.
 * `run`: the run's jobs as the caller has them (the Build view's turn: its plan and its builds, made in one run or in two
 * steps); else the newest Spec and the Builds that follow it (`runJobsOf`). `fromBrief`: the world the run starts from (the
 * Brief's, from-brief.ts `briefSpec`; live only): what the Brief made (the workflows, the data model, and the look and the demo
 * rows when it has them) was made before Approve, so it is not performed again, and the plan's picture is drawn over it
 * (`overBrief`): the stage goes straight to what is new.
 */
import { useCallback, useMemo, useState } from 'react';
import type { Brief } from 'studio-shared';
import type { BuildState } from '@/components/studio/build/build-state';
import { buildsSeen, foldBuilds } from './fold';
import { useBrief, useJobs, useProject, useSpecModel } from '@/lib/studio/api';
import { foldSpec, type SpecState } from '@/lib/studio/spec-state';
import { overBrief } from './from-brief';
import { agentTracks, type Track } from './agents';
import { direct, sizesOf } from './director';
import { asOf, milestonesOf, runEnd } from './milestones';
import { schedule } from './schedule';
import { SAME, compressTimeline, costAt, pictureTimes, visibleCount, type Compressed } from './timeline';
import type { Drafts, Frame, Milestones, RunEnd, RunEvents, Schedule, Sizes } from './types';
import { useReducedMotion } from './use-reduced-motion';
import { runJobsOf, useRunEvents, type RunJobs } from './use-run-events';
import { useTheaterClock, type Clock, type ClockMode } from './use-theater-clock';

export type Theater = {
  run: RunJobs;
  ev: RunEvents;
  mode: ClockMode;
  clock: Clock;
  map: Compressed;
  /** ms since the Approve */
  t: number;
  spec: SpecState;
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
  cost: number;
  reduced: boolean;
  skip(): void;
};

const skipKey = (id: string) => `studio:theater-skip:${id}`;
const readSkip = (id: string): number | null => {
  if (!id || typeof window === 'undefined') return null;
  try { const v = window.sessionStorage.getItem(skipKey(id)); return v ? Number(v) : null; } catch { return null; }
};

export function useTheater({ slug, watch, sim, from, speed, run: given, fromBrief }: { slug: string; watch?: string | null; sim?: boolean; from?: number; speed?: number; run?: RunJobs | null; fromBrief?: SpecState | null }): Theater | null {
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
  const finalSpec = useMemo(() => (ev && mode === 'replay' ? foldSpec(ev.spec.events) : null), [ev, mode]);
  const map = useMemo<Compressed>(() => {
    if (!ev || !full || !finalSpec || mode !== 'replay') return SAME;
    const whole = schedule(sizesOf(finalSpec, brief, null), full, { skipAt: null, reduced: false });
    const keep: [number, number][] = whole.beats.filter((b) => b.mode === 'performed' || b.mode === 'cut-in').map((b) => [b.start, b.end]);
    for (const at of [full.frame, full.firstWriter, full.allPagesReady, full.done ?? full.stopped]) if (at !== null) keep.push([at - 1000, at + 9000]);
    return compressTimeline(pictureTimes(ev), keep);
  }, [ev, full, finalSpec, brief, mode]);

  // fast while something is performed (until shortly after the site map lands), slow while live, still once over
  const hzOf = useCallback((at: number) => {
    if (!full) return 2;
    const over = full.done ?? full.stopped;
    if (over !== null && at > over + 4000) return 0;
    return at < (full.frame ?? Number.POSITIVE_INFINITY) + 14000 ? 10 : 2;
  }, [full]);
  const clock = useTheaterClock({ mode, t0: ev?.t0 ?? 0, skew: ev?.skew ?? 0, hzOf, map, startAt: from ?? 0, speed: speed === 2 || speed === 4 ? speed : 1 });
  const t = clock.t;
  const cut = (ev?.t0 ?? 0) + t;

  // the Spec and the run's Builds as they stood at `t`: folded again only when an event comes into view
  const specCount = ev ? visibleCount(ev.spec.events, cut) : 0;
  const buildCount = ev ? buildsSeen(ev.builds, cut) : 0;
  const specEvents = ev?.spec.events;
  const builds = ev?.builds;
  const folded = useMemo(() => foldSpec((specEvents ?? []).slice(0, specCount)), [specEvents, specCount]);
  const spec = useMemo(() => (fromBrief && mode === 'live' ? overBrief(folded, fromBrief) : folded), [folded, fromBrief, mode]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `buildCount` is what changes the picture, not `cut`
  const build = useMemo(() => (builds ? foldBuilds(builds, cut) : null), [builds, buildCount]);
  // a page's draft is its writer's words while the page is being written: a draft is kept only while its page's build says it is being written (a draft
  // outlives its writing: the page written, or a build made again that has it planned), so a card, the close-up and the director's focus read writing only then
  const writing = build?.pages.filter((p) => p.state === 'writing').map((p) => p.id).join(' ') ?? '';
  const drawn = useMemo(() => {
    if (!ev) return null;
    const ids = new Set(writing.split(' '));
    return { ...ev.drafts, pages: Object.fromEntries(Object.entries(ev.drafts.pages).filter(([id]) => ids.has(id))) };
  }, [ev, writing]);

  // Skip, per run: kept for the tab's session, so a reload doesn't perform again what was skipped
  const specId = run?.spec.id ?? '';
  const skipId = `${mode}:${specId}`;
  const [skips, setSkips] = useState<Record<string, number>>({});
  const skipAt = mode === 'live' ? (skips[skipId] ?? readSkip(specId)) : (skips[skipId] ?? null);
  const skip = useCallback(() => {
    setSkips((x) => ({ ...x, [skipId]: t }));
    if (specId && mode === 'live') try { window.sessionStorage.setItem(skipKey(specId), String(Math.round(t))); } catch { /* a private window */ }
  }, [t, skipId, specId, mode]);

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

  // the spec's own first rows, for a Brief that doesn't carry its demo rows (read once they are made)
  const seeded = !!full && (full.seedMade !== null || full.done !== null || full.stopped !== null);
  const sample = useSpecModel(slug, seeded && !brief?.demo.seed).data?.seed.sample ?? null;

  const result = useMemo(() => {
    if (!run || !ev || !full) return null;
    const seen = asOf(full, t);
    // from the Brief's world: what the Brief made was there at Approve, and nothing of it is performed
    const made = fromBrief && mode === 'live';
    const m: Milestones = made ? { ...seen, plan: seen.plan ?? 0, workflowsDone: seen.workflowsDone ?? 0, schemaDone: seen.schemaDone ?? 0, look: seen.look ?? (fromBrief.look ? 0 : null), seedMade: seen.seedMade ?? (fromBrief.seed ? 0 : null) } : seen;
    const end = runEnd(m);
    const sizes = sizesOf(spec, brief, sample);
    // a stop ends the performance where it is, as a Skip would: what was made is shown, nothing waits for the rest
    const cutAt = made ? 0 : end.kind === 'stopped' && end.at !== null ? Math.min(skipAt ?? Number.POSITIVE_INFINITY, end.at) : skipAt;
    const sc = schedule(sizes, m, { skipAt: cutAt, reduced });
    const frame = direct({ t, spec, build, drafts: drafts ?? ev.drafts, m, name: project?.name ?? 'Your app', end }, sc);
    return { m, end, sizes, sc, frame };
  }, [run, ev, full, t, spec, build, brief, sample, skipAt, reduced, project?.name, drafts, fromBrief, mode]);

  const stopped = result?.end.kind === 'stopped';
  const tracks = useMemo(() => (ev && full ? agentTracks(ev, cut, full.lookMode, stopped) : []), [ev, full, cut, stopped]);
  const cost = useMemo(() => (ev ? costAt(ev, cut) : 0), [ev, cut]);

  if (!run || !ev || !result) return null;
  const shownEv = drafts ? { ...ev, drafts } : ev;
  return { run, ev: shownEv, mode, clock, map, t, spec, build, brief, m: result.m, sizes: result.sizes, schedule: result.sc, frame: result.frame, end: result.end, sample, tracks, cost, reduced, skip };
}
