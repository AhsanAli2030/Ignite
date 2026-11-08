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

  // Kiln's reset (`button { font: inherit; color: inherit; margin: 0 }`) must not beat Tailwind utilities on the shadcn kit.
  // The classes are shadcn's default Button plus two margins; Tailwind only emits classes some source file uses (mt-3 and mr-2 are: the dev gallery uses mt-3, the not-found page and the route ErrorBoundary use mr-2).
  test('tailwind utilities beat kiln resets on a shadcn button', async ({ page }) => {
    await page.goto('/');
    const style = await page.evaluate(() => {
      const b = document.createElement('button');
      b.className = 'inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground mt-3 mr-2';   // Tailwind builds only the utilities the source uses: these are all in src
      b.textContent = 'Button';
      document.body.append(b);
      const probe = document.createElement('i');
      const resolve = (token: string) => { probe.style.color = `var(${token})`; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; };
      const cs = getComputedStyle(b);
      return { color: cs.color, onPrimary: resolve('--on-primary'), bg: cs.backgroundColor, primary: resolve('--primary'), mt: cs.marginTop, mr: cs.marginRight, weight: cs.fontWeight, size: cs.fontSize };
    });
    expect(style.color).toBe(style.onPrimary);
    expect(style.bg).toBe(style.primary);
    expect(style.color).not.toBe(style.bg);
    expect([style.mt, style.mr]).toEqual(['12px', '8px']);
    expect([style.weight, style.size]).toEqual(['500', '14px']);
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

  test('a page that is not there says so, and Go home goes to Home', async ({ page }) => {
    const res = await page.goto('/nowhere-at-all');
    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1, name: 'Page Not Found' })).toBeVisible();
    await page.getByRole('link', { name: 'Go home' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('main')).toBeVisible();
  });

  test('the mock API answers in mock mode (next.config.ts closes /api/mock in any other mode)', async ({ request }) => {
    const res = await request.get('/api/mock/studio/projects');
    expect(res.status()).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
  });

  test('no console errors', async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
  });
});
