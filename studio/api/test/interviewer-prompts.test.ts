import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { context as appContext, interviewTools as appTools } from '../../builder/src/interviewer';
import { context as siteContext, interviewTools as siteTools } from '../../builder/src/site/interviewer';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';
import { APPROVE_AT, ASK_LIMITS, NOTE_MAX, briefReady, coverage, emptyBrief, emptySiteBrief, overLimit } from '../src/studio/shared';

type ToolsIn = Parameters<typeof appTools>[0];

/**
 * What the two interviewers are told about open questions (item 6): the Claude run itself cannot be run here, so these read what it is
 * given. The brief's `openQuestions` are `{ text, label, about }`, the model records what stays undecided there (an edit too, in place of
 * guessing), and its `ask` carries a label and what the question is about. The app's and the website's say it the same way.
 */
const builder = (...p: string[]) => readFileSync(path.resolve(import.meta.dir, '../../builder', ...p), 'utf8');
const INSTRUCTION = 'When something stays undecided that you’ll ask later, add it to openQuestions (label for the map, about what); ask them before wrapping up.';
const ASKED_NOW = 'The question you ask this turn is already on the map: hold in openQuestions only what you will ask on a later turn.';
/** A website's open questions are facts and undecided points the person settles on the Brief page: the interview never asks a fact twice, so it is told to record, not to ask. */
const SITE_INSTRUCTION = 'When a fact is missing or something stays undecided, add it to openQuestions (label for the map, about the page); the person settles it on the Brief page.';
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
    expect(text).toMatch(/out\(\{ type: 'ask', question: question\.trim\(\), lead, dimension, suggestions: [^}]*details: [^}]*label: label \?\? '', about: about \?\? '' \}\)/);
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
 * Brief is closed once `ask` has been called. The app's and the website's say it the same way; an edit has neither tool. The prompts are read as
 * text; the tools' handlers are called.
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

  test('a turn’s model gets preview_answers beside the other two, and an edit’s gets update_brief alone', () => {
    const text = builder(source);
    expect(text).toContain('tools: edit ? [tools.updateBrief] : [tools.updateBrief, tools.ask, tools.previewAnswers]');
    // Claude Code is allowed exactly the tools it is given (engine.ts), so an edit's one tool is the only one it may call.
    expect(builder('src/engine.ts')).toContain('allowedTools: r.tools.map((t) => `mcp__studio__${t.name}`)');
    expect(text).toContain('Use only update_brief: there is no ask and no preview_answers this turn.');
  });
});

/** The handlers, called as the model would: the same checks for both interviewers. */
type Tools = { writing: (w: { path: string; name?: string }) => void; updateBrief: { handler: (a: never, x: unknown) => Promise<Reply> }; ask: { handler: (a: never, x: unknown) => Promise<Reply> }; previewAnswers: { handler: (a: never, x: unknown) => Promise<Reply> }; asked: boolean; recorded: number };
type Reply = { content: { text: string }[]; isError?: boolean };
const say = (r: Reply) => r.content[0].text;
/** Answers as `ask` takes them: a label each, no second line. */
const opts = (...labels: string[]) => labels.map((label) => ({ label }));
const call = <A,>(t: { handler: (a: never, x: unknown) => Promise<Reply> }, args: A) => t.handler(args as never, {});

