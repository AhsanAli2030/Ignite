/**
 * Every agent of a run, with when it worked: the data side's lanes (most of them the generator, not AI — and they say
 * so), the site map's planner and mappers, the page writers, the checker and the fixer. Read from the run's events up
 * to a moment, so the rail and its sparkline show what was at work then — live or in a replay.
 */
import type { LaneState, StoredJobEvent } from 'studio-shared';
import { atOf } from './timeline';
import type { Milestones, RunEvents } from './types';

export type TrackGroup = 'data' | 'map' | 'pages';
export type Track = {
  id: string;
  /** An app's groups (TrackGroup), or a website's own (design, words, build). */
  group: string;
  label: string;
  /** What it does, in words — and, for the generator, that no AI was used. Never the model it runs on. */
  who: string;
  kind: 'ai' | 'generator';
  /** `stopped`: at work when the person stopped the run (their Stop is not a failure). */
  state: LaneState | 'stopped';
  /** What it last said it was doing. */
  task?: string;
  /** ms since the Approve that it started its current work. */
  since: number | null;
  intervals: { from: number; to: number | null }[];
  /** Where it works, as its `build.agent` lane says (newer runs only): the page a writer is on now, and the pages it has (crew.ts reads them). */
  page?: string;
  pages?: string[];
};

type Ev<T extends StoredJobEvent['type']> = Extract<StoredJobEvent, { type: T }>;

const LANE: Record<string, { group: TrackGroup; label: string }> = {
  schema: { group: 'data', label: 'Data model' },
  workflows: { group: 'data', label: 'Workflows' },
  look: { group: 'data', label: 'Look' },
  seed: { group: 'data', label: 'Demo data' },
  check: { group: 'data', label: 'Checker' },
  screens: { group: 'map', label: 'Site plan' },
};

/** Who a lane is, in honest words: the generator from the Brief (no AI), or which agent. */
function whoOfLane(lane: string, text: string | undefined, lookMode: Milestones['lookMode']): { who: string; kind: Track['kind'] } {
  const fromBrief = /from your brief|preparing your/i.test(text ?? '');
  switch (lane) {
    case 'schema': return fromBrief ? { who: 'From your brief · no AI', kind: 'generator' } : { who: 'Schema agent', kind: 'ai' };
    case 'workflows': return fromBrief ? { who: 'From your brief · no AI', kind: 'generator' } : { who: 'Workflows agent', kind: 'ai' };
    case 'seed': return { who: 'Generator · no AI', kind: 'generator' };
    case 'check': return /^fixing/i.test(text ?? '') ? { who: 'Editor', kind: 'ai' } : { who: 'app:check · no AI', kind: 'generator' };
    case 'look': return lookMode === 'brief' ? { who: 'Made before Approve', kind: 'generator' } : { who: 'Look agent', kind: 'ai' };
    case 'screens': return { who: 'Screens agent', kind: 'ai' };
    default: return { who: 'Agent', kind: 'ai' };
  }
}

/** A build's agent, in words: Writer 3 (writing the pages its label names), the checker (no AI), the fixer. */
function buildAgent(a: Ev<'build.agent'>): { label: string; who: string; kind: Track['kind']; task?: string } {
  const n = /^w(\d+)$/.exec(a.id)?.[1];
  if (n) return { label: `Writer ${n}`, who: 'Writes pages', kind: 'ai', task: a.text ?? a.label };
  if (a.id === 'checker') return { label: 'Checker', who: 'app:check · no AI', kind: 'generator', task: a.text };
  if (a.id === 'fixer') return { label: 'Fixer', who: 'Fixes pages', kind: 'ai', task: a.text };
  const generator = /generator/i.test(a.model);
  return { label: a.label, who: generator ? 'Generator · no AI' : 'Agent', kind: generator ? 'generator' : 'ai', task: a.text };
}

