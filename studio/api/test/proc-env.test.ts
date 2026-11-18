import { afterEach, expect, test } from 'bun:test';
import { childEnv } from '../src/studio/proc';

/** What a build's child process is given of this one's environment: the basics and the browser's place, never Studio's own database or secrets. */
const saved = { ...process.env };
afterEach(() => { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); });

test('the browser a person pointed Studio at reaches every child, since the builder’s pictures and a website’s page checks launch it', () => {
  process.env.STUDIO_CHROME = '/opt/chrome/chrome';
  expect(childEnv().STUDIO_CHROME).toBe('/opt/chrome/chrome');
});

test('the model and effort each part of Studio runs on reach every child, since the builder reads them and refuses to start without', () => {
  Object.assign(process.env, { STUDIO_MODEL_PLAN: 'a-model', STUDIO_EFFORT_GENERATE: 'medium', STUDIO_EFFORT_SMALL: 'low' });
  expect(childEnv()).toMatchObject({ STUDIO_MODEL_PLAN: 'a-model', STUDIO_EFFORT_GENERATE: 'medium', STUDIO_EFFORT_SMALL: 'low' });
});

test('Studio’s own database, secrets and keys do not', () => {
  Object.assign(process.env, { DATABASE_URL: 'mysql://root:root@localhost/studio', JWT_ACCESS_SECRET: 's', ANTHROPIC_API_KEY: 'k', PORT: '3201' });
  const env = childEnv({ EXTRA: '1' });
  for (const k of ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'ANTHROPIC_API_KEY', 'PORT']) expect(env).not.toHaveProperty(k);
  expect(env.EXTRA).toBe('1');
});

test('what a preview is told (the address Studio is opened by, the host, the cookie name) is passed through as given, since a child gets exactly what the caller passes', () => {
  const given = { DEV_ALLOWED_ORIGINS: 'arch.example', NEXT_PUBLIC_STUDIO_ORIGIN: 'http://arch.example:3230', AUTH_COOKIE_PREFIX: 'leavedesk_' };
  expect(childEnv(given)).toMatchObject(given);
});

test('NEXT_PUBLIC_STUDIO_ORIGIN is not inherited from this process, only passed, so a stale value cannot reach a child', () => {
  process.env.NEXT_PUBLIC_STUDIO_ORIGIN = 'http://stale.example:1';
  expect(childEnv()).not.toHaveProperty('NEXT_PUBLIC_STUDIO_ORIGIN');
  expect(childEnv({ NEXT_PUBLIC_STUDIO_ORIGIN: 'http://arch.example:3230' }).NEXT_PUBLIC_STUDIO_ORIGIN).toBe('http://arch.example:3230');
});