describe.each([
  ['the app interviewer', 'rules', () => emptyBrief(), (o: ToolsIn) => appTools(o) as unknown as Tools, { path: 'rules.-', value_json: JSON.stringify({ text: 'No double bookings', kind: 'validation' }) }],
  ['the website interviewer', 'pages', () => emptySiteBrief(), (o: ToolsIn) => siteTools(o) as unknown as Tools, { path: 'site.audience', value_json: '"Locals"' }],
] as const)('the tools of %s', (_, dimension, brief, make, patch) => {
  const setup = (transcript: ToolsIn['transcript'] = []) => {
    const events: Record<string, unknown>[] = [], logs: string[] = [];
    const tools = make({ brief: brief() as never, transcript, out: (e) => { events.push(e); }, log: (m) => { logs.push(m); } });
    return { tools, events, logs, ask: () => call(tools.ask, { question: 'Which one?', dimension, suggestions: opts('A', 'B', 'C') }) };
  };
  const effect = (suggestion: number, p = patch) => ({ suggestion, patches: [p] });

  test('a suggestion the page leaves out does not move a preview onto another answer: the indexes are the model’s own list', async () => {
    const { tools, events } = setup();
    await call(tools.ask, { question: 'Which one?', dimension, suggestions: opts('   ', 'A', 'B') });
    await call(tools.previewAnswers, { effects: [effect(2)] });
    expect(events.find((e) => e.type === 'ask')?.suggestions).toEqual(['A', 'B']);
    const shown = events.find((e) => e.type === 'effects')?.effects as unknown[];
    expect(shown).toHaveLength(2);
    expect(shown[0]).toBeNull();
    expect(shown[1]).not.toBeNull();
  });

  test('preview_answers before ask is refused, and prints nothing', async () => {
    const { tools, events } = setup();
    const r = await call(tools.previewAnswers, { effects: [effect(0)] });
    expect(r.isError).toBe(true);
    expect(say(r)).toBe('Call ask first.');
    expect(events).toEqual([]);
  });

  test('ask says to call preview_answers; preview_answers prints one effects event, with a set per suggestion, and ends the turn', async () => {
    const { tools, events, ask } = setup();
    expect(say(await ask())).toContain('ok — now call preview_answers, then stop.');
    const r = await call(tools.previewAnswers, { effects: [effect(1)] });
    expect(r.isError).toBeUndefined();
    expect(say(r)).toBe('ok — the turn is over; stop here.');
    const sent = events.filter((e) => e.type === 'effects');
    expect(sent).toHaveLength(1);
    expect((sent[0].effects as unknown[]).length).toBe(3);   // one entry per suggestion ask sent
    expect((sent[0].effects as unknown[])[0]).toBeNull();
    expect((sent[0].effects as unknown[][])[1]).toHaveLength(1);
    expect(tools.asked).toBe(true);
  });

  test('a second preview_answers is refused as already sent, and prints nothing more', async () => {
    const { tools, events, ask } = setup();
    await ask();
    await call(tools.previewAnswers, { effects: [effect(0)] });
    const again = await call(tools.previewAnswers, { effects: [effect(1)] });
    expect(again.isError).toBe(true);
    expect(say(again)).toBe('The previews are already sent; stop here.');
    expect(events.filter((e) => e.type === 'effects')).toHaveLength(1);
  });

  test('update_brief works before ask and is refused after it: the brief is closed, and nothing is recorded or printed', async () => {
    const { tools, events, ask } = setup();
    const before = await call(tools.updateBrief, { patches: [patch] });
    expect(before.isError).toBe(false);
    expect(events.filter((e) => e.type === 'brief.patch')).toHaveLength(1);
    await ask();
    const printed = events.length;
    const after = await call(tools.updateBrief, { patches: [patch] });
    expect(after.isError).toBe(true);
    expect(say(after)).toBe('The question is asked, so the Brief is closed for this turn. Call preview_answers, or stop.');
    expect(events).toHaveLength(printed);
    expect(tools.recorded).toBe(1);
  });

  test('a suggestion that cannot be previewed says why on stderr, one line each, and the others still go', async () => {
    const { tools, events, logs, ask } = setup();
    await ask();
    await call(tools.previewAnswers, { effects: [effect(0), { suggestion: 1, patches: [{ path: 'rules.-', op: 'remove', match: 'Nothing like this' }] }, { suggestion: 9, patches: [patch] }] });
    const sent = events.find((e) => e.type === 'effects')!.effects as (unknown[] | null)[];
    expect(sent.map((e) => e !== null)).toEqual([true, false, false]);
    expect(logs).toHaveLength(2);
    expect(logs[0]).toMatch(/^preview: suggestion 1 dropped: .+/);
    expect(logs[1]).toBe('preview: suggestion 9 dropped: not one of the 3 suggestions (0 to 2)');
  });

  test('an ask after an update_brief that was refused outright is sent back once, with what to do; the next ask goes through', async () => {
    const { tools, events, ask } = setup();
    const refused = await call(tools.updateBrief, { patches: [{ path: patch.path, value_json: 'not json' }] });
    expect(refused.isError).toBe(true);
    const first = await ask();
    expect(first.isError).toBe(true);
    expect(say(first)).toBe('Your last update_brief changed nothing: every patch in it was refused, so what the answer told you is not in the Brief yet, and asking now closes the Brief. Call update_brief again with the patches corrected, then call ask again.');
    expect(events.filter((e) => e.type === 'ask')).toEqual([]);
    expect(tools.asked).toBe(false);
    const second = await ask();   // a turn always ends: the second is taken whatever happened
    expect(second.isError).toBeUndefined();
    expect(events.filter((e) => e.type === 'ask')).toHaveLength(1);
    expect(tools.asked).toBe(true);
  });

  test('an ask goes through at once when the update_brief was redone, or applied something, or was never made', async () => {
    const redone = setup();
    await call(redone.tools.updateBrief, { patches: [{ path: patch.path, value_json: 'not json' }] });
    expect((await call(redone.tools.updateBrief, { patches: [patch] })).isError).toBe(false);   // corrected
    expect((await redone.ask()).isError).toBeUndefined();

    const partly = setup();
    await call(partly.tools.updateBrief, { patches: [{ path: patch.path, value_json: 'not json' }, patch] });   // one refused, one applied: not refused outright
    expect((await partly.ask()).isError).toBeUndefined();

    const none = setup();
    expect((await none.ask()).isError).toBeUndefined();
  });

  test('what the model is writing is printed until the question has been asked, and not after', async () => {
    const { tools, events, ask } = setup();
    tools.writing({ path: patch.path, name: 'Front desk' });
    tools.writing({ path: 'ask' });
    await ask();
    tools.writing({ path: 'ask' });
    tools.writing({ path: patch.path });
    expect(events.filter((e) => e.type === 'writing')).toEqual([{ type: 'writing', path: patch.path, name: 'Front desk' }, { type: 'writing', path: 'ask' }]);
  });

  test('a depth the person chose cannot be changed by a preview: the suggestion is dropped, with that reason', async () => {
    const locked = brief() as { context: { depth: string; depthLocked: boolean } };
    locked.context.depth = 'quick';
    locked.context.depthLocked = true;
    const events: Record<string, unknown>[] = [], logs: string[] = [];
    const tools = make({ brief: locked as never, transcript: [], out: (e) => { events.push(e); }, log: (m) => { logs.push(m); } });
    await call(tools.ask, { question: 'Which one?', dimension, suggestions: opts('A') });
    await call(tools.previewAnswers, { effects: [{ suggestion: 0, patches: [{ path: 'context.depth', value_json: '"thorough"' }] }] });
    expect((events.find((e) => e.type === 'effects')!.effects as unknown[])).toEqual([null]);
    expect(logs).toEqual(['preview: suggestion 0 dropped: "context.depth": the person chose this depth; keep it']);
  });
});

