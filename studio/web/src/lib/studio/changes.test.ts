import { describe, expect, test } from 'bun:test';
import type { Job } from '@/lib/mock/studio/schemas';
import type { SpecVersion } from 'studio-shared';
import { agoOf, changesOf, stoppedTitle, titleOf, versionTitles, versionsOf, whenOf } from './changes';

let n = 0;
const job = (extra: Partial<Job>): Job => ({
  id: `j${++n}`, number: n, projectSlug: 'harbour', briefVersion: 1, status: 'PASSED', phase: 'done', kind: 'CHANGE', costUsd: 0.2, turns: 4, billing: 'api-key',
  webPort: null, apiPort: null, error: null, startedAt: null, endedAt: null, createdAt: '2026-11-06T10:00:00Z', ...extra,
});

describe('changesOf', () => {
  test('the newest applied change is current; a running one applies; stopped, failed and data changes are not versions', () => {
    n = 0;
    const build = job({ kind: 'BUILD' }), a = job({ prompt: 'a' }), b = job({ prompt: 'b' }), stop = job({ status: 'CANCELLED' }), bad = job({ status: 'FAILED' });
    const data = job({ needsSpec: 'Keep x', unchanged: true }), now = job({ status: 'RUNNING' });
    const c = changesOf([build, a, b, stop, bad, data, now]);
    expect(c.asks.map((j) => j.id)).toEqual([a, b, stop, bad, data, now].map((j) => j.id));
    expect(c.current).toBe(b);
    expect([a, b, stop, bad, data, now].map(c.standing)).toEqual(['applied', 'applied', 'stopped', 'failed', 'data', 'applying']);
  });

  test('an undo puts the app back to before its change: that change and every later one still applied are undone', () => {
    n = 0;
    const a = job({}), b = job({}), c = job({}), undoB = job({ ref: 'j2' }), d = job({});
    const r = changesOf([a, b, c, undoB, d]);
    expect([a, b, c, d].map(r.standing)).toEqual(['applied', 'undone', 'undone', 'applied']);
    expect(r.current).toBe(d);
    expect(r.undoing).toBeNull();
  });

  test('an undo on its way counts at once; one that failed does not', () => {
    n = 0;
    const a = job({}), going = job({ ref: 'j1', status: 'RUNNING' });
    expect(changesOf([a, going]).standing(a)).toBe('undone');
    expect(changesOf([a, going]).undoing).toBe(going);
    expect(changesOf([a, job({ ref: 'j1', status: 'FAILED' })]).standing(a)).toBe('applied');
  });

  test('versions, newest first: Live on the current one, Undone, Restore on the rest; the build is live only without changes', () => {
    n = 0;
    const build = job({ kind: 'BUILD' }), a = job({ title: 'Paid today on Today' }), b = job({ title: 'B' }), undo = job({ ref: 'j3' });
    expect(versionsOf([build, a, b, undo]).map((v) => [v.title, v.status])).toEqual([['B', 'undone'], ['Paid today on Today', 'live'], ['First full build', null]]);
    expect(versionsOf([build]).map((v) => v.status)).toEqual(['live']);
    expect(versionsOf([build, a, b]).map((v) => v.status)).toEqual(['live', 'restore', null]);
  });
});

test('a long request becomes a title cut at a word', () => {
  expect(titleOf({ title: null, prompt: 'make check in bigger, it’s hard to hit on the touchscreen when the desk is busy.' })).toBe('Make check in bigger, it’s hard to hit on the…');
  expect(titleOf({ title: 'Kept', prompt: 'x' })).toBe('Kept');
});

test('times read as the screens write them', () => {
  const now = new Date(2026, 10, 10, 11, 0).getTime();
  expect(whenOf(new Date(2026, 10, 10, 10, 42).toISOString(), now)).toBe('Today, 10:42');
  expect(whenOf(new Date(2026, 10, 9, 17, 30).toISOString(), now)).toBe('Yesterday, 17:30');
  expect(whenOf(new Date(2026, 10, 2, 10, 43).toISOString(), now)).toBe('Mon 2 Nov, 10:43');
  expect(agoOf(new Date(now - 20_000).toISOString(), now)).toBe('just now');
  expect(agoOf(new Date(now - 9 * 60_000).toISOString(), now)).toBe('9m ago');
  expect(agoOf(new Date(now - 65 * 60_000).toISOString(), now)).toBe('1h ago');
  expect(agoOf(new Date(2026, 10, 9, 17, 30).toISOString(), now)).toBe('Yesterday');
});

