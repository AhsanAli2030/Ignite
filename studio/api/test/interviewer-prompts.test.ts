import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * What the two interviewers are told about open questions (item 6): the Claude run itself cannot be run here, so these read what it is
 * given. The brief's `openQuestions` are `{ text, label, about }`, the model records what stays undecided there (an edit too, in place of
 * guessing), and its `ask` carries a label and what the question is about. The app's and the website's say it the same way.
 */
const builder = (...p: string[]) => readFileSync(path.resolve(import.meta.dir, '../../builder', ...p), 'utf8');
const INSTRUCTION = 'When something stays undecided that you’ll ask later, add it to openQuestions (label for the map, about what) and remove it once settled; ask them before wrapping up.';
const EDIT = 'If the words leave something undecided, add it to openQuestions (label for the map, about what) instead of guessing.';

describe.each([
  ['the app interviewer', 'src/interviewer.ts', 'prompt/interviewer.md'],
  ['the website interviewer', 'src/site/interviewer.ts', 'prompt/site/interviewer.md'],
])('%s', (_, source, prompt) => {
  test('its prompt names the object a question is, and tells the model when to add one and when to take it out', () => {
    const text = builder(prompt);
    expect(text).toContain('openQuestions [{text, label, about}]');
    expect(text).not.toContain('openQuestions [string]');
    expect(text).toContain(INSTRUCTION);
  });

  test('an edit records what the words leave undecided as an open question, and no longer says to guess nothing', () => {
    const text = builder(source);
    expect(text).toContain(EDIT);
    expect(text).not.toContain('Record only what the words decide');
  });

  test('its ask tool takes a label and what the question is about, both optional, and prints them with the question', () => {
    const text = builder(source);
    expect(text).toContain('label: z.string().optional(), about: z.string().optional()');
    expect(text).toMatch(/out\(\{ type: 'ask', question: question\.trim\(\), dimension, suggestions: [^}]*label: label \?\? '', about: about \?\? '' \}\)/);
  });
});

test('the website prompt keeps its rule that a fact already asked for is not asked again, beside the new instruction', () => {
  const text = builder('prompt/site/interviewer.md');
  expect(text).toContain('A fact you have already asked for once is not asked again');
  expect(text).toContain('**Never ask for the same fact twice.**');
});
