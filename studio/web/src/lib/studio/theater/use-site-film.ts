'use client';

/**
 * Everything the website build film shows, at the moment its clock says (views/site-stage.tsx draws it; the Build view's head reads its rail): the run's
 * jobs and events (use-run-events.ts), the run folded at the clock (site-run.ts), the schedule of what is performed when and the frame on stage
 * (site-director.ts). Live by default; `?watch=<plan job>` replays a finished run (long waits shortened, 1×/2×/4×); `?sim=1` plays it with nothing
 * shortened. The app's film is use-theater.ts; this is its website's: one clock, the same Skip (kept for the tab's session, per run), the same replay.
 */
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { siteLookKey, type SiteBrief, type SitePrepared } from 'studio-shared';
import type { CrewMember } from './crew';
import { boardOf, directSite, hzAt, siteReplayMap, siteSchedule, type SiteBoard, type SiteFrame, type SiteSchedule } from './site-director';
import { foldSiteRun, LEAD_LINGER, noLeads, siteLeads, siteMilestones, siteWork, type LeadSlots, type SiteMilestones, type SiteRun } from './site-run';
import { SAME, visibleCount, type Compressed } from './timeline';
import type { RunEvents } from './types';
import { useReducedMotion } from './use-reduced-motion';
import { runJobsOf, useRunEvents, type RunJobs } from './use-run-events';
import { useTheaterClock, type Clock, type ClockMode } from './use-theater-clock';
import { useJobs, useSiteBrief } from '@/lib/studio/api';
import type { Job, Project } from '@/lib/mock/studio/schemas';

export type SiteFilm = {
  run: RunJobs;
  ev: RunEvents;
  mode: ClockMode;
  clock: Clock;
  map: Compressed;
  /** ms since the Approve */
  t: number;
  state: SiteRun;
  ms: SiteMilestones;
  schedule: SiteSchedule;
  board: SiteBoard;
  frame: SiteFrame;
  /** One figure a card someone works on (at most six): the card's team, its lead's words and how many help it. */
  crew: CrewMember[];
  /** Every agent at work on the board, and in a few words ("9 writers · 1 fixer"). */
  work: { n: number; words: string };
  brief: SiteBrief | null;
  prepared: SitePrepared | null;
  name: string;
  /** The running site's address (the run's `site.live`; a finished site's preview before its events are read). */
  url: string | null;
  /**
   * Where the board's cards and its header strip show the running site (./site-live-card.tsx): while the build is watched live, the run's site;
   * a finished one opened later, its preview only while it is awake. Null in a replay (it would show the site as it is now, not then).
   */
  liveBase: string | null;
  reduced: boolean;
  skip(): void;
};

const skipKey = (id: string) => `studio:theater-skip:${id}`;
const readSkip = (id: string): number | null => {
  if (!id || typeof window === 'undefined') return null;
  try { const v = window.sessionStorage.getItem(skipKey(id)); return v ? Number(v) : null; } catch { return null; }
};

const active = (j: Job | null | undefined) => j?.status === 'RUNNING' || j?.status === 'QUEUED';

/**
 * The film of a website's turn: `spec` its plan, `builds` the builds of the turn up to the one shown (as the Build view has them). Null until the run's
 * events are on the page (a finished run opened is shown whole at once, never played from its start for the moment they take to arrive).
 */
