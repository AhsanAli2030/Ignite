import { describe, expect, test } from 'bun:test';
import type { SpecCurrent, SpecVersion } from 'studio-shared';
import { compareOf, shownVersion, versionSaid } from './versions';

const v = (version: number, kept = true): SpecVersion => ({ version, jobId: `j${version}`, at: '2026-11-07T10:00:00Z', kind: 'plan', title: null, prompt: null, kept });
const stopped: SpecCurrent = { jobId: 'x', at: '2026-11-07T11:00:00Z', kind: 'plan', title: null, prompt: 'Keep a room for each appointment' };

describe('shownVersion', () => {
  test('the one chosen while it is listed, else the latest', () => {
    expect(shownVersion([v(1), v(2), v(3)], 2, null)).toBe(2);
    expect(shownVersion([v(1), v(2), v(3)], null, null)).toBe(3);
  });
  test('a version that is no longer there falls back to the latest', () => {
    expect(shownVersion([v(1), v(2)], 3, null)).toBe(2);
    expect(shownVersion([v(1)], 2, null)).toBe(1);
  });
  test('no versions: none', () => {
    expect(shownVersion([], null, null)).toBeUndefined();
    expect(shownVersion([], 1, null)).toBeUndefined();
  });
  test('a run stopped after the latest version is what is shown by default; a version chosen is that version, and the run can be chosen again', () => {
    expect(shownVersion([v(1), v(2)], null, stopped)).toBe('current');
    expect(shownVersion([v(1), v(2)], 1, stopped)).toBe(1);
    expect(shownVersion([v(1), v(2)], 'current', stopped)).toBe('current');
    expect(shownVersion([], null, stopped)).toBe('current');   // a first plan that stopped
  });
  test('when the run is gone (a later job passed), the choice of it falls back to the latest', () => {
    expect(shownVersion([v(1), v(2), v(3)], 'current', null)).toBe(3);
    expect(shownVersion([v(1), v(2)], 5, stopped)).toBe('current');   // a version that is gone falls back to what the page shows by default
  });
});

describe('compareOf', () => {
  test('a version with a kept one before it can be compared against it', () => {
    expect(compareOf([v(1), v(2)], 2)).toEqual({ can: true, why: '', base: 1 });
  });
  test('version 1, or none, has nothing earlier', () => {
    expect(compareOf([v(1), v(2)], 1)).toEqual({ can: false, why: 'Nothing earlier to compare with' });
    expect(compareOf([], undefined)).toEqual({ can: false, why: 'Nothing earlier to compare with' });
  });
  test('an earlier version that was not kept cannot be read', () => {
    expect(compareOf([v(1, false), v(2)], 2)).toEqual({ can: false, why: 'The earlier version wasn’t kept', base: 1 });
  });
  test('the spec a run left is compared with the latest version', () => {
    expect(compareOf([v(1), v(2)], 'current')).toEqual({ can: true, why: '', base: 2 });
    expect(compareOf([v(1, false), v(2, false)], 'current')).toEqual({ can: false, why: 'The earlier version wasn’t kept', base: 2 });
    expect(compareOf([], 'current')).toEqual({ can: false, why: 'Nothing earlier to compare with' });
  });
});

describe('versionSaid: the number a line names, said from the first frame or not at all until it is known', () => {
  test('the number the run’s own done carried is said at once, whatever the list is doing', () => {
    expect(versionSaid(4, undefined, 'loading')).toBe(4);
    expect(versionSaid(4, undefined, 'failed')).toBe(4);
    expect(versionSaid(4, 3, 'ready')).toBe(4);   // the run’s own word wins: it is what the list will say
  });
  test('an older run, whose done carried none, waits for the list: no line yet, never a line that grows', () => {
    expect(versionSaid(undefined, undefined, 'loading')).toBe('wait');
    expect(versionSaid(undefined, 2, 'loading')).toBe('wait');
  });
  test('the list read: its number; a list that has no such job, or cannot be read, says no number, once', () => {
    expect(versionSaid(undefined, 2, 'ready')).toBe(2);
    expect(versionSaid(undefined, undefined, 'ready')).toBeUndefined();
    expect(versionSaid(undefined, undefined, 'failed')).toBeUndefined();
  });
});
