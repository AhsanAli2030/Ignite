import { expect, test } from 'bun:test';
import { EFFORTS, PRICED_MODELS, PRICES, modelLabel, readInterviewPatch } from '../src';

test('a model id is labelled the way people read it, and one that cannot be read is left as it is', () => {
  expect(modelLabel('claude-sonnet-5-5')).toBe('Sonnet 5.5');
  expect(modelLabel('claude-haiku-5-5')).toBe('Haiku 5.5');
  expect(modelLabel('some-local-model')).toBe('some-local-model');
  expect(modelLabel('')).toBe('');
});

test('the models Settings offers are the ones Studio can price, so a chosen model always has a known cost', () => {
  expect(PRICED_MODELS).toEqual(Object.keys(PRICES));
});

test('a change to the interview is a priced model and one of the five efforts, or null to clear; anything else is a sentence', () => {
  const [model] = PRICED_MODELS;
  expect(readInterviewPatch(undefined)).toEqual({ patch: {} });
  expect(readInterviewPatch({})).toEqual({ patch: {} });
  expect(readInterviewPatch({ model, effort: 'xhigh' })).toEqual({ patch: { model, effort: 'xhigh' } });
  expect(readInterviewPatch({ model: null, effort: null })).toEqual({ patch: { model: null, effort: null } });
  for (const e of EFFORTS) expect(readInterviewPatch({ effort: e })).toEqual({ patch: { effort: e } });
  for (const bad of [{ model: 'gpt-4' }, { model: '' }, { model: 3 }, { model: 'constructor' }]) expect(readInterviewPatch(bad).error).toContain('can’t price that model');
  for (const bad of [{ effort: 'fast' }, { effort: '' }, { effort: 'LOW' }, { effort: 2 }]) expect(readInterviewPatch(bad).error).toBe('The interview’s effort is one of Low, Medium, High, Extra high or Max.');
  for (const bad of ['text', 4, [], true]) expect(readInterviewPatch(bad).error).toBe('Send the interview’s model and effort as text.');
});
