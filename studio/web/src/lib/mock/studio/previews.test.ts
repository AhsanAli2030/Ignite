import { expect, test } from 'bun:test';
import { seededAs, startedAs } from './previews';

const H = 3600_000, iso = (t: number) => new Date(t).toISOString();
const seededAt = Date.parse('2026-11-05T09:00:00Z');

test('a seeded preview keeps the uptime the seed gave it, however long the mock server has run', () => {
  for (const age of [0, 2.5 * H, 40 * H, 9 * 24 * H]) {
    const now = seededAt + age;
    expect(now - Date.parse(startedAs(25 * H, iso(seededAt - 70 * H), seededAt, now))).toBe(25 * H);
    expect(now - Date.parse(startedAs(undefined, iso(seededAt - 30 * H), seededAt, now))).toBe(30 * H);
  }
});

test('a preview built since the seed counts from the end of its build', () => {
  const end = seededAt + 3 * H;
  expect(startedAs(undefined, iso(end), seededAt, end + 20 * 60_000)).toBe(iso(end));
});

test('a seeded time reads the same "ago" however long the mock server has run; a later one is its own', () => {
  for (const age of [0, 2.5 * H, 40 * H, 9 * 24 * H]) {
    const now = seededAt + age;
    expect(now - Date.parse(seededAs(iso(seededAt - 26 * H), seededAt, now))).toBe(26 * H);
    expect(seededAs(iso(seededAt + H), seededAt, now)).toBe(iso(seededAt + H));
  }
});
