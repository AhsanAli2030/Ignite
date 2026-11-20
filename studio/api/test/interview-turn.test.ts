import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { FIRST_QUESTION, ProjectsService } from '../src/studio/projects.service';
import { SITE_FIRST_QUESTION } from '../src/studio/site/site-interview.service';
import { interviewErrorEvent } from '../src/studio/interview-error';
import { sayAsked, transcriptOf } from '../src/studio/interview-ask';
import { InterviewRuns } from '../src/studio/interview-runs';
import { briefSchema, emptyBrief, emptySiteBrief } from '../src/studio/shared';
import { asked, events, install, msg, reset, rule, run, world } from './interview-harness';

/**
 * An interview turn (`InterviewService.turn`, and the website's): the interviewer is run on the transcript and the person's latest answer, its
 * patches are relayed and saved, and the next question is streamed word by word and kept as Studio's message. These pin what a turn did before
 * the spawn-and-relay code moved into `run()` for the edits to share, on plain inputs (see interview-harness.ts).
 */
beforeAll(install);
beforeEach(reset);

const role = { key: 'desk', label: 'Front desk', description: 'Books patients in', staff: true };
const patch = { type: 'brief.patch', path: 'roles.-', value: role };
const ask = { type: 'ask', question: 'What must never happen?', dimension: 'rules', suggestions: ['A double booking', 'Decide for me', 'a', 'b', 'c', 'd'] };
const usage = { type: 'usage', turns: 2, costUsd: 0.01, spend: [{ model: 'm', inputTokens: 1, outputTokens: 1 }] };

