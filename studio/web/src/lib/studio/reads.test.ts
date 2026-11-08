import { expect, test } from 'bun:test';
import { readOf, type Readable } from './reads';

const q = (o: Partial<Readable> = {}): Readable => ({ isLoading: false, isError: false, error: null, isFetching: false, refetch: () => undefined, ...o });

test('reads are loading until one has failed, and the first failure is the one told', () => {
  expect(readOf(q({ isLoading: true }), q()).loading).toBe(true);
  expect(readOf(q()).loading).toBe(false);
  const bad = readOf(q({ isLoading: true }), q({ isError: true, error: 'first' }), q({ isError: true, error: 'second' }));
  expect(bad.loading).toBe(false);
  expect(bad.error).toBe('first');
  expect(readOf(q({ isFetching: true })).fetching).toBe(true);
  expect(readOf(q()).error).toBeNull();
});

test('Try again asks only the reads that failed', () => {
  const asked: string[] = [];
  const read = readOf(q({ refetch: () => asked.push('fine') }), q({ isError: true, refetch: () => asked.push('a') }), q({ isError: true, refetch: () => asked.push('b') }));
  read.retry();
  expect(asked).toEqual(['a', 'b']);
});
