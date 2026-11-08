import { describe, expect, test } from 'bun:test';
import { REASON_MAX, SAY_MAX, cleanReason, cleanSay } from '../src';

/** The words that ride on events: a fixer's reason ("appointments don’t keep a room yet") and a website plan's line. */
describe('cleanReason', () => {
  test('keeps plain words and cuts the closing punctuation the sentence adds itself', () => {
    expect(cleanReason('appointments don’t keep a room yet')).toBe('appointments don’t keep a room yet');
    expect(cleanReason('  appointments\n don’t keep a room yet. ')).toBe('appointments don’t keep a room yet');
    expect(cleanReason('nothing stores the room…')).toBe('nothing stores the room');
  });
  test('nothing: not a string, or no words', () => {
    for (const raw of [undefined, null, 7, {}, '', '   ', '...']) expect(cleanReason(raw)).toBeUndefined();
  });
  test('a long one is cut at a word, within the ceiling', () => {
    const out = cleanReason('a room that appointments need '.repeat(20))!;
    expect(out.length).toBeLessThanOrEqual(REASON_MAX);
    expect(['a', 'room', 'that', 'appointments', 'need']).toContain(out.split(' ').pop()!);   // never half a word
  });
});

describe('cleanSay', () => {
  test('keeps one or two sentences, whitespace folded', () => {
    expect(cleanSay('Wholesale gets its own page.\n I wrote its three reasons myself.')).toBe('Wholesale gets its own page. I wrote its three reasons myself.');
  });
  test('nothing: not a string, or no words', () => {
    for (const raw of [undefined, null, 7, '', ' \n ']) expect(cleanSay(raw)).toBeUndefined();
  });
  test('a long one is cut at a word and ends with an ellipsis, within the ceiling', () => {
    const out = cleanSay('Wholesale gets its own page. '.repeat(30))!;
    expect(out.length).toBeLessThanOrEqual(SAY_MAX);
    expect(out.endsWith('…')).toBe(true);
  });
});
