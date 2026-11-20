import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { briefSchema, emptyBrief, emptySiteBrief } from '../src/studio/shared';
import { asked, events, install, msg, reset, rule, run, world } from './interview-harness';

/**
 * Answer previews (item 5), on plain inputs (see interview-harness.ts): the question is saved and sent the moment the interviewer asks it,
 * while it is still writing what each suggestion would do; those effects are stored and sent when they come; a picked suggestion's effects
 * are applied before the run, when they still apply, and an answer is read as typed in every other case.
 */
beforeAll(install);
beforeEach(reset);

const ask = { type: 'ask', question: 'What must never happen?', dimension: 'rules', suggestions: ['A double booking', 'A late fee'], label: 'What must never happen?', about: '' };
const first = [{ path: 'rules.-', value: rule('No double bookings') }];
const second = [{ path: 'rules.-', value: rule('A late fee is £20') }, { path: 'app.audience', value: 'Front desks' }];
const effects = { type: 'effects', effects: [first, second] };
const usage = { type: 'usage', turns: 3, costUsd: 0.01, spend: [{ model: 'm', inputTokens: 1, outputTokens: 1 }] };
const question = { ...msg('STUDIO', 'What must never happen?', 3), suggestions: ['A double booking', 'A late fee'], label: 'x', effects: [first, second] };
const picked = (i: number, over: Partial<typeof question> = {}) => [msg('PERSON', 'Bookings', 0), msg('STUDIO', 'Who uses it?', 1), msg('PERSON', 'Front desk', 2), { ...question, ...over }, msg('PERSON', question.suggestions[i], 4)];
const types = (got: { type: string }[]) => got.map((e) => e.type);
const until = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 5)); };

