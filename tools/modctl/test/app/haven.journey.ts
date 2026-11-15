/**
 * HAVEN end-to-end journey through the GENERATED, manifest-owned screens and the kit's elements:
 * a visitor searches with dates and a party and opens a home that keeps them; a guest joins, saves a home and
 * books one with Instant Book; requests another, which the host accepts from Today; the two talk in the thread
 * (the host answers with a quick reply); the host drafts a new listing through the wizard; the guest cancels
 * under the policy — plus the gates and the 404.
 *
 *   bun test/app/haven.journey.ts [--web=URL] [--api=URL] [--headed] [--throwaway]
 *
 * Dates are found free on each run (the public quote), so it runs again and again against the dev database.
 * Screenshots (+ journey.gif with ffmpeg) land in test/app/.out/haven/journey/. playwright-core comes from
 * EDGE_PLAYWRIGHT (outside the repo) and drives the system Chrome.
 */
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { execa } from 'execa';
import { join } from 'node:path';
import { CHROME, PLAYWRIGHT } from '../edge/lib/env';
import { journeyEnv } from './journey-env';

const args = process.argv.slice(2);
const flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const WEB = flag('web') ?? 'http://localhost:4300';
const API_ORIGIN = flag('api') ?? 'http://localhost:4301';
let API = `${API_ORIGIN}/apis/v1`;
const OUT = join(import.meta.dir, '.out', 'haven', 'journey');
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const stamp = Date.now().toString(36);
const NORA = { first: 'Nora', last: 'Lind', email: `nora.${stamp}@example.com`, password: 'guest1234' };
const OWEN = { email: 'owen@example.com', password: 'haven123' };
const INSTANT = 'casa-selva-cenote-pool'; // Valeria's villa: Instant Book
const REQUEST = 'spruce-ridge-cabin'; // Owen's cabin: Request to Book
const DAY = 86_400_000;
const day = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

let n = 0;
const problems: string[] = [];
const results: { name: string; ok: boolean; ms: number }[] = [];

