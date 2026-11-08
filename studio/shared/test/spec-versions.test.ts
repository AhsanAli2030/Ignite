import { describe, expect, test } from 'bun:test';
import { SPEC_TITLE_MAX, cleanSpecTitle, pickVersion } from '../src';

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
