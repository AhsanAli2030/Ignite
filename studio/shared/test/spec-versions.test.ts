import { describe, expect, test } from 'bun:test';
import { PROMPT_MAX, SPEC_TITLE_MAX, cleanSpecTitle, pickVersion, rankVersions, stoppedAfter, type VersionJob } from '../src';

const v = (version: number, kept: boolean) => ({ version, kept });

/** Which version of the spec a request names: one answer for the API and the mock. */
describe('pickVersion', () => {
  test('no version is the latest: its snapshot when kept, the live spec when not', () => {
    expect(pickVersion([v(1, true), v(2, true)], undefined)).toEqual({ version: 2, from: 'snapshot' });
    expect(pickVersion([v(1, false), v(2, false)], '')).toEqual({ version: 2, from: 'live' });
    expect(pickVersion([v(1, true), v(2, false)], null)).toEqual({ version: 2, from: 'live' });
  });
  test('a version asked for: its snapshot when kept; one not kept is gone unless it is the latest', () => {
    expect(pickVersion([v(1, true), v(2, true)], '1')).toEqual({ version: 1, from: 'snapshot' });
    expect(pickVersion([v(1, false), v(2, true)], '1')).toEqual({ status: 404, message: 'That version wasn’t kept.' });
    expect(pickVersion([v(1, false), v(2, false)], '2')).toEqual({ version: 2, from: 'live' });
  });
  test('not a whole number is 400; a number with no job behind it is 404', () => {
    for (const q of ['x', '1.5', '-1', ' 1', '1 ', '0x1', '1e1']) expect(pickVersion([v(1, true)], q)).toEqual({ status: 400, message: 'Which version?' });
    for (const q of ['0', '2', '10', '007']) expect(pickVersion([v(1, true)], q)).toEqual({ status: 404, message: 'There is no such version.' });
  });
  test('007 is no version, 1 is: leading zeros are numbers, not names', () => {
    expect(pickVersion([v(1, true), v(7, true)], '007')).toEqual({ version: 7, from: 'snapshot' });
  });
  test('none made: the live spec with no version, and a version asked for is no version', () => {
    expect(pickVersion([], undefined)).toEqual({ version: null, from: 'live' });
    expect(pickVersion([], '1')).toEqual({ status: 404, message: 'There is no such version.' });
  });

  test('a run stopped after the latest version: no version asked for is the spec as it stands; a version asked for is unchanged', () => {
    expect(pickVersion([v(1, true), v(2, true)], undefined, true)).toEqual({ version: null, from: 'live' });
    expect(pickVersion([v(1, true), v(2, true)], '', true)).toEqual({ version: null, from: 'live' });
    expect(pickVersion([], undefined, true)).toEqual({ version: null, from: 'live' });
    expect(pickVersion([v(1, true), v(2, true)], '1', true)).toEqual({ version: 1, from: 'snapshot' });
    expect(pickVersion([v(1, true)], 'x', true)).toEqual({ status: 400, message: 'Which version?' });
    expect(pickVersion([v(1, true)], '5', true)).toEqual({ status: 404, message: 'There is no such version.' });
  });
});

const T = (h: number) => Date.UTC(2026, 10, 7, h);
let n = 0;
const job = (kind: VersionJob['kind'], status: string, h: number, over: Partial<VersionJob> = {}): VersionJob => ({ id: `j${++n}`, kind, status, title: null, prompt: null, started: true, at: T(h), ...over });

describe('rankVersions', () => {
  test('passed jobs only, oldest first, numbered from 1, by end then id', () => {
    const rows = [job('CHANGE', 'PASSED', 14), job('SPEC', 'FAILED', 13), job('BUILD', 'PASSED', 12), job('SPEC', 'PASSED', 9), job('SPEC', 'CANCELLED', 20), job('BUILD', 'RUNNING', 21)];
    const v = rankVersions(rows);
    expect(v.map((x) => [x.version, x.kind, x.jobId])).toEqual([[1, 'plan', rows[3].id], [2, 'build', rows[2].id], [3, 'change', rows[0].id]]);
    expect(v[2].at).toBe(new Date(T(14)).toISOString());
    const tie = rankVersions([{ ...job('BUILD', 'PASSED', 5), id: 'z' }, { ...job('CHANGE', 'PASSED', 5), id: 'm' }]);
    expect(tie.map((x) => x.jobId)).toEqual(['m', 'z']);
  });
  test('title and prompt ride along, the prompt cut at its ceiling', () => {
    const [a, b] = rankVersions([job('SPEC', 'PASSED', 1, { title: 'Added an emergency contact', prompt: 'Add one' }), job('CHANGE', 'PASSED', 2, { prompt: 'x'.repeat(500) })]);
    expect([a.title, a.prompt]).toEqual(['Added an emergency contact', 'Add one']);
    expect([b.title, b.prompt!.length]).toEqual([null, PROMPT_MAX]);
  });
});