describe('the website interviewer’s closing line', () => {
  const ready = () => structuredClone(SITES.find((f) => f.slug === 'marrowgrain')!.brief);
  const earlier = [1, 2, 3].map((i) => ({ role: 'STUDIO', text: `Question ${i}`, dimension: ['purpose', 'audience', 'content'][i - 1] }));
  const setup = () => {
    const events: Record<string, unknown>[] = [];
    return { events, tools: siteTools({ brief: ready(), transcript: earlier, out: (e) => { events.push(e); }, log: () => undefined }) };
  };
  const wrap = { question: 'Home, Coffees, Wholesale and Visit are planned. The brief is ready to review.', dimension: 'pages', suggestions: opts('Anything') };

  test('a finished interview asks nothing: a question is sent back once, then the closing line offers only "Review the brief", and there is nothing to preview', async () => {
    const { tools, events } = setup();
    const sentBack = await call(tools.ask, { ...wrap, question: 'Anything else?' });
    expect(sentBack.isError).toBe(true);
    expect(say(sentBack)).toContain('The interview is finished, so don\'t ask anything.');
    expect(events).toEqual([]);
    const closing = await call(tools.ask, wrap);
    expect(say(closing)).toBe('ok — the turn is over; stop here.');   // not "call preview_answers"
    expect(events).toEqual([{ type: 'ask', question: wrap.question, lead: [], dimension: 'pages', suggestions: ['Review the brief'], details: [null] }]);
    expect(tools.previewed).toBe(true);
    const preview = await call(tools.previewAnswers, { effects: [{ suggestion: 0, patches: [{ path: 'site.audience', value_json: '"x"' }] }] });
    expect(preview.isError).toBe(true);
    expect(events).toHaveLength(1);   // no effects event
  });
});

