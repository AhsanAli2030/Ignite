/**
 * The ride-hailing reference app, through its real screens, with a rider and a driver in two browsers at once: a new rider
 * signs up and books from the map, sees the prices, a real driver gets the timed offer and takes it, they follow each other
 * through the trip, the rider rates them, and the office sees it. Then a second rider is served by a simulated driver, so
 * one person can watch a whole ride.
 *
 *   bun test/app/ridehail.journey.ts [--web=URL] [--api=URL] [--headed] [--throwaway]
 *
 * Needs the app running with APP_DISPATCH_SIM=on. Screenshots land in test/app/.out/ridehail/journey/.
 */
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { CHROME, PLAYWRIGHT } from '../edge/lib/env';
import { journeyEnv } from './journey-env';

const args = process.argv.slice(2);
const flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const WEB = flag('web') ?? 'http://localhost:4800';
const API_ORIGIN = flag('api') ?? 'http://localhost:4801';
let API = `${API_ORIGIN}/apis/v1`;
const OUT = join(import.meta.dir, '.out', 'ridehail', 'journey');
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const stamp = Date.now().toString(36);
/** Far from every simulated driver, so this ride can only go to the real one. */
const HEATHROW = { latitude: 51.4715, longitude: -0.4878 };
const RIDER = { name: 'Nadia', phone: '+44 7700 900555', email: `nadia.${stamp}@example.com`, password: 'rider12345' };
const SECOND = { name: 'Omar', phone: '+44 7700 900556', email: `omar.${stamp}@example.com`, password: 'rider12345' };

let n = 0;
const problems: string[] = [];
const results: { name: string; ok: boolean; ms: number }[] = [];
const SLOW = 20_000;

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