describe('the question comes first, its previews after', () => {
  test('the question is saved and sent while the run is still going; the previews follow, stored and sent', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.hang = true;
    run.lines = [{ type: 'brief.patch', path: 'app.name', value: 'Harbour' }, ask, effects];
    const { got, emit } = events();
    let over = false;
    const turn = w.svc().turn(w.project, emit).then((m) => { over = true; return m; });
    await until(() => got.some((e) => e.type === 'question.effects'));
    expect(over).toBe(false);   // the process has not ended
    expect(types(got).filter((t) => t !== 'question.delta')).toEqual(['brief.patch', 'question.done', 'question.effects']);
    expect(got[0]).not.toHaveProperty('saved');   // only a pick's stored effects are saved before the run
    expect(got.indexOf(got.find((e) => e.type === 'question.done')!)).toBeLessThan(got.findIndex((e) => e.type === 'question.effects'));
    expect(briefSchema.parse(w.brief.data).app.name).toBe('Harbour');   // the patches so far were saved before the question
    expect(w.created).toHaveLength(1);
    expect(got.at(-1)).toEqual({ type: 'question.effects', id: 'm99', effects: [first, second] });
    expect(w.effects.m99).toEqual([first, second]);
    run.release!();
    expect((await turn).id).toBe('m99');
  });

  test('a set that does not read is null on its own; the others are kept', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [ask, { type: 'effects', effects: [[{ path: 3 }], second] }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(w.effects.m99).toEqual([null, second]);
    expect(got.at(-1)).toEqual({ type: 'question.effects', id: 'm99', effects: [null, second] });
  });

  test('no usable previews: nothing stored, nothing sent', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [ask, { type: 'effects', effects: 'nope' }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(w.effects).toEqual({});
    expect(types(got)).not.toContain('question.effects');
  });

  test('an effects line without a question before it is ignored', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [effects];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);   // the run ended without asking: Studio's own question
    expect(types(got)).not.toContain('question.effects');
    expect(w.effects).toEqual({});
  });

  test('the person leaves after the question: the turn stands, the run is not stopped, and the previews are still stored', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.hang = true;
    run.lines = [ask];
    const ctrl = new AbortController();
    const { got, emit } = events();
    const turn = w.svc().turn(w.project, emit, ctrl.signal);
    await until(() => got.some((e) => e.type === 'question.done'));
    ctrl.abort();
    run.feeds[0](effects);
    await until(() => 'm99' in w.effects);
    expect(run.killed).toBe(0);
    expect(w.effects.m99).toEqual([first, second]);
    run.release!();
    expect((await turn).id).toBe('m99');   // no "cancelled"
  });

  test('the person leaves before the question: nothing is saved, nothing asked, and the run is stopped', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.hang = true;
    const ctrl = new AbortController();
    const turn = w.svc().turn(w.project, events().emit, ctrl.signal).catch((e) => e);
    await until(() => run.started.length > 0);
    ctrl.abort();
    expect((await turn).message).toBe('The answer was cancelled.');
    expect(run.killed).toBeGreaterThan(0);
    expect(w.created).toEqual([]);
  });

  test('a brief that will not take the patches stops the run and fails the turn: the question is not made', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.hang = true;
    run.lines = [{ type: 'brief.patch', op: 'remove', path: 'rules.0', match: 'Words nobody wrote' }, ask];
    const err = await w.svc().turn(w.project, events().emit).catch((e) => e);
    expect(err.code).toBe('unsaved');
    expect(run.killed).toBeGreaterThan(0);
    expect(w.created).toEqual([]);
  });

  test('a run that takes too long after the question was saved is stopped, and the turn still stands', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.hang = true;
    run.lines = [ask];
    const m = await w.svc(40).turn(w.project, events().emit);
    expect(m.id).toBe('m99');
    expect(run.killed).toBeGreaterThan(0);
  });

  test.each([['an app', 'APP'], ['a website', 'SITE']] as const)('the previews cannot be stored once the question is kept (%s): the turn stands, no error is sent, the cause is logged with the message’s id, and nothing about the previews is sent', async (_, kind) => {
    const rows = kind === 'APP' ? asked.slice(0, 3) : [msg('PERSON', 'A site for a bakery', 0), msg('STUDIO', 'Who is it for?', 1, 'audience'), msg('PERSON', 'People nearby', 2)];
    const w = world(kind, rows, kind === 'APP' ? emptyBrief() : emptySiteBrief());
    w.failStoring = true;
    run.hang = true;
    run.lines = [kind === 'APP' ? ask : { type: 'ask', question: 'Which pages?', dimension: 'pages', suggestions: ['About'] }, { type: 'effects', effects: [kind === 'APP' ? first : [{ path: 'site.audience', value: 'Locals' }]] }, usage];
    const warns: string[] = [];
    const svc = w.svc();
    (svc as unknown as { log: { warn: (m: string) => void } }).log.warn = (m) => { warns.push(m); };
    const { got, emit } = events();
    const turn = svc.turn(w.project, emit);
    await until(() => warns.length > 0);
    expect(run.killed).toBe(0);   // the run is not stopped for it: it still reports its usage
    run.release!();
    expect((await turn).id).toBe('m99');
    await new Promise((r) => setTimeout(r, 0));
    expect(w.usage).toHaveLength(1);   // and it reported its usage
    expect(types(got)).toContain('question.done');
    expect(types(got)).not.toContain('question.effects');
    expect(types(got)).not.toContain('error');
    expect(w.effects).toEqual({});
    expect(warns).toEqual([expect.stringContaining('the previews of message m99 were not stored: the database is not there')]);
  });

  test('a website’s turn does the same: its question first, its previews stored and sent', async () => {
    const siteRows = [msg('PERSON', 'A site for a bakery', 0), msg('STUDIO', 'Who is it for?', 1, 'audience'), msg('PERSON', 'People nearby', 2)];
    const w = world('SITE', siteRows, emptySiteBrief());
    const set = [{ path: 'site.audience', value: 'Locals' }];
    run.hang = true;
    run.lines = [{ type: 'ask', question: 'Which pages?', dimension: 'pages', suggestions: ['About', 'Contact'] }, { type: 'effects', effects: [set] }];
    const { got, emit } = events();
    const turn = w.svc().turn(w.project, emit);
    await until(() => got.some((e) => e.type === 'question.effects'));
    expect(got.at(-1)).toEqual({ type: 'question.effects', id: 'm99', effects: [set, null] });
    expect(w.effects.m99).toEqual([set, null]);
    run.release!();
    await turn;
  });
});

