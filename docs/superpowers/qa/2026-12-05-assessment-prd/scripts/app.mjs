import { chromium } from '/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/studio/web/e2e/node_modules/playwright-core/index.mjs';
import { readFileSync } from 'node:fs';
export const BASE = 'http://localhost:5686', API = 'http://localhost:5687/apis/v1';
export const users = JSON.parse(readFileSync('/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/specs/opsgrade/seed/users.json', 'utf8')).users;
export const browser = await chromium.launch({ channel: 'chrome', headless: true });
export const SHOTS = '/private/tmp/claude-501/s/060892213490/scratchpad/prd/shots/';
/** A page signed in as the demo account whose email starts with `email` (through the app's own sign-in form). */
export async function as(email, viewport = { width: 1440, height: 900 }) {
  const u = users.find((x) => x.email.startsWith(email));
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERR', e.message.slice(0, 200)));
  await page.goto(BASE + '/sign-in', { waitUntil: 'networkidle', timeout: 120000 }); await page.waitForTimeout(800);
  await page.fill('input[type=email]', u.email); await page.fill('input[type=password]', u.password);
  await page.click('button[type=submit]');
  await page.waitForURL((x) => !x.pathname.startsWith('/sign-in'), { timeout: 120000 }).catch(() => console.log('no redirect after sign-in', page.url()));
  await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
  return page;
}
export async function anon(viewport = { width: 1440, height: 900 }) { const ctx = await browser.newContext({ viewport }); const page = await ctx.newPage(); page.on('pageerror', (e) => console.log('PAGEERR', e.message.slice(0, 200))); return page; }
export const text = (page) => page.evaluate(() => document.body.innerText.replace(/\n{2,}/g, '\n'));
export async function go(page, path, shot, full = false) {
  const t = Date.now();
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForLoadState('networkidle', { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(900);
  if (shot) await page.screenshot({ path: SHOTS + shot, fullPage: full });
  return { ms: Date.now() - t, url: page.url(), text: await text(page) };
}
/** The app's API as the page's signed-in person. */
export const api = (page, method, path, body) => page.evaluate(async ([m, p, b, A]) => { const r = await fetch(A + p, { method: m, credentials: 'include', headers: b ? { 'content-type': 'application/json' } : {}, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, body: j }; }, [method, path, body, API]);
