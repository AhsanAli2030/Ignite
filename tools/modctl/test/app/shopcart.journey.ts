/**
 * ShopCart end-to-end journey through the GENERATED web app, as people use it:
 * a new customer browses, registers mid-checkout, pays (declined, then approved),
 * staff fulfil and deliver, the customer returns the item and reviews it, support
 * approves/refunds/publishes, the catalog manager receives stock — plus access gates.
 *
 *   bun test/app/shopcart.journey.ts [--web=URL] [--api=URL] [--headed] [--throwaway]
 *
 * Screenshots (+ journey.gif when ffmpeg is installed) land in test/app/.out/shopcart/journey/. playwright-core
 * comes from EDGE_PLAYWRIGHT (outside the repo) and drives the system Chrome.
 */
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { execa } from 'execa';
import { join } from 'node:path';
import { CHROME, PLAYWRIGHT } from '../edge/lib/env';
import { journeyEnv } from './journey-env';

const args = process.argv.slice(2);
const flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const WEB = flag('web') ?? 'http://localhost:3300';
const API_ORIGIN = flag('api') ?? 'http://localhost:3301';
let API = `${API_ORIGIN}/apis/v1`;
const OUT = join(import.meta.dir, '.out', 'shopcart', 'journey');
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const STAFF = {
  fulfillment: { email: 'fulfillment@shopcart.dev', password: 'fulfill123' },
  support: { email: 'support@shopcart.dev', password: 'support123' },
  catalog: { email: 'catalog@shopcart.dev', password: 'catalog123' },
};
const stamp = Date.now().toString(36);
const CUSTOMER = { first: 'Dana', last: 'Reyes', email: `dana.${stamp}@example.com`, password: 'customer123' };
const PRODUCT = { query: 'Aria', name: 'Aria Wireless Earbuds', slug: 'aria-wireless-earbuds' };

let n = 0;
const problems: string[] = [];
const results: { name: string; ok: boolean; ms: number }[] = [];

