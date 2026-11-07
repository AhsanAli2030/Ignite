import { describe, expect, test } from 'bun:test';
import { InterviewError, interviewErrorEvent, saveTurn } from '../src/studio/interview-error';
import { writeBrief } from '../src/studio/brief-write';
import { BRIEF_UNSAVED, briefSchema, emptyBrief, applyPatch, coverage } from '../src/studio/shared';

/** An interview turn's patches go through writeBrief; when it cannot save them the turn fails, in an event the page can tell apart. */
const busyDb = (reads = { n: 0 }) => ({
  brief: {
    findFirst: async () => ({ id: 'b1', projectId: 'p1', version: 1, data: emptyBrief(), coverage: 0, rev: reads.n++, approvedAt: null, createdAt: new Date() }),
    updateMany: async () => ({ count: 0 }),   // another writer got there first, every time
  },
}) as never;

const save = () => writeBrief(busyDb(), 'p1', (cur) => {
  const next = applyPatch(briefSchema.parse(cur.data), { path: 'rules.-', value: { text: 'A', kind: 'validation' } });
  return { next, json: next as never, coverage: coverage(next).total };
});

describe('saveTurn', () => {
  test('writeBrief runs out of tries: the turn fails with the unsaved sentence and the cause is logged, not shown', async () => {
    const logged: string[] = [];
    const err = await saveTurn(save, (why) => logged.push(why)).catch((e) => e);
    expect(err).toBeInstanceOf(InterviewError);
    expect(err.code).toBe('unsaved');
    expect(err.message).toBe('Studio couldn’t save that to the brief.');
    expect(err.message).toBe(BRIEF_UNSAVED);
    expect(logged).toEqual(['Studio is changing this brief right now. Try again in a moment.']);
  });

  test('the stream gets the error event the page reads: the sentence and the code', async () => {
    const err = await saveTurn(save, () => undefined).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'Studio couldn’t save that to the brief.', code: 'unsaved' });
  });

  test('a brief that refuses the patches is the same failed turn, not a quiet one', async () => {
    const err = await saveTurn(async () => { throw new Error('rules.0: Required'); }, () => undefined).catch((e) => e);
    expect(err).toBeInstanceOf(InterviewError);
    expect(err.code).toBe('unsaved');
  });

  test('a save that works returns what was saved', async () => {
    expect(await saveTurn(async () => 7, () => { throw new Error('not logged'); })).toBe(7);
  });
});

describe('interviewErrorEvent', () => {
  test('an InterviewError keeps its own sentence, with no code; anything else gets a plain one', () => {
    expect(interviewErrorEvent(new InterviewError('The answer was cancelled.'))).toEqual({ type: 'error', message: 'The answer was cancelled.' });
    expect(interviewErrorEvent(new Error('ECONNRESET at 10.0.0.1'))).toEqual({ type: 'error', message: 'The interview stopped unexpectedly. Send your answer again.' });
  });
});
