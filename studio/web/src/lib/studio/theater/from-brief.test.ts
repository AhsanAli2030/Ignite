import { describe, expect, test } from 'bun:test';
import type { Brief, JobEvent, StoredJobEvent } from 'studio-shared';
import { BRIEFS } from '@/lib/mock/studio/fixtures';
import { PAWTRIM_RUN } from '@/lib/mock/studio/pawtrim-run';
import { briefPages } from '@/components/studio/theater/pages';
import { emptySpec, foldSpec } from '@/lib/studio/spec-state';
import { direct, hzAt, sizesOf } from './director';
import { withLook } from './fold';
import { briefShown, briefSpec, newOnly, overBrief, unfilmed } from './from-brief';
import { asOf, milestonesOf, runEnd } from './milestones';
import { RELEASE, presentAt, schedule, shownAt } from './schedule';
import { NO_DRAFTS, type Milestones, type RunEvents, type Schedule } from './types';

const H = BRIEFS.harbour as Brief;

describe('the Build view starts from the Brief’s world', () => {
  test('the Brief’s world is its skeleton compiled; a look or rows made for another Brief are not drawn as its own', () => {
    const w = briefSpec(H)!;
    expect(w.order.length).toBeGreaterThan(2);
    expect(w.wfOrder.length).toBeGreaterThan(0);
    const stale = { ...H, look: H.look && { ...H.look, key: 'another brief' } } as Brief;
    expect(briefShown(stale).look).toBeUndefined();
    expect(briefSpec(stale)!.look).toBeNull();
    expect(briefSpec({ ...H, skeleton: 0 } as Brief)).toBeNull();
  });

  test('the plan’s picture is drawn over it part by part: never a moment with no tables or no workflows', () => {
    const w = briefSpec(H)!;
    const none = overBrief(emptySpec(), w);
    expect(none.order).toEqual(w.order);
    expect(none.wfOrder).toEqual(w.wfOrder);
    const plan = emptySpec();
    plan.lanes.schema = { state: 'done' };
    plan.order = ['Other'];
    const told = overBrief(plan, w);
    expect(told.order).toEqual(['Other']);   // the plan's tables once it has told them
    expect(told.wfOrder).toEqual(w.wfOrder);   // its workflows not yet: the Brief's stay
  });

  test('a change to the plan starts from the plan as it was: its workflow is drawn as the change writes it, never the Brief’s again', () => {
    const w = briefSpec(H)!;
    const flow = { kind: 'stateMachine', name: 'visitFlow', subject: 'Appointment', initial: 'A', states: ['A', 'B'], final: ['B'], transitions: [{ action: 'go', from: 'A', to: 'B' }] } as const;
    const at = '2026-11-24T05:49:11.000Z';
    const plan = foldSpec([
      { type: 'spec.snapshot', roles: [], entities: [], workflows: [flow], seq: 1, at },
      { type: 'lane', lane: 'workflows', state: 'working', seq: 2, at },
    ] as Parameters<typeof foldSpec>[0]);
    expect(overBrief(plan, w).wfOrder).toEqual(['visitFlow']);   // its lane still working: the plan's all the same
  });

  test('a change to the plan over the built world: only what it brings; the Approve run: all but what the interview’s film drew', () => {
    const reveal = {
      'table:Patient': 5, 'rel:Appointment.patient': 6, 'region:data': 0, 'look:wash': 30, counts: 20, 'page:today': 10, 'page:reports': 12, 'area:frontDesk': 9, 'area:staff': 9, 'region:pages': 0,
      'flow:appointmentFlow': 1, 'state:appointmentFlow:BOOKED': 1, 'move:appointmentFlow:BOOKED>DONE:finish': 1, 'token:appointmentFlow': 2, 'flows:other': 3, 'region:workflows': 1, 'lane:bookings': 1, 'flows:bookings': 3,
    };
    expect(newOnly(reveal, H)).toEqual({ 'page:reports': 12, 'area:staff': 9 });
    // the film drew the workflows and their lanes: there from the start; the database, the demo data, the look and the site map are performed in their scenes
    const r = unfilmed(reveal, H, 20000, 25000);
    expect(Object.keys(r).filter((k) => /^(flow|state|move|token|lane|flows):|^region:workflows$/.test(k))).toEqual([]);
    expect(r).toMatchObject({ 'table:Patient': 5, 'rel:Appointment.patient': 6, 'region:data': 0, 'look:wash': 30, counts: 20, 'page:today': 10, 'page:reports': 12, 'area:frontDesk': 9, 'area:staff': 9, 'region:pages': 0 });
    // the Brief's other screens (the site map's until the plan's land) wait for the site map's scene and the plan's frame; never drawn before the frame
    const others = briefPages(H).pages.filter((p) => p.id !== 'today');
    expect(others.length).toBeGreaterThan(0);
    for (const p of others) expect(r[`page:${p.id}`]).toBeGreaterThanOrEqual(25000);
    for (const p of others) expect(unfilmed(reveal, H, 20000)[`page:${p.id}`]).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('the Build film after Approve (2026-11-24 plan-mode design §6, its own canvas): no workflows, the database, its schema, the demo data, the look', () => {
  const run = PAWTRIM_RUN;
  const t0 = Date.parse(run.spec.job.approvedAt ?? run.spec.job.createdAt);
  const evOf = (events: StoredJobEvent[]): RunEvents => ({
    t0, spec: { job: run.spec.job, events, ended: true }, builds: [{ job: run.build.job, events: run.build.events, ended: true }], look: null, drafts: NO_DRAFTS, skew: 0,
  });
  /** Pawtrim's run as a newer one tells it: its database step by step (`spec.db`), at these ms after the Approve. */
  const told = (steps: [number, Omit<Extract<JobEvent, { type: 'spec.db' }>, 'type'>][]) => evOf([
    ...run.spec.events,
    ...steps.map(([at, e], i) => ({ type: 'spec.db', ...e, seq: 10_000 + i, at: new Date(t0 + at).toISOString() }) as StoredJobEvent),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)));
  const spec = foldSpec(run.spec.events), sizes = sizesOf(spec, run.brief.data, null), m = milestonesOf(evOf(run.spec.events));
  const sc = schedule(sizes, m, { skipAt: null, reduced: false });
  const performed = (s: Schedule, k: string) => s.beats.find((b) => b.scene === k && b.mode === 'performed')!;
  /**
   * The stage `t` ms after the Approve, as the live page has it then (`asOf`: nothing told later is known), cut as use-theater cuts it: at a Skip
   * (`skipAt`), or where the run stopped.
   */
  const at = (mm: Milestones, t: number, skipAt: number | null = null) => {
    const seen = asOf(mm, t), end = runEnd(seen);
    const cut = end.kind === 'stopped' && end.at !== null ? Math.min(skipAt ?? Number.POSITIVE_INFINITY, end.at) : skipAt;
    const s = schedule(sizes, seen, { skipAt: cut, reduced: false });
    return { sc: s, f: direct({ t, spec, build: null, drafts: NO_DRAFTS, m: seen, name: 'Pawtrim', end }, s) };
  };
  /**
   * Pawtrim's run told up to 30 s (its seed lane's words left out with `quiet`), then stopped at 31 s: a failed check, as a Spec that gives up ends
   * (its build never started).
   */
  const stops = (steps: [number, Omit<Extract<JobEvent, { type: 'spec.db' }>, 'type'>][], quiet = false): RunEvents => ({
    ...evOf([
      ...run.spec.events.filter((e) => Date.parse(e.at) - t0 < 30_000 && !(quiet && e.type === 'lane' && e.lane === 'seed' && /database/i.test(e.text ?? ''))),
      ...steps.map(([ms, e], i) => ({ type: 'spec.db', ...e, seq: 10_000 + i, at: new Date(t0 + ms).toISOString() }) as StoredJobEvent),
      { type: 'done', ok: false, summary: 'Stopped: the plan still has 2 problems after 3 fix rounds.', gaps: [], seq: 20_000, at: new Date(t0 + 31_000).toISOString() } as StoredJobEvent,
    ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))),
    builds: [],
  });

  test('an older run told only in its seed lane: no workflows performed, the database from when it began (never before), the demo data once the rows are in, then the look', () => {
    expect(m.compiled).toBe(true);
    expect(m.dbTold).toBe(true);
    expect(m.dbStart).toBeGreaterThan(2000);
    expect(m.seedLoaded).toBeGreaterThan(9000);
    expect(sc.beats.some((b) => b.scene === 'workflows')).toBe(false);
    const data = performed(sc, 'data'), demo = performed(sc, 'demo'), look = performed(sc, 'look');
    expect(data.start).toBeGreaterThanOrEqual(m.dbStart!);
    expect(demo.start).toBeGreaterThanOrEqual(Math.max(data.end, m.seedLoaded!));
    expect(look.start).toBeGreaterThanOrEqual(demo.end);
    // never rushed: no deadline squeezes it (2026-11-26 plan); every scene keeps its least time on screen
    expect(data.end - data.start).toBeGreaterThanOrEqual(4000 + sizes.tables.length * 700);
    expect(look.end - look.start).toBeGreaterThanOrEqual(6000);
    for (let i = 1; i < sc.reveal.demo.tables.length; i++) expect(sc.reveal.demo.tables[i].at - sc.reveal.demo.tables[i - 1].at).toBeGreaterThanOrEqual(1600 - 1);
    // no table is drawn before the database begins being made; the workflows (the interview's, not drawn here) are never performed
    expect(sc.reveal.data.tables.every((x) => x.at >= m.dbStart!)).toBe(true);
    expect(sc.reveal.flows.machines.every((x) => x.at < 0 && x.tokenAt === null)).toBe(true);
    const f = direct({ t: 500, spec, build: null, drafts: NO_DRAFTS, m, name: 'Pawtrim', end: { kind: 'running', at: null } }, sc);
    expect(f.camera).toEqual({ region: 'data', focus: 'db', zoom: 'region' });
    expect(f.caption.line).toBe('Approved. First, where everything is stored.');
    // the Build's own rail: no Workflows (they are the Brief view's)
    expect(f.rail.map((r) => r.label)).toEqual(['Database', 'Demo data', 'Look', 'Site map', 'Pages', 'Launch']);
    // the schema: the card while the database waits and powers on, then the card with the tables drawn so far, then the whole of it
    const d = performed(sc, 'data'), first = sc.reveal.data.tables[0], cam = (t: number) => direct({ t, spec, build: null, drafts: NO_DRAFTS, m, name: 'Pawtrim', end: { kind: 'running', at: null } }, sc).camera;
    expect(cam(d.start + 10)).toEqual({ region: 'data', focus: 'db', zoom: 'region' });
    expect(cam(first.at + 10)).toEqual({ region: 'data', focus: `+${first.id}`, zoom: 'region' });
    expect(sc.reveal.data.overviewAt).toBeGreaterThan(Math.max(...sc.reveal.data.tables.map((x) => x.at), ...sc.reveal.data.relations.map((x) => x.at)));
    expect(cam(sc.reveal.data.overviewAt + 10)).toEqual({ region: 'data', zoom: 'whole' });
    // the demo data, on the schema: the camera on each table in turn as its own rows type in under its fields (a table after the tables it points at), never
    // a row before the rows are in the database; then the schema whole with every table's rows in; then the demo data's own region and the people
    const D = sc.reveal.demo;
    expect(D.tables.map((x) => x.id)).toEqual(sizes.featured.map((x) => x.model));
    expect(D.tables.length).toBeGreaterThan(2);
    const turn = (id: string) => D.tables.findIndex((x) => x.id === id);
    expect(turn('Dog')).toBeGreaterThan(turn('OwnerProfile'));   // a dog is its owner's
    expect(turn('Booking')).toBeGreaterThan(turn('Dog'));   // a booking is a dog's
    for (const x of D.tables) {
      expect(cam(x.at + 10)).toEqual({ region: 'data', focus: x.id, zoom: 'region' });
      const rows = D.rows.filter((r) => r.model === x.id), panel = D.panels.find((p) => p.id === x.id)!;
      expect(rows.map((r) => r.i)).toEqual([...Array(sizes.featured.find((f) => f.model === x.id)!.rows).keys()]);
      expect(rows.length).toBeLessThanOrEqual(3);
      // its panel opens on its turn, its rows type in one after another after it
      expect(panel.at).toBeGreaterThanOrEqual(x.at);
      expect(panel.at).toBeLessThanOrEqual(rows[0].at);
      for (let i = 1; i < rows.length; i++) expect(rows[i].at).toBeGreaterThan(rows[i - 1].at);
    }
    expect(D.rows.every((r) => r.at >= m.seedLoaded!)).toBe(true);
    expect(direct({ t: D.tables[0].at + 10, spec, build: null, drafts: NO_DRAFTS, m, name: 'Pawtrim', end: { kind: 'running', at: null } }, sc).caption.line).toBe('Owner Profile: 8 demo rows, in the database');
    expect(D.overviewAt).toBeGreaterThan(Math.max(...D.rows.map((r) => r.at)));
    expect(cam(D.overviewAt + 10)).toEqual({ region: 'data', zoom: 'whole' });
    expect(D.countsAt).toBeGreaterThan(D.overviewAt);
    expect(cam(D.countsAt + 10)).toEqual({ region: 'demo', focus: 'people', zoom: 'region' });
    expect(D.people[0].at).toBeGreaterThan(D.countsAt);
    expect(Math.max(...D.people.map((p) => p.at))).toBeLessThan(performed(sc, 'demo').end);
    expect(performed(sc, 'look').start).toBeGreaterThanOrEqual(performed(sc, 'demo').end);
  });

  test('a run that tells its database: the Database scene plays while it is created, holds until its tables are in, and the demo data waits for them', () => {
    const mm = milestonesOf(told([[2050, { step: 'creating', tables: 5, fresh: true }], [24_000, { step: 'pushed', tables: 5 }], [24_500, { step: 'loaded', tables: 5, rows: 64, people: 10 }]]));
    expect(mm.dbStart).toBe(2050);
    expect(mm.dbPushed).toBe(24_000);
    expect(mm.seedLoaded).toBe(24_500);
    // before it begins: the stage holds on the database's card, which says what comes first
    let { sc: s, f } = at(mm, 1500);
    expect(f.scene).toBe('intro');
    ({ sc: s, f } = at(milestonesOf(told([[30_000, { step: 'creating', tables: 5, fresh: true }]])), 9000));
    expect(f).toMatchObject({ scene: 'data', db: { state: 'waiting' }, caption: { line: 'Checking the data model, then the database is created' } });
    expect(f.rail[0]).toMatchObject({ label: 'Database', status: 'playing', text: 'Next' });
    expect(s.reveal.data.tables.every((x) => x.at === Number.POSITIVE_INFINITY)).toBe(true);
    ({ sc: s, f } = at(mm, 4000));
    expect(f.scene).toBe('data');
    expect(f.caption.line).toBe('Database is being created…');
    expect(f.rail[0]).toMatchObject({ label: 'Database', status: 'playing', text: 'Being created' });
    expect(f.db).toMatchObject({ state: 'creating', tables: 5, fresh: true });
    // its tables are drawn, its tables are not in yet: the stage holds on it (playing, not waiting), and it is not done
    ({ sc: s, f } = at(mm, 22_000));
    expect(performed(s, 'data').end).toBeLessThan(22_000);
    expect(f.scene).toBe('data');
    expect(f.rail[0].status).toBe('playing');
    expect(f.db?.state).toBe('creating');
    ({ sc: s, f } = at(mm, 30_000));
    expect(s.beats.find((b) => b.scene === 'data' && b.mode === 'live' && b.start >= performed(s, 'data').end)?.end).toBe(24_000);
    expect(performed(s, 'demo').start).toBeGreaterThanOrEqual(24_500);
    expect(f.rail[0].status).toBe('done');
    expect(f.scene).toBe('demo');
    // the demo rows: never one before the database has them, a table's panel never before its tables are in; the line names the table being shown
    expect(s.reveal.demo.rows.every((r) => r.at >= 24_500)).toBe(true);
    expect(s.reveal.demo.panels.every((p) => p.at >= 24_000)).toBe(true);
    expect(f.caption.line).toMatch(/^[A-Z][A-Za-z ]+: \d+ demo rows?, in the database$/);
    ({ f } = at(mm, s.reveal.demo.overviewAt + 10));
    expect(f.caption.line).toBe('64 demo rows and 10 people you can sign in as, in the database');
  });

  test('demo rows that take a while to load: the stage holds on the whole schema while they go in, each table’s panel open and waiting from when its tables are in, not a row before the database has them', () => {
    const mm = milestonesOf(told([[2050, { step: 'creating', tables: 5, fresh: true }], [20_000, { step: 'pushed', tables: 5 }], [31_000, { step: 'loaded', tables: 5, rows: 64, people: 10 }]]));
    // live, while the rows go in (when they will be in is not known yet)
    let { sc: s, f } = at(mm, 26_000);
    expect(f).toMatchObject({ scene: 'demo', camera: { region: 'data', zoom: 'whole' }, caption: { line: 'Loading the demo data: 64 rows, 10 people…' }, db: { state: 'loading' } });
    expect(s.reveal.demo.rows.every((r) => r.at === Number.POSITIVE_INFINITY)).toBe(true);
    expect(s.reveal.demo.panels.map((p) => p.id)).toEqual(sizes.featured.map((x) => x.model));
    for (const p of s.reveal.demo.panels) { expect(p.at).toBeGreaterThanOrEqual(20_000); expect(p.at).toBeLessThan(22_000); }
    // and once they are: each table in turn from then, its panel as it opened
    ({ sc: s, f } = at(mm, 34_000));
    expect(performed(s, 'demo').start).toBe(31_000);
    expect(s.reveal.demo.rows.every((r) => r.at >= 31_000)).toBe(true);
    for (const p of s.reveal.demo.panels) { expect(p.at).toBeGreaterThanOrEqual(20_000); expect(p.at).toBeLessThan(22_000); }
    expect(f.camera).toEqual({ region: 'data', focus: s.reveal.demo.tables.filter((x) => x.at <= 34_000).pop()!.id, zoom: 'region' });
    // reduced motion: every row at once when they are in, the schema whole, then the people
    const still = schedule(sizes, asOf(mm, 60_000), { skipAt: null, reduced: true });
    expect(new Set(still.reveal.demo.rows.map((r) => r.at))).toEqual(new Set([performed(still, 'demo').start]));
    expect(direct({ t: performed(still, 'demo').start + 10, spec, build: null, drafts: NO_DRAFTS, m: asOf(mm, 60_000), name: 'Pawtrim', end: { kind: 'running', at: null } }, still).camera).toEqual({ region: 'data', zoom: 'whole' });
    expect(still.reveal.demo.countsAt).toBeGreaterThan(performed(still, 'demo').start);
  });

  test('a change to the plan performs none of it: its database is there from its start, everything is made then, the stage goes straight to the site map', () => {
    const snap = { type: 'spec.snapshot', roles: [], entities: [], workflows: [], seq: 1, at: new Date(t0 + 300).toISOString() } as StoredJobEvent;
    const edit = milestonesOf(evOf([snap, { type: 'spec.db', step: 'creating', tables: 5, seq: 2, at: new Date(t0 + 4000).toISOString() } as StoredJobEvent]));
    expect(edit).toMatchObject({ dbStart: 300, dbPushed: 300, seedLoaded: 300, dbTold: true, db: [] });
    const made = schedule(sizes, { ...m, plan: 0, schemaDone: 0, workflowsDone: 0, look: 0, seedMade: 0, dbStart: 0, dbPushed: 0, seedLoaded: 0, dbTold: true }, { skipAt: 0, reduced: false });
    expect(made.performedEnd).toBe(0);
    expect(made.skipped).toBe(true);
    const f = direct({ t: 3000, spec, build: null, drafts: NO_DRAFTS, m: { ...m, frame: null }, name: 'Pawtrim', end: { kind: 'running', at: null } }, made);
    expect(f.scene).toBe('sitemap');
  });

  test('Skip while the database is being created: the hold ends there, the look made at Approve is shown at once, the demo data plays when its rows land', () => {
    const mm = milestonesOf(told([[2050, { step: 'creating', tables: 5, fresh: true }], [40_000, { step: 'pushed', tables: 5 }], [42_000, { step: 'loaded', tables: 5, rows: 64, people: 10 }]]));
    let { sc: s, f } = at(mm, 25_000, 20_000);
    expect(s.skipped).toBe(true);
    expect(s.beats.find((b) => b.scene === 'data' && b.mode === 'live' && b.start >= performed(s, 'data').end)?.end).toBe(20_000);
    expect(s.reveal.look.directionAt).toBe(20_000);   // made at Approve: shown with the rest at the Skip
    expect(s.reveal.demo.countsAt).toBe(Number.POSITIVE_INFINITY);   // its rows are not in the database yet
    expect(f.scene).toBe('sitemap');
    expect(f.rail[0].status).not.toBe('done');
    ({ sc: s, f } = at(mm, 43_000, 20_000));
    expect(s.beats.find((b) => b.scene === 'demo' && b.mode === 'cut-in')!.start).toBeGreaterThanOrEqual(42_000);   // once they are, never before
    expect(s.reveal.look.directionAt).toBe(20_000);   // (one that lands later never moves one shown)
    expect(f.scene).toBe('demo');
    expect(f.rail[0].status).toBe('done');
  });

  test('a run that stops before it ever tells its database: neither the database nor the demo data is ticked, and the look made at Approve is shown at the stop', () => {
    const mm = milestonesOf(stops([], true));
    expect(mm.dbTold).toBe(false);
    const { sc: s, f } = at(mm, 40_000);
    expect(f.rail.slice(0, 3).map((r) => [r.label, r.status])).toEqual([['Database', 'failed'], ['Demo data', 'failed'], ['Look', 'done']]);
    expect(s.reveal.look.directionAt).toBe(31_000);
  });

  test('a database refused at its push, then the run stops: the refusal is about the tables, the hold ends at the stop and the look is shown then', () => {
    const mm = milestonesOf(stops([[2000, { step: 'creating', tables: 5, fresh: true }], [4000, { step: 'failed', reason: 'The schema could not be pushed' }]]));
    let { sc: s, f } = at(mm, 5000);
    expect(f.db).toMatchObject({ state: 'failed', failedAt: 0 });
    expect(f.caption.line).toBe('The tables couldn’t be made: Studio is fixing it');
    ({ sc: s, f } = at(mm, 40_000));
    expect(s.beats.find((b) => b.scene === 'data' && b.mode === 'live')?.end).toBe(31_000);
    expect(s.reveal.look.directionAt).toBe(31_000);
    expect(f.rail[0].status).toBe('failed');
  });

  test('demo rows refused once the tables were in, then the tables made again: the database is being made, not ticked, until they are in again', () => {
    const mm = milestonesOf(told([
      [2000, { step: 'creating', tables: 5, fresh: true }], [5000, { step: 'pushed', tables: 5 }], [6000, { step: 'failed', reason: 'A demo row breaks a unique key' }],
      [20_000, { step: 'creating', tables: 5, fresh: false }], [22_000, { step: 'pushed', tables: 5 }], [23_000, { step: 'loaded', tables: 5, rows: 64, people: 10 }],
    ]));
    let { f } = at(mm, 7000);
    expect(f.caption.line).toBe('The demo data didn’t fit the database: Studio is fixing it');
    expect(f.rail[0].status).toBe('playing');
    ({ f } = at(mm, 20_500));
    expect(f.scene).toBe('demo');
    expect(f.caption.line).toBe('Bringing the database up to date…');
    expect(f.rail[0]).toMatchObject({ status: 'playing', text: 'Being created' });
    ({ f } = at(mm, 22_500));
    expect(f.rail[0].status).toBe('done');
  });

  test('a look still being made at Approve: the look job’s own colours are drawn from their moment, the look is ready then (not later, when the Spec tells it), and plays whole', () => {
    const own = run.spec.events.find((e) => e.type === 'spec.look') as Extract<StoredJobEvent, { type: 'spec.look' }>;
    const dir = run.spec.events.find((e) => e.type === 'spec.direction') as Extract<StoredJobEvent, { type: 'spec.direction' }>;
    const at = (ms: number) => new Date(t0 + ms).toISOString();
    // the Spec tells its look only at 60 s, once the look job has ended; that job made its direction at 12 s and its colours at 52 s
    const specEvents = [...run.spec.events.filter((e) => e.type !== 'spec.look' && e.type !== 'spec.direction'), { ...own, at: at(60_000) }].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const lookJob = { job: { ...run.spec.job, id: 'look-job', kind: 'LOOK' } as typeof run.spec.job, ended: true, events: [
      { ...dir, seq: 1, at: at(12_000) }, { type: 'spec.look', design: own.design, direction: own.direction, seq: 2, at: at(52_000) },
    ] as StoredJobEvent[] };
    const mm = milestonesOf({ ...evOf(specEvents), look: lookJob });
    expect(mm.look).toBe(52_000);
    const by = (ms: number) => withLook(foldSpec(specEvents.filter((e) => Date.parse(e.at) <= t0 + ms)), lookJob, t0, t0 + ms);
    expect(by(30_000).look).toBeNull();
    expect(by(30_000).direction?.summary).toBe(dir.summary);
    expect(by(53_000).look?.design).toEqual(own.design);
    // the Look plays from its colours' moment, whole: every entrance in its scene, the accent before its end, held a moment after it
    const s = schedule(sizes, asOf(mm, 70_000), { skipAt: null, reduced: false });
    const look = performed(s, 'look'), L = s.reveal.look;
    expect(look.start).toBeGreaterThanOrEqual(52_000);
    expect(look.end - look.start).toBeGreaterThanOrEqual(7000);
    expect(L.directionAt).toBe(look.start);
    expect(L.swatches.every((x) => x.at > look.start && x.at < L.typeAt)).toBe(true);
    expect(L.washAt).toBeLessThan(L.accentAt);
    expect(look.end - L.accentAt).toBeGreaterThanOrEqual(900);
    // colours that could be drawn only after the scene began (the wait for them ran out): the look plays whole from then, its scene as long as that takes
    const late = schedule(sizes, asOf(mm, 90_000), { skipAt: null, reduced: false, lookAt: look.start + 5000 });
    const lb = performed(late, 'look');
    expect(late.reveal.look.directionAt).toBe(look.start + 5000);
    expect(lb.end).toBeGreaterThanOrEqual(look.start + 5000 + 7000);
    expect(late.reveal.look.accentAt).toBeLessThan(lb.end - 900);
  });

  test('the canvas’s film over and the site map not landed yet: the stage holds the look (never an empty board), saying the site map is being planned; the board once it has landed', () => {
    const before = asOf(m, m.frame! - 200), s = schedule(sizes, before, { skipAt: null, reduced: false });
    expect(s.performedEnd).toBeLessThan(m.frame! - 200);
    const f = direct({ t: m.frame! - 200, spec, build: null, drafts: NO_DRAFTS, m: before, name: 'Pawtrim', end: { kind: 'running', at: null } }, s);
    expect(f).toMatchObject({ scene: 'sitemap', hold: 'look', camera: { region: 'look', zoom: 'whole' }, caption: { title: 'The site map', line: 'Planning every page, the areas and the way around them' } });
    expect(f.rail.find((r) => r.scene === 'sitemap')?.status).toBe('live');
    const after = asOf(m, m.frame! + 200);
    const g = direct({ t: m.frame! + 200, spec, build: null, drafts: NO_DRAFTS, m: after, name: 'Pawtrim', end: { kind: 'running', at: null } }, schedule(sizes, after, { skipAt: null, reduced: false }));
    expect(g.hold).toBeNull();
    expect(g.camera.region).toBe('pages');
  });

  test('the board plays what the build did meanwhile in fast motion: the site map as it landed until the board is whole, then k× as fast in the real order until it meets the build, never ahead of it', () => {
    const s = schedule(sizes, m, { skipAt: null, reduced: false }), x = s.intro;
    expect(x.landed).toBe(m.frame);
    expect(x.boardAt!).toBeGreaterThanOrEqual(Math.max(s.performedEnd, m.frame!));
    expect(presentAt(x, x.boardAt!)).toBe(m.frame!);
    expect(presentAt(x, x.revealEnd!)).toBe(m.frame!);   // the site map as it landed, while the board is revealed
    expect(x.k).toBeGreaterThanOrEqual(2);
    expect(x.k).toBeLessThanOrEqual(8);
    let was = Number.NEGATIVE_INFINITY;
    for (let t = x.revealEnd!; t < x.caught! + 3000; t += 250) {
      const p = presentAt(x, t);
      expect(p).toBeLessThanOrEqual(t);
      expect(p).toBeGreaterThanOrEqual(was);
      was = p;
      if (t >= x.caught!) expect(p).toBe(t);
      else { expect(p).toBeCloseTo(m.frame! + x.k * (t - x.revealEnd!), 6); if (t > x.revealEnd!) expect(shownAt(x, p)).toBeCloseTo(t, 6); }
    }
    expect(hzAt(s, x.revealEnd! + 100, null)).toBe(10);
    // the burst: the first mapper as the board shows it; the pages scene: the first writer's
    expect(x.burstAt!).toBeCloseTo(shownAt(x, m.firstMapper!), 6);
    expect(x.pages!).toBeCloseTo(shownAt(x, m.firstWriter!), 6);
    // each page ready as the board shows it, one after another where many turned ready at once
    const rel = Object.entries(x.released).sort((a, b) => a[1] - b[1]);
    expect(rel.length).toBe(Object.keys(m.readyAt).length);
    for (const [id, at] of rel) expect(at).toBeGreaterThanOrEqual(shownAt(x, m.readyAt[id]) - 1e-6);
    for (let i = 1; i < rel.length; i++) expect(rel[i][1] - rel[i - 1][1]).toBeGreaterThanOrEqual(RELEASE - 1e-6);
    // a stop: the board meets the build at once
    const stop = x.revealEnd! + 1000, cut = schedule(sizes, { ...m, done: null, allPagesReady: null, stopped: stop }, { skipAt: stop, reduced: false }).intro;
    expect(cut.caught).toBe(stop);
    expect(presentAt(cut, stop)).toBe(stop);
  });
});
