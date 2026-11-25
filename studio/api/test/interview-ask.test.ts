import { describe, expect, test } from 'bun:test';
import { Prisma } from '../src/prisma/client';
import { applyPick, askedOf, transcriptOf } from '../src/studio/interview-ask';
import { ProjectsController } from '../src/studio/projects.controller';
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

/**
 * A website's opening question, when Claude can't write one, is stored with the control it is drawn with: it is open-ended, so `words` (the
 * page would guess a single pick otherwise). An app has no fixed opening question: its interview reads the description (InterviewService.read).
 */
describe('the fixed opening question', () => {
  test('a website’s is stored by the controller with `words`, which its answers keep to', async () => {
    const stored: Record<string, unknown>[] = [];
    const projects = { addMessage: async (_id: string, m: Record<string, unknown>) => { stored.push(m); } };
    const controller = new ProjectsController(projects as never, { ready: () => false } as never, ...(Array(8).fill({}) as [never, never, never, never, never, never, never, never]));
    await (controller as unknown as { openInterview: (p: unknown, run: { end: () => void }) => Promise<void> }).openInterview({ id: 'p1', slug: 'p', kind: 'SITE' }, { end: () => undefined });
    expect(stored).toEqual([{ role: 'STUDIO', text: SITE_FIRST_QUESTION.text, dimension: 'purpose', suggestions: SITE_FIRST_QUESTION.suggestions, control: { kind: 'words' } }]);
    expect(controlFault(stored[0].control, SITE_FIRST_QUESTION.suggestions)).toBeNull();   // at most 3 answers to start from, and a "Decide for me" one more
  });
});

/** The rows of a question and its answer, as `applyPick` reads them. */
const original = [[{ path: 'rules.-', value: { text: 'No double bookings', kind: 'validation' } }], [{ path: 'rules.-', value: { text: 'A late fee is £20', kind: 'validation' } }], [{ path: 'app.audience', value: 'Front desks' }]];
const rowsOf = (answer: string, control: unknown = { kind: 'choice' }, effects: unknown = original) => [
  { id: 'q', role: 'STUDIO' as const, text: 'Which?', suggestions: ['A', 'B', 'C'], effects, control },
  { id: 'a', role: 'PERSON' as const, text: answer, suggestions: [] as unknown, effects: null as unknown, control: null as unknown },
];

/**
 * A pick is applied once, whatever fails: the question's effects are cleared first (the set is claimed), written next, kept as applied once the write has succeeded, and sent only then.
 * `calls` is what happened, in order: `clear`, `restore`, `write`, `record`, `emit`. `effects`: what the question holds (its previews, or what an earlier pick applied).
 */
function pickWorld(over: { clear?: boolean; write?: boolean; restore?: boolean; record?: boolean; effects?: unknown } = {}) {
  const calls: string[] = [], logs: string[] = [], restored: unknown[] = [], recorded: unknown[] = [];
  const db = {
    message: {
      update: async ({ data }: { where: { id: string }; data: { effects: unknown } }) => {
        const clearing = data.effects === Prisma.DbNull, putting = Array.isArray(data.effects);   // the previews go back as the list they were; what was applied is an object
        calls.push(clearing ? 'clear' : putting ? 'restore' : 'record');
        if (clearing ? over.clear : putting ? over.restore : over.record) throw new Error(clearing ? 'the clear failed' : putting ? 'the restore failed' : 'the record failed');
        if (putting) restored.push(data.effects);
        else if (!clearing) recorded.push(data.effects);
      },
    },
  };
  const write = async (patches: unknown[]) => { calls.push('write'); if (over.write) throw new Error('the brief is busy'); return patches; };
  const run = (answer: string, pick: Parameters<typeof applyPick>[2], control?: unknown, effects: unknown = over.effects) =>
    applyPick(db as never, rowsOf(answer, control, effects), pick, write as never, () => { calls.push('emit'); }, (why) => logs.push(why));
  return { calls, logs, restored, recorded, run };
}