describe('a picked suggestion', () => {
  test('its effects are applied before the run and sent at once; the interviewer is told, on the brief as it now is', async () => {
    const w = world('APP', picked(1), emptyBrief());
    run.lines = [ask];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit, undefined, { message: 'm3', option: 1 });
    expect(types(got).slice(0, 2)).toEqual(['brief.patch', 'brief.patch']);
    expect(got.slice(0, 2)).toEqual([{ type: 'brief.patch', ...second[0], saved: true }, { type: 'brief.patch', ...second[1], saved: true }]);   // saved: a page that joins the run has them in the brief it reads
    const b = briefSchema.parse(w.brief.data);
    expect(b.rules.map((r) => r.text)).toEqual(['A late fee is £20']);
    expect(b.app.audience).toBe('Front desks');
    expect(w.brief.rev).toBe(1);   // one write for the pick
    const input = run.started[0].input as { brief: { rules: unknown[] }; picked?: { option: number; applied: unknown[] }; answer: string };
    expect(input.picked).toEqual({ option: 1, applied: second });
    expect(input.brief.rules).toHaveLength(1);   // the model reads the brief with the effects in it
    expect(input.answer).toBe('A late fee');
    expect(w.effects.m3).toEqual({ option: 1, applied: second });   // the previews are gone and what was applied is kept in their place: a retry applies nothing twice
  });

  test('then the turn goes on: the interviewer’s own patches and its question are saved after them', async () => {
    const w = world('APP', picked(0), emptyBrief());
    run.lines = [{ type: 'brief.patch', path: 'app.name', value: 'Harbour' }, ask];
    await w.svc().turn(w.project, events().emit, undefined, { message: 'm3', option: 0 });
    const b = briefSchema.parse(w.brief.data);
    expect(b.rules.map((r) => r.text)).toEqual(['No double bookings']);
    expect(b.app.name).toBe('Harbour');
    expect(w.brief.rev).toBe(2);
    expect(w.created).toHaveLength(1);
  });

  test.each([
    ['effects that were not written yet (the run was still going)', picked(0, { effects: null }), { message: 'm3', option: 0 }],
    ['a set the suggestion has none of', picked(0, { effects: [null, second] }), { message: 'm3', option: 0 }],
    ['a different message than the one answered', picked(0), { message: 'm1', option: 0 }],
    ['an option the question does not have', picked(0), { message: 'm3', option: 7 }],
    ['words that are not the suggestion as written', [...picked(0).slice(0, 4), msg('PERSON', 'Something else', 4)], { message: 'm3', option: 0 }],
    ['no pick at all', picked(0), null],
  ])('%s: the answer is read as typed, with no error and nothing applied', async (_, rows, pick) => {
    const w = world('APP', rows, emptyBrief());
    run.lines = [ask];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit, undefined, pick);
    expect(types(got)).not.toContain('brief.patch');
    expect(briefSchema.parse(w.brief.data).rules).toEqual([]);
    expect(w.brief.rev).toBe(0);
    expect((run.started[0].input as { picked?: unknown }).picked).toBeUndefined();
    expect(got.at(-1)).toMatchObject({ type: 'question.done' });
  });

  test('effects that no longer apply (an edit landed since): typed, no error, nothing half applied', async () => {
    const stale = [[{ op: 'remove', path: 'rules.0', match: 'A rule that is gone' }], first];
    const w = world('APP', picked(0, { effects: stale }), emptyBrief());
    run.lines = [ask];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit, undefined, { message: 'm3', option: 0 });
    expect(types(got)).not.toContain('brief.patch');
    expect(w.brief.rev).toBe(0);
    expect((run.started[0].input as { picked?: unknown }).picked).toBeUndefined();
    expect(w.effects.m3).toEqual(stale);   // claimed, then put back as they were when the write was refused: the message's effects are what they were
  });

  test('a pick applies only the latest STUDIO message’s effects: the old run’s effects land on its own, older message and are never applied', async () => {
    // run 1 asks (m99) and is still writing its previews when the person picks: that pick finds no effects and is typed
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.hang = true;
    run.lines = [ask];
    const { got, emit } = events();
    const turn1 = w.svc().turn(w.project, emit);
    await until(() => got.some((e) => e.type === 'question.done'));
    const release1 = run.release!;
    run.hang = false;
    run.lines = [];
    const row = { ...msg('STUDIO', 'What must never happen?', 3), id: 'm99', suggestions: ['A double booking', 'A late fee'], effects: null as unknown };
    w.rows.splice(0, w.rows.length, ...asked.slice(0, 3), row, msg('PERSON', 'A double booking', 4));
    const pick = events();
    await w.svc().turn(w.project, pick.emit, undefined, { message: 'm99', option: 0 });
    expect(types(pick.got)).not.toContain('brief.patch');
    expect((run.started[1].input as { picked?: unknown }).picked).toBeUndefined();   // typed
    // the old run's previews arrive now: stored on m99, applied by nobody
    run.feeds[0](effects);
    await until(() => 'm99' in w.effects);
    expect(w.effects.m99).toEqual([first, second]);
    expect(briefSchema.parse(w.brief.data).rules).toEqual([]);
    // a later pick of m99, once a newer STUDIO message exists, is typed as well
    const newer = { ...msg('STUDIO', 'Next?', 5), suggestions: ['A double booking'], effects: null as unknown };
    w.rows.splice(0, w.rows.length, ...asked.slice(0, 3), { ...row, effects: [first, second] }, msg('PERSON', 'A double booking', 4), newer, msg('PERSON', 'A double booking', 6));
    const later = events();
    await w.svc().turn(w.project, later.emit, undefined, { message: 'm99', option: 0 });
    expect(types(later.got)).not.toContain('brief.patch');
    expect(briefSchema.parse(w.brief.data).rules).toEqual([]);
    release1();
    await turn1;
  });

  test('a website picks the same way, over its own brief', async () => {
    const set = [{ path: 'site.audience', value: 'Locals' }];
    const q = { ...msg('STUDIO', 'Who is it for?', 1, 'audience'), suggestions: ['Locals', 'Tourists'], effects: [set, null] };
    const w = world('SITE', [msg('PERSON', 'A site for a bakery', 0), q, msg('PERSON', 'Locals', 2)], emptySiteBrief());
    run.lines = [{ type: 'ask', question: 'Which pages?', dimension: 'pages', suggestions: ['About'] }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit, undefined, { message: 'm1', option: 0 });
    expect(got[0]).toEqual({ type: 'brief.patch', ...set[0], saved: true });
    expect((w.brief.data as { site: { audience: string } }).site.audience).toBe('Locals');
    expect((run.started[0].input as { picked: unknown }).picked).toEqual({ option: 0, applied: set });
  });
});

