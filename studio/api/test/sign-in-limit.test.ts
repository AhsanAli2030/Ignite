import { afterEach, beforeAll, describe, expect, setSystemTime, test } from 'bun:test';
import * as bcrypt from 'bcryptjs';
import { HttpException, UnauthorizedException } from '@nestjs/common';
import { AuthService, LOGIN_MAX_FAILS, LOGIN_WINDOW_MS, TooManySignIns } from '../src/auth/auth.service';

/**
 * Sign-in stops answering after LOGIN_MAX_FAILS attempts inside LOGIN_WINDOW_MS from one address for one email (429, in the words
 * the sign-in screen has a sentence for), starts again when the window ends, is cleared by a success, and does not touch anyone else.
 * An attempt is counted when it arrives, so a burst of parallel guesses gets exactly that many answers.
 */
let hash = '';
beforeAll(async () => { hash = await bcrypt.hash('right-password', 4); });
afterEach(() => setSystemTime());

function service(lookupMs = 0) {
  const user = { id: 'u1', email: 'iris@studio.dev', firstName: 'Iris', lastName: 'Vance', role: 'ADMIN', isActive: true, passwordHash: '' };
  const prisma = {
    user: { findUnique: async ({ where }: { where: { email: string } }) => { if (lookupMs) await new Promise((r) => setTimeout(r, lookupMs)); return where.email === user.email ? { ...user, passwordHash: hash } : null; } },
    refreshToken: { create: async () => ({}) },
  };
  const jwt = { signAsync: async () => 'token' };
  const config = { get: (k: string) => ({ JWT_ACCESS_SECRET: 'a', JWT_REFRESH_SECRET: 'b' })[k] };
  return new AuthService(prisma as never, jwt as never, config as never);
}
const wrong = (svc: AuthService, from = '10.0.0.1', email = 'iris@studio.dev', password = 'nope') => svc.login(email, password, from);
const outcome = (p: Promise<unknown>) => p.then(() => 'in', (e: unknown) => (e instanceof TooManySignIns ? 429 : e instanceof UnauthorizedException ? 401 : 'other'));

