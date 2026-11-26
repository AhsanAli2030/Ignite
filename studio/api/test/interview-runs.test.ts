import { expect, test } from 'bun:test';
import { InterviewError } from '../src/studio/interview-error';
import { InterviewRuns, KEEP_MS, reading } from '../src/studio/interview-runs';
import { ProjectsController } from '../src/studio/projects.controller';
import { BRIEF_ASKING, briefSchema, emptyBrief, type InterviewEvent, type InterviewState } from '../src/studio/shared';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';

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

test('an app’s read stops counting as under way once its round or its end is saved, not at what it says before', () => {
  const { runs } = setup();
  const read = runs.begin('p1', 'opening');
  for (const e of [{ type: 'say', text: 'Six clinics.' }, { type: 'noted', text: 'People: Front desk' }, { type: 'question', index: 0, header: 'Payments', text: 'How?' }, { type: 'retract' }] as InterviewEvent[]) read.emit(e);
  expect(runs.live('p1')).toBe('opening');
  read.emit({ type: 'questions', id: 'm1', batch: 1, recap: '', questions: [] });
  expect(runs.live('p1')).toBeNull();
  const answers = runs.begin('p2', 'answers');
  expect(runs.live('p2')).toBe('answers');
  answers.emit({ type: 'interview.done', id: 'm2', summary: '', decided: [], ready: true });
  expect(runs.live('p2')).toBeNull();
});

