import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { asksSignIn, context as appContext, finishGaps, interviewTools as appTools, nextInFilm, rawOneLiner, readPlanInput, saysSignIn, signInWords, skeletonLeft, skeletonOff, type PlanRead } from '../../builder/src/interviewer';
import { compileBrief } from '../../builder/src/skeleton-check';
import { harbourSkeleton } from '../../builder/test/skeleton-fixture';
import { compileSkeleton } from '../../web/src/lib/studio/skeleton';
import { context as siteContext, interviewTools as siteTools } from '../../builder/src/site/interviewer';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';
import { askedOf } from '../src/studio/interview-ask';
import { APPROVE_AT, ASK_KINDS, ASK_LIMITS, BATCH_KINDS, CONTROL_LIMITS, NOTE_MAX, applyPatch, batchQuestionSchema, briefReady, briefSchema, checkSkeleton, compileSchema, compileWorkflows, controlFault, coverage, emptyBrief, emptySiteBrief, lint, overLimit, type AskKind, type BatchQuestion, type Brief } from '../src/studio/shared';

type ToolsIn = Parameters<typeof siteTools>[0];
type AppIn = Parameters<typeof appTools>[0];

/**
 * What the two interviewers are told about open questions (item 6): the Claude run itself cannot be run here, so these read what it is
 * given. The brief's `openQuestions` are `{ text, label, about }`, and the model records what stays undecided there (a change too, in place of
 * guessing). The website asks one question a turn, whose `ask` carries a label and what the question is about; the app, in plan mode, decides
 * what is not worth a question and holds it for the person to settle by asking for a change.
 */
const builder = (...p: string[]) => readFileSync(path.resolve(import.meta.dir, '../../builder', ...p), 'utf8');
const INSTRUCTION = 'When something stays undecided and is not worth a question, decide it and add it to openQuestions (label for the map, about what): the person can settle it later by asking for a change.';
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

  test('its transcript keeps what a question of Studio’s offered, or `told` would never see it (the input schema strips what it does not name)', () => {
    expect(builder(source)).toContain('suggestions: z.array(z.string()).nullish(), details: z.array(z.string().nullable()).nullish(), control: z.unknown().optional()');
  });
});

describe('the website interviewer’s ask', () => {
  test('its ask tool takes a label and what the question is about, both optional, and prints them with the question', () => {
    const text = builder('src/site/interviewer.ts');
    expect(text).toContain('label: z.string().nullish(), about: z.string().nullish()');
    expect(text).toMatch(/out\(\{ type: 'ask', question: question\.trim\(\), lead, dimension, suggestions: [^}]*details: [^}]*label: label \?\? '', about: about \?\? '', \.\.\.\(sent \? \{ control: sent \} : \{\}\), \.\.\.\(focused \? \{ focus: focused \} : \{\}\) \}\)/);
  });

  test('its ask tool takes a control and a focus, both loose or optional: a control of the wrong shape must reach the handler, not fail the schema that refuses a whole reply', () => {
    const text = builder('src/site/interviewer.ts');
    expect(text).toContain('control: z.unknown().optional(), focus: z.string().nullish()');
    expect(text).not.toMatch(/control: z\.(object|union|discriminatedUnion)/);
  });
});

