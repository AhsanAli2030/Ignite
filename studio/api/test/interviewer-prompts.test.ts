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
/** A website's open questions are facts and undecided points the person settles on the Brief page: the interview never asks a fact twice, so it is told to record, not to ask. */
const SITE_INSTRUCTION = 'When a fact is missing or something stays undecided, add it to openQuestions (label for the map, about the page) and remove it once settled; the person settles it on the Brief page.';
const EDIT = 'If the words leave something undecided, add it to openQuestions (label for the map, about what) instead of guessing.';

describe.each([
  ['the app interviewer', 'src/interviewer.ts', 'prompt/interviewer.md', INSTRUCTION],
  ['the website interviewer', 'src/site/interviewer.ts', 'prompt/site/interviewer.md', SITE_INSTRUCTION],
])('%s', (_, source, prompt, instruction) => {
  test('its prompt names the object a question is, and tells the model when to add one and when to take it out', () => {
    const text = builder(prompt);
    expect(text).toContain('openQuestions [{text, label, about}]');
    expect(text).not.toContain('openQuestions [string]');
    expect(text).toContain(instruction);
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

test('the website prompt does not tell the model to ask its held facts before wrapping up, and keeps its rule that a fact is asked once', () => {
  const text = builder('prompt/site/interviewer.md');
  expect(text).not.toContain('ask them before wrapping up');
  expect(text).toContain('**Never ask for the same fact twice.**');
});

test('the website prompt shows an open question as the object it is, in its one example, not as a string', () => {
  const text = builder('prompt/site/interviewer.md');
  expect(text).toContain('{"text": "The address for the Visit page", "label": "The Visit address?", "about": "page:visit"}');
  expect(text).not.toContain('("The address for the Visit page")');
});

/**
 * Answer previews (item 5): the interviewer writes each suggestion's effect right after its question, in one `preview_answers` call, and the
 * Brief is closed once `ask` has been called. The app's and the website's say it the same way; an edit has neither tool.
 */
describe.each([
  ['the app interviewer', 'src/interviewer.ts', 'prompt/interviewer.md'],
  ['the website interviewer', 'src/site/interviewer.ts', 'prompt/site/interviewer.md'],
])('%s previews its answers', (_, source, prompt) => {
  test('its prompt’s last step is preview_answers, with exactly the patches it would make, skipping what it cannot predict', () => {
    const text = builder(prompt);
    expect(text).toContain('3. After a successful ask, call preview_answers once.');
    expect(text).toContain('exactly the update_brief patches you would make if the person sent that suggestion as written');
    expect(text).toContain('skip a suggestion you can’t predict');
    expect(text).toContain('update_brief is closed once ask has been called.');
    expect(text).not.toContain('Nothing after a successful ask.');
  });

  test('ask answers "now call preview_answers, then stop", and preview_answers ends the turn', () => {
    const text = builder(source);
    expect(text).toContain('ok — now call preview_answers, then stop.');
    expect(text).toContain("'preview_answers'");
    expect(text).toContain("out({ type: 'effects', effects:");
    expect(text).toContain('previewEffects(brief,');
  });

  test('update_brief is refused after ask, and the tools of a turn include preview_answers while an edit’s are update_brief alone', () => {
    const text = builder(source);
    expect(text).toContain('The question is asked, so the Brief is closed for this turn. Call preview_answers, or stop.');
    expect(text).toContain('tools: edit ? [updateBrief] : [updateBrief, ask, previewAnswers]');
    expect(text).toContain("allowedTools: edit ? ['mcp__studio__update_brief'] : ['mcp__studio__update_brief', 'mcp__studio__ask', 'mcp__studio__preview_answers']");
  });

  test('a picked suggestion’s effect is already in the brief: the model is told so, and to record only what more it implies', () => {
    const text = builder(source);
    expect(text).toContain('The person picked this suggestion; its effect is already in the brief');
    expect(text).toContain('record only what it implies beyond that.');
    expect(text).toContain('picked: z.object({ option: z.number(), applied: z.array(z.unknown()) }).optional()');
  });

  test('an edit is told to use update_brief only', () => {
    expect(builder(source)).toContain('Use only update_brief: there is no ask and no preview_answers this turn.');
  });
});

test('the website’s closing line, which only offers "Review the brief", needs no preview', () => {
  const text = builder('src/site/interviewer.ts');
  expect(text).toMatch(/shown = \[REVIEW_CHIP\];\s+previewed = true;/);
});
