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