test('Studio is thinking while a run that reads for the interview is under way: an opening, a website’s turn, an app’s answers; not a quiet edit', () => {
  expect([reading('opening'), reading('turn'), reading('answers'), reading('edit'), reading('approving'), reading(null)]).toEqual([true, true, true, false, false, false]);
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

/**
 * The routes: an answer or an edit while a run is under way is 409 and stores nothing; the stream is the run's. A website's words from
 * the interview are taken the app's way since plan mode (its stalled read reads them: `InterviewService.read`); the first tests use a
 * website as the project, the app's own routes are further down.
 */
const user = { id: 'u1', role: 'USER' } as never;
const STILL = 'Studio is still reading your last answer.';

type Turn = (p: unknown, emit: (e: InterviewEvent) => void, signal?: AbortSignal) => Promise<unknown>;   // a read of the interview, as the controller calls it

function controller(turn?: Turn) {
  const { runs } = setup();
  const stored: string[] = [];
  const gate = { open: () => {}, wait: undefined as Promise<void> | undefined };
  // a website from the interview whose read has stalled: the words sent to it are read with the rest
  const projects = {
    find: async () => ({ id: 'p1', slug: 'harbour', kind: 'SITE', archived: false }), siteSource: async () => false, interviewState: async () => 'stalled', latestBrief: async () => ({ approvedAt: null, data: {} }),
    addMessage: async (_id: string, m: { text: string }) => { stored.push(m.text); }, briefOpen: async () => false,
  };
  const interview = {
    ready: () => true,
    read: turn ?? (async (_p: unknown, emit: (e: InterviewEvent) => void) => { emit(delta('hello')); await gate.wait; }),
    edit: async (_p: unknown, _t: string, emit: (e: InterviewEvent) => void) => { emit({ type: 'edit.done', applied: 0 }); },
  };
  const c = new ProjectsController(projects as never, interview as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, runs);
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
  expect(runs.live('p1')).toBe('opening');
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
  const projects = { find: async () => ({ id: 'p1', slug: 'harbour', kind: 'APP', archived: false, ownerId: 'u1' }), interviewState: async () => 'done' };
  const c = new ProjectsController(projects as never, {} as never, jobs as never, {} as never, {} as never, {} as never, {} as never, {} as never, runs);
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

/* ---------------- an app's interview in plan mode: its read, its round's answers, Try again, its words ---------------- */

/** A round of one question, as its message keeps it (`m1`). */
const ROUND = { id: 'm1', batch: 1, questions: [{ id: 'cancel', header: 'Cancellations', question: 'What happens?', lead: '', dimension: 'rules', about: '', control: { kind: 'choice' }, suggestions: [{ label: 'Charge a fee', detail: '' }, { label: 'Ask them to rebook', detail: '' }], pick: 1 }] };
const ANSWERED = 'These questions were already answered. Reload the page.';
const status = (e: unknown) => [(e as { getStatus?: () => number })?.getStatus?.(), (e as Error)?.message];
const refusal = (p: Promise<unknown>) => p.then(() => null, status);

/**
 * An app's routes over fakes. `states`: where its interview stands, one per time the controller asks (the last one stays): the round
 * waits (`round`) while it is asking. `approved`, `buildable`: the latest brief. `read` and `edit` stand in for InterviewService's; what
 * the routes did is in `calls`, in order.
 */
function app(o: { states?: InterviewState[]; round?: typeof ROUND; approved?: boolean; buildable?: boolean; kind?: 'APP' | 'SITE'; source?: boolean; read?: (emit: (e: InterviewEvent) => void, opts?: { onSaved?: () => void }) => Promise<unknown> } = {}) {
  const { runs } = setup();
  const calls: string[] = [];
  const states = o.states ?? ['done'];
  let asked = 0;
  const next = () => states[Math.min(asked++, states.length - 1)];
  const projects = {
    find: async () => ({ id: 'p1', slug: 'harbour', kind: o.kind ?? 'APP', archived: false }),
    create: async () => ({ id: 'p1', slug: 'harbour', kind: o.kind ?? 'APP', archived: false }),
    interviewOf: async () => { const state = next(); return { state, round: state === 'asking' ? o.round ?? ROUND : null }; },
    interviewState: async () => next(),
    latestBrief: async () => ({ approvedAt: o.approved ? new Date() : null, data: o.buildable === false ? emptyBrief() : BRIEFS.harbour }),
    briefData: (r: { data: unknown }) => briefSchema.parse(r.data),
    siteSource: async () => !!o.source,   // a website read from its address has no interview
    briefBuildable: () => o.buildable !== false,
    addMessage: async (_id: string, m: { role: string; text: string; form?: { kind: string } }) => { calls.push(`${m.role}: ${m.text}${m.form ? ` (${m.form.kind})` : ''}`); },
    addAnswers: async (_id: string, body: { questionsId: string }, questions: { id: string }[], batch?: number) => { calls.push(`answers to ${body.questionsId} (${questions.map((q) => q.id).join(', ')}) · round ${batch}`); },
    answer: async () => undefined,
    briefOpen: async () => false,
    get: async () => ({ slug: 'harbour', live: runs.live('p1') }),
  };
  const interview = {
    ready: () => true,
    read: async (_p: unknown, emit: (e: InterviewEvent) => void, _s: unknown, opts?: { onSaved?: () => void }) => {
      calls.push('read');
      if (o.read) return o.read(emit, opts);
      emit({ type: 'say', text: 'Six clinics.' });
      emit({ type: 'interview.done', id: 'm9', summary: '', decided: [], ready: true });
    },
    edit: async (_p: unknown, text: string, emit: (e: InterviewEvent) => void, _s: unknown, target: unknown, opts?: { reply?: boolean }) => {
      calls.push(`edit "${text}"${target ? ' at a target' : ''}${opts?.reply ? ' with a reply' : ''}`);
      emit({ type: 'edit.done', applied: 1 });
    },
  };
  const jobs = { approve: async () => { calls.push('approved'); return 'approved'; } };
  const c = new ProjectsController(projects as never, interview as never, jobs as never, {} as never, {} as never, {} as never, {} as never, {} as never, runs);
  return { c, runs, calls };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

test('a new app is read in the background: the project comes back at once with the read under way; the bench’s brief is done from the start', async () => {
  const gate = { open: () => {} };
  const { c, runs, calls } = app({ read: () => new Promise<void>((r) => { gate.open = r; }) });
  expect(await c.create(user, { line: 'Bookings for six clinics' })).toEqual({ slug: 'harbour', live: 'opening' });
  expect(calls).toEqual(['read']);
  gate.open();
  await settle();
  expect(runs.live('p1')).toBeNull();

  const bench = app();
  await bench.c.create(user, { line: 'Bookings for six clinics', interview: false });
  expect(bench.calls).toEqual(['STUDIO: Brief supplied directly. (done)']);
});

test('a read that fails tells the pages that follow it, and its run ends: the interview is stalled, not stuck', async () => {
  const { c, runs } = app({ read: async (emit) => { emit({ type: 'say', text: 'Six clinics.' }); throw new InterviewError('Studio took too long writing the brief. Try again.'); } });
  const got: InterviewEvent[] = [];
  let ended = false;
  await c.create(user, { line: 'Bookings for six clinics' });
  runs.follow('p1', (e) => got.push(e), () => { ended = true; });
  await settle();
  expect(got).toEqual([{ type: 'say', text: 'Six clinics.' }, { type: 'error', message: 'Studio took too long writing the brief. Try again.' }]);
  expect([ended, runs.live('p1')]).toEqual([true, null]);
});

test('answers: 400 when they don’t fit, 404 for a website read from its address, 409 when the round waiting is another or none, or while Studio reads; nothing is kept', async () => {
  expect(await refusal(app({ states: ['asking'] }).c.answers(user, 'harbour', { answers: 'all of them' }))).toEqual([400, 'Those answers don’t fit the questions']);
  expect(await refusal(app({ kind: 'SITE', source: true }).c.answers(user, 'harbour', { questionsId: 'm1', answers: [] }))).toEqual([404, 'This website has no interview: it was read from its address']);
  for (const [states, said] of [[['asking'], 'm9'], [['done'], 'm1'], [['stalled'], 'm1']] as const) {
    const { c, calls, runs } = app({ states: [...states] });
    expect(await refusal(c.answers(user, 'harbour', { questionsId: said, answers: [] }))).toEqual([409, ANSWERED]);
    expect([calls, runs.live('p1')]).toEqual([[], null]);
  }
  const busy = app({ states: ['reading'] });
  expect(await refusal(busy.c.answers(user, 'harbour', { questionsId: 'm1', answers: [] }))).toEqual([409, STILL]);
});

test('answers: kept for the round waiting, then read in the background as an answers run; the project comes back at once with it under way', async () => {
  const gate = { open: () => {} };
  const { c, runs, calls } = app({ states: ['asking'], read: () => new Promise<void>((r) => { gate.open = r; }) });
  expect(await c.answers(user, 'harbour', { questionsId: 'm1', answers: [{ id: 'cancel', selected: ['Charge a fee'] }], note: '' })).toEqual({ slug: 'harbour', live: 'answers' });
  expect(calls).toEqual(['answers to m1 (cancel) · round 1', 'read']);
  expect(await refusal(c.answers(user, 'harbour', { questionsId: 'm1', answers: [] }))).toEqual([409, STILL]);   // a second send while the first is read
  gate.open();
  await settle();
  expect(runs.live('p1')).toBeNull();
});

test('answers to a follow-up round: only the latest round’s id answers it (round 1’s is answered already), and its answers are kept as round 2', async () => {
  const followUp = { ...ROUND, id: 'm3', batch: 2 };
  const old = app({ states: ['asking'], round: followUp });
  expect(await refusal(old.c.answers(user, 'harbour', { questionsId: 'm1', answers: [] }))).toEqual([409, ANSWERED]);
  expect(old.calls).toEqual([]);
  const { c, calls } = app({ states: ['asking'], round: followUp });
  await c.answers(user, 'harbour', { questionsId: 'm3', answers: [], note: '' });
  expect(calls).toEqual(['answers to m3 (cancel) · round 2', 'read']);
});

test('answers: checked again once the run has begun, so a send that lost the race keeps nothing, and ends the run it began', async () => {
  const { c, runs, calls } = app({ states: ['asking', 'stalled'] });
  expect(await refusal(c.answers(user, 'harbour', { questionsId: 'm1', answers: [] }))).toEqual([409, ANSWERED]);
  expect([calls, runs.live('p1')]).toEqual([[], null]);
});

test('Try again: a stalled read or an older interview is read again in the background; anything else is 409, and so is one that moved on once the run began', async () => {
  for (const state of ['stalled', 'legacy'] as const) {
    const { c, calls } = app({ states: [state] });
    expect(await c.retryInterview(user, 'harbour')).toMatchObject({ slug: 'harbour' });
    await settle();
    expect(calls).toEqual(['read']);
  }
  for (const states of [['done'], ['asking'], ['stalled', 'asking']] as InterviewState[][]) {
    const { c, calls, runs } = app({ states });
    expect(await refusal(c.retryInterview(user, 'harbour'))).toEqual([409, 'Nothing is waiting to be tried again.']);
    expect([calls, runs.live('p1')]).toEqual([[], null]);
  }
  expect(await refusal(app({ states: ['reading'] }).c.retryInterview(user, 'harbour'))).toEqual([409, STILL]);
  expect(await refusal(app({ kind: 'SITE', source: true }).c.retryInterview(user, 'harbour'))).toEqual([404, 'This website has no interview: it was read from its address']);
});

test('an app’s words while its round waits are refused (BRIEF_ASKING: the card takes them), and once its brief is approved; nothing is kept', async () => {
  const asking = app({ states: ['asking'] });
  expect(await refusal(asking.c.answer(user, 'harbour', { text: 'Card only' }, {} as never, response().res))).toEqual([409, BRIEF_ASKING]);
  const approved = app({ states: ['done'], approved: true });
  expect(await refusal(approved.c.answer(user, 'harbour', { text: 'Add a waiting list' }, {} as never, response().res))).toEqual([409, 'The brief is approved: ask for changes to the plan or the app.']);
  const busy = app({ states: ['reading'] });
  expect(await refusal(busy.c.answer(user, 'harbour', { text: 'More' }, {} as never, response().res))).toEqual([409, STILL]);
  expect([asking.calls, approved.calls, busy.calls]).toEqual([[], [], []]);
});

test('an app’s words once its interview is done are a change request: kept, read as an edit with Studio’s reply, streamed; an older interview whose brief can be approved too', async () => {
  for (const state of ['done', 'legacy'] as const) {
    const { c, runs, calls } = app({ states: [state] });
    const { res, frames } = response();
    await c.answer(user, 'harbour', { text: ' Add a waiting list ', target: { surface: 'studio', piece: 'rec:appointment', label: 'Appointment' } }, {} as never, res);
    expect(calls).toEqual(['PERSON: Add a waiting list', 'edit "Add a waiting list" at a target with a reply']);
    expect(frames()).toEqual([{ type: 'edit.done', applied: 1 }]);
    expect(runs.live('p1')).toBeNull();
  }
});

test('an app’s words while its read is stalled are more of what the person wants: kept, then read with the rest, streamed; an older interview not ready to approve is wrapped up so', async () => {
  for (const o of [{ states: ['stalled'] as InterviewState[] }, { states: ['legacy'] as InterviewState[], buildable: false }]) {
    const { c, calls, runs } = app(o);
    const { res, frames } = response();
    await c.answer(user, 'harbour', { text: 'Patients book online' }, {} as never, res);
    expect(calls).toEqual(['PERSON: Patients book online', 'read']);
    expect(frames().map((e) => e.type)).toEqual(['say', 'interview.done']);
    expect(runs.live('p1')).toBeNull();
  }
  const moved = app({ states: ['stalled', 'done'] });   // the read was wrapped up while the words were on their way
  expect(await refusal(moved.c.answer(user, 'harbour', { text: 'Patients book online' }, {} as never, response().res))).toEqual([409, 'The interview moved on while that was sent. Reload the page.']);
  expect([moved.calls, moved.runs.live('p1')]).toEqual([[], null]);
});

test('a website’s words from the interview are taken the app’s way (done: a change with Studio’s reply; stalled: read with the rest; its round waiting: refused), and a website read from its address takes them as changes', async () => {
  const done = app({ kind: 'SITE', states: ['done'] });
  await done.c.answer(user, 'harbour', { text: 'People nearby' }, {} as never, response().res);
  expect(done.calls).toEqual(['PERSON: People nearby', 'edit "People nearby" with a reply']);
  const stalled = app({ kind: 'SITE', states: ['stalled'] });
  await stalled.c.answer(user, 'harbour', { text: 'People nearby' }, {} as never, response().res);
  expect(stalled.calls).toEqual(['PERSON: People nearby', 'read']);
  const asking = app({ kind: 'SITE', states: ['asking'] });
  expect(await refusal(asking.c.answer(user, 'harbour', { text: 'Card only' }, {} as never, response().res))).toEqual([409, BRIEF_ASKING]);
  const source = app({ kind: 'SITE', source: true, states: ['reading'] });   // no interview to be busy with: its words are changes to its brief
  await source.c.answer(user, 'harbour', { text: 'Make it calmer' }, {} as never, response().res);
  expect(source.calls).toEqual(['PERSON: Make it calmer', 'edit "Make it calmer" with a reply']);
});

test('approve: refused with BRIEF_ASKING while the round waits, before what is under way is looked at; nothing is approved', async () => {
  const { c, runs, calls } = app({ states: ['asking'] });
  runs.begin('p1', 'edit');   // an edit of the brief under way as well: the round is what the person is told about
  expect(await refusal(c.approve(user, 'harbour'))).toEqual([409, BRIEF_ASKING]);
  expect(calls).toEqual([]);
  const done = app({ states: ['done'] });
  expect(await done.c.approve(user, 'harbour')).toBe('approved');
  // a read that kept its round while the first check was answered read as reading then, and has settled by the hold: asked again under it
  const raced = app({ states: ['reading', 'asking'] });
  expect(await refusal(raced.c.approve(user, 'harbour'))).toEqual([409, BRIEF_ASKING]);
  expect([raced.calls, raced.runs.live('p1')]).toEqual([[], null]);   // nothing approved, and the hold released
});