describe('InterviewService.turn', () => {
  test('runs the interviewer on the transcript so far and the latest answer, in answer mode', async () => {
    const w = world('APP', [...asked.slice(0, 3)], emptyBrief());
    run.lines = [ask];
    await w.svc().turn(w.project, events().emit);
    expect(run.started).toHaveLength(1);
    expect(run.started[0].args).not.toContain('--mode');
    const input = run.started[0].input as { answer: string; transcript: { role: string; text: string; dimension: string | null }[]; version: number; edit?: unknown };
    expect(input.answer).toBe('Front desk and physios');
    expect(input.transcript.map((m) => m.text)).toEqual(['Bookings for six clinics', 'Who uses it?']);   // all but the answer itself
    expect(input.transcript[1]).toEqual({ role: 'STUDIO', text: 'Who uses it?', dimension: 'rules' });
    expect(input.version).toBe(1);
    expect(input.edit).toBeUndefined();
  });

  test('relays the patches, saves them once and keeps the question as Studio’s message; it arrives whole in question.done', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [patch, { type: 'coverage', total: 5, byDimension: {}, weakest: null }, ask, usage];
    const { got, emit } = events();
    const msgOut = await w.svc().turn(w.project, emit);
    expect(got.map((e) => e.type)).toEqual(['brief.patch', 'coverage', 'question.done']);   // no lead: nothing is streamed
    expect(got.at(-1)).toEqual({ type: 'question.done', id: 'm99', dimension: 'rules', suggestions: ['A double booking', 'a', 'b', 'c', 'Decide for me'], label: '', about: '', text: 'What must never happen?' });   // four answers at most, and a "Decide for me" one more, last
    expect(w.created).toEqual([{ role: 'STUDIO', text: 'What must never happen?', dimension: 'rules', suggestions: ['A double booking', 'a', 'b', 'c', 'Decide for me'], label: null, about: null }]);
    expect(msgOut.id).toBe('m99');
    expect(briefSchema.parse(w.brief.data).roles).toEqual([role]);
    expect(w.brief.rev).toBe(1);   // one write
  });

  test('the question’s label and what it is about are kept with it and sent with it', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ ...ask, label: '  Who hears about changes?  ', about: 'rec:appointment' }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(got.at(-1)).toMatchObject({ type: 'question.done', label: 'Who hears about changes?', about: 'rec:appointment' });
    expect(w.created[0]).toMatchObject({ label: 'Who hears about changes?', about: 'rec:appointment' });
  });

  test('a label is cut at 60 characters, and what is not a ref is not kept as one', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ ...ask, label: 'x'.repeat(90), about: 'the appointments page' }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(got.at(-1)).toMatchObject({ label: 'x'.repeat(60), about: '' });
    expect(w.created[0]).toMatchObject({ label: 'x'.repeat(60), about: null });
  });

  test('records the usage as the answer it was: by the number of questions asked, or the opening question', async () => {
    const answer = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [ask, usage];
    await answer.svc().turn(answer.project, events().emit);
    const opening = world('APP', [msg('PERSON', 'Bookings for six clinics', 0)], emptyBrief());
    await opening.svc().turn(opening.project, events().emit);
    await new Promise((r) => setTimeout(r, 0));
    expect(answer.usage.map((u) => u.label)).toEqual(['Interview · answer 1']);
    expect(opening.usage.map((u) => u.label)).toEqual(['Interview · opening question']);
    expect((run.started[1].input as { answer: string }).answer).toBe('Bookings for six clinics');   // the opening turn answers the one-liner
  });

  test('a cancelled turn saves nothing and asks nothing', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [patch, ask];
    const ctrl = new AbortController();
    ctrl.abort();
    const err = await w.svc().turn(w.project, events().emit, ctrl.signal).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'The answer was cancelled.' });
    expect(w.brief.rev).toBe(0);
    expect(w.created).toEqual([]);
  });

  test('no question and a failure: the failure, and no question is made up', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ type: 'error', message: 'The interviewer stopped before asking the next question. Send your answer again.' }];
    const err = await w.svc().turn(w.project, events().emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'The interviewer stopped before asking the next question. Send your answer again.' });
    expect(w.created).toEqual([]);
  });

  test('no question and no failure: Studio’s own question for what the brief needs next', async () => {
    const w = world('APP', [msg('PERSON', 'Bookings for six clinics', 0)], emptyBrief());
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(w.created).toEqual([{ role: 'STUDIO', text: FIRST_QUESTION.text, dimension: 'purpose', suggestions: [], label: null, about: null, control: { kind: 'words' } }]);   // no answers to pick: the composer is the control
    expect(got.at(-1)).toMatchObject({ type: 'question.done', dimension: 'purpose', control: { kind: 'words' } });
  });

  test('a brief that will not take the patches fails the turn as unsaved: no question follows', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ type: 'brief.patch', op: 'remove', path: 'rules.0', match: 'Words nobody wrote' }, ask];
    const { got, emit } = events();
    const err = await w.svc().turn(w.project, emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'Studio couldn’t save that to the brief.', code: 'unsaved' });
    expect(got.some((e) => e.type === 'question.done')).toBe(false);
    expect(w.created).toEqual([]);
  });

  test('a run that takes too long is stopped and says so in an answer’s words', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.hang = true;
    const err = await w.svc(20).turn(w.project, events().emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'The interviewer took too long. Send your answer again.' });
  });

  test('Claude not available: the sentence, and nothing is run', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.problem = 'Claude Code isn’t signed in on this machine.';
    const err = await w.svc().turn(w.project, events().emit).catch((e) => e);
    expect(err.message).toBe('Claude Code isn’t signed in on this machine.');
    expect(run.started).toEqual([]);
  });
});

