import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { InterviewError, interviewErrorEvent } from '../src/studio/interview-error';
import { briefSchema, emptyBrief, emptySiteBrief } from '../src/studio/shared';
import { asked, events, install, msg, reset, rule, run, world } from './interview-harness';

/**
 * An edit the person wrote into the brief (`InterviewService.edit`, for an app and for a website alike): it runs the interviewer in `--mode edit`,
 * relays its patches, saves them through writeBrief and ends with `edit.done`. It is not an answer: no message is made. A change an
 * app's person asked for in the chat once its interview was done is the same edit with Studio's reply kept after it (`{ reply: true }`).
 * On plain inputs (see interview-harness.ts).
 */
beforeAll(install);

beforeEach(reset);

describe('InterviewService.edit', () => {
  const brief = () => ({ ...emptyBrief(), rules: [rule('A'), rule('B')] });
  const setC = { type: 'brief.patch', path: 'rules.-', value: rule('C') };
  const takeOutA = { type: 'brief.patch', op: 'remove', path: 'rules.0', match: 'A' };

  test('runs the interviewer in edit mode with the words, relays what it records and ends with edit.done', async () => {
    const w = world('APP', asked, brief());
    run.lines = [setC, takeOutA, { type: 'coverage', total: 12, byDimension: {}, weakest: null }, { type: 'usage', turns: 2, costUsd: 0.01, spend: [] }];
    const { got, emit } = events();
    await w.svc().edit(w.project, 'C is a rule too', emit);
    expect(run.started).toHaveLength(1);
    expect(run.started[0].args).toContain('--mode');
    expect(run.started[0].args[run.started[0].args.indexOf('--mode') + 1]).toBe('edit');
    expect(run.started[0].input).toMatchObject({ edit: 'C is a rule too', open: null, version: 1 });   // an app's interview asks no question of one a turn: none is open
    expect((run.started[0].input.transcript as unknown[])).toHaveLength(4);   // the whole conversation, none of it changed
    expect(got.map((e) => e.type)).toEqual(['brief.patch', 'brief.patch', 'coverage', 'edit.done']);
    expect(got[1]).toEqual({ type: 'brief.patch', op: 'remove', path: 'rules.0', match: 'A' });   // a removal is relayed as one
    expect(got[3]).toEqual({ type: 'edit.done', applied: 2 });
  });

  test('is not an answer: no message of any kind is created, and the conversation is read as it was', async () => {
    const w = world('APP', asked, brief());
    run.lines = [setC];
    await w.svc().edit(w.project, 'C is a rule too', events().emit);
    expect(w.created).toEqual([]);
  });

  test('saves the patches through writeBrief: set and removal both land, once, and the brief’s rev moves by one', async () => {
    const w = world('APP', asked, brief());
    run.lines = [setC, takeOutA];
    await w.svc().edit(w.project, 'C is a rule too, take out A', events().emit);
    expect(briefSchema.parse(w.brief.data).rules.map((r) => r.text)).toEqual(['B', 'C']);
    expect(w.brief.rev).toBe(1);
    expect(w.projectUpdates).toHaveLength(1);
  });

  test('the usage is recorded as a brief edit', async () => {
    const w = world('APP', asked, brief());
    run.lines = [{ type: 'usage', turns: 2, costUsd: 0.01, spend: [{ model: 'm', inputTokens: 1, outputTokens: 1 }] }];
    await w.svc().edit(w.project, 'x', events().emit);
    await new Promise((r) => setTimeout(r, 0));
    expect(w.usage.map((u) => u.label)).toEqual(['Interview · brief edit']);
  });

  test('no question is open, whoever spoke last: a round that waits is on the card, and an edit does not answer it', async () => {
    const w = world('APP', [...asked, msg('PERSON', 'Never double book', 4)], brief());
    await w.svc().edit(w.project, 'x', events().emit);
    expect(run.started[0].input.open).toBeNull();
    const round = { kind: 'questions', batch: 1, recap: '', questions: [{ id: 'cancel', header: 'Cancellations', question: 'What happens?', dimension: 'rules', control: { kind: 'choice' }, suggestions: [{ label: 'A' }, { label: 'B' }], pick: 0 }] };
    const asking = world('APP', [msg('PERSON', 'Bookings', 0), msg('STUDIO', 'Cancellations: What happens?', 1, null, round)], brief());
    await asking.svc().edit(asking.project, 'x', events().emit);
    expect(run.started[1].input.open).toBeNull();
    expect((run.started[1].input.transcript as { text: string }[]).map((m) => m.text)).toEqual(['Bookings', 'Cancellations: What happens?']);   // the round's words are in the conversation it reads
  });

  test('the conversation it reads tells what each question offered: the answers, their second lines and the control', async () => {
    const control = { kind: 'multi', on: [0] };
    const q = { ...msg('STUDIO', 'Who gets an alert?', 3), suggestions: ['The patient', 'The physio'], details: [null, 'On the schedule'], control };
    const w = world('APP', [...asked.slice(0, 3), q], brief());
    await w.svc().edit(w.project, 'x', events().emit);
    expect((run.started[0].input.transcript as unknown[])[3]).toEqual({ role: 'STUDIO', text: 'Who gets an alert?', dimension: 'rules', suggestions: ['The patient', 'The physio'], details: [null, 'On the schedule'], control });
    expect(run.started[0].input.open).toBeNull();
  });

  test('words that decide nothing: edit.done with 0 applied, nothing written', async () => {
    const w = world('APP', asked, brief());
    const { got, emit } = events();
    await w.svc().edit(w.project, 'hm', emit);
    expect(got).toEqual([{ type: 'edit.done', applied: 0 }]);
    expect(w.brief.rev).toBe(0);
  });

  test('a run that failed with nothing recorded is an error, not a quiet edit.done', async () => {
    const w = world('APP', asked, brief());
    run.lines = [{ type: 'error', message: 'The interviewer stopped before it read the change. Try the change again.' }];
    const { got, emit } = events();
    const err = await w.svc().edit(w.project, 'x', emit).catch((e) => e);
    expect(err).toBeInstanceOf(InterviewError);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'The interviewer stopped before it read the change. Try the change again.' });
    expect(got.some((e) => e.type === 'edit.done')).toBe(false);
  });

  test('a run that failed after it recorded something keeps what it recorded', async () => {
    const w = world('APP', asked, brief());
    run.lines = [setC, { type: 'error', message: 'late' }];
    const { got, emit } = events();
    await w.svc().edit(w.project, 'x', emit);
    expect(got.at(-1)).toEqual({ type: 'edit.done', applied: 1 });
    expect(briefSchema.parse(w.brief.data).rules).toHaveLength(3);
  });

  test('patches the brief will not take (a removal of words that are gone) are the unsaved error, and nothing is half saved', async () => {
    const w = world('APP', asked, brief());
    run.lines = [setC, { type: 'brief.patch', op: 'remove', path: 'rules.0', match: 'Words nobody wrote' }];
    const { got, emit } = events();
    const err = await w.svc().edit(w.project, 'x', emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'Studio couldn’t save that to the brief.', code: 'unsaved' });
    expect(got.some((e) => e.type === 'edit.done')).toBe(false);
    expect(briefSchema.parse(w.brief.data).rules.map((r) => r.text)).toEqual(['A', 'B']);
  });

  test('a run that takes too long is stopped and says so in an edit’s words, not an answer’s', async () => {
    const w = world('APP', asked, brief());
    run.hang = true;   // the interviewer never ends by itself: the limit stops it
    const err = await w.svc(20).edit(w.project, 'x', events().emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'The interviewer took too long. Try the change again.' });
    expect(w.created).toEqual([]);
  });

  test('Claude not available: the sentence, and nothing is run', async () => {
    const w = world('APP', asked, brief());
    run.problem = 'Claude Code isn’t signed in on this machine.';
    const err = await w.svc().edit(w.project, 'x', events().emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'Claude Code isn’t signed in on this machine.' });
    expect(run.started).toEqual([]);
  });

  test('a signal that is already aborted ends it as cancelled, saving nothing', async () => {
    const w = world('APP', asked, brief());
    run.lines = [setC];
    const ctrl = new AbortController();
    ctrl.abort();
    const err = await w.svc().edit(w.project, 'x', events().emit, ctrl.signal).catch((e) => e);
    expect(err).toBeInstanceOf(InterviewError);
    expect(err.message).toBe('The change was cancelled.');
    expect(w.brief.rev).toBe(0);
  });

  /* a change asked for in the chat, once the interview is done: the person's words are the conversation's last message (the controller keeps them) */
  const done = { kind: 'done', summary: 'Bookings for six clinics.', decided: [], ready: true };
  const asking = (words: string) => [msg('PERSON', 'Bookings for six clinics', 0), msg('STUDIO', 'Bookings for six clinics.', 1, null, done), msg('PERSON', words, 2)];

  test('a change asked for in the chat: saved, then Studio’s reply is kept, saying what it wrote, then edit.done; the request is read once, as the edit', async () => {
    const w = world('APP', asking('C is a rule too'), brief());
    run.lines = [setC, { type: 'brief.patch', path: 'notifications.-', value: { when: 'A booking is made', to: 'The front desk' } }, { type: 'usage', turns: 2, costUsd: 0.01, spend: [{ model: 'm', inputTokens: 1, outputTokens: 1 }] }];
    const seen: { type: string; rev: number; made: number }[] = [];
    await w.app().edit(w.project, 'C is a rule too', (e) => { seen.push({ type: e.type, rev: w.brief.rev, made: w.created.length }); }, undefined, undefined, { reply: true });
    expect((run.started[0].input.transcript as { text: string }[]).map((m) => m.text)).toEqual(['Bookings for six clinics', 'Bookings for six clinics.']);
    expect(run.started[0].input).toMatchObject({ edit: 'C is a rule too', open: null });
    expect(w.created).toEqual([{ role: 'STUDIO', text: 'Done.\nRule: C\nAlerts: A booking is made', dimension: null, suggestions: [], label: null, about: null }]);
    expect(seen.at(-1)).toEqual({ type: 'edit.done', rev: 1, made: 1 });   // saved, then replied, then done
    await new Promise((r) => setTimeout(r, 0));
    expect(w.usage.map((u) => u.label)).toEqual(['Interview · change']);
  });

  test('a change that needed nothing, or only took something out, says so in its reply', async () => {
    const none = world('APP', asking('hm'), brief());
    await none.app().edit(none.project, 'hm', events().emit, undefined, undefined, { reply: true });
    expect(none.created.map((m) => m.text)).toEqual(['Nothing in the brief needed to change for that.']);
    reset();
    const out = world('APP', asking('Take A out'), brief());
    run.lines = [takeOutA];
    await out.app().edit(out.project, 'Take A out', events().emit, undefined, undefined, { reply: true });
    expect(out.created.map((m) => m.text)).toEqual(['Done: the brief is updated.']);
  });

  test('a reply that can’t be kept is no failure: the change is saved and edit.done is sent', async () => {
    const w = world('APP', asking('C is a rule too'), brief());
    run.lines = [setC];
    w.projects.addMessage = (async () => { throw new Error('the database is not there'); }) as never;
    const { got, emit } = events();
    await w.app().edit(w.project, 'C is a rule too', emit, undefined, undefined, { reply: true });
    expect(got.at(-1)).toEqual({ type: 'edit.done', applied: 1 });
    expect(w.brief.rev).toBe(1);
  });

  test('a change that failed with nothing recorded gets no reply', async () => {
    const w = world('APP', asking('C is a rule too'), brief());
    run.lines = [{ type: 'error', message: 'The interviewer stopped before it read the change. Try the change again.' }];
    const err = await w.app().edit(w.project, 'C is a rule too', events().emit, undefined, undefined, { reply: true }).catch((e) => e);
    expect(err).toBeInstanceOf(InterviewError);
    expect(w.created).toEqual([]);
  });
});

