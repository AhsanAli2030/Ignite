/**
 * VOLT end-to-end journey through the GENERATED, manifest-owned screens:
 * a guest browses, joins through the 3-step wizard (a declined card, then approved), books a class;
 * the front desk adds a one-spot class, a second member lands on its waitlist, the first member
 * cancels in the UI, the waitlister is promoted (and told), the desk checks them in — plus gates
 * and the 404.
 *
 *   bun test/app/volt.journey.ts [--web=URL] [--api=URL] [--headed] [--throwaway]
 *
 * Screenshots (+ journey.gif with ffmpeg) land in test/app/.out/volt/journey/. playwright-core comes
 * from EDGE_PLAYWRIGHT (outside the repo) and drives the system Chrome.
 */
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { execa } from 'execa';
import { join } from 'node:path';
import { CHROME, PLAYWRIGHT } from '../edge/lib/env';
import { journeyEnv } from './journey-env';

const args = process.argv.slice(2);
const flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const WEB = flag('web') ?? 'http://localhost:3700';
const API_ORIGIN = flag('api') ?? 'http://localhost:3701';
let API = `${API_ORIGIN}/apis/v1`;
const OUT = join(import.meta.dir, '.out', 'volt', 'journey');
// the studio's own zone: members and the API (which words the notifications) share it
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const stamp = Date.now().toString(36);
const JORDAN = { first: 'Jordan', last: 'Vale', email: `jordan.${stamp}@example.com`, password: 'member1234' };
const KAI = { first: 'Kira', last: 'Stone', email: `kira.${stamp}@example.com`, password: 'member1234' };
const CARD = { expMonth: 12, expYear: 2030, cvc: '123', name: 'Test Member' };

let n = 0;
const problems: string[] = [];
const results: { name: string; ok: boolean; ms: number }[] = [];

