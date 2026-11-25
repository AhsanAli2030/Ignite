import { describe, expect, test } from 'bun:test';
import { batchQuestionSchema, briefReady, emptyBrief, type BatchQuestion } from 'studio-shared';
import { answersFor, bench, callsSaid, noRun, readLine, report, said, type PlanInput, type Run } from '../src/interview-bench';
import { harbourSkeleton } from './skeleton-fixture';

/**
 * The bench's dry parts, with no Claude: the end report, the answer policy, reading a run's lines, and the interview run on a scripted stand-in for
 * interviewer.ts. The real run (`bun studio/builder/src/interview-bench.ts`) spawns interviewer.ts once a run; the loop around it is the same code.
 */
const q = (raw: Record<string, unknown>): BatchQuestion => batchQuestionSchema.parse({ dimension: 'rules', ...raw });
const missed = q({ id: 'missedVisits', header: 'Missed visits', question: 'What happens after a missed visit?', control: { kind: 'choice' }, suggestions: [{ label: 'They rebook themselves' }, { label: 'A fee is charged' }], pick: 1 });
const hears = q({ id: 'whoHears', header: 'Who hears', question: 'Who hears about a missed visit?', control: { kind: 'multi', on: [0, 2] }, suggestions: [{ label: 'The patient' }, { label: 'The physio' }, { label: 'The front desk' }] });
const firm = q({ id: 'cancelRule', header: 'Cancelling', question: 'How firm is the cancellation rule?', control: { kind: 'scale', at: 1 }, suggestions: [{ label: 'Flexible' }, { label: 'A day’s notice' }, { label: 'Strict' }] });
const length = q({ id: 'firstVisit', header: 'First visit', question: 'How long is a first visit?', control: { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' } });
const rule = (text: string) => ({ path: 'rules.-', value: { text, kind: 'validation' } });

describe('the report', () => {
  test('a Brief written with the skeleton the prompt asks for: skeleton 1, nothing refused, both generators run, and its counts', () => {
    const r = report(harbourSkeleton());
    expect(r.skeleton).toBe(1);
    expect(r.checkSkeleton).toEqual([]);
    expect(r.generator).toEqual([]);
    expect([r.compileSchema, r.compileWorkflows]).toEqual(['ran', 'ran']);
    expect(r.counts).toEqual({ roles: 4, tables: 4, workflows: 4, screens: 11 });
    expect(r.ready).toBe(true);
    expect(said(null, harbourSkeleton())).toContain('checkSkeleton: no problems');
  });

  test('a skeleton that does not check says what, and the generator schemas are not read', () => {
    const b = harbourSkeleton();
    b.actions[0].creates!.record = 'voucher';
    const r = report(b);
    expect(r.checkSkeleton).toEqual(['actions.bookAppointment: creates "voucher", which isn\'t a record']);
    expect(r.generator).toBeNull();
    expect(said(null, b)).toContain('generator schemas: not read');
  });

  test('a Brief with no skeleton is reported as one', () => {
    expect(report(emptyBrief()).skeleton).toBeNull();
    expect(said(null, emptyBrief())).toContain('skeleton: not 1 (none)');
  });
});

describe('the answer policy', () => {
  test('blank sends no answer at all: every question keeps Studio’s pick, as Let Studio decide does', () => {
    expect(answersFor([missed, hears, firm, length], 'blank')).toEqual([]);
  });

  test('picks sends Studio’s own pick of each as the person’s: a choice’s pick, a multi’s proposed answers, a scale’s stop, a number’s value', () => {
    expect(answersFor([missed, hears, firm, length], 'picks')).toEqual([
      { id: 'missedVisits', selected: ['A fee is charged'], other: '' },
      { id: 'whoHears', selected: ['The patient', 'The front desk'], other: '' },
      { id: 'cancelRule', selected: ['A day’s notice'], other: '' },
      { id: 'firstVisit', selected: [], value: 45, other: '' },
    ]);
  });
});

describe('a run’s lines', () => {
  test('patches, one call per coverage line with the parts it wrote, the read-back, what was noted, the round, the end and the usage are gathered; a line that is not JSON is skipped', () => {
    const r = noRun(), current: string[] = [];
    const lines = [
      { type: 'say', text: 'A booking app ' }, { type: 'say', text: 'for six clinics.' },
      { type: 'noted', text: 'Named it Harbour' },
      { type: 'brief.patch', path: 'skeleton', value: 1 }, { type: 'brief.patch', path: 'app.name', value: 'Harbour' }, { type: 'brief.patch', path: 'modules', value: [] }, { type: 'coverage', total: 20 },
      { type: 'brief.patch', path: 'records.-', value: { key: 'visit' } }, { type: 'brief.patch', path: 'lifecycles.-', value: { record: 'visit' } }, { type: 'coverage', total: 60 },
      { type: 'questions', recap: 'Got it.', questions: [missed, { id: 'broken' }] },
      { type: 'usage', turns: 4, costUsd: 0.25, spend: [{ model: 'm', input: 10, output: 5, cacheRead: 100, cacheWrite: 20, costUsd: 0.25 }] },
    ].map((e) => JSON.stringify(e));
    for (const line of [...lines, 'not json']) readLine(r, current, line);
    expect(r.said).toBe('A booking app for six clinics.');
    expect(r.noted).toEqual(['Named it Harbour']);
    expect(r.patches.map((p) => p.path)).toEqual(['skeleton', 'app.name', 'modules', 'records.-', 'lifecycles.-']);
    expect(r.calls).toEqual([['skeleton', 'app', 'modules'], ['records', 'lifecycles']]);
    expect(callsSaid(r.calls)).toBe('2 update_brief calls (skeleton,app,modules → records,lifecycles)');
    expect(r.questions).toEqual([]);   // a round with a question that does not read is not one the card could draw
    expect(r.recap).toBe('Got it.');
    expect([r.costUsd, r.modelTurns, r.spend.length]).toEqual([0.25, 4, 1]);
    const end = noRun();
    readLine(end, [], JSON.stringify({ type: 'finish', summary: 'Bookings for six clinics.', decided: ['Patients sign up themselves', 7], ready: true }));
    expect(end.finish).toEqual({ summary: 'Bookings for six clinics.', decided: ['Patients sign up themselves'], ready: true });
  });
});

describe('the interview, on a scripted interviewer', () => {
  const spend = [{ model: 'm', input: 100, output: 10, cacheRead: 1000, cacheWrite: 50, costUsd: 0.01 }];
  const run = (r: Partial<Run>): Run => ({ ...noRun(), spend, costUsd: 0.01, modelTurns: 3, seconds: 2, ...r });

  test('an open run that asks two questions, then an answers run with the round and the policy’s answers, which finishes: two runs, their inputs, the totals and the report', async () => {
    const inputs: PlanInput[] = [], lines: string[] = [];
    const runs = [
      run({ patches: [{ path: 'skeleton', value: 1 }, { path: 'app.oneLiner', value: 'Repairs for rented flats.' }, rule('Tenants report with photos')], calls: [['skeleton', 'app'], ['rules']], questions: [missed, hears], recap: 'Repairs for 120 flats.' }),
      run({ patches: [rule('A missed visit costs a fee')], calls: [['rules']], finish: { summary: 'Tenants report repairs; contractors fix them.', decided: ['Tenants sign up themselves'], ready: false } }),
    ];
    const r = await bench('repairs app for my flats', { run: async (input) => { inputs.push(structuredClone(input)); return runs.shift()!; }, answers: 'picks', say: (l) => lines.push(l) });
    expect(inputs.map((i) => [i.mode, i.version, i.description])).toEqual([['open', 1, 'repairs app for my flats'], ['answers', 2, 'repairs app for my flats']]);
    expect(inputs[0]).toMatchObject({ batch: null, legacy: [] });
    expect(inputs[0].brief.app.oneLiner).toBe('repairs app for my flats');   // the Brief starts as the API makes one: the request as its one-liner
    // the answers run reads the round and the answers, over the Brief the open run wrote
    expect(inputs[1].batch).toEqual({ questions: [missed, hears], answers: [{ id: 'missedVisits', selected: ['A fee is charged'], other: '' }, { id: 'whoHears', selected: ['The patient', 'The front desk'], other: '' }], note: '' });
    expect([inputs[1].brief.skeleton, inputs[1].brief.app.oneLiner]).toEqual([1, 'Repairs for rented flats.']);
    expect(r.brief.rules.map((x) => x.text)).toEqual(['Tenants report with photos', 'A missed visit costs a fee']);
    expect([r.questions.length, r.finish?.ready, r.runs.length]).toEqual([2, false, 2]);
    expect(r.tokens).toEqual({ input: 200, output: 20, cacheRead: 2000, cacheWrite: 100 });
    expect([r.costUsd, r.seconds]).toEqual([0.02, 4]);
    expect(lines).toEqual([
      'open · 2 update_brief calls (skeleton,app → rules) · asked 2: Missed visits, Who hears · 100 in · 10 out · 1000 cache read · 50 cache write · $0.010 · 2s',
      'answers 1 · 1 update_brief call (rules) · finished, not ready · 100 in · 10 out · 1000 cache read · 50 cache write · $0.010 · 2s',
    ]);
    const end = said(r, r.brief);
    expect(inputs[1]).toMatchObject({ round: 1, earlier: [] });
    for (const l of ['rounds: 1 (round 1: 2)', "questions asked: 2 (Missed visits, Who hears), answered with Studio's picks sent as the person's", 'update_brief calls: open 2 · answers 1 1', 'seconds: open 2s · answers 1 2s · $: open 0.010 · answers 1 0.010', 'finished: yes · ready: no', 'decided: Tenants sign up themselves', 'modules: 0', 'total: 200 in · 20 out · 2000 cache read · 100 cache write · $0.020 · 4s over 2 runs', 'skeleton: 1', 'compileSchema: ran · compileWorkflows: ran', 'counts: 0 roles']) expect(end).toContain(l);
    expect(briefReady(r.brief)).toBe(false);
  });

  test('blank answers send the round with no answers; an open run that finishes asks nothing and is the only run; one that ends with neither is the only run too', async () => {
    const inputs: PlanInput[] = [];
    const asked = [run({ questions: [missed] }), run({ finish: { summary: 'x', decided: [], ready: true } })];
    await bench('x', { run: async (input) => { inputs.push(structuredClone(input)); return asked.shift()!; }, answers: 'blank' });
    expect(inputs[1].batch).toEqual({ questions: [missed], answers: [], note: '' });
    expect(said(await bench('x', { run: async () => run({ questions: [missed] }), answers: 'blank' }), emptyBrief())).toContain('answered blank (Studio keeps its picks)');
    const done = await bench('x', { run: async () => run({ finish: { summary: 'All of it.', decided: [], ready: true } }), answers: 'blank' });
    expect([done.runs.length, done.questions.length, done.answers, done.finish?.ready]).toEqual([1, 0, null, true]);
    expect(said(done, done.brief)).toContain('questions asked: 0\n');
    expect(said(done, done.brief)).toContain('rounds: 0\n');
    const none = await bench('x', { run: async () => run({ error: 'Studio stopped before it finished the brief. Try again.', exit: 2 }), answers: 'blank' });
    expect([none.runs.length, none.finish]).toEqual([1, null]);
    expect(said(none, none.brief)).toContain('finished: no');
  });

  test('a follow-up round is answered too, with round 1 beside it; a round asked past the second is never answered: at most three runs', async () => {
    const inputs: PlanInput[] = [];
    const runs = [run({ questions: [missed] }), run({ questions: [hears] }), run({ finish: { summary: 'x', decided: [], ready: true } })];
    const r = await bench('x', { run: async (input) => { inputs.push(structuredClone(input)); return runs.shift()!; }, answers: 'blank' });
    expect(inputs.map((i) => [i.mode, i.round ?? 0])).toEqual([['open', 0], ['answers', 1], ['answers', 2]]);
    expect(inputs[2].batch).toEqual({ questions: [hears], answers: [], note: '' });
    expect(inputs[2].earlier).toEqual([{ questions: [missed], answers: [], note: '' }]);
    expect([r.rounds.length, r.questions.map((q) => q.id), r.finish?.ready]).toEqual([2, ['missedVisits', 'whoHears'], true]);
    expect(said(r, r.brief)).toContain('rounds: 2 (round 1: 1 · round 2: 1)');
    const always = await bench('x', { run: async () => run({ questions: [missed] }), answers: 'blank' });
    expect([always.runs.length, always.rounds.length]).toEqual([3, 2]);
  });
});
