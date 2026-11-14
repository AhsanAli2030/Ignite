import { afterAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CHROME, launch, newContext, shoot } from '../../builder/src/shoot';

/**
 * A page whose renderer dies while its picture is taken (a build of 13 Nov 2026 stayed in `manifest` for good: the machine was out
 * of memory). Playwright's spinner count on such a page neither returns nor throws, so the picture has to end by itself, and the
 * next page still gets its own. Needs a browser: run with STUDIO_CHROME set, skipped without one.
 */
const dir = mkdtempSync(path.join(tmpdir(), 'shoot-crash-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test.skipIf(!existsSync(CHROME))(
  'a page that crashes while it is photographed costs that one picture',
  async () => {
    const html = (body: string) => new Response(`<!doctype html>${body}`, { headers: { 'content-type': 'text/html' } });
    const server = Bun.serve({
      port: 0,
      fetch: (req) => html(new URL(req.url).pathname === '/spin' ? '<div class="animate-spin">loading</div>' : '<p>ready</p>'),
    });
    const browser = await launch();
    try {
      const ctx = await newContext(browser);
      // the spinner keeps the wait polling; the renderer dies under it
      ctx.once('page', (p) =>
        p.once('load', async () => {
          const cdp = await ctx.newCDPSession(p);
          setTimeout(() => cdp.send('Page.crash').catch(() => undefined), 700);
        }),
      );
      const started = Date.now();
      await expect(shoot(ctx, `http://localhost:${server.port}/spin`, path.join(dir, 'spin.png'), { settle: 'spinners' })).rejects.toThrow(/crash/i);
      expect(Date.now() - started).toBeLessThan(10_000);

      const ok = path.join(dir, 'ok.png');
      await shoot(ctx, `http://localhost:${server.port}/ok`, ok, { settle: 'spinners' });
      expect(existsSync(ok)).toBe(true);
    } finally {
      await browser.close();
      server.stop(true);
    }
  },
  40_000,
);