describe('InterviewService.edit for a website', () => {
  const brief = () => ({ ...emptySiteBrief(), openQuestions: ['Who pays?', 'When?'] });

  test('the same: edit mode, a set and a removal saved, no message, edit.done', async () => {
    const w = world('SITE', asked, brief());
    run.lines = [{ type: 'brief.patch', path: 'motion.ideas.-', value: 'Sections fade up' }, { type: 'brief.patch', op: 'remove', path: 'openQuestions.0', match: 'Who pays?' }];
    const { got, emit } = events();
    await w.svc().edit(w.project, 'fade the sections up; take out who pays', emit);
    expect(run.started[0].args.slice(-2)).toEqual(['--mode', 'edit']);
    expect(run.started[0].input).toMatchObject({ edit: 'fade the sections up; take out who pays', open: null });   // no question of one a turn waits for an edit to answer
    expect(got.map((e) => e.type)).toEqual(['brief.patch', 'brief.patch', 'edit.done']);
    const saved = w.brief.data as { motion: { ideas: string[] }; openQuestions: { text: string }[] };
    expect(saved.motion.ideas).toEqual(['Sections fade up']);
    expect(saved.openQuestions).toEqual([{ text: 'When?', label: '', about: '' }]);   // held as strings, found by their words, stored as objects
    expect(w.created).toEqual([]);
  });

  test('a change asked for in the chat gets Studio’s reply in a website’s plain lines (describeSitePatch), and the kit’s choice is not the interviewer’s to write', async () => {
    const w = world('SITE', asked, brief());
    run.lines = [{ type: 'brief.patch', path: 'site.name', value: 'Marrow & Grain' }, { type: 'brief.patch', path: 'kit.plain', value: true }];
    await w.svc().edit(w.project, 'call it Marrow & Grain', events().emit, undefined, undefined, { reply: true });
    expect(w.created).toHaveLength(1);
    expect(w.created[0].text).toBe('Done.\nNamed it Marrow & Grain');
    expect((w.brief.data as { kit: { plain: boolean } }).kit.plain).toBe(false);
  });

  test('a run that takes too long: the same edit words', async () => {
    const w = world('SITE', asked, brief());
    run.hang = true;
    const err = await w.svc(20).edit(w.project, 'x', events().emit).catch((e) => e);
    expect(err.message).toBe('The interviewer took too long. Try the change again.');
  });

  test('a run that recorded nothing and failed is an error', async () => {
    const w = world('SITE', asked, brief());
    run.lines = [{ type: 'error', message: 'nope' }];
    const err = await w.svc().edit(w.project, 'x', events().emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'nope' });
  });
});