async function main() {
  const { chromium } = await import(PLAYWRIGHT);
  const browser = await chromium.launch({ executablePath: CHROME, headless: !args.includes('--headed') });
  const env = await journeyEnv('volt', API_ORIGIN);
  // calls this process makes itself go to the proof API under --throwaway
  API = `${env.direct}/apis/v1`;
  const newCtx = async () => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: TZ });
    await env.route(c);
    return c;
  };
  const watch = (p: any, who: string) => {
    p.on('pageerror', (e: Error) => problems.push(`${who}: exception ${e.message.slice(0, 200)}`));
    p.on('console', (m: any) => {
      if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`${who}: console ${m.text().slice(0, 200)}`);
    });
    p.on('response', (r: any) => {
      if (r.url().startsWith(API) && r.status() >= 500) problems.push(`${who}: ${r.request().method()} ${r.url().slice(API.length)} → ${r.status()}`);
    });
  };
  const [memCtx, kiraCtx, deskCtx, guestCtx] = [await newCtx(), await newCtx(), await newCtx(), await newCtx()];
  const m = await memCtx.newPage();
  const k = await kiraCtx.newPage();
  const desk = await deskCtx.newPage();
  const guest = await guestCtx.newPage();
  watch(m, 'member');
  watch(k, 'kira');
  watch(desk, 'desk');
  watch(guest, 'guest');
  let classId = '';
  let classTime = '';

  try {
    // ── 1. a guest looks around ────────────────────────────────────────────
    await step(m, 'home: the manifest-owned landing page', async () => {
      await m.goto(WEB);
      await m.getByRole('heading', { name: /train\s*loud/i }).waitFor();
      await m.getByText(/pick your poison/i).waitFor();
    });
    await step(m, 'schedule: the week, with sign-in to book', async () => {
      await m.goto(`${WEB}/schedule`);
      await m.getByRole('heading', { name: /the week/i }).waitFor();
      await m.getByRole('link', { name: /sign in to book/i }).first().waitFor();
    });

    // ── 2. join through the wizard ─────────────────────────────────────────
    await step(m, 'join · step 1: account', async () => {
      await m.goto(`${WEB}/join`);
      await m.getByText(/step 1 of 3/i).waitFor();
      await m.getByLabel('Email', { exact: true }).fill(JORDAN.email);
      await m.getByLabel('Password', { exact: true }).fill(JORDAN.password);
      await m.getByRole('button', { name: /^next/i }).click();
      await m.getByText(/step 2 of 3/i).waitFor();
    });
    await step(m, 'join · step 2: about you (registers the member)', async () => {
      await m.getByLabel('First name', { exact: true }).fill(JORDAN.first);
      await m.getByLabel('Last name', { exact: true }).fill(JORDAN.last);
      await m.getByRole('radio', { name: /get strong/i }).click();
      await m.getByRole('button', { name: /create account/i }).click();
      await m.getByText(/step 3 of 3/i).waitFor({ timeout: 15000 });
    });
    await step(m, 'join · step 3: a declined card is shown, nothing bought', async () => {
      await m.getByRole('radio', { name: /intro week/i }).click();
      await m.getByLabel('Card number').fill('4000000000000002');
      await m.getByLabel('Expiry').fill('1230');
      await m.getByLabel('CVC').fill('123');
      await m.getByRole('button', { name: /pay/i }).click();
      await m.getByRole('alert').filter({ hasText: /declin/i }).waitFor({ timeout: 15000 });
    });
    await step(m, 'join · step 3: approved → the member area', async () => {
      await m.getByLabel('Card number').fill('4242424242424242');
      await m.getByLabel('CVC').fill('123');
      await m.getByRole('button', { name: /pay/i }).click();
      await m.waitForURL((u: URL) => u.pathname === '/me', { timeout: 20000 });
      await m.getByRole('heading', { name: new RegExp(`hey\\s*${JORDAN.first}`, 'i') }).waitFor();
    });

    // ── 3. book a class ────────────────────────────────────────────────────
    await step(m, 'schedule: book a class', async () => {
      await m.goto(`${WEB}/schedule`);
      await m.getByRole('button', { name: 'Book', exact: true }).first().click();
      await m.getByText(/you're booked/i).first().waitFor({ timeout: 15000 });
    });
    await step(m, 'my training: the booking is up next', async () => {
      await m.goto(`${WEB}/me`);
      await m.getByRole('heading', { name: /up next/i }).waitFor();
      await m.getByRole('button', { name: 'Cancel', exact: true }).first().waitFor();
    });

    // ── 4. a one-spot class, a waitlist and a promotion ───────────────────
    await step(desk, 'front desk: demo sign-in', async () => {
      await desk.goto(`${WEB}/sign-in`);
      await desk.getByRole('button', { name: /front desk/i }).click();
      await desk.waitForURL((u: URL) => u.pathname === '/desk', { timeout: 15000 });
      await desk.getByRole('heading', { name: /^today$/i }).waitFor();
    });
    await step(desk, 'front desk: a one-spot class starting in 20 minutes', async () => {
      const starts = Date.now() + 20 * 60_000;
      classId = await desk.evaluate(
        async ([api, startsAt, endsAt, code]: string[]) => {
          const j = async (u: string) => (await fetch(`${api}/volt/${u}`, { credentials: 'include' })).json();
          const type = (await j('class-types?q=reset&limit=5')).data[0];
          const coach = (await j('coaches?limit=1')).data[0];
          const room = (await j('rooms?limit=1')).data[0];
          const res = await fetch(`${api}/volt/class-sessions`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ code, classTypeId: type.id, coachId: coach.id, roomId: room.id, startsAt, endsAt, capacity: 1 }),
          });
          return (await res.json()).id as string;
        },
        [API, new Date(starts).toISOString(), new Date(starts + 40 * 60_000).toISOString(), `JOURNEY-${stamp}`.toUpperCase()],
      );
      if (!classId) throw new Error('class not created');
      classTime = new Date(starts).toLocaleTimeString('en-US', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
      await desk.reload();
      await desk.getByRole('listitem').filter({ hasText: classTime }).first().waitFor();
    });
    await step(m, 'member takes the only spot from the schedule', async () => {
      await m.goto(`${WEB}/schedule`);
      const row = m.getByRole('listitem').filter({ hasText: classTime }).filter({ hasText: /reset/i }).first();
      await row.getByRole('button', { name: 'Book', exact: true }).click();
      await m.getByText(/you're booked/i).first().waitFor({ timeout: 15000 });
      await row.getByText(/full · 0 waiting/i).waitFor({ timeout: 10000 });
    });
    await step(k, 'a second member joins and is told they are waitlisted', async () => {
      await k.goto(WEB);
      await call(k, 'POST', 'account/register', { email: KAI.email, password: KAI.password, firstName: KAI.first, lastName: KAI.last });
      const plans = await call(k, 'GET', 'shop/plans?limit=10');
      const intro = plans.data.find((p: any) => p.code === 'INTRO');
      const paid = await call(k, 'POST', `plans/${intro.id}/actions/buy-plan`, { card: { ...CARD, number: '4242424242424242' } });
      if (paid.approved === false) throw new Error('payment declined');
      await k.goto(`${WEB}/schedule`);
      const row = k.getByRole('listitem').filter({ hasText: classTime }).filter({ hasText: /reset/i }).first();
      await row.getByRole('button', { name: 'Join waitlist', exact: true }).click();
      await k.getByText(/#1 on the waitlist/i).first().waitFor({ timeout: 15000 });
    });
    await step(k, 'my bookings: on the waitlist', async () => {
      await k.goto(`${WEB}/me/bookings`);
      await k.getByRole('listitem').filter({ hasText: classTime }).filter({ hasText: /waitlist/i }).first().waitFor();
    });
    await step(m, 'my bookings: the spot is mine', async () => {
      await m.goto(`${WEB}/me/bookings`);
      await m.getByRole('listitem').filter({ hasText: classTime }).first().waitFor();
    });
    await step(m, 'member cancels in the UI (late, so the credit is used)', async () => {
      const row = m.getByRole('listitem').filter({ hasText: classTime }).first();
      await row.getByRole('button', { name: 'Cancel', exact: true }).click();
      const dlg = m.getByRole('dialog');
      await dlg.waitFor();
      await dlg.getByRole('button', { name: /cancel booking/i }).click();
      await dlg.waitFor({ state: 'hidden', timeout: 10000 });
      await m.getByRole('listitem').filter({ hasText: classTime }).filter({ hasText: /late cancel/i }).first().waitFor({ timeout: 10000 });
    });
    await step(k, 'the waitlister is promoted and told', async () => {
      await k.goto(`${WEB}/me/bookings`);
      const row = k.getByRole('listitem').filter({ hasText: classTime }).first();
      await row.getByText(/booked/i).first().waitFor({ timeout: 10000 });
      await k.goto(`${WEB}/me/inbox`);
      await k.getByText(/a spot opened/i).first().waitFor({ timeout: 10000 });
    });
    await step(desk, 'front desk: roster → check in the promoted member', async () => {
      await desk.goto(`${WEB}/desk/sessions/${classId}`);
      const row = desk.getByRole('listitem').filter({ hasText: `${KAI.first} ${KAI.last}` }).first();
      await row.waitFor();
      await row.getByRole('button', { name: /check in/i }).click();
      await row.getByText(/attended/i).waitFor({ timeout: 10000 });
    });
    await step(desk, 'front desk: cancel the test class (a note is required)', async () => {
      await desk.getByRole('button', { name: /cancel class/i }).click();
      const dlg = desk.getByRole('dialog');
      await dlg.waitFor();
      await dlg.getByRole('textbox').fill('Journey test class');
      await dlg.getByRole('button', { name: /cancel class/i }).click();
      await desk.getByText(/class cancelled/i).first().waitFor({ timeout: 10000 });
      // classes left by earlier runs leave the schedule too
      const left = await call(desk, 'GET', 'class-sessions?q=JOURNEY-&limit=100');
      for (const s of left.data ?? []) {
        if (s.state === 'SCHEDULED' && s.code.startsWith('JOURNEY-')) await call(desk, 'POST', `class-sessions/${s.id}/transition/cancel`, { note: 'Journey test class' });
      }
    });

    // ── 5. gates and the 404 ───────────────────────────────────────────────
    await step(guest, 'a guest is sent to sign in for /me', async () => {
      await guest.goto(`${WEB}/me`);
      await guest.waitForURL((u: URL) => u.pathname === '/sign-in' && u.searchParams.get('next') === '/me', { timeout: 15000 });
    });
    await step(m, 'a member is kept out of the front desk', async () => {
      await m.goto(`${WEB}/desk`);
      await m.waitForURL((u: URL) => !u.pathname.startsWith('/desk'), { timeout: 15000 });
    });
    await step(guest, 'the 404 is the app’s own', async () => {
      await guest.goto(`${WEB}/no-such-page`);
      await guest.getByRole('heading', { name: /wrong\s*turn/i }).waitFor();
    });
  } finally {
    await browser.close();
    await env.close();
  }
}