/**
 * A question reaches the page in pieces (a lead, one question, answers with an optional second line) and a brief change may carry a short note.
 * The tools hold the limits the page is built for: a question over one is sent back once per turn, then the turn goes on. The same limits are in both prompts.
 */
const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ');

describe.each([
  ['the app interviewer', 'rules', () => emptyBrief(), (o: ToolsIn) => appTools(o) as unknown as Tools, [{ path: 'rules.-', value_json: JSON.stringify({ text: 'No double bookings', kind: 'validation' }) }, { path: 'rules.-', value_json: JSON.stringify({ text: 'No late bookings', kind: 'validation' }) }]],
  ['the website interviewer', 'pages', () => emptySiteBrief(), (o: ToolsIn) => siteTools(o) as unknown as Tools, [{ path: 'site.audience', value_json: '"Locals"' }, { path: 'site.name', value_json: '"Marrow"' }]],
] as const)('the pieces of %s', (_, dimension, brief, make, patches) => {
  const setup = () => {
    const events: Record<string, unknown>[] = [];
    return { events, tools: make({ brief: brief() as never, transcript: [], out: (e) => { events.push(e); }, log: () => undefined }) };
  };
  const asks = (events: Record<string, unknown>[]) => events.filter((e) => e.type === 'ask');

  test('a question over a limit is sent back once with the limit it broke, and the same call again is accepted and printed once', async () => {
    const { tools, events } = setup();
    const long = { question: words(30), dimension, suggestions: opts('A', 'B') };
    const first = await call(tools.ask, long);
    expect(first.isError).toBe(true);
    expect(say(first)).toBe(overLimit({ question: long.question, suggestions: long.suggestions }));
    expect(say(first)).toBe('The question is 30 words; ask it in at most 18.');
    expect(events).toEqual([]);
    const second = await call(tools.ask, long);
    expect(second.isError).toBeUndefined();
    expect(asks(events)).toHaveLength(1);
  });

  test('the send-back is once per turn, whichever piece was long: a lead line over its limit, then an answer over its limit, goes through', async () => {
    const { tools, events } = setup();
    const first = await call(tools.ask, { lead: [words(21)], question: 'Which one?', dimension, suggestions: opts('A', 'B') });
    expect(say(first)).toBe('Lead line 1 is 21 words; say it in at most 20.');
    const second = await call(tools.ask, { question: 'Which one?', dimension, suggestions: opts(words(9), 'B') });
    expect(second.isError).toBeUndefined();
    expect(asks(events)).toHaveLength(1);
  });

  test('a question within the limits is accepted at once, with its lead, its answers’ labels and their second lines printed, one entry each', async () => {
    const { tools, events } = setup();
    await call(tools.ask, { lead: ['A.'], question: 'Which one?', dimension, suggestions: [{ label: 'Yes', detail: 'It waits' }, { label: 'No' }], label: 'Which?', about: '' });
    expect(events).toEqual([{ type: 'ask', question: 'Which one?', lead: ['A.'], dimension, suggestions: ['Yes', 'No'], details: ['It waits', null], label: 'Which?', about: '' }]);
  });

  test('empty lead lines are not printed, a question with no lead prints an empty one, and a blank answer takes its second line with it', async () => {
    const { tools, events } = setup();
    await call(tools.ask, { lead: ['  A.  ', ' '], question: 'Which one?', dimension, suggestions: [{ label: ' ', detail: 'Gone' }, { label: 'B', detail: ' Kept ' }, { label: 'C', detail: ' ' }] });
    expect(asks(events)[0]).toMatchObject({ lead: ['A.'], suggestions: ['B', 'C'], details: ['Kept', null] });
    const other = setup();
    await call(other.tools.ask, { question: 'Which one?', dimension, suggestions: opts('A', 'B') });
    expect(asks(other.events)[0]).toMatchObject({ lead: [], details: [null, null] });
  });

  test('update_brief with a note prints it on the first patch line only', async () => {
    const { tools, events } = setup();
    const r = await call(tools.updateBrief, { patches, note: 'Noted as a rule' });
    expect(r.isError).toBe(false);
    const printed = events.filter((e) => e.type === 'brief.patch');
    expect(printed).toHaveLength(2);
    expect(printed[0].note).toBe('Noted as a rule');
    expect('note' in printed[1]).toBe(false);
  });

  test('a note that is too long, in words or in characters, is not printed, and the patches are, without it', async () => {
    for (const note of [words(ASK_LIMITS.noteWords + 1), 'x'.repeat(49), '  ']) {
      const { tools, events } = setup();
      const r = await call(tools.updateBrief, { patches, note });
      expect(r.isError).toBe(false);
      const printed = events.filter((e) => e.type === 'brief.patch');
      expect(printed).toHaveLength(2);
      expect(printed.some((e) => 'note' in e)).toBe(false);
    }
    const { tools, events } = setup();
    await call(tools.updateBrief, { patches });
    expect(events.filter((e) => e.type === 'brief.patch').some((e) => 'note' in e)).toBe(false);
  });

  test('update_brief tells the model the note’s words and characters, and ask tells it every limit', () => {
    const { tools } = setup();
    expect((tools.updateBrief as unknown as { description: string }).description).toContain(`at most ${ASK_LIMITS.noteWords} words and ${NOTE_MAX} characters`);
    const asking = (tools.ask as unknown as { description: string }).description;
    const L = ASK_LIMITS;
    for (const n of [L.leadLines, L.leadWords, L.questionWords, L.suggestionsMax, L.labelWords, L.detailWords]) expect(asking).toContain(String(n));
  });
});

