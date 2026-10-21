/**
 * W12: walk a generated storefront as an anonymous shopper (catalog → product →
 * cart → guest checkout) plus its edge pages, and check what the public shop
 * exposes against the admin API. Point it at a RUNNING project with the
 * storefront module installed (seeded demo admin):
 *   bun tools/modctl/test/edge/debug/storefront.ts --web=http://localhost:3600 --api=http://localhost:3601/apis/v1 --mod=amazonstore
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CHROME, OUT, PLAYWRIGHT } from '../lib/env';

const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=') ?? d;
const WEB = arg('web', 'http://localhost:3600');
const API = arg('api', 'http://localhost:3601/apis/v1');
const MOD = arg('mod', 'amazonstore');
const shots = join(OUT, 'storefront');
mkdirSync(shots, { recursive: true });
const results: { step: string; ok: boolean; actual: string }[] = [];
const note = (step: string, ok: boolean, actual: string) => { results.push({ step, ok, actual }); console.log(`${ok ? '✓' : '✗'} ${step} → ${actual}`); };

// admin view of the same data, to compare with what the shop shows
const adminCookie = await (async () => {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@codecraft.dev', password: 'admin123' }) });
  return (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
})();
const admin = async (path: string) => (await fetch(`${API}${path}`, { headers: { cookie: adminCookie } })).json() as Promise<any>;
const products: any[] = (await admin(`/${MOD}/products?limit=200`)).data ?? [];
const variants: any[] = (await admin(`/${MOD}/product-variants?limit=200`)).data ?? [];
const shop: any[] = (await (await fetch(`${API}/${MOD}/shop/products?limit=100`)).json()).data ?? [];
const statusOf = new Map(products.map((p) => [p.id, p.status]));
const hidden = shop.filter((p) => statusOf.get(p.id) && statusOf.get(p.id) !== 'ACTIVE');
note('public catalog lists only ACTIVE products', hidden.length === 0, `${shop.length} listed; non-ACTIVE: ${[...new Set(hidden.map((p) => statusOf.get(p.id)))].map((s) => `${s} ×${hidden.filter((p) => statusOf.get(p.id) === s).length}`).join(', ') || 'none'}`);
// an archived product that has a variant in stock: can a shopper buy it?
const buyable = variants.find((v) => statusOf.get(v.productId) === 'ARCHIVED' && (v.stock ?? 1) > 0 && v.priceCents > 0);
const archived = buyable ? products.find((p) => p.id === buyable.productId) : undefined;

const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, timeout: 90_000 });
const symptoms = async (page: any) => {
  const text: string = await page.innerText('body').catch(() => '');
  return [/\bNaN\b/.test(text) && 'NaN', /Invalid Date/.test(text) && 'Invalid Date', /\[object Object\]/.test(text) && '[object Object]', /Application error|Unhandled Runtime Error/.test(text) && 'application error'].filter(Boolean) as string[];
};
try {
  const ctx = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message.slice(0, 200)));
  page.on('response', (r: any) => { if (r.status() >= 500) errors.push(`${r.status()} ${r.url().replace(API, '')}`); });

  await page.goto(`${WEB}/shop`, { waitUntil: 'networkidle', timeout: 120_000 });
  await page.waitForTimeout(1200);
  const cards = await page.locator('a[href^="/shop/p/"]').count();
  await page.screenshot({ path: join(shots, 'catalog.png'), fullPage: true });
  const s1 = await symptoms(page);
  note('catalog renders', cards > 0 && s1.length === 0, `${cards} product links${s1.length ? `; ${s1.join(', ')}` : ''}`);
  if (archived) {
    await page.goto(`${WEB}/shop/p/${encodeURIComponent(archived.slug)}`, { waitUntil: 'networkidle', timeout: 120_000 });
    await page.waitForTimeout(800);
    const add = page.getByRole('button', { name: /Add to cart/ });
    const sellable = (await add.count()) > 0 && !(await add.isDisabled());
    note('an ARCHIVED product page is not for sale', !sellable, sellable ? `"${archived.title}" (ARCHIVED) opens with "Add to cart" enabled` : 'not for sale');
  }

  await page.goto(`${WEB}/shop/p/edge-no-such-product`, { waitUntil: 'networkidle', timeout: 120_000 });
  const nf = await page.getByText('Product not found').count();
  note('unknown product slug shows "not found"', nf > 0, nf ? 'not found message' : (await page.innerText('body')).slice(0, 120));

  if (archived && buyable) {
    await page.goto(`${WEB}/shop/p/${encodeURIComponent(archived.slug)}`, { waitUntil: 'networkidle', timeout: 120_000 });
    await page.waitForTimeout(800);
    const variantBtn = page.getByRole('button', { name: new RegExp(String(buyable.variantName ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') || '.') }).first();
    if (await variantBtn.count()) await variantBtn.click().catch(() => {});
    await page.getByRole('button', { name: /Add to cart/ }).click({ timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(shots, 'archived-product.png'), fullPage: true });
    await page.goto(`${WEB}/shop/checkout`, { waitUntil: 'networkidle', timeout: 120_000 });
    const fill = async (label: string, v: string) => page.locator('label', { hasText: label }).locator('input').first().fill(v).catch(() => {});
    await fill('Name', 'Edge Shopper');
    await fill('Email', `edge.shopper.${Date.now().toString(36)}@edge.test`);
    await fill('Address', '1 Test Street');
    await fill('City', 'Testville');
    await fill('Postcode', '00000');
    await fill('Country', 'Testland');
    const postP = page.waitForResponse((r: any) => r.url().includes(`/${MOD}/shop/checkout`) && r.request().method() === 'POST', { timeout: 15_000 }).catch(() => null);
    await page.getByRole('button', { name: /Place order/ }).click({ timeout: 10_000 }).catch(() => {});
    const post = await postP;
    let body: any = null;
    try { body = await post?.json(); } catch {}
    await page.waitForTimeout(1000);
    await page.screenshot({ path: join(shots, 'checkout-archived.png'), fullPage: true });
    note('checkout refuses an ARCHIVED product', !post || post.status() >= 400, post ? `${post.status()}${body?.id ? ` order ${body.orderNumber ?? body.id} total ${body.totalCents ?? '?'}¢` : ` ${JSON.stringify(body).slice(0, 160)}`}` : 'no POST sent');
  } else note('archived product with stock to try', false, 'none found (inconclusive)');

  const fresh = await (await browser.newContext({ timezoneId: 'America/New_York' })).newPage();
  await fresh.goto(`${WEB}/shop/cart`, { waitUntil: 'networkidle', timeout: 120_000 });
  const cartText: string = await fresh.innerText('body').catch(() => '');
  note('empty cart renders', !(await symptoms(fresh)).length, cartText.match(/empty|no items|nothing/i)?.[0] ?? cartText.replace(/\s+/g, ' ').slice(0, 100));
  await fresh.goto(`${WEB}/shop/checkout`, { waitUntil: 'networkidle', timeout: 120_000 });
  const place = fresh.getByRole('button', { name: /Place order/ });
  note('checkout with an empty cart cannot place an order', !(await place.count()) || (await place.isDisabled()), (await place.count()) ? `Place order ${(await place.isDisabled()) ? 'disabled' : 'ENABLED'}` : 'no button');
  let navs = 0;
  fresh.on('framenavigated', (f: any) => { if (f === fresh.mainFrame()) navs++; });
  await fresh.goto(`${WEB}/shop/account`, { waitUntil: 'networkidle', timeout: 120_000 });
  await fresh.waitForTimeout(1500);
  note('anonymous /shop/account goes to /shop/login once', fresh.url().endsWith('/shop/login') && navs <= 3, `${fresh.url().replace(WEB, '')} after ${navs} navigations`);
  note('no page errors or 5xx during the walk', errors.length === 0, errors.slice(0, 4).join(' | ') || 'none');
} finally {
  await browser.close();
}
await Bun.write(join(shots, 'results.json'), JSON.stringify(results, null, 2));
process.exit(0);
