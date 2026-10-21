/**
 * Debug: open a list's first row in Edit, save without touching anything, and
 * record whether a PATCH goes out — with the form's messages, console errors
 * and requests on each try. For a kept project on :3600/:3601.
 *
 *   bun tools/modctl/test/edge/debug/edit-untouched.ts --route=/helpdesk/ticket [--tries=3]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHROME, OUT, PLAYWRIGHT } from '../lib/env';

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const route = arg('route') ?? '/helpdesk/ticket';
const tries = Number(arg('tries') ?? 3);
const web = 'http://localhost:3600';
const out = join(OUT, 'debug-edit-untouched');
mkdirSync(out, { recursive: true });

const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, timeout: 90_000 });
const results: Record<string, unknown>[] = [];
try {
  const ctx = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  const consoleErrors: string[] = [];
  page.on('console', (m: { type(): string; text(): string }) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e: Error) => consoleErrors.push(`pageerror: ${e.message.slice(0, 300)}`));
  await page.goto(`${web}/login`, { timeout: 180_000 });
  await page.evaluate(async () => (await fetch('http://localhost:3601/apis/v1/auth/login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@codecraft.dev', password: 'admin123' }) })).status);
  await page.goto(`${web}${route}`, { waitUntil: 'networkidle', timeout: 180_000 });
  for (let i = 1; i <= tries; i++) {
    consoleErrors.length = 0;
    const requests: string[] = [];
    const onReq = (r: { method(): string; url(): string }) => { if (r.url().includes('/apis/v1/')) requests.push(`${r.method()} ${r.url().split('/apis/v1')[1]}`); };
    page.on('request', onReq);
    const menu = page.locator('button', { has: page.locator('span.sr-only', { hasText: 'Open menu' }) }).first();
    await menu.click();
    await page.getByRole('menuitem', { name: /^Edit/ }).first().click();
    const dlg = page.locator('[role=dialog]').last();
    await dlg.waitFor({ timeout: 8000 });
    const settle = i === 1 ? 0 : 3000; // try 1 clicks at once, like the smoke; later tries let the dialog settle
    await page.waitForTimeout(settle);
    const values = await dlg.locator('input, textarea').evaluateAll((els: HTMLInputElement[]) => els.map((e) => `${e.name || e.id || e.type}=${e.value}`).slice(0, 20));
    const patchP = page.waitForResponse((r: { request(): { method(): string } }) => r.request().method() === 'PATCH', { timeout: 20_000 }).catch(() => null);
    const t0 = Date.now();
    await dlg.locator('button[type=submit]').click();
    const patch = await patchP;
    const msgs = (await dlg.locator('[data-slot=form-message]').allInnerTexts().catch(() => [])).filter(Boolean);
    await page.screenshot({ path: join(out, `try-${i}.png`) });
    results.push({ try: i, settleMs: settle, patch: patch ? `${patch.status()} after ${Date.now() - t0} ms` : 'none within 20 s', formMessages: msgs, values, requests: requests.slice(-12), consoleErrors: consoleErrors.slice(0, 6) });
    page.off('request', onReq);
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(800);
  }
} finally {
  await browser.close();
}
writeFileSync(join(out, 'result.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
process.exit(0);