export function useSiteFilm({ slug, project, spec, builds, on }: { slug: string; project: Project | undefined; spec: Job | null; builds: Job[]; on: boolean }): SiteFilm | null {
  const q = useSearchParams();
  const watch = on ? q.get('watch') : null;
  const sim = q.get('sim') === '1';
  const from = Number(q.get('from') ?? 0) || 0, speedAsked = Number(q.get('speed') ?? 1);
  const { data: jobs } = useJobs(slug, on);
  const { data: briefView } = useSiteBrief(slug, spec?.briefVersion, on && !!spec);
  const reduced = useReducedMotion();
  const mode: ClockMode = sim ? 'sim' : watch ? 'replay' : 'live';

  // the turn's jobs, and the look job that was still at work when it was approved; a replay of another plan is that plan's run
  const ids = [spec, ...builds].map((j) => (j ? `${j.id}:${j.status}` : '')).join(' ');
  const run = useMemo((): RunJobs | null => {
    if (!on || !spec) return null;
    if (watch && watch !== spec.id) return runJobsOf(jobs, watch);
    return { ...(runJobsOf(jobs, spec.id) ?? { look: null }), spec, builds };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ids` (the jobs and their states) say what the run is
  }, [on, ids, watch, jobs]);
  const ev = useRunEvents(run);
  const brief = briefView?.data ?? null;
  const prepared = brief?.prepared && brief.prepared.key === siteLookKey(brief) ? brief.prepared : null;

  // the run as a whole (every event the page has): its moments, and the replay's time line
  const ms = useMemo(() => (ev ? siteMilestones(ev, prepared) : null), [ev, prepared]);
  const planned = useMemo(() => {
    let n = 0;
    for (const e of ev?.spec.events ?? []) if (e.type === 'site.plan') n = e.plan.pages.length;
    return n;
  }, [ev]);
  const map = useMemo<Compressed>(() => (ev && mode === 'replay' ? siteReplayMap(ev, prepared, planned) : SAME), [ev, mode, prepared, planned]);

  // fast while something is performed, slow while the pages are only being made, still once the end has been seen (from the newest schedule, set as it is made)
  const paced = useRef<{ sc: SiteSchedule; ended: boolean } | null>(null);
  // (off, for an app's Build view, which calls this too: 0, so the clock never ticks there and the view is not drawn again ten times a second)
  const hzOf = useCallback((at: number) => (!on ? 0 : paced.current ? hzAt(paced.current.sc, at, paced.current.ended) : 10), [on]);
  const clock = useTheaterClock({ mode, t0: mode === 'live' || ev?.spec.events.length ? ev?.t0 ?? 0 : 0, skew: ev?.skew ?? 0, hzOf, map, startAt: from, speed: speedAsked === 2 || speedAsked === 4 ? speedAsked : 1 });
  const t = clock.t;
  const cut = (ev?.t0 ?? 0) + t;

  // Skip, per run: kept for the tab's session, so a reload doesn't perform again what was skipped
  const specId = run?.spec.id ?? '';
  const skipId = `${mode}:${specId}`;
  const [skips, setSkips] = useState<Record<string, number>>({});
  const skipAt = mode === 'live' ? (skips[skipId] ?? readSkip(specId)) : (skips[skipId] ?? null);
  const skip = useCallback(() => {
    setSkips((x) => ({ ...x, [skipId]: t }));
    if (specId && mode === 'live') try { window.sessionStorage.setItem(skipKey(specId), String(Math.round(t))); } catch { /* a private window */ }
  }, [t, skipId, specId, mode]);

  // the run as it stood at the clock: folded again only when an event comes into view
  const seen = ev ? [ev.look, ev.spec, ...ev.builds].reduce((n, j) => n + (j ? visibleCount(j.events, cut) : 0), 0) : 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `seen` (the events in view) is what changes the run, not the clock
  const state = useMemo(() => (ev ? foldSiteRun(ev, cut, prepared) : null), [ev, seen, prepared]);
  // the figures, kept from one moment to the next (a figure walks from a card that is done to the next): again when the run changes, and every half second while one lingers
  const leads = useRef<LeadSlots>(noLeads());
  const lingering = [...leads.current.slots.values()].some((x) => x.freedAt !== null && t - x.freedAt < LEAD_LINGER + 500);
  const tick = lingering ? Math.floor(t / 500) : 0;
  const crew = useMemo(() => {
    if (!state) return [];
    const { crew: c, next } = siteLeads(state, t, leads.current);
    leads.current = next;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the run, and the clock only while a figure lingers
  }, [state, tick]);
  const work = useMemo(() => (state ? siteWork(state) : { n: 0, words: '' }), [state]);

  const result = useMemo(() => {
    if (!ev || !ms || !state) return null;
    // a stop or a run that did not finish ends the performance where it is, as a Skip would; the film's end is its end card's moment
    const sc = siteSchedule(ms, Math.max(planned, state.pages.length), { skipAt, reduced });
    const over = state.end.kind !== 'running' && sc.endAt !== null && t >= sc.endAt;
    const board = boardOf(state, sc, t, { over });
    const frame = directSite(state, sc, board, t, { name: brief?.site.name || project?.name || 'Your site', prepared, reduced });
    return { sc, board, frame };
  }, [ev, ms, state, planned, skipAt, reduced, t, brief, project?.name, prepared]);
  useEffect(() => { if (result) paced.current = { sc: result.sc, ended: result.frame.end !== 'running' }; });

  // a finished run's events not on the page yet: not played from its start meanwhile
  const unread = !!ev && ev.spec.events.length === 0 && (mode !== 'live' || !active(run?.spec));
  if (!run || !ev || !ms || !state || !result || unread) return null;
  const running = state.end.kind === 'running';
  // a replay draws the site as it is now (the address it ran at is gone or another's), from the moment the run's own site came up: each card the finished
  // page, its sections shown as the replay reaches them (theater/site-page-live.tsx `replay`)
  const now = project?.preview?.awake === false ? null : project?.preview?.webUrl ?? null;
  const replayBase = state.liveUrl ? now : null;
  const url = mode !== 'live' ? replayBase : state.liveUrl ?? (result.frame.end === 'ready' ? now : null);
  // (a build that just ended keeps the address it ran at, so nothing reloads; one known to be asleep has none)
  const liveBase = mode !== 'live' ? replayBase : running ? state.liveUrl : project?.preview?.awake === false ? null : state.liveUrl ?? project?.preview?.webUrl ?? null;
  return {
    run, ev, mode, clock, map, t, state, ms, schedule: result.sc, board: result.board, frame: result.frame, crew: result.frame.crewOut ? crew : [], work,
    brief, prepared, name: brief?.site.name || project?.name || 'Your site', url, liveBase, reduced, skip,
  };
}
