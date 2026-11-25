import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { ProjectsService } from '../src/studio/projects.service';
import { SITE_FIRST_QUESTION } from '../src/studio/site/site-interview.service';
import { interviewErrorEvent } from '../src/studio/interview-error';
import { sayAsked, transcriptOf } from '../src/studio/interview-ask';
import { InterviewRuns } from '../src/studio/interview-runs';
import { BRIEF_UNSAVED, batchQuestionSchema, briefSchema, emptyBrief, emptySiteBrief, type InterviewEvent } from '../src/studio/shared';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';
import { asked, events, install, msg, reset, run, world } from './interview-harness';

/**
 * An app's interview in plan mode (`InterviewService.read`): the interviewer reads the description (or the answers to its round), its
 * read-back, notes and questions are relayed as they come, and what it came for, its one round or its end, is kept as Studio's message
 * with its form, after the patches are saved once. A website's interview is one question a turn (`SiteInterviewService.turn`): its
 * question is streamed word by word and kept as Studio's message. On plain inputs (see interview-harness.ts).
 */
beforeAll(install);
beforeEach(reset);

const role = { key: 'desk', label: 'Front desk', description: 'Books patients in', staff: true };
const patch = { type: 'brief.patch', path: 'roles.-', value: role };
const usage = { type: 'usage', turns: 2, costUsd: 0.01, spend: [{ model: 'm', inputTokens: 1, outputTokens: 1 }] };
const said = (got: { type: string }[], type: string) => got.filter((e) => e.type === type);
const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 2)); };

/** A question of an app's round, as the interviewer prints it (Studio's pick: the second answer). */
const question = (id = 'cancel', over: Record<string, unknown> = {}) => ({
  id, header: 'Cancellations', question: 'What happens when a patient cancels late?', lead: '', dimension: 'rules', about: '',
  control: { kind: 'choice' }, suggestions: [{ label: 'Charge a fee', detail: '' }, { label: 'Ask them to rebook', detail: 'Studio offers the next free slot' }], pick: 1, ...over,
});
const RECAP = 'Six clinics, one front desk each.';
const round = (questions: object[] = [question()], recap = RECAP) => ({ type: 'questions', recap, questions });
const SUMMARY = 'Bookings and reminders for six clinics.';
const finish = (ready = true, over: Record<string, unknown> = {}) => ({ type: 'finish', summary: SUMMARY, decided: ['Staff are invited by the owner'], ready, ...over });
const STOPPED = { type: 'error', message: 'Studio stopped before it finished the brief. Try again.' };
const opening = [msg('PERSON', 'Bookings for six clinics', 0)];
/** A conversation whose round waits, then has its answers: the description, the round (m1), the answers (m2). */
const answered = (note = 'Keep it simple', more: ReturnType<typeof msg>[] = []) => [
  ...opening,
  msg('STUDIO', `${RECAP}\nCancellations: What happens when a patient cancels late?`, 1, null, { kind: 'questions', batch: 1, recap: RECAP, questions: [question()] }),
  msg('PERSON', 'Cancellations: Charge a fee', 2, null, { kind: 'answers', batch: 1, questionsId: 'm1', answers: [{ id: 'cancel', selected: ['Charge a fee'], other: '' }], note }),
  ...more,
];