/**
 * A repeat is a turn that says the same as an earlier one, lead and question together. The short questions the prompts teach ("Is that the right set?")
 * must not be taken for repeats of each other, so a turn with fewer than 4 content words is never one.
 */
describe.each([
  ['the app interviewer', 'rules', 'records', (o: ToolsIn) => appTools(o) as unknown as Tools],
  ['the website interviewer', 'pages', 'purpose', (o: ToolsIn) => siteTools(o) as unknown as Tools],
] as const)('%s and repeated questions', (_, dimension, earlierDimension, make) => {
  const ask = (earlier: { text: string; lead?: string[] }, now: { question: string; lead?: string[] }) => {
    const events: Record<string, unknown>[] = [];
    const brief = dimension === 'rules' ? emptyBrief() : emptySiteBrief();
    const tools = make({ brief: brief as never, transcript: [{ role: 'STUDIO', dimension: earlierDimension, ...earlier }], out: (e) => { events.push(e); }, log: () => undefined });
    return call(tools.ask, { ...now, dimension, suggestions: opts('A', 'B') }).then((r) => ({ r, events }));
  };

  test.each([
    ['Is that the right set of roles?', 'Is that the right set?'],
    ['Does that fit?', 'Does that fit, or is something missing?'],
  ])('“%s” and “%s” are different questions: the second is accepted at once', async (earlier, question) => {
    const { r, events } = await ask({ text: earlier }, { question });
    expect(r.isError).toBeUndefined();
    expect(events.filter((e) => e.type === 'ask')).toHaveLength(1);
  });

  test('the same lead and question reworded a little is still a repeat, and is sent back', async () => {
    const { r, events } = await ask(
      { lead: ['A $15,000 request: the first director signs, and the second is on leave for a week.'], text: 'Should it wait, or can someone else sign?' },
      { lead: ['A $15,000 request: the first director signs and the second director is on leave for a week.'], question: 'Should it wait, or can another director sign?' },
    );
    expect(r.isError).toBe(true);
    expect(say(r)).toContain('That repeats an earlier question');
    expect(events).toEqual([]);
  });
});

