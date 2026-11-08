import { describe, expect, test } from 'bun:test';
import { lineOf, readThread, samePatch } from './line';

const set = [{ path: 'rules.-', value: { text: 'A', kind: 'validation' } }];
const msg = (suggestions: string[], effects?: unknown) => ({ id: 'm1', text: 'What next?', suggestions, label: 'Next?', about: 'page:today', effects });

describe('lineOf: a question’s answers, with what each would do and which suggestion each is', () => {
  test('"Decide for me" is added when the interviewer gave none, and has no effects and no place among the suggestions', () => {
    const l = lineOf(msg(['A', 'B'], [set, null]));
    expect(l.options).toEqual(['A', 'B', 'Decide for me']);
    expect(l.effects).toEqual([set, null, null]);
    expect(l.at).toEqual([0, 1, -1]);
  });
  test('the interviewer’s own "Decide for me" is not added twice and keeps its effects', () => {
    const l = lineOf(msg(['A', 'decide for me'], [null, set]));
    expect(l.options).toEqual(['A', 'decide for me']);
    expect(l.effects).toEqual([null, set]);
    expect(l.at).toEqual([0, 1]);
  });
  test('"Review the brief" is no answer: left out, and the effects and places of the answers after it stay theirs', () => {
    const l = lineOf(msg(['Review the brief', 'Add a rule'], [null, set]));
    expect(l.options).toEqual(['Add a rule', 'Decide for me']);
    expect(l.effects).toEqual([set, null]);
    expect(l.at).toEqual([1, -1]);
  });
  test('no effects, effects that are not a list or that do not read: every option is without one, and the question is as it was', () => {
    for (const effects of [undefined, null, 'nope', { 0: set }, [[{ path: 3 }]]]) {
      const l = lineOf(msg(['A'], effects));
      expect(l.options).toEqual(['A', 'Decide for me']);
      expect(l.effects).toEqual([null, null]);
    }
  });
  test('a closing line with nothing to pick has no options at all', () => {
    const l = lineOf(msg([]));
    expect(l).toMatchObject({ options: [], effects: [], at: [], label: 'Next?', about: 'page:today' });
  });
  test('label and about are empty strings when the message has none', () => {
    expect(lineOf({ id: 'm', text: 't', suggestions: [], label: null, about: null })).toMatchObject({ label: '', about: '' });
  });
});

describe('readThread', () => {
  const row = (role: 'STUDIO' | 'PERSON', text: string, suggestions: string[] = [], effects?: unknown) => ({ id: `${role}${text}`, role, text, dimension: null, suggestions, label: null, about: null, effects: effects as never, createdAt: '' });
  test('the idea, each answered question as a pair, and the last question with its answers and their effects', () => {
    const t = readThread([row('PERSON', 'An app'), row('STUDIO', 'Who?'), row('PERSON', 'Me'), row('STUDIO', 'What next?', ['A'], [set])]);
    expect(t.first).toBe('An app');
    expect(t.answered).toEqual([{ q: 'Who?', a: 'Me' }]);
    expect(t.last).toMatchObject({ text: 'What next?', options: ['A', 'Decide for me'], effects: [set, null] });
  });
  test('nothing waits when the last word is the person’s', () => {
    expect(readThread([row('PERSON', 'An app'), row('STUDIO', 'Who?'), row('PERSON', 'Me')]).last).toBeNull();
  });
});

describe('readThread: a line of Studio’s that leads into the question', () => {
  const row = (role: 'STUDIO' | 'PERSON', text: string, suggestions: string[] = []) => ({ id: `${role}${text}`, role, text, dimension: null, suggestions, label: null, about: null, effects: null, createdAt: '' });
  test('a line with no answers before a question that has some is its preface, and the question keeps its own words', () => {
    const t = readThread([row('PERSON', 'An app'), row('STUDIO', 'Who?', ['Me']), row('PERSON', 'Me'), row('STUDIO', 'I set the look to clinical but warm.'), row('STUDIO', 'What next?', ['A'])]);
    expect(t.last).toMatchObject({ text: 'What next?', preface: 'I set the look to clinical but warm.' });
    expect(t.answered).toEqual([{ q: 'Who?', a: 'Me' }]);
  });
  test('the preface goes with the answer: the next question has none unless it is given one', () => {
    const t = readThread([row('PERSON', 'An app'), row('STUDIO', 'I set it.'), row('STUDIO', 'Q1?', ['A']), row('PERSON', 'A'), row('STUDIO', 'Q2?', ['B'])]);
    expect(t.answered).toEqual([{ q: 'Q1?', a: 'A' }]);
    expect(t.last).toMatchObject({ text: 'Q2?', preface: '' });
  });
  test('Studio’s closing line (nothing to pick, nothing after it) is the last line, not a preface', () => {
    expect(readThread([row('PERSON', 'An app'), row('STUDIO', 'That covers it.')]).last).toMatchObject({ text: 'That covers it.', preface: '' });
  });
});

describe('samePatch', () => {
  test('the same change is the same whatever order a store gave its keys', () => {
    expect(samePatch({ path: 'rules.-', value: { text: 'A', kind: 'validation' } }, { path: 'rules.-', value: { kind: 'validation', text: 'A' } })).toBe(true);
    expect(samePatch({ op: 'remove', path: 'rules.0', match: 'A' }, { op: 'remove', path: 'rules.0', match: 'A' })).toBe(true);
  });
  test('another path, value or kind of change is not', () => {
    expect(samePatch({ path: 'a', value: 1 }, { path: 'b', value: 1 })).toBe(false);
    expect(samePatch({ path: 'a', value: { x: [1, 2] } }, { path: 'a', value: { x: [2, 1] } })).toBe(false);
    expect(samePatch({ op: 'remove', path: 'rules.0' }, { path: 'rules.0', value: 1 })).toBe(false);
  });
});
