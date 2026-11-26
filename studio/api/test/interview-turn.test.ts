import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { ProjectsService } from '../src/studio/projects.service';
import { interviewErrorEvent } from '../src/studio/interview-error';
import { sayAsked, transcriptOf } from '../src/studio/interview-ask';
import { InterviewRuns } from '../src/studio/interview-runs';
import { BRIEF_UNSAVED, batchQuestionSchema, briefSchema, emptyBrief, emptySiteBrief, siteBriefSchema, siteDecidedOf, type InterviewEvent } from '../src/studio/shared';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';
import { OWNER_EMAIL, asked, events, install, msg, reset, run, world } from './interview-harness';

/**
 * An app's interview in plan mode (`InterviewService.read`): the interviewer reads the description (or the answers to its round), its
 * read-back, notes and questions are relayed as they come, and what it came for, its one round or its end, is kept as Studio's message
 * with its form, after the patches are saved once. A website's interview is the same plan mode (`InterviewService.read` for a SITE: its own
 * interviewer, its brief, `sitePatch`, `siteDecidedOf`). On plain inputs (see interview-harness.ts).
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

/* ---------------- a website's read: the same plan mode, over the site brief ---------------- */

const siteOpening = [msg('PERSON', 'A site for a bakery', 0)];
const siteQuestion = (id = 'pages', over: Record<string, unknown> = {}) => ({
  id, header: 'Pages', question: 'Which pages do people need?', lead: '', dimension: 'pages', about: '',
  control: { kind: 'choice' }, suggestions: [{ label: 'About and Contact', detail: '' }, { label: 'Menu, About and Contact', detail: 'A page for what you bake' }], pick: 0, ...over,
});
/** The email tab Studio adds to a website's round itself: a typed fact, prefilled with the owner's email. */
const emailTab = { id: 'needEmail', header: 'Email', question: 'Which email address should visitors write to?', lead: '', dimension: 'contact', about: '', control: { kind: 'words' }, suggestions: [], pick: null, input: { kind: 'email', placeholder: 'name@example.com', value: OWNER_EMAIL } };
const sitePatch = { type: 'brief.patch', path: 'site.audience', value: 'People nearby' };
/** A website's project over a copy of `rows` (a test may change its rows in place). */
const site = (rows = siteOpening) => world('SITE', [...rows], emptySiteBrief());

