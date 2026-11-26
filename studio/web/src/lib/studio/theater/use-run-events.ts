'use client';

/**
 * Every event of one run, as the page has them: the Spec approved with its Brief, the Builds that follow it (its
 * companion, then any that continued it), and the job preparing the look when it was still at work at Approve — each
 * replayed from its start, then live. Stored events are batched per animation frame; what the agents are writing right
 * now (live only, never stored) is kept apart and published a few times a second.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DesignTokens, LiveEvent, ScreenPage, StoredJobEvent } from 'studio-shared';
import { subscribeJob } from '@/lib/studio/api';
import type { Job } from '@/lib/mock/studio/schemas';
import { atOf } from './timeline';
import { NO_DRAFTS, type Drafts, type JobEvents, type RunEvents } from './types';

export type RunJobs = { spec: Job; builds: Job[]; look: Job | null };

const active = (j: Job) => j.status === 'RUNNING' || j.status === 'QUEUED';
const when = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);

/**
 * The run's jobs, from the project's job list: the Spec (the newest, or the one asked for), its Builds — its companion
 * and every Build after it until the next Spec — and the look job that was still at work when it was approved.
 */
export function runJobsOf(jobs: Job[] | undefined, specId?: string | null): RunJobs | null {
  if (!jobs?.length) return null;
  const spec = specId ? jobs.find((j) => j.id === specId && j.kind === 'SPEC') : jobs.find((j) => j.kind === 'SPEC');
  if (!spec) return null;
  const companion = jobs.find((j) => j.kind === 'BUILD' && j.ref === spec.id);
  const nextSpec = jobs.filter((j) => j.kind === 'SPEC' && when(j.createdAt) > when(spec.createdAt)).sort((a, b) => when(a.createdAt) - when(b.createdAt))[0];
  const builds = companion
    ? jobs.filter((j) => j.kind === 'BUILD' && when(j.createdAt) >= when(companion.createdAt) && (!nextSpec || when(j.createdAt) < when(nextSpec.createdAt))).sort((a, b) => when(a.createdAt) - when(b.createdAt))
    : [];
  const t0 = when(spec.approvedAt ?? spec.createdAt);
  const look = jobs.find((j) => j.kind === 'LOOK' && when(j.createdAt) <= t0 + 5000 && (!j.endedAt || when(j.endedAt) > t0)) ?? null;
  return { spec, builds, look };
}

type Buffer = { events: StoredJobEvent[]; pending: StoredJobEvent[]; seen: Set<number>; done: boolean };
/** What the page has of the run, published to render: events and endings per job, the drafts, the clock skew. */
type Snapshot = { spec: string; events: Record<string, StoredJobEvent[]>; done: Record<string, boolean>; drafts: Drafts; skew: number };
const EMPTY: Snapshot = { spec: '', events: {}, done: {}, drafts: NO_DRAFTS, skew: 0 };

export function useRunEvents(run: RunJobs | null): RunEvents | null {
  const ids = useMemo(() => (run ? [run.spec.id, ...run.builds.map((b) => b.id), ...(run.look ? [run.look.id] : [])] : []), [run]);
  const key = ids.join(',');
  const specId = run?.spec.id ?? '';
  const [snap, setSnap] = useState<Snapshot>(EMPTY);
  const buffers = useRef(new Map<string, Buffer>());
  const subs = useRef(new Map<string, () => void>());
  const drafts = useRef<Drafts>(NO_DRAFTS);
  const skew = useRef(0);
  // publishing goes through refs owned by the hook, not by one effect run: a job joining the run (the companion Build,
  // a continued one) never leaves the jobs already followed with callbacks that no longer publish
  const frame = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const owner = useRef('');

  const publish = useCallback(() => {
    const events: Record<string, StoredJobEvent[]> = {};
    const done: Record<string, boolean> = {};
    for (const [id, b] of buffers.current) {
      if (b.pending.length) { b.events = b.events.concat(b.pending); b.pending = []; }
      events[id] = b.events;
      done[id] = b.done;
    }
    setSnap({ spec: owner.current, events, done, drafts: drafts.current, skew: skew.current });
  }, []);
  const soon = useCallback(() => { frame.current ||= requestAnimationFrame(() => { frame.current = 0; publish(); }); }, [publish]);
  const later = useCallback(() => { timer.current ??= setTimeout(() => { timer.current = null; publish(); }, 200); }, [publish]);

  // a new run (another Spec) starts from nothing
  useEffect(() => {
    const open = subs.current;
    const kept = buffers.current;
    return () => {
      for (const stop of open.values()) stop();
      open.clear();
      kept.clear();
      drafts.current = NO_DRAFTS;
      skew.current = 0;
      if (frame.current) cancelAnimationFrame(frame.current);
      if (timer.current) clearTimeout(timer.current);
      frame.current = 0;
      timer.current = null;
    };
  }, [specId]);

  useEffect(() => {
    if (!specId) return;
    owner.current = specId;
    for (const id of key.split(',').filter(Boolean)) {
      if (subs.current.has(id)) continue;
      const buf: Buffer = { events: [], pending: [], seen: new Set(), done: false };
      buffers.current.set(id, buf);
      const stop = subscribeJob(id, (e) => {
        if (buf.seen.has(e.seq)) return;
        buf.seen.add(e.seq);
        buf.pending.push(e);
        if (e.type === 'done') buf.done = true;
        soon();
      }, (e: LiveEvent) => {
        const at = atOf(e);
        skew.current = skew.current ? Math.min(skew.current, Date.now() - at) : Date.now() - at;
        const d = drafts.current;
        if (e.type === 'build.draft') drafts.current = { ...d, pages: { ...d.pages, [e.page]: { sketch: e.sketch, writer: e.writer, at } } };
        else if (e.type === 'spec.draft' && e.kind === 'screens') {
          // a planner that starts its site map over streams a short list again: the board keeps the longer one it was showing until the new one
          // reaches it (or the site map itself lands), so pages never vanish from it (petalroute, 2026-11-26: 37 drafted pages, then 2)
          const next = Array.isArray(e.value) ? (e.value as ScreenPage[]) : d.screens;
          drafts.current = { ...d, screens: next && d.screens && next.length < d.screens.length ? d.screens : next };
        }
        else if (e.type === 'spec.draft' && e.kind === 'look') drafts.current = { ...d, look: e.value as DesignTokens };
        else if (e.type === 'spec.thinking') drafts.current = { ...d, thinking: e.text };
        else return;
        later();
      });
      subs.current.set(id, stop);
    }
    // a job with nothing to replay yet still shows as an empty run
    soon();
  }, [key, specId, soon, later]);

  return useMemo(() => {
    if (!run || snap.spec !== run.spec.id) return null;
    const of = (j: Job): JobEvents => ({ job: j, events: snap.events[j.id] ?? [], ended: !!snap.done[j.id] || !active(j) });
    return {
      t0: when(run.spec.approvedAt ?? run.spec.createdAt),
      spec: of(run.spec),
      builds: run.builds.map(of),
      look: run.look ? of(run.look) : null,
      drafts: snap.drafts,
      skew: snap.skew,
    };
  }, [run, snap]);
}
