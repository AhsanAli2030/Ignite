import { describe, expect, test } from 'bun:test';
import { lineOf, readThread } from './line';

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
