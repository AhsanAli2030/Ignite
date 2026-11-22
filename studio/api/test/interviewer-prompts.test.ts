import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { context as appContext, interviewTools as appTools, rawOneLiner, signInSettled, skeletonLeft, skeletonOff, wrapGaps } from '../../builder/src/interviewer';
import { compileBrief } from '../../builder/src/skeleton-check';
import { harbourSkeleton } from '../../builder/test/skeleton-fixture';
import { compileSkeleton } from '../../web/src/lib/studio/skeleton';
import { context as siteContext, interviewTools as siteTools } from '../../builder/src/site/interviewer';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';
import { askedOf } from '../src/studio/interview-ask';
import { APPROVE_AT, ASK_KINDS, ASK_LIMITS, CONTROL_LIMITS, NOTE_MAX, briefReady, briefSchema, checkSkeleton, compileSchema, compileWorkflows, controlFault, coverage, emptyBrief, emptySiteBrief, lint, overLimit, questionsLeft, type AskKind, type Brief } from '../src/studio/shared';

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
    expect(text).toContain('label: z.string().nullish(), about: z.string().nullish()');
    expect(text).toMatch(/out\(\{ type: 'ask', question: question\.trim\(\), lead, dimension, suggestions: [^}]*details: [^}]*label: label \?\? '', about: about \?\? '', \.\.\.\(sent \? \{ control: sent \} : \{\}\), \.\.\.\(focused \? \{ focus: focused \} : \{\}\) \}\)/);
  });

  test('its ask tool takes a control and a focus, both loose or optional: a control of the wrong shape must reach the handler, not fail the schema that refuses a whole reply', () => {
    const text = builder(source);
    expect(text).toContain('control: z.unknown().optional(), focus: z.string().nullish()');
    expect(text).not.toMatch(/control: z\.(object|union|discriminatedUnion)/);
  });

  test('its transcript keeps what a question of Studio’s offered, or `told` would never see it (the input schema strips what it does not name)', () => {
    expect(builder(source)).toContain('suggestions: z.array(z.string()).nullish(), details: z.array(z.string().nullable()).nullish(), control: z.unknown().optional()');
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
 * What the model is shown of the controls (the tool descriptions and the prompts) is held to the rules the tools enforce: a model copies an example, so an example that
 * breaks a rule sends the model back, and a second copy turns the question into another kind. Every JSON control example in all four texts is read with `controlFault`.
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
const askText = (make: (o: ToolsIn) => unknown) => ((make({ brief: emptyBrief() as never, transcript: [], out: () => undefined, log: () => undefined }) as { ask: { description: string } }).ask.description);

describe.each([
  ['the app interviewer’s ask description', () => askText(appTools)],
  ['the website interviewer’s ask description', () => askText(siteTools as never)],
  ['the app prompt', () => builder('prompt/interviewer.md')],
  ['the website prompt', () => builder('prompt/site/interviewer.md')],
])('every control example in %s', (_, text) => {
  test('keeps the rules of its own kind: each is a control, with answers to fit it', () => {
    const found = controlExamples(text());
    expect(new Set(found.map((c) => c.kind))).toEqual(new Set(ASK_KINDS));   // all six are shown, so the check has something to read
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
  ['the app prompt', 'prompt/interviewer.md'],
  ['the website prompt', 'prompt/site/interviewer.md'],
])('%s teaches how to choose the control', (_, prompt) => {
  const section = () => builder(prompt).split('\n## ').find((x) => x.startsWith('Choose the control'))!;

  test('it checks the six kinds in an order, the first match winning, before any answer is written', () => {
    const text = section();
    expect(text).toContain('Decide it before you write the answers, in this order; the first that matches wins:');
    const order = (['number', 'confirm', 'multi', 'scale', 'words', 'choice'] as AskKind[]).map((k, i) => new RegExp(`^${i + 1}\\. .*\`${k}\``, 'm'));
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
    for (const kind of ASK_KINDS) expect(text).toMatch(new RegExp(`^- \`\\{"kind":"${kind}"[^\\n]*"[^\\n]*\\?"`, 'm'));   // the example, then a question in quotes
    expect(text).toContain('three `choice` questions in a row is a sign to look again at the next question\'s shape');
    expect(text).toContain('It is not a quota: a question takes the control that fits it.');
  });
});

test('the app prompt names beside each kind of question the control it usually takes', () => {
  const text = builder('prompt/interviewer.md');
  const list = text.slice(text.indexOf('- Vary the kind of question'), text.indexOf('- **One question per turn.**'));
  for (const line of ['confirm a proposal, `confirm`', 'choose between real options, `choice`', 'propose several things, `multi`', 'how firm or how often, `scale`', 'walk through a scenario, `words` or a `choice` of what happens next', 'quantify, `number`']) expect(list).toContain(line);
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

test('the app prompt’s wrap-up is a `words` question, with "Review the brief" and one or two likely additions as its answers to start from, never a `multi`', () => {
  const text = builder('prompt/interviewer.md');
  const wrap = text.slice(text.indexOf('## Wrapping up'), text.indexOf('## Two examples'));
  expect(wrap).toContain('The control is `words`, never a `multi`: its answers to start from are "Review the brief" (exactly those words: the page opens the brief for it) and one or two likely additions');
  expect(wrap).not.toContain('Suggestions: "Review the brief"');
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
type Tools = { writing: (w: { path: string; name?: string }) => void; updateBrief: { handler: (a: never, x: unknown) => Promise<Reply> }; ask: { handler: (a: never, x: unknown) => Promise<Reply> }; previewAnswers: { handler: (a: never, x: unknown) => Promise<Reply> }; asked: boolean; previewed: boolean; recorded: number };
type Reply = { content: { text: string }[]; isError?: boolean };
const say = (r: Reply) => r.content[0].text;
/** Answers as `ask` takes them: a label each, no second line. */
const opts = (...labels: string[]) => labels.map((label) => ({ label }));
const call = <A,>(t: { handler: (a: never, x: unknown) => Promise<Reply> }, args: A) => t.handler(args as never, {});

describe.each([
  ['the app interviewer', 'rules', () => emptyBrief(), (o: ToolsIn) => appTools(o) as unknown as Tools, { path: 'rules.-', value_json: JSON.stringify({ text: 'No double bookings', kind: 'validation' }) }, (n: number) => ({ path: 'rules.-', value_json: JSON.stringify({ text: `Rule ${n}`, kind: 'validation' }) }), { path: 'app.audience', value_json: '"Locals"' }],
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
    ['the app interviewer', (p: Parameters<typeof appContext>[4]) => appContext(emptyBrief(), 1, [], 'Late job, No show', p)],
    ['the website interviewer', (p: Parameters<typeof siteContext>[4]) => siteContext(emptySiteBrief(), 1, [], 'Home, Work', p)],
  ])('%s is told the options a multi picked (1-based), and that the person wants none of them for an empty pick', (_, text) => {
    const several = text({ options: [0, 2], applied: [{ path: 'rules.-', value: { text: 'A', kind: 'validation' } }] });
    expect(several).toContain('<picked options="1, 3">The person picked these suggestions; their effects are already in the brief (');
    expect(several).toContain('record only what they imply beyond that.</picked>');
    expect(several).not.toContain('<picked option=');
    const none = text({ options: [], applied: [] });
    expect(none).toContain('<picked options="">The person wants none of them');
    expect(none).toContain('nothing was applied to the brief');
    expect(none).toContain('then call ask with the next question, then preview_answers.');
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

test('the app prompt says the question asked now is not held', () => {
  expect(builder('prompt/interviewer.md')).toContain(ASKED_NOW);
});

/**
 * The app interviewer wraps up only for a brief that can be approved (the real run's first app interview offered "Review the brief" at coverage 83, under the
 * line of 85, and said it was ready; with the components dimension the same two briefs score 78 and 88). The page never shows the chip; the closing line is the model's, so the tool holds it to `briefReady`.
 */
describe('the app interviewer’s closing line', () => {
  const below = () => { const b = structuredClone(BRIEFS.tidemark); b.rules = []; return b; };   // coverage 78: the real run's brief, under the line
  // coverage 88, with what a wrap-up also needs (wrapGaps): every role's way in, and an interview that asked how people get in
  const ready = () => { const b = structuredClone(BRIEFS.tidemark); b.access = { ...b.access, signUp: [{ role: 'admin', how: 'created' }, { role: 'employee', how: 'invite' }], inviteBy: ['admin'], manageAccountsBy: ['admin'] }; return b; };
  const signInAsked: ToolsIn['transcript'] = [{ role: 'PERSON', text: 'Time tracking for our product team' }, { role: 'STUDIO', text: 'How do your people get their accounts?', dimension: 'roles' }, { role: 'PERSON', text: 'I invite them' }];
  const wrap = { question: 'Is anything missing, or is it ready to review and approve?', dimension: 'purpose' as const, suggestions: opts('Review the brief', 'Add a photo option') };
  const setup = (brief = below()) => {
    const events: Record<string, unknown>[] = [];
    return { events, tools: appTools({ brief, transcript: signInAsked, out: (e) => { events.push(e); }, log: () => undefined }) as unknown as Tools };
  };

  test('the fixtures stand where they are meant to: 78 is below the line and not ready, 88 is ready', () => {
    expect([coverage(below()).total, briefReady(below())]).toEqual([78, false]);
    expect(coverage(below()).total).toBeLessThan(APPROVE_AT);
    expect(briefReady(ready())).toBe(true);
  });

  test('below the line a wrap-up is sent back with why and what to ask about, and nothing is shown to the person', async () => {
    const { tools, events } = setup();
    const r = await call(tools.ask, wrap);
    expect(r.isError).toBe(true);
    expect(say(r)).toContain('The brief is not ready to review yet: coverage is 78% and it needs 85%.');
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
    const plain = await call(tools.ask, { question: 'Where do customers pay?', dimension: 'rules', suggestions: opts('At checkout', 'On collection') });   // real alternatives: answers that differ only by an amount would be sent back as a number
    expect(plain.isError).toBeUndefined();
    expect(events).toEqual([expect.objectContaining({ type: 'ask', suggestions: ['At checkout', 'On collection'] })]);
  });

  test('a choice whose answers show another control is sent back once, saying which; what comes next is taken, so a turn always ends', async () => {
    const both = { question: 'What does the mechanic work on?', dimension: 'rules' as const, control: { kind: 'choice' }, suggestions: opts('Repair jobs', 'Parts orders', 'Both repairs and parts') };
    const { tools, events } = setup();
    const first = await call(tools.ask, both);
    expect(first.isError).toBe(true);
    expect(say(first)).toContain('ask it as a `multi`');
    expect(events).toEqual([]);
    const second = await call(tools.ask, both);   // the same again: taken as it is
    expect(second.isError).toBeUndefined();
    expect(events).toEqual([expect.objectContaining({ type: 'ask', control: { kind: 'choice' }, suggestions: ['Repair jobs', 'Parts orders', 'Both repairs and parts'] })]);
    // answers that differ only by an amount, with no control named (the page would draw a choice): the same send-back, toward a number
    const amounts = setup();
    const sent = await call(amounts.tools.ask, { question: 'How long is a visit?', dimension: 'rules', suggestions: opts('15 minutes', '30 minutes', '60 minutes') });
    expect(sent.isError).toBe(true);
    expect(say(sent)).toContain('ask it as a `number`');
    // corrected to a multi, it goes through
    const fixed = setup();
    expect((await call(fixed.tools.ask, both)).isError).toBe(true);
    const multi = await call(fixed.tools.ask, { ...both, control: { kind: 'multi', on: [0] }, suggestions: opts('Repair jobs', 'Parts orders') });
    expect(multi.isError).toBeUndefined();
    expect(fixed.events).toEqual([expect.objectContaining({ type: 'ask', control: { kind: 'multi', on: [0] }, suggestions: ['Repair jobs', 'Parts orders'] })]);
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

  test('the wrap-up as the prompt asks for it, a `words` question with the chip and likely additions as its answers, passes every closing-line check', async () => {
    const asking = { ...wrap, suggestions: opts('Review the brief', 'Add a photo option', 'Add a waiting list'), control: { kind: 'words' } };
    const { tools, events } = setup(ready());
    expect((await call(tools.ask, asking)).isError).toBeUndefined();   // 3 answers: words keeps 3, and no "Decide for me" to count
    expect(events).toEqual([expect.objectContaining({ type: 'ask', suggestions: ['Review the brief', 'Add a photo option', 'Add a waiting list'], control: { kind: 'words' } })]);
    const below3 = setup();   // below the line it is still a wrap-up, and still sent back
    expect(say(await call(below3.tools.ask, asking))).toContain('The brief is not ready to review yet');
    expect(below3.events).toEqual([]);
    expect((await call(tools.previewAnswers, { effects: [{ suggestion: 1, patches: [{ path: 'rules.-', value_json: JSON.stringify({ text: 'x', kind: 'validation' }) }] }] })).isError).toBeUndefined();
  });

  test('a brief that can be approved wraps up as before, with the chip', async () => {
    const { tools, events } = setup(ready());
    const r = await call(tools.ask, wrap);
    expect(r.isError).toBeUndefined();
    expect(events).toEqual([expect.objectContaining({ type: 'ask', suggestions: ['Review the brief', 'Add a photo option'] })]);
  });

  test('what the model reads says so: below the line the progress says the brief is not ready; its prompt says only a ready brief wraps up', () => {
    const said = appContext(below(), 1, [], 'Any baker');
    expect(said).toContain('the brief is NOT ready to review yet (coverage 78% of the 85% it needs), so keep asking and do not wrap up, whatever the target is');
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

/**
 * The interview writes the skeleton (design 3.1): its prompt says how in our protocol, update_brief reaches every key, a wrap-up is held to what the
 * build needs (`wrapGaps`), a skeleton still wrong after two send-backs is switched off (`skeletonOff`), and the pacing never asks a question for it.
 * A Brief written before (no skeleton, or 0) wraps up as it did. Plain functions and the tools' handlers: no model.
 */
describe('the app interviewer writes the skeleton', () => {
  const REQUEST = 'Booking system for our physiotherapy clinic';
  const signInAsked: ToolsIn['transcript'] = [{ role: 'PERSON', text: REQUEST }, { role: 'STUDIO', text: 'How do patients get their accounts?', dimension: 'roles', suggestions: ['They sign up themselves', 'We set them up'] }, { role: 'PERSON', text: 'They sign up themselves' }];
  const wrap = { question: 'Is anything missing, or is it ready to review and approve?', dimension: 'purpose' as const, suggestions: opts('Review the brief', 'Add a waiting list'), control: { kind: 'words' } };
  /** The fixture with a skeleton problem the model can put right without asking: the booking form creates a record there is none of. */
  const broken = () => { const b = harbourSkeleton(); b.actions[0].creates!.record = 'voucher'; return b; };
  const setup = (brief: Brief, transcript = signInAsked, answer = 'That is everything') => {
    const events: Record<string, unknown>[] = [], logs: string[] = [];
    const tools = appTools({ brief, transcript, answer, out: (e) => { events.push(e); }, log: (m) => { logs.push(m); } });
    return { events, logs, tools, t: tools as unknown as Tools };
  };

  test('its prompt carries the skeleton, sign-in, what can be built, the roles and what Studio decides, in our protocol and not his', () => {
    const text = builder('prompt/interviewer.md');
    for (const phrase of [
      '## The skeleton: the data model and the workflows, decided here', 'set `skeleton` to 1 in your first update_brief', 'Write the skeleton as you go, never as a last step',
      'The skeleton costs the person nothing. Never ask a question only to fill it', 'The person never hears about the skeleton',
      '## Sign-in and accounts', '**Never assume sign-in.**', 'ask it as soon as you know who uses the app, as one of the interview\'s questions',
      "## What Studio's apps can and can't do (never offer what can't be built)", '## Roles: only the people this app really has', "## Decide, don't ask",
      'access {signIn: accounts|none, signUp: [{role, how: self|invite|created}]', 'and the skeleton\'s own: skeleton (1), actions [..], chat {..}',
      'A wrap-up also needs what the build needs', 'on your first turn rewrite it in your own words',
    ]) expect(text).toContain(phrase);
    // his form protocol has no place in ours: one question a turn, ask and preview_answers
    for (const his of ['ask_batch', 'read-back', 'call finish', 'multiSelect', 'recommended']) expect(text).not.toContain(his);
    expect(text).not.toMatch(/\brounds\b|\b(this|a|one more) round\b/);   // `"round": "halfUp"` is the generator's, not his rounds
  });

  test('update_brief reaches every skeleton key: skeleton, access, actions, chat, notNeeded, a record\'s skeleton and its fields\' types, a move\'s', async () => {
    const { t, tools } = setup(emptyBrief());
    const j = (v: unknown) => JSON.stringify(v);
    const patches = [
      { path: 'skeleton', value_json: '1' },
      { path: 'app.publicSite', value_json: '"pages"' },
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
    const r = JSON.parse(say(await call(t.updateBrief, { patches })));
    expect(r.rejected).toEqual([]);
    expect(r.applied).toBe(patches.length);
    const b = tools.brief;
    expect([b.skeleton, b.app.publicSite, b.access.signUp, b.records[0].profileOf, b.records[1].ref, b.records[1].fields[2].type, b.lifecycles[0].moves[0].onlyBy, b.actions[0].key, b.chat, b.notNeeded])
      .toEqual([1, 'pages', [{ role: 'patient', how: 'self' }], 'patient', { number: 'VIS-' }, 'duration', 'patient', 'book', { direct: true }, ['reports']]);
    // what the generators can't take is reported under blocking, in the Brief's own words, for the next update_brief to put right
    expect(r.blocking).toContain('Data model: demo.names.visit.startsAt: Visit → Starts is datetime: demo names are for text people read');
  });

  test('a role key written bare is the key, in update_brief and in a preview; a notification\'s `to` is words, which the prompt shows once', async () => {
    // the real run's sign-in question: both answers' previews appended a role key as `office`, not `"office"`, and were dropped
    const b = harbourSkeleton();
    b.access.inviteBy = [];
    const { t, tools, events } = setup(b);
    expect(JSON.parse(say(await call(t.updateBrief, { patches: [{ path: 'access.inviteBy.-', value_json: 'manager' }] }))).rejected).toEqual([]);
    expect(tools.brief.access.inviteBy).toEqual(['manager']);
    await call(t.ask, { question: 'Who invites the physios?', dimension: 'roles', control: { kind: 'choice' }, suggestions: opts('The manager', 'The front desk') });
    await call(t.previewAnswers, { effects: [{ suggestion: 0, patches: [{ path: 'access.inviteBy', value_json: '["manager"]' }] }, { suggestion: 1, patches: [{ path: 'access.inviteBy.-', value_json: 'frontDesk' }] }] });
    expect(events.find((e) => e.type === 'effects')?.effects).toEqual([[{ path: 'access.inviteBy', value: ['manager'] }], [{ path: 'access.inviteBy.-', value: 'frontDesk' }]]);
    // turn 3's previews wrote a notification's `to` as a list of role keys (a move's `notify`): still refused, and the prompt says the shape where the keys are listed
    const listed = setup(harbourSkeleton());
    const r = JSON.parse(say(await call(listed.t.updateBrief, { patches: [{ path: 'notifications.-', value_json: JSON.stringify({ when: 'An emergency is reported', to: ['frontDesk'] }) }] })));
    expect(r.rejected[0].reason).toContain('expected string, received array');
    expect(builder('prompt/interviewer.md')).toContain('notifications [{when, to}] (both words, `to` never a list: {"when":"A repair is reported","to":"The lettings team"})');
  });

  test('a Brief with the skeleton the prompt asks for checks, compiles, and wraps up at once, with the chip', async () => {
    const b = harbourSkeleton();
    expect(checkSkeleton(b)).toEqual([]);
    expect(compileBrief(b).problems).toEqual([]);
    const schema = compileSchema(b);
    expect(schema.entities.map((e) => e.model)).toEqual(['Patient', 'Clinic', 'Appointment', 'Invoice']);
    expect(Object.keys(compileWorkflows(b, schema.entities)).sort()).toEqual(['appointmentFlow', 'invoiceFlow', 'patientSignup', 'procedures']);
    expect([briefReady(b), skeletonLeft(b), wrapGaps(b, signInAsked, 'That is everything')]).toEqual([true, [], []]);
    const { t, events } = setup(b);
    expect((await call(t.ask, wrap)).isError).toBeUndefined();
    expect(events).toEqual([expect.objectContaining({ type: 'ask', suggestions: ['Review the brief', 'Add a waiting list'] })]);
  });

  test('a skeleton written a piece at a time never throws where the page and the interviewer read it, whatever is not written yet', () => {
    const whole = harbourSkeleton();
    const lists = ['records', 'lifecycles', 'actions', 'screens', 'roles'] as const;
    let seen = 0;
    for (const cut of lists) for (let n = 0; n <= whole[cut].length; n++) {
      const b = briefSchema.parse({ ...structuredClone(whole), [cut]: whole[cut].slice(0, n) });
      expect(() => { checkSkeleton(b); lint(b); coverage(b); questionsLeft(b, 3); skeletonLeft(b); skeletonOff(b); appContext(b, 1, signInAsked, 'Yes'); }).not.toThrow();
      const page = compileSkeleton(b);
      expect(page?.ok === true || (page?.ok === false && page.issues.length > 0)).toBe(true);
      seen++;
    }
    expect(seen).toBeGreaterThan(20);
    // the first turn's skeleton: the key, and nothing else yet
    expect(compileSkeleton(briefSchema.parse({ ...emptyBrief(), skeleton: 1 }))?.ok).toBe(true);
  });

  test('its pacing sets the skeleton aside: at the line, a skeleton problem is fixed this turn with update_brief, never asked', () => {
    const b = broken();
    b.context.depth = 'quick';
    const interview: ToolsIn['transcript'] = [...signInAsked, ...['Which clinics take bookings online?', 'Who checks patients in on arrival?', 'What happens to a missed appointment?'].flatMap((q, i) => [{ role: 'STUDIO', text: q, dimension: 'rules' }, { role: 'PERSON', text: `Answer ${i}` }])];
    expect(briefReady(b)).toBe(false);   // the Approve gate still holds the skeleton
    expect(questionsLeft(b, 4)).toBeGreaterThan(0);   // and so does what the person is told is left, until the turn has put it right
    const said = appContext(b, 1, interview, 'Answer 3');
    expect(said).toContain('none left: the brief is ready to review once its skeleton checks: first fix every "Data model:" line in <lint> with update_brief (none of them is a question for the person), then wrap up');
    expect(said).toContain('blocking: Data model — actions.bookAppointment: creates "voucher", which isn\'t a record');
    expect(appContext(harbourSkeleton(), 1, interview, 'Answer 3')).toContain('none left: the brief is ready to review;');
  });

  test('a wrap-up with skeleton problems is sent back with each one, to put right without a question; corrected, it goes through', async () => {
    const { t, events, tools } = setup(broken());
    const r = await call(t.ask, wrap);
    expect(r.isError).toBe(true);
    expect(say(r)).toContain('Data model: actions.bookAppointment: creates "voucher", which isn\'t a record');
    expect(say(r)).toContain('none of them is a question for the person');
    expect(say(r)).toContain('Then call ask again with the wrap-up.');
    expect(events).toEqual([]);
    await call(t.updateBrief, { patches: [{ path: 'actions.0.creates.record', value_json: '"appointment"' }] });
    expect(skeletonLeft(tools.brief)).toEqual([]);
    expect((await call(t.ask, wrap)).isError).toBeUndefined();
    expect(events.find((e) => e.type === 'ask')?.suggestions).toEqual(['Review the brief', 'Add a waiting list']);
  });

  test('every role needs its way in: one with none is named, in the lint\'s words, once', async () => {
    const b = harbourSkeleton();
    b.access.signUp = [];
    const gaps = wrapGaps(b, signInAsked, 'x');
    expect(gaps).toEqual(['Sign-in: Say how Patient gets an account', 'Sign-in: Say how Front desk gets an account', 'Sign-in: Say how Physio gets an account', 'Sign-in: Say how Operations manager gets an account']);
    const one = harbourSkeleton();
    one.access.signUp = one.access.signUp.filter((s) => s.role !== 'physio');
    const { t } = setup(one);
    const r = say(await call(t.ask, wrap));
    expect(r.match(/Say how Physio gets an account/g)).toHaveLength(1);   // the lint says it too: told once
    expect(r).toContain('Put these right with update_brief');
  });

  test('sign-in never asked nor said: the wrap-up is sent back, this turn asks it, and that question goes through', async () => {
    const quiet: ToolsIn['transcript'] = [{ role: 'PERSON', text: REQUEST }, { role: 'STUDIO', text: 'Which clinics take bookings online?', dimension: 'rules' }, { role: 'PERSON', text: 'All six' }];
    expect([signInSettled(quiet, 'All six'), signInSettled(signInAsked, 'x'), signInSettled(quiet, 'patients sign up online'), signInSettled([{ role: 'PERSON', text: 'no login please' }], 'x')]).toEqual([false, true, true, true]);
    const { t, events } = setup(harbourSkeleton(), quiet, 'All six');
    const r = say(await call(t.ask, wrap));
    expect(r).toContain('instead of the wrap-up, ask the sign-in question now');
    expect(r).not.toContain('Then call ask again with the wrap-up.');
    const asking = await call(t.ask, { question: 'How do your patients get their accounts?', dimension: 'roles', control: { kind: 'choice' }, suggestions: opts('They sign up themselves', 'The front desk sets them up') });
    expect(asking.isError).toBeUndefined();
    expect(events).toEqual([expect.objectContaining({ type: 'ask', question: 'How do your patients get their accounts?' })]);
  });

  test('the one-liner is Studio\'s sentence: the request as typed, one in the first person or one too long is sent back', async () => {
    const b = harbourSkeleton();
    expect([rawOneLiner(b, REQUEST), rawOneLiner({ ...b, app: { ...b.app, oneLiner: REQUEST } }, REQUEST), rawOneLiner({ ...b, app: { ...b.app, oneLiner: 'I want bookings' } }, REQUEST), rawOneLiner({ ...b, app: { ...b.app, oneLiner: 'word '.repeat(31) } }, REQUEST), rawOneLiner({ ...b, app: { ...b.app, oneLiner: '' } }, REQUEST)]).toEqual([false, true, true, true, true]);
    b.app.oneLiner = REQUEST;
    const { t } = setup(b);
    expect(say(await call(t.ask, wrap))).toContain('app.oneLiner is still the request as typed');
    // the opening turn has no transcript: the request is the answer
    expect(wrapGaps(b, [], REQUEST)).toContain('app.oneLiner is still the request as typed: rewrite it as one plain sentence of at most 25 words saying what the app does');
  });

  test('sent back twice with skeleton problems left, the third wrap-up writes skeleton 0 before it goes, with the chip: the brief can be approved', async () => {
    const { t, tools, events, logs } = setup(broken());
    expect((await call(t.ask, wrap)).isError).toBe(true);
    expect((await call(t.ask, wrap)).isError).toBe(true);
    expect(events).toEqual([]);
    expect((await call(t.ask, wrap)).isError).toBeUndefined();
    expect(events.map((e) => e.type)).toEqual(['brief.patch', 'ask']);
    expect(events[0]).toEqual({ type: 'brief.patch', path: 'skeleton', value: 0 });
    expect(events[1].suggestions).toEqual(['Review the brief', 'Add a waiting list']);
    expect([tools.brief.skeleton, briefReady(tools.brief), t.recorded]).toEqual([0, true, 1]);
    expect(logs).toContain('wrap-up: the skeleton still had problems after two send-backs, so the brief is written with skeleton 0');
  });

  test('the fallback is only for the skeleton: two send-backs for anything else, or below the line, leave it as it is', async () => {
    const raw = harbourSkeleton();
    raw.app.oneLiner = REQUEST;
    const a = setup(raw);
    for (let i = 0; i < 2; i++) expect((await call(a.t.ask, wrap)).isError).toBe(true);
    expect((await call(a.t.ask, wrap)).isError).toBeUndefined();
    expect(a.events.map((e) => e.type)).toEqual(['ask']);   // no skeleton patch: the skeleton was fine
    expect(a.tools.brief.skeleton).toBe(1);
    const low = broken();
    low.rules = []; low.notifications = []; low.reports = []; low.demo.personas = []; low.design.direction = '';
    expect(coverage(low).total).toBeLessThan(APPROVE_AT);
    const c = setup(low);
    for (let i = 0; i < 2; i++) expect(say(await call(c.t.ask, wrap))).toContain('The brief is not ready to review yet: coverage is');
    await call(c.t.ask, wrap);
    expect(c.events.map((e) => e.type)).toEqual(['ask']);   // the question goes without the chip, and the skeleton stays to be put right
    expect(c.events[0].suggestions).toEqual(['Add a waiting list']);
    expect([c.tools.brief.skeleton, skeletonOff(low)]).toEqual([1, null]);
  });

  test('a Brief written before the skeleton (none, or 0) is held to nothing new about it, and is never switched', () => {
    for (const s of [undefined, 0] as const) {
      const b = { ...harbourSkeleton(), skeleton: s };
      b.actions[0].creates!.record = 'voucher';   // what would be a skeleton problem is none of its business
      expect([skeletonLeft(b), skeletonOff(b), lint(b).some((x) => x.section === 'Data model'), compileSkeleton(b)]).toEqual([[], null, false, null]);
      expect(wrapGaps(b, signInAsked, 'x')).toEqual([]);
      expect(appContext(b, 1, signInAsked, 'x')).not.toContain('skeleton checks');
    }
  });
});
