import { test, expect } from '@playwright/test';
import { ADMIN, OUT, api, cookies, shot, signIn, traffic } from './common';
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

test('login: eleven wrong passwords in a row never produce a 429 (the API has no throttle)', async ({ request }) => {
  const statuses: number[] = [];
  for (let i = 0; i < 11; i++) statuses.push((await request.post(`${REAL_API}/apis/v1/auth/login`, { data: { email: ADMIN.email, password: `no-${i}` } })).status());
  console.log('statuses', statuses.join(' '));
  expect(statuses.every((s) => s === 401)).toBe(true);
});

test('signed out on a deep link: the sign-in page keeps the way back, and signing in lands there', async ({ page }) => {
  await page.goto('/p/chalkboard?view=brief');
  await page.waitForURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get('next')).toBe('/p/chalkboard?view=brief');
  await shot(page, 'login-next');
  await page.getByRole('button', { name: 'Sign in as Admin' }).click();
  await page.waitForURL(/\/p\/chalkboard\?view=brief/);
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
  await expect.poll(() => seen.join('\n'), { timeout: 15_000 }).toMatch(/POST \/auth\/refresh 201/);
  const log = seen.join('\n');
  expect(log).toMatch(/GET \/studio\/projects 401/);
  expect(log).toMatch(/GET \/studio\/projects 200/);
  expect(seen.filter((s) => s.startsWith('POST /auth/refresh')).length).toBe(1);   // once, not once per request
  const after = await cookies(page);
  expect(after.studio_refresh).not.toBe(before.studio_refresh);
  expect(after.studio_access).toBeTruthy();
  await expect(page).toHaveURL(/\/$/);   // not sent to sign in
  // the spent refresh token is refused
  const replay = await page.context().request.post(`${REAL_API}/apis/v1/auth/refresh`, { headers: { cookie: `studio_refresh=${before.studio_refresh}` } });
  expect(replay.status()).toBe(401);
});

test('both cookies end while a project is open: the next call sends the person to sign in with the page kept, and the way back works', async ({ page }) => {
  await signIn(page, '/p/chalkboard?view=brief');
  await expect(page).toHaveURL(/\/p\/chalkboard/);
  await page.waitForTimeout(1500);
  await page.context().clearCookies();
  await page.waitForURL(/\/login\?next=/, { timeout: 20_000 });
  expect(new URL(page.url()).searchParams.get('next')).toBe('/p/chalkboard?view=brief');
  await shot(page, 'session-ended');
  await page.getByRole('button', { name: 'Sign in as Admin' }).click();
  await page.waitForURL(/\/p\/chalkboard\?view=brief/);
  await expect(page.getByText('Something went wrong')).toHaveCount(0);
  void OUT; void api;
});
