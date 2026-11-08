import { afterEach, beforeAll, describe, expect, setSystemTime, test } from 'bun:test';
import * as bcrypt from 'bcryptjs';
import { HttpException, UnauthorizedException } from '@nestjs/common';
import { AuthService, LOGIN_MAX_FAILS, LOGIN_WINDOW_MS, TooManySignIns } from '../src/auth/auth.service';

/**
 * Sign-in stops answering after LOGIN_MAX_FAILS wrong passwords inside LOGIN_WINDOW_MS from one address for one email (429, in the words
 * the sign-in screen has a sentence for), starts again when the window ends, is cleared by a success, and does not touch anyone else.
 */
let hash = '';
beforeAll(async () => { hash = await bcrypt.hash('right-password', 4); });
afterEach(() => setSystemTime());

function service() {
  const user = { id: 'u1', email: 'iris@studio.dev', firstName: 'Iris', lastName: 'Vance', role: 'ADMIN', isActive: true, passwordHash: '' };
  const prisma = {
    user: { findUnique: async ({ where }: { where: { email: string } }) => (where.email === user.email ? { ...user, passwordHash: hash } : null) },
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