describe('InterviewService.read', () => {
  test('a new project’s read runs the interviewer in open mode on its description, with no round and no older interview', async () => {
    const w = world('APP', opening, emptyBrief());
    run.lines = [finish()];
    await w.app().read(w.project, events().emit);
    expect(run.started).toHaveLength(1);
    expect(run.started[0].args).not.toContain('--mode');
    expect(run.started[0].input).toMatchObject({ mode: 'open', description: 'Bookings for six clinics', legacy: [], batch: null, version: 1 });
    expect(briefSchema.parse(run.started[0].input.brief)).toEqual(emptyBrief());
  });

  test('the read-back, the notes and each question are relayed as they come; the round is kept with its form and said in `questions` with the message’s id', async () => {
    const w = world('APP', opening, emptyBrief());
    run.lines = [
      { type: 'say', text: 'Six clinics, ' }, { type: 'say', text: 'one front desk each.' }, { type: 'noted', text: 'People: Front desk' }, patch,
      { type: 'question', index: 0, header: 'Cancellations', text: 'What happens when a patient cancels late?' }, round(), usage,
    ];
    const { got, emit } = events();
    const kept = await w.app().read(w.project, emit);
    expect(got.map((e) => e.type)).toEqual(['say', 'say', 'noted', 'brief.patch', 'question', 'questions']);
    const q = batchQuestionSchema.parse(question());
    expect(got.at(-1)).toEqual({ type: 'questions', id: 'm99', batch: 1, recap: RECAP, questions: [q] });
    expect(w.created).toEqual([{ role: 'STUDIO', text: `${RECAP}\nCancellations: What happens when a patient cancels late?`, dimension: null, suggestions: [], label: null, about: null, form: { kind: 'questions', batch: 1, recap: RECAP, questions: [q] } }]);
    expect(kept.id).toBe('m99');
    expect(briefSchema.parse(w.brief.data).roles).toEqual([role]);
    expect(w.brief.rev).toBe(1);   // one write, at delivery
    await new Promise((r) => setTimeout(r, 0));
    expect(w.usage.map((u) => u.label)).toEqual(['Interview · reading the description']);
  });

  test('the patches are saved once, when the round is delivered: not while they stream; then the look is asked for, then the round is kept and said', async () => {
    const w = world('APP', opening, emptyBrief());
    run.lines = [patch, { type: 'say', text: 'Six clinics.' }, patch, round()];
    const seen: { type: string; rev: number; made: number }[] = [];
    const order: string[] = [];
    await w.app().read(w.project, (e) => { seen.push({ type: e.type, rev: w.brief.rev, made: w.created.length }); }, undefined, { onSaved: () => order.push(`saved at rev ${w.brief.rev} with ${w.created.length} messages`) });
    expect(seen.filter((s) => s.type === 'brief.patch').every((s) => s.rev === 0)).toBe(true);
    expect(seen.find((s) => s.type === 'questions')).toEqual({ type: 'questions', rev: 1, made: 1 });
    expect(order).toEqual(['saved at rev 1 with 0 messages']);
    expect(briefSchema.parse(w.brief.data).roles).toHaveLength(2);
  });

  test('a finish on a brief that can be approved is the end: kept with its form and said in interview.done, what Studio decided one line each', async () => {
    const w = world('APP', opening, emptyBrief());
    run.lines = [patch, finish(true, { decided: ['  Staff are invited by the owner ', '', 'Patients sign up themselves', 7] })];
    const { got, emit } = events();
    let saved = 0;
    await w.app().read(w.project, emit, undefined, { onSaved: () => saved++ });
    const decided = ['Staff are invited by the owner', 'Patients sign up themselves'];
    expect(got.at(-1)).toEqual({ type: 'interview.done', id: 'm99', summary: SUMMARY, decided, ready: true });
    expect(w.created).toEqual([{ role: 'STUDIO', text: `${SUMMARY}\nStudio decided:\n- ${decided[0]}\n- ${decided[1]}`, dimension: null, suggestions: [], label: null, about: null, form: { kind: 'done', summary: SUMMARY, decided, ready: true } }]);
    expect([w.brief.rev, saved]).toEqual([1, 1]);
  });

  test('the caps are kept where the forms are written: four questions at most, the read-back and the summary cut at their length, six lines decided', async () => {
    const five = ['one', 'two', 'three', 'four', 'five'].map((id) => question(id));
    const w = world('APP', opening, emptyBrief());
    run.lines = [round(five, 'x'.repeat(1300))];
    const { got, emit } = events();
    await w.app().read(w.project, emit);
    const form = w.created[0].form as { questions: { id: string }[]; recap: string };
    expect(form.questions.map((q) => q.id)).toEqual(['one', 'two', 'three', 'four']);
    expect(form.recap).toHaveLength(1200);
    expect((got.at(-1) as { questions: unknown[] }).questions).toHaveLength(4);

    reset();
    const done = world('APP', opening, emptyBrief());
    run.lines = [finish(true, { summary: 's'.repeat(700), decided: ['1', '2', '3', '4', '5', '6', '7', '8'] })];
    await done.app().read(done.project, events().emit);
    expect(done.created[0].form).toEqual({ kind: 'done', summary: 's'.repeat(600), decided: ['1', '2', '3', '4', '5', '6'], ready: true });
  });

  test('a question of the round that does not read is left out, and one that repeats another’s id; a round of none that reads is not delivered, and the read tries again', async () => {
    const w = world('APP', opening, emptyBrief());
    run.lines = [round([question('cancel'), question('words', { control: { kind: 'words' } }), question('cancel', { header: 'Again' })])];
    await w.app().read(w.project, events().emit);
    expect((w.created[0].form as { questions: { id: string; header: string }[] }).questions.map((q) => [q.id, q.header])).toEqual([['cancel', 'Cancellations']]);

    reset();
    const none = world('APP', opening, emptyBrief());
    run.script = [[round([question('words', { control: { kind: 'words' } })])], [finish()]];
    const { got, emit } = events();
    await none.app().read(none.project, emit);
    expect(run.started).toHaveLength(2);
    expect(got.at(-1)).toMatchObject({ type: 'interview.done', ready: true });
    expect(none.created.map((m) => (m.form as { kind: string }).kind)).toEqual(['done']);
  });

  test('an answers read: the round as the card drew it, the answers, and the note with what the person said after them', async () => {
    const w = world('APP', answered('Keep it simple', [msg('PERSON', 'And a waiting list, please', 3)]), emptyBrief());
    run.lines = [finish(), usage];
    await w.app().read(w.project, events().emit);
    expect(run.started[0].input).toMatchObject({
      mode: 'answers', description: 'Bookings for six clinics', legacy: [],
      batch: { questions: [batchQuestionSchema.parse(question())], answers: [{ id: 'cancel', selected: ['Charge a fee'], other: '' }], note: 'Keep it simple\nAlso said: And a waiting list, please' },
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(w.usage.map((u) => u.label)).toEqual(['Interview · reading the answers']);
  });

  test('more words sent while a new project’s read was stalled are part of its description', async () => {
    const w = world('APP', [...opening, msg('PERSON', 'Patients book online; the front desk confirms.', 1)], emptyBrief());
    run.lines = [finish()];
    await w.app().read(w.project, events().emit);
    expect(run.started[0].input).toMatchObject({ mode: 'open', description: 'Bookings for six clinics\n\nPatients book online; the front desk confirms.', legacy: [], batch: null });
  });

  test('an older interview, asked one question a turn, is wrapped up in an open read: its first message is the description, the rest its transcript', async () => {
    const w = world('APP', asked, emptyBrief());
    run.lines = [finish(), usage];
    await w.app().read(w.project, events().emit);
    expect(run.started[0].input).toMatchObject({ mode: 'open', description: 'Bookings for six clinics', batch: null });
    expect(run.started[0].input.legacy).toEqual(transcriptOf(asked.slice(1)));
    await new Promise((r) => setTimeout(r, 0));
    expect(w.usage.map((u) => u.label)).toEqual(['Interview · wrapping up']);
  });

  test('an older interview whose round is from before plan mode (it does not read) is wrapped up the same way, its old answers in the transcript', async () => {
    const old = { kind: 'questions', batch: 1, intro: 'A few things only you can decide.', recap: '', questions: [{ id: 'pay', header: 'Payments', question: 'How do patients pay?', dimension: 'rules', options: [{ label: 'Card' }, { label: 'Cash' }] }] };
    const rows = [...opening, msg('STUDIO', 'A few things only you can decide.', 1, 'rules', old), msg('PERSON', 'Payments: Card', 2, null, { kind: 'answers', batch: 1, questionsId: 'm1', answers: [{ id: 'pay', selected: ['Card'], other: '' }], note: '' })];
    const w = world('APP', rows, emptyBrief());
    run.lines = [finish()];
    await w.app().read(w.project, events().emit);
    expect(run.started[0].input).toMatchObject({ mode: 'open', description: 'Bookings for six clinics', batch: null });
    expect((run.started[0].input.legacy as { text: string }[]).map((l) => l.text)).toEqual(['A few things only you can decide.', 'Payments: Card']);
  });

  test('a try with neither its round nor its end is tried once more from the brief with what it wrote; its questions are taken back, Studio says it tries again, and the read-back is said once', async () => {
    const w = world('APP', opening, emptyBrief());
    run.script = [
      [{ type: 'say', text: 'Six clinics.' }, patch, { type: 'question', index: 0, header: 'Cancellations', text: 'What happens?' }, STOPPED, usage],
      [{ type: 'say', text: 'Six clinics, again.' }, finish(), usage],
    ];
    const { got, emit } = events();
    await w.app().read(w.project, emit);
    expect(run.started).toHaveLength(2);
    expect(briefSchema.parse(run.started[1].input.brief).roles).toEqual([role]);   // the second try reads what the first wrote
    expect(run.started.map((r) => r.input.retry)).toEqual([false, true]);   // and is told so, so it appends nothing twice
    expect(got.map((e) => e.type)).toEqual(['say', 'brief.patch', 'question', 'retract', 'interview.thinking', 'interview.done']);
    expect(got[4]).toEqual({ type: 'interview.thinking', text: 'Trying again' });
    expect(briefSchema.parse(w.brief.data).roles).toEqual([role]);
    expect(w.brief.rev).toBe(1);   // saved once, with the second try's delivery
    await new Promise((r) => setTimeout(r, 0));
    expect(w.usage.map((u) => u.label)).toEqual(['Interview · reading the description', 'Interview · reading the description · retry']);
  });

  test('a first try that said no read-back lets the second say its own', async () => {
    const w = world('APP', opening, emptyBrief());
    run.script = [[STOPPED], [{ type: 'say', text: 'Six clinics.' }, finish()]];
    const { got, emit } = events();
    await w.app().read(w.project, emit);
    expect(said(got, 'say')).toEqual([{ type: 'say', text: 'Six clinics.' }]);
  });

  test('a finish on a brief that can’t be approved is not the end: the read tries again, and stalls with why when the second says the same; nothing is kept', async () => {
    const w = world('APP', opening, emptyBrief());
    run.script = [[finish(false)], [finish(false)]];
    const err = await w.app().read(w.project, events().emit).catch((e) => e);
    expect(run.started).toHaveLength(2);
    expect(err.message).toMatch(/^Studio couldn’t finish the brief: it covers \d+% and needs 85%/);
    expect(err.message).toMatch(/Try again\.$/);
    expect(w.projects.interviewErrors.get('p1')).toBe(err.message);
    expect(w.created).toEqual([]);
  });

  test('twice with neither, on a brief that can be approved with what was written: it is done by itself, its one-liner the summary, how people get in what Studio decided', async () => {
    const w = world('APP', opening, BRIEFS.harbour);
    run.script = [[STOPPED], [STOPPED]];
    const { got, emit } = events();
    await w.app().read(w.project, emit);
    const summary = briefSchema.parse(BRIEFS.harbour).app.oneLiner;
    expect(got.at(-1)).toEqual({ type: 'interview.done', id: 'm99', summary, decided: [], ready: true });   // its brief says nothing of how people get in
    expect(w.created[0].form).toEqual({ kind: 'done', summary, decided: [], ready: true });

    reset();
    const signUp = [{ role: 'manager', how: 'created' }, { role: 'frontDesk', how: 'invite' }, { role: 'physio', how: 'invite' }, { role: 'patient', how: 'self' }];
    const access = { ...briefSchema.parse(BRIEFS.harbour).access, signUp, inviteBy: ['manager'] };
    const said = world('APP', opening, { ...BRIEFS.harbour, access });
    run.script = [[STOPPED], [STOPPED]];
    await said.app().read(said.project, events().emit);
    expect(said.created[0].form).toEqual({ kind: 'done', summary, decided: ['Sign-in: Operations manager has an account from the start; Front desk is invited; Physio is invited; Patient signs up themselves'], ready: true });
  });

  test('twice with neither on a brief that can’t be approved: what was written is saved, and the read stalls with the interviewer’s reason, which the next read clears', async () => {
    const w = world('APP', opening, emptyBrief());
    run.script = [[patch, STOPPED], [STOPPED]];
    const err = await w.app().read(w.project, events().emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'Studio stopped before it finished the brief. Try again.' });
    expect([w.brief.rev, briefSchema.parse(w.brief.data).roles]).toEqual([1, [role]]);
    expect(w.created).toEqual([]);
    expect(w.projects.interviewErrors.get('p1')).toBe('Studio stopped before it finished the brief. Try again.');
    reset();
    run.lines = [finish()];
    await w.app().read(w.project, events().emit);
    expect(w.projects.interviewErrors.has('p1')).toBe(false);
  });

  test('twice with neither and no reason: Studio’s own sentence', async () => {
    const w = world('APP', opening, emptyBrief());
    const err = await w.app().read(w.project, events().emit).catch((e) => e);
    expect(err.message).toBe('Studio couldn’t finish writing the brief. Try again.');
  });

  test('a read that is cancelled saves nothing and keeps nothing', async () => {
    const w = world('APP', opening, emptyBrief());
    run.lines = [patch, round()];
    const ctrl = new AbortController();
    ctrl.abort();
    const err = await w.app().read(w.project, events().emit, ctrl.signal).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'Stopped.' });
    expect(w.brief.rev).toBe(0);
    expect(w.created).toEqual([]);
  });

  test('a brief that will not take the patches fails the read as unsaved, at once: no round is kept and it is not tried again', async () => {
    const w = world('APP', opening, emptyBrief());
    run.lines = [{ type: 'brief.patch', op: 'remove', path: 'rules.0', match: 'Words nobody wrote' }, round()];
    const { got, emit } = events();
    const err = await w.app().read(w.project, emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: BRIEF_UNSAVED, code: 'unsaved' });
    expect(said(got, 'questions')).toEqual([]);
    expect(w.created).toEqual([]);
    expect(run.started).toHaveLength(1);
  });

  test('a try that takes too long is stopped and tried again; two stall the read in a read’s words', async () => {
    const w = world('APP', opening, emptyBrief());
    run.hang = true;
    const err = await w.app(20).read(w.project, events().emit).catch((e) => e);
    expect(run.started).toHaveLength(2);
    expect(run.killed).toBeGreaterThanOrEqual(2);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'Studio took too long writing the brief. Try again.' });
  });

  test('Claude not available: the sentence, nothing is run, and the interview stalls with it', async () => {
    const w = world('APP', opening, emptyBrief());
    run.problem = 'Claude Code isn’t signed in on this machine.';
    const err = await w.app().read(w.project, events().emit).catch((e) => e);
    expect(err.message).toBe('Claude Code isn’t signed in on this machine.');
    expect(run.started).toEqual([]);
    expect(w.projects.interviewErrors.get('p1')).toBe('Claude Code isn’t signed in on this machine.');
  });

  test('a follow-up round is shown after the first round’s answers, as round 2: the read gets round 1 and its answers, and the form and the event say batch 2', async () => {
    const w = world('APP', answered(), BRIEFS.harbour);
    run.lines = [round([question('waitlist', { header: 'Waiting list', question: 'Who joins the waiting list when a day is full?' })], 'One more thing.')];
    const { got, emit } = events();
    await w.app().read(w.project, emit);
    expect(run.started[0].input).toMatchObject({ mode: 'answers', round: 1, earlier: [] });
    expect(said(got, 'questions')).toMatchObject([{ type: 'questions', id: 'm99', batch: 2, recap: 'One more thing.' }]);
    expect(w.created[0].form).toMatchObject({ kind: 'questions', batch: 2 });
  });

  test('the follow-up’s read gets both rounds: the latest as `batch`, round 1 as `earlier`, each with the words said after its answers; the description is what came before round 1', async () => {
    const two = [
      ...answered('Keep it simple', [msg('PERSON', 'And a waiting list, please', 3)]),
      msg('STUDIO', 'One more thing.\nWaiting list: Who joins?', 4, null, { kind: 'questions', batch: 2, recap: 'One more thing.', questions: [question('waitlist')] }),
      msg('PERSON', 'Follow-up:\nCancellations: Studio’s pick', 5, null, { kind: 'answers', batch: 2, questionsId: 'm4', answers: [], note: '' }),
    ];
    const w = world('APP', two, BRIEFS.harbour);
    run.lines = [finish(), usage];
    await w.app().read(w.project, events().emit);
    const q = (id: string) => batchQuestionSchema.parse(question(id));
    expect(run.started[0].input).toMatchObject({
      mode: 'answers', round: 2, description: 'Bookings for six clinics', legacy: [],
      batch: { questions: [q('waitlist')], answers: [], note: '' },
      earlier: [{ questions: [q('cancel')], answers: [{ id: 'cancel', selected: ['Charge a fee'], other: '' }], note: 'Keep it simple\nAlso said: And a waiting list, please' }],
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(w.usage.map((u) => u.label)).toEqual(['Interview · reading the answers · follow-up']);
  });

  test('a third round is never shown: an interview that asked twice ends on the brief as it is', async () => {
    const rows = [
      ...answered(),
      msg('STUDIO', RECAP, 3, null, { kind: 'questions', batch: 2, recap: RECAP, questions: [question('again')] }),
      msg('PERSON', 'Anything else?', 4),
    ];
    const w = world('APP', rows, BRIEFS.harbour);
    run.lines = [round([question('third')])];
    const { got, emit } = events();
    await w.app().read(w.project, emit);
    expect(said(got, 'questions')).toEqual([]);
    expect(got.at(-1)).toMatchObject({ type: 'interview.done', ready: true });
    expect((w.created[0].form as { kind: string }).kind).toBe('done');
  });
});

