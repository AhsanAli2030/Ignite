import { afterEach, beforeEach, expect, test } from 'bun:test';
import { authService } from './auth.service';

/**
 * What the session probe on load does with the server's answers, through the real client with only `fetch` replaced: it gives the person,
 * it is signed out by a 401, and a server that holds the connection and never replies ends as "not answering" after 15 s (the wait is
 * shortened here: `AbortSignal.timeout` is told 15 000 ms and made to fire at once), so the loader is never held for ever.
 */
const realFetch = globalThis.fetch;
const realTimeout = AbortSignal.timeout;
const waits: number[] = [];
beforeEach(() => {
  waits.length = 0;
  AbortSignal.timeout = (ms: number) => { waits.push(ms); return realTimeout.call(AbortSignal, 1); };
});
afterEach(() => { globalThis.fetch = realFetch; AbortSignal.timeout = realTimeout; });

const answer = (status: number, body: unknown) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as typeof fetch; };
const hang = () => {
  globalThis.fetch = ((_url: unknown, init?: RequestInit) => new Promise((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
  })) as typeof fetch;
};
const caught = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as { status?: number; timedOut?: boolean });

test('a session gives the person, as Studio reads them', async () => {
  answer(200, { user: { id: 'u1', email: 'iris@studio.dev', firstName: 'Iris', lastName: 'Vance', fullName: 'Iris Vance', roles: ['ADMIN'] } });
  const user = await authService.getProfile();
  expect(user).toMatchObject({ id: 'u1', email: 'iris@studio.dev', roles: ['ADMIN'] });
});

test('no session is a 401 the provider reads as signed out, with no redirect from the client', async () => {
  answer(401, { message: 'Unauthorized', statusCode: 401 });
  const e = await caught(authService.getProfile());
  expect(e).toMatchObject({ status: 401 });
});

test('a server that never replies ends as "not answering" after 15 s, not as a wait without end', async () => {
  hang();
  const e = await caught(authService.getProfile());
  expect(e).toMatchObject({ status: 0, timedOut: true });
  expect(waits).toEqual([15_000]);
});
