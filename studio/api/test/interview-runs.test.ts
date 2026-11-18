import { expect, test } from 'bun:test';
import { InterviewRuns, KEEP_MS } from '../src/studio/interview-runs';
import { ProjectsController } from '../src/studio/projects.controller';
import type { InterviewEvent } from '../src/studio/shared';

/** A run's events are kept while it runs, and a little after, for a page that arrives in the middle (a reload, a second tab, a new project's first load). */
const delta = (text: string): InterviewEvent => ({ type: 'question.delta', text });
const done = (id = 'm1'): InterviewEvent => ({ type: 'question.done', id, dimension: 'rules', suggestions: [] });
const effects = (id = 'm1'): InterviewEvent => ({ type: 'question.effects', id, effects: [] } as unknown as InterviewEvent);
const kinds = (got: InterviewEvent[]) => got.map((e) => e.type);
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

test('a run stops counting as under way at its question (or an edit’s end), and begin still throws before that', () => {
  const { runs } = setup();
  const run = runs.begin('p1', 'turn');
  run.emit(delta('a'));
  expect(runs.live('p1')).toBe('turn');
  expect(() => runs.begin('p1', 'edit')).toThrow();
  run.emit(done());
  expect(runs.live('p1')).toBeNull();
  const edit = runs.begin('p2', 'edit');
  edit.emit({ type: 'brief.patch', path: 'x', value: 1 } as unknown as InterviewEvent);
  expect(runs.live('p2')).toBe('edit');
  edit.emit({ type: 'edit.done', applied: 1 });
  expect(runs.live('p2')).toBeNull();
});

test('a settled run still tells its followers its previews until it ends, to a page that arrives after the question too', () => {
  const { runs, log, follow } = setup();
  const run = runs.begin('p1', 'turn');
  const early = follow();
  run.emit(delta('a'));
  run.emit(done());
  const late = follow();   // a page that loads between the question and the previews
  run.emit(effects());
  expect(kinds(early.got)).toEqual(['question.delta', 'question.done', 'question.effects']);
  expect(kinds(late.got)).toEqual(['question.delta', 'question.done', 'question.effects']);
  expect(log).not.toContain('end');
  run.end();
  expect(log.filter((l) => l === 'end')).toHaveLength(2);
});

test('a run begun over a settled one ends the old one’s followers, gets none of its later events, and is not ended by its end', () => {
  const { runs, log, follow } = setup();
  const first = runs.begin('p1', 'turn');
  first.emit(delta('a'));
  first.emit(done('m1'));
  const old = follow();
  const second = runs.begin('p1', 'turn');
  expect(log).toEqual(['event', 'event', 'end']);   // the old follower: its two events, then the end
  const fresh = follow();
  first.emit(effects('m1'));   // the first run's previews, late
  second.emit(delta('b'));
  first.end();   // the first run's own end
  expect(runs.live('p1')).toBe('turn');
  expect(words(fresh.got)).toEqual(['b']);
  expect(kinds(old.got)).toEqual(['question.delta', 'question.done']);
  expect(log.filter((l) => l === 'end')).toHaveLength(1);   // the fresh follower is not ended
  second.end();
  expect(log.filter((l) => l === 'end')).toHaveLength(2);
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

test('an answer right after the question is not refused, though the first turn is still writing its previews', async () => {
  let release = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  const { c, runs, stored } = controller(async (_p, emit) => { emit(delta('Which')); emit(done()); await gate; emit(effects()); });
  const first = response();
  const one = c.answer(user, 'harbour', { text: 'one' }, {} as never, first.res);
  await new Promise((r) => setTimeout(r, 0));
  expect(runs.live('p1')).toBeNull();
  const two = c.answer(user, 'harbour', { text: 'two' }, {} as never, response().res);   // no 409
  await new Promise((r) => setTimeout(r, 0));
  expect(runs.live('p1')).toBeNull();   // the second turn has said its question too
  release();
  await Promise.all([one, two]);
  expect(stored).toEqual(['one', 'two']);
  expect(kinds(first.frames())).toEqual(['question.delta', 'question.done', 'question.effects']);   // the first page still hears its own previews
  await c.edit(user, 'harbour', { text: 'cut it' }, response().res);
});

test('a stream that cannot be opened still ends the run: the project is not left saying thinking, and the next answer is not refused', async () => {
  const { c, runs, stored } = controller();
  const broken = response();
  (broken.res as unknown as { flushHeaders: () => void }).flushHeaders = () => { throw new Error('the socket is gone'); };
  const e = await c.answer(user, 'harbour', { text: 'yes' }, {} as never, broken.res).then(() => null, (x: Error) => x);
  expect(e?.message).toBe('the socket is gone');   // the request is answered with the failure
  expect(runs.live('p1')).toBeNull();
  await c.answer(user, 'harbour', { text: 'again' }, {} as never, response().res);   // not 409
  expect(stored).toEqual(['yes', 'again']);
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

/* ---------------- the brief being approved ---------------- */
test('approving holds the project: no run begins until it is released, and approving is refused while a run may still write the brief', () => {
  const { runs } = setup();
  const release = runs.hold('p1');
  expect(runs.live('p1')).toBe('approving');
  expect(() => runs.begin('p1', 'turn')).toThrow();
  expect(() => runs.hold('p1')).toThrow();   // a second approval at once
  expect(runs.live('p2')).toBeNull();   // another project is its own
  release();
  expect(runs.live('p1')).toBeNull();
  const run = runs.begin('p1', 'turn');
  expect(() => runs.hold('p1')).toThrow();   // the turn has not asked its question: it may still write the brief
  run.emit(done());
  expect(runs.hold('p1')).toBeFunction();   // asked: it writes only its previews now, so the brief can be approved
});

test('the approve route: 409 in the person’s words while an answer is read, and held while it approves, so no answer starts in between', async () => {
  const runs = new InterviewRuns();
  let during: string | null = 'not asked';
  const jobs = { approve: async () => { during = runs.live('p1'); return 'approved'; } };
  const projects = { find: async () => ({ id: 'p1', slug: 'harbour', kind: 'APP', archived: false, ownerId: 'u1' }) };
  const c = new ProjectsController(projects as never, {} as never, jobs as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, runs);
  const user = { id: 'u1', role: 'USER' } as never;
  const turn = runs.begin('p1', 'turn');
  const refused = await c.approve(user, 'harbour').then(() => null, (e: Error & { getStatus(): number }) => [e.getStatus(), e.message]);
  expect(refused).toEqual([409, 'Studio is still reading your last answer. Approve the brief once it has asked its next question.']);
  expect(during).toBe('not asked');   // refused before anything was approved
  turn.emit(done());
  expect(await c.approve(user, 'harbour')).toBe('approved');
  expect(during).toBe('approving');
  expect(runs.live('p1')).toBeNull();   // released
  // and released when the approval fails too
  jobs.approve = async () => { throw new Error('refused'); };
  await c.approve(user, 'harbour').catch(() => null);
  expect(runs.live('p1')).toBeNull();
});
