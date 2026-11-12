import { expect, test } from 'bun:test';
import { InterviewRuns, KEEP_MS } from '../src/studio/interview-runs';
import { ProjectsController } from '../src/studio/projects.controller';
import type { InterviewEvent } from '../src/studio/shared';

/** A run's events are kept while it runs, and a little after, for a page that arrives in the middle (a reload, a second tab, a new project's first load). */
const delta = (text: string): InterviewEvent => ({ type: 'question.delta', text });
const words = (got: InterviewEvent[]) => got.map((e) => (e as { text: string }).text);

function setup() {
  const runs = new InterviewRuns();
  const clock = { t: 1_000_000 };
  runs.now = () => clock.t;
  const log: string[] = [];
  const follow = (id = 'p1') => {
    const got: InterviewEvent[] = [];
    const off = runs.follow(id, (e) => { got.push(e); log.push('event'); }, () => log.push('end'));
    return { got, off };
  };
  return { runs, clock, log, follow };
}

test('a follower that joins after two events gets both, then the third as it is said, then the end', () => {
  const { runs, log, follow } = setup();
  const run = runs.begin('p1', 'turn');
  run.emit(delta('a'));
  run.emit(delta('b'));
  const f = follow();
  expect(words(f.got)).toEqual(['a', 'b']);
  run.emit(delta('c'));
  expect(words(f.got)).toEqual(['a', 'b', 'c']);
  expect(log).not.toContain('end');
  run.end();
  expect(log).toEqual(['event', 'event', 'event', 'end']);
});

test('a follower that joins 1 s after the end gets everything and the end; 6 s after, the end at once and nothing else', () => {
  const { runs, clock, log, follow } = setup();
  const run = runs.begin('p1', 'opening');
  run.emit(delta('a'));
  run.end();
  clock.t += 1000;
  const soon = follow();
  expect(words(soon.got)).toEqual(['a']);
  expect(log).toEqual(['event', 'end']);
  clock.t += 5000 - 1000 - 1;   // just under the keep
  expect(follow().got).toHaveLength(1);
  clock.t += 1;
  log.length = 0;
  expect(KEEP_MS).toBe(5000);
  expect(follow().got).toEqual([]);
  expect(log).toEqual(['end']);
});

test('a second run cannot begin while one is live, and one can once it has ended', () => {
  const { runs } = setup();
  const run = runs.begin('p1', 'turn');
  expect(() => runs.begin('p1', 'edit')).toThrow();
  expect(() => runs.begin('p2', 'edit')).not.toThrow();   // another project is its own
  run.end();
  expect(() => runs.begin('p1', 'edit')).not.toThrow();
});

test('live is the kind of the run under way, and null once it has ended', () => {
  const { runs } = setup();
  expect(runs.live('p1')).toBeNull();
  const run = runs.begin('p1', 'edit');
  expect(runs.live('p1')).toBe('edit');
  run.end();
  expect(runs.live('p1')).toBeNull();
});

test('a follower that has gone gets nothing more, and the end of the run does not reach it', () => {
  const { runs, log, follow } = setup();
  const run = runs.begin('p1', 'turn');
  const f = follow();
  run.emit(delta('a'));
  f.off();
  run.emit(delta('b'));
  run.end();
  expect(words(f.got)).toEqual(['a']);
  expect(log).toEqual(['event']);
});

/** The routes: an answer or an edit while a run is under way is 409 and stores nothing; the stream is the run's. */
const user = { id: 'u1', role: 'USER' } as never;
const STILL = 'Studio is still reading your last answer.';

type Turn = (p: unknown, emit: (e: InterviewEvent) => void, signal?: AbortSignal) => Promise<unknown>;

