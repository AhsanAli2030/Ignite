import { describe, expect, test } from 'bun:test';
import { lineOf, readThread, samePatch, shortOf, taskOf } from './line';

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

describe('a question in its pieces: one sentence at title size, the rest read before it', () => {
  const q = (text: string, extra: object = {}) => lineOf({ id: 'm1', text, suggestions: ['A', 'B'], ...extra });
  const CASE = 'A $15,000 request: the first director signs off, and the second is on leave for a week. The request has been waiting since Monday and the requester has asked twice.';
  test('the interviewer’s pieces are kept: the question is the title, its lead and each answer’s second line go with it ("Decide for me" has none)', () => {
    const l = q('Should it wait?', { lead: ['The second director is on leave.'], details: ['For a week', null] });
    expect(l).toMatchObject({ text: 'Should it wait?', said: 'Should it wait?', lead: ['The second director is on leave.'], details: ['For a week', null, null] });
  });
  test('an old question that runs long gives its last sentence as the title when that asks something, and the rest is read before it', () => {
    const l = q(`${CASE} Should it wait, or can the manager reassign it to another director?`);
    expect(l.text).toBe('Should it wait, or can the manager reassign it to another director?');
    expect(l.lead).toEqual([CASE]);
    expect(l.said).toContain('Should it wait');   // the map still knows it by everything that was said
  });
  test('one with no question of its own to lift out ("…Right?") has no title: all of it is read at reading size, and the fold calls it by its label', () => {
    const l = q(`${CASE} Right?`, { label: 'Second sign-off?' });
    expect(l.text).toBe('');
    expect(l.lead).toEqual([`${CASE} Right?`]);
    expect(shortOf(l)).toBe('Second sign-off?');
  });
  test('a line with nothing to pick is not a question: it is said whole, however long', () => {
    expect(lineOf({ id: 'm1', text: `${CASE} Right?`, suggestions: [] }).text).toBe(`${CASE} Right?`);
  });
  test('what the thread says of a patch: the piece by its name, and plain words for what has none', () => {
    expect(taskOf({ path: 'screens.-', value: { title: 'Approvals' } })).toBe('Adding the Approvals screen');
    expect(taskOf({ path: 'app.oneLiner', value: 'x' })).toBe('Writing it into the brief');
    expect(taskOf({ op: 'remove', path: 'rules.2' })).toBe('Taking it out of the brief');
  });
});