describe('what Studio says while it works, and the question in pieces', () => {
  const thought = (text: string) => ({ type: 'thinking', text });
  const said = (got: { type: string }[], type: string) => got.filter((e) => e.type === type);

  test('a thought is relayed as interview.thinking; one that names a tool is not', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [thought('Two directors sign above $10,000.'), thought('I will call update_brief with the roles.'), thought('  '), ask];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(said(got, 'interview.thinking')).toEqual([{ type: 'interview.thinking', text: 'Two directors sign above $10,000.' }]);
  });

  test('a thought that shows the model’s workings is not relayed, one about the app is', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [thought('The ask call did succeed, though, so I can’t redo it.'), thought('I’m going to set APPROVED to non-final, since the brief marks it final: true.'), thought('The front desk works from Today, so they see most changes.'), ask];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(said(got, 'interview.thinking')).toEqual([{ type: 'interview.thinking', text: 'The front desk works from Today, so they see most changes.' }]);
  });

  test('a thought or a writing line that comes after the question is said is not relayed', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.hang = true;
    run.lines = [thought('Two directors sign above $10,000.'), ask];
    const { got, emit } = events();
    const turn = w.svc().turn(w.project, emit);
    await new Promise<void>((done) => { const t = setInterval(() => { if (got.some((e) => e.type === 'question.done')) { clearInterval(t); done(); } }, 2); });
    run.feeds[0](thought('The previews are next.'));
    run.feeds[0]({ type: 'writing', path: 'ask' });
    run.release!();
    await turn;
    expect(said(got, 'interview.thinking')).toEqual([{ type: 'interview.thinking', text: 'Two directors sign above $10,000.' }]);
    expect(said(got, 'interview.writing')).toEqual([]);
  });

  test('a writing line is relayed as interview.writing, before the patch it is about and the question; its name only when it is fit to show', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [
      { type: 'writing', path: 'screens.-', name: 'Today' },
      { type: 'writing', path: 'roles.-', name: 'Fix the JSON schema' },   // names the machinery: the piece goes without its name
      { type: 'writing', path: 'records.-', name: 'x'.repeat(61) },
      { type: 'writing', path: 'rules.0', remove: true },
      { type: 'writing', name: 'No path' },
      patch,
      { type: 'writing', path: 'ask' },
      ask,
    ];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(got.map((e) => e.type)).toEqual(['interview.writing', 'interview.writing', 'interview.writing', 'interview.writing', 'brief.patch', 'interview.writing', 'question.done']);
    expect(said(got, 'interview.writing')).toEqual([
      { type: 'interview.writing', path: 'screens.-', name: 'Today' },
      { type: 'interview.writing', path: 'roles.-' },
      { type: 'interview.writing', path: 'records.-' },
      { type: 'interview.writing', path: 'rules.0', remove: true },
      { type: 'interview.writing', path: 'ask' },
    ]);
    expect(w.brief.rev).toBe(1);   // only the one patch was written: a writing line changes nothing in the brief
    expect(JSON.stringify(w.brief.data)).not.toContain('Today');
  });

  test('a patch carries its note when it is a few plain words; a long or wordy one is dropped and the patch still goes', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ ...patch, note: 'Noted as a rule' }, { ...patch, note: 'x'.repeat(60) }, { ...patch, note: 'one two three four five six seven eight nine' }, { ...patch, note: 'Noted the patch' }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    const patches = said(got, 'brief.patch') as { note?: string }[];
    expect(patches.map((p) => p.note)).toEqual(['Noted as a rule', undefined, undefined, undefined]);   // the last names the machinery
    expect(w.brief.rev).toBe(1);   // notes are not stored with the patches
    expect(JSON.stringify(w.brief.data)).not.toContain('Noted');
  });

  test('a lead is streamed line by line, and the question, lead and details are kept on the message and sent in question.done', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    const lead = ['Two directors sign above $10,000.', 'That is a rule I can build in.'];
    const details = [null, 'Studio proposes the limit', null];
    run.lines = [{ ...ask, lead, suggestions: ['One signer', 'Two signers', 'Decide for me'], details }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(said(got, 'question.delta').map((e) => (e as { text: string }).text).join('')).toBe(lead.join('\n'));
    expect(got.at(-1)).toMatchObject({ type: 'question.done', text: 'What must never happen?', lead, details });
    expect(w.created[0]).toMatchObject({ text: 'What must never happen?', lead, details });
  });

  test('a lead of more than three lines says the rest in its third: nothing the question rests on is dropped', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    const lead = ['One.', 'Two.', 'Three.', ' Four. ', 'Five.'];
    run.lines = [{ ...ask, suggestions: ['A', 'B'], lead }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    const joined = ['One.', 'Two.', 'Three. Four. Five.'];
    expect(said(got, 'question.delta').map((e) => (e as { text: string }).text).join('')).toBe(joined.join('\n'));
    expect(got.at(-1)).toMatchObject({ type: 'question.done', lead: joined });
    expect(w.created[0]).toMatchObject({ lead: joined });
    expect(transcriptOf([...asked.slice(0, 3), { ...msg('STUDIO', 'What must never happen?', 3), lead: w.created[0].lead } as never])[3]).toMatchObject({ lead: joined });   // the interviewer reads it back
  });

  test('the lead is said first, then the brief is written, then the question is kept and done: a page that joins sees the question with the patches', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [patch, { ...ask, suggestions: ['A', 'B'], lead: ['One.', 'Two.'] }];
    const seen: { type: string; rev: number; made: number }[] = [];
    await w.svc().turn(w.project, (e) => { seen.push({ type: e.type, rev: w.brief.rev, made: w.created.length }); });
    const at = (t: string) => seen.filter((s) => s.type === t);
    expect(at('question.delta').length).toBeGreaterThan(0);
    expect(at('question.delta').every((s) => s.rev === 0 && s.made === 0)).toBe(true);   // nothing is written while the lead is said
    expect(at('question.done')).toEqual([{ type: 'question.done', rev: 1, made: 1 }]);   // both are by the time it is done
  });

  test('sayAsked writes the brief between the lead and the message', async () => {
    const order: string[] = [];
    await sayAsked(async () => { order.push('message'); return { id: 'm1' }; }, { question: 'Q?', lead: ['One.'], dimension: 'rules', suggestions: ['A'], details: null, label: '', about: '' }, (e) => { order.push(e.type); }, async () => { order.push('brief'); });
    expect(order).toEqual(['question.delta', 'brief', 'message', 'question.done']);
  });

  test('a lead or details that are not whole are dropped, and the question is still asked', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ ...ask, suggestions: ['A', 'B'], lead: ['one', '', 'three'], details: [null, null] }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(got.map((e) => e.type)).toEqual(['question.done']);
    expect(got.at(-1)).toMatchObject({ text: 'What must never happen?' });
    expect(got.at(-1)).not.toHaveProperty('lead');
    expect(got.at(-1)).not.toHaveProperty('details');
    expect(w.created[0].lead).toBeUndefined();
    expect(w.created[0].details).toBeUndefined();
  });

  test('the question Studio makes up when none came goes through the same say: its text in question.done, nothing streamed', async () => {
    const w = world('APP', [msg('PERSON', 'Bookings for six clinics', 0)], emptyBrief());
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(got.map((e) => e.type)).toEqual(['question.done']);
    expect(got.at(-1)).toMatchObject({ text: FIRST_QUESTION.text });
  });

  /** A question with a lead and a second line for its second answer, and the person's answer to it. */
  const questioned = (answer: string, effects: unknown = null) => [
    msg('PERSON', 'Bookings for six clinics', 0),
    { ...msg('STUDIO', 'Who signs?', 1, 'rules'), suggestions: ['One', 'Two'], lead: ['Two directors sign above $10,000.'], details: [null, 'Both must sign'], effects },
    msg('PERSON', answer, 2),
  ];
  type Input = { transcript: { lead?: string[]; detail?: string }[]; picked?: { option: number; detail?: string }; answerDetail?: string };

  test('the interviewer gets each question’s lead in the transcript', async () => {
    const w = world('APP', questioned('Two'), emptyBrief());
    await w.svc().turn(w.project, events().emit);
    const input = run.started[0].input as Input;
    expect(input.transcript[1].lead).toEqual(['Two directors sign above $10,000.']);
    expect(input.transcript[0]).not.toHaveProperty('lead');
  });

  test('a picked answer sends its detail as answerDetail whether or not its effects applied; picked itself has none', async () => {
    const effect = { path: patch.path, value: patch.value };
    const applied = world('APP', questioned('Two', [null, [effect]]), emptyBrief());
    await applied.svc().turn(applied.project, events().emit, undefined, { message: 'm1', option: 1 });
    const withEffects = run.started[0].input as Input;
    expect(withEffects.picked).toEqual({ option: 1, applied: [effect] });   // the effects applied, and no detail rides on picked
    expect(withEffects.answerDetail).toBe('Both must sign');

    const bare = world('APP', questioned('Two'), emptyBrief());   // a pick whose effects were never stored
    await bare.svc().turn(bare.project, events().emit, undefined, { message: 'm1', option: 1 });
    const noEffects = run.started[1].input as Input;
    expect(noEffects.picked).toBeUndefined();
    expect(noEffects.answerDetail).toBe('Both must sign');
  });

  test('a turn that failed after a pick was applied, and is sent again, does not apply the pick twice: the interviewer is told it was applied, and the brief is written once', async () => {
    const effect = { path: 'rules.-', value: rule('A late fee is £20') };
    const w = world('APP', questioned('Two', [null, [effect]]), emptyBrief());
    run.lines = [{ type: 'error', message: 'The interviewer stopped before asking the next question. Send your answer again.' }];
    await expect(w.svc().turn(w.project, events().emit, undefined, { message: 'm1', option: 1 })).rejects.toThrow();
    expect(briefSchema.parse(w.brief.data).rules).toEqual([rule('A late fee is £20')]);
    expect(w.brief.rev).toBe(1);
    w.rows[1].effects = w.effects.m1;   // what the question holds now: the previews are gone, what the pick applied is kept in their place
    expect(w.rows[1].effects).toEqual({ option: 1, applied: [effect] });
    run.lines = [];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit, undefined, { message: 'm1', option: 1 });   // the person sends it again
    expect(w.brief.rev).toBe(1);   // not written again
    expect(briefSchema.parse(w.brief.data).rules).toEqual([rule('A late fee is £20')]);
    expect((run.started.at(-1)!.input as Input).picked).toEqual({ option: 1, applied: [effect] });
    expect(got.some((e) => e.type === 'brief.patch')).toBe(false);   // the page read the brief after its failed turn
  });

  test('a typed answer that is not a suggestion as written, or whose suggestion has no second line, sends no answerDetail', async () => {
    const typed = world('APP', questioned('Two, but one for small amounts'), emptyBrief());
    await typed.svc().turn(typed.project, events().emit);
    const plain = world('APP', questioned('One'), emptyBrief());   // a suggestion, with no second line
    await plain.svc().turn(plain.project, events().emit);
    const opening = world('APP', [msg('PERSON', 'Bookings for six clinics', 0)], emptyBrief());   // no question before it
    await opening.svc().turn(opening.project, events().emit);
    for (const r of run.started) expect(r.input).not.toHaveProperty('answerDetail');
    expect(run.started).toHaveLength(3);
  });

  test('a past picked answer in the transcript carries its detail, in a turn and in an edit', async () => {
    const rows = [...questioned('Two'), msg('STUDIO', 'Who is told?', 3), msg('PERSON', 'The manager', 4)];
    const w = world('APP', rows, emptyBrief());
    await w.svc().turn(w.project, events().emit);
    const input = run.started[0].input as Input;
    expect(input.transcript.map((m) => m.detail)).toEqual([undefined, undefined, 'Both must sign', undefined]);
    expect(input.answerDetail).toBeUndefined();   // the latest answer, "The manager", is not a suggestion

    await w.svc().edit(w.project, 'Take out: nothing', events().emit);
    expect((run.started[1].input as Input).transcript.map((m) => m.detail)).toEqual([undefined, undefined, 'Both must sign', undefined, undefined]);
  });

  test('a stored lead or details that are not a lead or details are served as null, a good one as it is', () => {
    const projects = new ProjectsService({} as never, {} as never, {} as never, new InterviewRuns());
    const row = { ...msg('STUDIO', 'Who signs?', 1), suggestions: ['One', 'Two'] };
    expect(projects.messageView({ ...row, lead: 'x', details: { a: 1 } } as never)).toMatchObject({ lead: null, details: null });
    expect(projects.messageView({ ...row, lead: ['Said first.', ''], details: ['only one'] } as never)).toMatchObject({ lead: null, details: null });
    expect(projects.messageView({ ...row, lead: ['Said first.'], details: [null, 'Both sign'] } as never)).toMatchObject({ lead: ['Said first.'], details: [null, 'Both sign'] });
    expect(projects.messageView(row as never)).toMatchObject({ lead: null, details: null });
  });
});