describe('versionTitles: the spec picker words a version as the Versions popover does', () => {
  let v = 0;
  const ver = (kind: SpecVersion['kind'], extra: Partial<SpecVersion> = {}): SpecVersion => ({ version: ++v, jobId: `job${v}`, at: '2026-11-07T10:00:00Z', kind, title: null, prompt: null, kept: true, ...extra });
  const titles = (xs: SpecVersion[]) => xs.map((x) => versionTitles(xs).get(x.version));

  test('the first plan, an edit by its own name, a new look, a build, a change', () => {
    v = 0;
    const xs = [ver('plan'), ver('plan', { prompt: 'Add an emergency contact for each patient', title: 'Added an emergency contact' }), ver('plan', { prompt: 'Try another look' }), ver('build'), ver('build'), ver('change', { title: 'Moved Today first' })];
    expect(titles(xs)).toEqual(['First plan', 'Added an emergency contact', 'A new look', 'First full build', 'Full build', 'Moved Today first']);
  });

  test('an edit with no name by its prompt cut at a word; a change the same, as the popover cuts it', () => {
    v = 0;
    const long = 'Add an emergency contact for each patient and show it on the front desk’s Today page';
    const xs = [ver('plan'), ver('plan', { prompt: long }), ver('change', { prompt: 'make the buttons bigger.' })];
    expect(titles(xs)).toEqual(['First plan', titleOf({ title: null, prompt: long }), 'Make the buttons bigger']);
    expect(titles(xs)[1]!.length).toBeLessThanOrEqual(56);
  });

  test('a plan made again with no words of its own, and a project whose first plan is not in the list', () => {
    v = 0;
    expect(titles([ver('plan'), ver('plan')])).toEqual(['First plan', 'Plan written again']);
    v = 0;
    expect(titles([ver('build'), ver('change', { prompt: 'x' })])).toEqual(['First full build', 'X']);
  });

  test('one job reads the same here and in the Versions popover', () => {
    n = 0; v = 0;
    const build = job({ kind: 'BUILD', endedAt: '2026-11-07T10:00:00Z' }), change = job({ prompt: 'make the buttons bigger.', title: null, endedAt: '2026-11-07T11:00:00Z' });
    const popover = Object.fromEntries(versionsOf([build, change]).map((r) => [r.job.id, r.title]));
    const picker = versionTitles([ver('build', { jobId: build.id }), ver('change', { jobId: change.id, prompt: change.prompt ?? null })]);
    expect([popover[build.id], popover[change.id]]).toEqual([picker.get(1)!, picker.get(2)!]);
  });
});

describe('stoppedTitle: the second line of "Where it stopped"', () => {
  test('its own name when it had one; else the person’s words, cut as a version’s are', () => {
    expect(stoppedTitle({ kind: 'plan', title: 'Added a room', prompt: 'Keep a room' })).toBe('Added a room');
    expect(stoppedTitle({ kind: 'plan', title: null, prompt: 'keep a room for each appointment.' })).toBe('Keep a room for each appointment');
    expect(stoppedTitle({ kind: 'change', title: null, prompt: 'make the buttons bigger' })).toBe('Make the buttons bigger');
  });
  test('a new look, and the kind’s own word when there are no words', () => {
    expect(stoppedTitle({ kind: 'plan', title: null, prompt: 'Try another look' })).toBe('a new look');
    expect(stoppedTitle({ kind: 'build', title: null, prompt: null })).toBe('the build');
    expect(stoppedTitle({ kind: 'plan', title: null, prompt: null })).toBe('the plan');
    expect(stoppedTitle({ kind: 'change', title: null, prompt: null })).toBe('the change');
  });
});