async function main() {
  const { chromium } = await import(PLAYWRIGHT);
  const browser = await chromium.launch({ executablePath: CHROME, headless: !args.includes('--headed') });
  const env = await journeyEnv('shopcart', API_ORIGIN);
  // calls this process makes itself go to the proof API under --throwaway
  API = `${env.direct}/apis/v1`;
  const newCtx = async () => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: 'America/New_York' });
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

  const cust = await newCtx();
  const c = await cust.newPage();
  watch(c, 'customer');
  let orderId = '';
  let orderNumber = '';

  try {
    // ── 1. browse anonymously ───────────────────────────────────────────────
    await step(c, 'storefront home', async () => {
      await c.goto(`${WEB}/`);
      await c.getByRole('heading').first().waitFor();
    });
    await step(c, 'search from the header', async () => {
      const box = c.getByPlaceholder(/search/i).first();
      await box.fill(PRODUCT.query);
      await box.press('Enter');
      await c.waitForURL(/\/products\?.*q=/);
      await c.getByText(PRODUCT.name).first().waitFor();
    });
    await step(c, 'open the product', async () => {
      await c.getByText(PRODUCT.name).first().click();
      await c.waitForURL(new RegExp(`/p/${PRODUCT.slug}`));
      await c.getByRole('button', { name: /add to cart/i }).waitFor();
    });
    await step(c, 'add to cart', async () => {
      await c.getByRole('button', { name: /add to cart/i }).click();
      await c.getByText(/added 1 × .* to your cart/i).first().waitFor({ timeout: 5000 });
    });
    await step(c, 'cart asks a guest to sign in', async () => {
      await c.goto(`${WEB}/cart`);
      await c.getByText(PRODUCT.name).first().waitFor();
      await c.getByRole('link', { name: /sign in to check out/i }).or(c.getByRole('button', { name: /sign in to check out/i })).first().click();
      await c.waitForURL(/\/login/);
    });

    // ── 2. register mid-checkout, come back to checkout ────────────────────
    await step(c, 'register a new account', async () => {
      await c.getByRole('link', { name: /^create an account$/i }).click();
      await c.waitForURL(/\/register/);
      await c.getByLabel(/first name/i).fill(CUSTOMER.first);
      await c.getByLabel(/last name/i).fill(CUSTOMER.last);
      // anchored both ends: the marketing opt-in is labelled "Email me offers and news"
      await c.getByLabel(/^email\s*\*?$/i).fill(CUSTOMER.email);
      await c.getByLabel(/^password/i).fill(CUSTOMER.password);
      await c.getByRole('button', { name: /create (an |your )?account/i }).click();
      await c.waitForURL(/\/checkout/, { timeout: 15000 });
    });

    // ── 3. checkout wizard ──────────────────────────────────────────────────
    await step(c, 'add a delivery address', async () => {
      await c.getByRole('button', { name: /add a new address/i }).click();
      await c.getByLabel(/recipient/i).fill(`${CUSTOMER.first} ${CUSTOMER.last}`);
      await c.getByLabel(/line ?1/i).fill('742 Evergreen Terrace');
      await c.getByLabel(/^city/i).fill('Springfield');
      await c.getByLabel(/post ?code/i).fill('97403');
      await c.getByLabel(/^country/i).fill('US');
      await c.getByRole('button', { name: /save address/i }).click();
      await c.getByText('742 Evergreen Terrace').first().waitFor();
      await c.getByRole('button', { name: /^continue$/i }).click();
    });
    await step(c, 'choose delivery', async () => {
      await c.getByText(/delivery option/i).first().waitFor();
      await c.getByRole('button', { name: /^continue$/i }).click();
    });
    await step(c, 'choose card payment', async () => {
      await c.getByRole('button', { name: /credit or debit card/i }).click();
      await c.getByRole('button', { name: /^continue$/i }).click();
    });
    await step(c, 'coupon: invalid, then WELCOME10', async () => {
      const coupon = c.getByLabel(/coupon/i);
      await coupon.fill('NOPE');
      await c.getByRole('button', { name: /^apply$/i }).click();
      await c.getByText(/doesn.t exist/i).waitFor();
      await coupon.fill('WELCOME10');
      await c.getByRole('button', { name: /^apply$/i }).click();
      await c.getByText(/coupon WELCOME10 applied/i).waitFor();
      await c.getByText(/discount \(WELCOME10\)/i).waitFor();
      await c.getByLabel(/delivery instructions/i).fill('Leave it with the neighbour if nobody is home.');
    });
    await step(c, 'place the order', async () => {
      await c.getByRole('button', { name: /place order/i }).click();
      await c.getByText(/order SC-\d+ placed/i).waitFor({ timeout: 15000 });
      orderNumber = (await c.getByText(/order SC-\d+ placed/i).innerText()).match(/SC-\d+/)![0];
    });
    await step(c, 'card declined', async () => {
      await fillCard(c, '4000 0000 0000 0002');
      await c.getByRole('button', { name: /^pay \$/i }).click();
      await c.getByText(/declined/i).first().waitFor();
    });
    await step(c, 'card approved → thank-you page', async () => {
      await fillCard(c, '4242 4242 4242 4242');
      await c.getByRole('button', { name: /^pay \$/i }).click();
      await c.waitForURL(/\/checkout\/thank-you\//, { timeout: 15000 });
      orderId = c.url().split('/').pop()!.split('?')[0];
      await c.getByText(orderNumber).first().waitFor();
    });
    await step(c, 'my order shows Paid + timeline', async () => {
      await c.goto(`${WEB}/account/orders/${orderId}`);
      await c.getByText(orderNumber).first().waitFor();
      await c.getByText(/payment received|paid/i).first().waitFor();
    });
    await step(c, 'notification bell has unread items', async () => {
      await c.goto(`${WEB}/account/notifications`);
      await c.getByText(orderNumber).first().waitFor();
    });

    // ── 4. fulfilment (staff) ───────────────────────────────────────────────
    const ful = await newCtx();
    const f = await ful.newPage();
    watch(f, 'fulfillment');
    await step(f, 'staff sign-in lands in the back office', async () => {
      await signIn(f, STAFF.fulfillment);
      await f.waitForURL(/\/admin/);
    });
    await step(f, 'start processing from the order page', async () => {
      await f.goto(`${WEB}/admin/orders/${orderId}`);
      await f.getByText(orderNumber).first().waitFor();
      await runAction(f, /start processing/i);
      await f.getByText(/processing/i).first().waitFor();
    });
    await step(f, 'create a shipment (validated dialog)', async () => {
      await f.getByRole('button', { name: /create shipment/i }).click();
      const dlg = f.getByRole('dialog');
      await pickSelect(f, dlg, /carrier/i, /ups/i);
      await dlg.getByLabel(/tracking number/i).fill('1Z999AA10123456784');
      await dlg.getByRole('button', { name: /create shipment/i }).click();
      await dlg.waitFor({ state: 'hidden' });
      await f.getByText(/SHP-\d+/).first().waitFor();
    });
    await step(f, 'dispatch → order shipped', async () => {
      await rowAction(f, /SHP-\d+/, /dispatch/i);
      await f.reload();
      await f.getByText(/shipped/i).first().waitFor();
    });
    await step(f, 'out for delivery → delivered', async () => {
      await rowAction(f, /SHP-\d+/, /out for delivery/i);
      await rowAction(f, /SHP-\d+/, /mark delivered/i);
      await f.reload();
      await f.getByText(/delivered/i).first().waitFor();
    });

    // ── 5. customer: return + review ───────────────────────────────────────
    await step(c, 'request a return', async () => {
      await c.goto(`${WEB}/account/orders/${orderId}`);
      await c.getByRole('button', { name: /request a return/i }).click();
      const dlg = c.getByRole('dialog');
      await pickSelect(c, dlg, /reason/i, /defective|damaged/i);
      await dlg.getByLabel(/anything else/i).fill('Left earbud crackles.');
      await dlg.getByRole('button', { name: /^more: aria/i }).first().click();
      await dlg.getByRole('button', { name: /request a return/i }).click();
      await dlg.waitFor({ state: 'hidden' });
      await c.goto(`${WEB}/account/returns`);
      await c.getByText(/RMA-\d+/).first().waitFor();
    });
    await step(c, 'write a review', async () => {
      await c.goto(`${WEB}/p/${PRODUCT.slug}`);
      await c.getByRole('button', { name: /write a review/i }).click();
      const dlg = c.getByRole('dialog');
      await dlg.getByRole('button', { name: /^4 stars$/i }).click();
      await dlg.getByLabel(/^title/i).fill('Great sound, one dud');
      await dlg.getByLabel(/your review/i).fill('Sound is excellent but my left bud crackled — returning for a replacement.');
      await dlg.getByRole('button', { name: /write a review|submit/i }).last().click();
      await dlg.waitFor({ state: 'hidden' });
    });

    // ── 6. support + fulfilment close the return; support publishes the review ──
    const sup = await newCtx();
    const s = await sup.newPage();
    watch(s, 'support');
    await signIn(s, STAFF.support);
    let rmaUrl = '';
    await step(s, 'support approves the return', async () => {
      await s.goto(`${WEB}/admin/returns`);
      await s.getByText(CUSTOMER.last).first().click();
      await s.waitForURL(/\/admin\/returns\/.+/);
      rmaUrl = s.url();
      await runAction(s, /^approve$/i);
      await s.getByText(/approved/i).first().waitFor();
    });
    await step(f, 'fulfilment receives it (restock)', async () => {
      await f.goto(rmaUrl);
      await runAction(f, /mark received/i, async (dlg) => {
        const box = dlg.getByRole('checkbox').first();
        if (await box.count()) await box.check();
      });
      await f.getByText(/received/i).first().waitFor();
    });
    await step(s, 'support issues the refund → order returned', async () => {
      await s.goto(rmaUrl);
      await runAction(s, /issue refund/i);
      await s.getByText(/refunded/i).first().waitFor();
      await s.goto(`${WEB}/admin/orders/${orderId}`);
      await s.getByText(/returned/i).first().waitFor();
    });
    await step(s, 'support publishes the review', async () => {
      await s.goto(`${WEB}/admin/reviews`);
      await s.getByText('Great sound, one dud').first().waitFor();
      await rowAction(s, 'Great sound, one dud', /^publish$/i);
    });
    await step(c, 'customer sees the refund and the published review', async () => {
      await c.goto(`${WEB}/account/returns`);
      await c.getByText(/refunded/i).first().waitFor();
      await c.goto(`${WEB}/p/${PRODUCT.slug}`);
      await c.getByText('Great sound, one dud').first().waitFor();
    });

    // ── 7. catalog manager receives stock ──────────────────────────────────
    const cat = await newCtx();
    const k = await cat.newPage();
    watch(k, 'catalog');
    await signIn(k, STAFF.catalog);
    await step(k, 'receive stock on a variant', async () => {
      await k.goto(`${WEB}/admin/inventory`);
      await k.getByPlaceholder(/search/i).first().fill('AUD-ARIA-BLK');
      await k.getByRole('row').filter({ hasText: 'AUD-ARIA-BLK' }).first().getByText('AUD-ARIA-BLK').click();
      await k.waitForURL(/\/admin\/inventory\/.+/);
      const id = k.url().split('/').pop()!;
      const before = await stockOf(k, id);
      const panel = k.locator('section').filter({ has: k.getByRole('heading', { name: /^receive stock$/i }) });
      await panel.getByLabel(/quantity received/i).fill('12');
      await panel.getByLabel(/reference/i).fill(`PO-${stamp}`);
      await panel.getByRole('button', { name: /^receive$/i }).click();
      await k.getByText(`PO-${stamp}`).first().waitFor(); // the new ledger row
      const after = await stockOf(k, id);
      if (after !== before + 12) throw new Error(`stock ${before} → ${after}, expected +12`);
    });

    // ── 8. gates ────────────────────────────────────────────────────────────
    await step(c, 'a customer is kept out of the back office', async () => {
      await c.goto(`${WEB}/admin`);
      await c.waitForURL((u: URL) => !u.pathname.startsWith('/admin'), { timeout: 10000 });
    });
    const anon = await newCtx();
    const a = await anon.newPage();
    await step(a, 'a guest is sent to sign in for /account', async () => {
      await a.goto(`${WEB}/account/orders`);
      await a.waitForURL(/\/login/, { timeout: 10000 });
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
    await p.waitForTimeout(250);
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

async function signIn(p: any, who: { email: string; password: string }) {
  await p.goto(`${WEB}/login`);
  await p.getByLabel(/^email\s*\*?$/i).fill(who.email);
  await p.getByLabel(/^password/i).fill(who.password);
  await p.getByRole('button', { name: /^sign in$/i }).click();
  await p.waitForURL((u: URL) => !u.pathname.startsWith('/login'), { timeout: 15000 });
}

async function fillCard(p: any, number: string) {
  await p.getByLabel(/name on card/i).fill(`${CUSTOMER.first} ${CUSTOMER.last}`);
  await p.getByLabel(/card number/i).fill(number);
  await p.getByLabel(/expiry/i).fill('12/30');
  await p.getByLabel(/cvc/i).fill('123');
}

/** Click a workflow/procedure button on the page, fill its dialog, submit. */
async function runAction(p: any, name: RegExp, fill?: (dlg: any) => Promise<void>) {
  await p.getByRole('button', { name }).first().click();
  const dlg = p.getByRole('dialog');
  if (await dlg.isVisible().catch(() => false)) {
    if (fill) await fill(dlg);
    const note = dlg.getByLabel(/note|reason/i);
    if ((await note.count()) && (await note.first().isEditable())) await note.first().fill('Checked by the journey test.');
    await dlg.getByRole('button', { name }).last().click();
    await dlg.waitFor({ state: 'hidden', timeout: 10000 });
  }
  await p.waitForTimeout(400);
}

/** Open the "Actions" menu of the table row containing `rowText`, pick an item, confirm. */
async function rowAction(p: any, rowText: string | RegExp, item: RegExp) {
  const row = p.getByRole('row').filter({ hasText: rowText }).first();
  await row.waitFor();
  const inline = row.getByRole('button', { name: item });
  if (await inline.count()) await inline.first().click();
  else {
    await row.getByRole('button', { name: /actions/i }).click();
    await p.getByRole('menuitem', { name: item }).click();
  }
  const dlg = p.getByRole('dialog');
  if (await dlg.isVisible().catch(() => false)) {
    await dlg.getByRole('button', { name: item }).last().click();
    await dlg.waitFor({ state: 'hidden', timeout: 10000 });
  }
  await p.waitForTimeout(500);
}

async function pickSelect(p: any, scope: any, label: RegExp, option: RegExp) {
  const combo = scope.getByRole('combobox', { name: label }).first();
  await combo.waitFor({ timeout: 5000 });
  await combo.click();
  await p.getByRole('option', { name: option }).first().click();
}

async function stockOf(p: any, variantId: string): Promise<number> {
  return p.evaluate(
    async ([api, id]: [string, string]) => (await (await fetch(`${api}/shopcart/product-variants/${id}`, { credentials: 'include' })).json()).stockOnHand,
    [API, variantId],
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