/** The first run of `nights` free nights at `slug` from about `from` days ahead (the anonymous quote says). */
async function freeDates(slug: string, from: number, nights: number, guests: number): Promise<{ checkIn: string; checkOut: string }> {
  const l = await (await fetch(`${API}/haven/shop/listings/${slug}`)).json();
  for (let i = 0; i < 80; i++) {
    const checkIn = day(from + i * 2);
    const checkOut = day(from + i * 2 + nights);
    const q = await (await fetch(`${API}/haven/stay/quote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ listing: l.id, checkIn, checkOut, guests }) })).json();
    if (q.ok) return { checkIn, checkOut };
  }
  throw new Error(`no free ${nights} nights at ${slug}`);
}

async function main() {
  const { chromium } = await import(PLAYWRIGHT);
  const browser = await chromium.launch({ executablePath: CHROME, headless: !args.includes('--headed') });
  const env = await journeyEnv('haven', API_ORIGIN);
  // calls this process makes itself go to the proof API under --throwaway
  API = `${env.direct}/apis/v1`;
  const newCtx = async () => {
    const c = await browser.newContext({ viewport: { width: 1360, height: 900 }, timezoneId: TZ });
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
  const [guestCtx, hostCtx, visitorCtx] = [await newCtx(), await newCtx(), await newCtx()];
  const g = await guestCtx.newPage();
  const h = await hostCtx.newPage();
  const v = await visitorCtx.newPage();
  watch(g, 'guest');
  watch(h, 'host');
  watch(v, 'visitor');
  const offset = 120 + (Date.now() % 90);
  const instant = await freeDates(INSTANT, offset, 3, 2);
  const request = await freeDates(REQUEST, offset + 3, 2, 2);
  let instantTrip = '';
  let requestTrip = '';
  let draftId = '';

  try {
    // ── 1. a visitor searches ──────────────────────────────────────────────
    await step(v, 'home: the search bar and the category rail', async () => {
      await v.goto(WEB);
      await v.getByRole('heading', { name: /feels like yours/i }).waitFor();
      await v.getByRole('region', { name: /categories/i }).getByRole('link', { name: 'Cabins' }).waitFor();
    });
    await step(v, 'search: dates and a party narrow the homes, the map shows them', async () => {
      await v.goto(`${WEB}/s?checkIn=${instant.checkIn}&checkOut=${instant.checkOut}&adults=2&guests=2`);
      await v.getByText(/\d+ homes/).first().waitFor();
      await v.locator('[data-el=map] [data-part=pin], [data-el=map] [data-part=cluster]').first().waitFor({ timeout: 20000 });
    });
    await step(v, 'filters: Instant Book only, with a live count', async () => {
      await v.getByRole('button', { name: /^filters/i }).click();
      const dlg = v.getByRole('dialog');
      await dlg.waitFor();
      await dlg.getByRole('switch', { name: /instant book/i }).click();
      await dlg.getByRole('button', { name: /^show \d+/i }).click();
      await v.waitForURL((u: URL) => u.searchParams.get('instantBook') === 'true', { timeout: 15000 });
    });
    await step(v, 'a home keeps the dates and the party, and prices the stay', async () => {
      await v.goto(`${WEB}/rooms/${INSTANT}?checkIn=${instant.checkIn}&checkOut=${instant.checkOut}&adults=2`);
      await v.getByRole('heading', { name: /casa selva/i }).waitFor();
      await v.getByText(/× 3 nights|x 3 nights/i).first().waitFor({ timeout: 15000 });
      await v.getByText('2 guests').first().waitFor();
    });
    await step(v, 'all reviews: a guest favourite\'s reviews run to pages, each review once', async () => {
      await v.goto(`${WEB}/rooms/sunlit-alfama-loft`);
      const more = v.getByRole('link', { name: /^show all \d+ reviews$/i });
      const total = Number(((await more.innerText()).match(/\d+/) ?? ['0'])[0]);
      await more.click();
      await v.waitForURL((u: URL) => u.pathname === '/rooms/sunlit-alfama-loft/reviews', { timeout: 15000 });
      await v.getByRole('heading', { name: `${total} reviews` }).waitFor();
      const seen = new Set<string>();
      for (let page = 1; page <= Math.ceil(total / 10); page++) {
        if (page > 1) await v.goto(`${WEB}/rooms/sunlit-alfama-loft/reviews?page=${page}`);
        const cards = v.locator('main article');
        await cards.first().waitFor();
        for (const text of await cards.allInnerTexts()) seen.add(text);
      }
      if (seen.size !== total) throw new Error(`${seen.size} distinct reviews on the pages, ${total} expected`);
    });
    await step(v, 'the photo tour page: its viewer gives focus back', async () => {
      await v.goto(`${WEB}/rooms/sunlit-alfama-loft`);
      await v.getByRole('link', { name: /^show all \d+ photos$/i }).click();
      await v.waitForURL((u: URL) => u.pathname === '/rooms/sunlit-alfama-loft/photos', { timeout: 15000 });
      await v.getByRole('heading', { name: 'Photo tour' }).waitFor();
      const photo = v.locator('[data-el=gallery] section button').first();
      await photo.focus();
      await v.keyboard.press('Enter');
      const viewer = v.locator('[data-el=gallery][data-part=viewer]');
      await viewer.waitFor();
      await v.keyboard.press('ArrowRight');
      await v.keyboard.press('Escape');
      await viewer.waitFor({ state: 'detached' });
      await v.waitForFunction(() => document.activeElement?.closest('[data-el=gallery] section') !== null, null, { timeout: 5000 });
    });

    // ── 2. a guest joins, saves and books ──────────────────────────────────
    await step(g, 'join: a guest account', async () => {
      await g.goto(`${WEB}/join`);
      await g.getByLabel('First name').fill(NORA.first);
      await g.getByLabel('Last name').fill(NORA.last);
      await g.getByLabel('Email').fill(NORA.email);
      await g.getByLabel('Password').fill(NORA.password);
      await g.getByRole('button', { name: /create account/i }).click();
      await g.waitForURL((u: URL) => u.pathname.startsWith('/trips'), { timeout: 20000 });
    });
    await step(g, 'wishlist: the heart saves a home, and the wishlist shows it', async () => {
      await g.goto(`${WEB}/rooms/${REQUEST}`);
      const save = g.getByRole('button', { name: /^save$/i }).first();
      const saved = g.waitForResponse((r: any) => r.url().includes('/haven/wishlist-items') && r.request().method() === 'POST', { timeout: 10000 });
      await save.click();
      if ((await saved).status() !== 201) throw new Error(`saving answered ${(await saved).status()}`);
      await g.getByRole('button', { name: /^saved$/i }).first().waitFor({ timeout: 10000 });
      await g.goto(`${WEB}/trips/wishlists`);
      await g.getByText(/spruce ridge cabin/i).first().waitFor();
    });
    await step(g, 'Instant Book: confirm and pay from the booking card', async () => {
      await g.goto(`${WEB}/rooms/${INSTANT}?checkIn=${instant.checkIn}&checkOut=${instant.checkOut}&adults=2`);
      await g.getByText(/× 3 nights|x 3 nights/i).first().waitFor({ timeout: 15000 });
      await g.locator('aside').getByRole('button', { name: /^reserve$/i }).click();
      await g.waitForURL((u: URL) => u.pathname === `/trips/book/${INSTANT}`, { timeout: 15000 });
      await card(g);
      await g.getByRole('button', { name: /confirm and pay/i }).click();
      await g.waitForURL((u: URL) => /^\/trips\/(?!book)[^/]+$/.test(u.pathname), { timeout: 20000 });
      await g.getByText(/^confirmed · HV-/i).waitFor();
      instantTrip = new URL(g.url()).pathname;
    });
    await step(g, 'Request to Book: the host has 24 hours, and the trip says so', async () => {
      await g.goto(`${WEB}/rooms/${REQUEST}?checkIn=${request.checkIn}&checkOut=${request.checkOut}&adults=2`);
      await g.locator('aside').getByRole('button', { name: /request to book/i }).click();
      await g.waitForURL((u: URL) => u.pathname === `/trips/book/${REQUEST}`, { timeout: 15000 });
      await card(g);
      await g.getByRole('textbox', { name: /message/i }).or(g.getByPlaceholder(/two adults visiting/i)).first().fill('Hi Owen! Two of us, here for the trails.');
      await g.getByRole('button', { name: /request to book/i }).last().click();
      await g.waitForURL((u: URL) => /^\/trips\/(?!book)[^/]+$/.test(u.pathname), { timeout: 20000 });
      await g.getByText(/^waiting for the host · HV-/i).waitFor();
      await g.getByText(/expires in/i).waitFor();
      requestTrip = new URL(g.url()).pathname;
    });

    // ── 3. the host answers ────────────────────────────────────────────────
    await step(h, 'host Today: the request with its countdown; Accept', async () => {
      await h.goto(`${WEB}/sign-in`);
      await h.getByLabel('Email').fill(OWEN.email);
      await h.getByLabel('Password').fill(OWEN.password);
      await h.getByRole('button', { name: /^continue$/i }).click();
      await h.waitForURL((u: URL) => u.pathname.startsWith('/hosting'), { timeout: 20000 });
      const card = h.locator('div', { hasText: `${NORA.first} ${NORA.last} wants to stay` }).filter({ has: h.getByRole('button', { name: /^accept$/i }) }).last();
      await card.waitFor({ timeout: 15000 });
      await card.getByRole('button', { name: /^accept$/i }).click();
      await h.getByText(/request accepted/i).first().waitFor({ timeout: 10000 });
    });
    await step(g, 'the guest’s trip is confirmed', async () => {
      await g.goto(`${WEB}${requestTrip}`);
      await g.getByText(/^confirmed · HV-/i).waitFor({ timeout: 15000 });
    });

    // ── 4. the thread ──────────────────────────────────────────────────────
    await step(g, 'the guest writes in the thread', async () => {
      await g.getByRole('link', { name: /message your host/i }).click();
      await g.waitForURL((u: URL) => u.pathname.startsWith('/trips/messages/'), { timeout: 15000 });
      await g.getByPlaceholder(/write a message/i).fill('Is the sauna wood-fired?');
      await g.getByRole('button', { name: /^send$/i }).click();
      await g.getByText('Is the sauna wood-fired?').first().waitFor();
    });
    await step(h, 'the host answers with a quick reply', async () => {
      await h.goto(`${WEB}/hosting/inbox`);
      await h.getByRole('link', { name: new RegExp(`${NORA.first} ${NORA.last}`) }).first().click();
      await h.getByText('Is the sauna wood-fired?').first().waitFor({ timeout: 15000 });
      await h.getByRole('group', { name: /quick replies/i }).getByRole('button', { name: /^sauna$/i }).click();
      const box = h.getByPlaceholder(/write a message/i);
      await h.waitForFunction(() => (document.querySelector('textarea') as HTMLTextAreaElement | null)?.value.includes('sauna'), null, { timeout: 5000 });
      await h.getByRole('button', { name: /^send$/i }).click();
      await h.getByText(/takes about 40 minutes to heat/i).first().waitFor();
      await box.waitFor();
    });
    await step(g, 'the guest sees the answer', async () => {
      await g.reload();
      await g.getByText(/takes about 40 minutes to heat/i).first().waitFor({ timeout: 20000 });
    });

    // ── 5. the host drafts a listing through the wizard ───────────────────
    await step(h, 'wizard · about your place', async () => {
      await h.goto(`${WEB}/hosting/listings/new`);
      await h.getByRole('heading', { name: /best describes your place/i }).waitFor();
      await h.getByRole('radio', { name: 'Cabin', exact: true }).click();
      await h.getByRole('radio', { name: /an entire place/i }).click();
      await h.getByRole('radio', { name: 'Banff', exact: true }).click();
      await h.getByRole('radio', { name: 'Cabins', exact: true }).click();
      await h.getByRole('button', { name: /^next$/i }).click();
    });
    await step(h, 'wizard · the pin on the map, moved with the keyboard', async () => {
      await h.getByRole('heading', { name: /where's your place located/i }).waitFor();
      const map = h.getByRole('region', { name: /put the pin on the spot/i });
      await map.waitFor();
      await map.focus();
      for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await h.keyboard.press(key);
      await h.waitForTimeout(400);
      await h.getByRole('button', { name: /^next$/i }).click();
    });
    await step(h, 'wizard · the basics, with counters', async () => {
      await h.getByRole('heading', { name: /share some basics/i }).waitFor();
      await h.getByRole('button', { name: 'More: Guests' }).click();
      await h.getByRole('button', { name: 'More: Beds' }).click();
      await h.getByRole('button', { name: /^next$/i }).click();
    });
    await step(h, 'wizard · what the place offers', async () => {
      await h.getByRole('heading', { name: /what your place has to offer/i }).waitFor();
      for (const name of ['Wifi', 'Hot tub']) {
        const box = h.getByRole('checkbox', { name });
        await h.locator('label', { has: box }).click();
        if (!(await box.isChecked())) throw new Error(`${name} is not ticked`);
      }
      await h.getByRole('button', { name: /^next$/i }).click();
    });
    await step(h, 'wizard · make it stand out', async () => {
      await h.getByRole('heading', { name: /make it stand out/i }).waitFor();
      await h.getByLabel('Title').fill(`Journey cabin ${stamp}`);
      await h.getByLabel('Summary').fill('A small cabin made by the journey test');
      await h.getByLabel('Description').fill('One room, a stove and a view of the river. Made by the HAVEN journey test.');
      await h.getByLabel('Cover photo URL').fill('https://images.unsplash.com/photo-1510798831971-661eb04b3739?auto=format&fit=crop&w=1600&q=80');
      await h.getByRole('button', { name: /^next$/i }).click();
    });
    await step(h, 'wizard · price and policy, saved as a draft', async () => {
      await h.getByRole('heading', { name: /set your price/i }).waitFor();
      await h.getByLabel('Nightly price').fill('180');
      await h.getByLabel('Cleaning fee').fill('40');
      await h.getByRole('radio', { name: 'Flexible' }).click();
      await h.getByRole('button', { name: /save the draft/i }).click();
      await h.waitForURL((u: URL) => /^\/hosting\/listings\/(?!new)[^/]+$/.test(u.pathname), { timeout: 20000 });
      await h.getByRole('heading', { name: `Journey cabin ${stamp}` }).waitFor();
      draftId = new URL(h.url()).pathname.split('/').pop() ?? '';
      const d = await call(h, 'GET', `listings/${draftId}`);
      if (!d.wifi || !d.hotTub || d.pool) throw new Error(`the amenities ticked (wifi ${d.wifi}, hot tub ${d.hotTub}, pool ${d.pool})`);
      // the pin moved off the town centre, and stayed near it
      const off = Math.abs(d.latE6 - 51_178_400) + Math.abs(d.lngE6 + 115_570_800);
      if (d.city !== 'Banff' || off < 1000 || off > 200_000) throw new Error(`the pin (${d.latE6}, ${d.lngE6} in ${d.city})`);
    });

    // ── 6. a cancellation under the policy ─────────────────────────────────
    await step(g, 'the guest cancels the Instant Book stay', async () => {
      await g.goto(`${WEB}${instantTrip}`);
      await g.getByRole('button', { name: /cancel the stay/i }).click();
      const dlg = g.getByRole('alertdialog').or(g.getByRole('dialog')).first();
      await dlg.waitFor();
      await dlg.getByRole('button', { name: /cancel|confirm|yes/i }).last().click();
      await g.getByText(/^cancelled · HV-/i).waitFor({ timeout: 15000 });
    });

    // ── 7. gates and the 404 ───────────────────────────────────────────────
    await step(v, 'a visitor is sent to sign in for /trips', async () => {
      await v.goto(`${WEB}/trips`);
      await v.waitForURL((u: URL) => u.pathname === '/sign-in' && u.searchParams.get('next') === '/trips', { timeout: 15000 });
    });
    await step(g, 'a guest is kept out of hosting', async () => {
      await g.goto(`${WEB}/hosting`);
      await g.waitForURL((u: URL) => !u.pathname.startsWith('/hosting'), { timeout: 15000 });
    });
    await step(v, 'the 404 is the app’s own', async () => {
      await v.goto(`${WEB}/no-such-page`);
      await v.getByRole('heading', { name: /can't seem to find that page/i }).waitFor();
    });
  } finally {
    // leave the dev data as it was found: the request withdrawn (or the accepted stay cancelled), the draft deactivated
    const tidy = (p: any, path: string) => Promise.race([call(p, 'POST', path, {}), new Promise((r) => setTimeout(r, 10_000))]).catch(() => undefined);
    if (requestTrip) {
      const id = requestTrip.split('/').pop();
      await tidy(g, `reservations/${id}/transition/withdraw`);
      await tidy(g, `reservations/${id}/transition/cancel`);
    }
    if (draftId) await tidy(h, `listings/${draftId}/transition/deactivate`);
    // and the guest's saved homes
    await Promise.race([
      g.evaluate(async (api: string) => {
        const saved = await (await fetch(`${api}/haven/wishlist-items?limit=50`, { credentials: 'include' })).json();
        for (const w of saved.data ?? []) await fetch(`${api}/haven/wishlist-items/${w.id}`, { method: 'DELETE', credentials: 'include' });
      }, API),
      new Promise((r) => setTimeout(r, 10_000)),
    ]).catch(() => undefined);
    await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 15_000))]);
    await env.close();
  }
}

/** The test card on the confirm-and-pay page. */
async function card(p: any) {
  await p.getByPlaceholder('Card number').fill('4242 4242 4242 4242');
  await p.getByPlaceholder(/MM\s*\/\s*YY/i).fill('12/30');
  await p.getByPlaceholder('CVC').fill('123');
  await p.getByPlaceholder('Name on card').fill(`${NORA.first} ${NORA.last}`);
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

/** The HAVEN API as the page's signed-in person (Playwright's request API mis-parses cookies under bun). */
async function call(p: any, method: string, path: string, body?: unknown): Promise<any> {
  return p.evaluate(
    async ([api, m, u, b]: [string, string, string, string | null]) => {
      const res = await fetch(`${api}/haven/${u}`, { method: m, credentials: 'include', headers: b ? { 'content-type': 'application/json' } : {}, body: b ?? undefined });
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
