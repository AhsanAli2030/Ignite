import { describe, expect, test } from 'bun:test';
import { readInterviewEvent } from '../src/events';
import { MAX_ROUNDS, answersText, batchQuestionSchema, interviewStateOf, roundsOf } from '../src/interview';

/** A question of an app's round as the API saves it: every field filled, so it reads back as itself. */
const missed = {
  id: 'missedVisit', header: 'Missed visits', question: 'What happens when a patient misses a visit?', lead: '', dimension: 'rules', about: 'rec:appointment',
  control: { kind: 'choice' }, suggestions: [{ label: 'Ask them to rebook', detail: 'The slot opens for others' }, { label: 'Charge a fee', detail: '' }], pick: 0,
};

describe('an interview event off the wire', () => {
  test('a whole event is itself', () => {
    expect(readInterviewEvent({ type: 'question.delta', text: 'Who' })).toEqual({ type: 'question.delta', text: 'Who' });
    expect(readInterviewEvent({ type: 'interview.thinking', text: 'A missed slot can go to someone else' })).toEqual({ type: 'interview.thinking', text: 'A missed slot can go to someone else' });
    expect(readInterviewEvent({ type: 'interview.writing', path: 'ask' })).toEqual({ type: 'interview.writing', path: 'ask' });
    expect(readInterviewEvent({ type: 'brief.patch', path: 'rules.-', value: { text: 'x' }, note: 'Noted', saved: true })).toEqual({ type: 'brief.patch', path: 'rules.-', value: { text: 'x' }, note: 'Noted', saved: true });
    expect(readInterviewEvent({ type: 'question.effects', id: 'm1', effects: [null] })).toEqual({ type: 'question.effects', id: 'm1', effects: [null] });
    expect(readInterviewEvent({ type: 'edit.done', applied: 2 })).toEqual({ type: 'edit.done', applied: 2 });
    // an app's round (plan mode): the read-back, the notes, each question as it is written, a send-back, the saved round, the end
    expect(readInterviewEvent({ type: 'say', text: 'A physio clinic with six sites.' })).toEqual({ type: 'say', text: 'A physio clinic with six sites.' });
    expect(readInterviewEvent({ type: 'noted', text: 'Areas: Bookings, Clinics, Billing' })).toEqual({ type: 'noted', text: 'Areas: Bookings, Clinics, Billing' });
    expect(readInterviewEvent({ type: 'question', index: 0, header: 'Missed visits', text: 'What happens when a patient misses a visit?' })).toEqual({ type: 'question', index: 0, header: 'Missed visits', text: 'What happens when a patient misses a visit?' });
    expect(readInterviewEvent({ type: 'retract' })).toEqual({ type: 'retract' });
    expect(readInterviewEvent({ type: 'questions', id: 'm2', batch: 1, recap: 'Six clinics, one front desk.', questions: [missed] })).toEqual({ type: 'questions', id: 'm2', batch: 1, recap: 'Six clinics, one front desk.', questions: [missed] });
    expect(readInterviewEvent({ type: 'interview.done', id: 'm3', summary: 'Harbour books physio visits.', decided: ['Staff are invited by a manager'], ready: true }))
      .toEqual({ type: 'interview.done', id: 'm3', summary: 'Harbour books physio visits.', decided: ['Staff are invited by a manager'], ready: true });
  });
  test('the round keeps what reads of its pieces: a recap, a summary and decided lines that are not words are none, and only `true` is ready', () => {
    expect(readInterviewEvent({ type: 'questions', id: 'm2', recap: 4, questions: [missed] })).toEqual({ type: 'questions', id: 'm2', batch: 1, recap: '', questions: [missed] });
    expect(readInterviewEvent({ type: 'interview.done', id: 'm3', summary: null, decided: ['Kept', 2], ready: 'yes' })).toEqual({ type: 'interview.done', id: 'm3', summary: '', decided: ['Kept'], ready: false });
    // a question is read as the card draws it: a multi keeps its proposal in its control, so a pick sent with it is none
    const who = { ...missed, id: 'whoHears', header: 'Who hears', control: { kind: 'multi', on: [1] }, pick: 1 };
    expect((readInterviewEvent({ type: 'questions', id: 'm2', questions: [who] }) as { questions: unknown[] }).questions).toEqual([{ ...who, pick: null }]);
    // the model may send a control as JSON text, and its `on` too: it is read as the object the text holds, as a per-turn question's is
    expect((readInterviewEvent({ type: 'questions', id: 'm2', questions: [{ ...missed, control: '{"kind":"choice"}' }, { ...who, control: { kind: 'multi', on: '[1]' } }] }) as { questions: unknown[] }).questions)
      .toEqual([missed, { ...who, pick: null }]);
  });
  test('a question keeps the pieces that read, and drops the ones that do not', () => {
    const whole = { type: 'question.done', id: 'm1', dimension: 'rules', suggestions: ['A', 'B'], label: 'Which?', about: 'rec:invoice', text: 'Which one?', lead: ['One line.'], details: ['d', null], control: { kind: 'choice' }, focus: 'one' };
    expect(readInterviewEvent(whole)).toEqual(whole);
    expect(readInterviewEvent({ type: 'question.done', id: 'm1', dimension: 'rules', suggestions: [], lead: 'not a list', details: [1], control: 'choice', focus: 3, label: null }))
      .toEqual({ type: 'question.done', id: 'm1', dimension: 'rules', suggestions: [] });
  });
  test('one that lacks what its type needs is skipped, not thrown on', () => {
    for (const bad of [null, 'x', 3, {}, { type: 'question.done', id: 'm1' }, { type: 'question.done', suggestions: [] }, { type: 'question.done', id: 'm1', suggestions: ['A', 2] },
      { type: 'interview.thinking' }, { type: 'interview.thinking', text: 4 }, { type: 'interview.writing' }, { type: 'brief.patch' }, { type: 'question.effects', id: 'm1' },
      { type: 'coverage' }, { type: 'edit.done' }, { type: 'something.new', text: 'x' },
      { type: 'say' }, { type: 'noted', text: 3 }, { type: 'question', index: -1, header: 'A', text: 'B' }, { type: 'question', index: 1.5, header: 'A', text: 'B' }, { type: 'question', index: 0, text: 'B' }]) {
      expect(readInterviewEvent(bad)).toBeNull();
    }
  });
  test('a round with a question that does not read, or with none, is skipped whole (the page reads the saved form instead); so is a round or an end without its id', () => {
    const words = { ...missed, control: { kind: 'words' } };   // the card's Other box takes the person's words: no question of the round is `words`
    const unpicked = { ...missed, pick: null };                 // a choice shows Studio's pick chosen: it has one
    const five = { ...missed, suggestions: ['A', 'B', 'C', 'D', 'E'].map((label) => ({ label })) };
    const decide = { ...missed, suggestions: [...missed.suggestions, { label: 'Decide for me', detail: '' }], pick: 2 };   // the card has its own Let Studio decide
    for (const questions of [[words], [unpicked], [five], [decide], [missed, { id: 'x' }], [], 'many']) expect(readInterviewEvent({ type: 'questions', id: 'm2', questions })).toBeNull();
    expect(readInterviewEvent({ type: 'questions', questions: [missed] })).toBeNull();
    expect(readInterviewEvent({ type: 'questions', id: '', questions: [missed] })).toBeNull();
    expect(readInterviewEvent({ type: 'interview.done', summary: 'Done.', decided: [], ready: true })).toBeNull();
    expect(readInterviewEvent({ type: 'interview.done', id: '' })).toBeNull();
  });
  test('an error is always kept: with no words of its own it says none', () => {
    expect(readInterviewEvent({ type: 'error' })).toEqual({ type: 'error', message: '' });
    expect(readInterviewEvent({ type: 'error', message: 'It stopped.', code: 'unsaved' })).toEqual({ type: 'error', message: 'It stopped.', code: 'unsaved' });
  });
});