/** `stopped`: the run stopped — anything still at work then didn't finish: stopped, when it was the person's Stop; failed, when the run failed. */
export function agentTracks(run: RunEvents, cut: number, lookMode: Milestones['lookMode'], stopped = false): Track[] {
  const tracks = new Map<string, Track>();
  const update = (id: string, at: number, state: LaneState, make: () => Omit<Track, 'state' | 'since' | 'intervals'>, task?: string) => {
    let tr = tracks.get(id);
    if (!tr) { tr = { ...make(), state: 'waiting', since: null, intervals: [] }; tracks.set(id, tr); }
    else Object.assign(tr, make());
    const open = tr.intervals[tr.intervals.length - 1];
    if (state === 'working') {
      if (!open || open.to !== null) { tr.intervals.push({ from: at, to: null }); tr.since = at; }
    } else if (open && open.to === null) {
      open.to = at;
      tr.since = null;
    }
    tr.state = state;
    if (task !== undefined) tr.task = task;
  };
  const rel = (e: StoredJobEvent) => atOf(e) - run.t0;

  // a change to the plan loads a database that exists: its steps are not shown as the database being made (milestones.ts reads it the same way)
  const edit = run.spec.events.some((e) => e.type === 'spec.snapshot');
  for (const e of run.spec.events) {
    if (atOf(e) > cut) break;
    if (e.type === 'lane') {
      const l = e as Ev<'lane'>;
      const base = LANE[l.lane];
      if (!base) continue;
      update(`lane:${l.lane}`, rel(e), l.state, () => ({ id: `lane:${l.lane}`, ...base, ...whoOfLane(l.lane, l.text, lookMode) }), l.text);
    } else if (e.type === 'spec.db' && !edit) {
      // the app's database as the Spec makes it (`spec.db`): at work from its creating until its rows are in (Prisma, not AI)
      const d = e as Ev<'spec.db'>;
      const state: LaneState = d.step === 'creating' || d.step === 'pushed' ? 'working' : d.step === 'failed' ? 'failed' : 'done';
      const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
      const task = d.step === 'creating' ? (d.tables ? `Creating ${plural(d.tables, 'table')}` : 'Creating the database')
        : d.step === 'pushed' ? 'Loading the demo rows'
        : d.step === 'failed' ? (d.reason ?? 'The database refused the demo data')
        : d.rows !== undefined ? `${plural(d.rows, 'row')} in the database` : undefined;
      update('db', rel(e), state, () => ({ id: 'db', group: 'data', label: 'Database', who: 'Prisma · no AI', kind: 'generator' }), task);
    } else if (e.type === 'build.agent') {
      const a = e as Ev<'build.agent'>;
      const n = /(\d+)$/.exec(a.label)?.[1];
      update(a.id, rel(e), a.state, () => ({ id: a.id, group: 'map', label: n ? `Mapper ${n}` : a.label, who: 'Maps pages', kind: 'ai', page: a.page, pages: a.pages }), a.text);
    }
  }
  for (const b of run.builds) {
    for (const e of b.events) {
      if (atOf(e) > cut) break;
      if (e.type !== 'build.agent') continue;
      const a = e as Ev<'build.agent'>;
      if (a.id === 'layout') continue;
      const w = buildAgent(a);
      update(`b:${a.id}`, rel(e), a.state, () => ({ id: `b:${a.id}`, group: 'pages', label: w.label, who: w.who, kind: w.kind, page: a.page, pages: a.pages }), w.task);
    }
  }
  // a run that ended leaves nothing at work
  // (by the moment asked about: a finished run being replayed was still at work then)
  const ended = [run.spec, ...run.builds].every((j) => j.events.some((e) => e.type === 'done' && atOf(e) <= cut));
  if (ended) {
    const byPerson = [run.spec, ...run.builds].some((j) => j.job.status === 'CANCELLED' || j.events.some((e) => e.type === 'done' && (e as Ev<'done'>).stop?.kind === 'user'));
    for (const tr of tracks.values()) {
      const open = tr.intervals[tr.intervals.length - 1];
      if (open && open.to === null) open.to = Math.max(open.from, cut - run.t0);
      if (tr.state === 'working') tr.state = !stopped ? 'done' : byPerson ? 'stopped' : 'failed';
      tr.since = null;
    }
  }
  return [...tracks.values()];
}

/** How many AI agents (and generator steps) worked at once, sampled at `buckets` points between `from` and `to`. */
export function concurrency(tracks: Track[], from: number, to: number, buckets: number): { ai: number[]; gen: number[] } {
  const ai: number[] = [];
  const gen: number[] = [];
  const span = Math.max(1, to - from);
  for (let i = 0; i < buckets; i++) {
    const at = from + (span * (i + 0.5)) / buckets;
    let a = 0;
    let g = 0;
    for (const tr of tracks) {
      if (tr.intervals.some((x) => x.from <= at && (x.to === null || x.to > at))) {
        if (tr.kind === 'ai') a++;
        else g++;
      }
    }
    ai.push(a);
    gen.push(g);
  }
  return { ai, gen };
}
