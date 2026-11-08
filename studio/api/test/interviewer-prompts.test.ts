import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { context as appContext, interviewTools as appTools } from '../../builder/src/interviewer';
import { context as siteContext, interviewTools as siteTools } from '../../builder/src/site/interviewer';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';
import { emptyBrief, emptySiteBrief } from '../src/studio/shared';

type ToolsIn = Parameters<typeof appTools>[0];

/**
 * What the two interviewers are told about open questions (item 6): the Claude run itself cannot be run here, so these read what it is
 * given. The brief's `openQuestions` are `{ text, label, about }`, the model records what stays undecided there (an edit too, in place of
 * guessing), and its `ask` carries a label and what the question is about. The app's and the website's say it the same way.
 */
const builder = (...p: string[]) => readFileSync(path.resolve(import.meta.dir, '../../builder', ...p), 'utf8');
const INSTRUCTION = 'When something stays undecided that you’ll ask later, add it to openQuestions (label for the map, about what) and remove it once settled; ask them before wrapping up.';
const ASKED_NOW = 'The question you ask this turn is already on the map: hold in openQuestions only what you will ask on a later turn.';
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
    expect(text).toContain("allowedTools: edit ? ['mcp__studio__update_brief'] : ['mcp__studio__update_brief', 'mcp__studio__ask', 'mcp__studio__preview_answers']");
    expect(text).toContain('Use only update_brief: there is no ask and no preview_answers this turn.');
  });
});

/** The handlers, called as the model would: the same checks for both interviewers. */
type Tools = { updateBrief: { handler: (a: never, x: unknown) => Promise<Reply> }; ask: { handler: (a: never, x: unknown) => Promise<Reply> }; previewAnswers: { handler: (a: never, x: unknown) => Promise<Reply> }; asked: boolean; recorded: number };
type Reply = { content: { text: string }[]; isError?: boolean };
const say = (r: Reply) => r.content[0].text;
const call = <A,>(t: { handler: (a: never, x: unknown) => Promise<Reply> }, args: A) => t.handler(args as never, {});

describe.each([
  ['the app interviewer', 'rules', () => emptyBrief(), (o: ToolsIn) => appTools(o) as unknown as Tools, { path: 'rules.-', value_json: JSON.stringify({ text: 'No double bookings', kind: 'validation' }) }],
  ['the website interviewer', 'pages', () => emptySiteBrief(), (o: ToolsIn) => siteTools(o) as unknown as Tools, { path: 'site.audience', value_json: '"Locals"' }],
] as const)('the tools of %s', (_, dimension, brief, make, patch) => {
  const setup = (transcript: ToolsIn['transcript'] = []) => {
    const events: Record<string, unknown>[] = [], logs: string[] = [];
    const tools = make({ brief: brief() as never, transcript, out: (e) => { events.push(e); }, log: (m) => { logs.push(m); } });
    return { tools, events, logs, ask: () => call(tools.ask, { question: 'Which one?', dimension, suggestions: ['A', 'B', 'C'] }) };
  };
  const effect = (suggestion: number, p = patch) => ({ suggestion, patches: [p] });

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

  test('a depth the person chose cannot be changed by a preview: the suggestion is dropped, with that reason', async () => {
    const locked = brief() as { context: { depth: string; depthLocked: boolean } };
    locked.context.depth = 'quick';
    locked.context.depthLocked = true;
    const events: Record<string, unknown>[] = [], logs: string[] = [];
    const tools = make({ brief: locked as never, transcript: [], out: (e) => { events.push(e); }, log: (m) => { logs.push(m); } });
    await call(tools.ask, { question: 'Which one?', dimension, suggestions: ['A'] });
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
  const wrap = { question: 'Home, Coffees, Wholesale and Visit are planned. The brief is ready to review.', dimension: 'pages', suggestions: ['Anything'] };

  test('a finished interview asks nothing: a question is sent back once, then the closing line offers only "Review the brief", and there is nothing to preview', async () => {
    const { tools, events } = setup();
    const sentBack = await call(tools.ask, { ...wrap, question: 'Anything else?' });
    expect(sentBack.isError).toBe(true);
    expect(say(sentBack)).toContain('The interview is finished, so don\'t ask anything.');
    expect(events).toEqual([]);
    const closing = await call(tools.ask, wrap);
    expect(say(closing)).toBe('ok — the turn is over; stop here.');   // not "call preview_answers"
    expect(events).toEqual([{ type: 'ask', question: wrap.question, dimension: 'pages', suggestions: ['Review the brief'] }]);
    expect(tools.previewed).toBe(true);
    const preview = await call(tools.previewAnswers, { effects: [{ suggestion: 0, patches: [{ path: 'site.audience', value_json: '"x"' }] }] });
    expect(preview.isError).toBe(true);
    expect(events).toHaveLength(1);   // no effects event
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
    const r = await call(tools.ask, { question: 'Do bakers each get their own named jobs, or does any baker pick up the next one?', dimension, suggestions: ['A', 'B'], label: 'Assigned or first come?', about: 'page:todaysChecklist' });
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
      const r = await call(tools.ask, { question: 'Which?', dimension, suggestions: ['A'], ...asked });
      expect(events.map((e) => e.type)).toEqual(['ask']);
      expect(left()).toEqual(held);
      expect(say(r)).not.toContain('Took');
    }
  });
});

test('the app prompt says the question asked now is not held', () => {
  expect(builder('prompt/interviewer.md')).toContain(ASKED_NOW);
});