// ── helpers ───────────────────────────────────────────────────────────────────

async function step(p: any, name: string, fn: () => Promise<void>) {
  const t0 = Date.now();
  const file = `${String(++n).padStart(2, '0')}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
  try {
    await fn();
    await p.waitForTimeout(300);
    await p.screenshot({ path: join(OUT, `${file}.png`) });
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log(`  ✓ ${name} (${Date.now() - t0} ms)`);
  } catch (err) {
    await p.screenshot({ path: join(OUT, `${file}-FAILED.png`), fullPage: true }).catch(() => undefined);
    results.push({ name, ok: false, ms: Date.now() - t0 });
    console.log(`  ✗ ${name}: ${(err as Error).message.split('\n')[0]}`);
    console.log(`    at ${p.url()}  (screenshot ${file}-FAILED.png)`);
    throw err;
  }
}

/** The VOLT API as the page's signed-in person (Playwright's request API mis-parses cookies under bun). */
async function call(p: any, method: string, path: string, body?: unknown): Promise<any> {
  return p.evaluate(
    async ([api, m, u, b]: [string, string, string, string | null]) => {
      const res = await fetch(`${api}/volt/${u}`, { method: m, credentials: 'include', headers: b ? { 'content-type': 'application/json' } : {}, body: b ?? undefined });
      return res.json();
    },
    [API, method, path, body === undefined ? null : JSON.stringify(body)],
  );
}

const started = Date.now();
let failed = false;
try {
  await main();
} catch (err) {
  failed = true;
  if (!results.some((r) => !r.ok)) console.log(`  ✗ ${(err as Error).stack ?? err}`);
}
console.log(`\n${failed || problems.length ? '✗' : '✓'} journey: ${results.filter((r) => r.ok).length}/${results.length} steps passed in ${((Date.now() - started) / 1000).toFixed(0)}s`);
for (const p of [...new Set(problems)]) console.log(`  ! ${p}`);
await makeGif().catch((err) => console.log(`  (no gif: ${(err as Error).message.split('\n')[0]})`));
console.log(`  screenshots: ${OUT}`);

/** Slideshow of the step screenshots (1.6 s each) — needs ffmpeg on PATH. */
async function makeGif() {
  const shots = readdirSync(OUT).filter((f) => /^\d\d-.*\.png$/.test(f)).sort();
  if (!shots.length) return;
  const list = shots.map((f) => `file '${join(OUT, f)}'\nduration 1.6`).join('\n') + `\nfile '${join(OUT, shots[shots.length - 1])}'`;
  await Bun.write(join(OUT, 'frames.txt'), list);
  const gif = join(OUT, 'journey.gif');
  await execa('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(OUT, 'frames.txt'),
    '-vf', 'scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer', '-loop', '0', gif]);
  console.log(`  gif: ${gif}`);
}
process.exit(failed || problems.length ? 1 : 0);