describe('the attempt limit', () => {
  test('ten wrong passwords are ten 401s, then 429 in the words the screen reads, with the wait to say; the right password too', async () => {
    setSystemTime(new Date('2026-11-09T10:00:00Z'));
    const svc = service();
    for (let i = 0; i < LOGIN_MAX_FAILS; i++) expect(await outcome(wrong(svc))).toBe(401);
    const err = await wrong(svc).catch((e) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect(err.getStatus()).toBe(429);
    expect(err.getResponse()).toEqual({ statusCode: 429, message: 'Too many tries', error: 'Too Many Requests' });
    expect(err.retryAfterSeconds).toBe(LOGIN_WINDOW_MS / 1000);
    expect(await outcome(svc.login('iris@studio.dev', 'right-password', '10.0.0.1'))).toBe(429);   // a guess cannot tell it was right
    setSystemTime(new Date('2026-11-09T10:00:20Z'));
    expect((await wrong(svc).catch((e) => e)).retryAfterSeconds).toBe(40);   // the wait runs down
  });

  test('when the window ends an attempt is allowed again, and the count starts over', async () => {
    setSystemTime(new Date('2026-11-09T10:00:00Z'));
    const svc = service();
    for (let i = 0; i < LOGIN_MAX_FAILS; i++) await outcome(wrong(svc));
    expect(await outcome(wrong(svc))).toBe(429);
    setSystemTime(new Date(Date.now() + LOGIN_WINDOW_MS));
    expect(await outcome(svc.login('iris@studio.dev', 'right-password', '10.0.0.1'))).toBe('in');
    for (let i = 0; i < LOGIN_MAX_FAILS; i++) expect(await outcome(wrong(svc))).toBe(401);   // ten more, not one
    expect(await outcome(wrong(svc))).toBe(429);
  });

  test('a success clears the count', async () => {
    const svc = service();
    for (let i = 0; i < LOGIN_MAX_FAILS - 1; i++) await outcome(wrong(svc));
    expect(await outcome(svc.login('iris@studio.dev', 'right-password', '10.0.0.1'))).toBe('in');
    for (let i = 0; i < LOGIN_MAX_FAILS; i++) expect(await outcome(wrong(svc))).toBe(401);
    expect(await outcome(wrong(svc))).toBe(429);
  });

  test('another email from the same address, and the same email from another address, are not limited', async () => {
    const svc = service();
    for (let i = 0; i < LOGIN_MAX_FAILS; i++) await outcome(wrong(svc));
    expect(await outcome(wrong(svc))).toBe(429);
    expect(await outcome(svc.login('maker@studio.dev', 'x', '10.0.0.1'))).toBe(401);
    expect(await outcome(wrong(svc, '10.0.0.2'))).toBe(401);
    expect(await outcome(svc.login('iris@studio.dev', 'right-password', '10.0.0.2'))).toBe('in');
  });

  test('the email is counted trimmed and in lower case, so a changed spelling is not a new guess', async () => {
    const svc = service();
    for (let i = 0; i < LOGIN_MAX_FAILS; i++) await outcome(wrong(svc, '10.0.0.1', i % 2 ? ' IRIS@studio.dev ' : 'iris@studio.dev'));
    expect(await outcome(wrong(svc, '10.0.0.1', 'Iris@Studio.dev'))).toBe(429);
  });

  test('an unknown email is limited like a known one, and ended windows are not kept', async () => {
    setSystemTime(new Date('2026-11-09T10:00:00Z'));
    const svc = service();
    for (let i = 0; i < 5; i++) await outcome(wrong(svc, `10.0.1.${i}`, `nobody${i}@studio.dev`));
    expect((svc as unknown as { attempts: Map<string, unknown> }).attempts.size).toBe(5);
    setSystemTime(new Date(Date.now() + LOGIN_WINDOW_MS));
    await outcome(wrong(svc, '10.0.2.1', 'later@studio.dev'));
    expect((svc as unknown as { attempts: Map<string, unknown> }).attempts.size).toBe(1);   // the five ended windows were dropped when it was checked
    for (let i = 0; i < LOGIN_MAX_FAILS; i++) await outcome(wrong(svc, '10.0.3.1', 'ghost@studio.dev'));
    expect(await outcome(wrong(svc, '10.0.3.1', 'ghost@studio.dev'))).toBe(429);
  });
});

describe('a burst of parallel attempts', () => {
  const login = (svc: AuthService, password: string, email = 'iris@studio.dev', from = '10.0.0.1') => outcome(svc.login(email, password, from));

  test('200 parallel wrong passwords from one address for one email get ten 401s and 190 429s', async () => {
    const svc = service(5);   // a lookup that takes a moment, as the database does: every attempt is in flight before the first is checked
    const res = await Promise.all(Array.from({ length: 200 }, (_, i) => login(svc, `bad${i}`)));
    expect(res.filter((r) => r === 401)).toHaveLength(LOGIN_MAX_FAILS);
    expect(res.filter((r) => r === 429)).toHaveLength(200 - LOGIN_MAX_FAILS);
    expect(res.filter((r) => r === 'in' || r === 'other')).toHaveLength(0);
  });

  test('the right password among the first ten of a burst signs in; sent as the eleventh it is refused like the rest', async () => {
    const first = service(5);
    const among = await Promise.all([...Array.from({ length: 9 }, (_, i) => login(first, `bad${i}`)), login(first, 'right-password'), login(first, 'bad9'), login(first, 'bad10')]);
    expect(among.slice(0, 9)).toEqual(Array(9).fill(401));
    expect(among[9]).toBe('in');   // the tenth
    const after = service(5);
    const eleventh = await Promise.all([...Array.from({ length: 10 }, (_, i) => login(after, `bad${i}`)), login(after, 'right-password')]);
    expect(eleventh[10]).toBe(429);
  });

  test('a burst for one email leaves another email, and another address, answering', async () => {
    const svc = service(5);
    const burst = await Promise.all(Array.from({ length: 30 }, (_, i) => login(svc, `bad${i}`)));
    expect(burst.filter((r) => r === 429)).toHaveLength(20);
    expect(await login(svc, 'right-password', 'iris@studio.dev', '10.0.0.2')).toBe('in');
    expect(await login(svc, 'x', 'maker@studio.dev')).toBe(401);
  });
});

describe('the map of windows', () => {
  const windows = (svc: AuthService) => (svc as unknown as { attempts: Map<string, { fails: number; until: number }> }).attempts;

  test('it stays in the order the windows end, so the scan can stop at the first live one: a window that starts again goes to the end', async () => {
    setSystemTime(new Date('2026-11-09T10:00:00Z'));
    const svc = service();
    await outcome(wrong(svc, '10.0.0.1', 'a@studio.dev'));
    setSystemTime(new Date('2026-11-09T10:00:10Z'));
    await outcome(wrong(svc, '10.0.0.1', 'b@studio.dev'));
    setSystemTime(new Date('2026-11-09T10:01:05Z'));   // a's window ended five seconds ago, b's has not
    await outcome(wrong(svc, '10.0.0.1', 'a@studio.dev'));   // a starts again
    const order = [...windows(svc).entries()].map(([k, w]) => [k, w.until]);
    expect(order.map(([k]) => k)).toEqual(['10.0.0.1|b@studio.dev', '10.0.0.1|a@studio.dev']);
    expect(order[0][1] as number).toBeLessThan(order[1][1] as number);
  });

  test('a window that has ended is never held against its key, even when the scan has not dropped it (a clock stepped back leaves it behind a live one)', async () => {
    setSystemTime(new Date('2026-11-09T10:00:00Z'));
    const svc = service();
    const now = Date.now();
    windows(svc).set('10.0.9.9|other@studio.dev', { fails: 1, until: now + 30_000 });                 // live, first in the map
    windows(svc).set('10.0.0.1|iris@studio.dev', { fails: LOGIN_MAX_FAILS, until: now - 1_000 });     // ended, behind it
    expect(await outcome(svc.login('iris@studio.dev', 'right-password', '10.0.0.1'))).toBe('in');
  });
});

describe('a database that fails is not a wrong password', () => {
  /** A service whose lookup throws while `down.on` and can be held (`gate`) so a test can move the clock during an attempt. */
  function flaky() {
    const down = { on: true, gate: null as Promise<void> | null };
    const user = { id: 'u1', email: 'iris@studio.dev', firstName: 'Iris', lastName: 'Vance', role: 'ADMIN', isActive: true, passwordHash: hash };
    const prisma = {
      user: { findUnique: async () => { if (down.gate) await down.gate; if (down.on) throw new Error('P1001 cannot reach the database'); return user; } },
      refreshToken: { create: async () => ({}) },
    };
    const svc = new AuthService(prisma as never, { signAsync: async () => 'token' } as never, { get: () => 'x' } as never);
    return { svc, down, windows: () => (svc as unknown as { attempts: Map<string, { fails: number; until: number }> }).attempts };
  }
  const thrown = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as Error);

  test('ten lookups that fail are not ten guesses: the original error comes back, and the right password signs in afterwards, not 429', async () => {
    const { svc, down, windows } = flaky();
    for (let i = 0; i < LOGIN_MAX_FAILS; i++) {
      const e = await thrown(svc.login('iris@studio.dev', 'right-password', '10.0.0.1'));
      expect(e?.message).toBe('P1001 cannot reach the database');
    }
    expect(windows().size).toBe(0);   // each attempt was given back
    down.on = false;
    expect(await outcome(svc.login('iris@studio.dev', 'right-password', '10.0.0.1'))).toBe('in');
  });

  test('a burst that meets the outage is given back too, and the wrong passwords before it still count', async () => {
    const { svc, down, windows } = flaky();
    down.on = false;
    for (let i = 0; i < 3; i++) await outcome(wrongTo(svc));   // three real wrong passwords
    down.on = true;
    await Promise.all(Array.from({ length: 5 }, () => thrown(svc.login('iris@studio.dev', 'x', '10.0.0.1'))));
    expect(windows().get('10.0.0.1|iris@studio.dev')?.fails).toBe(3);
    down.on = false;
    for (let i = 0; i < LOGIN_MAX_FAILS - 3; i++) expect(await outcome(wrongTo(svc))).toBe(401);
    expect(await outcome(wrongTo(svc))).toBe(429);
  });

  test('an attempt that fails after its window ended and a new one began gives nothing back to the new one', async () => {
    setSystemTime(new Date('2026-11-09T10:00:00Z'));
    const { svc, down, windows } = flaky();
    let open!: () => void;
    down.gate = new Promise<void>((r) => { open = r; });
    const first = thrown(svc.login('iris@studio.dev', 'x', '10.0.0.1'));   // counted in the first window, held at the lookup
    setSystemTime(new Date(Date.now() + LOGIN_WINDOW_MS));                 // that window ends
    down.gate = null;
    down.on = false;
    await outcome(wrongTo(svc));                                           // a new window opens, with one wrong password
    down.on = true;
    open();                                                                // the held lookup now fails
    expect((await first)?.message).toBe('P1001 cannot reach the database');
    expect(windows().get('10.0.0.1|iris@studio.dev')?.fails).toBe(1);
  });
});
const wrongTo = (svc: AuthService) => svc.login('iris@studio.dev', 'nope', '10.0.0.1');