describe('a picked set of suggestions (a multi), and a number', () => {
  const third = [{ path: 'rules.-', value: rule('Walk-ins wait for a free slot') }];
  const multi = { ...msg('STUDIO', 'What must never happen?', 3), suggestions: ['A double booking', 'A late fee', 'A walk-in'], control: { kind: 'multi', on: [0] }, effects: [first, second, third] };
  const rowsFor = (answer: string, over: Record<string, unknown> = {}) => [msg('PERSON', 'Bookings', 0), msg('STUDIO', 'Who uses it?', 1), msg('PERSON', 'Front desk', 2), { ...multi, ...over }, msg('PERSON', answer, 4)];
  const typed = async (rows: ReturnType<typeof rowsFor>, pick: unknown) => {
    const w = world('APP', rows, emptyBrief());
    run.lines = [ask];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit, undefined, pick as never);
    expect(types(got)).not.toContain('brief.patch');
    expect(briefSchema.parse(w.brief.data).rules).toEqual([]);
    expect(w.brief.rev).toBe(0);
    expect((run.started.at(-1)!.input as { picked?: unknown }).picked).toBeUndefined();   // read as typed
    expect(got.at(-1)).toMatchObject({ type: 'question.done' });
    return w;
  };

  test('options [2, 0]: option 0’s set then option 2’s, in one write; sent at once, saved; the previews are replaced by what was applied; the interviewer is told, options ascending', async () => {
    const w = world('APP', rowsFor('A double booking, A walk-in'), emptyBrief());
    run.lines = [ask];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit, undefined, { message: 'm3', options: [2, 0] });
    expect(got.slice(0, 2)).toEqual([{ type: 'brief.patch', ...first[0], saved: true }, { type: 'brief.patch', ...third[0], saved: true }]);
    expect(briefSchema.parse(w.brief.data).rules.map((r) => r.text)).toEqual(['No double bookings', 'Walk-ins wait for a free slot']);
    expect(w.brief.rev).toBe(1);   // one write for the pick
    expect(w.effects.m3).toEqual({ options: [0, 2], applied: [...first, ...third] });   // the previews are gone and what was applied is kept in their place
    expect((run.started[0].input as { picked?: unknown }).picked).toEqual({ options: [0, 2], applied: [...first, ...third] });
  });

  test('a website picks a set the same way', async () => {
    const siteSet = [{ path: 'site.audience', value: 'Locals' }];
    const q = { ...msg('STUDIO', 'Who is it for?', 1, 'audience'), suggestions: ['Locals', 'Tourists'], control: { kind: 'multi', on: [] }, effects: [siteSet, [{ path: 'site.oneLiner', value: 'Fresh bread' }]] };
    const w = world('SITE', [msg('PERSON', 'A site for a bakery', 0), q, msg('PERSON', 'Locals, Tourists', 2)], emptySiteBrief());
    run.lines = [{ type: 'ask', question: 'Which pages?', dimension: 'pages', suggestions: ['About'] }];
    await w.svc().turn(w.project, events().emit, undefined, { message: 'm1', options: [1, 0] });
    expect((w.brief.data as { site: { audience: string; oneLiner: string } }).site).toMatchObject({ audience: 'Locals', oneLiner: 'Fresh bread' });
    expect((run.started[0].input as { picked: unknown }).picked).toMatchObject({ options: [0, 1] });
  });

  test('one picked option with no set: nothing is applied, the answer is read as typed', async () => {
    const w = await typed(rowsFor('A double booking, A walk-in', { effects: [first, second, null] }), { message: 'm3', options: [0, 2] });
    expect(w.effects.m3).toBeUndefined();   // the message's effects are untouched
  });

  test('a pick the question’s control cannot make is read as typed: not a multi, out of range, or words that are not the options’', async () => {
    await typed(rowsFor('A double booking, A late fee', { control: { kind: 'choice' } }), { message: 'm3', options: [0, 1] });
    await typed(rowsFor('A double booking, A late fee', { control: null }), { message: 'm3', options: [0, 1] });
    await typed(rowsFor('A double booking, A late fee'), { message: 'm3', options: [0, 7] });
    await typed(rowsFor('A double booking, A late fee'), { message: 'm3', options: [1, 1] });
    await typed(rowsFor('Both of those, please'), { message: 'm3', options: [0, 1] });
    await typed(rowsFor('A double booking'), { message: 'm1', options: [0] });
    await typed(rowsFor('A double booking'), { message: 'm3', option: 0 });   // a single option is not how a multi is answered
  });

  test('options [] ("None of these"): nothing is written, the turn runs, and the interviewer is told none was wanted', async () => {
    const w = world('APP', rowsFor('None of these'), emptyBrief());
    run.lines = [ask];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit, undefined, { message: 'm3', options: [] });
    expect(types(got)).not.toContain('brief.patch');
    expect(w.brief.rev).toBe(0);
    expect(w.effects).toEqual({});   // no write of any kind
    expect((run.started[0].input as { picked?: unknown }).picked).toEqual({ options: [], applied: [] });
    expect(got.at(-1)).toMatchObject({ type: 'question.done' });
    await typed(rowsFor('Nothing, really'), { message: 'm3', options: [] });   // not the words of none: typed
  });

  test('a value pick applies nothing: the answer is read as typed, and the interviewer reads "45 minutes" beside the question’s control', async () => {
    const number = { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' };
    const q = { ...msg('STUDIO', 'How long is a visit?', 3), control: number, effects: null as unknown };
    const w = world('APP', [msg('PERSON', 'Bookings', 0), msg('STUDIO', 'Who uses it?', 1), msg('PERSON', 'Front desk', 2), q, msg('PERSON', '45 minutes', 4)], emptyBrief());
    run.lines = [ask];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit, undefined, { message: 'm3', value: 45 });
    expect(types(got)).not.toContain('brief.patch');
    expect(w.brief.rev).toBe(0);
    const input = run.started[0].input as { picked?: unknown; answer: string; transcript: { control?: unknown }[] };
    expect(input.picked).toBeUndefined();
    expect(input.answer).toBe('45 minutes');
    expect(input.transcript[3].control).toEqual(number);
  });
});
