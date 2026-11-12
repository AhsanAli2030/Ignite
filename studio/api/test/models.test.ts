import { afterEach, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { effort, model, modelLabel, modelProblem } from '../../builder/src/models';
import { estimateCost, priceOf } from '../src/studio/shared';

/** Which model and effort each part of Studio runs on comes from the environment alone, and one that is missing is named. */
const saved = { ...process.env };
afterEach(() => { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); });

const ROLES = ['INTERVIEW', 'PLAN', 'BUILD', 'FIX', 'CHANGE', 'JUDGE'] as const;
const setAll = () => {
  for (const r of ROLES) process.env[`STUDIO_MODEL_${r}`] = `model-${r.toLowerCase()}`;
  Object.assign(process.env, { STUDIO_EFFORT_INTERVIEW: 'medium', STUDIO_EFFORT_GENERATE: 'high', STUDIO_EFFORT_SMALL: 'low' });
};

test('a role gets the model set for it, and an effort group its level', () => {
  setAll();
  expect(model('PLAN')).toBe('model-plan');
  expect(effort('GENERATE')).toBe('high');
  expect(effort('SMALL')).toBe('low');
  expect(modelProblem([...ROLES], ['INTERVIEW', 'GENERATE', 'SMALL'])).toBeNull();
});

test('a model that is not set is named, with where to set it, and stops the run before it starts', () => {
  setAll();
  delete process.env.STUDIO_MODEL_PLAN;
  expect(modelProblem(['PLAN'], [])).toBe('STUDIO_MODEL_PLAN is not set. Put it in studio/api/.env (see .env.example).');
  expect(() => model('PLAN')).toThrow('STUDIO_MODEL_PLAN is not set');
  expect(modelProblem(['BUILD'], [])).toBeNull();
});

test('an effort that is not one of the five levels is refused, not passed on', () => {
  setAll();
  process.env.STUDIO_EFFORT_GENERATE = 'fast';
  expect(() => effort('GENERATE')).toThrow('not one of low, medium, high, xhigh, max');
  expect(modelProblem([], ['GENERATE'])).toContain('STUDIO_EFFORT_GENERATE');
  delete process.env.STUDIO_EFFORT_SMALL;
  expect(modelProblem([], ['SMALL'])).toBe('STUDIO_EFFORT_SMALL is not set. Put it in studio/api/.env (see .env.example).');
  expect(() => effort('SMALL')).toThrow('STUDIO_EFFORT_SMALL is not set');
  delete process.env.STUDIO_EFFORT_INTERVIEW;
  expect(modelProblem([], ['INTERVIEW'])).toBe('STUDIO_EFFORT_INTERVIEW is not set. Put it in studio/api/.env (see .env.example).');
});

test('a model id is labelled the way people read it, and one that cannot be read is left as it is', () => {
  expect(modelLabel('claude-sonnet-5-5')).toBe('Sonnet 5.5');
  expect(modelLabel('claude-haiku-5-5')).toBe('Haiku 5.5');
  expect(modelLabel('some-local-model')).toBe('some-local-model');
  expect(modelLabel('')).toBe('');
});

test('a model with no price has no cost, not another model’s', () => {
  expect(priceOf('no-such-model')).toBeNull();
  expect(estimateCost('no-such-model', { input_tokens: 1000 })).toBeNull();
  expect(estimateCost('claude-sonnet-5-5', { input_tokens: 1_000_000 })).toBeGreaterThan(0);
});

test('no model name, id or family, is written in the builder or the API (the price table is in studio/shared)', () => {
  const here = import.meta.dir;
  const found = spawnSync('grep', ['-rniE', 'claude-(opus|sonnet|haiku|fable)|opus|sonnet|haiku|fable', path.join(here, '../../builder/src'), path.join(here, '../src')], { encoding: 'utf8' });
  expect(found.stdout).toBe('');
});