describe.each([
  ['the app interviewer', 'prompt/interviewer.md', (t: ToolsIn['transcript'], answer: string, detail?: string) => appContext(emptyBrief(), 1, t, answer, undefined, detail)],
  ['the website interviewer', 'prompt/site/interviewer.md', (t: ToolsIn['transcript'], answer: string, detail?: string) => siteContext(emptySiteBrief(), 1, t, answer, undefined, detail)],
])('what %s reads and is told', (_, prompt, context) => {
  test('a question in its transcript has its lead before it, and a past answer reads as its words with its second line', () => {
    const said = context([
      { role: 'STUDIO', text: 'Should it wait?', dimension: 'rules', lead: ['A $15,000 request.', 'One director is away.'] },
      { role: 'USER', text: 'It waits', detail: 'The manager gets a reminder after 3 days' },
      { role: 'STUDIO', text: 'Who is told?', dimension: 'rules' },
      { role: 'USER', text: 'The owner', detail: null },
    ], 'Yes');
    expect(said).toContain('Studio [rules]: A $15,000 request. One director is away. Should it wait?');
    expect(said).toContain('Person: It waits (The manager gets a reminder after 3 days)');
    expect(said).toContain('Studio [rules]: Who is told?\nPerson: The owner\n');
  });

  test('the latest answer reads as its words with its second line, from answerDetail, and as its words alone without one', () => {
    expect(context([], 'Yes', 'It waits')).toContain('<latest_answer>\nYes (It waits)\n</latest_answer>');
    expect(context([], 'Yes')).toContain('<latest_answer>\nYes\n</latest_answer>');
  });

  test('its prompt says one question per turn and the limits the tools hold', () => {
    const text = builder(prompt);
    const L = ASK_LIMITS;
    expect(text).toContain('One question per turn.');
    // the label's and the note's limits both read "8 words", so each is asked for with the thing it limits
    for (const phrase of [`up to ${L.leadLines} short lines`, `each at most ${L.leadWords} words`, `one sentence of at most ${L.questionWords} words`, `${2} to ${L.suggestionsMax} answers`, `\`label\` of at most ${L.labelWords} words`, `at most ${L.detailWords} words`, `\`note\`: at most ${L.noteWords} words and ${NOTE_MAX} characters`]) expect(text).toContain(phrase);
    expect(text).not.toContain('at most two sentences');
  });
});

describe('a picked suggestion', () => {
  const picked = { option: 1, applied: [{ path: 'rules.-', value: { text: 'A', kind: 'validation' } }] };
  test.each([
    ['the app interviewer', () => appContext(emptyBrief(), 1, [], 'A late fee', picked)],
    ['the website interviewer', () => siteContext(emptySiteBrief(), 1, [], 'Locals', picked)],
  ])('%s is told its effect is in the brief already, and to record only what more it implies', (_, text) => {
    const said = text();
    expect(said).toContain('<picked option="2">The person picked this suggestion; its effect is already in the brief (');
    expect(said).toContain('record only what it implies beyond that.</picked>');
    expect(said).toContain('then call ask with the next question, then preview_answers.');
  });
  test.each([
    ['the app interviewer', () => appContext(emptyBrief(), 1, [], 'A late fee')],
    ['the website interviewer', () => siteContext(emptySiteBrief(), 1, [], 'Locals')],
  ])('%s is told nothing of a pick when there was none', (_, text) => {
    expect(text()).not.toContain('<picked');
  });
});

/**
 * An interviewer holds what it will ask, and sometimes the very question it then asks (the real run did, in other words): the map draws the
 * asked question itself, so the held twin (same label, same subject) is taken out when it is asked, and the model is told so it can hold another.
 */
describe.each([
  ['the app interviewer', 'records', (held: unknown[]) => ({ ...emptyBrief(), openQuestions: held }), (o: ToolsIn) => appTools(o) as unknown as Tools],
  ['the website interviewer', 'pages', (held: unknown[]) => ({ ...emptySiteBrief(), openQuestions: held }), (o: ToolsIn) => siteTools(o) as unknown as Tools],
] as const)('%s’s ask and the questions it holds', (_, dimension, withHeld, make) => {
  const held = [
    { text: 'Should bakers be assigned specific jobs, or pick up any job?', label: 'Assigned or first come?', about: 'page:todaysChecklist' },
    { text: 'Who hears about late jobs?', label: 'Who hears?', about: 'role:owner' },
  ];
  const setup = () => {
    const events: Record<string, unknown>[] = [];
    const tools = make({ brief: withHeld(held) as never, transcript: [], out: (e) => { events.push(e); }, log: () => {} });
    const left = () => (tools as unknown as { brief: { openQuestions: unknown[] } }).brief.openQuestions;
    return { tools, events, left };
  };

  test('a held question with the asked one’s label and subject is removed by its words before the question is sent, and the model is told; another stays', async () => {
    const { tools, events, left } = setup();
    const r = await call(tools.ask, { question: 'Do bakers each get their own named jobs, or does any baker pick up the next one?', dimension, suggestions: opts('A', 'B'), label: 'Assigned or first come?', about: 'page:todaysChecklist' });
    expect(events.map((e) => e.type)).toEqual(['brief.patch', 'ask']);
    expect(events[0]).toEqual({ type: 'brief.patch', op: 'remove', path: 'openQuestions', match: held[0].text });
    expect(left()).toEqual([held[1]]);
    expect(tools.recorded).toBe(1);
    expect(say(r)).toContain(`Took “${held[0].text}” out of openQuestions: you are asking it now.`);
    expect(say(r)).toContain('call preview_answers');
  });

  test('the same label about something else, or another label about the same thing, is a different question and stays, and the model is told nothing', async () => {
    for (const asked of [{ label: 'Assigned or first come?', about: 'page:ownerDashboard' }, { label: 'Who gets which job?', about: 'page:todaysChecklist' }, {}]) {
      const { tools, events, left } = setup();
      const r = await call(tools.ask, { question: 'Which?', dimension, suggestions: opts('A'), ...asked });
      expect(events.map((e) => e.type)).toEqual(['ask']);
      expect(left()).toEqual(held);
      expect(say(r)).not.toContain('Took');
    }
  });
});