describe('the control and the focus of a question', () => {
  const six = ['The patient', 'The physio', 'The front desk', 'The manager', 'The cleaner', 'The auditor'];
  const control = { kind: 'multi', on: [0, 2] };
  const questionDone = (got: { type: string }[]) => got.at(-1) as Record<string, unknown>;

  test('a control and a focus are kept with the question and sent in question.done; a multi keeps all six answers', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ ...ask, question: 'Who gets an alert?', suggestions: six, control, focus: ' an alert ' }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(questionDone(got)).toEqual({ type: 'question.done', id: 'm99', dimension: 'rules', suggestions: six, label: '', about: '', text: 'Who gets an alert?', control, focus: 'an alert' });
    expect(w.created).toEqual([{ role: 'STUDIO', text: 'Who gets an alert?', dimension: 'rules', suggestions: six, label: null, about: null, control, focus: 'an alert' }]);
  });

  test('a choice is cut at four answers and a scale at five, by the kind the control names', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ ...ask, suggestions: six, control: { kind: 'scale', at: 4 } }];
    await w.svc().turn(w.project, events().emit);
    expect(w.created[0].suggestions).toEqual(six.slice(0, 5));
    expect(w.created[0].control).toEqual({ kind: 'scale', at: 4 });
    const plain = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ ...ask, suggestions: six }];
    await plain.svc().turn(plain.project, events().emit);
    expect(plain.created[0].suggestions).toEqual(six.slice(0, 4));   // no control: a choice
    expect(plain.created[0].control).toBeUndefined();
  });

  test('a control that does not read for the answers kept is left out, a focus that is not in the question too; the question is still asked', async () => {
    const w = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ ...ask, suggestions: ['A', 'B'], control: { kind: 'multi', on: [5] }, focus: 'a word the question lacks' }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(got.at(-1)).not.toHaveProperty('control');
    expect(got.at(-1)).not.toHaveProperty('focus');
    expect(w.created[0].control).toBeUndefined();   // present or absent: never null or ''
    expect(w.created[0].focus).toBeUndefined();
  });

  test('a question with no answers is words, whether its control did not read or it had none; a number keeps its range', async () => {
    const bare = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ ...ask, suggestions: [] }];
    await bare.svc().turn(bare.project, events().emit);
    expect(bare.created[0].control).toEqual({ kind: 'words' });
    const bad = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ ...ask, suggestions: [], control: { kind: 'choice' } }];
    await bad.svc().turn(bad.project, events().emit);
    expect(bad.created[0].control).toEqual({ kind: 'words' });
    const number = { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes' };
    const dial = world('APP', asked.slice(0, 3), emptyBrief());
    run.lines = [{ ...ask, suggestions: ['not an answer of a number'], control: number }];
    const { got, emit } = events();
    await dial.svc().turn(dial.project, emit);
    expect(dial.created[0]).toMatchObject({ suggestions: [], control: number });
    expect(questionDone(got)).toMatchObject({ suggestions: [], control: number });
  });

  test('a website keeps them the same way', async () => {
    const w = world('SITE', [msg('PERSON', 'A site for a bakery', 0)], emptySiteBrief());
    const pages = ['About', 'Menu', 'Contact'];
    run.lines = [{ type: 'ask', question: 'Which pages do people need?', dimension: 'pages', suggestions: pages, control: { kind: 'multi', on: [0, 2] }, focus: 'pages' }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(questionDone(got)).toMatchObject({ suggestions: pages, control: { kind: 'multi', on: [0, 2] }, focus: 'pages' });
    expect(w.created[0]).toMatchObject({ control: { kind: 'multi', on: [0, 2] }, focus: 'pages' });
  });

  test('the transcript row of a question carries what it offered: its answers, their second lines and its control', async () => {
    const q = { ...msg('STUDIO', 'Who gets an alert?', 1, 'notifications'), suggestions: six.slice(0, 3), details: [null, 'On the schedule', null], control };
    const w = world('APP', [msg('PERSON', 'Bookings for six clinics', 0), q, msg('PERSON', 'The patient, The front desk', 2)], emptyBrief());
    await w.svc().turn(w.project, events().emit);
    const transcript = (run.started[0].input as { transcript: unknown[] }).transcript;
    expect(transcript[1]).toEqual({ role: 'STUDIO', text: 'Who gets an alert?', dimension: 'notifications', suggestions: six.slice(0, 3), details: [null, 'On the schedule', null], control });
    expect(transcript[0]).toEqual({ role: 'PERSON', text: 'Bookings for six clinics', dimension: null });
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

describe('SiteInterviewService.turn', () => {
  const sitePatch = { type: 'brief.patch', path: 'site.audience', value: 'People nearby' };
  const siteAsk = { type: 'ask', question: 'Which pages do people need?', dimension: 'pages', suggestions: ['About and Contact'] };
  const siteRows = [msg('PERSON', 'A site for a bakery', 0), msg('STUDIO', 'Who is it for?', 1, 'audience'), msg('PERSON', 'People nearby', 2)];

  test('the same turn over the site brief: transcript, answer, patches saved, the question kept with its site dimension', async () => {
    const w = world('SITE', siteRows, emptySiteBrief());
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

  test('a website’s turn relays the thought, the note and the question in pieces the same way', async () => {
    const w = world('SITE', siteRows, emptySiteBrief());
    run.lines = [{ type: 'thinking', text: 'The bakery sells on the day it bakes.' }, { ...sitePatch, note: 'Noted who it is for' }, { ...siteAsk, lead: ['Most visitors are neighbours.'], suggestions: ['About', 'Contact'], details: ['Who you are', null] }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(got.map((e) => e.type)).toEqual(['interview.thinking', 'brief.patch', ...Array(4).fill('question.delta'), 'question.done']);
    expect(got.find((e) => e.type === 'brief.patch')).toMatchObject({ note: 'Noted who it is for' });
    expect(got.at(-1)).toMatchObject({ text: 'Which pages do people need?', lead: ['Most visitors are neighbours.'], details: ['Who you are', null] });
    expect(w.created[0]).toMatchObject({ lead: ['Most visitors are neighbours.'], details: ['Who you are', null] });
  });

  test('a website’s turn relays what is being written, and leaves out a thought that shows the workings or comes after the question', async () => {
    const w = world('SITE', siteRows, emptySiteBrief());
    run.hang = true;
    run.lines = [
      { type: 'writing', path: 'pages.-', name: 'Visit' }, { type: 'writing', path: 'site.tagline', name: 'Update the schema' }, { type: 'writing', path: 'ask' },
      { type: 'thinking', text: 'The ask call did succeed, though, so I can’t redo it.' }, { type: 'thinking', text: 'The bakery sells on the day it bakes.' }, siteAsk,
    ];
    const { got, emit } = events();
    const turn = w.svc().turn(w.project, emit);
    await new Promise<void>((done) => { const t = setInterval(() => { if (got.some((e) => e.type === 'question.done')) { clearInterval(t); done(); } }, 2); });
    run.feeds[0]({ type: 'thinking', text: 'The previews are next.' });
    run.feeds[0]({ type: 'writing', path: 'pages.-', name: 'Late' });
    run.release!();
    await turn;
    expect(got.map((e) => (e.type === 'interview.writing' ? `writing ${e.path}${e.name ? ` ${e.name}` : ''}` : e.type))).toEqual(['writing pages.- Visit', 'writing site.tagline', 'writing ask', 'interview.thinking', 'question.done']);
    expect(got.find((e) => e.type === 'interview.thinking')).toEqual({ type: 'interview.thinking', text: 'The bakery sells on the day it bakes.' });
  });

  test('a website’s turn sends the picked answer’s detail the same way', async () => {
    const question = { ...msg('STUDIO', 'Which pages?', 1, 'pages'), suggestions: ['About', 'Contact'], details: ['Who you are', null] };
    const w = world('SITE', [msg('PERSON', 'A site for a bakery', 0), question, msg('PERSON', 'About', 2)], emptySiteBrief());
    await w.svc().turn(w.project, events().emit, undefined, { message: 'm1', option: 0 });
    const input = run.started[0].input as { answerDetail?: string; picked?: unknown };
    expect(input.answerDetail).toBe('Who you are');
    expect(input.picked).toBeUndefined();
  });

  test('the same label and ref, over a website’s pages; a label without a ref, and a ref without a label, are kept as they come', async () => {
    const w = world('SITE', siteRows, emptySiteBrief());
    run.lines = [{ ...siteAsk, label: 'The Visit address?', about: 'page:visit' }];
    const { got, emit } = events();
    await w.svc().turn(w.project, emit);
    expect(got.at(-1)).toMatchObject({ label: 'The Visit address?', about: 'page:visit' });
    expect(w.created[0]).toMatchObject({ label: 'The Visit address?', about: 'page:visit' });

    reset();
    const half = world('SITE', siteRows, emptySiteBrief());
    run.lines = [{ ...siteAsk, label: 'Opening hours?' }];
    await half.svc().turn(half.project, events().emit);
    expect(half.created[0]).toMatchObject({ label: 'Opening hours?', about: null });
  });

  test('cancelled: nothing saved or asked; too slow: the answer’s words; no question and no failure: the site’s own question', async () => {
    const cancelled = world('SITE', siteRows, emptySiteBrief());
    run.lines = [sitePatch, siteAsk];
    const ctrl = new AbortController();
    ctrl.abort();
    const err = await cancelled.svc().turn(cancelled.project, events().emit, ctrl.signal).catch((e) => e);
    expect(err.message).toBe('The answer was cancelled.');
    expect(cancelled.brief.rev).toBe(0);
    expect(cancelled.created).toEqual([]);

    reset();
    const slow = world('SITE', siteRows, emptySiteBrief());
    run.hang = true;
    expect((await slow.svc(20).turn(slow.project, events().emit).catch((e) => e)).message).toBe('The interviewer took too long. Send your answer again.');

    reset();
    const bare = world('SITE', [msg('PERSON', 'A site for a bakery', 0)], emptySiteBrief());
    await bare.svc().turn(bare.project, events().emit);
    expect(bare.created).toEqual([{ role: 'STUDIO', text: SITE_FIRST_QUESTION.text, dimension: 'purpose', suggestions: [], label: null, about: null, control: { kind: 'words' } }]);
  });
});