describe('InterviewService.read for a website', () => {
  test('a website’s open read runs the website interviewer on its description, with the owner’s email, and delivers its round with the typed email tab prefilled', async () => {
    const w = site();
    run.lines = [sitePatch, round([siteQuestion(), emailTab]), usage];
    const { got, emit } = events();
    await w.svc().read(w.project, emit);
    expect(run.started).toHaveLength(1);
    expect(run.started[0].args[0]).toEndWith('site/interviewer.ts');
    expect(run.started[0].args).not.toContain('--mode');
    expect(run.started[0].input).toMatchObject({ mode: 'open', description: 'A site for a bakery', legacy: [], batch: null, version: 1, accountEmail: OWNER_EMAIL });
    expect(siteBriefSchema.parse(run.started[0].input.brief)).toEqual(siteBriefSchema.parse(emptySiteBrief()));
    expect(got.map((e) => e.type)).toEqual(['brief.patch', 'questions']);
    const form = w.created[0].form as { kind: string; batch: number; questions: { id: string; input?: unknown; control: unknown }[] };
    expect(form.kind).toBe('questions');
    expect(form.batch).toBe(1);
    expect(form.questions.map((q) => q.id)).toEqual(['pages', 'needEmail']);
    expect(form.questions[1]).toMatchObject({ control: { kind: 'words' }, input: { kind: 'email', value: OWNER_EMAIL } });   // a typed answer, kept as a text box
    expect((w.brief.data as { site: { audience: string } }).site.audience).toBe('People nearby');   // saved once, at delivery
    expect(w.brief.rev).toBe(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(w.usage.map((u) => u.label)).toEqual(['Interview · reading the description']);
  });

  test('a website’s patches go through sitePatch: the person’s uploads, the old style flag and the kit’s choice are dropped, the kit’s reason kept; dropped ones are not streamed either', async () => {
    const w = site();
    run.lines = [
      sitePatch,
      { type: 'brief.patch', path: 'assets.-', value: { key: 'x' } }, { type: 'brief.patch', path: 'cinematic', value: true },
      { type: 'brief.patch', path: 'kit', value: { why: 'A calm bakery wants no film' } }, { type: 'brief.patch', path: 'kit.plain', value: true },
      round([siteQuestion()]),
    ];
    const { got, emit } = events();
    await w.svc().read(w.project, emit);
    expect(got.filter((e) => e.type === 'brief.patch').map((e) => (e as { path: string }).path)).toEqual(['site.audience', 'kit.why']);
    const saved = w.brief.data as { site: { audience: string }; kit: { why: string; plain: boolean }; assets: unknown[] };
    expect([saved.site.audience, saved.kit.why, saved.kit.plain]).toEqual(['People nearby', 'A calm bakery wants no film', false]);
    expect(saved.assets).toEqual([]);
  });

  test('an answers read of a website: the round as the card drew it, with its typed email tab, and the answers go to the interviewer', async () => {
    const q = siteQuestion();
    const rows = [
      ...siteOpening,
      msg('STUDIO', 'Which pages do people need?', 1, null, { kind: 'questions', batch: 1, recap: RECAP, questions: [q, emailTab] }),
      msg('PERSON', 'Pages: About and Contact', 2, null, { kind: 'answers', batch: 1, questionsId: 'm1', answers: [{ id: 'pages', selected: ['About and Contact'], other: '' }, { id: 'needEmail', selected: [], other: 'hello@bakery.test' }], note: '' }),
    ];
    const w = site(rows);
    run.lines = [finish(false)];
    await w.svc().read(w.project, events().emit).catch(() => undefined);
    expect(run.started[0].input).toMatchObject({ mode: 'answers', round: 1, accountEmail: OWNER_EMAIL });
    const batch = run.started[0].input.batch as { id: string; questions: { id: string }[]; answers: { id: string; other: string }[] };
    expect(batch.questions.map((x) => x.id)).toEqual(['pages', 'needEmail']);
    expect(batch.answers.map((a) => [a.id, a.other])).toEqual([['pages', ''], ['needEmail', 'hello@bakery.test']]);
  });

  test('twice with neither, on a website brief that can be built: it is done by itself, its one-liner the summary, what Studio decided from siteDecidedOf', async () => {
    const marrow = SITES.find((s) => s.slug === 'marrowgrain')!.brief;
    const w = world('SITE', siteOpening, marrow);
    run.script = [[STOPPED], [STOPPED]];
    const { got, emit } = events();
    await w.svc().read(w.project, emit);
    const brief = siteBriefSchema.parse(marrow);
    const decided = siteDecidedOf(brief);
    expect(decided.length).toBeGreaterThan(0);
    expect(got.at(-1)).toEqual({ type: 'interview.done', id: 'm99', summary: brief.site.oneLiner, decided, ready: true });
    expect(w.created[0].form).toEqual({ kind: 'done', summary: brief.site.oneLiner, decided, ready: true });
  });

  test('a website brief that will not take the patches fails the read as unsaved, at once: no round is kept', async () => {
    const w = site();
    run.lines = [{ type: 'brief.patch', op: 'remove', path: 'motion.ideas.0', match: 'Words nobody wrote' }, round([siteQuestion()])];
    const err = await w.svc().read(w.project, events().emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'Studio couldn’t save that to the brief.', code: 'unsaved' });
    expect(w.created).toEqual([]);
    expect(run.started).toHaveLength(1);
  });

  test('Claude not available: the sentence, and nothing is run, for a website too', async () => {
    const w = site();
    run.problem = 'Claude Code isn’t signed in on this machine.';
    const err = await w.svc().read(w.project, events().emit).catch((e) => e);
    expect(err.message).toBe('Claude Code isn’t signed in on this machine.');
    expect(run.started).toEqual([]);
  });
});

describe('the second lines of a website’s suggestions', () => {
  /** A question with a lead and a second line for its second answer, and the person's answer to it. */
  const questioned = (answer: string, effects: unknown = null) => [
    siteOpening[0],
    { ...msg('STUDIO', 'Which pages?', 1, 'pages'), suggestions: ['About', 'Contact'], lead: ['Most visitors are neighbours.'], details: [null, 'A form and a map'], effects },
    msg('PERSON', answer, 2),
  ];
  type Input = { transcript: { lead?: string[]; detail?: string }[] };

  test('a past picked answer in the transcript carries its detail, and each question its lead, in a change', async () => {
    const rows = [...questioned('Contact'), msg('STUDIO', 'Who is it for?', 3, 'audience'), msg('PERSON', 'Neighbours', 4)];
    const w = site(rows);
    await w.svc().edit(w.project, 'Take out: nothing', events().emit);
    const input = run.started[0].input as Input;
    expect(input.transcript.map((m) => m.detail)).toEqual([undefined, undefined, 'A form and a map', undefined, undefined]);
    expect(input.transcript[1].lead).toEqual(['Most visitors are neighbours.']);
    expect(input.transcript[0]).not.toHaveProperty('lead');
  });
});

describe('the control and the focus of a website’s question', () => {
  const six = ['About', 'Menu', 'Contact', 'Visit', 'Shop', 'Journal'];
  const control = { kind: 'multi', on: [0, 2] };

  test('the transcript row of a question carries what it offered: its answers, their second lines and its control', async () => {
    const q = { ...msg('STUDIO', 'Which pages?', 1, 'pages'), suggestions: six.slice(0, 3), details: [null, 'What you bake', null], control };
    const w = site([siteOpening[0], q, msg('PERSON', 'About, Contact', 2)]);
    await w.svc().edit(w.project, 'Take out: nothing', events().emit);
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
