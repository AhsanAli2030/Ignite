import { describe, expect, test } from 'bun:test';
import { Prisma } from '../src/prisma/client';
import { applyPick, askedOf } from '../src/studio/interview-ask';
import { ProjectsController } from '../src/studio/projects.controller';
import { FIRST_QUESTION } from '../src/studio/projects.service';
import { SITE_FIRST_QUESTION } from '../src/studio/site/site-interview.service';
import { controlFault } from '../src/studio/shared';

const DECIDE = 'Decide for me';

/** What the API keeps of the `ask` line the interviewer printed (the page can draw what the control keeps, and "Decide for me" is one more on a choice and a words). */
describe('the answers the API keeps of a question', () => {
  const kept = (e: Record<string, unknown>) => askedOf({ question: 'Which?', ...e }, 'Which?', 'rules');

  test('a choice of 4 and a words of 3 keep their "Decide for me" and its second line: it is the one more the control counts', () => {
    const choice = kept({ suggestions: ['A', 'B', 'C', 'D', DECIDE], details: [null, null, null, null, 'Studio picks'], control: { kind: 'choice' } });
    expect(choice).toMatchObject({ suggestions: ['A', 'B', 'C', 'D', DECIDE], details: [null, null, null, null, 'Studio picks'], control: { kind: 'choice' } });
    const words = kept({ suggestions: ['A', 'B', 'C', DECIDE], control: { kind: 'words' } });
    expect(words).toMatchObject({ suggestions: ['A', 'B', 'C', DECIDE], control: { kind: 'words' } });
    expect(kept({ suggestions: ['A', 'B', 'C', 'D', DECIDE] }).suggestions).toHaveLength(5);   // no control named is a choice
  });

  test('a kind keeps what it keeps: a choice of 6 is cut to 4, a scale of 5 stays whole, a number has none', () => {
    expect(kept({ suggestions: ['A', 'B', 'C', 'D', 'E', 'F'], control: { kind: 'choice' } }).suggestions).toEqual(['A', 'B', 'C', 'D']);
    expect(kept({ suggestions: ['A', 'B', 'C', 'D', 'E'], control: { kind: 'scale', at: 1 } })).toMatchObject({ suggestions: ['A', 'B', 'C', 'D', 'E'], control: { kind: 'scale', at: 1 } });
    expect(kept({ suggestions: ['A', 'B'], control: { kind: 'number', min: 1, max: 9, step: 1, value: 3, unit: 'days' } })).toMatchObject({ suggestions: [], control: { kind: 'number' } });
  });
});

/** The opening question is stored with the control it is drawn with: both are open-ended, so `words` (the page would guess a single pick otherwise). */
describe('the fixed opening questions', () => {
  test.each([['an app’s', 'APP', FIRST_QUESTION], ['a website’s', 'SITE', SITE_FIRST_QUESTION]] as const)('%s is stored by the controller with `words`, which its answers keep to', async (_, kind, question) => {
    const stored: Record<string, unknown>[] = [];
    const projects = { addMessage: async (_id: string, m: Record<string, unknown>) => { stored.push(m); } };
    const controller = new ProjectsController(projects as never, { ready: () => false } as never, ...(Array(8).fill({}) as [never, never, never, never, never, never, never, never]));
    await (controller as unknown as { openInterview: (p: unknown, run: { end: () => void }) => Promise<void> }).openInterview({ id: 'p1', slug: 'p', kind }, { end: () => undefined });
    expect(stored).toEqual([{ role: 'STUDIO', text: question.text, dimension: 'purpose', suggestions: question.suggestions, control: { kind: 'words' } }]);
    expect(controlFault(stored[0].control, question.suggestions)).toBeNull();   // at most 3 answers to start from, and a "Decide for me" one more
  });
});

/** The rows of a question and its answer, as `applyPick` reads them. */
const original = [[{ path: 'rules.-', value: { text: 'No double bookings', kind: 'validation' } }], [{ path: 'rules.-', value: { text: 'A late fee is £20', kind: 'validation' } }], [{ path: 'app.audience', value: 'Front desks' }]];
const rowsOf = (answer: string, control: unknown = { kind: 'choice' }) => [
  { id: 'q', role: 'STUDIO' as const, text: 'Which?', suggestions: ['A', 'B', 'C'], effects: original as unknown, control },
  { id: 'a', role: 'PERSON' as const, text: answer, suggestions: [] as unknown, effects: null as unknown, control: null as unknown },
];