test('the app interviewer’s round takes its control loose too, and every piece the model may leave out as null: a reply is never refused whole for a tab, a control or a pick', () => {
  const text = builder('src/interviewer.ts');
  expect(text).toContain('control: z.unknown().optional(),');
  expect(text).toContain('id: z.string().nullish(),\n  header: z.string().nullish(),');
  expect(text).not.toMatch(/control: z\.(object|union|discriminatedUnion)/);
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
 * What the model is shown of the controls (the tool descriptions and the prompts) is held to the rules the tools enforce: a model copies an example, so an example that
 * breaks a rule sends the model back, and a second copy turns the question into another kind. Every JSON control example in all four texts is read with `controlFault`.
 * The app's round has no `words` (every tab of its card has an Other box), so its texts show the other five kinds.
 */
const controlExamples = (text: string) => [...text.matchAll(/\{\s*"kind"\s*:/g)].map((m) => {
  let depth = 0, end = -1;
  for (let i = m.index!; i < text.length && end < 0; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) end = i;
  }
  return JSON.parse(text.slice(m.index!, end + 1)) as Record<string, unknown>;   // a broken example fails here
});
/** A list of answers as long as the example needs: the kind's own least, or enough for its `on` and `at`. */
const answersFor = (c: Record<string, unknown>) => {
  const need = c.kind === 'choice' ? 3 : c.kind === 'confirm' ? 2 : c.kind === 'multi' ? Math.max(2, ...(c.on as number[]).map((i) => i + 1)) : c.kind === 'scale' ? Math.max(3, (c.at as number) + 1) : 0;
  return Array.from({ length: need }, (_, i) => `Answer ${i + 1}`);
};
const askText = () => siteTools({ brief: emptySiteBrief(), transcript: [], out: () => undefined, log: () => undefined }).ask.description;
const askBatchText = () => appTools({ brief: emptyBrief(), out: () => undefined, log: () => undefined }).askBatch.description;

describe.each([
  ['the app interviewer’s ask_batch description', askBatchText, BATCH_KINDS],
  ['the website interviewer’s ask description', askText, ASK_KINDS],
  ['the app prompt', () => builder('prompt/interviewer.md'), BATCH_KINDS],
  ['the website prompt', () => builder('prompt/site/interviewer.md'), ASK_KINDS],
] as const)('every control example in %s', (_, text, kinds) => {
  test('keeps the rules of its own kind: each is a control, with answers to fit it', () => {
    const found = controlExamples(text());
    expect(new Set(found.map((c) => c.kind))).toEqual(new Set(kinds));   // every kind it may use is shown, so the check has something to read
    for (const c of found) expect(controlFault(c, answersFor(c)), JSON.stringify(c)).toBeNull();
  });

  test('has marks of at most the words a mark may have, whether inside a number or beside it', () => {
    const marks = [...text().matchAll(/\{\s*"at"\s*:\s*(\d+)\s*,\s*"label"\s*:\s*"([^"]*)"\s*\}/g)];
    expect(marks.length).toBeGreaterThan(0);
    for (const [, at, label] of marks) {
      expect(controlFault({ kind: 'number', min: 0, max: 200, step: 1, value: 0, unit: 'units', marks: [{ at: Number(at), label }] }, []), label).toBeNull();
      expect(label.split(/\s+/).length).toBeLessThanOrEqual(CONTROL_LIMITS.markWords);
    }
  });
});

describe.each([
  ['the app prompt', 'prompt/interviewer.md', ['number', 'confirm', 'multi', 'scale', 'choice'] as AskKind[]],
  ['the website prompt', 'prompt/site/interviewer.md', ['number', 'confirm', 'multi', 'scale', 'words', 'choice'] as AskKind[]],
])('%s teaches how to choose the control', (_, prompt, kinds) => {
  const section = () => builder(prompt).split('\n## ').find((x) => x.startsWith('Choose the control'))!;

  test('it checks its kinds in an order, the first match winning, before any answer is written', () => {
    const text = section();
    expect(text).toContain('Decide it before you write the answers, in this order; the first that matches wins:');
    const order = kinds.map((k, i) => new RegExp(`^${i + 1}\\. .*\`${k}\``, 'm'));
    const at = order.map((re) => text.search(re));
    expect(at.every((n) => n >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  test('it checks the lazy choice with the four plain sentences, and a choice is right only when none holds', () => {
    const text = section();
    for (const sentence of ['Answers that differ only by an amount are a `number`.', 'Answers that could all be true together are a `multi`.', 'Answers that run from less to more are a `scale`.', 'Answers that are "Yes…" and "No…" are a `confirm`.', 'A `choice` is right only when none of these is true.']) expect(text).toContain(sentence);
  });

  test('it shows each kind as a whole question with its answers, and says it is no quota', () => {
    const text = section();
    for (const kind of kinds) expect(text).toMatch(new RegExp(`^- \`\\{"kind":"${kind}"[^\\n]*"[^\\n]*\\?"`, 'm'));   // the example, then a question in quotes
    expect(text).toContain('three `choice` questions in a row is a sign to look again at the next question\'s shape');
    expect(text).toContain('It is not a quota: a question takes the control that fits it.');
  });
});

test('the app prompt says a round has no `words`: every tab has an Other box', () => {
  const section = builder('prompt/interviewer.md').split('\n## ').find((x) => x.startsWith('Choose the control'))!;
  expect(section).toContain('There is no `words` control in a round: every tab has an Other box for the person\'s own words.');
  expect(section).not.toContain('{"kind":"words"}');
});

test('the app prompt names beside each kind of question the control it usually takes', () => {
  const text = builder('prompt/interviewer.md');
  const list = text.slice(text.indexOf('- Vary the kind of question'), text.indexOf('- Order the questions'));
  for (const line of ['confirm a proposal, `confirm`', 'choose between real options, `choice`', 'propose several things, `multi`', 'how firm or how often, `scale`', 'quantify, `number`']) expect(list).toContain(line);
});

test('the website prompt gives one rule for a fact and one for a proposal, and every line agrees: a fact is `words` with one answer to start from, a proposal of several things is a `multi`', () => {
  const text = builder('prompt/site/interviewer.md');
  expect(text).not.toContain('a proposal in the lead');
  expect(text).not.toContain('are a choice too');
  expect(text).not.toContain('"Skip it"');
  expect(text).toContain('it is a `words` question and its one answer to start from is "I\'ll add it in review"');
  expect(text).toContain('A fact only the person has is always `words`.');
  expect(text).toContain('a proposal to react to (the pages as a `multi`, each on)');
  expect(text.split('\n').find((l) => l.startsWith('- `{"kind":"choice"}`'))).not.toContain('fact');   // a choice has 2 to 4 answers: a fact is never one
  for (const prompt of [text, builder('prompt/interviewer.md')]) expect(prompt).not.toMatch(/proposal[^.\n]* in the lead/);
});

/**
 * Answer previews (item 5), the website's: the interviewer writes each suggestion's effect right after its question, in one `preview_answers` call, and the
 * Brief is closed once `ask` has been called; an edit has neither tool. The app in plan mode has no previews: it asks at most one round, with ask_batch, and
 * its tools go by the run's mode. The prompts are read as text; the tools' handlers are called.
 */
describe('the website interviewer previews its answers', () => {
  test('its prompt’s last step is preview_answers, with exactly the patches it would make, skipping what it cannot predict', () => {
    const text = builder('prompt/site/interviewer.md');
    expect(text).toContain('3. After a successful ask, call preview_answers once.');
    expect(text).toContain('exactly the update_brief patches you would make if the person sent that suggestion as written');
    expect(text).toContain('skip a suggestion you can’t predict');
    expect(text).toContain('update_brief is closed once ask has been called.');
    expect(text).not.toContain('Nothing after a successful ask.');
  });

  test('a turn’s model gets preview_answers beside the other two, and an edit’s gets update_brief alone', () => {
    const text = builder('src/site/interviewer.ts');
    expect(text).toContain('tools: edit ? [tools.updateBrief] : [tools.updateBrief, tools.ask, tools.previewAnswers]');
    // Claude Code is allowed exactly the tools it is given (engine.ts), so an edit's one tool is the only one it may call.
    expect(builder('src/engine.ts')).toContain('allowedTools: r.tools.map((t) => `mcp__studio__${t.name}`)');
    expect(text).toContain('Use only update_brief: there is no ask and no preview_answers this turn.');
  });
});

describe('the app interviewer’s tools by mode', () => {
  test('an open run and round 1’s answers get update_brief, ask_batch and finish; the last round’s answers update_brief and finish (no third round); a change update_brief alone', () => {
    const text = builder('src/interviewer.ts');
    expect(text).toContain("tools: input.mode === 'open' || round < MAX_ROUNDS ? [tools.updateBrief, tools.askBatch, tools.finish] : [tools.updateBrief, tools.finish],");
    expect(text).toContain('maxTurns: 20,');
    expect(text).toContain('tools: [tools.updateBrief],\n    maxTurns: 6,');
    expect(builder('src/engine.ts')).toContain('allowedTools: r.tools.map((t) => `mcp__studio__${t.name}`)');
    expect(text).toContain('Use only update_brief: there is no ask_batch and no finish this run.');
    for (const old of ['preview_answers', 'previewAnswers', 'wrapsUp', 'Review the brief']) expect(text).not.toContain(old);
  });

  test('and its handlers hold to it: the last round’s ask_batch is refused (there is no third round), a change’s finish too, and nothing is printed; round 1’s answers may ask a follow-up', async () => {
    const events: Record<string, unknown>[] = [];
    const answers = appTools({ brief: ready(), mode: 'answers', round: 2, description: REQUEST, out: (e) => { events.push(e); }, log: () => undefined });
    const r = await call(answers.askBatch, { questions: [choiceQ] });
    expect([r.isError, say(r)]).toEqual([true, 'This was the last round: decide what is still open yourself, then call finish.']);
    const first: Record<string, unknown>[] = [];
    const followUp = appTools({ brief: ready(), mode: 'answers', round: 1, asked: card(multiQ), description: REQUEST, out: (e) => { first.push(e); }, log: () => undefined });
    expect((await call(followUp.askBatch, { questions: [choiceQ] })).isError).toBeUndefined();
    expect(first).toMatchObject([{ type: 'questions', batch: 2 }]);
    const change = appTools({ brief: ready(), mode: 'edit', out: (e) => { events.push(e); }, log: () => undefined });
    const f = await call(change.finish, { summary: 'x' });
    expect([f.isError, say(f)]).toEqual([true, 'This run is a change: record it with update_brief, then stop.']);
    expect(events).toEqual([]);
    // a change's update_brief reports no part of the film to write next: it records what it was asked
    expect(JSON.parse(say(await call(change.updateBrief, { patches: [rulePatch('Late arrivals wait')] }))).next).toBeUndefined();
  });
});

/** The handlers, called as the model would: the same checks for both interviewers. */
type Tools = { writing: (w: { path: string; name?: string }) => void; updateBrief: { handler: (a: never, x: unknown) => Promise<Reply> }; ask: { handler: (a: never, x: unknown) => Promise<Reply> }; previewAnswers: { handler: (a: never, x: unknown) => Promise<Reply> }; asked: boolean; previewed: boolean; recorded: number };
type Reply = { content: { text: string }[]; isError?: boolean };
const say = (r: Reply) => r.content[0].text;
/** Answers as `ask` takes them: a label each, no second line. */
const opts = (...labels: string[]) => labels.map((label) => ({ label }));
const call = <A,>(t: { handler: (a: never, x: unknown) => Promise<Reply> }, args: A) => t.handler(args as never, {});

describe.each([
  ['the website interviewer', 'pages', () => emptySiteBrief(), (o: ToolsIn) => siteTools(o) as unknown as Tools, { path: 'site.audience', value_json: '"Locals"' }, (n: number) => ({ path: 'content.faqs.-', value_json: JSON.stringify({ q: `Question ${n}?`, a: 'An answer.' }) }), { path: 'site.audience', value_json: '"Locals"' }],
] as const)('the tools of %s', (_, dimension, brief, make, patch, append, scalar) => {
  const setup = (transcript: ToolsIn['transcript'] = []) => {
    const events: Record<string, unknown>[] = [], logs: string[] = [];
    const tools = make({ brief: brief() as never, transcript, out: (e) => { events.push(e); }, log: (m) => { logs.push(m); } });
    return { tools, events, logs, ask: () => call(tools.ask, { question: 'Which one?', dimension, suggestions: opts('A', 'B', 'C') }) };
  };
  const effect = (suggestion: number, p: { path: string; value_json: string } = patch) => ({ suggestion, patches: [p] });
  const asks = (events: Record<string, unknown>[]) => events.filter((e) => e.type === 'ask');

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

  test('after a multi every answer needs a set, and each patch must stand alone: a call that misses one or sets a value is sent back once, and the second goes out as no effects', async () => {
    const { tools, events, logs } = setup();
    await call(tools.ask, { question: 'Which?', dimension, suggestions: opts('A', 'B', 'C'), control: { kind: 'multi', on: [0] } });
    const missing = await call(tools.previewAnswers, { effects: [effect(0, append(0)), effect(2, append(2))] });
    expect(missing.isError).toBe(true);
    expect(say(missing)).toContain('Not yet right: suggestion 1');
    expect(events.filter((e) => e.type === 'effects')).toEqual([]);
    expect(tools.previewed).toBe(false);   // not over: the model may send them again
    const sets = await call(tools.previewAnswers, { effects: [effect(0, append(0)), effect(1, scalar), effect(2, append(2))] });
    expect(sets.isError).toBeUndefined();   // a turn always ends
    expect(events.filter((e) => e.type === 'effects')).toEqual([{ type: 'effects', effects: [] }]);
    expect(tools.previewed).toBe(true);
    expect(logs.at(-1)).toBe('preview: a multi whose previews do not all stand alone (suggestions 1): none kept');
    expect(say(await call(tools.previewAnswers, { effects: [] }))).toBe('The previews are already sent; stop here.');
  });

  test('a multi whose answers all stand alone is previewed whole at once, each in the place of its kept answer', async () => {
    const { tools, events } = setup();
    await call(tools.ask, { question: 'Which?', dimension, suggestions: opts('  ', 'A', 'B'), control: { kind: 'multi', on: [1, 2] } });
    const r = await call(tools.previewAnswers, { effects: [effect(1, append(1)), effect(2, append(2))] });
    expect(r.isError).toBeUndefined();
    const shown = events.find((e) => e.type === 'effects')!.effects as unknown[][];
    expect(shown).toHaveLength(2);
    expect(shown.map((set) => set.length)).toEqual([1, 1]);
  });

  test('a number and a words question with no answers end with ask: nothing to preview, so the turn is over and a preview is refused', async () => {
    const number = { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' };
    for (const control of [number, undefined]) {
      const { tools, events } = setup();
      const r = await call(tools.ask, { question: 'How long?', dimension, suggestions: [], ...(control ? { control } : {}) });
      expect(say(r)).toBe('ok — the turn is over; stop here.');
      expect(asks(events)[0]).toMatchObject({ suggestions: [], details: [], control: control ?? { kind: 'words' } });
      expect(tools.previewed).toBe(true);
      expect(say(await call(tools.previewAnswers, { effects: [] }))).toBe('The previews are already sent; stop here.');
      expect(events.filter((e) => e.type === 'effects')).toEqual([]);
    }
  });

  test('an ask after an update_brief that was refused outright is sent back once, with what to do; the next ask goes through', async () => {
    const { tools, events, ask } = setup();
    const refused = await call(tools.updateBrief, { patches: [{ path: patch.path, value_json: '{not json' }] });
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
    await call(redone.tools.updateBrief, { patches: [{ path: patch.path, value_json: '{not json' }] });
    expect((await call(redone.tools.updateBrief, { patches: [patch] })).isError).toBe(false);   // corrected
    expect((await redone.ask()).isError).toBeUndefined();

    const partly = setup();
    await call(partly.tools.updateBrief, { patches: [{ path: patch.path, value_json: '{not json' }, patch] });   // one refused, one applied: not refused outright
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
 * A brief change may carry a short note: both interviewers print it on the first patch of the call, and leave out one over its limits. The same limits are in
 * both prompts.
 */
const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ');

describe.each([
  ['the app interviewer', () => appTools({ brief: emptyBrief(), out: () => undefined, log: () => undefined }), (o: { out: (e: Record<string, unknown>) => void }) => appTools({ brief: emptyBrief(), out: o.out, log: () => undefined }) as unknown as Tools, [{ path: 'rules.-', value_json: JSON.stringify({ text: 'No double bookings', kind: 'validation' }) }, { path: 'rules.-', value_json: JSON.stringify({ text: 'No late bookings', kind: 'validation' }) }]],
  ['the website interviewer', () => siteTools({ brief: emptySiteBrief(), transcript: [], out: () => undefined, log: () => undefined }), (o: { out: (e: Record<string, unknown>) => void }) => siteTools({ brief: emptySiteBrief(), transcript: [], out: o.out, log: () => undefined }) as unknown as Tools, [{ path: 'site.audience', value_json: '"Locals"' }, { path: 'site.name', value_json: '"Marrow"' }]],
] as const)('the notes of %s', (_, plain, make, patches) => {
  const setup = () => {
    const events: Record<string, unknown>[] = [];
    return { events, tools: make({ out: (e) => { events.push(e); } }) };
  };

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

  test('update_brief tells the model the note’s words and characters', () => {
    expect((plain().updateBrief as unknown as { description: string }).description).toContain(`at most ${ASK_LIMITS.noteWords} words and ${NOTE_MAX} characters`);
  });
});

/**
 * A question reaches the website's page in pieces (a lead, one question, answers with an optional second line). The tool holds the limits the page is built
 * for: a question over one is sent back once per turn, then the turn goes on. The same limits are in its prompt.
 */
describe.each([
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
    expect(say(first)).toBe('The question is 30 words; ask it in at most 14.');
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

  test('ask tells the model every limit', () => {
    const { tools } = setup();
    const asking = (tools.ask as unknown as { description: string }).description;
    const L = ASK_LIMITS;
    for (const n of [L.leadLines, L.leadWords, L.questionWords, L.suggestionsMax, L.labelWords, L.detailWords]) expect(asking).toContain(String(n));
  });

  /** The printed question, as `ask` prints it for a control: with it only when there is one. */
  const control = (events: Record<string, unknown>[]) => asks(events)[0]?.control;

  test('a multi may have 6 answers and keeps them whole, with the control that proposed some; a choice of 5 is still sent back', async () => {
    const { tools, events } = setup();
    const six = opts('A', 'B', 'C', 'D', 'E', 'F');
    const r = await call(tools.ask, { question: 'Which?', dimension, suggestions: six, control: { kind: 'multi', on: [5, 0] } });
    expect(r.isError).toBeUndefined();
    expect(asks(events)[0]).toMatchObject({ suggestions: ['A', 'B', 'C', 'D', 'E', 'F'], control: { kind: 'multi', on: [0, 5] } });   // the control as the page reads it: `on` sorted
    const other = setup();
    expect(say(await call(other.tools.ask, { question: 'Which?', dimension, suggestions: opts('A', 'B', 'C', 'D', 'E'), control: { kind: 'choice' } }))).toBe('There are 5 answers; give at most 4.');
  });

  test('`on` and `at` are the model’s own indexes: they are moved to the answers that were kept, never off by one', async () => {
    const dropped = opts('A', ' ', 'B', 'C');   // the second is blank and goes
    const one = setup();
    await call(one.tools.ask, { question: 'Which?', dimension, suggestions: dropped, control: { kind: 'multi', on: [0, 2] } });
    expect(asks(one.events)[0]).toMatchObject({ suggestions: ['A', 'B', 'C'], control: { kind: 'multi', on: [0, 1] } });
    const two = setup();
    await call(two.tools.ask, { question: 'Which?', dimension, suggestions: dropped, control: { kind: 'multi', on: [3, 1, 0] } });   // an entry whose answer was dropped goes
    expect(control(two.events)).toEqual({ kind: 'multi', on: [0, 2] });
    const three = setup();
    await call(three.tools.ask, { question: 'Which?', dimension, suggestions: dropped, control: { kind: 'scale', at: 3 } });
    expect(control(three.events)).toEqual({ kind: 'scale', at: 2 });
    const gone = setup();   // an `at` that was dropped is a fault, and a second time the scale rests on its middle stop
    const bad = { question: 'Which?', dimension, suggestions: dropped, control: { kind: 'scale', at: 1 } };
    const first = await call(gone.tools.ask, bad);
    expect(first.isError).toBe(true);
    expect(say(first)).toContain('`at` is a stop that was left out');
    await call(gone.tools.ask, bad);
    expect(asks(gone.events)).toHaveLength(1);
    expect(control(gone.events)).toEqual({ kind: 'scale', at: 1 });
    const stray = setup();   // an index that is not in the model's list at all is a fault (sent back), not a quiet drop
    expect(say(await call(stray.tools.ask, { question: 'Which?', dimension, suggestions: opts('A', 'B'), control: { kind: 'multi', on: [0, 7] } }))).toContain('`on` lists the answers you propose');
  });

  test('a control that breaks a rule is sent back once, naming it, and nothing is printed; the same call again goes through with the control repaired, keeping its kind where it can', async () => {
    const { tools, events } = setup();
    for (const [bad, repaired] of [[{ kind: 'scale', at: 9 }, { kind: 'scale', at: 1 }], [{ kind: 'dial' }, { kind: 'choice' }], ['multi', { kind: 'choice' }], [{ kind: 'multi', on: 'all' }, { kind: 'multi', on: [] }]] as const) {
      const t = setup();
      const call3 = { question: 'Which?', dimension, suggestions: opts('A', 'B', 'C'), control: bad };
      const first = await call(t.tools.ask, call3);
      expect(first.isError).toBe(true);
      expect(t.events).toEqual([]);
      expect(t.tools.asked).toBe(false);
      expect((await call(t.tools.ask, call3)).isError).toBeUndefined();
      expect(asks(t.events)).toEqual([{ type: 'ask', question: 'Which?', lead: [], dimension, suggestions: ['A', 'B', 'C'], details: [null, null, null], label: '', about: '', control: repaired }]);
      expect(controlFault(control(t.events), ['A', 'B', 'C'])).toBeNull();   // what is printed breaks no rule
    }
    const first = await call(tools.ask, { question: 'Which?', dimension, suggestions: opts('Yes', 'Decide for me'), control: { kind: 'confirm' } });   // 2 answers, but one is not an answer
    expect(say(first)).toContain('A confirm has no "Decide for me": your own proposal is what it would pick, so leave it out.');
    expect(events).toEqual([]);
  });

  test('a control sent twice with no answers left is `words`: the question still reaches the page and can be answered', async () => {
    const { tools, events } = setup();
    const bad = { question: 'How long?', dimension, suggestions: [], control: { kind: 'number', min: 90, max: 15, step: 5, value: 45, unit: 'minutes' } };
    expect((await call(tools.ask, bad)).isError).toBe(true);
    expect((await call(tools.ask, bad)).isError).toBeUndefined();
    expect(asks(events)).toEqual([{ type: 'ask', question: 'How long?', lead: [], dimension, suggestions: [], details: [], label: '', about: '', control: { kind: 'words' } }]);
  });

  test('a faulty control sent a second time keeps its kind and its answers: a multi of 6 with a stray `on` keeps its six and the `on` that are answers', async () => {
    const { tools, events } = setup();
    const bad = { question: 'Which?', dimension, suggestions: opts('A', 'B', 'C', 'D', 'E', 'F'), control: { kind: 'multi', on: [0, 9] } };
    await call(tools.ask, bad);
    expect(events).toEqual([]);
    await call(tools.ask, bad);
    expect(asks(events)[0]).toMatchObject({ suggestions: ['A', 'B', 'C', 'D', 'E', 'F'], control: { kind: 'multi', on: [0] } });
  });

  test('the answers are cut to what the kind takes: a number has none, a words has 3; and an absent control prints none, unless there are no answers', async () => {
    const number = setup();
    await call(number.tools.ask, { question: 'How long?', dimension, suggestions: opts('A', 'B'), control: { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' } });   // sent back for 2 answers
    expect(number.events).toEqual([]);
    await call(number.tools.ask, { question: 'How long?', dimension, suggestions: opts('A', 'B'), control: { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' } });
    expect(asks(number.events)[0]).toMatchObject({ suggestions: [], control: { kind: 'number', unit: 'minutes' } });
    const words = setup();
    await call(words.tools.ask, { question: 'Say more?', dimension, suggestions: opts('A', 'B', 'C'), control: { kind: 'words' } });
    expect(asks(words.events)[0]).toMatchObject({ suggestions: ['A', 'B', 'C'], control: { kind: 'words' } });
    const none = setup();
    await call(none.tools.ask, { question: 'Which?', dimension, suggestions: opts('A', 'B') });
    expect('control' in asks(none.events)[0]).toBe(false);
    expect('focus' in asks(none.events)[0]).toBe(false);
  });

  test('the focus is kept when it is 1 to 4 words that occur in the question, and is never sent back', async () => {
    for (const [focus, kept] of [['one', 'one'], [' Which one ', 'Which one'], ['two', undefined], ['', undefined], ['a b c d e', undefined]] as const) {
      const { tools, events } = setup();
      const r = await call(tools.ask, { question: 'Which one?', dimension, suggestions: opts('A', 'B'), focus });
      expect(r.isError).toBeUndefined();
      expect(asks(events)[0].focus).toBe(kept);
      expect('focus' in asks(events)[0]).toBe(kept !== undefined);
    }
  });

  test('a control sent as JSON text is read as the object it holds: its kind, its `on` and `at` moved to the kept answers, its numbers; a fault names the rule, not a missing kind', async () => {
    const six = opts('A', 'B', 'C', 'D', 'E', 'F');
    const one = setup();   // a multi of 6 read as a choice would be sent back for 6 answers
    expect((await call(one.tools.ask, { question: 'Which?', dimension, suggestions: six, control: '{"kind":"multi","on":[5,0]}' })).isError).toBeUndefined();
    expect(asks(one.events)[0]).toMatchObject({ suggestions: ['A', 'B', 'C', 'D', 'E', 'F'], control: { kind: 'multi', on: [0, 5] } });
    const two = setup();
    await call(two.tools.ask, { question: 'Which?', dimension, suggestions: opts('A', ' ', 'B', 'C'), control: '{"kind":"scale","at":3}' });
    expect(control(two.events)).toEqual({ kind: 'scale', at: 2 });
    const three = setup();
    await call(three.tools.ask, { question: 'How long?', dimension, suggestions: [], control: '{"kind":"number","min":15,"max":90,"step":5,"value":45,"unit":"minutes","marks":[{"at":30,"label":"Half hour"}]}' });
    expect(control(three.events)).toMatchObject({ kind: 'number', unit: 'minutes', marks: [{ at: 30, label: 'Half hour' }] });
    const four = setup();
    const first = await call(four.tools.ask, { question: 'Which?', dimension, suggestions: opts('A', 'B', 'C'), control: '{"kind":"scale","at":9}' });
    expect(say(first)).toContain('`at` is the index of the stop you would pick');
    expect(say(first)).not.toContain('kind is one of');
  });

  test('a control sent as text that is not JSON is sent back once, saying so, and the same call again goes through as a choice, the kind its answers allow', async () => {
    for (const bad of ['multi', '{"kind":"multi"', "{kind: 'choice'}"]) {
      const { tools, events } = setup();
      const call3 = { question: 'Which?', dimension, suggestions: opts('A', 'B', 'C'), control: bad };
      const first = await call(tools.ask, call3);
      expect(first.isError).toBe(true);
      expect(say(first)).toContain('not JSON');
      expect(events).toEqual([]);
      expect((await call(tools.ask, call3)).isError).toBeUndefined();
      expect(control(events)).toEqual({ kind: 'choice' });
    }
  });

  test('a `null` or text sub-field is read, not a fault: nothing is sent back, and the control keeps its kind and its values', async () => {
    const six = opts('A', 'B', 'C', 'D', 'E', 'F'), number = { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' };
    for (const [sent, answers, printed] of [
      [{ kind: 'multi', on: null }, six, { kind: 'multi', on: [] }],
      [{ kind: 'multi', on: '[0,2]' }, six, { kind: 'multi', on: [0, 2] }],
      [{ kind: 'scale', at: '1' }, opts('A', 'B', 'C'), { kind: 'scale', at: 1 }],
      [{ ...number, marks: null }, [], number],
      [{ ...number, min: '15', max: '90', step: '5', value: '45' }, [], number],
    ] as const) {
      const t = setup();
      const r = await call(t.tools.ask, { question: 'Which?', dimension, suggestions: answers, control: sent });
      expect(r.isError).toBeUndefined();
      expect(control(t.events)).toEqual(printed);
    }
  });

  test('a control that still breaks a rule after the send-back is repaired and what is printed breaks none: every kind, every repair', async () => {
    const number = { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' };
    const cases: [string, unknown, string[], unknown][] = [
      ['a multi with a stray `on`', { kind: 'multi', on: [1, 9, 1] }, ['A', 'B', 'C'], { kind: 'multi', on: [1] }],
      ['a scale with no `at`', { kind: 'scale' }, ['A', 'B', 'C', 'D', 'E'], { kind: 'scale', at: 2 }],
      ['a number with bad marks', { ...number, marks: [{ at: 500, label: 'Far' }] }, [], number],
      ['a number with a bad step', { ...number, step: 7 }, [], { kind: 'words' }],
      ['a scale with two answers', { kind: 'scale', at: 0 }, ['A', 'B'], { kind: 'choice' }],
      ['a multi with one answer', { kind: 'multi', on: [0] }, ['A'], { kind: 'words' }],
      ['a confirm with one answer', { kind: 'confirm' }, ['Yes'], { kind: 'words' }],
      ['a choice with one answer', { kind: 'choice' }, ['A'], { kind: 'words' }],
    ];
    for (const [what, sent, answers, printed] of cases) {
      const t = setup(), call3 = { question: 'Which?', dimension, suggestions: opts(...answers), control: sent };
      expect((await call(t.tools.ask, call3)).isError, what).toBe(true);
      expect((await call(t.tools.ask, call3)).isError, what).toBeUndefined();
      expect(control(t.events), what).toEqual(printed);
      expect(controlFault(control(t.events), asks(t.events)[0].suggestions), what).toBeNull();
    }
  });

  test('the ask tool asks for a control as an object, not as text', () => {
    const asking = (setup().tools.ask as unknown as { description: string }).description;
    expect(asking).toContain('an object with a `kind`');
    expect(asking).not.toContain('as JSON');
  });

  test('a "Decide for me" is one more on a choice and a words, as the control counts it: nothing is sent back, and it keeps its place, its second line and its preview', async () => {
    const decide = { label: 'Decide for me', detail: 'Studio picks one' };
    const choice = setup();
    const four = [{ label: 'A', detail: 'The first' }, { label: 'B' }, { label: 'C' }, { label: 'D' }, decide];
    const r = await call(choice.tools.ask, { question: 'Which?', dimension, suggestions: four, control: { kind: 'choice' } });
    expect(r.isError).toBeUndefined();
    expect(asks(choice.events)[0]).toMatchObject({ suggestions: ['A', 'B', 'C', 'D', 'Decide for me'], details: ['The first', null, null, null, 'Studio picks one'], control: { kind: 'choice' } });
    await call(choice.tools.previewAnswers, { effects: [{ suggestion: 4, patches: [patches[0]] }] });
    expect((choice.events.find((e) => e.type === 'effects')?.effects as unknown[])[4]).not.toBeNull();   // its preview is kept
    const words = setup();
    expect((await call(words.tools.ask, { question: 'Say more?', dimension, suggestions: [...opts('A', 'B', 'C'), decide], control: { kind: 'words' } })).isError).toBeUndefined();
    expect(asks(words.events)[0]).toMatchObject({ suggestions: ['A', 'B', 'C', 'Decide for me'], control: { kind: 'words' } });
    const over = setup();   // one answer too many is still sent back, saying what is kept
    expect(say(await call(over.tools.ask, { question: 'Which?', dimension, suggestions: [...opts('A', 'B', 'C', 'D', 'E'), decide], control: { kind: 'choice' } }))).toBe('There are 6 answers; give at most 4 and a "Decide for me".');
  });

  test('a confirm, a multi and a scale have no "Decide for me": sent back once, in words and not a count, and the second call prints the control without it', async () => {
    for (const [kind, answers, printed] of [[{ kind: 'confirm' }, ['Yes', 'Decide for me'], { kind: 'words' }], [{ kind: 'multi', on: [0] }, ['A', 'B', 'Decide for me'], { kind: 'multi', on: [0] }], [{ kind: 'scale', at: 0 }, ['A', 'B', 'C', 'Decide for me'], { kind: 'scale', at: 0 }]] as const) {
      const { tools, events } = setup();
      const bad = { question: 'Which?', dimension, suggestions: opts(...answers), control: kind };
      const first = await call(tools.ask, bad);
      expect(say(first)).toContain(`A ${kind.kind} has no "Decide for me": your own proposal is what it would pick, so leave it out.`);
      expect(events).toEqual([]);
      expect((await call(tools.ask, bad)).isError).toBeUndefined();
      expect(asks(events)[0]).toMatchObject({ suggestions: answers.slice(0, -1), control: printed });   // the answers the kind keeps
    }
  });

  test('"Decide for me" is always the last answer, wherever the model put it, and the answer it made room for is not the one cut', async () => {
    const decide = { label: 'Decide for me', detail: 'Studio picks one' };
    const words = setup();   // four starters and a "Decide for me" on a words: sent back once, then three starters and it
    const four = { question: 'Say more?', dimension, suggestions: [...opts('A', 'B', 'C', 'D'), decide], control: { kind: 'words' } };
    expect((await call(words.tools.ask, four)).isError).toBe(true);
    await call(words.tools.ask, four);
    expect(asks(words.events)[0]).toMatchObject({ suggestions: ['A', 'B', 'C', 'Decide for me'], details: [null, null, null, 'Studio picks one'] });
    const first = setup();   // listed first, shown last, with its second line and its preview
    expect((await call(first.tools.ask, { question: 'Which?', dimension, suggestions: [decide, ...opts('A', 'B', 'C')], control: { kind: 'choice' } })).isError).toBeUndefined();
    expect(asks(first.events)[0]).toMatchObject({ suggestions: ['A', 'B', 'C', 'Decide for me'], details: [null, null, null, 'Studio picks one'] });
    await call(first.tools.previewAnswers, { effects: [{ suggestion: 0, patches: [patches[0]] }, { suggestion: 2, patches: [patches[0]] }] });
    expect((first.events.find((e) => e.type === 'effects')?.effects as unknown[]).map((set) => set !== null)).toEqual([false, true, false, true]);   // by the place shown: B (listed third) and the "Decide for me" (listed first)
    const choice = setup();   // five answers and a "Decide for me" is sent back once; the cut then keeps four and it
    const six = { question: 'Which?', dimension, suggestions: [...opts('A', 'B', 'C', 'D', 'E'), decide], control: { kind: 'choice' } };
    expect((await call(choice.tools.ask, six)).isError).toBe(true);
    await call(choice.tools.ask, six);
    expect(asks(choice.events)[0]).toMatchObject({ suggestions: ['A', 'B', 'C', 'D', 'Decide for me'] });
    const none = setup();   // a choice of 5 with no control and a "Decide for me": the interviewer prints what the API keeps
    const noControl = { question: 'Which?', dimension, suggestions: [...opts('A', 'B', 'C', 'D', 'E'), decide] };
    await call(none.tools.ask, noControl);
    await call(none.tools.ask, noControl);
    expect(asks(none.events)[0].suggestions).toEqual(['A', 'B', 'C', 'D', 'Decide for me']);
    expect(askedOf(asks(none.events)[0], 'Which?', 'rules').suggestions).toEqual(asks(none.events)[0].suggestions);   // and so does the API
  });

  test('the API makes the same cut of a line that was not cut: the "Decide for me" is kept last with its second line, and the answers before it are the first of the kind', () => {
    const line = { suggestions: ['A', 'Decide for me', 'B', 'C', 'D'], details: [null, 'Studio picks', 'The second', null, null], control: { kind: 'words' } };
    expect(askedOf(line, 'Say more?', 'rules')).toMatchObject({ suggestions: ['A', 'B', 'C', 'Decide for me'], details: [null, 'The second', null, 'Studio picks'], control: { kind: 'words' } });
    expect(askedOf({ ...line, control: { kind: 'choice' } }, 'Which?', 'rules').suggestions).toEqual(['A', 'B', 'C', 'D', 'Decide for me']);
  });

  test('what the model may leave out it may also send as null: the schema takes a number with no `suggestions`, and `lead`, `label`, `about`, `focus` and a `detail` as null', async () => {
    const { tools, events } = setup();
    const schema = (tools.ask as unknown as { schema: { safeParse: (x: unknown) => { success: boolean; data?: never } } }).schema;
    const number = schema.safeParse({ question: 'How long?', dimension, control: { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' } });
    expect(number.success).toBe(true);
    await call(tools.ask, number.data);
    expect(asks(events)[0]).toMatchObject({ suggestions: [], details: [], control: { kind: 'number' } });
    const nulls = schema.safeParse({ lead: null, question: 'Which one?', dimension, suggestions: [{ label: 'A', detail: null }, { label: 'B' }], label: null, about: null, control: { kind: 'choice' }, focus: null });
    expect(nulls.success).toBe(true);
    const other = setup();
    await call(other.tools.ask, nulls.data);
    expect(asks(other.events)).toEqual([{ type: 'ask', question: 'Which one?', lead: [], dimension, suggestions: ['A', 'B'], details: [null, null], label: '', about: '', control: { kind: 'choice' } }]);
  });

  test('the ask tool tells the model the six kinds', () => {
    const asking = (setup().tools.ask as unknown as { description: string }).description;
    for (const kind of ['choice', 'confirm', 'multi', 'scale', 'number', 'words']) expect(asking).toContain(`"kind":"${kind}"`);
    expect(asking).toContain('`focus`');
  });
});

/**
 * A repeat is a turn that says the same as an earlier one, lead and question together. The short questions the prompts teach ("Is that the right set?")
 * must not be taken for repeats of each other, so a turn with fewer than 4 content words is never one. (The website's, which asks one a turn; the app's
 * round is checked within itself, below.)
 */
describe.each([
  ['the website interviewer', 'pages', 'purpose', (o: ToolsIn) => siteTools(o) as unknown as Tools],
] as const)('%s and repeated questions', (_, dimension, earlierDimension, make) => {
  const ask = (earlier: { text: string; lead?: string[] }, now: { question: string; lead?: string[] }) => {
    const events: Record<string, unknown>[] = [];
    const tools = make({ brief: emptySiteBrief() as never, transcript: [{ role: 'STUDIO', dimension: earlierDimension, ...earlier }], out: (e) => { events.push(e); }, log: () => undefined });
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

  test('a question of Studio’s is followed by what it offered, on its own line: the answers with their second lines, and the ones proposed; a plain line has none', () => {
    const said = context([
      { role: 'STUDIO', text: 'Which alerts?', dimension: 'rules', suggestions: ['Late job', 'New booking', 'No show'], details: [null, 'Sent at once', null], control: { kind: 'multi', on: [0, 2] } },
      { role: 'USER', text: 'Late job, No show' },
      { role: 'STUDIO', text: 'How long is a session?', dimension: 'rules', suggestions: [], control: { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' } },
      { role: 'USER', text: '45 minutes' },
      { role: 'STUDIO', text: 'Track it per size?', dimension: 'rules', suggestions: ['Yes, per size', 'No, one total'] },   // from before controls: the page guesses a confirm
      { role: 'USER', text: 'Yes, per size' },
      { role: 'STUDIO', text: 'Tell me more?', dimension: 'rules', suggestions: [], control: { kind: 'words' } },
      { role: 'USER', text: 'We open at 7' },
      { role: 'STUDIO', text: 'Anything else?', dimension: 'rules' },
    ], 'No');
    expect(said).toContain('Studio [rules]: Which alerts?\nAnswers, any number (you proposed 1, 3): 1. Late job | 2. New booking (Sent at once) | 3. No show\nPerson: Late job, No show\n');
    expect(said).toContain('Studio [rules]: How long is a session?\nAnswer: a number of minutes, 15 to 90 in steps of 5 (you proposed 45)\nPerson: 45 minutes\n');
    expect(said).toContain('Studio [rules]: Track it per size?\nAnswers: 1. Yes, per size | 2. No, one total\nPerson: Yes, per size\n');
    expect(said).toContain('Studio [rules]: Tell me more?\nAnswer: their own words\nPerson: We open at 7\n');
    expect(said).toContain('Studio [rules]: Anything else?\n</transcript>');
  });

  test('its prompt says one question per turn and the limits the tools hold', () => {
    const text = builder(prompt);
    const L = ASK_LIMITS;
    expect(text).toContain('One question per turn.');
    // the label's and the note's limits both read "8 words", so each is asked for with the thing it limits
    for (const phrase of [`one short line of at most ${L.leadWords} words`, `one sentence of at most ${L.questionWords} words`, `${2} to ${L.suggestionsMax} answers`, `\`label\` of at most ${L.labelWords} words`, `at most ${L.detailWords} words`, `\`note\`: at most ${L.noteWords} words and ${NOTE_MAX} characters`]) expect(text).toContain(phrase);
    expect(text).not.toContain('at most two sentences');
    expect(text).not.toMatch(/up to (3|three) short lines|at most 18 words/);
  });
});

describe('a picked suggestion', () => {
  const picked = { option: 1, applied: [{ path: 'rules.-', value: { text: 'A', kind: 'validation' } }] };
  test('the website interviewer is told its effect is in the brief already, and to record only what more it implies', () => {
    const said = siteContext(emptySiteBrief(), 1, [], 'Locals', picked);
    expect(said).toContain('<picked option="2">The person picked this suggestion; its effect is already in the brief (');
    expect(said).toContain('record only what it implies beyond that.</picked>');
    expect(said).toContain('then call ask with the next question, then preview_answers.');
  });
  test('the website interviewer is told the options a multi picked (1-based), and that the person wants none of them for an empty pick', () => {
    const text = (p: Parameters<typeof siteContext>[4]) => siteContext(emptySiteBrief(), 1, [], 'Home, Work', p);
    const several = text({ options: [0, 2], applied: [{ path: 'rules.-', value: { text: 'A', kind: 'validation' } }] });
    expect(several).toContain('<picked options="1, 3">The person picked these suggestions; their effects are already in the brief (');
    expect(several).toContain('record only what they imply beyond that.</picked>');
    expect(several).not.toContain('<picked option=');
    const none = text({ options: [], applied: [] });
    expect(none).toContain('<picked options="">The person wants none of them');
    expect(none).toContain('nothing was applied to the brief');
    expect(none).toContain('then call ask with the next question, then preview_answers.');
  });
  test('the website interviewer is told nothing of a pick when there was none', () => {
    expect(siteContext(emptySiteBrief(), 1, [], 'Locals')).not.toContain('<picked');
  });
});

/**
 * An interviewer holds what it will ask, and sometimes the very question it then asks (the real run did, in other words): the map draws the
 * asked question itself, so the held twin (same label, same subject) is taken out when it is asked, and the model is told so it can hold another.
 */
describe.each([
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
    const r = await call(tools.ask, { question: 'Do bakers get named jobs, or does any baker pick up the next?', dimension, suggestions: opts('A', 'B'), label: 'Assigned or first come?', about: 'page:todaysChecklist' });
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

/* ---------- the app interviewer in plan mode (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md, C2) ---------- */

const REQUEST = 'Booking system for our physiotherapy clinic';
/** Harbour's areas, as an open run names them: every record with a lifecycle (appointment, invoice) in exactly one. */
const MODULES = [
  { key: 'bookings', label: 'Bookings', summary: 'Patients book; the front desk checks them in.', roles: ['patient', 'frontDesk', 'physio'], records: ['appointment', 'patient'] },
  { key: 'clinics', label: 'Clinics', summary: 'The six sites and their hours.', roles: ['manager'], records: ['clinic'] },
  { key: 'billing', label: 'Billing', summary: 'What each visit costs, and how it was paid.', roles: ['frontDesk', 'manager'], records: ['invoice'] },
];
/** Harbour's skeleton written whole, as an open run writes it (its modules too): `finishGaps` finds nothing. */
const ready = (): Brief => briefSchema.parse({ ...harbourSkeleton(), modules: MODULES });
/** The same with a skeleton problem the model can put right without asking: the booking form creates a record there is none of. */
const broken = () => { const b = ready(); b.actions[0].creates!.record = 'voucher'; return b; };
const rulePatch = (text: string) => ({ path: 'rules.-', value_json: JSON.stringify({ text, kind: 'validation' }) });
/** A line of `decided` that names the way in Studio chose. */
const SIGN_IN_LINE = 'Patients sign up themselves; staff are invited by the operations manager';

type AppTools = ReturnType<typeof appTools>;
const appSetup = (o: Partial<AppIn> = {}) => {
  const events: Record<string, unknown>[] = [], logs: string[] = [];
  const tools: AppTools = appTools({ brief: ready(), description: REQUEST, out: (e) => { events.push(e); }, log: (m) => { logs.push(m); }, ...o });
  return { tools, events, logs, types: () => events.map((e) => e.type) };
};

/** Questions of a round as the model sends them: a choice with its pick, a multi with what it proposes, a number with its value. */
const choiceQ = { id: 'missedVisits', header: 'Missed visits', question: 'What happens after a missed visit?', dimension: 'rules', control: { kind: 'choice' }, suggestions: [{ label: 'They rebook themselves', detail: 'Nothing is charged' }, { label: 'A fee is charged', detail: 'The invoice gets a missed-visit fee' }], pick: 0 };
const multiQ = { id: 'whoHears', header: 'Who hears', question: 'Who hears about a missed visit?', dimension: 'notifications', control: { kind: 'multi', on: [0, 2] }, suggestions: opts('The patient', 'The physio', 'The front desk') };
const numberQ = { id: 'firstVisit', header: 'First visit', question: 'How long is a first visit?', dimension: 'rules', control: { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' } };
const card = (...qs: Record<string, unknown>[]): BatchQuestion[] => qs.map((q) => batchQuestionSchema.parse(q));

describe('the app interviewer’s prompt', () => {
  test('it is plan mode, ask first, then plan: understand, ask a round about sign-in, the look, roles, workflows and rules, then write the Brief in film order; at most two rounds; the per-turn protocol and the old bans are gone', () => {
    const text = builder('prompt/interviewer.md');
    for (const phrase of [
      'ask_batch', 'call finish', 'at most 4', 'usually 2 to 4 questions', '**ask first, then plan.**', 'modules', 'one update_brief per reply',
      '## The read-back', '## Read everything', '## Write in film order', '## Modules: the areas of the app', '## What to ask', '## How to write the questions', '## Reading the answers', '## Finish',
      '**Sign-in is worth asking.**', '**Sign-in and accounts**', '**The look and the brand**', '**Roles and permissions**', '**Workflows**', '**Rules and money**',
      '**Zero questions only when the description settles every one of these.**', 'There is no third round.', 'never again what the first round asked', 'write 2 to 4 plain lines',
      'Studio designs an original look', 'Never propose hex colours or fonts yourself.', '**Never ask about the demo data.**', 'A blank answer is your pick: record it as you would have.',
      'one believable invented persona per role', 'your recommended pick already chosen on each',
    ]) expect(text, phrase).toContain(phrase);
    for (const old of [
      'One question per turn', 'preview_answers', 'Review the brief', '## The agenda', '## How deep to go', '## Wrapping up', '**Never assume sign-in.**', '<progress>', 'multiSelect',
      'Sign-in is Studio’s call', 'never ask about the look', 'Never ask how people get in', 'There is at most one round.', 'there is no second round', "## Decide, don't ask", '## Judging what is open',
      'Write your defaults in the first run', 'the Brief is whole before you call ask_batch',
    ]) expect(text, old).not.toContain(old);
  });

  test('it writes the film’s order: the app and its people, then each module’s work, then the rest; the person watches each part appear', () => {
    const section = builder('prompt/interviewer.md').split('\n## ').find((x) => x.startsWith('Write in film order'))!;
    const steps = ['1. The app and its people:', '2. Then each module in turn', '3. Last, everything around the work:'].map((s) => section.indexOf(s));
    expect(steps.every((n) => n >= 0)).toBe(true);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    for (const part of ['`modules`, `roles`, and `access`', 'its records with their typed fields and links, their lifecycles, its actions', '`design.direction`, and the demo: one persona per role and `demo.names`']) expect(section).toContain(part);
    expect(section).toContain('update_brief answers with `next`: the part to write next (in the first run, once what you understood is written, it tells you to ask).');
    expect(section).toContain('In the first run, before you ask, write only what you understood of step 1');
  });

  test('it says the limits the round holds: a tab of 16 characters, one sentence of 14 words, labels of 8, details of 16, a lead of 20, and the note’s', () => {
    const text = builder('prompt/interviewer.md');
    const L = ASK_LIMITS;
    for (const phrase of ['a short everyday noun of at most 16 characters', `one sentence of at most ${L.questionWords} words`, `one plain line of at most ${L.leadWords} words`, `2 to ${L.suggestionsMax} answers`, `\`label\` of at most ${L.labelWords} words`, `a \`detail\` of at most ${L.detailWords} words`, `\`note\`: at most ${L.noteWords} words and ${NOTE_MAX} characters`]) expect(text).toContain(phrase);
  });

  test('the round is asked in plain, everyday words, one idea a question, with a plain "why it matters"; module and role summaries are whole plain sentences of 20 words at most', () => {
    const text = builder('prompt/interviewer.md');
    expect(text).toContain('- **Plain, everyday words.** Ask about what the person will see and do in their app');
    for (const word of ['"record"', '"lifecycle"', '"schema"']) expect(text.split('\n').find((l) => l.startsWith('- **Plain, everyday words.**'))).toContain(word);
    expect(text).toContain('- **One idea per question.** Each question settles one decision');
    expect(text).toContain('saying why it matters to them (what changes in their app');
    expect(text).toContain('in the person\'s voice, as they would say it');
    expect(text).toContain('a `summary` of what happens there (one whole, plain sentence of at most 20 words');
    expect(text).toContain('a `description` of what they do, one whole, plain sentence of at most 20 words');
  });

  test('a question asked in the round is not held in openQuestions too', () => {
    expect(builder('prompt/interviewer.md')).toContain('A question you ask in your round is on the card already: never hold it in openQuestions too.');
  });
});

describe('what the app interviewer reads and is told', () => {
  const open = (o: Partial<PlanRead> = {}): PlanRead => ({ mode: 'open', description: REQUEST, legacy: [], round: null, ...o });

  test('an open run reads the description, its length and the round not yet asked, and is told to read back, write only what it understood, then ask a round (or, when everything is settled, write the whole Brief and finish); the per-turn lines are gone', () => {
    const said = appContext(emptyBrief(), 3, open());
    expect(said).toContain(`<brief version="3">`);
    expect(said).toContain(`<description chars="${REQUEST.length}">\n${REQUEST}\n</description>`);
    expect(said).toContain('<round asked="0" of="2" />');
    expect(said).toContain('Write your read-back (2 to 4 plain lines) before any tool call: what you understood, and that you have a few questions before you write the plan.');
    expect(said).toContain('Then write only what you understood with update_brief in film order, one update_brief per reply: skeleton 1, app.name, app.oneLiner in your own words');
    expect(said).toContain('Nothing else yet: the plan is written once the person has answered.');
    expect(said).toContain('Then ask ONE round with ask_batch: at most 4 questions, usually 2 to 4, about what changes the build and the description leaves open (how people sign in and get their accounts, the look and the brand, the roles and what each may do, how the work moves, and the rules), your recommended pick chosen on each. Only when the description settles every one of these, write the whole Brief instead, in film order, and call finish.');
    expect(said).toContain('Next in the film: the app and its people (still to write: app.name, app.oneLiner, context, modules (2 to 6 areas, or none for an app that keeps one kind of thing), roles, access).');
    for (const old of ['<stage', '<progress>', '<transcript>', '<latest_answer>', 'depth=']) expect(said).not.toContain(old);
    expect(said).not.toContain('An earlier try of this run');
  });

  test('a second try of a read is told that the first wrote part of the Brief, so it writes only what is missing and appends nothing twice', () => {
    const retry = 'An earlier try of this run stopped before it ended, and what it wrote is already in <brief>: write only what is still missing, and append nothing that is already there. ';
    expect(appContext(emptyBrief(), 3, open({ retry: true }))).toContain(`<task>${retry}Read the whole description.`);
    const round = { questions: card(choiceQ), answers: [], note: '' };
    expect(appContext(ready(), 2, { mode: 'answers', description: REQUEST, legacy: [], round, retry: true })).toContain(`<task>${retry}The person answered your round`);
    expect(readPlanInput({ mode: 'open', brief: {}, version: 1, description: REQUEST, retry: true }).retry).toBe(true);
    expect(readPlanInput({ mode: 'open', brief: {}, version: 1, description: REQUEST }).retry).toBe(false);
  });

  test('an older interview of one question a turn is read whole, its questions with what they offered, and wrapped up in one open run', () => {
    const said = appContext(emptyBrief(), 1, open({ legacy: [
      { role: 'STUDIO', text: 'Which alerts?', dimension: 'notifications', suggestions: ['Late job', 'No show'], control: { kind: 'multi', on: [0] } },
      { role: 'PERSON', text: 'Late job', detail: 'Sent at once' },
    ] }));
    expect(said).toContain('<earlier_interview>\nStudio [notifications]: Which alerts?\nAnswers, any number (you proposed 1): 1. Late job | 2. No show\nPerson: Late job (Sent at once)\n</earlier_interview>');
    expect(said).toContain('This is an older interview that asked one question at a time and never finished');
  });

  test('an answers run reads each question with what it offered and Studio’s pick, then what the person did: picked, set, wrote, or left blank to keep the pick; then their note; and is told to write the plan and finish, or ask one short follow-up', () => {
    const round = { questions: card(choiceQ, multiQ, numberQ, { ...choiceQ, id: 'deposit', header: 'Deposit', question: 'Do new patients pay a deposit?', suggestions: opts('Yes, £20', 'No deposit'), pick: 1 }), answers: [{ id: 'missedVisits', selected: ['A fee is charged'], other: '' }, { id: 'whoHears', selected: [], other: '' }, { id: 'firstVisit', selected: [], value: 60, other: 'An hour for sports injuries' }], note: 'We also sell massage packages.' };
    const said = appContext(ready(), 2, { mode: 'answers', description: REQUEST, legacy: [], round });
    expect(said).toContain('<round asked="1" of="2" />');
    expect(said).toContain('<answers round="1">\n');
    expect(said).toContain('- [missedVisits · rules] Missed visits: What happens after a missed visit?\n  Answers: 1. They rebook themselves (Nothing is charged) | 2. A fee is charged (The invoice gets a missed-visit fee) (your pick: They rebook themselves)\n  answer: picked “A fee is charged”');
    expect(said).toContain('- [whoHears · notifications] Who hears: Who hears about a missed visit?\n  Answers, any number (you proposed 1, 3): 1. The patient | 2. The physio | 3. The front desk\n  answer: picked none of them');
    expect(said).toContain('  Answer: a number of minutes, 15 to 90 in steps of 5 (you proposed 45)\n  answer: set 60 minutes · wrote “An hour for sports injuries”');
    expect(said).toContain('- [deposit · rules] Deposit: Do new patients pay a deposit?\n  Answers: 1. Yes, £20 | 2. No deposit (your pick: No deposit)\n  answer: left blank — your pick stands (No deposit)');
    expect(said).toContain('Anything else they added: “We also sell massage packages.”\n</answers>');
    expect(said).toContain('a blank answer is your pick, which is not in the Brief yet, so write it');
    expect(said).toContain('Then write the whole Brief with update_brief in film order, one update_brief per reply, deciding with professional defaults what nobody said, and call finish. Only when their answers opened something new that changes the build, and that you can\'t decide yourself, ask ONE short follow-up round with ask_batch instead of finish (at most 4 questions, your pick chosen on each, nothing round 1 asked); it is the last round.');
    expect(said).toContain('Every part of the Brief is written');   // this Brief is whole: nothing is next in the film
  });

  test('the follow-up’s answers run reads both rounds, oldest first, and is told it is the last round: complete the Brief and finish', () => {
    const first = { questions: card(choiceQ), answers: [{ id: 'missedVisits', selected: ['A fee is charged'], other: '' }], note: '' };
    const second = { questions: card(numberQ), answers: [], note: 'Thanks' };
    const said = appContext(ready(), 3, { mode: 'answers', description: REQUEST, legacy: [], round: second, earlier: [first], asked: 2 });
    expect(said).toContain('<round asked="2" of="2" />');
    const one = said.indexOf('<answers round="1">\n- [missedVisits'), two = said.indexOf('<answers round="2">\n- [firstVisit');
    expect(one >= 0 && two > one).toBe(true);
    expect(said).toContain('The person answered your follow-up round (<answers round="2">; their first round\'s answers stand too).');
    expect(said).toContain('This was the last round: there is no ask_batch now.');
  });

  test('the input file is read with the round’s questions and answers checked one by one: what does not read is left out, an answer to no question too', () => {
    const read = readPlanInput({
      mode: 'answers', brief: {}, version: 2, description: REQUEST,
      batch: { questions: [choiceQ, { id: 'Bad id', header: 'x', question: 'x?', dimension: 'rules', control: { kind: 'words' } }], answers: [{ id: 'missedVisits', selected: ['A fee is charged'] }, { id: 'nobody', selected: ['x'] }, { selected: [] }], note: 'Hi' },
    });
    expect(read.round?.questions.map((q) => q.id)).toEqual(['missedVisits']);
    expect(read.round?.answers).toEqual([{ id: 'missedVisits', selected: ['A fee is charged'], other: '' }]);
    expect([read.mode, read.legacy, read.round?.note]).toEqual(['answers', [], 'Hi']);
    expect(readPlanInput({ mode: 'open', brief: {}, version: 1, description: REQUEST }).round).toBeNull();
    expect(() => readPlanInput({ mode: 'turn', brief: {}, version: 1, description: REQUEST })).toThrow();
    // which round was answered, and the rounds before it: an answers run is round 1 unless it says, never past the last
    expect([read.asked, read.earlier]).toEqual([1, []]);
    const second = readPlanInput({ mode: 'answers', brief: {}, version: 3, description: REQUEST, round: 2, batch: { questions: [numberQ] }, earlier: [{ questions: [choiceQ], answers: [{ id: 'missedVisits', selected: ['A fee is charged'] }] }] });
    expect([second.asked, second.round?.questions.map((q) => q.id), second.earlier?.map((r) => r.questions.map((q) => q.id))]).toEqual([2, ['firstVisit'], [['missedVisits']]]);
    expect(() => readPlanInput({ mode: 'answers', brief: {}, version: 3, description: REQUEST, round: 3 })).toThrow();
    expect(readPlanInput({ mode: 'open', brief: {}, version: 1, description: REQUEST, earlier: [{ questions: [choiceQ] }] }).earlier).toEqual([]);
  });
});

describe('the app interviewer writes in film order', () => {
  test('the part the film shows next: the app and its people, each module’s records in the modules’ order, then the rest; nothing once every part is written', () => {
    expect(nextInFilm(emptyBrief())).toBe('the app and its people (still to write: app.name, app.oneLiner, context, modules (2 to 6 areas, or none for an app that keeps one kind of thing), roles, access)');
    const b = ready();
    expect(nextInFilm(b)).toBeNull();
    const clinicsFirst = { ...b, records: b.records.filter((r) => r.key !== 'clinic') };
    expect(nextInFilm(clinicsFirst)).toBe('the records, lifecycles and actions of Clinics (clinic), with the skeleton');
    const noScreens = { ...b, screens: [], demo: { ...b.demo, personas: [] }, design: { ...b.design, direction: '' } };
    expect(nextInFilm(noScreens)).toBe('the rest: screens and each role’s landsOn, design.direction, one demo persona per role, with demo.names');
    const noWayIn = { ...b, access: { ...b.access, signUp: b.access.signUp.filter((s) => s.role !== 'physio') } };
    expect(nextInFilm(noWayIn)).toBe('the app and its people (still to write: access)');
    // an app that keeps one kind of thing has no modules: with its one record written, it lacks nothing
    const one = { ...b, modules: [], records: b.records.slice(0, 1) };
    expect(nextInFilm(one)).toBeNull();
    expect(nextInFilm({ ...one, records: [] })).toBe('the app and its people (still to write: modules (2 to 6 areas, or none for an app that keeps one kind of thing))');   // before any record, the film names its parts as a choice
    expect(nextInFilm({ ...b, modules: [] })).toBe('the app and its people (still to write: modules)');   // two kinds of thing or more: the app has them
  });

  test('update_brief answers with the part to write next while the Brief is being written, and with none once it is whole', async () => {
    const { tools } = appSetup({ brief: emptyBrief() });
    const first = JSON.parse(say(await call(tools.updateBrief, { patches: [{ path: 'app.name', value_json: '"Harbour"' }] })));
    expect(first.next).toBe('the app and its people (still to write: app.oneLiner, context, modules (2 to 6 areas, or none for an app that keeps one kind of thing), roles, access)');
    const whole = appSetup();
    expect(JSON.parse(say(await call(whole.tools.updateBrief, { patches: [rulePatch('Late arrivals wait')] }))).next).toBeUndefined();
  });
});

describe('the app interviewer’s round (ask_batch)', () => {
  test('a round over a whole Brief goes out at once: each question as the card draws it, Studio’s pick kept, the recap; and the run is over', async () => {
    const { tools, events } = appSetup();
    const r = await call(tools.askBatch, { recap: 'Six clinics, one diary.', questions: [choiceQ, multiQ, numberQ] });
    expect(say(r)).toBe('ok — the questions are shown; the run is over. Stop here.');
    expect(events).toEqual([{ type: 'questions', batch: 1, recap: 'Six clinics, one diary.', questions: card(choiceQ, multiQ, numberQ) }]);
    expect(tools.ended).toBe('asked');
    // nothing more: every tool says the run is over, and nothing streams
    for (const [t, args] of [[tools.updateBrief, { patches: [rulePatch('x')] }], [tools.askBatch, { questions: [choiceQ] }], [tools.finish, { summary: 'x' }]] as const) expect(say(await call(t, args))).toBe('The run is over; stop here.');
    tools.writing({ path: 'finish' });
    tools.question(0, { header: 'X', question: 'Y?' });
    tools.patch({ path: 'app.name', value_json: '"Z"' });
    expect(events).toHaveLength(1);
  });

  test('with no recap, the read-back written before the first tool call is the recap', async () => {
    const { tools, events } = appSetup();
    tools.say('Six clinics share one diary.', '0:1:0');
    tools.tool('update_brief');
    await call(tools.askBatch, { questions: [choiceQ] });
    expect(events.at(-1)).toMatchObject({ type: 'questions', recap: 'Six clinics share one diary.' });
  });

  test('a round before what Studio understood is written is sent back with what to write first, and a retract; nothing is shown', async () => {
    const { tools, events } = appSetup({ brief: emptyBrief() });
    const r = await call(tools.askBatch, { questions: [choiceQ] });
    expect(r.isError).toBe(true);
    expect(say(r)).toBe('Write what you understood first, so the person sees it beside the questions: app.name: name the app (theirs if they gave one, else a short fitting name); app.oneLiner is still the request as typed: rewrite it as one plain sentence of at most 25 words saying what the app does. Put these right with update_brief (none of them is a question for the person). Then call ask_batch again.');
    expect(events).toEqual([{ type: 'retract' }]);
    expect(tools.ended).toBeNull();
  });

  test('ask first: once the app’s name and one-liner are written, a round goes over a Brief that is far from whole, and a skeleton with problems is left for the plan', async () => {
    const understood = applyPatch(applyPatch(emptyBrief(), { path: 'app.name', value: 'Harbour' }), { path: 'app.oneLiner', value: 'Bookings, check-in and billing for six physiotherapy clinics.' });
    for (const brief of [understood, broken()]) {
      const { tools, events } = appSetup({ brief });
      expect((await call(tools.askBatch, { questions: [choiceQ] })).isError).toBeUndefined();
      expect(events.map((e) => e.type)).toEqual(['questions']);
      expect(tools.brief.skeleton).toBe(brief.skeleton);
    }
  });

  test('sign-in, the look and the brand may all be asked now, by their dimension or their words', async () => {
    for (const q of [
      { ...choiceQ, id: 'signIn', header: 'Sign-in', question: 'How do physios sign in?', dimension: 'roles', suggestions: opts('A password', 'A link by email') },
      { ...choiceQ, id: 'look', header: 'The look', question: 'What should the app feel like?', dimension: 'design', suggestions: opts('Calm and clinical', 'An original look') },
      { ...choiceQ, id: 'colours', header: 'Colours', question: 'Which colour scheme suits the clinics best?', dimension: 'purpose' },
    ]) {
      const { tools } = appSetup();
      expect((await call(tools.askBatch, { questions: [q] })).isError, q.question).toBeUndefined();
    }
  });

  test('a follow-up never asks again what round 1 asked: sent back naming it, and past two send-backs the repeat is left out', async () => {
    const { tools, events } = appSetup({ mode: 'answers', round: 1, asked: card(choiceQ) });
    const again = { ...choiceQ, id: 'missedAgain', header: 'Missed again', question: 'What happens after a missed visit, then?' };
    const r = await call(tools.askBatch, { questions: [again] });
    expect(say(r)).toContain('Question 1 asks again what your first round asked ("What happens after a missed visit?"), and the person has answered it');
    await call(tools.askBatch, { questions: [again, numberQ] });
    expect((await call(tools.askBatch, { questions: [again, numberQ] })).isError).toBeUndefined();
    expect((events.at(-1)!.questions as BatchQuestion[]).map((q) => q.id)).toEqual(['firstVisit']);
    expect(events.at(-1)!.batch).toBe(2);
  });

  test.each([
    ['no question', [], 'A round needs at least one question. With nothing to ask, call finish instead.'],
    ['five questions', [choiceQ, multiQ, numberQ, { ...choiceQ, id: 'a' }, { ...choiceQ, id: 'b' }], 'A round has at most 4 questions, and this has 5'],
    ['an id that is not camelCase', [{ ...choiceQ, id: 'missed visits' }], 'Question 1: its `id` "missed visits" must be camelCase'],
    ['two ids alike', [choiceQ, { ...multiQ, id: 'missedVisits' }], 'Questions 1 and 2 share the id "missedVisits"'],
    ['a tab over 16 characters', [{ ...choiceQ, header: 'Missed appointments' }], 'its `header` is the tab\'s label, 1 to 16 characters ("Payments", "Missed visits"); "Missed appointments" is 19'],
    ['the demo data, by its dimension', [{ ...multiQ, dimension: 'demo' }], 'Question 1 is about the demo data: Studio makes it'],
    ['the demo data, by its words', [{ ...choiceQ, header: 'Demo', question: 'Which demo people should the clinics start with?', dimension: 'roles' }], 'Question 1 is about the demo data: Studio makes it'],
    ['a words control', [{ ...choiceQ, control: { kind: 'words' } }], 'there is no `words` in a round'],
    ['too few answers', [{ ...choiceQ, suggestions: opts('Only this') }], 'Question 1 is a choice: it has 2 to 4 answers, and this has 1.'],
    ['a scale of two', [{ ...choiceQ, control: { kind: 'scale', at: 0 }, suggestions: opts('Soft', 'Hard') }], 'Question 1 is a scale: it has 3 to 4 answers, and this has 2.'],
    ['a confirm of three', [{ ...choiceQ, control: { kind: 'confirm' }, suggestions: opts('Yes', 'No', 'Maybe') }], 'Question 1 is a confirm: it has exactly 2 answers, and this has 3.'],
    ['an Other', [{ ...choiceQ, suggestions: [...choiceQ.suggestions, { label: 'Other' }] }], 'leave out the answer "Other"'],
    ['a Decide for me', [{ ...choiceQ, suggestions: [...choiceQ.suggestions, { label: 'Decide for me' }] }], 'leave out the answer "Decide for me"'],
    ['a Let Studio decide', [{ ...choiceQ, suggestions: [...choiceQ.suggestions, { label: 'Let Studio decide' }] }], 'leave out the answer "Let Studio decide"'],
    ['a guest', [{ ...choiceQ, question: 'Can new patients book online?', suggestions: opts('Book as a guest', 'They sign up first') }], '"Book as a guest": visitors who aren\'t signed in can only browse and sign up'],
    ['a social sign-in', [{ ...choiceQ, question: 'How do patients open their records?', suggestions: opts('Google login', 'Their email and password') }], '"Google login": Studio\'s apps sign people in with an email and a password'],
    ['a social sign-in, said the other way', [{ ...choiceQ, question: 'How do patients open their records?', suggestions: opts('Their email and password', 'Sign in with their Google account') }], '"Sign in with their Google account": Studio\'s apps sign people in'],
    ['a long question', [{ ...choiceQ, question: words(15) }], 'Question 1: The question is 15 words; ask it in at most 14.'],
    ['a stray `on`', [{ ...multiQ, control: { kind: 'multi', on: [7] } }], 'Question 1: `on` lists the answers you propose'],
    ['no pick on a choice', [{ ...choiceQ, pick: null }], 'Question 1: `pick` is the index (from 0) of the answer you would choose'],
    ['a pick out of range', [{ ...choiceQ, pick: 5 }], 'Question 1: `pick` is the index (from 0)'],
    ['a lazy choice', [{ ...choiceQ, question: 'Who checks patients in?', suggestions: opts('The front desk', 'The physio', 'Both the front desk and physio') }], 'ask it as a `multi`'],
    ['two questions alike', [choiceQ, { ...choiceQ, id: 'missedAgain', header: 'Missed again', question: 'What happens after a missed visit then?' }], 'Questions 1 and 2 ask the same thing: ask each thing once.'],
  ] as const)('a round with %s is sent back with its rule and a retract, and nothing is shown', async (_, questions, rule) => {
    const { tools, events } = appSetup();
    const r = await call(tools.askBatch, { questions });
    expect(r.isError).toBe(true);
    expect(say(r)).toContain(rule);
    expect(say(r)).toContain('Then call ask_batch again.');
    expect(events).toEqual([{ type: 'retract' }]);
  });

  test('a question about access, joining, getting in touch or accounts payable, or an answer about social media, goes as any other; only social sign-in as an answer is refused', async () => {
    for (const q of [
      { ...multiQ, id: 'invoiceAccess', header: 'Invoices', question: 'Who should have access to invoices?' },
      { ...choiceQ, id: 'waitlist', header: 'Waitlist', question: 'Should patients join a waitlist when full?', control: { kind: 'confirm' }, suggestions: opts('Yes, a waitlist', 'No, they try later') },
      { ...choiceQ, id: 'payable', header: 'Accounts', question: 'Who settles accounts payable each month?', suggestions: opts('The manager', 'The front desk') },
      { ...choiceQ, id: 'contact', header: 'Contact', question: 'How do patients get in touch first?', suggestions: opts('A form on the site', 'Social media accounts') },
    ]) {
      const { tools } = appSetup();
      const r = await call(tools.askBatch, { questions: [q] });
      expect(r.isError, q.question).toBeUndefined();
    }
  });

  test('sent back twice, the third round is repaired, not refused again: what is not to ask goes, filler and guest answers go, a words control is a choice, a missing pick is the first answer, a long tab is cut', async () => {
    const { tools, events } = appSetup();
    const messy = { questions: [
      { ...choiceQ, id: 'missed visits', header: 'What happens after missed visits', pick: null, suggestions: [...choiceQ.suggestions, { label: 'Other' }] },
      { id: 'demo', header: 'Demo', question: 'Which demo people should we start with?', dimension: 'demo', control: { kind: 'choice' }, suggestions: opts('Six', 'Twelve'), pick: 0 },
      { id: 'signIn', header: 'Sign-in', question: 'How do patients sign up?', dimension: 'roles', control: { kind: 'choice' }, suggestions: opts('They sign up', 'We invite them', 'Google login'), pick: 0 },
      { id: 'deposit', header: 'Deposit', question: 'Do new patients pay a deposit?', dimension: 'rules', control: { kind: 'words' }, suggestions: opts('Yes, £20 up front', 'No deposit', 'Book as a guest') },
    ] };
    expect((await call(tools.askBatch, messy)).isError).toBe(true);
    expect((await call(tools.askBatch, messy)).isError).toBe(true);
    const third = await call(tools.askBatch, messy);
    expect(third.isError).toBeUndefined();
    expect(events.map((e) => e.type)).toEqual(['retract', 'retract', 'questions']);
    const shown = events.at(-1)!.questions as BatchQuestion[];
    expect(shown.map((q) => q.id)).toEqual(['question1', 'signIn', 'deposit']);
    expect(shown[0]).toMatchObject({ header: 'What happens aft', pick: 0, control: { kind: 'choice' }, suggestions: [{ label: 'They rebook themselves' }, { label: 'A fee is charged' }] });
    expect(shown[1]).toMatchObject({ pick: 0, suggestions: [{ label: 'They sign up' }, { label: 'We invite them' }] });   // social sign-in is no answer
    expect(shown[2]).toMatchObject({ control: { kind: 'choice' }, pick: 0, suggestions: [{ label: 'Yes, £20 up front', detail: '' }, { label: 'No deposit', detail: '' }] });
    for (const q of shown) expect(batchQuestionSchema.safeParse(q).success).toBe(true);   // what is printed is a round the card draws
  });

  test('a repaired round with nothing left to ask says so with a retract, and the run goes on: finish ends it', async () => {
    const { tools, events } = appSetup({ signInSaid: true });
    const look = { questions: [{ ...choiceQ, dimension: 'demo' }, { ...multiQ, dimension: 'demo' }] };
    for (let i = 0; i < 2; i++) expect((await call(tools.askBatch, look)).isError).toBe(true);
    const third = await call(tools.askBatch, look);
    expect([third.isError, say(third)]).toEqual([true, 'Nothing is left to ask: call finish.']);
    expect(events).toEqual([{ type: 'retract' }, { type: 'retract' }, { type: 'retract' }]);
    expect(tools.ended).toBeNull();
    expect((await call(tools.finish, { summary: 'Bookings for six clinics.' })).isError).toBeUndefined();
  });

  test('past two send-backs a round before the one-liner is Studio’s is still sent back, each time with a retract, for as long as it lasts; once it is written the round goes', async () => {
    const typed = briefSchema.parse({ ...ready(), app: { ...ready().app, oneLiner: REQUEST } });   // the one-liner is still the request as typed
    const { tools, events } = appSetup({ brief: typed });
    for (let i = 0; i < 3; i++) {
      const r = await call(tools.askBatch, { questions: [choiceQ] });
      expect([r.isError, say(r)]).toEqual([true, 'Write what you understood first, so the person sees it beside the questions: app.oneLiner is still the request as typed: rewrite it as one plain sentence of at most 25 words saying what the app does. Put these right with update_brief (none of them is a question for the person). Then call ask_batch again.']);
    }
    expect(events).toEqual([{ type: 'retract' }, { type: 'retract' }, { type: 'retract' }]);
    expect(tools.ended).toBeNull();
    await call(tools.updateBrief, { patches: [{ path: 'app.oneLiner', value_json: JSON.stringify('Bookings, check-in and billing for six physiotherapy clinics.') }] });
    expect((await call(tools.askBatch, { questions: [choiceQ] })).isError).toBeUndefined();
    expect([tools.ended, tools.brief.skeleton]).toEqual(['asked', 1]);
  });

  test('an ask_batch after an update_brief that applied nothing is sent back once, with what to do and a retract; the next goes on', async () => {
    const { tools, events } = appSetup();
    expect((await call(tools.updateBrief, { patches: [{ path: 'rules.-', value_json: '{not json' }] })).isError).toBe(true);
    const first = await call(tools.askBatch, { questions: [choiceQ] });
    expect(say(first)).toBe('Your last update_brief changed nothing: every patch in it was refused, so what you meant to write is not in the Brief yet, and ask_batch ends the run without it. Call update_brief again with the patches corrected, then call ask_batch again.');
    expect(events.filter((e) => e.type !== 'coverage')).toEqual([{ type: 'retract' }]);
    expect((await call(tools.askBatch, { questions: [choiceQ] })).isError).toBeUndefined();
  });
});

describe('the app interviewer’s finish', () => {
  // coverage 78: a real run's brief, under the line; with Harbour's three areas it misses only its coverage and its people's way in
  const below = () => { const b = structuredClone(BRIEFS.tidemark); b.rules = []; return briefSchema.parse(b); };

  test('the fixtures stand where they are meant to: 78 is below the line and not ready; the whole Brief is ready and has nothing left', () => {
    expect([coverage(below()).total, briefReady(below())]).toEqual([78, false]);
    expect(coverage(below()).total).toBeLessThan(APPROVE_AT);
    expect([briefReady(ready()), finishGaps(ready(), REQUEST)]).toEqual([true, []]);
  });

  test('a whole Brief finishes at once: the summary, what Studio decided (the way in among it), and whether it can be approved', async () => {
    const { tools, events } = appSetup();
    const r = await call(tools.finish, { summary: ' Bookings, check-in and billing for six clinics. ', decided: [SIGN_IN_LINE, ' No reports: nothing needs measuring ', SIGN_IN_LINE] });
    expect(say(r)).toBe('ok — the interview is done. Stop here.');
    expect(events).toEqual([{ type: 'finish', summary: 'Bookings, check-in and billing for six clinics.', decided: [SIGN_IN_LINE, 'No reports: nothing needs measuring'], ready: true }]);
    expect(tools.ended).toBe('finished');
  });

  test('below the line finish is sent back with the coverage and what to put right, without a question; nothing is printed', async () => {
    const { tools, events } = appSetup({ brief: below(), description: 'Time tracking for our product team', signInSaid: true });
    const r = await call(tools.finish, { summary: 'x' });
    expect(r.isError).toBe(true);
    expect(say(r)).toContain('The brief isn’t finished yet: Coverage: 78%, and a buildable brief needs 85% (');
    expect(say(r)).toContain('Sign-in: Say how Admin gets an account');
    expect(say(r)).toContain('Modules: name 2 to 6 areas of the app the way the business talks');
    expect(say(r)).toContain('Put these right with update_brief, deciding what the person did not say (none of them is a question). Then call finish again.');
    expect(events).toEqual([]);
  });

  test('when the person never said how people get in, finish names the way Studio chose: one that names none is sent back saying so; one that names it goes', async () => {
    const quiet = appSetup();
    const r = await call(quiet.tools.finish, { summary: 'x', decided: ['No reports: nothing needs measuring'] });
    expect(r.isError).toBe(true);
    expect(say(r)).toBe('The person didn’t say how people get in, so that was your call: name it in `decided` ("Staff are invited by the owner; customers sign up themselves"). Then call finish again.');
    expect((await call(quiet.tools.finish, { summary: 'x', decided: ['No reports', 'Each patient signs up online'] })).isError).toBeUndefined();
    // said by the person, it is theirs: nothing to name
    const said = appSetup({ description: 'Booking system for our physiotherapy clinic; patients log in to book' });
    expect((await call(said.tools.finish, { summary: 'x', decided: [] })).isError).toBeUndefined();
    expect(said.events.at(-1)).toMatchObject({ decided: [] });
    // asked in a round and answered (or left on Studio's pick), it is the person's too; a round about something else is not
    const asked = appSetup({ mode: 'answers', round: 1, asked: card({ ...choiceQ, id: 'signIn', header: 'Sign-in', question: 'How do patients get their accounts?' }) });
    expect((await call(asked.tools.finish, { summary: 'x', decided: [] })).isError).toBeUndefined();
    const other = appSetup({ mode: 'answers', round: 1, asked: card(choiceQ) });
    expect((await call(other.tools.finish, { summary: 'x', decided: [] })).isError).toBe(true);
    expect([asksSignIn(card({ ...choiceQ, header: 'Sign-in', question: 'How do physios sign in?' })), asksSignIn(card(choiceQ))]).toEqual([true, false]);
  });

  test('sent back twice for the way in, the end writes it from the Brief’s access, in the last of the six lines', async () => {
    const { tools, events } = appSetup();
    const decided = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
    for (let i = 0; i < 2; i++) expect((await call(tools.finish, { summary: 'x', decided })).isError).toBe(true);
    expect((await call(tools.finish, { summary: 'x', decided })).isError).toBeUndefined();
    expect(signInWords(ready())).toBe('Sign-in: Operations manager has an account from the start; Front desk and Physio are invited by Operations manager; Patient signs up themselves');
    expect(events).toEqual([{ type: 'finish', summary: 'x', decided: ['One', 'Two', 'Three', 'Four', 'Five', signInWords(ready())], ready: true }]);
  });

  test('a summary is at most 600 characters, an empty one is the one-liner, and decided is at most six lines; one line as text is a list of it', async () => {
    const { tools, events } = appSetup({ signInSaid: true });
    await call(tools.finish, { summary: '   ', decided: 'Only the manager writes off invoices' });
    expect(events.at(-1)).toEqual({ type: 'finish', summary: 'Bookings, check-in and billing for six physiotherapy clinics.', decided: ['Only the manager writes off invoices'], ready: true });
    const long = appSetup({ signInSaid: true });
    await call(long.tools.finish, { summary: 'x'.repeat(700), decided: ['1', '2', '3', '4', '5', '6', '7'] });
    expect(long.events.at(-1)).toMatchObject({ summary: 'x'.repeat(600), decided: ['1', '2', '3', '4', '5', '6'] });
  });

  test('questions shown while a round was written and never sent are taken away when finish ends the run', async () => {
    const { tools, events } = appSetup({ signInSaid: true });
    tools.question(0, { header: 'Payments', question: 'Who pays for a missed visit?' });
    await call(tools.finish, { summary: 'x' });
    expect(events.map((e) => e.type)).toEqual(['question', 'retract', 'finish']);
  });

  test('a finish after an update_brief that applied nothing is sent back once, with what to do; the next goes on', async () => {
    const { tools, events } = appSetup({ signInSaid: true });
    await call(tools.updateBrief, { patches: [{ path: 'rules.-', value_json: '{not json' }] });
    expect(say(await call(tools.finish, { summary: 'x' }))).toBe('Your last update_brief changed nothing: every patch in it was refused, so what you meant to write is not in the Brief yet, and finish ends the run without it. Call update_brief again with the patches corrected, then call finish again.');
    expect((await call(tools.finish, { summary: 'x' })).isError).toBeUndefined();
    expect(events.map((e) => e.type)).toEqual(['coverage', 'finish']);
  });
});

describe('what the app interviewer streams', () => {
  test('what the model is writing is printed until the run asks or finishes, and not after', async () => {
    const { tools, events } = appSetup({ signInSaid: true });
    tools.writing({ path: 'rules.-', name: 'No double bookings' });
    tools.writing({ path: 'finish' });
    await call(tools.finish, { summary: 'x' });
    tools.writing({ path: 'rules.-' });
    expect(events.filter((e) => e.type === 'writing')).toEqual([{ type: 'writing', path: 'rules.-', name: 'No double bookings' }, { type: 'writing', path: 'finish' }]);
  });

  test('each patch is noted in plain words as it is written: the parts, the people, a record; a removal, a value that is not JSON or says nothing worth a line is not', () => {
    const { tools, events } = appSetup();
    tools.patch({ path: 'modules', value_json: JSON.stringify(MODULES) });
    tools.patch({ path: 'roles.-', value: { key: 'physio', label: 'Physio' } });
    tools.patch({ path: 'records.-', value_json: JSON.stringify({ key: 'visit', label: 'Visit', fields: [{ key: 'startsAt', label: 'Starts' }] }) });
    tools.patch({ op: 'remove', path: 'rules', match: 'x' });
    tools.patch({ path: 'app.name', value_json: '{not json' });
    tools.patch({ path: 'skeleton', value_json: '1' });
    tools.patch(null);
    expect(events).toEqual([{ type: 'noted', text: 'Areas: Bookings, Clinics, Billing' }, { type: 'noted', text: 'People: Physio' }, { type: 'noted', text: 'Keeps: Visit — starts' }]);
  });

  test('each question of a round is printed as it is written, when it has its tab and its words; in round 1’s answers run too (a follow-up), never in the last round’s', () => {
    const { tools, events } = appSetup();
    tools.question(0, { header: 'Missed visits and more', question: ' What happens after a missed visit? ' });
    tools.question(1, { header: 'Half' });
    tools.question(2, { question: 'No tab?' });
    expect(events).toEqual([{ type: 'question', index: 0, header: 'Missed visits an', text: 'What happens after a missed visit?' }]);
    const followUp = appSetup({ mode: 'answers', round: 1 });
    followUp.tools.question(0, { header: 'Payments', question: 'Who pays?' });
    expect(followUp.events).toEqual([{ type: 'question', index: 0, header: 'Payments', text: 'Who pays?' }]);
    const last = appSetup({ mode: 'answers', round: 2 });
    last.tools.question(0, { header: 'Payments', question: 'Who pays?' });
    expect(last.events).toEqual([]);
  });

  test('the read-back is not said in a change', () => {
    const { tools, events } = appSetup({ mode: 'edit' });
    tools.say('I will add a waiting list.', '0:1:0');
    expect(events).toEqual([]);
  });

  test('whether the person said how people get in: their words, or an older interview’s sign-in question; ordinary words are not it', () => {
    expect(saysSignIn('patients log in to book')).toBe(true);
    expect(saysSignIn(['A diary for six clinics', 'staff are invited by me'])).toBe(true);
    expect(saysSignIn('Each member signs up online')).toBe(true);
    for (const said of ['Customers create an account before they order', 'Staff get their accounts from the owner', 'Customers can order without an account', 'Each tenant has a password', 'No login, it is just for me']) expect(saysSignIn(said), said).toBe(true);
    expect(saysSignIn(REQUEST)).toBe(false);
    // the business's own words about accounts, registering or invitations are not how people get in: Studio still decides that, and names it
    for (const said of ['An app for my gym where members register for classes', 'A CRM to manage our customer accounts', 'Invoice clients and track overdue accounts', 'A wedding planner app: couples send invitations to guests']) expect(saysSignIn(said), said).toBe(false);
    expect(saysSignIn(REQUEST, [{ role: 'STUDIO', text: 'How do your patients get their accounts?', dimension: 'roles' }, { role: 'PERSON', text: 'They sign up themselves' }])).toBe(true);
    expect(saysSignIn(REQUEST, [{ role: 'STUDIO', text: 'Which clinics take bookings online?', dimension: 'rules' }, { role: 'PERSON', text: 'All six' }])).toBe(false);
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

describe('an edit', () => {
  test('by the website interviewer says the question on the screen stays unanswered, and a held fact question the edit settles leaves by itself', () => {
    const text = builder('src/site/interviewer.ts');
    expect(text).not.toContain('the open question stays open');
    expect(text).toContain('the question on the screen stays unanswered. A held question for a fact leaves the map by itself when your edit writes its path, so never remove it.');
  });

  test('by the app interviewer is a change, not the interview: no read-back, the modules kept in step, any questions on the screen unanswered, and a held fact question leaves by itself', () => {
    const text = builder('src/interviewer.ts');
    expect(text).not.toContain('the open question stays open');
    for (const phrase of ['This run is a change, not the interview', 'Write no read-back.', 'a new record goes in the module that keeps it (or in a new module)', 'Don’t ask anything; any questions on the screen stay unanswered. A held question for a fact leaves the map by itself when your edit writes its path, so never remove it.']) expect(text).toContain(phrase);
  });
});

/**
 * The interview writes the skeleton (design 3.1): its prompt says how in our protocol, update_brief reaches every key, a round and the end are held to what the
 * build needs (`finishGaps`), a skeleton still wrong after two send-backs is switched off (`skeletonOff`), and nothing about it is ever a question. A Brief
 * written before (no skeleton, or 0) finishes as it did. Plain functions and the tools' handlers: no model.
 */
describe('the app interviewer writes the skeleton', () => {
  test('its prompt carries the skeleton, sign-in, what can be built, the roles and what Studio decides, in plan mode', () => {
    const text = builder('prompt/interviewer.md');
    for (const phrase of [
      '## The skeleton: the data model and the workflows, decided here', 'set `skeleton` to 1 in your first update_brief', 'Write the skeleton as you go, never as a last step',
      'The skeleton costs the person nothing. Never ask a question only to fill it', 'The person never hears about the skeleton',
      '## Sign-in and accounts', '**Sign-in is worth asking.**', 'name it in finish\'s `decided`',
      "## What Studio's apps can and can't do (never offer what can't be built)", '## Roles: only the people this app really has', '## What you decide yourself',
      'access {signIn: accounts|none, signUp: [{role, how: self|invite|created}]', 'and the skeleton\'s own: skeleton (1), actions [..], chat {..}',
      'modules [{key, label, summary, roles: [roleKey], records: [recordKey]}]', 'in your first update_brief rewrite it in your own words',
    ]) expect(text).toContain(phrase);
  });

  test('update_brief reaches every skeleton key: skeleton, modules, access, actions, chat, notNeeded, a record\'s skeleton and its fields\' types, a move\'s', async () => {
    const { tools } = appSetup({ brief: emptyBrief() });
    const j = (v: unknown) => JSON.stringify(v);
    const patches = [
      { path: 'skeleton', value_json: '1' },
      { path: 'app.publicSite', value_json: '"pages"' },
      { path: 'modules', value_json: j([{ key: 'visits', label: 'Visits', summary: 'Patients book visits.', roles: ['patient'], records: ['visit', 'patientProfile'] }]) },
      { path: 'roles.-', value_json: j({ key: 'patient', label: 'Patient', description: 'Books visits', staff: false }) },
      { path: 'access', value_json: j({ signIn: 'accounts', signUp: [{ role: 'patient', how: 'self' }], verifyEmail: true }) },
      { path: 'records.-', value_json: j({ key: 'patientProfile', label: 'Patient', profileOf: 'patient', fields: [{ key: 'name', label: 'Name', type: 'text', required: true }] }) },
      { path: 'records.-', value_json: j({ key: 'visit', label: 'Visit', ref: { number: 'VIS-' }, fields: [{ key: 'patient', label: 'Patient', type: 'relation', required: true, relation: { to: 'patientProfile', inverse: 'visits' } }, { key: 'startsAt', label: 'Starts', type: 'datetime', required: true }] }) },
      { path: 'records.1.fields.-', value_json: j({ key: 'length', label: 'Length', type: 'duration', default: 45 }) },
      { path: 'lifecycles.-', value_json: j({ record: 'visit', states: [{ key: 'BOOKED', label: 'Booked' }, { key: 'DONE', label: 'Done', final: true }], moves: [{ key: 'finish', label: 'Finish', from: ['BOOKED'], to: 'DONE', roles: ['patient'] }] }) },
      { path: 'lifecycles.0.moves.0.onlyBy', value_json: '"patient"' },
      { path: 'actions.-', value_json: j({ key: 'book', label: 'Book', roles: ['patient'], input: [{ key: 'startsAt', label: 'When', type: 'datetime', required: true }], creates: { record: 'visit', data: { patient: '$me', startsAt: '$input.startsAt' } } }) },
      { path: 'chat', value_json: j({ direct: true }) },
      { path: 'notNeeded', value_json: j(['reports']) },
      { path: 'demo.names', value_json: j({ visit: { startsAt: ['x'] } }) },
    ];
    const r = JSON.parse(say(await call(tools.updateBrief, { patches })));
    expect(r.rejected).toEqual([]);
    expect(r.applied).toBe(patches.length);
    const b = tools.brief;
    expect([b.skeleton, b.app.publicSite, b.modules.map((m) => m.key), b.access.signUp, b.records[0].profileOf, b.records[1].ref, b.records[1].fields[2].type, b.lifecycles[0].moves[0].onlyBy, b.actions[0].key, b.chat, b.notNeeded])
      .toEqual([1, 'pages', ['visits'], [{ role: 'patient', how: 'self' }], 'patient', { number: 'VIS-' }, 'duration', 'patient', 'book', { direct: true }, ['reports']]);
    // what the generators can't take is reported under blocking, in the Brief's own words, for the next update_brief to put right
    expect(r.blocking).toContain('Data model: demo.names.visit.startsAt: Visit → Starts is datetime: demo names are for text people read');
    // what the modules miss is advice, never a block
    expect(r.advisory).toContain('Modules: Split the app into 2 to 6 areas: it has 1');
  });

  test('a role key written bare is the key; a notification\'s `to` is words, which the prompt shows once', async () => {
    const b = ready();
    b.access.inviteBy = [];
    const { tools } = appSetup({ brief: b });
    expect(JSON.parse(say(await call(tools.updateBrief, { patches: [{ path: 'access.inviteBy.-', value_json: 'manager' }] }))).rejected).toEqual([]);
    expect(tools.brief.access.inviteBy).toEqual(['manager']);
    // a notification's `to` written as a list of role keys (a move's `notify`): refused, and the prompt says the shape where the keys are listed
    const listed = appSetup();
    const r = JSON.parse(say(await call(listed.tools.updateBrief, { patches: [{ path: 'notifications.-', value_json: JSON.stringify({ when: 'An emergency is reported', to: ['frontDesk'] }) }] })));
    expect(r.rejected[0].reason).toContain('expected string, received array');
    expect(builder('prompt/interviewer.md')).toContain('notifications [{when, to}] (both words, `to` never a list: {"when":"A repair is reported","to":"The lettings team"})');
  });

  test('a Brief with the skeleton the prompt asks for checks, compiles, and finishes at once', async () => {
    const b = ready();
    expect(checkSkeleton(b)).toEqual([]);
    expect(compileBrief(b).problems).toEqual([]);
    const schema = compileSchema(b);
    expect(schema.entities.map((e) => e.model)).toEqual(['Patient', 'Clinic', 'Appointment', 'Invoice']);
    expect(Object.keys(compileWorkflows(b, schema.entities)).sort()).toEqual(['appointmentFlow', 'invoiceFlow', 'patientSignup', 'procedures']);
    expect([briefReady(b), skeletonLeft(b), finishGaps(b, REQUEST, { decided: [SIGN_IN_LINE] })]).toEqual([true, [], []]);
    const { tools, events } = appSetup({ brief: b });
    expect((await call(tools.finish, { summary: 'x', decided: [SIGN_IN_LINE] })).isError).toBeUndefined();
    expect(events).toEqual([expect.objectContaining({ type: 'finish', ready: true })]);
  });

  test('a skeleton written a piece at a time never throws where the page and the interviewer read it, whatever is not written yet', () => {
    const whole = ready();
    const lists = ['records', 'lifecycles', 'actions', 'screens', 'roles', 'modules'] as const;
    let seen = 0;
    for (const cut of lists) for (let n = 0; n <= whole[cut].length; n++) {
      const b = briefSchema.parse({ ...structuredClone(whole), [cut]: whole[cut].slice(0, n) });
      expect(() => { checkSkeleton(b); lint(b); coverage(b); skeletonLeft(b); skeletonOff(b); finishGaps(b, REQUEST, { decided: [] }); nextInFilm(b); appContext(b, 1, { mode: 'open', description: REQUEST, legacy: [], round: null }); }).not.toThrow();
      const page = compileSkeleton(b);
      expect(page?.ok === true || (page?.ok === false && page.issues.length > 0)).toBe(true);
      seen++;
    }
    expect(seen).toBeGreaterThan(20);
    // the first update_brief's skeleton: the key, and nothing else yet
    expect(compileSkeleton(briefSchema.parse({ ...emptyBrief(), skeleton: 1 }))?.ok).toBe(true);
  });

  test('what is left of the skeleton is put right with update_brief, never asked: the lint the model reads names it, and finish sends it back with each problem', async () => {
    const b = broken();
    expect(briefReady(b)).toBe(false);   // the Approve gate still holds the skeleton
    const said = appContext(b, 1, { mode: 'open', description: REQUEST, legacy: [], round: null });
    expect(said).toContain('blocking: Data model — actions.bookAppointment: creates "voucher", which isn\'t a record');
    const { tools, events } = appSetup({ brief: b, signInSaid: true });
    const r = await call(tools.finish, { summary: 'x' });
    expect(r.isError).toBe(true);
    expect(say(r)).toContain('Data model: actions.bookAppointment: creates "voucher", which isn\'t a record');
    expect(say(r)).toContain('none of them is a question');
    expect(events).toEqual([]);
    await call(tools.updateBrief, { patches: [{ path: 'actions.0.creates.record', value_json: '"appointment"' }] });
    expect(skeletonLeft(tools.brief)).toEqual([]);
    expect((await call(tools.finish, { summary: 'x' })).isError).toBeUndefined();
  });

  test('every role needs its way in: one with none is named, in the lint\'s words, once', () => {
    const b = ready();
    b.access.signUp = [];
    expect(finishGaps(b, REQUEST)).toEqual(['Sign-in: Say how Patient gets an account', 'Sign-in: Say how Front desk gets an account', 'Sign-in: Say how Physio gets an account', 'Sign-in: Say how Operations manager gets an account']);
    const one = ready();
    one.access.signUp = one.access.signUp.filter((s) => s.role !== 'physio');
    expect(finishGaps(one, REQUEST).filter((g) => /Say how Physio gets an account/.test(g))).toHaveLength(1);   // the lint says it too: told once
  });

  test('the one-liner is Studio\'s sentence: the request as typed, one in the first person or one too long is a gap', () => {
    const b = ready();
    expect([rawOneLiner(b, REQUEST), rawOneLiner({ ...b, app: { ...b.app, oneLiner: REQUEST } }, REQUEST), rawOneLiner({ ...b, app: { ...b.app, oneLiner: 'I want bookings' } }, REQUEST), rawOneLiner({ ...b, app: { ...b.app, oneLiner: 'word '.repeat(31) } }, REQUEST), rawOneLiner({ ...b, app: { ...b.app, oneLiner: '' } }, REQUEST)]).toEqual([false, true, true, true, true]);
    expect(finishGaps({ ...b, app: { ...b.app, oneLiner: REQUEST } }, REQUEST)).toEqual(['app.oneLiner is still the request as typed: rewrite it as one plain sentence of at most 25 words saying what the app does']);
  });

  test('2 to 6 modules once the app keeps two kinds of thing or more, each record with a lifecycle in exactly one: what is wrong is said once; an app of one record needs none', () => {
    const none = { ...ready(), modules: [] };
    expect(finishGaps(none, REQUEST)).toEqual(['Modules: name 2 to 6 areas of the app the way the business talks ("Bookings", "Check-in", "Billing"), each with the roles who work in it and the records it keeps']);
    const one = { ...ready(), modules: MODULES.slice(0, 1) };
    expect(finishGaps(one, REQUEST)).toEqual(['Modules: Split the app into 2 to 6 areas: it has 1', 'Modules: Invoice isn\'t in any area of the app']);
    const twice = { ...ready(), modules: [...MODULES.slice(0, 2), { ...MODULES[2], records: ['invoice', 'appointment'] }] };
    expect(finishGaps(twice, REQUEST)).toEqual(['Modules: Appointment is in 2 areas (Bookings, Billing): its workflow belongs to one']);
    const single = ready();
    expect(finishGaps({ ...single, modules: [], records: single.records.slice(0, 1), lifecycles: [], actions: [] }, REQUEST).some((g) => g.startsWith('Modules:'))).toBe(false);
  });

  test('the way in Studio chose is a gap of finish only, when the person did not say it and no decided line does', () => {
    expect(finishGaps(ready(), REQUEST, { decided: [] })).toEqual(['decided: how people get in was your call, so name it']);
    expect(finishGaps(ready(), REQUEST, { decided: [SIGN_IN_LINE] })).toEqual([]);
    expect(finishGaps(ready(), REQUEST, { decided: [], signInSaid: true })).toEqual([]);
    expect(finishGaps(ready(), `${REQUEST}; patients log in`, { decided: [] })).toEqual([]);
    expect(finishGaps(ready(), REQUEST)).toEqual([]);   // ask_batch's check: the round comes before what finish decides
  });

  test('sent back twice with skeleton problems left, the third finish writes skeleton 0 before it ends: the brief can be approved', async () => {
    const { tools, events, logs } = appSetup({ brief: broken(), signInSaid: true });
    expect((await call(tools.finish, { summary: 'x' })).isError).toBe(true);
    expect((await call(tools.finish, { summary: 'x' })).isError).toBe(true);
    expect(events).toEqual([]);
    expect((await call(tools.finish, { summary: 'x' })).isError).toBeUndefined();
    expect(events.map((e) => e.type)).toEqual(['brief.patch', 'finish']);
    expect(events[0]).toEqual({ type: 'brief.patch', path: 'skeleton', value: 0 });
    expect(events[1]).toMatchObject({ ready: true });
    expect([tools.brief.skeleton, briefReady(tools.brief), tools.recorded]).toEqual([0, true, 1]);
    expect(logs).toContain('finish: the skeleton still had problems after two send-backs, so the brief is written with skeleton 0');
  });

  test('the fallback is only for the skeleton: two send-backs for anything else, or below the line, leave it as it is, and the end says whether it can be approved', async () => {
    const raw = ready();
    raw.app.oneLiner = REQUEST;
    const a = appSetup({ brief: raw, signInSaid: true });
    for (let i = 0; i < 2; i++) expect((await call(a.tools.finish, { summary: 'x' })).isError).toBe(true);
    expect((await call(a.tools.finish, { summary: 'x' })).isError).toBeUndefined();
    expect(a.types()).toEqual(['finish']);   // no skeleton patch: the skeleton was fine
    expect(a.tools.brief.skeleton).toBe(1);
    const low = broken();
    low.rules = []; low.notifications = []; low.reports = []; low.demo.personas = []; low.design.direction = '';
    expect(coverage(low).total).toBeLessThan(APPROVE_AT);
    const c = appSetup({ brief: low, signInSaid: true });
    for (let i = 0; i < 2; i++) expect(say(await call(c.tools.finish, { summary: 'x' }))).toContain('The brief isn’t finished yet: Coverage: ');
    await call(c.tools.finish, { summary: 'x' });
    expect(c.events).toEqual([expect.objectContaining({ type: 'finish', ready: false })]);   // it ends, not ready, and the skeleton stays to be put right
    expect([c.tools.brief.skeleton, skeletonOff(low)]).toEqual([1, null]);
  });

  test('a Brief written before the skeleton (none, or 0) is held to nothing new about it, and is never switched', () => {
    for (const s of [undefined, 0] as const) {
      const b = { ...ready(), skeleton: s };
      b.actions[0].creates!.record = 'voucher';   // what would be a skeleton problem is none of its business
      expect([skeletonLeft(b), skeletonOff(b), lint(b).some((x) => x.section === 'Data model'), compileSkeleton(b)]).toEqual([[], null, false, null]);
      expect(finishGaps(b, REQUEST)).toEqual([]);
      expect(appContext(b, 1, { mode: 'open', description: REQUEST, legacy: [], round: null })).not.toContain('Data model');
    }
  });
});
