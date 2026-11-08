import { expect, test } from 'bun:test';
import { LIMIT_RANGES, clampLimit } from '../src/settings';

test('every limit is above zero: a build with no turns, no time or no fix round could make nothing', () => {
  for (const key of ['turns', 'minutes', 'gateRounds', 'concurrency'] as const) expect(LIMIT_RANGES[key].min).toBeGreaterThanOrEqual(1);
});

test('a number outside a range is kept as the nearest one inside it, whole; what is not a number is left', () => {
  expect(clampLimit(0, LIMIT_RANGES.gateRounds)).toBe(1);
  expect(clampLimit(-4, LIMIT_RANGES.gateRounds)).toBe(1);
  expect(clampLimit(2.6, LIMIT_RANGES.gateRounds)).toBe(3);
  expect(clampLimit(99, LIMIT_RANGES.gateRounds)).toBe(10);
  expect(clampLimit(5, LIMIT_RANGES.turns)).toBe(10);
  for (const v of [undefined, null, '7', NaN, Infinity]) expect(clampLimit(v, LIMIT_RANGES.turns)).toBeUndefined();
});
