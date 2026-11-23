import { describe, expect, test } from 'bun:test';
import type { Job } from '@/lib/mock/studio/schemas';
import { builtAfter } from './one-run';

const job = (o: Partial<Job>): Job => ({ id: 'j', number: 1, projectSlug: 'p', briefVersion: 1, status: 'PASSED', phase: 'done', kind: 'BUILD', costUsd: 0, turns: 0, createdAt: '2026-11-23T10:00:00.000Z', ...o } as Job);

describe('a build Studio started by itself as its plan passed', () => {
  const spec = job({ id: 's', number: 2, kind: 'SPEC', endedAt: '2026-11-23T10:00:57.000Z' });
  test('is the same turn as that plan, with no ref', () => {
    expect(builtAfter(job({ id: 'b', number: 3, createdAt: '2026-11-23T10:00:57.040Z' }), spec, 5000)).toBe(true);
  });
  test('a build the person asked for later is not', () => {
    expect(builtAfter(job({ id: 'b', number: 3, createdAt: '2026-11-23T10:04:00.000Z' }), spec, 5000)).toBe(false);
  });
  test('nor one that follows its plan (the one run), one before the plan, or a plan that did not pass', () => {
    expect(builtAfter(job({ id: 'b', number: 3, ref: 's', createdAt: '2026-11-23T10:00:57.040Z' }), spec, 5000)).toBe(false);
    expect(builtAfter(job({ id: 'b', number: 1, createdAt: '2026-11-23T10:00:57.040Z' }), spec, 5000)).toBe(false);
    expect(builtAfter(job({ id: 'b', number: 3, createdAt: '2026-11-23T10:00:57.040Z' }), { ...spec, status: 'FAILED' }, 5000)).toBe(false);
  });
});