describe('what Studio says while it reads', () => {
  const thought = (text: string) => ({ type: 'thinking', text });

  test('a thought is relayed as interview.thinking; one that names a tool, or shows the model’s workings, is not', async () => {
    const w = world('APP', opening, emptyBrief());
    run.lines = [
      thought('Two directors sign above $10,000.'), thought('I will call update_brief with the roles.'), thought('  '),
      thought('The ask call did succeed, though, so I can’t redo it.'), thought('The front desk works from Today, so they see most changes.'), finish(),
    ];
    const { got, emit } = events();
    await w.app().read(w.project, emit);
    expect(said(got, 'interview.thinking')).toEqual([{ type: 'interview.thinking', text: 'Two directors sign above $10,000.' }, { type: 'interview.thinking', text: 'The front desk works from Today, so they see most changes.' }]);
  });

  test('nothing the run thinks, writes, notes, reads back or asks once its round is kept is relayed', async () => {
    const w = world('APP', opening, emptyBrief());
    run.hang = true;
    run.lines = [thought('Two directors sign above $10,000.'), round()];
    const { got, emit } = events();
    const read = w.app().read(w.project, emit);
    await until(() => got.some((e) => e.type === 'questions'));
    for (const late of [thought('The round is shown.'), { type: 'writing', path: 'finish' }, { type: 'noted', text: 'People: Owner' }, { type: 'say', text: 'More.' }, { type: 'question', index: 1, header: 'Late', text: 'Late?' }, { type: 'retract' }]) run.feeds[0](late);
    run.release!();
    await read;
    expect(got.map((e) => e.type)).toEqual(['interview.thinking', 'questions']);
  });

  test('a writing line is relayed as interview.writing, before the patch it is about; its name only when it is fit to show', async () => {
    const w = world('APP', opening, emptyBrief());
    run.lines = [
      { type: 'writing', path: 'screens.-', name: 'Today' },
      { type: 'writing', path: 'roles.-', name: 'Fix the JSON schema' },   // names the machinery: the piece goes without its name
      { type: 'writing', path: 'records.-', name: 'x'.repeat(61) },
      { type: 'writing', path: 'rules.0', remove: true },
      { type: 'writing', name: 'No path' },
      patch,
      { type: 'writing', path: 'ask_batch' },
      round(),
    ];
    const { got, emit } = events();
    await w.app().read(w.project, emit);
    expect(got.map((e) => e.type)).toEqual(['interview.writing', 'interview.writing', 'interview.writing', 'interview.writing', 'brief.patch', 'interview.writing', 'questions']);
    expect(said(got, 'interview.writing')).toEqual([
      { type: 'interview.writing', path: 'screens.-', name: 'Today' },
      { type: 'interview.writing', path: 'roles.-' },
      { type: 'interview.writing', path: 'records.-' },
      { type: 'interview.writing', path: 'rules.0', remove: true },
      { type: 'interview.writing', path: 'ask_batch' },
    ]);
    expect(w.brief.rev).toBe(1);   // only the one patch was written: a writing line changes nothing in the brief
    expect(JSON.stringify(w.brief.data)).not.toContain('Today');
  });

  test('a patch carries its note when it is a few plain words; a long or wordy one is dropped and the patch still goes', async () => {
    const w = world('APP', opening, emptyBrief());
    run.lines = [{ ...patch, note: 'Noted as a rule' }, { ...patch, note: 'x'.repeat(60) }, { ...patch, note: 'one two three four five six seven eight nine' }, { ...patch, note: 'Noted the patch' }, finish()];
    const { got, emit } = events();
    await w.app().read(w.project, emit);
    expect((said(got, 'brief.patch') as { note?: string }[]).map((p) => p.note)).toEqual(['Noted as a rule', undefined, undefined, undefined]);   // the last names the machinery
    expect(w.brief.rev).toBe(1);   // notes are not stored with the patches
    expect(JSON.stringify(w.brief.data)).not.toContain('Noted');
  });

  test('what Studio notes is sent on one line, a long note cut with an ellipsis, markup and empty ones dropped; a word of the app’s own (a tool, coverage) is no machinery', async () => {
    const w = world('APP', opening, emptyBrief());
    const long = `Keeps: Patient — ${'name, phone, '.repeat(12)}notes`;
    run.lines = [{ type: 'noted', text: 'Keeps: Tool —\n serial number' }, { type: 'noted', text: long }, { type: 'noted', text: '<b>People</b>' }, { type: 'noted', text: '  ' }, { type: 'noted', text: 'Areas: Coverage, Claims' }, finish()];
    const { got, emit } = events();
    await w.app().read(w.project, emit);
    const notes = said(got, 'noted').map((e) => (e as { text: string }).text);
    expect(notes[0]).toBe('Keeps: Tool — serial number');
    expect(notes[1]).toHaveLength(120);
    expect(notes[1].endsWith('…')).toBe(true);
    expect(notes.slice(2)).toEqual(['Areas: Coverage, Claims']);
  });

  test('a question is sent while the round is written only with its place, its tab and its words; the tab is cut at 16 characters', async () => {
    const w = world('APP', opening, emptyBrief());
    run.lines = [
      { type: 'question', index: 0, header: 'Cancellations and refunds', text: 'What happens when a patient cancels late?' },
      { type: 'question', index: -1, header: 'Bad', text: 'A place before the first?' },
      { type: 'question', index: 1.5, header: 'Bad', text: 'Half a place?' },
      { type: 'question', index: 2, header: '', text: 'No tab?' },
      { type: 'question', index: 3, header: 'Words' },
      { type: 'retract' },
      round(),
    ];
    const { got, emit } = events();
    await w.app().read(w.project, emit);
    expect(said(got, 'question')).toEqual([{ type: 'question', index: 0, header: 'Cancellations a…', text: 'What happens when a patient cancels late?' }]);
    expect(said(got, 'retract')).toHaveLength(1);
  });

  test('the read-back is relayed as it is written, each piece adding to the words before it, a blank between blocks as the interviewer sends it', async () => {
    const w = world('APP', opening, emptyBrief());
    run.lines = [{ type: 'say', text: 'Six clinics' }, { type: 'say', text: '' }, { type: 'say', text: ', one desk each.' }, { type: 'say', text: '\n\n' }, { type: 'say', text: 'Patients book online.' }, finish()];
    const { got, emit } = events();
    await w.app().read(w.project, emit);
    expect(said(got, 'say').map((e) => (e as { text: string }).text).join('')).toBe('Six clinics, one desk each.\n\nPatients book online.');
  });

  test('a stored lead or details that are not a lead or details are served as null, a good one as it is', () => {
    const projects = new ProjectsService({} as never, {} as never, {} as never, new InterviewRuns());
    const row = { ...msg('STUDIO', 'Who signs?', 1), suggestions: ['One', 'Two'] };
    expect(projects.messageView({ ...row, lead: 'x', details: { a: 1 } } as never)).toMatchObject({ lead: null, details: null });
    expect(projects.messageView({ ...row, lead: ['Said first.', ''], details: ['only one'] } as never)).toMatchObject({ lead: null, details: null });
    expect(projects.messageView({ ...row, lead: ['Said first.'], details: [null, 'Both sign'] } as never)).toMatchObject({ lead: ['Said first.'], details: [null, 'Both sign'] });
    expect(projects.messageView(row as never)).toMatchObject({ lead: null, details: null });
  });

  test('sayAsked writes the brief between the lead and the message', async () => {
    const order: string[] = [];
    await sayAsked(async () => { order.push('message'); return { id: 'm1' }; }, { question: 'Q?', lead: ['One.'], dimension: 'rules', suggestions: ['A'], details: null, label: '', about: '' }, (e: InterviewEvent) => { order.push(e.type); }, async () => { order.push('brief'); });
    expect(order).toEqual(['question.delta', 'brief', 'message', 'question.done']);
  });
});