describe('a pick is claimed before it is written, and sent only once it is', () => {
  test('the effects are cleared first, then written, then kept as applied, then sent: one patch each', async () => {
    const w = pickWorld();
    expect(await w.run('B', { message: 'q', option: 1 })).toEqual({ option: 1, applied: original[1] });
    expect(w.calls).toEqual(['clear', 'write', 'record', 'emit']);
    expect(w.recorded).toEqual([{ option: 1, applied: original[1] }]);
  });

  test('a multi’s sets are claimed and written once, in the order of the options, kept as applied and sent after', async () => {
    const w = pickWorld();
    expect(await w.run('A, C', { message: 'q', options: [2, 0] }, { kind: 'multi', on: [] })).toEqual({ options: [0, 2], applied: [...original[0], ...original[2]] });
    expect(w.calls).toEqual(['clear', 'write', 'record', 'emit', 'emit']);
    expect(w.recorded).toEqual([{ options: [0, 2], applied: [...original[0], ...original[2]] }]);
  });

  test('a write that fails puts the effects back and sends nothing: the answer is read as typed, and a later pick can still apply them', async () => {
    const w = pickWorld({ write: true });
    expect(await w.run('B', { message: 'q', option: 1 })).toBeNull();
    expect(w.calls).toEqual(['clear', 'write', 'restore']);   // nothing was written, so nothing is kept as applied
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

/**
 * A retry of a pick that was applied: the turn after it failed, the person sends the answer again. The brief holds the patches and the question's previews are gone, so the
 * answer would be read as typed and the interviewer, not told they were applied, would write them again. What the question kept as applied says they were.
 */
describe('a pick that was applied is not applied again when it is sent again', () => {
  const kept = { option: 1, applied: original[1] };
  const keptMany = { options: [0, 2], applied: [...original[0], ...original[2]] };

  test('the same option comes back as applied, with nothing written, cleared, kept or sent', async () => {
    const w = pickWorld({ effects: kept });
    expect(await w.run('B', { message: 'q', option: 1 })).toEqual(kept);
    expect(w.calls).toEqual([]);
  });

  test('the same options of a multi come back as applied, whatever order the page sent them in', async () => {
    const w = pickWorld({ effects: keptMany });
    expect(await w.run('A, C', { message: 'q', options: [2, 0] }, { kind: 'multi', on: [] })).toEqual(keptMany);
    expect(w.calls).toEqual([]);
  });

  test('a different pick is read as typed: another option, other options, or an answer picked another way', async () => {
    for (const [answer, pick, control, effects] of [
      ['A', { message: 'q', option: 0 }, undefined, kept],
      ['A, B', { message: 'q', options: [0, 1] }, { kind: 'multi', on: [] }, keptMany],
      ['A', { message: 'q', options: [0] }, { kind: 'multi', on: [] }, keptMany],
      ['A, C', { message: 'q', options: [0, 2] }, { kind: 'multi', on: [] }, kept],
      ['B', { message: 'q', option: 1 }, undefined, keptMany],
    ] as const) {
      const w = pickWorld({ effects });
      expect(await w.run(answer, pick, control)).toBeNull();
      expect(w.calls).toEqual([]);
    }
  });

  test('what the question holds that is not a record of a pick is not one: nothing, junk, previews of other options', async () => {
    for (const effects of [null, 'x', {}, { option: 1 }, { option: 1, applied: [] }, { option: 1, applied: 'x' }, { option: 1, applied: [{ path: 3 }] }, { options: ['a'], applied: original[0] }, [null, null, null]]) {
      const w = pickWorld({ effects });
      expect(await w.run('B', { message: 'q', option: 1 })).toBeNull();
      expect(w.calls).toEqual([]);
    }
  });

  test('a record that could not be kept is logged and the pick goes on: the patches are sent, and the effects stay cleared', async () => {
    const w = pickWorld({ record: true });
    expect(await w.run('B', { message: 'q', option: 1 })).toEqual({ option: 1, applied: original[1] });
    expect(w.calls).toEqual(['clear', 'write', 'record', 'emit']);
    expect(w.logs).toEqual(['what message q applied could not be kept: the record failed']);
  });

  test('a pick of the question is not a retry of another: the record is of that question’s pick only', async () => {
    const w = pickWorld({ effects: kept });
    expect(await w.run('B', { message: 'other', option: 1 })).toBeNull();
    expect(w.calls).toEqual([]);
  });
});

test('what a pick that was applied left on its question is not told to the interviewer as previews: its transcript line is as without it', () => {
  const row = (effects: unknown) => ({ role: 'STUDIO' as const, text: 'Which?', dimension: 'rules', lead: null, suggestions: ['A', 'B'], details: null, control: { kind: 'choice' }, effects });
  const plain = transcriptOf([row(null)]);
  expect(plain).toEqual([{ role: 'STUDIO', text: 'Which?', dimension: 'rules', suggestions: ['A', 'B'], control: { kind: 'choice' } }]);
  expect(transcriptOf([row({ option: 1, applied: original[1] })])).toEqual(plain);
  expect(transcriptOf([row(original)])).toEqual(plain);
});
