/**
 * Calls through real browsers: two headless Chromes (Noor and Lena, the element gallery's people) with Chrome's fake camera
 * and microphone. Noor video-calls Lena from the chat; the call rings on Lena's page; she answers; pictures and sound
 * arrive both ways (counted from each connection's own statistics); Noor shares a screen and Lena sees it; Noor mutes and
 * Lena's window says so; Lena hangs up and the conversation shows the call and how long it took; a second call is declined.
 *
 *   EDGE_PLAYWRIGHT=… bun tools/modctl/test/app/chat.calls.ts
 *
 * Headless Chrome can't show the screen picker, so a page script stands in for it with a magenta canvas
 * (`window.__ccTestDisplay`): the code under test (replacing the camera's track with the shared one) is the same.
 */
import { CHROME, PLAYWRIGHT } from '../edge/lib/env';

const WEB = 'http://localhost:4400';
const API = 'http://localhost:4401';
const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--allow-loopback-in-peer-connection', '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'],
});

let failed = 0;
let passed = 0;
const ok = (cond: unknown, what: string, detail?: unknown) => {
  if (cond) {
    passed++;
    console.log(`  ✓ ${what}`);
  } else {
    failed++;
    console.log(`  ✗ ${what}${detail === undefined ? '' : `: ${JSON.stringify(detail).slice(0, 300)}`}`);
  }
};

async function person(email: string) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['camera', 'microphone'] });
  const r = await fetch(`${API}/apis/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'studio1234' }) });
  const cookies = r.headers.getSetCookie().map((h) => {
    const [pair] = h.split(';');
    const [name, ...v] = pair.split('=');
    return { name, value: v.join('='), domain: 'localhost', path: name === 'refresh_token' ? '/apis/v1/auth' : '/', httpOnly: true, sameSite: 'Lax' as const };
  });
  await ctx.addCookies(cookies);
  await ctx.addInitScript(() => {
    // the screen picker's stand-in: a magenta picture
    (window as unknown as { __ccTestDisplay: () => Promise<MediaStream> }).__ccTestDisplay = async () => {
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 360;
      const g = c.getContext('2d')!;
      const paint = () => {
        g.fillStyle = '#ff00ff';
        g.fillRect(0, 0, 640, 360);
        requestAnimationFrame(paint);
      };
      paint();
      return c.captureStream(15);
    };
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(String(e)));
  await page.goto(`${WEB}/studio/messages`, { waitUntil: 'load', timeout: 120_000 });
  await page.waitForTimeout(3500);
  return { ctx, page, errors };
}

const stats = (p: any) => p.evaluate(async () => ((window as any).__ccCall ? await (window as any).__ccCall.stats() : []));
async function flowing(p: any, ms = 25_000): Promise<{ framesDecoded: number; audioBytes: number; state: string } | undefined> {
  const until = Date.now() + ms;
  let last: any;
  while (Date.now() < until) {
    const s = (await stats(p))[0];
    last = s;
    if (s && s.framesDecoded > 5 && s.audioBytes > 1000) return s;
    await p.waitForTimeout(500);
  }
  return last;
}

const noor = await person('studio@elements.dev');
const lena = await person('lena@elements.dev');
const simple = (p: any) => p.locator('[data-el="chat"][data-part="root"]').first();

console.log('a video call');
await simple(noor.page).getByRole('button', { name: /Lena Varga/ }).first().click();
await noor.page.waitForTimeout(800);
await simple(noor.page).locator('[data-part="call"][aria-label="Video call"]').click();
const ring = lena.page.locator('[data-el="call"][data-part="ring"]');
await ring.waitFor({ timeout: 8000 }).catch(() => undefined);
ok(await ring.isVisible(), 'the call rings on Lena\'s page');
ok(await lena.page.evaluate(() => document.activeElement?.getAttribute('aria-label')) === 'Answer', 'with Answer ready to press');
await ring.getByRole('button', { name: 'Answer' }).click();
const win = (p: any) => p.locator('[data-el="call"][data-part="window"]');
await win(lena.page).waitFor({ timeout: 8000 });
ok(await win(noor.page).isVisible(), 'both have the call open');
const a = await flowing(noor.page);
const b = await flowing(lena.page);
ok(a && a.framesDecoded > 5 && a.audioBytes > 1000, 'Noor receives Lena\'s picture and sound', a);
ok(b && b.framesDecoded > 5 && b.audioBytes > 1000, 'Lena receives Noor\'s picture and sound', b);

await win(noor.page).getByRole('button', { name: 'Share your screen' }).click();
const screenTile = win(lena.page).locator('[data-part="tile"][data-state="screen"]');
await screenTile.waitFor({ timeout: 10_000 }).catch(() => undefined);
ok(await screenTile.count(), 'Lena sees that Noor is sharing a screen');
await lena.page.waitForTimeout(1500);
const pixel = await lena.page.evaluate(() => {
  const v = document.querySelector('[data-el="call"][data-part="tile"][data-state="screen"] video') as HTMLVideoElement | null;
  if (!v || !v.videoWidth) return null;
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 8;
  const g = c.getContext('2d')!;
  g.drawImage(v, 0, 0, 8, 8);
  return [...g.getImageData(4, 4, 1, 1).data].slice(0, 3);
});
ok(pixel && pixel[0] > 180 && pixel[1] < 90 && pixel[2] > 180, 'and the shared picture arrives (magenta)', pixel);
await win(noor.page).getByRole('button', { name: 'Stop sharing' }).click();

await win(noor.page).getByRole('button', { name: 'Mute' }).click();
const muted = win(lena.page).getByLabel('Muted');
await muted.first().waitFor({ timeout: 5000 }).catch(() => undefined);
ok(await muted.count(), 'Noor mutes, and Lena\'s window says so');

await lena.page.waitForTimeout(1500);
await win(lena.page).getByRole('button', { name: 'Hang up' }).click();
await win(noor.page).waitFor({ state: 'detached', timeout: 8000 }).catch(() => undefined);
ok(!(await win(noor.page).count()), 'Lena hangs up and the call closes for Noor too');
await noor.page.waitForTimeout(1500);
const record = await simple(noor.page).locator('[data-part="system"]', { hasText: /Video call · \d+:\d\d/ }).count();
ok(record > 0, 'the conversation shows the call and how long it took');

console.log('a declined call');
await simple(noor.page).locator('[data-part="call"][aria-label="Voice call"]').click();
await ring.waitFor({ timeout: 8000 }).catch(() => undefined);
await ring.getByRole('button', { name: 'Decline' }).click();
await noor.page.getByText('The call was declined.').waitFor({ timeout: 8000 }).catch(() => undefined);
ok(await noor.page.getByText('The call was declined.').count(), 'Noor hears it was declined');
ok(!(await win(noor.page).count()), 'and the call window closes');

ok(!noor.errors.length && !lena.errors.length, 'no page errors', [...noor.errors, ...lena.errors]);
await browser.close();
console.log(`\n${failed ? '✗' : '✓'} calls in the browser: ${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