/* ---------------- a website's turn: one question at a time ---------------- */

const siteRows = [msg('PERSON', 'A site for a bakery', 0), msg('STUDIO', 'Who is it for?', 1, 'audience'), msg('PERSON', 'People nearby', 2)];
const siteAsk = { type: 'ask', question: 'Which pages do people need?', dimension: 'pages', suggestions: ['About and Contact'] };
const sitePatch = { type: 'brief.patch', path: 'site.audience', value: 'People nearby' };
/** A website's project over a copy of `rows` (a test may change its rows in place). */
const site = (rows = siteRows) => world('SITE', [...rows], emptySiteBrief());

describe('SiteInterviewService.turn', () => {
  test('the turn over the site brief: transcript, answer, patches saved, the question kept with its site dimension', async () => {
    const w = site();
    run.lines = [sitePatch, siteAsk, usage];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(run.started[0].args).not.toContain('--mode');
    const input = run.started[0].input as { answer: string; transcript: { text: string; dimension: string | null }[] };
    expect(input.answer).toBe('People nearby');
    expect(input.transcript).toEqual([{ role: 'PERSON', text: 'A site for a bakery', dimension: null }, { role: 'STUDIO', text: 'Who is it for?', dimension: 'audience' }]);
    expect(got.map((e) => e.type)).toEqual(['brief.patch', 'question.done']);
    expect(got.at(-1)).toEqual({ type: 'question.done', id: 'm99', dimension: 'pages', suggestions: ['About and Contact'], label: '', about: '', text: 'Which pages do people need?' });
    expect(w.created).toEqual([{ role: 'STUDIO', text: 'Which pages do people need?', dimension: 'pages', suggestions: ['About and Contact'], label: null, about: null }]);
    expect((w.brief.data as { site: { audience: string } }).site.audience).toBe('People nearby');
    expect(w.brief.rev).toBe(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(w.usage.map((u) => u.label)).toEqual(['Interview · answer 1']);
  });

  test('the usage of the opening question is its own; the opening turn answers the one-liner', async () => {
    const w = site([siteRows[0]]);
    run.lines = [siteAsk, usage];
    await w.svc().turn(w.project, events().emit);
    await new Promise((r) => setTimeout(r, 0));
    expect(w.usage.map((u) => u.label)).toEqual(['Interview · opening question']);
    expect((run.started[0].input as { answer: string }).answer).toBe('A site for a bakery');
  });

  test('a website’s turn relays the thought, the note and the question in pieces the same way', async () => {
    const w = site();
    run.lines = [{ type: 'thinking', text: 'The bakery sells on the day it bakes.' }, { ...sitePatch, note: 'Noted who it is for' }, { ...siteAsk, lead: ['Most visitors are neighbours.'], suggestions: ['About', 'Contact'], details: ['Who you are', null] }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(got.map((e) => e.type)).toEqual(['interview.thinking', 'brief.patch', ...Array(4).fill('question.delta'), 'question.done']);
    expect(got.find((e) => e.type === 'brief.patch')).toMatchObject({ note: 'Noted who it is for' });
    expect(got.at(-1)).toMatchObject({ text: 'Which pages do people need?', lead: ['Most visitors are neighbours.'], details: ['Who you are', null] });
    expect(w.created[0]).toMatchObject({ lead: ['Most visitors are neighbours.'], details: ['Who you are', null] });
  });

  test('a website’s turn relays what is being written, and leaves out a thought that shows the workings or comes after the question', async () => {
    const w = site();
    run.hang = true;
    run.lines = [
      { type: 'writing', path: 'pages.-', name: 'Visit' }, { type: 'writing', path: 'site.tagline', name: 'Update the schema' }, { type: 'writing', path: 'ask' },
      { type: 'thinking', text: 'The ask call did succeed, though, so I can’t redo it.' }, { type: 'thinking', text: 'The bakery sells on the day it bakes.' }, siteAsk,
    ];
    const { got, emit } = events();
    const turn = w.svc().turn(w.project, emit);
    await until(() => got.some((e) => e.type === 'question.done'));
    run.feeds[0]({ type: 'thinking', text: 'The previews are next.' });
    run.feeds[0]({ type: 'writing', path: 'pages.-', name: 'Late' });
    run.release!();
    await turn;
    expect(got.map((e) => (e.type === 'interview.writing' ? `writing ${e.path}${e.name ? ` ${e.name}` : ''}` : e.type))).toEqual(['writing pages.- Visit', 'writing site.tagline', 'writing ask', 'interview.thinking', 'question.done']);
    expect(got.find((e) => e.type === 'interview.thinking')).toEqual({ type: 'interview.thinking', text: 'The bakery sells on the day it bakes.' });
  });

  test('a label is cut at 60 characters, and what is not a ref is not kept as one; a label and a ref are kept as they come, each without the other', async () => {
    const cut = site();
    run.lines = [{ ...siteAsk, label: 'x'.repeat(90), about: 'the visit page' }];
    const { got, emit } = events();
    await cut.svc().turn(cut.project, emit);
    expect(got.at(-1)).toMatchObject({ label: 'x'.repeat(60), about: '' });
    expect(cut.created[0]).toMatchObject({ label: 'x'.repeat(60), about: null });

    reset();
    const w = site();
    run.lines = [{ ...siteAsk, label: 'The Visit address?', about: 'page:visit' }];
    const kept = events();
    await w.svc().turn(w.project, kept.emit);
    expect(kept.got.at(-1)).toMatchObject({ label: 'The Visit address?', about: 'page:visit' });
    expect(w.created[0]).toMatchObject({ label: 'The Visit address?', about: 'page:visit' });

    reset();
    const half = site();
    run.lines = [{ ...siteAsk, label: 'Opening hours?' }];
    await half.svc().turn(half.project, events().emit);
    expect(half.created[0]).toMatchObject({ label: 'Opening hours?', about: null });
  });

  test('a lead of more than three lines says the rest in its third: nothing the question rests on is dropped', async () => {
    const w = site();
    const lead = ['One.', 'Two.', 'Three.', ' Four. ', 'Five.'];
    run.lines = [{ ...siteAsk, suggestions: ['A', 'B'], lead }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    const joined = ['One.', 'Two.', 'Three. Four. Five.'];
    expect(said(got, 'question.delta').map((e) => (e as { text: string }).text).join('')).toBe(joined.join('\n'));
    expect(got.at(-1)).toMatchObject({ type: 'question.done', lead: joined });
    expect(w.created[0]).toMatchObject({ lead: joined });
    expect(transcriptOf([...siteRows, { ...msg('STUDIO', 'Which pages do people need?', 3, 'pages'), lead: w.created[0].lead } as never])[3]).toMatchObject({ lead: joined });   // the interviewer reads it back
  });

  test('the lead is said first, then the brief is written, then the question is kept and done: a page that joins sees the question with the patches', async () => {
    const w = site();
    run.lines = [sitePatch, { ...siteAsk, suggestions: ['A', 'B'], lead: ['One.', 'Two.'] }];
    const seen: { type: string; rev: number; made: number }[] = [];
    await w.svc().turn(w.project, (e) => { seen.push({ type: e.type, rev: w.brief.rev, made: w.created.length }); });
    const at = (t: string) => seen.filter((s) => s.type === t);
    expect(at('question.delta').length).toBeGreaterThan(0);
    expect(at('question.delta').every((s) => s.rev === 0 && s.made === 0)).toBe(true);   // nothing is written while the lead is said
    expect(at('question.done')).toEqual([{ type: 'question.done', rev: 1, made: 1 }]);   // both are by the time it is done
  });

  test('a lead or details that are not whole are dropped, and the question is still asked', async () => {
    const w = site();
    run.lines = [{ ...siteAsk, suggestions: ['A', 'B'], lead: ['one', '', 'three'], details: [null, null] }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(got.map((e) => e.type)).toEqual(['question.done']);
    expect(got.at(-1)).toMatchObject({ text: 'Which pages do people need?' });
    expect(got.at(-1)).not.toHaveProperty('lead');
    expect(got.at(-1)).not.toHaveProperty('details');
    expect(w.created[0].lead).toBeUndefined();
    expect(w.created[0].details).toBeUndefined();
  });

  test('a brief that will not take the patches fails the turn as unsaved: no question follows', async () => {
    const w = site();
    run.lines = [{ type: 'brief.patch', op: 'remove', path: 'motion.ideas.0', match: 'Words nobody wrote' }, siteAsk];
    const { got, emit } = events();
    const err = await w.svc().turn(w.project, emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'Studio couldn’t save that to the brief.', code: 'unsaved' });
    expect(got.some((e) => e.type === 'question.done')).toBe(false);
    expect(w.created).toEqual([]);
  });

  test('no question and a failure: the failure, and no question is made up', async () => {
    const w = site();
    run.lines = [{ type: 'error', message: 'The interviewer stopped before asking the next question. Send your answer again.' }];
    const err = await w.svc().turn(w.project, events().emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'The interviewer stopped before asking the next question. Send your answer again.' });
    expect(w.created).toEqual([]);
  });

  test('Claude not available: the sentence, and nothing is run', async () => {
    const w = site();
    run.problem = 'Claude Code isn’t signed in on this machine.';
    const err = await w.svc().turn(w.project, events().emit).catch((e) => e);
    expect(err.message).toBe('Claude Code isn’t signed in on this machine.');
    expect(run.started).toEqual([]);
  });

  test('cancelled: nothing saved or asked; too slow: the answer’s words; no question and no failure: the site’s own question, said the same way', async () => {
    const cancelled = site();
    run.lines = [sitePatch, siteAsk];
    const ctrl = new AbortController();
    ctrl.abort();
    const err = await cancelled.svc().turn(cancelled.project, events().emit, ctrl.signal).catch((e) => e);
    expect(err.message).toBe('The answer was cancelled.');
    expect(cancelled.brief.rev).toBe(0);
    expect(cancelled.created).toEqual([]);

    reset();
    const slow = site();
    run.hang = true;
    expect((await slow.svc(20).turn(slow.project, events().emit).catch((e) => e)).message).toBe('The interviewer took too long. Send your answer again.');

    reset();
    const bare = site([siteRows[0]]);
    const { got, emit } = events();
    await bare.svc().turn(bare.project, emit);
    expect(bare.created).toEqual([{ role: 'STUDIO', text: SITE_FIRST_QUESTION.text, dimension: 'purpose', suggestions: [], label: null, about: null, control: { kind: 'words' } }]);
    expect(got.map((e) => e.type)).toEqual(['question.done']);   // no lead: nothing is streamed
  });
});

describe('a website’s picked answer, and the second lines of its suggestions', () => {
  /** A question with a lead and a second line for its second answer, and the person's answer to it. */
  const questioned = (answer: string, effects: unknown = null) => [
    siteRows[0],
    { ...msg('STUDIO', 'Which pages?', 1, 'pages'), suggestions: ['About', 'Contact'], lead: ['Most visitors are neighbours.'], details: [null, 'A form and a map'], effects },
    msg('PERSON', answer, 2),
  ];
  type Input = { transcript: { lead?: string[]; detail?: string }[]; picked?: { option: number; detail?: string }; answerDetail?: string };
  const idea = (text: string) => ({ path: 'motion.ideas.-', value: text });

  test('the interviewer gets each question’s lead in the transcript', async () => {
    const w = site(questioned('Contact'));
    await w.svc().turn(w.project, events().emit);
    const input = run.started[0].input as Input;
    expect(input.transcript[1].lead).toEqual(['Most visitors are neighbours.']);
    expect(input.transcript[0]).not.toHaveProperty('lead');
  });

  test('a picked answer sends its detail as answerDetail whether or not its effects applied; picked itself has none', async () => {
    const effect = idea('The map is on Contact');
    const applied = site(questioned('Contact', [null, [effect]]));
    await applied.svc().turn(applied.project, events().emit, undefined, { message: 'm1', option: 1 });
    const withEffects = run.started[0].input as Input;
    expect(withEffects.picked).toEqual({ option: 1, applied: [effect] });   // the effects applied, and no detail rides on picked
    expect(withEffects.answerDetail).toBe('A form and a map');

    const bare = site(questioned('Contact'));   // a pick whose effects were never stored
    await bare.svc().turn(bare.project, events().emit, undefined, { message: 'm1', option: 1 });
    const noEffects = run.started[1].input as Input;
    expect(noEffects.picked).toBeUndefined();
    expect(noEffects.answerDetail).toBe('A form and a map');
  });

  test('a turn that failed after a pick was applied, and is sent again, does not apply the pick twice: the interviewer is told it was applied, and the brief is written once', async () => {
    const effect = idea('The map is on Contact');
    const w = site(questioned('Contact', [null, [effect]]));
    run.lines = [{ type: 'error', message: 'The interviewer stopped before asking the next question. Send your answer again.' }];
    await expect(w.svc().turn(w.project, events().emit, undefined, { message: 'm1', option: 1 })).rejects.toThrow();
    const ideas = () => (w.brief.data as { motion: { ideas: string[] } }).motion.ideas;
    expect(ideas()).toEqual(['The map is on Contact']);
    expect(w.brief.rev).toBe(1);
    w.rows[1].effects = w.effects.m1;   // what the question holds now: the previews are gone, what the pick applied is kept in their place
    expect(w.rows[1].effects).toEqual({ option: 1, applied: [effect] });
    run.lines = [];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit, undefined, { message: 'm1', option: 1 });   // the person sends it again
    expect(w.brief.rev).toBe(1);   // not written again
    expect(ideas()).toEqual(['The map is on Contact']);
    expect((run.started.at(-1)!.input as Input).picked).toEqual({ option: 1, applied: [effect] });
    expect(got.some((e) => e.type === 'brief.patch')).toBe(false);   // the page read the brief after its failed turn
  });

  test('a typed answer that is not a suggestion as written, or whose suggestion has no second line, sends no answerDetail', async () => {
    const typed = site(questioned('Contact, with a map'));
    await typed.svc().turn(typed.project, events().emit);
    const plain = site(questioned('About'));   // a suggestion, with no second line
    await plain.svc().turn(plain.project, events().emit);
    const first = site([siteRows[0]]);   // no question before it
    await first.svc().turn(first.project, events().emit);
    for (const r of run.started) expect(r.input).not.toHaveProperty('answerDetail');
    expect(run.started).toHaveLength(3);
  });

  test('a past picked answer in the transcript carries its detail, in a turn and in an edit', async () => {
    const rows = [...questioned('Contact'), msg('STUDIO', 'Who is it for?', 3, 'audience'), msg('PERSON', 'Neighbours', 4)];
    const w = site(rows);
    await w.svc().turn(w.project, events().emit);
    const input = run.started[0].input as Input;
    expect(input.transcript.map((m) => m.detail)).toEqual([undefined, undefined, 'A form and a map', undefined]);
    expect(input.answerDetail).toBeUndefined();   // the latest answer, "Neighbours", is not a suggestion

    await w.svc().edit(w.project, 'Take out: nothing', events().emit);
    expect((run.started[1].input as Input).transcript.map((m) => m.detail)).toEqual([undefined, undefined, 'A form and a map', undefined, undefined]);
  });
});

describe('the control and the focus of a website’s question', () => {
  const six = ['About', 'Menu', 'Contact', 'Visit', 'Shop', 'Journal'];
  const control = { kind: 'multi', on: [0, 2] };
  const questionDone = (got: { type: string }[]) => got.at(-1) as Record<string, unknown>;

  test('a control and a focus are kept with the question and sent in question.done; a multi keeps all six answers', async () => {
    const w = site();
    run.lines = [{ ...siteAsk, suggestions: six, control, focus: ' pages ' }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(questionDone(got)).toEqual({ type: 'question.done', id: 'm99', dimension: 'pages', suggestions: six, label: '', about: '', text: 'Which pages do people need?', control, focus: 'pages' });
    expect(w.created).toEqual([{ role: 'STUDIO', text: 'Which pages do people need?', dimension: 'pages', suggestions: six, label: null, about: null, control, focus: 'pages' }]);
  });

  test('a choice is cut at four answers and a scale at five, by the kind the control names', async () => {
    const w = site();
    run.lines = [{ ...siteAsk, suggestions: six, control: { kind: 'scale', at: 4 } }];
    await w.svc().turn(w.project, events().emit);
    expect(w.created[0].suggestions).toEqual(six.slice(0, 5));
    expect(w.created[0].control).toEqual({ kind: 'scale', at: 4 });
    const plain = site();
    run.lines = [{ ...siteAsk, suggestions: six }];
    await plain.svc().turn(plain.project, events().emit);
    expect(plain.created[0].suggestions).toEqual(six.slice(0, 4));   // no control: a choice
    expect(plain.created[0].control).toBeUndefined();
  });

  test('a control that does not read for the answers kept is left out, a focus that is not in the question too; the question is still asked', async () => {
    const w = site();
    run.lines = [{ ...siteAsk, suggestions: ['A', 'B'], control: { kind: 'multi', on: [5] }, focus: 'a word the question lacks' }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(got.at(-1)).not.toHaveProperty('control');
    expect(got.at(-1)).not.toHaveProperty('focus');
    expect(w.created[0].control).toBeUndefined();   // present or absent: never null or ''
    expect(w.created[0].focus).toBeUndefined();
  });

  test('a question with no answers is words, whether its control did not read or it had none; a number keeps its range', async () => {
    const bare = site();
    run.lines = [{ ...siteAsk, suggestions: [] }];
    await bare.svc().turn(bare.project, events().emit);
    expect(bare.created[0].control).toEqual({ kind: 'words' });
    const bad = site();
    run.lines = [{ ...siteAsk, suggestions: [], control: { kind: 'choice' } }];
    await bad.svc().turn(bad.project, events().emit);
    expect(bad.created[0].control).toEqual({ kind: 'words' });
    const number = { kind: 'number', min: 1, max: 12, step: 1, value: 5, unit: 'pages' };
    const dial = site();
    run.lines = [{ ...siteAsk, suggestions: ['not an answer of a number'], control: number }];
    const { got, emit } = events();
    await dial.svc().turn(dial.project, emit);
    expect(dial.created[0]).toMatchObject({ suggestions: [], control: number });
    expect(questionDone(got)).toMatchObject({ suggestions: [], control: number });
  });

  test('the transcript row of a question carries what it offered: its answers, their second lines and its control', async () => {
    const q = { ...msg('STUDIO', 'Which pages?', 1, 'pages'), suggestions: six.slice(0, 3), details: [null, 'What you bake', null], control };
    const w = site([siteRows[0], q, msg('PERSON', 'About, Contact', 2)]);
    await w.svc().turn(w.project, events().emit);
    const transcript = (run.started[0].input as { transcript: unknown[] }).transcript;
    expect(transcript[1]).toEqual({ role: 'STUDIO', text: 'Which pages?', dimension: 'pages', suggestions: six.slice(0, 3), details: [null, 'What you bake', null], control });
    expect(transcript[0]).toEqual({ role: 'PERSON', text: 'A site for a bakery', dimension: null });
  });

  test('a control that is stored but does not read for its answers is not told; a question of words and a number carry theirs with no answers', () => {
    const rows = [
      { ...msg('STUDIO', 'Who?', 0), suggestions: ['A', 'B'], control: { kind: 'multi', on: [9] } },
      { ...msg('STUDIO', 'How long?', 1), control: { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' } },
      { ...msg('STUDIO', 'Tell me.', 2), control: { kind: 'words' } },
    ];
    expect(transcriptOf(rows as never)).toEqual([
      { role: 'STUDIO', text: 'Who?', dimension: 'rules', suggestions: ['A', 'B'] },
      { role: 'STUDIO', text: 'How long?', dimension: 'rules', control: rows[1].control },
      { role: 'STUDIO', text: 'Tell me.', dimension: 'rules', control: { kind: 'words' } },
    ]);
  });

  test('the conversation serves a question’s control and focus when it has them, and neither when it has none', () => {
    const projects = new ProjectsService({} as never, {} as never, {} as never, new InterviewRuns());
    const row = { ...msg('STUDIO', 'Who gets an alert?', 1), suggestions: ['A', 'B'] };
    expect(projects.messageView({ ...row, control, focus: 'an alert' } as never)).toMatchObject({ control, focus: 'an alert' });
    const old = projects.messageView(row as never);
    expect(old).not.toHaveProperty('control');
    expect(old).not.toHaveProperty('focus');
  });
});
