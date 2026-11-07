import { expect, test } from 'bun:test';
import type { JobEvent, StoredJobEvent } from 'studio-shared';
import type { MapData } from '@/components/studio/map/types';
import { BuildRun, journey, partsOf } from './build-run';

let seq = 0;
const ev = (e: JobEvent, at = seq): StoredJobEvent => ({ ...e, seq: ++seq, at: new Date(Date.UTC(2026, 10, 6, 10, 0, at)).toISOString() } as StoredJobEvent);
const page = (id: string, state: string, extra: object = {}) => ev({ type: 'build.page', op: 'put', id, state, ...extra } as JobEvent);
const shows = (r: BuildRun) => Object.fromEntries(r.pages.map((p) => [p.id, p.show]));
const play = (r: BuildRun, es: StoredJobEvent[]) => es.forEach((e) => r.push(e, true));
const parts = (r: BuildRun, id: string, n: number) => partsOf(r.pages.find((p) => p.id === id), n);
const nav = (k: number) => ({ sketch: Array.from({ length: k }, () => ({ k: 'nav' })) });

test('parallel writers: only the page begun last fires; one being checked meanwhile shows made, on the map and in the thread', () => {
  const r = new BuildRun('b1', 'Harbour Clinics');
  play(r, [page('today', 'planned', { title: 'Today' }), page('patients', 'planned', { title: 'Patients' }), page('book', 'planned', { title: 'Book online' })]);
  expect(shows(r)).toEqual({ today: 'raw', patients: 'raw', book: 'raw' });
  play(r, [page('today', 'writing'), page('patients', 'writing', nav(1))]);
  expect(shows(r)).toEqual({ today: 'planned', patients: 'firing', book: 'raw' });
  expect(parts(r, 'patients', 3)).toEqual(['in', 'hot', 'raw']);   // its top is written, the next part is being written
  expect(parts(r, 'today', 3)).toEqual(['raw', 'raw', 'raw']);      // begun, nothing written yet, and not hot: the other one is
  expect(r.steps.map((s) => s.state)).toEqual(['done', 'doing', 'todo', 'todo', 'todo']);
  play(r, [page('today', 'ready')]);
  expect(shows(r)).toEqual({ today: 'built', patients: 'firing', book: 'raw' });
  expect(r.steps.map((s) => s.words[0])).toEqual(['Make the Today page', 'Make the Patients page', 'Make the Book online page', 'Check that every page works', 'Start Harbour Clinics']);
});

test('a seq seen before is dropped: a replay changes nothing', () => {
  const r = new BuildRun('b2', 'App');
  const es = [page('a', 'planned'), page('a', 'writing'), page('a', 'ready')];
  play(r, es);
  play(r, es);
  expect(r.events).toHaveLength(3);
  expect(shows(r)).toEqual({ a: 'built' });
});

test('a stop keeps what is written; the part that was being written goes back to the plan', () => {
  const r = new BuildRun('b3', 'App');
  play(r, [page('a', 'planned'), page('b', 'planned'), page('a', 'writing', nav(2))]);
  r.halt();
  expect(shows(r)).toEqual({ a: 'stopped', b: 'raw' });
  expect(parts(r, 'a', 4)).toEqual(['in', 'in', 'raw', 'raw']);
  expect(r.steps[0].state).toBe('stopped');
  expect(r.cancelled).toBe(true);
});

test('a page that failed marks the part it couldn’t write; after its checks, its last part', () => {
  const r = new BuildRun('b4', 'App');
  play(r, [page('a', 'planned'), page('b', 'planned'), page('a', 'writing', nav(2)), page('a', 'failed', { errors: 1 }),
    page('b', 'writing', nav(3)), page('b', 'checking', nav(3)), page('b', 'fixing', { errors: 2 }), page('b', 'failed', { errors: 2 })]);
  expect(parts(r, 'a', 3)).toEqual(['in', 'in', 'failed']);
  expect(parts(r, 'b', 3)).toEqual(['in', 'in', 'failed']);
  expect(parts(r, 'a', 4)).toEqual(['in', 'in', 'failed', 'raw']);
  expect(r.steps[1]).toMatchObject({ state: 'failed', errors: 2 });
});

test('a build that continues another follows that build’s pages as they replay, even when it doesn’t send them again', () => {
  // a reload: both runs are made before either has an event, and the continuation's replay may arrive first
  const first = new BuildRun('b5', 'App'), next = new BuildRun('b6', 'App', first);
  play(next, [page('b', 'planned')]);
  expect(shows(next)).toEqual({ b: 'raw' });
  play(first, [page('a', 'planned'), page('b', 'planned'), page('a', 'writing', nav(2)), page('a', 'ready'), page('b', 'writing', nav(1)), page('b', 'failed', { errors: 1 }),
    ev({ type: 'done', ok: false, summary: 'Stopped', gaps: [] })]);
  expect(shows(first)).toEqual({ a: 'built', b: 'failed' });
  expect(shows(next)).toEqual({ a: 'built', b: 'failed' });   // the kept page is made, the failed one still failed
  expect(parts(next, 'b', 3)).toEqual(['in', 'failed', 'raw']);
  play(next, [page('b', 'writing')]);
  expect(shows(next)).toEqual({ a: 'built', b: 'firing' });
  expect(parts(next, 'b', 3)).toEqual(['hot', 'raw', 'raw']);   // written again from nothing
  next.dispose();
});

test('the journey: Sign in, then where each journey starts, along its edges; the rest after', () => {
  const n = (id: string, col: number, lane: number, gate = false) => ({ id, col, lane, gate, name: id, icon: 'x', route: '/' + id, secs: [] });
  const d = {
    nodes: [n('today', 1, 1), n('book', 0, 0), n('myday', 2, 2), n('clinics', 1, 3), n('signin', 0, 1, true)],
    edges: [{ id: 'e1', a: 'book', b: 'today' }, { id: 'e2', a: 'today', b: 'myday' }],
  } as unknown as MapData;
  expect(journey(d)).toEqual(['signin', 'book', 'today', 'myday', 'clinics']);
});

test('an app page’s seconds run from its first writing to its last ready', () => {
  const r = new BuildRun('b1', 'Harbour Clinics');
  seq = 0;
  play(r, [ev({ type: 'build.page', op: 'put', id: 'today', title: 'Today', state: 'writing' } as JobEvent, 0), page('today', 'checking'), ev({ type: 'build.page', op: 'put', id: 'today', state: 'ready' } as JobEvent, 7)]);
  expect(r.steps[0].secs).toBe(7);
  play(r, [ev({ type: 'build.page', op: 'put', id: 'today', state: 'fixing' } as JobEvent, 8), ev({ type: 'build.page', op: 'put', id: 'today', state: 'ready' } as JobEvent, 12)]);
  expect(r.steps[0].secs).toBe(12);   // a fix that ends in ready ends the page's time again
});