/**
 * A pick is applied once, whatever fails: the question's effects are cleared first (the set is claimed), written next, and sent only when the write has succeeded.
 * `calls` is what happened, in order: `clear`, `restore`, `write`, `emit`.
 */
function pickWorld(over: { clear?: boolean; write?: boolean; restore?: boolean } = {}) {
  const calls: string[] = [], logs: string[] = [], restored: unknown[] = [];
  const db = {
    message: {
      update: async ({ data }: { where: { id: string }; data: { effects: unknown } }) => {
        const clearing = data.effects === Prisma.DbNull;
        calls.push(clearing ? 'clear' : 'restore');
        if (clearing ? over.clear : over.restore) throw new Error(clearing ? 'the clear failed' : 'the restore failed');
        if (!clearing) restored.push(data.effects);
      },
    },
  };
  const write = async (patches: unknown[]) => { calls.push('write'); if (over.write) throw new Error('the brief is busy'); return patches; };
  const run = (answer: string, pick: Parameters<typeof applyPick>[2], control?: unknown) =>
    applyPick(db as never, rowsOf(answer, control), pick, write as never, () => { calls.push('emit'); }, (why) => logs.push(why));
  return { calls, logs, restored, run };
}

describe('a pick is claimed before it is written, and sent only once it is', () => {
  test('the effects are cleared first, then written, then sent: one patch each', async () => {
    const w = pickWorld();
    expect(await w.run('B', { message: 'q', option: 1 })).toEqual({ option: 1, applied: original[1] });
    expect(w.calls).toEqual(['clear', 'write', 'emit']);
  });

  test('a multi’s sets are claimed and written once, in the order of the options, and sent after', async () => {
    const w = pickWorld();
    expect(await w.run('A, C', { message: 'q', options: [2, 0] }, { kind: 'multi', on: [] })).toEqual({ options: [0, 2], applied: [...original[0], ...original[2]] });
    expect(w.calls).toEqual(['clear', 'write', 'emit', 'emit']);
  });

  test('a write that fails puts the effects back and sends nothing: the answer is read as typed, and a later pick can still apply them', async () => {
    const w = pickWorld({ write: true });
    expect(await w.run('B', { message: 'q', option: 1 })).toBeNull();
    expect(w.calls).toEqual(['clear', 'write', 'restore']);
    expect(w.restored).toEqual([original]);   // as they were
    expect(w.logs).toEqual(['the brief is busy']);
  });

  test('effects that cannot be put back are logged and the answer is still read as typed, with nothing sent', async () => {
    const w = pickWorld({ write: true, restore: true });
    expect(await w.run('B', { message: 'q', option: 1 })).toBeNull();
    expect(w.calls).toEqual(['clear', 'write', 'restore']);
    expect(w.logs).toEqual(['the brief is busy', 'the effects of message q could not be put back: the restore failed']);
  });

  test('a clear that fails stops the pick before anything is written or sent, so a retry cannot apply a set twice', async () => {
    const w = pickWorld({ clear: true });
    await expect(w.run('B', { message: 'q', option: 1 })).rejects.toThrow('the clear failed');
    expect(w.calls).toEqual(['clear']);
  });

  test('a pick that is read as typed claims nothing: no clear, no write', async () => {
    for (const [answer, pick] of [['Something else', { message: 'q', option: 1 }], ['B', { message: 'other', option: 1 }], ['B', null], ['B', { message: 'q', value: 3 }]] as const) {
      const w = pickWorld();
      expect(await w.run(answer, pick as never)).toBeNull();
      expect(w.calls).toEqual([]);
    }
    const none = pickWorld();   // "None of these" writes nothing and so claims nothing
    expect(await none.run('None of these', { message: 'q', options: [] }, { kind: 'multi', on: [] })).toEqual({ options: [], applied: [] });
    expect(none.calls).toEqual([]);
  });
});
