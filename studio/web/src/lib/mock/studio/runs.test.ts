import { expect, test } from 'bun:test';
import { roundsOf, type InterviewEvent } from 'studio-shared';
import { answersRun, batchScenario, openRun } from './batch-runs';
import { begin, follow, live, reading } from './runs';
import { addAnswers, db, interviewOf, latestBrief, setScenario } from './store';

const e = (text: string): InterviewEvent => ({ type: 'interview.thinking', text });
const listener = () => {
  const got: string[] = [];
  return { got, on: (x: InterviewEvent) => got.push(x.type === 'interview.thinking' ? x.text : x.type), onEnd: () => got.push('end') };
};

test('a follower gets what the run has said, then what it says, then the end; one that stopped gets no more', () => {
  const run = begin('t-live', 'turn');
  run.emit(e('a'));
  run.emit(e('b'));
  const one = listener(), gone = listener();
  follow('t-live', one.on, one.onEnd);
  follow('t-live', gone.on, gone.onEnd)();
  run.emit(e('c'));
  expect(live('t-live')).toBe('turn');
  run.end();
  expect(live('t-live')).toBeNull();
  expect(one.got).toEqual(['a', 'b', 'c', 'end']);
  expect(gone.got).toEqual(['a', 'b']);
  expect(() => begin('t-live', 'edit')).not.toThrow();   // the kept run of a run that ended makes way
});

test('a run that is live cannot be begun again; one that ended is replayed to a late follower; with no run the stream ends at once', () => {
  const run = begin('t-kept', 'opening');
  expect(() => begin('t-kept', 'turn')).toThrow();
  run.emit(e('x'));
  run.end();
  const late = listener();
  follow('t-kept', late.on, late.onEnd);
  expect(late.got).toEqual(['x', 'end']);
  const none = listener();
  follow('t-never', none.on, none.onEnd);   // no run: ends at once, with nothing
  expect(none.got).toEqual(['end']);
});

test('a run settles when its question is said: it is no longer live and is still followed; the next run replaces it and the old one can no longer touch it', () => {
  const run = begin('t-settled', 'turn');
  const one = listener();
  follow('t-settled', one.on, one.onEnd);
  run.emit(e('a'));
  expect(live('t-settled')).toBe('turn');
  run.emit({ type: 'question.done', id: 'q', dimension: 'roles', suggestions: [] });
  expect(live('t-settled')).toBeNull();
  run.emit(e('previews'));   // what it still writes goes on to whoever follows
  const late = listener();
  follow('t-settled', late.on, late.onEnd);
  expect(late.got).toEqual(['a', 'question.done', 'previews']);
  const next = begin('t-settled', 'turn');
  expect(one.got).toEqual(['a', 'question.done', 'previews', 'end']);   // the old run's followers have their end
  expect(live('t-settled')).toBe('turn');
  run.emit(e('too late'));
  run.end();
  expect(live('t-settled')).toBe('turn');
  const fresh = listener();
  follow('t-settled', fresh.on, fresh.onEnd);
  expect(fresh.got).toEqual([]);   // nothing of the old run is in the new one
  next.end();
});

test('an app’s read settles when its round of questions is saved, and an answers run when the interview’s end is: each is still followed to its end, and Studio is reading only before', () => {
  const read = begin('t-plan', 'opening');
  expect(reading(live('t-plan'))).toBe(true);
  read.emit({ type: 'say', text: 'Six clinics. ' });
  read.emit({ type: 'questions', id: 'msg_q', batch: 1, recap: 'Six clinics.', questions: [] });
  expect(live('t-plan')).toBeNull();   // the round is shown: the person may answer at once
  read.emit(e('the process ends'));
  const late = listener();
  follow('t-plan', late.on, late.onEnd);
  expect(late.got).toEqual(['say', 'questions', 'the process ends']);
  const answers = begin('t-plan', 'answers');   // the settled read makes way
  expect(late.got.at(-1)).toBe('end');
  expect(live('t-plan')).toBe('answers');
  expect(reading(live('t-plan'))).toBe(true);
  answers.emit({ type: 'interview.done', id: 'msg_done', summary: 'Done.', decided: [], ready: true });
  expect(live('t-plan')).toBeNull();
  answers.end();
  const edit = begin('t-plan', 'edit');
  expect(reading(live('t-plan'))).toBe(false);   // a change is read quietly: the project does not say Studio is thinking
  edit.emit({ type: 'edit.done', applied: 1 });
  expect(live('t-plan')).toBeNull();
  edit.end();
});

test('an app’s interview asks first, then plans: the read writes only what it understood and asks; the first round’s answers write the plan and (followUp) ask a follow-up round; its answers end it', async () => {
  setScenario('harbour', 'DRAFTING', false, 0, false, undefined, false, undefined, false, false, undefined, 'reading');
  batchScenario('harbour', null, { followUp: true });
  const got: InterviewEvent[] = [];
  await openRun('harbour', { emit: (e) => got.push(e) });
  const understood = latestBrief('harbour')!.data;
  expect(got.flatMap((e) => (e.type === 'questions' ? [e.batch] : []))).toEqual([1]);
  expect([understood.modules.length > 0, understood.roles.length > 0, understood.records.length, understood.lifecycles.length]).toEqual([true, true, 0, 0]);
  let at = interviewOf('harbour');
  expect([at.state, at.round?.batch]).toEqual(['asking', 1]);

  addAnswers('harbour', { questionsId: at.round!.id, answers: [], note: '' }, at.round!.questions, at.round!.batch);
  got.length = 0;
  await answersRun('harbour', { emit: (e) => got.push(e) });
  at = interviewOf('harbour');
  expect([at.state, at.round?.batch]).toEqual(['asking', 2]);
  expect(got.filter((e) => e.type === 'question').length).toBe(2);   // the follow-up's questions arrive while the answers are read
  expect(got.find((e) => e.type === 'questions')).toMatchObject({ batch: 2 });
  expect(latestBrief('harbour')!.data.lifecycles.length).toBeGreaterThan(0);   // the plan is written before the follow-up is asked

  addAnswers('harbour', { questionsId: at.round!.id, answers: [{ id: 'look', selected: ['Bold and modern'], other: '' }], note: '' }, at.round!.questions, at.round!.batch);
  await answersRun('harbour', {});
  expect(interviewOf('harbour').state).toBe('done');
  expect(latestBrief('harbour')!.data.design.direction).toStartWith('Bold and modern');
  expect(roundsOf(db().messages.harbour).map((r) => [r.batch, !!r.answers])).toEqual([[1, true], [2, true]]);
  setScenario('harbour', 'DRAFTING');   // put back as the seed has it, with no follow-up
  batchScenario('harbour', 'asking');
}, 30000);
