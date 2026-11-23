/**
 * The moments of a run that shape the show, read from its stored events: the data model compiled, the look in hand,
 * the demo rows made and loaded, the site map's frame and each page mapped, the first writer, each page photographed,
 * every page written, the app answering, the end. Read once from every event the page has (`milestonesOf`), then seen
 * as of a moment (`asOf`), so a replay knows only what had happened by then — as the live page did.
 */
import type { StoredJobEvent } from 'studio-shared';
import { atOf } from './timeline';
import type { Milestones, RunEnd, RunEvents } from './types';

const EMPTY: Milestones = {
  plan: null, schemaDone: null, workflowsDone: null, look: null, seedMade: null, seedLoaded: null, frame: null, mapsDone: null,
  firstWriter: null, firstShot: null, allPagesReady: null, app: null, done: null, stopped: null, mapAt: {}, shotAt: {}, lookMode: null,
  builds: [], specEnd: null,
};

type Ev<T extends StoredJobEvent['type']> = Extract<StoredJobEvent, { type: T }>;

export function milestonesOf(run: RunEvents): Milestones {
  const m: Milestones = { ...EMPTY, mapAt: {}, shotAt: {}, builds: [] };
  const rel = (e: StoredJobEvent) => Math.max(0, atOf(e) - run.t0);
  const first = (key: keyof Omit<Milestones, 'mapAt' | 'shotAt' | 'lookMode' | 'builds' | 'specEnd'>, e: StoredJobEvent) => { if (m[key] === null) m[key] = rel(e); };

  const mapped = new Set<string>();
  for (const e of run.spec.events) {
    switch (e.type) {
      case 'spec.plan': first('plan', e); break;
      // a change starts from the plan as it was: its look and its demo rows are there from the start (it tells a look only when it is a new
      // one, and makes the demo rows again never)
      case 'spec.snapshot': first('plan', e); first('seedMade', e); if ((e as Ev<'spec.snapshot'>).look) first('look', e); break;
      case 'spec.look': first('look', e); break;
      case 'spec.screens': {
        first('frame', e);
        for (const p of (e as Ev<'spec.screens'>).plan.pages ?? []) {
          if (p.map && !mapped.has(p.id)) { mapped.add(p.id); m.mapAt[p.id] = rel(e); }
        }
        break;
      }
      case 'lane': {
        const l = e as Ev<'lane'>;
        if (l.lane === 'schema' && l.state === 'done') first('schemaDone', e);
        if (l.lane === 'workflows' && l.state === 'done') first('workflowsDone', e);
        if (l.lane === 'seed' && l.state === 'done') {
          first('seedMade', e);
          if (/in the database/i.test(l.text ?? '')) first('seedLoaded', e);
        }
        if (l.lane === 'screens' && l.state === 'done') first('mapsDone', e);
        if (l.lane === 'look' && m.lookMode === null) {
          m.lookMode = l.state === 'done' ? 'brief' : /finishing/i.test(l.text ?? '') ? 'prep' : l.state === 'working' ? 'designing' : null;
        }
        break;
      }
      case 'done': m.specEnd = { at: rel(e), ok: (e as Ev<'done'>).ok }; break;
    }
  }
  // the look may also have arrived only on the job that prepares it, while the Spec waited for it
  if (m.look === null && run.look) {
    const l = run.look.events.find((e) => e.type === 'spec.look' && atOf(e) >= run.t0);
    if (l) m.look = rel(l);
  }

  for (const b of run.builds) {
    const own: Milestones['builds'][number] = {
      start: b.events.length ? rel(b.events[0]) : Math.max(0, (Date.parse(b.job.startedAt ?? b.job.createdAt) || run.t0) - run.t0),
      check: null, end: null, ok: null,
    };
    for (const e of b.events) {
      switch (e.type) {
        case 'build.page': if ((e as Ev<'build.page'>).state === 'writing') first('firstWriter', e); break;
        case 'build.agent': {
          const a = e as Ev<'build.agent'>;
          if (/^w\d+$/.test(a.id) && a.state === 'working') first('firstWriter', e);
          break;
        }
        case 'build.shot': {
          const s = e as Ev<'build.shot'>;
          if (m.shotAt[s.page] === undefined) m.shotAt[s.page] = rel(e);
          first('firstShot', e);
          break;
        }
        case 'phase': if ((e as Ev<'phase'>).phase === 'check' && own.check === null) own.check = rel(e); break;
        case 'build.app': first('app', e); break;
        case 'done': own.end = rel(e); own.ok = (e as Ev<'done'>).ok; break;
      }
    }
    // a Build that ended without saying so (the API was restarted): it stopped where its events stop
    if (own.end === null && b.ended && b.job.status !== 'RUNNING' && b.job.status !== 'QUEUED') {
      own.end = b.events.length ? rel(b.events[b.events.length - 1]) : own.start;
      own.ok = b.job.status === 'PASSED';
    }
    m.builds.push(own);
  }
  return { ...m, ...endsAt(m, Number.POSITIVE_INFINITY) };
}

/**
 * How the run stood at `t`, from its newest Build that had started by then (an older Build's success says nothing about
 * a newer one): every page written (its checks began), the app ready, or stopped. With no Build yet, a stopped Spec.
 */
function endsAt(m: Milestones, t: number): Pick<Milestones, 'allPagesReady' | 'done' | 'stopped'> {
  const started = m.builds.filter((b) => b.start <= t);
  const b = started[started.length - 1];
  if (!b) return { allPagesReady: null, done: null, stopped: m.specEnd && !m.specEnd.ok && m.specEnd.at <= t ? m.specEnd.at : null };
  const over = b.end !== null && b.end <= t;
  return {
    allPagesReady: b.check !== null && b.check <= t ? b.check : null,
    done: over && b.ok ? b.end : null,
    stopped: over && !b.ok ? b.end : null,
  };
}

/** The milestones as they stood `t` ms after the Approve: anything later hasn't happened yet. */
export function asOf(m: Milestones, t: number): Milestones {
  const by = (x: number | null) => (x !== null && x <= t ? x : null);
  const pick = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([, v]) => v <= t));
  return {
    plan: by(m.plan), schemaDone: by(m.schemaDone), workflowsDone: by(m.workflowsDone), look: by(m.look), seedMade: by(m.seedMade),
    seedLoaded: by(m.seedLoaded), frame: by(m.frame), mapsDone: by(m.mapsDone), firstWriter: by(m.firstWriter), firstShot: by(m.firstShot),
    app: by(m.app), mapAt: pick(m.mapAt), shotAt: pick(m.shotAt), lookMode: m.lookMode, builds: m.builds, specEnd: m.specEnd,
    ...endsAt(m, t),
  };
}

/** How the run stands at `t`: running, ready, or stopped (a failed Spec, a Stop, a limit). */
export function runEnd(m: Milestones): RunEnd {
  if (m.done !== null) return { kind: 'ready', at: m.done };
  if (m.stopped !== null) return { kind: 'stopped', at: m.stopped };
  return { kind: 'running', at: null };
}
