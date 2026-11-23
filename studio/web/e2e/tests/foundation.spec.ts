import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, expect, consoleErrors, answered } from '../fixtures';

test.describe('foundation', () => {
  test('signed in: the persisted user gets past AuthGuard', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('main')).toBeVisible();
    await expect(page).toHaveURL('/');
  });

  test('kiln runtime loaded', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => window.Kiln?.version === 3);
    await expect(page.locator('#ph-check')).toHaveCount(1);
  });

  test('dark by default', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveClass(/(^|\s)dark(\s|$)/); // shadcn's dark: variant keys off the class
    const canvas = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim());
    expect(canvas).toBe('#0c0c0d');
  });

  test('type', async ({ page }) => {
    await page.goto('/');
    const family = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(family).toMatch(/^"?(__)?Schibsted[ _]Grotesk/);
  });

  test('theme persists', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('theme', 'light'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveClass(/(^|\s)light(\s|$)/);
    await expect(page.locator('html')).not.toHaveClass(/(^|\s)dark(\s|$)/);
  });

  // Kiln's reset (`button { font: inherit; color: inherit; margin: 0; padding: 0 }`) must not beat Tailwind utilities. Tailwind builds only the utilities some source file
  // uses, so the classes below are ones that are live in src: mt-3 (the Kiln gallery), px-3 py-2 and bg-danger (the voice bar), text-sm font-semibold and text-[var(--ink)] (the gallery's headings).
  test('tailwind utilities beat kiln resets on a button', async ({ page }) => {
    await page.goto('/');
    const style = await page.evaluate(() => {
      const b = document.createElement('button');
      b.className = 'mt-3 px-3 py-2 text-sm font-semibold bg-danger text-[var(--ink)]';
      b.textContent = 'Button';
      document.body.append(b);
      const probe = document.createElement('i');
      const resolve = (token: string) => { probe.style.color = `var(${token})`; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; };
      const cs = getComputedStyle(b);
      return { color: cs.color, ink: resolve('--ink'), text: resolve('--text'), bg: cs.backgroundColor, danger: resolve('--danger'), mt: cs.marginTop, pad: [cs.paddingLeft, cs.paddingTop], weight: cs.fontWeight, size: cs.fontSize };
    });
    expect(style.color).toBe(style.ink);
    expect(style.color).not.toBe(style.text);   // the reset would have made it the page's own colour
    expect(style.bg).toBe(style.danger);
    expect(style.color).not.toBe(style.bg);
    expect(style.mt).toBe('12px');
    expect(style.pad).toEqual(['12px', '8px']);
    expect([style.weight, style.size]).toEqual(['600', '14px']);
  });

  test('answered: an act that throws ends the wait with it, and leaves nothing listening', async ({ page }) => {
    await page.goto('/');
    const listeners = () => (page as unknown as { listenerCount(event: string): number }).listenerCount('response');
    const before = listeners();
    await expect(answered(page, /never-sent/, async () => { throw new Error('the click failed'); })).rejects.toThrow('the click failed');
    expect(listeners()).toBe(before);
    // a page that closes while the wait is open ends it, at once
    const other = await page.context().newPage();
    await expect(answered(other, /never-sent/, () => other.close())).rejects.toThrow('the page closed before');
    // and a POST the route matches is still waited for
    await answered(page, /\/api\/mock\/studio\/_scenario$/, () => page.evaluate(() => fetch('/api/mock/studio/_scenario', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: 'tidemark', idle: false }) })));
    expect(listeners()).toBe(before);
  });

  test('a page that is not there says so in Kiln’s own state, and Go home goes to Home', async ({ page }) => {
    const res = await page.goto('/nowhere-at-all');
    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1, name: 'This page isn’t here.' })).toBeVisible();
    await expect(page.locator('main .k-btn')).toHaveCount(2);   // Go home, Go back: Kiln buttons, no shadcn ones
    await page.getByRole('link', { name: 'Go home' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('main')).toBeVisible();
  });

  test('the mock API answers in mock mode (next.config.ts closes /api/mock in any other mode)', async ({ request }) => {
    const res = await request.get('/api/mock/studio/projects');
    expect(res.status()).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
  });

  test('a request of a test that meets a connection the server closed is sent again, and answered', async ({ request }) => {
    let asked = 0;
    const server = http.createServer((req, res) => { if (++asked === 1) req.socket.destroy(); else res.end('ok'); });   // the first time: closed with nothing read, as an idle connection is
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      const res = await request.get(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
      expect(await res.text()).toBe('ok');
      expect(asked).toBe(2);
      asked = 0;   // and it is the sending again that answered it: a call that asks for none fails
      await expect(request.get(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, { maxRetries: 0 })).rejects.toThrow();
    } finally {
      server.close();
    }
  });

  test('consoleErrors: a font the internet did not give is not the page’s error; a file of the page’s own that is not there is', async ({ page }) => {
    const errors = consoleErrors(page);
    let asked = 0;
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => { asked++; return r.abort('namenotresolved'); });
    await page.goto('/');   // Home: its tiles are drawn in the projects' own type, asked of the internet
    await expect.poll(() => asked).toBeGreaterThan(0);
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
    await page.evaluate(() => fetch('/not-a-file-of-the-page.js').catch(() => null));
    await expect.poll(() => errors.length).toBe(1);
  });

  test('no console errors', async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
  });
});
