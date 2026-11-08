import { describe, expect, test } from 'bun:test';
import type { SpecVersion } from 'studio-shared';
import { compareOf, shownVersion } from './versions';

const v = (version: number, kept = true): SpecVersion => ({ version, jobId: `j${version}`, at: '2026-11-07T10:00:00Z', kind: 'plan', title: null, prompt: null, kept });

describe('shownVersion', () => {
  test('the one chosen while it is listed, else the latest', () => {
    expect(shownVersion([v(1), v(2), v(3)], 2)).toBe(2);
    expect(shownVersion([v(1), v(2), v(3)], null)).toBe(3);
  });
  test('a version that is no longer there falls back to the latest', () => {
    expect(shownVersion([v(1), v(2)], 3)).toBe(2);
    expect(shownVersion([v(1)], 2)).toBe(1);
  });
  test('no versions: none', () => {
    expect(shownVersion([], null)).toBeUndefined();
    expect(shownVersion([], 1)).toBeUndefined();
  });
});

describe('compareOf', () => {
  test('a version with a kept one before it can be compared', () => {
    expect(compareOf([v(1), v(2)], 2)).toEqual({ can: true, why: '' });
  });
  test('version 1, or none, has nothing earlier', () => {
    expect(compareOf([v(1), v(2)], 1)).toEqual({ can: false, why: 'Nothing earlier to compare with' });
    expect(compareOf([], undefined)).toEqual({ can: false, why: 'Nothing earlier to compare with' });
  });
  test('an earlier version that was not kept cannot be read', () => {
    expect(compareOf([v(1, false), v(2)], 2)).toEqual({ can: false, why: 'The earlier version wasn’t kept' });
  });
});
