import { describe, expect, test } from 'bun:test';
import { ASK_LIMITS, lastSentence, overLimit, readAskDetails, readAskLead, sayable } from '../src/interview-say';

const w = (n: number) => Array.from({ length: n }, () => 'word').join(' ');
const ask = (over: Partial<Parameters<typeof overLimit>[0]> = {}) => ({ lead: ['One line.'], question: w(18), suggestions: [{ label: w(8), detail: w(16) }, { label: 'No' }], ...over });

describe('what a thought or note may say', () => {
  test('words about the machinery, markup and code are not said', () => {
    expect(sayable('I will call update_brief now', 120)).toBeNull();
    expect(sayable('Fixing the JSON schema', 120)).toBeNull();
    expect(sayable('<b>hi</b>', 120)).toBeNull();
    expect(sayable('use `x`', 120)).toBeNull();
    expect(sayable(42, 120)).toBeNull();
    expect(sayable('   ', 120)).toBeNull();
  });
  test('plain words are kept trimmed, up to the limit', () => {
    expect(sayable('  Two directors sign above $10,000  ', 120)).toBe('Two directors sign above $10,000');
    expect(sayable('x'.repeat(120), 120)).toBe('x'.repeat(120));
    expect(sayable('x'.repeat(121), 120)).toBeNull();
  });
});

describe('the newest whole sentence', () => {
  test('one still being written is not one yet', () => {
    expect(lastSentence('One. Two is not done')).toBe('One.');
    expect(lastSentence('One. Two? Three')).toBe('Two?');
    expect(lastSentence('It costs $10.50 a month!')).toBe('It costs $10.50 a month!');
    expect(lastSentence('Nothing yet')).toBe('');
    expect(lastSentence('')).toBe('');
  });
});

describe('the pieces of a question', () => {
  test('a lead is 1 to 3 non-empty lines', () => {
    for (const bad of ['x', [1], [], ['a', ''], ['a', 'b', 'c', 'd'], null]) expect(readAskLead(bad)).toBeNull();
    expect(readAskLead(['a', 'b'])).toEqual(['a', 'b']);
  });
  test('details are one entry per answer, a string or null, with at least one string', () => {
    expect(readAskDetails(['d', null], 2)).toEqual(['d', null]);
    expect(readAskDetails(['d'], 2)).toBeNull();
    expect(readAskDetails([null, null], 2)).toBeNull();
    expect(readAskDetails(['d', ''], 2)).toBeNull();
    expect(readAskDetails('d', 1)).toBeNull();
  });
});

describe('the first limit a question breaks', () => {
  test('a question at exactly the limits is within them', () => {
    expect(overLimit(ask())).toBeNull();
    expect(overLimit({ question: 'Who signs?', suggestions: [] })).toBeNull();
    expect(overLimit(ask({ suggestions: ['a', 'b', 'c', 'd'].map((label) => ({ label })) }))).toBeNull();
    expect(ASK_LIMITS.questionWords).toBe(18);
  });
  test('each one is named so the model can fix it', () => {
    expect(overLimit(ask({ question: w(19) }))).toBe('The question is 19 words; ask it in at most 18.');
    expect(overLimit(ask({ suggestions: [{ label: w(9) }] }))).toBe('Answer 1 is 9 words; label it in at most 8.');
    expect(overLimit(ask({ suggestions: [{ label: 'a', detail: w(17) }] }))).toBe('The detail of answer 1 is 17 words; say it in at most 16.');
    expect(overLimit(ask({ suggestions: ['a', 'b', 'c', 'd', 'e'].map((label) => ({ label })) }))).toBe('There are 5 answers; give at most 4.');
    expect(overLimit(ask({ lead: ['a', 'b', 'c', 'd'] }))).toBe('The lead is 4 lines; say it in at most 3.');
    expect(overLimit(ask({ lead: ['a', w(21)] }))).toBe('Lead line 2 is 21 words; say it in at most 20.');
  });
});
