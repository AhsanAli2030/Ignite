import { expect, test } from 'bun:test';
import type { InterviewEvent } from 'studio-shared';
import { begin, follow, live } from './runs';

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
