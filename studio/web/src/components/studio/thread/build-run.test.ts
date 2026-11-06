import { expect, test } from 'bun:test';
import type { JobEvent, StoredJobEvent } from 'studio-shared';
import type { MapData } from '@/components/studio/map/types';
import { BuildRun, journey } from './build-run';

let seq = 0;
const ev = (e: JobEvent, at = seq): StoredJobEvent => ({ ...e, seq: ++seq, at: new Date(Date.UTC(2026, 10, 6, 10, 0, at)).toISOString() } as StoredJobEvent);
const page = (id: string, state: string, extra: object = {}) => ev({ type: 'build.page', op: 'put', id, state, ...extra } as JobEvent);
const shows = (r: BuildRun) => Object.fromEntries(r.pages.map((p) => [p.id, p.show]));
const play = (r: BuildRun, es: StoredJobEvent[]) => es.forEach((e) => r.push(e, true));

test('parallel writers: only the page begun last fires; one being checked meanwhile shows made, not hot', () => {
  const r = new BuildRun('b1', 'Harbour Clinics');
  play(r, [page('today', 'planned', { title: 'Today' }), page('patients', 'planned', { title: 'Patients' }), page('book', 'planned', { title: 'Book online' })]);
  expect(shows(r)).toEqual({ today: 'raw', patients: 'raw', book: 'raw' });
  play(r, [page('today', 'writing'), page('patients', 'writing', { sketch: [{ k: 'nav' }] })]);
  expect(shows(r)).toEqual({ today: 'planned', patients: 'firing', book: 'raw' });
  expect(r.pages.find((p) => p.id === 'patients')!.parts).toEqual(['hot']);
  play(r, [page('today', 'ready')]);
  expect(shows(r)).toEqual({ today: 'built', patients: 'firing', book: 'raw' });
  expect(r.steps.map((s) => s.words[0])).toEqual(['Make the Today page', 'Make the Patients page', 'Make the Book online page', 'Check that every page works', 'Start Harbour Clinics']);
  expect(r.steps.map((s) => s.state)).toEqual(['done', 'doing', 'todo', 'todo', 'todo']);
});

test('a seq seen before is dropped: a replay changes nothing', () => {
  const r = new BuildRun('b2', 'App');
  const es = [page('a', 'planned'), page('a', 'writing'), page('a', 'ready')];
  play(r, es);
  play(r, es);
  expect(r.events).toHaveLength(3);
  expect(shows(r)).toEqual({ a: 'built' });
});

test('a stop leaves the page being written dashed, its last part unmade; the steps say stopped', () => {
  const r = new BuildRun('b3', 'App');
  play(r, [page('a', 'planned'), page('b', 'planned'), page('a', 'writing', { sketch: [{ k: 'nav' }, { k: 'table', n: 3 }] })]);
  r.halt();
  expect(shows(r)).toEqual({ a: 'stopped', b: 'raw' });
  expect(r.pages[0].parts).toEqual(['in', 'raw']);
  expect(r.steps[0].state).toBe('stopped');
  expect(r.cancelled).toBe(true);
});

test('a build that continues another starts from its pages: the failed one stays failed until it is written again', () => {
  const first = new BuildRun('b4', 'App');
  play(first, [page('a', 'planned'), page('b', 'planned'), page('a', 'writing', { sketch: [{ k: 'nav' }] }), page('a', 'ready'), page('b', 'writing', { sketch: [{ k: 'nav' }] }), page('b', 'failed', { errors: 2 }),
    ev({ type: 'done', ok: false, summary: 'Stopped', gaps: [] })]);
  expect(shows(first)).toEqual({ a: 'built', b: 'failed' });
  expect(first.steps[1]).toMatchObject({ state: 'failed', errors: 2 });
  const next = new BuildRun('b5', 'App', first.pages);
  expect(shows(next)).toEqual({ a: 'built', b: 'failed' });
  play(next, [page('a', 'planned'), page('b', 'planned'), page('a', 'ready')]);
  expect(shows(next)).toEqual({ a: 'built', b: 'failed' });
  play(next, [page('b', 'writing')]);
  expect(shows(next)).toEqual({ a: 'built', b: 'firing' });
  expect(next.pages[1].sketch).toEqual([]);   // written again from nothing
});

test('the journey: Sign in, then where each journey starts, along its edges; the rest after', () => {
  const n = (id: string, col: number, lane: number, gate = false) => ({ id, col, lane, gate, name: id, icon: 'x', route: '/' + id, secs: [] });
  const d = {
    nodes: [n('today', 1, 1), n('book', 0, 0), n('myday', 2, 2), n('clinics', 1, 3), n('signin', 0, 1, true)],
    edges: [{ id: 'e1', a: 'book', b: 'today' }, { id: 'e2', a: 'today', b: 'myday' }],
  } as unknown as MapData;
  expect(journey(d)).toEqual(['signin', 'book', 'today', 'myday', 'clinics']);
});
