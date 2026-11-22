import { describe, expect, test } from 'bun:test';
import { briefReady, emptyBrief, type AskControl } from 'studio-shared';
import { answerFor, bench, report, said, type Asked, type Turn, type TurnInput } from '../src/interview-bench';
import { harbourSkeleton } from './skeleton-fixture';

/**
 * The bench's dry parts, with no Claude: the end report, the fixed answer policy, and the loop run on a scripted stand-in for interviewer.ts.
 * The real run (`bun studio/builder/src/interview-bench.ts`) spawns interviewer.ts once a turn; the loop around it is the same code.
 */
const asked = (question: string, suggestions: string[], control?: AskControl, details?: (string | null)[]): Asked => ({ question, lead: [], dimension: 'roles', suggestions, details: details ?? suggestions.map(() => null), ...(control ? { control } : {}) });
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
  test('a choice takes its first answer, with its second line; a scale its pick; previewed patches make it a pick', () => {
    expect(answerFor(asked('Who signs off?', ['The manager', 'Finance'], { kind: 'choice' }, ['Under £5,000', null]), [[rule('x')], null])).toEqual({ text: 'The manager', detail: 'Under £5,000', picked: { option: 0, applied: [rule('x')] } });
    expect(answerFor(asked('How firm?', ['Flexible', 'A day', 'Strict'], { kind: 'scale', at: 2 }), null)).toEqual({ text: 'Strict' });
  });
  test('a multi ticks what Studio proposes, a pick only when each ticked answer was previewed', () => {
    const q = asked('Which alerts?', ['Late job', 'New job', 'Weekly takings'], { kind: 'multi', on: [2, 0] });
    expect(answerFor(q, [[rule('a')], null, [rule('c')]])).toEqual({ text: 'Late job, Weekly takings', picked: { options: [0, 2], applied: [rule('a'), rule('c')] } });
    expect(answerFor(q, [[rule('a')], null, null])).toEqual({ text: 'Late job, Weekly takings' });
  });
  test('a number sends the value Studio proposes; a question with no answers is "You decide"', () => {
    expect(answerFor(asked('How long?', [], { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' }), null)).toEqual({ text: '45 minutes' });
    expect(answerFor(asked('Any look in mind?', [], { kind: 'words' }), null)).toEqual({ text: 'You decide' });
    expect(answerFor(asked('Anything else?', []), null)).toEqual({ text: 'You decide' });
  });
});

describe('the loop, on a scripted interviewer', () => {
  const turn = (t: Partial<Turn>): Turn => ({ asked: null, effects: null, patches: [], spend: [{ model: 'm', input: 100, output: 10, cacheRead: 1000, cacheWrite: 50, costUsd: 0.01 }], costUsd: 0.01, modelTurns: 3, error: null, exit: 0, seconds: 1, ...t });
  const script = (): Turn[] => [
    turn({ patches: [{ path: 'skeleton', value: 1 }, { path: 'app.oneLiner', value: 'Repairs for rented flats.' }], asked: asked('How do tenants get in?', ['They sign up themselves', 'I invite them'], { kind: 'choice' }), effects: [[rule('Tenants sign up')], null] }),
    turn({ asked: asked('Which alerts?', ['Late repair', 'New repair'], { kind: 'multi', on: [0, 1] }), effects: [[rule('late')], [rule('new')]] }),
    turn({ asked: asked('How many flats?', [], { kind: 'number', min: 10, max: 500, step: 10, value: 120, unit: 'flats' }) }),
    turn({ asked: asked('Is anything missing? It is ready to review.', ['Review the brief', 'Add a waiting list'], { kind: 'words' }) }),
  ];

  test('each turn reads the transcript, the answer and the pick the one before left, and it stops at the wrap-up', async () => {
    const inputs: TurnInput[] = [], lines: string[] = [], turns = script();
    const r = await bench('repairs app for my flats', { run: async (input) => { inputs.push(structuredClone(input)); return turns.shift()!; }, max: 30, say: (l) => lines.push(l) });
    expect(r.questions).toBe(4);
    expect(r.wrapped).toBe(true);
    expect(inputs.map((i) => i.answer)).toEqual(['repairs app for my flats', 'They sign up themselves', 'Late repair, New repair', '120 flats']);
    expect(inputs[0].transcript).toEqual([]);
    expect(inputs[1].picked).toEqual({ option: 0, applied: [rule('Tenants sign up')] });
    expect(inputs[2].picked).toEqual({ options: [0, 1], applied: [rule('late'), rule('new')] });
    expect(inputs[3].picked).toBeUndefined();
    expect(inputs[3].transcript.map((l) => l.role)).toEqual(['PERSON', 'STUDIO', 'PERSON', 'STUDIO', 'PERSON', 'STUDIO']);   // the latest answer is `answer`, not a line
    // the turn's patches and the picks are in the Brief the next turn reads
    expect(inputs[1].brief.skeleton).toBe(1);
    expect(inputs[3].brief.rules.map((x) => x.text)).toEqual(['Tenants sign up', 'late', 'new']);
    expect(r.tokens).toEqual({ input: 400, output: 40, cacheRead: 4000, cacheWrite: 200 });
    expect(r.costUsd).toBeCloseTo(0.04);
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain('100 in · 10 out · 1000 cache read · 50 cache write · $0.010');
    const end = said(r, r.brief);
    for (const l of ['questions asked: 4 (the last one is the wrap-up)', 'total: 400 in · 40 out · 4000 cache read · 200 cache write · $0.040 over 4 turns', 'skeleton: 1', 'compileSchema: ran · compileWorkflows: ran', 'counts: 0 roles']) expect(end).toContain(l);
    expect(briefReady(r.brief)).toBe(false);
  });

  test('a turn with no question ends it, and --max stops it with the last question unanswered', async () => {
    const none = await bench('x', { run: async () => turn({ error: 'The interviewer stopped.' }), max: 30 });
    expect([none.questions, none.wrapped, none.turns.length]).toEqual([0, false, 1]);
    const turns = script();
    const capped = await bench('x', { run: async () => turns.shift()!, max: 2 });
    expect([capped.questions, capped.wrapped, capped.turns.at(-1)?.reply]).toEqual([2, false, null]);
  });
});