async function main() {
  const { chromium } = await import(PLAYWRIGHT);
  const browser = await chromium.launch({ executablePath: CHROME, headless: !args.includes('--headed') });
  const env = await journeyEnv('ridehail', API_ORIGIN, { env: { APP_TIMERS: 'on', APP_TIMER_INTERVAL_MS: '30000', APP_DISPATCH_SIM: 'on' } });
  // calls this process makes itself go to the proof API under --throwaway
  API = `${env.direct}/apis/v1`;
  const ctx = async (o: object = {}) => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: 'Europe/London', ...o });
    await env.route(c);
    return c;
  };
  const watch = (p: any, who: string) => {
    p.on('pageerror', (e: Error) => problems.push(`${who}: exception ${e.message.slice(0, 200)}`));
    p.on('console', (m: any) => {
      if (m.type() === 'error' && !/Failed to load resource|tile\.openstreetmap/.test(m.text())) problems.push(`${who}: console ${m.text().slice(0, 200)}`);
    });
    p.on('response', (r: any) => {
      if (r.url().startsWith(API) && r.status() >= 500) problems.push(`${who}: ${r.request().method()} ${r.url().slice(API.length)} → ${r.status()}`);
    });
  };
  const driverCtx = await ctx({ geolocation: HEATHROW, permissions: ['geolocation'] });
  const driver = await driverCtx.newPage();
  const rider = await (await ctx()).newPage();
  const office = await (await ctx()).newPage();
  const second = await (await ctx()).newPage();
  watch(driver, 'driver');
  watch(rider, 'rider');
  watch(office, 'office');
  watch(second, 'second rider');

  const signInAs = async (p: any, label: RegExp) => {
    await p.goto(`${WEB}/sign-in`);
    await p.getByRole('button', { name: label }).click();
  };
  const signUp = async (p: any, who: typeof RIDER) => {
    await p.goto(`${WEB}/join`);
    await p.getByLabel(/^name/i).fill(who.name);
    await p.getByLabel(/phone/i).fill(who.phone);
    await p.getByLabel(/email/i).fill(who.email);
    await p.getByLabel(/password/i).fill(who.password);
    await p.getByRole('button', { name: /create account/i }).click();
    await p.waitForURL(/\/ride$/, { timeout: SLOW });
  };
  const place = async (p: any, text: string, option: RegExp) => {
    const box = p.getByRole('combobox', { name: /search places/i });
    await box.fill(text);
    await p.getByRole('option', { name: option }).first().click();
  };
  const book = async (p: any, from: [string, RegExp], to: [string, RegExp]) => {
    await place(p, ...from);
    await p.getByRole('button', { name: /next: drop-off/i }).click();
    await p.getByText('Where to?', { exact: true }).waitFor();
    await place(p, ...to);
    await p.getByRole('button', { name: /see prices/i }).click();
  };

  try {
    await step(driver, 'the driver goes online and shares their location', async () => {
      await signInAs(driver, /daniel/i);
      await driver.waitForURL(/\/drive$/, { timeout: SLOW });
      const on = driver.getByRole('button', { name: /^go online/i });
      await on.or(driver.getByRole('button', { name: /^go offline/i })).first().waitFor({ timeout: SLOW });
      if (await on.isVisible()) await on.click();
      await driver.getByText(/sharing your location/i).waitFor({ timeout: SLOW });
    });
    await step(rider, 'a new rider signs up', async () => {
      await signUp(rider, RIDER);
      await rider.getByText(/where should we pick you up/i).waitFor({ timeout: SLOW });
    });
    await step(rider, 'they pin the pickup and drop-off and see real prices', async () => {
      await book(rider, ['Heathrow', /heathrow/i], ['Paddington', /paddington/i]);
      await rider.getByText(/choose your ride/i).waitFor();
      for (const t of ['Standard', 'Premium', 'XL']) await rider.getByText(t, { exact: true }).waitFor({ timeout: SLOW });
      const prices = await rider.locator('strong', { hasText: '£' }).allInnerTexts();
      const n_ = prices.map((x: string) => Number(x.replace(/[^0-9.]/g, '')));
      if (n_.length < 3 || new Set(n_).size < 3 || n_.some((x: number) => !(x > 8))) throw new Error(`expected three different prices, got ${prices.join(', ')}`);
    });
    await step(rider, 'they confirm and we start looking', async () => {
      await rider.getByText('Standard', { exact: true }).click();
      await rider.getByRole('button', { name: /confirm ride/i }).click();
      await rider.getByText(/asking the drivers closest/i).waitFor({ timeout: SLOW });
    });
    await step(driver, 'the driver gets a timed offer and takes it', async () => {
      await driver.getByText(/new ride/i).waitFor({ timeout: SLOW });
      await driver.getByRole('timer').waitFor();
      await driver.getByRole('button', { name: /^accept/i }).click();
      await driver.getByRole('button', { name: /i've arrived/i }).waitFor({ timeout: SLOW });
    });
    await step(rider, 'the rider sees who is coming and when', async () => {
      // the ETA needs the driver's phone to report where it is after accepting: give it a few report rounds
      await rider.getByText(/arriving in about/i).waitFor({ timeout: 45_000 });
      await rider.getByText('LR20 KMD').waitFor();
      await rider.getByText(/daniel/i).first().waitFor();
    });
    await step(driver, 'the driver arrives', async () => {
      await driver.getByRole('button', { name: /i've arrived/i }).click();
      await driver.getByRole('button', { name: /start trip/i }).waitFor({ timeout: SLOW });
    });
    await step(rider, 'the rider is told their driver is waiting', async () => {
      await rider.getByText(/your driver is waiting/i).waitFor({ timeout: SLOW });
    });
    await step(driver, 'the trip starts', async () => {
      await driver.getByRole('button', { name: /start trip/i }).click();
      await driver.getByRole('button', { name: /complete trip/i }).waitFor({ timeout: SLOW });
    });
    await step(rider, 'the rider sees the time to their destination', async () => {
      await rider.getByText(/to your destination/i).waitFor({ timeout: SLOW });
    });
    await step(driver, 'the trip ends and the driver is free again', async () => {
      await driver.getByRole('button', { name: /complete trip/i }).click();
      await driver.getByText(/waiting for a ride/i).waitFor({ timeout: SLOW });
    });
    await step(rider, 'the rider rates the driver', async () => {
      await rider.getByText(/how was daniel/i).waitFor({ timeout: SLOW });
      await rider.getByRole('radio', { name: /great/i }).check({ force: true });
      await rider.getByRole('button', { name: /send rating/i }).click();
      await rider.getByText(/how was daniel/i).waitFor({ state: 'detached', timeout: SLOW });
      await rider.getByText(/where should we pick you up/i).waitFor();
    });
    await step(driver, 'the driver sees what they earned', async () => {
      await driver.goto(`${WEB}/drive/earnings`);
      await driver.getByText(/earned in total/i).waitFor({ timeout: SLOW });
      await driver.getByRole('cell', { name: /£/ }).first().waitFor({ timeout: SLOW });
    });
    await step(office, 'the office sees the completed ride', async () => {
      await signInAs(office, /priya/i);
      await office.waitForURL(/\/admin$/, { timeout: SLOW });
      await office.getByText(/drivers online/i).first().waitFor({ timeout: SLOW });
      await office.goto(`${WEB}/admin/rides`);
      await office.getByRole('tab', { name: /completed/i }).click();
      await office.getByText(/daniel/i).first().waitFor({ timeout: SLOW });
    });
    await step(second, 'a second rider is picked up by a simulated driver and watches the ride to the end', async () => {
      await signUp(second, SECOND);
      await book(second, ['British Museum', /british museum/i], ['Tate', /tate modern/i]);
      await second.getByText('Standard', { exact: true }).click({ timeout: SLOW });
      await second.getByRole('button', { name: /confirm ride/i }).click();
      // a simulated driver near the pickup can arrive and finish fast (a fresh proof database starts them close by):
      // watch the ride move along and require that it ends, instead of waiting for each line in turn
      const marks: [string, RegExp][] = [['coming', /arriving in about|arriving now|is waiting/i], ['riding', /to your destination/i], ['done', /how was/i]];
      const seen = new Set<string>();
      const until = Date.now() + 300_000;
      while (Date.now() < until && !seen.has('done')) {
        const text = await second.locator('body').innerText().catch(() => '');
        for (const [k, re] of marks) if (re.test(text)) seen.add(k);
        if (!seen.has('done')) await second.waitForTimeout(400);
      }
      if (!seen.has('done')) throw new Error(`the ride never finished (saw: ${[...seen].join(', ') || 'nothing yet'})`);
      if (!seen.has('coming') && !seen.has('riding')) throw new Error('the ride finished without the rider ever seeing it under way');
    });
  } finally {
    await browser.close();
    await env.close();
  }
}

await main().catch(() => undefined);
const failed = results.filter((r) => !r.ok).length;
for (const x of [...new Set(problems)].slice(0, 30)) console.log(`  ! ${x}`);
console.log(`\n${failed || problems.length ? '✗' : '✓'} ridehail journey: ${results.filter((r) => r.ok).length}/${results.length} steps, ${new Set(problems).size} browser problem(s). Screenshots in ${OUT}`);
process.exit(failed || problems.length ? 1 : 0);
