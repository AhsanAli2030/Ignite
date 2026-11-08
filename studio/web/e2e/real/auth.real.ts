import { test, expect } from '@playwright/test';
import { ADMIN, cookies, shot, signIn, traffic } from './common';
import { REAL_API } from './playwright.config';

/** Task 16R, Auth: the sign-in failure shapes, the sign-in redirect with real cookies, and a session that ends in the middle of an action. */
test.describe.configure({ mode: 'serial' });

test('login: the API refuses a wrong password with a 401 body the screen turns into one sentence', async ({ page, request }) => {
  const res = await request.post(`${REAL_API}/apis/v1/auth/login`, { data: { email: ADMIN.email, password: 'not-it' } });
  expect(res.status()).toBe(401);
  expect(await res.json()).toEqual({ message: 'Invalid email or password', error: 'Unauthorized', statusCode: 401 });
  // a body the form refuses is a 400 with a list of sentences, not a 401
  const bad = await request.post(`${REAL_API}/apis/v1/auth/login`, { data: { email: 'nope', password: '' } });
  expect(bad.status()).toBe(400);

  await page.goto('/login');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Password', { exact: true }).fill('not-it');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('.k-field__error')).toHaveText('That email and password don’t match an account');
  await expect(page.getByLabel('Password', { exact: true })).toBeFocused();
  await shot(page, 'login-401');
});

test('login: after ten wrong passwords in a minute the API answers 429 in the words the screen reads, for one email only', async ({ request }) => {
  const login = (email: string, password: string) => request.post(`${REAL_API}/apis/v1/auth/login`, { data: { email, password } });
  const who = `guesser-${Date.now()}@studio.dev`;   // an email of its own: the Admin the other tests sign in as must not be the one counted
  const statuses: number[] = [];
  for (let i = 0; i < 10; i++) statuses.push((await login(who, `no-${i}`)).status());
  expect(statuses.every((s) => s === 401)).toBe(true);
  const limited = await login(who, 'no-more');
  expect(limited.status()).toBe(429);
  expect(await limited.json()).toEqual({ statusCode: 429, message: 'Too many tries', error: 'Too Many Requests' });
  const wait = Number(limited.headers()['retry-after']);
  expect(wait).toBeGreaterThan(0);
  expect(wait).toBeLessThanOrEqual(60);
  expect((await login(who, 'a right one would not get in either')).status()).toBe(429);
  expect((await login(ADMIN.email, ADMIN.password)).status()).toBe(201);   // another email from the same address is not limited
});

test('login: sixty parallel wrong passwords get ten 401s and fifty 429s (the attempts are counted as they arrive)', async ({ request }) => {
  const who = `burst-${Date.now()}@studio.dev`;
  const res = await Promise.all(Array.from({ length: 60 }, (_, i) => request.post(`${REAL_API}/apis/v1/auth/login`, { data: { email: who, password: `no-${i}` } })));
  const statuses = res.map((r) => r.status());
  expect(statuses.filter((s) => s === 401)).toHaveLength(10);
  expect(statuses.filter((s) => s === 429)).toHaveLength(50);
});

test('the sign-in screen says "Too many tries" on the eleventh wrong password, and keeps what was typed', async ({ page }) => {
  test.setTimeout(120_000);
  const who = `typist-${Date.now()}@studio.dev`;
  await page.goto('/login');
  await page.getByLabel('Email').fill(who);
  for (let i = 0; i < 10; i++) {
    await page.getByLabel('Password', { exact: true }).fill(`wrong-${i}`);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.locator('.k-field__error')).toHaveText('That email and password don’t match an account');
  }
  await page.getByLabel('Password', { exact: true }).fill('wrong-again');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('.k-field__error')).toHaveText('Too many tries, so try again in a minute');
  await expect(page.getByLabel('Email')).toHaveValue(who);
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('wrong-again');   // it was not the password that was wrong, so it stays
  await shot(page, 'login-429');
});

test('signed out on a deep link (Settings): the sign-in page keeps the way back, and signing in lands there', async ({ page }) => {
  await page.goto('/settings');
  await page.waitForURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get('next')).toBe('/settings');
  await shot(page, 'login-next');
  await page.getByRole('button', { name: 'Sign in as Admin' }).click();
  await page.waitForURL(/\/settings/);
  expect(await cookies(page)).toHaveProperty('studio_access');
  expect(await cookies(page)).toHaveProperty('studio_refresh');
});

test('the access token ends in the middle of an action: it is renewed once, the action goes through, and the old refresh token is spent', async ({ page }) => {
  const seen = traffic(page);
  await signIn(page);
  await expect(page.locator('.k-plist')).toBeVisible();
  const before = await cookies(page);
  // the access cookie is gone, as when it passes its max-age
  await page.context().clearCookies({ name: 'studio_access' });
  seen.length = 0;
  // the Home list polls: its next poll meets a 401, renews, and goes on. Wait for it.
  await expect.poll(() => seen.join('\n'), { timeout: 15_000 }).toMatch(/POST \/auth\/refresh 201[\s\S]*GET \/studio\/projects 200/);   // the retry answers a moment after the renewal
  expect(seen.join('\n')).toMatch(/GET \/studio\/projects 401/);
  expect(seen.filter((s) => s.startsWith('POST /auth/refresh')).length).toBe(1);   // once, not once per request
  const after = await cookies(page);
  expect(after.studio_refresh).not.toBe(before.studio_refresh);
  expect(after.studio_access).toBeTruthy();
  await expect(page).toHaveURL(/\/$/);   // not sent to sign in
  // the spent refresh token is refused
  const replay = await page.context().request.post(`${REAL_API}/apis/v1/auth/refresh`, { headers: { cookie: `studio_refresh=${before.studio_refresh}` } });
  expect(replay.status()).toBe(401);
});

test('both cookies end while a page is open: the next call sends the person to sign in with the page kept, and the way back works', async ({ page }) => {
  await signIn(page, '/settings');
  await expect(page).toHaveURL(/\/settings/);
  await page.waitForTimeout(1500);
  await page.context().clearCookies();
  await page.waitForURL(/\/login\?next=/, { timeout: 20_000 });
  expect(new URL(page.url()).searchParams.get('next')).toBe('/settings');
  await shot(page, 'session-ended');
  await page.getByRole('button', { name: 'Sign in as Admin' }).click();
  await page.waitForURL(/\/settings/);
});
