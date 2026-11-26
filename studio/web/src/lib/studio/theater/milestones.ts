/**
 * The moments of a run that shape the show, read from its stored events: the data model compiled, the look in hand,
 * the demo rows made and loaded, the site map's frame and each page mapped, the first writer, each page photographed,
 * every page written, the app answering, the end. Read once from every event the page has (`milestonesOf`), then seen
 * as of a moment (`asOf`), so a replay knows only what had happened by then — as the live page did.
 *
 * The app's database (the Build film, docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md §6.2): each step
 * the Spec told of it (`spec.db`: creating, pushed, loaded, ready, failed) is kept in order (`db`), and the first of each is a
 * moment: it began being made (`dbStart`), its tables are in (`dbPushed`), the demo rows are (`seedLoaded`). An older run told
 * it only in its seed lane's words ("Loading the demo data into the database", "64 rows in the database"): those stand in for
 * the steps. A change to the plan starts from a database that exists (its `spec.snapshot`): every one of its moments is then,
 * and whatever the change loads is not the film's. `dbTold` (the run tells its database at all) and `compiled` (its workflows
 * were compiled from the Brief: the interview's film drew them) are read once, so a replay agrees with itself from its start.
 */
import type { DbStep, StoredJobEvent } from 'studio-shared';
import { atOf } from './timeline';
import type { DbEntry, Milestones, RunEnd, RunEvents } from './types';

const EMPTY: Milestones = {
  plan: null, schemaDone: null, workflowsDone: null, look: null, seedMade: null, seedLoaded: null, frame: null, mapsDone: null, firstMapper: null,
  firstWriter: null, firstShot: null, allPagesReady: null, app: null, done: null, stopped: null, mapAt: {}, shotAt: {}, readyAt: {}, lookMode: null,
  builds: [], specEnd: null, dbStart: null, dbPushed: null, db: [], dbTold: false, compiled: false,
};

type Ev<T extends StoredJobEvent['type']> = Extract<StoredJobEvent, { type: T }>;

