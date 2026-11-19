import { describe, expect, test } from 'bun:test';
import { readInterviewEvent } from '../src/events';

describe('an interview event off the wire', () => {
  test('a whole event is itself', () => {
    expect(readInterviewEvent({ type: 'question.delta', text: 'Who' })).toEqual({ type: 'question.delta', text: 'Who' });
    expect(readInterviewEvent({ type: 'interview.thinking', text: 'A missed slot can go to someone else' })).toEqual({ type: 'interview.thinking', text: 'A missed slot can go to someone else' });
    expect(readInterviewEvent({ type: 'interview.writing', path: 'ask' })).toEqual({ type: 'interview.writing', path: 'ask' });
    expect(readInterviewEvent({ type: 'brief.patch', path: 'rules.-', value: { text: 'x' }, note: 'Noted', saved: true })).toEqual({ type: 'brief.patch', path: 'rules.-', value: { text: 'x' }, note: 'Noted', saved: true });
    expect(readInterviewEvent({ type: 'question.effects', id: 'm1', effects: [null] })).toEqual({ type: 'question.effects', id: 'm1', effects: [null] });
    expect(readInterviewEvent({ type: 'edit.done', applied: 2 })).toEqual({ type: 'edit.done', applied: 2 });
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
      { type: 'coverage' }, { type: 'edit.done' }, { type: 'something.new', text: 'x' }]) expect(readInterviewEvent(bad)).toBeNull();
  });
  test('an error is always kept: with no words of its own it says none', () => {
    expect(readInterviewEvent({ type: 'error' })).toEqual({ type: 'error', message: '' });
    expect(readInterviewEvent({ type: 'error', message: 'It stopped.', code: 'unsaved' })).toEqual({ type: 'error', message: 'It stopped.', code: 'unsaved' });
  });
});