describe('stoppedAfter', () => {
  test('the newest finished job did not pass: it is where the run stopped', () => {
    const c = stoppedAfter([job('SPEC', 'PASSED', 9), job('SPEC', 'PASSED', 10), job('SPEC', 'FAILED', 11, { prompt: 'Keep a room for each appointment' })]);
    expect(c).toMatchObject({ kind: 'plan', prompt: 'Keep a room for each appointment', title: null, at: new Date(T(11)).toISOString() });
    expect(stoppedAfter([job('BUILD', 'PASSED', 1), job('BUILD', 'CANCELLED', 2)])).toMatchObject({ kind: 'build' });
    expect(stoppedAfter([job('SPEC', 'FAILED', 3, { title: 'Added a room' })])).toMatchObject({ kind: 'plan', title: 'Added a room' });   // nothing passed before it
  });
  test('a change that did not pass leaves nothing of its own: the worker puts the manifest back, so the spec is the latest version', () => {
    expect(stoppedAfter([job('BUILD', 'PASSED', 1), job('CHANGE', 'FAILED', 2)])).toBeNull();
    expect(stoppedAfter([job('BUILD', 'PASSED', 1), job('CHANGE', 'CANCELLED', 2)])).toBeNull();
    expect(stoppedAfter([job('CHANGE', 'FAILED', 3, { title: 'A bigger Check in button' })])).toBeNull();
    // a change that passed after a plan that stopped is a version, which has the plan's leftovers in it: nothing stopped after it
    expect(stoppedAfter([job('SPEC', 'FAILED', 1), job('CHANGE', 'PASSED', 2)])).toBeNull();
  });
  test('a later job that passed is the latest version: nothing stopped', () => {
    expect(stoppedAfter([job('SPEC', 'FAILED', 5), job('SPEC', 'PASSED', 6)])).toBeNull();
    expect(stoppedAfter([job('SPEC', 'PASSED', 5)])).toBeNull();
    expect(stoppedAfter([])).toBeNull();
  });
  test('a job on its way means none: the spec is being rewritten, so the latest version is what is read', () => {
    expect(stoppedAfter([job('SPEC', 'PASSED', 5), job('SPEC', 'FAILED', 6), job('SPEC', 'RUNNING', 7)])).toBeNull();
    expect(stoppedAfter([job('SPEC', 'FAILED', 6), job('BUILD', 'QUEUED', 7, { started: false })])).toBeNull();
  });
  test('a job stopped before it began never touched the spec: it is not where anything stopped', () => {
    expect(stoppedAfter([job('SPEC', 'PASSED', 5), job('CHANGE', 'CANCELLED', 6, { started: false })])).toBeNull();
    expect(stoppedAfter([job('SPEC', 'FAILED', 5), job('CHANGE', 'CANCELLED', 6, { started: false })])).toMatchObject({ kind: 'plan' });   // the earlier one still is
  });
  test('the prompt is cut at its ceiling', () => {
    expect(stoppedAfter([job('SPEC', 'FAILED', 1, { prompt: 'y'.repeat(400) })])!.prompt).toHaveLength(PROMPT_MAX);
  });
});

describe('cleanSpecTitle', () => {
  test('keeps the editor’s few words, folded, with no closing full stop', () => {
    expect(cleanSpecTitle('Added an emergency contact')).toBe('Added an emergency contact');
    expect(cleanSpecTitle('  Added an\n emergency contact. ')).toBe('Added an emergency contact');
    expect(cleanSpecTitle('Moved the deposit rule…')).toBe('Moved the deposit rule');
  });
  test('nothing: not a string, or no words', () => {
    for (const raw of [undefined, null, 7, {}, '', '   ', '...']) expect(cleanSpecTitle(raw)).toBeUndefined();
  });
  test('a long one is cut at a word, within the ceiling', () => {
    const out = cleanSpecTitle('Added an emergency contact for every patient '.repeat(5))!;
    expect(out.length).toBeLessThanOrEqual(SPEC_TITLE_MAX);
    expect(['Added', 'an', 'emergency', 'contact', 'for', 'every', 'patient']).toContain(out.split(' ').pop()!);
  });
});