test('the app prompt says the question asked now is not held', () => {
  expect(builder('prompt/interviewer.md')).toContain(ASKED_NOW);
});

/**
 * The app interviewer wraps up only for a brief that can be approved (the real run's first app interview offered "Review the brief" at coverage 83, under the
 * line of 85, and said it was ready). The page never shows the chip; the closing line is the model's, so the tool holds it to `briefReady`.
 */
describe('the app interviewer’s closing line', () => {
  const below = () => { const b = structuredClone(BRIEFS.tidemark); b.rules = []; return b; };   // coverage 83: the real run's
  const ready = () => structuredClone(BRIEFS.tidemark);                                          // coverage 93
  const wrap = { question: 'Tidemark will track jobs and invoices. Is anything missing, or is it ready to review and approve?', dimension: 'purpose' as const, suggestions: opts('Review the brief', 'Add a photo option') };
  const setup = (brief = below()) => {
    const events: Record<string, unknown>[] = [];
    return { events, tools: appTools({ brief, transcript: [], out: (e) => { events.push(e); }, log: () => undefined }) as unknown as Tools };
  };

  test('the fixtures stand where they are meant to: 83 is below the line and not ready, 93 is ready', () => {
    expect([coverage(below()).total, briefReady(below())]).toEqual([83, false]);
    expect(coverage(below()).total).toBeLessThan(APPROVE_AT);
    expect(briefReady(ready())).toBe(true);
  });

  test('below the line a wrap-up is sent back with why and what to ask about, and nothing is shown to the person', async () => {
    const { tools, events } = setup();
    const r = await call(tools.ask, wrap);
    expect(r.isError).toBe(true);
    expect(say(r)).toContain('The brief is not ready to review yet: coverage is 83% and it needs 85%.');
    expect(say(r)).toContain('Do not wrap up, say it is ready, or offer "Review the brief".');
    expect(say(r)).toMatch(/Ask about \w+ \(.+\) instead, then call ask again\./);
    expect(events).toEqual([]);
    expect(tools.asked).toBe(false);
  });

  test('the chip alone and the words alone are each a wrap-up; a plain question is not', async () => {
    for (const w of [{ ...wrap, question: 'What time do you open?' }, { ...wrap, suggestions: opts('Add a photo option') }]) {
      const { tools } = setup();
      expect((await call(tools.ask, w)).isError).toBe(true);
    }
    const { tools, events } = setup();
    const plain = await call(tools.ask, { question: 'What time do you open?', dimension: 'rules', suggestions: opts('7am', '8am') });
    expect(plain.isError).toBeUndefined();
    expect(events).toEqual([expect.objectContaining({ type: 'ask', suggestions: ['7am', '8am'] })]);
  });

  test('a model that keeps wrapping up is sent back twice, then the question goes through without the chip so the turn always ends', async () => {
    const { tools, events } = setup();
    expect((await call(tools.ask, wrap)).isError).toBe(true);
    expect((await call(tools.ask, wrap)).isError).toBe(true);
    const third = await call(tools.ask, wrap);
    expect(third.isError).toBeUndefined();
    expect(events).toEqual([expect.objectContaining({ type: 'ask', suggestions: ['Add a photo option'] })]);
  });

  test('with the chip left out of what is shown, each preview still lands on the answer the model meant (its indexes are its own list)', async () => {
    const { tools, events } = setup();
    const withAnswers = { ...wrap, suggestions: opts('Review the brief', 'Answer A', 'Answer B') };
    expect((await call(tools.ask, withAnswers)).isError).toBe(true);
    expect((await call(tools.ask, withAnswers)).isError).toBe(true);
    expect((await call(tools.ask, withAnswers)).isError).toBeUndefined();
    const rule = (text: string) => ({ path: 'rules.-', value_json: JSON.stringify({ text, kind: 'validation' }) });
    await call(tools.previewAnswers, { effects: [{ suggestion: 1, patches: [rule('A rule')] }, { suggestion: 2, patches: [rule('B rule')] }] });
    expect(events.find((e) => e.type === 'ask')?.suggestions).toEqual(['Answer A', 'Answer B']);
    expect(events.find((e) => e.type === 'effects')?.effects).toEqual([
      [{ path: 'rules.-', value: { text: 'A rule', kind: 'validation' } }],
      [{ path: 'rules.-', value: { text: 'B rule', kind: 'validation' } }],
    ]);
  });

  test('a preview of the chip itself is dropped, not moved onto an answer', async () => {
    const { tools, events } = setup();
    const withAnswers = { ...wrap, suggestions: opts('Review the brief', 'Answer A') };
    for (let i = 0; i < 3; i++) await call(tools.ask, withAnswers);
    await call(tools.previewAnswers, { effects: [{ suggestion: 0, patches: [{ path: 'rules.-', value_json: JSON.stringify({ text: 'x', kind: 'validation' }) }] }] });
    expect(events.find((e) => e.type === 'effects')?.effects).toEqual([null]);
  });

  test('a brief that can be approved wraps up as before, with the chip', async () => {
    const { tools, events } = setup(ready());
    const r = await call(tools.ask, wrap);
    expect(r.isError).toBeUndefined();
    expect(events).toEqual([expect.objectContaining({ type: 'ask', suggestions: ['Review the brief', 'Add a photo option'] })]);
  });

  test('what the model reads says so: below the line the progress says the brief is not ready; its prompt says only a ready brief wraps up', () => {
    const said = appContext(below(), 1, [], 'Any baker');
    expect(said).toContain('the brief is NOT ready to review yet (coverage 83% of the 85% it needs), so keep asking and do not wrap up, whatever the target is');
    expect(appContext(ready(), 1, [], 'Any baker')).not.toContain('NOT ready');
    const text = builder('prompt/interviewer.md');
    expect(text).toContain('Wrap up only when `<progress>` says "none left: the brief is ready to review"');
    expect(text).toContain('Reaching the depth target does not make a brief ready.');
    expect(text).not.toContain('When the depth target is reached (or the brief is complete)');
  });
});

