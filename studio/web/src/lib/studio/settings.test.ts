import { expect, test } from 'bun:test';
import { z } from 'zod';
import { loadFailed, staleFailed } from './failure';
import { LIMITS, builtAgo, limitError, refusedOrFailed, sameAs, saveFailed, uptime } from './settings';

const L = Object.fromEntries(LIMITS.map((l) => [l.key, l]));

test('a limit is a number above zero and inside what the API keeps', () => {
  expect(limitError(L.turns, '120')).toBeNull();
  expect(limitError(L.costUsd, '12.5')).toBeNull();
  for (const bad of ['', '  ', '0', '-3', 'abc', '1e999']) expect(limitError(L.costUsd, bad)).toBe('Enter a number above zero.');
  expect(limitError(L.turns, '5')).toBe('Enter a whole number from 10 to 1000.');
  expect(limitError(L.turns, '12.5')).toBe('Enter a whole number from 10 to 1000.');
  expect(limitError(L.costUsd, '501')).toBe('Enter a number up to 500.');
  for (const ok of ['0.01', '0.07', '1.15', '12.5', '12.34', '499.99', '500']) expect(limitError(L.costUsd, ok)).toBeNull();   // cents, as the column keeps them
  for (const bad of ['12.345', '0.001', '1.005']) expect(limitError(L.costUsd, bad)).toBe('Enter a number with at most two decimals.');
  expect(limitError(L.gateRounds, '0')).toBe('Enter a number above zero.');   // the API keeps at least 1, as the artifact asks
  expect(limitError(L.gateRounds, '11')).toBe('Enter a whole number up to 10.');
  expect(limitError(L.minutes, '4')).toBe('Enter a whole number from 5 to 600.');
});

test('typed "12.0" for 12 is no change', () => {
  expect(sameAs('12.0', 12)).toBe(true);
  expect(sameAs('', 0)).toBe(false);
  expect(sameAs('13', 12)).toBe(false);
});

test('every failure is one sentence that never carries the API’s words', () => {
  expect(saveFailed({ status: 403, message: 'Forbidden resource' }, 'The limits', 'x')).toBe('Only admins can do that.');
  expect(saveFailed({ status: 0 }, 'The look check', 'it’s still off')).toBe('Studio couldn’t be reached, so it’s still off.');
  expect(saveFailed(new TypeError('x is not a function'), 'The look check', 'it’s still off')).toBe('The look check couldn’t be saved, so it’s still off.');
  expect(saveFailed({ status: 500, message: 'P2002 unique constraint' }, 'The look check', 'it’s still off')).toBe('The look check couldn’t be saved, so it’s still off.');
  expect(saveFailed({ status: 500 }, 'Tidemark', 'it’s still running', 'stopped')).toBe('Tidemark couldn’t be stopped, so it’s still running.');
  const zod = z.object({ a: z.string() }).safeParse({}).error;
  expect(loadFailed(zod, 'Settings')).toBe('Settings came back in a form Studio can’t read.');
  expect(loadFailed({ status: 0, message: 'The server isn’t answering' }, 'Settings')).toBe('Settings couldn’t be loaded because Studio isn’t answering.');
  expect(loadFailed(new TypeError('x is not a function'), 'Settings')).toBe('Settings couldn’t be loaded.');   // a bug in the page is not "Studio isn’t answering"
  expect(loadFailed(new DOMException('aborted', 'AbortError'), 'Settings')).toBe('Settings couldn’t be loaded because Studio isn’t answering.');
  expect(loadFailed(new DOMException('signal timed out', 'TimeoutError'), 'Settings')).toBe('Settings couldn’t be loaded because Studio isn’t answering.');
  expect(loadFailed({ status: 500 }, 'Running previews')).toBe('Running previews couldn’t be loaded.');
});

test('a setting the server checks says the server’s reason when it gave one, and the usual sentence otherwise', () => {
  const sentence = 'Studio can’t price that model, so the interview can’t use it. Choose one from the list.';
  expect(refusedOrFailed({ status: 400, message: sentence }, 'The interview model', 'it’s still Sonnet 5.5')).toBe(sentence);
  expect(refusedOrFailed({ status: 400, message: 'Request failed (400)' }, 'The interview model', 'it’s still Sonnet 5.5')).toBe('The interview model couldn’t be saved, so it’s still Sonnet 5.5.');
  expect(refusedOrFailed({ status: 500, message: 'P2002 unique constraint, really' }, 'The interview model', 'it’s still Sonnet 5.5')).toBe('The interview model couldn’t be saved, so it’s still Sonnet 5.5.');
  expect(refusedOrFailed({ status: 403, message: 'Forbidden resource' }, 'The interview model', 'x')).toBe('Only admins can do that.');
  expect(refusedOrFailed({ status: 0 }, 'The interview model', 'it’s still Sonnet 5.5')).toBe('Studio couldn’t be reached, so it’s still Sonnet 5.5.');
});

test('what stays on screen after a failed refresh says it may be out of date', () => {
  expect(staleFailed({ status: 0 }, 'Settings')).toBe('Studio isn’t answering, so what’s shown may be out of date.');
  expect(staleFailed({ status: 500 }, 'Running previews')).toBe('Running previews couldn’t be refreshed, so what’s shown may be out of date.');
  expect(staleFailed(z.object({ a: z.string() }).safeParse({}).error, 'Settings')).toBe('Settings came back in a form Studio can’t read, so what’s shown may be out of date.');
});

test('time words', () => {
  const now = Date.parse('2026-11-07T12:00:00Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();
  const M = 60_000, H = 60 * M;
  expect(uptime(ago(42 * M), now)).toBe('42m');
  expect(uptime(ago(5 * H + 10 * M), now)).toBe('5h 10m');
  expect(uptime(ago(25 * H), now)).toBe('1d 1h');
  expect(uptime('nonsense', now)).toBe('—');
  expect(builtAgo(ago(20_000), now)).toBe('just now');
  expect(builtAgo(ago(26 * H), now)).toBe('26h ago');
  expect(builtAgo(ago(5 * 24 * H), now)).toBe('5d ago');
  expect(builtAgo('nonsense', now)).toBeNull();
});