export function milestonesOf(run: RunEvents): Milestones {
  const m: Milestones = { ...EMPTY, mapAt: {}, shotAt: {}, readyAt: {}, builds: [], db: [] };
  const rel = (e: StoredJobEvent) => Math.max(0, atOf(e) - run.t0);
  const first = (key: keyof Omit<Milestones, 'mapAt' | 'shotAt' | 'readyAt' | 'lookMode' | 'builds' | 'specEnd' | 'db' | 'dbTold' | 'compiled'>, e: StoredJobEvent) => { if (m[key] === null) m[key] = rel(e); };
  // a change to the plan (it starts from a `spec.snapshot`) loads a database that exists: its steps are not the film's
  const edit = run.spec.events.some((e) => e.type === 'spec.snapshot');
  // a run that tells its database step by step (`spec.db`); an older one is read from its seed lane's words instead
  const typed = run.spec.events.some((e) => e.type === 'spec.db');
  const told = (e: StoredJobEvent, step: DbStep, more: Omit<DbEntry, 'at' | 'step'> = {}) => {
    const entry: DbEntry = { at: rel(e), step };
    for (const [k, v] of Object.entries(more)) if (v !== undefined) Object.assign(entry, { [k]: v });
    m.db.push(entry);
  };

  const mapped = new Set<string>();
  for (const e of run.spec.events) {
    switch (e.type) {
      case 'spec.plan': first('plan', e); break;
      // a change starts from the plan as it was: its look and its demo rows are there from the start (it tells a look only when it is a new
      // one, and makes the demo rows again never), and so is its database, with the demo rows in it
      case 'spec.snapshot':
        first('plan', e); first('seedMade', e); if ((e as Ev<'spec.snapshot'>).look) first('look', e);
        first('dbStart', e); first('dbPushed', e); first('seedLoaded', e);
        break;
      case 'spec.db': {
        if (edit) break;
        const d = e as Ev<'spec.db'>;
        told(e, d.step, { tables: d.tables, rows: d.rows, people: d.people, reason: d.reason, fresh: d.fresh });
        if (d.step === 'creating') first('dbStart', e);
        if (d.step === 'pushed') first('dbPushed', e);
        if (d.step === 'loaded') first('seedLoaded', e);
        break;
      }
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
        if (l.lane === 'workflows' && l.state === 'done') {
          first('workflowsDone', e);
          // compiled from the Brief's skeleton ("3 workflows · ready from your brief"): the interview's film drew them
          if (/from your brief/i.test(l.text ?? '')) m.compiled = true;
        }
        if (l.lane === 'seed' && l.state === 'done') first('seedMade', e);
        // an older run's database, from its seed lane's words (a run that tells `spec.db` says each step itself; a change's is not the film's)
        if (l.lane === 'seed' && !typed && !edit) {
          const text = l.text ?? '';
          if (l.state === 'working' && /into the database|rebuilding the app['’]s database/i.test(text)) {
            first('dbStart', e);
            // (the database made again from the same data model is the same step)
            if (m.db[m.db.length - 1]?.step !== 'creating') told(e, 'creating');
          }
          if (l.state === 'working' && /refused the demo data/i.test(text)) told(e, 'failed', { reason: text });
          if (l.state === 'done' && /in the database/i.test(text)) {
            first('seedLoaded', e);
            const n = /(\d+) rows in the database/i.exec(text);
            told(e, 'loaded', n ? { rows: Number(n[1]) } : {});
          }
        }
        if (l.lane === 'screens' && l.state === 'done') first('mapsDone', e);
        if (l.lane === 'look' && m.lookMode === null) {
          m.lookMode = l.state === 'done' ? 'brief' : /finishing/i.test(l.text ?? '') ? 'prep' : l.state === 'working' ? 'designing' : null;
        }
        break;
      }
      // the site map's mappers (the Spec's `build.agent` lanes, `map-1` …): the first set to work is the crew's first arrival on the board
      case 'build.agent': if (/^map-/.test((e as Ev<'build.agent'>).id) && (e as Ev<'build.agent'>).state === 'working') first('firstMapper', e); break;
      case 'done': m.specEnd = { at: rel(e), ok: (e as Ev<'done'>).ok }; break;
    }
  }
  // a change's database is there from its start; any other run tells it, or never does (`dbTimes` plays that one from its end)
  m.dbTold = edit || m.db.length > 0;
  // the look may also have arrived first on the job that prepares it, while the Spec waited for it (the Spec tells it as its own once that job has ended): the
  // first of them, so the look is ready from one moment however the run is read (live, then again with the Spec's own; a replay)
  if (run.look) {
    const l = run.look.events.find((e) => e.type === 'spec.look' && atOf(e) >= run.t0);
    if (l && (m.look === null || rel(l) < m.look)) m.look = rel(l);
  }

  for (const b of run.builds) {
    const own: Milestones['builds'][number] = {
      start: b.events.length ? rel(b.events[0]) : Math.max(0, (Date.parse(b.job.startedAt ?? b.job.createdAt) || run.t0) - run.t0),
      check: null, end: null, ok: null,
    };
    for (const e of b.events) {
      switch (e.type) {
        case 'build.page': {
          const p = e as Ev<'build.page'>;
          if (p.state === 'writing') first('firstWriter', e);
          if (p.state === 'ready' && m.readyAt[p.id] === undefined) m.readyAt[p.id] = rel(e);
          break;
        }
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

/** A run the page has no event of yet: nothing has happened. */
export const noMilestones = (): Milestones => ({ ...EMPTY, mapAt: {}, shotAt: {}, readyAt: {}, builds: [], db: [] });

/** The milestones as they stood `t` ms after the Approve: anything later hasn't happened yet. */
export function asOf(m: Milestones, t: number): Milestones {
  const by = (x: number | null) => (x !== null && x <= t ? x : null);
  const pick = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([, v]) => v <= t));
  return {
    plan: by(m.plan), schemaDone: by(m.schemaDone), workflowsDone: by(m.workflowsDone), look: by(m.look), seedMade: by(m.seedMade),
    seedLoaded: by(m.seedLoaded), frame: by(m.frame), mapsDone: by(m.mapsDone), firstMapper: by(m.firstMapper), firstWriter: by(m.firstWriter), firstShot: by(m.firstShot),
    app: by(m.app), mapAt: pick(m.mapAt), shotAt: pick(m.shotAt), readyAt: pick(m.readyAt), lookMode: m.lookMode, builds: m.builds, specEnd: m.specEnd,
    // the database's steps told by then; whether the run tells its database at all, and was compiled, are known from the start
    dbStart: by(m.dbStart), dbPushed: by(m.dbPushed), db: m.db.filter((x) => x.at <= t), dbTold: m.dbTold, compiled: m.compiled,
    ...endsAt(m, t),
  };
}

/** How the run stands at `t`: running, ready, or stopped (a failed Spec, a Stop, a limit). */
export function runEnd(m: Milestones): RunEnd {
  if (m.done !== null) return { kind: 'ready', at: m.done };
  if (m.stopped !== null) return { kind: 'stopped', at: m.stopped };
  return { kind: 'running', at: null };
}