/** A held question for a missing fact names the brief path of its answer (`fact`); a write to it settles the question (shared/test/settled-questions.test.ts). Both interviewers say so. */
describe.each([
  ['the app interviewer', 'prompt/interviewer.md', '`app.currency`'],
  ['the website interviewer', 'prompt/site/interviewer.md', '`contact.email`'],
])('%s and a held fact', (_, prompt, example) => {
  test('its prompt says to give `fact` for a path left empty, that the question leaves by itself, and never to write a guess there', () => {
    const text = builder(prompt);
    expect(text).toContain('A question for a missing fact also has `fact`');
    expect(text).toContain(example);
    expect(text).toContain('the question and its note leave the map by themselves');
    expect(text).toContain('never write a guess');
  });

  test('its prompt takes a question out only when it has no `fact`, and never tells the model to remove one that has', () => {
    const text = builder(prompt);
    expect(text).not.toContain('remove it once settled');
    expect(text).toContain('Take one with no `fact` out, once it is settled, with a patch whose op is "remove" and whose match is its text; one with a `fact` leaves by itself, so never remove it.');
  });
});

describe.each([['src/interviewer.ts'], ['src/site/interviewer.ts']])('an edit by %s', (source) => {
  test('says the question on the screen stays unanswered, and a held fact question the edit settles leaves by itself', () => {
    const text = builder(source);
    expect(text).not.toContain('the open question stays open');
    expect(text).toContain('the question on the screen stays unanswered. A held question for a fact leaves the map by itself when your edit writes its path, so never remove it.');
  });
});