describe('an app interview of two rounds (ask first, then plan)', () => {
  const round = (batch: number) => ({ kind: 'questions', batch, recap: '', questions: [missed] });
  const answered = (questionsId: string, batch: number) => ({ kind: 'answers', batch, questionsId, answers: [{ id: 'missedVisit', selected: ['Charge a fee'], other: '' }], note: '' });
  const rows = [
    { id: 'm0', role: 'PERSON', form: null },
    { id: 'm1', role: 'STUDIO', form: round(1) },
    { id: 'm2', role: 'PERSON', form: answered('m1', 1) },
    { id: 'm3', role: 'STUDIO', form: round(2) },
  ];

  test('a follow-up round is read as the first is: its event keeps its batch, and its interview asks, then works on its answers, by the latest round', () => {
    expect(readInterviewEvent({ type: 'questions', id: 'm3', batch: 2, recap: '', questions: [missed] })).toMatchObject({ type: 'questions', id: 'm3', batch: 2 });
    expect(MAX_ROUNDS).toBe(2);
    expect(interviewStateOf(rows, false)).toBe('asking');
    expect(interviewStateOf(rows.slice(0, 3), true)).toBe('working');
    const after = [...rows, { id: 'm4', role: 'PERSON', form: answered('m3', 2) }];
    expect([interviewStateOf(after, true), interviewStateOf(after, false)]).toEqual(['working', 'stalled']);
    expect(interviewStateOf([...after, { id: 'm5', role: 'STUDIO', form: { kind: 'done', summary: 'x', decided: [], ready: true } }], false)).toBe('done');
  });

  test('the rounds are read oldest first, each with the answers that name it; a round whose answers are not in yet has none, and an older form that said 1 for both still counts 1 and 2', () => {
    const rs = roundsOf([...rows, { id: 'm4', role: 'PERSON', form: answered('elsewhere', 2) }]);
    expect(rs.map((r) => [r.at, r.batch, r.answers?.at ?? null])).toEqual([[1, 1, 2], [3, 2, null]]);
    expect(roundsOf(rows.map((m) => (m.id === 'm3' ? { ...m, form: round(1) } : m))).map((r) => r.batch)).toEqual([1, 2]);
  });

  test('a follow-up round’s answers are headed as one in their words', () => {
    const q = batchQuestionSchema.parse(missed);
    expect(answersText([q], [], '', 2)).toBe('Follow-up:\nMissed visits: Studio’s pick (Ask them to rebook)');
    expect(answersText([q], [])).toBe('Missed visits: Studio’s pick (Ask them to rebook)');
  });
});
