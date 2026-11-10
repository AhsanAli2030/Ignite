import { expect, test } from 'bun:test';
import { serial } from './serial';

test('jobs run in order; a job that throws is reported once and the next still runs', async () => {
  const run = serial(), said: string[] = [], seen: unknown[] = [];
  run(async () => { await Promise.resolve(); said.push('one'); }, (e) => seen.push(e));
  run(async () => { throw new Error('bug'); }, (e) => seen.push((e as Error).message));
  run(async () => { said.push('three'); }, (e) => seen.push(e));
  await new Promise((r) => setTimeout(r, 5));
  expect(said).toEqual(['one', 'three']);
  expect(seen).toEqual(['bug']);
});