function controller(turn?: Turn) {
  const { runs } = setup();
  const stored: string[] = [];
  const gate = { open: () => {}, wait: undefined as Promise<void> | undefined };
  const projects = { find: async () => ({ id: 'p1', slug: 'harbour', kind: 'APP', archived: false }), answer: async (_id: string, text: string) => { stored.push(text); } };
  const interview = {
    ready: () => true,
    turn: turn ?? (async (_p: unknown, emit: (e: InterviewEvent) => void) => { emit(delta('hello')); await gate.wait; }),
    edit: async (_p: unknown, _t: string, emit: (e: InterviewEvent) => void) => { emit({ type: 'edit.done', applied: 0 }); },
  };
  const c = new ProjectsController(projects as never, interview as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, runs);
  return { c, runs, stored, hold: () => { gate.wait = new Promise<void>((r) => { gate.open = r; }); return gate.open; } };
}
const response = () => {
  const chunks: string[] = [];
  const closers: (() => void)[] = [];
  const res = { status() {}, setHeader() {}, flushHeaders() {}, write: (c: string) => { chunks.push(c); }, end: () => {}, on: (ev: string, fn: () => void) => { if (ev === 'close') closers.push(fn); } };
  return { res: res as never, close: () => closers.forEach((f) => f()), frames: () => chunks.filter((c) => c.startsWith('data:')).map((c) => JSON.parse(c.slice(6)) as InterviewEvent) };
};

test('an answer or an edit while a run is under way is 409 with Studio’s sentence, and the answer is not stored', async () => {
  const { c, runs, stored } = controller();
  runs.begin('p1', 'opening');
  for (const go of [() => c.answer(user, 'harbour', { text: 'yes' }, {} as never, response().res), () => c.edit(user, 'harbour', { text: 'yes' }, response().res)]) {
    const e = await go().then(() => null, (x: Error & { getStatus(): number }) => x);
    expect([e?.getStatus(), e?.message]).toEqual([409, STILL]);
  }
  expect(stored).toEqual([]);
});

test('an answer is a run of its own: its events reach the page that asked and a page that follows, and it ends with the stream', async () => {
  const { c, runs, stored, hold } = controller();
  const release = hold();
  const { res, frames } = response();
  const answering = c.answer(user, 'harbour', { text: ' yes ' }, {} as never, res);
  await new Promise((r) => setTimeout(r, 0));
  expect(runs.live('p1')).toBe('turn');
  const during: string[] = [];
  let ended = false;
  runs.follow('p1', (e) => during.push(e.type), () => { ended = true; });
  expect(during).toEqual(['question.delta']);   // said before the page arrived
  expect(ended).toBe(false);
  release();
  await answering;
  expect(stored).toEqual(['yes']);
  expect(frames().map((e) => e.type)).toEqual(['question.delta']);
  expect([ended, runs.live('p1')]).toEqual([true, null]);
  await c.edit(user, 'harbour', { text: 'cut it' }, response().res);   // not 409: the run has ended
});

test('the asking page closing does not cancel the turn: a follower gets the rest and the end, and the question is stored', async () => {
  let release = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  const questions: string[] = [];
  let signal: AbortSignal | undefined;
  const { c, runs } = controller(async (_p, emit, s) => {
    signal = s;
    emit(delta('Which'));
    await gate;
    if (s?.aborted) throw new Error('The answer was cancelled.');   // as the real turn does
    emit(delta(' clinics?'));
    questions.push('Which clinics?');   // the turn's question, saved
  });
  const asker = response();
  const answering = c.answer(user, 'harbour', { text: 'yes' }, {} as never, asker.res);
  await new Promise((r) => setTimeout(r, 0));
  const got: InterviewEvent[] = [];
  let ended = false;
  runs.follow('p1', (e) => got.push(e), () => { ended = true; });   // a second tab
  asker.close();   // the asking page reloads
  release();
  await answering;
  expect(words(got)).toEqual(['Which', ' clinics?']);
  expect([ended, runs.live('p1'), questions, signal?.aborted ?? false]).toEqual([true, null, ['Which clinics?'], false]);
  expect(words(asker.frames())).toEqual(['Which']);   // nothing is written to the closed stream
});

test('the stream route is the run’s events and then its end, and a project with no run ends at once with nothing', async () => {
  const { c, runs } = controller();
  const none = response();
  await c.interviewEvents(user, 'harbour', none.res);
  expect(none.frames()).toEqual([]);
  const run = runs.begin('p1', 'opening');
  run.emit(delta('a'));
  const mid = response();
  await c.interviewEvents(user, 'harbour', mid.res);
  run.emit(delta('b'));
  expect(mid.frames().map((e) => (e as { text: string }).text)).toEqual(['a', 'b']);
});
