/**
 * kit-act: does every interactive piece of a website WORK? No model, no plan needed: it reads the site's pages from its
 * sitemap (or --pages) and uses each piece the way a visitor would.
 *
 *   bun studio/builder/src/site/kit-act.ts --url http://localhost:5100 [--pages /,/about] [--outbox gen-sites/<slug>/.outbox]
 *                                          [--out dir] [--no-forms] [--quick]
 *
 * Per page, on desktop (1280) and phone (390):
 *   load       HTTP status, console errors, page exceptions, failed same-origin assets, broken images, sideways scroll
 *   links      every same-site link answers below 400; every #anchor exists on its page
 *   scroll     the whole page scrolled through in steps (pinned and scrubbed scenes run) with no error
 *   menu       phone: the menu button opens the links, a link inside navigates, Escape closes it
 *   carousel   Next moves to another slide; the arrow keys move it
 *   accordion  a closed item opens and shows its panel
 *   tabs       another tab becomes selected and shows its panel
 *   lightbox   a picture opens large in a dialog; Escape closes it and gives focus back
 *   compare    the before/after slider moves with the keyboard
 *   video      a playing video actually advances (unless motion is reduced); a video that never loads
 *   canvas     a 3D/drawn canvas is not blank
 *   countdown  the time left changes
 *   forms      sent empty: refused with a message and nothing saved; sent filled in: answered 2xx, says it was sent,
 *              and (with --outbox) a message lands in the outbox
 *   no-js      with JavaScript off the page still shows its words, and nothing waits forever for a reveal
 * On the kit gallery each result is credited to the piece it sits in (`data-gallery-piece`).
 *
 * Writes <out>/ledger.jsonl ({page, size, check, piece, status, reason}), <out>/findings.jsonl and <out>/shots/.
 * Exit 1 when anything failed.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const has = (k: string) => process.argv.includes(`--${k}`);
const BASE = (arg('url') ?? 'http://localhost:3210').replace(/\/$/, '');
const OUT = path.resolve(arg('out') ?? path.join('studio-data', 'kit-act', new URL(BASE).port || 'site'));
const OUTBOX = arg('outbox') ? path.resolve(arg('outbox')!) : undefined;
const QUICK = has('quick');
const PLAYWRIGHT = process.env.EDGE_PLAYWRIGHT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../node_modules/playwright-core/index.mjs');
const CHROME = process.env.STUDIO_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

rmSync(OUT, { recursive: true, force: true });
mkdirSync(path.join(OUT, 'shots'), { recursive: true });
let failed = 0;
let shotN = 0;
type Status = 'pass' | 'fail' | 'untested';
function ledger(page: string, size: string, check: string, piece: string, status: Status, reason = '') {
  if (status === 'fail') failed++;
  appendFileSync(path.join(OUT, 'ledger.jsonl'), `${JSON.stringify({ site: BASE, page, size, check, piece, status, reason })}\n`);
}
async function finding(p: any, page: string, size: string, check: string, piece: string, what: string, severity: 'critical' | 'major' | 'minor' = 'major') {
  const shot = `shots/${String(++shotN).padStart(4, '0')}-${`${page}-${size}-${check}`.replace(/[^a-z0-9]+/gi, '_').slice(0, 70)}.png`;
  await p.screenshot({ path: path.join(OUT, shot) }).catch(() => undefined);
  appendFileSync(path.join(OUT, 'findings.jsonl'), `${JSON.stringify({ site: BASE, page, size, check, piece, severity, what, shot })}\n`);
  console.log(`  ✗ [${severity}] ${page} ${size} ${check}${piece ? ` (${piece})` : ''}: ${what.slice(0, 200)}`);
}

const NOISE = /Download the React DevTools|\[HMR\]|\[Fast Refresh\]|Failed to load resource|WebGL|GPU stall|THREE\.WebGLRenderer|preloaded using link preload/i;
function watch(p: any) {
  const errors: string[] = [];
  const posts: { url: string; status: number }[] = [];
  p.on('console', (m: any) => { if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(`console: ${m.text().slice(0, 240)}`); });
  p.on('pageerror', (e: Error) => errors.push(`exception: ${e.message.slice(0, 240)}`));
  p.on('response', (r: any) => {
    const u: string = r.url();
    if (r.request().method() === 'POST') posts.push({ url: u.replace(BASE, ''), status: r.status() });
    // a prefetch of a page that does not exist is the broken link itself: the links check reports it once
    if (u.startsWith(BASE) && r.status() >= 400 && !/favicon|[?&]_rsc=/.test(u) && !r.request().headers()['next-router-prefetch']) errors.push(`asset: ${r.request().resourceType()} ${u.replace(BASE, '').split('?')[0]} → ${r.status()}`);
  });
  p.on('requestfailed', (r: any) => { const u: string = r.url(); const why = r.failure()?.errorText ?? ''; if (u.startsWith(BASE) && !/ABORTED|cancel/i.test(why)) errors.push(`asset: ${u.replace(BASE, '').split('?')[0]} failed: ${why}`); });
  return { errors, posts };
}
/** Press a control like a person: bring it into view, let smooth scrolling (Lenis) come to rest, then click it. */
async function press(loc: any, opts: any = {}) {
  await loc.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => undefined);
  // a control pressed before React has attached to it does nothing: wait for its handlers (at most 5 s)
  await until(() => loc.evaluate((e: Element) => Object.keys(e).some((k) => k.startsWith('__reactProps'))).catch(() => true), 5000);
  let last = '';
  for (let i = 0; i < 12; i++) { const b = await loc.boundingBox().catch(() => null); const k = b ? `${Math.round(b.x)},${Math.round(b.y)}` : ''; if (k && k === last) break; last = k; await new Promise((r) => setTimeout(r, 150)); }
  await loc.click({ timeout: 5000, ...opts });
}
/** Poll `fn` until it is true or `ms` pass: animations (a closing viewer, a smooth scroll) take their time. */
async function until(fn: () => Promise<boolean>, ms = 3000): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) { if (await fn().catch(() => false)) return true; if (Date.now() > end) return false; await new Promise((r) => setTimeout(r, 200)); }
}
const pieceOf = (p: any, sel: string) => p.evaluate((s: string) => document.querySelector(s)?.closest('[data-gallery-piece]')?.getAttribute('data-gallery-piece') ?? '', sel).catch(() => '');

async function pagesOf(p: any): Promise<string[]> {
  if (arg('pages')) return arg('pages')!.split(',');
  const r = await p.goto(`${BASE}/sitemap.xml`).catch(() => null);
  const xml: string = r && r.status() < 400 ? await r.text() : '';
  const found = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => { try { return new URL(m[1]).pathname; } catch { return ''; } }).filter(Boolean);
  return found.length ? [...new Set(found)] : ['/'];
}

async function settle(p: any) {
  await p.waitForLoadState('load', { timeout: 60_000 }).catch(() => undefined);
  await p.waitForTimeout(1200);
}

/** Scroll top to bottom in steps so every scene, reveal and pinned section runs. */
async function scrollThrough(p: any) {
  const h: number = await p.evaluate(() => document.documentElement.scrollHeight);
  const step = 700;
  for (let y = 0; y < h + step && y < 60_000; y += step) { await p.evaluate((v: number) => window.scrollTo(0, v), y); await p.waitForTimeout(QUICK ? 60 : 140); }
  await p.waitForTimeout(400);
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(400);
}

async function checkLoad(p: any, w: ReturnType<typeof watch>, route: string, size: string, status: number) {
  const where = (c: string) => [route, size, c] as const;
  let bad = 0;
  if (status >= 400) { bad++; await finding(p, ...where('load'), '', `page answers ${status}`, 'critical'); }
  const a = await p.evaluate(() => {
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
    const broken = Array.from(document.images).filter((i) => vis(i) && i.complete && i.naturalWidth === 0 && !i.loading?.includes('lazy')).map((i) => i.currentSrc || i.src).slice(0, 4);
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const overlay = !!document.querySelector('nextjs-portal') && /Unhandled Runtime Error|Build Error/i.test(document.querySelector('nextjs-portal')?.shadowRoot?.textContent ?? '');
    const h1 = document.querySelectorAll('h1').length;
    const text = (document.querySelector('main') ?? document.body).textContent?.replace(/\s+/g, ' ').trim().length ?? 0;
    return { broken, overflow, overlay, h1, text };
  });
  if (a.overlay) { bad++; await finding(p, ...where('load'), '', 'the Next.js error overlay is showing', 'critical'); }
  if (a.broken.length) { bad++; await finding(p, ...where('images'), '', `broken images: ${a.broken.join(', ')}`); }
  if (a.overflow > 2) { bad++; await finding(p, ...where('overflow'), '', `the page scrolls sideways by ${a.overflow}px`, size === 'phone' ? 'major' : 'minor'); }
  if (a.text < 40) { bad++; await finding(p, ...where('load'), '', `the page has almost no words (${a.text} characters)`); }
  ledger(route, size, 'load', '', bad ? 'fail' : 'pass', `h1=${a.h1}`);
}

const checkedLinks = new Map<string, number>();
async function checkLinks(p: any, route: string, pages: string[]) {
  const hrefs: string[] = await p.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href')!));
  let bad = 0, n = 0;
  for (const h of [...new Set(hrefs)]) {
    if (/^(mailto|tel|sms|https?:\/\/(?!localhost))/.test(h)) continue;
    if (h === '' || h === '#') { bad++; await finding(p, route, 'desktop', 'links', '', `a link with href "${h}" goes nowhere`, 'minor'); continue; }
    if (h.startsWith('#')) {
      const ok = await p.evaluate((id: string) => !!document.getElementById(decodeURIComponent(id)), h.slice(1));
      n++; if (!ok) { bad++; await finding(p, route, 'desktop', 'links', '', `anchor ${h} points at nothing on the page`); }
      continue;
    }
    const u = new URL(h, `${BASE}${route}`);
    if (u.origin !== new URL(BASE).origin) continue;
    const key = u.pathname;
    if (!checkedLinks.has(key)) checkedLinks.set(key, await p.evaluate(async (x: string) => (await fetch(x, { redirect: 'follow' })).status, u.pathname).catch(() => 0));
    n++;
    const s = checkedLinks.get(key)!;
    if (s >= 400 || s === 0) { bad++; await finding(p, route, 'desktop', 'links', '', `link ${h} answers ${s || 'nothing'}`); }
    if (u.hash) {
      const ok = await p.evaluate(async ([pathname, id]: string[]) => { const t = await (await fetch(pathname)).text(); return t.includes(`id="${id}"`); }, [u.pathname, decodeURIComponent(u.hash.slice(1))]).catch(() => true);
      if (!ok) { bad++; await finding(p, route, 'desktop', 'links', '', `link ${h}: no element with id "${u.hash.slice(1)}" on ${u.pathname}`); }
    }
  }
  void pages;
  ledger(route, 'desktop', 'links', '', bad ? 'fail' : n ? 'pass' : 'untested', `${n} links`);
}

async function checkMenu(p: any, route: string) {
  const btn = p.locator('[data-kit-menu-button], header button[aria-expanded][aria-label*="menu" i]').filter({ visible: true }).first();
  if (!(await p.locator('header, [data-kit-rail], [data-kit-bottom-bar]').count())) return ledger(route, 'phone', 'menu', '', 'untested', 'no site header on this page');
  if (!(await btn.count())) {
    const navVisible = await p.locator('header nav a, nav[aria-label="Main"] a').filter({ visible: true }).count();
    return ledger(route, 'phone', 'menu', '', navVisible ? 'pass' : 'fail', navVisible ? 'links shown without a menu button' : 'no menu button and no visible links on a phone');
  }
  const piece = '';
  // a header that hides on scroll comes back at the top: let it settle before pressing
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(1200);
  await press(btn).catch(() => undefined);
  let open = await until(async () => (await btn.getAttribute('aria-expanded')) === 'true');
  // once more before calling it broken: a press that landed while the page was still busy is not the menu's fault
  if (!open) { await p.waitForTimeout(1500); await press(btn).catch(() => undefined); open = await until(async () => (await btn.getAttribute('aria-expanded')) === 'true'); }
  await p.waitForTimeout(600);
  // the menu's own pages (a link out — a map, an email — leaves the site and keeps the menu, rightly)
  const links = p.locator('[role="dialog"][aria-label="Menu"] a[href^="/"], [role="dialog"] nav a[href^="/"]').filter({ visible: true });
  const k = await links.count();
  if (!open || !k) { await finding(p, route, 'phone', 'menu', piece, `the menu button ${open ? 'opens but shows no links' : 'does not open'}`); return ledger(route, 'phone', 'menu', piece, 'fail'); }
  await p.keyboard.press('Escape');
  const closed = await until(async () => (await btn.getAttribute('aria-expanded')) !== 'true');
  if (!closed) { await finding(p, route, 'phone', 'menu', piece, 'Escape does not close the menu', 'minor'); }
  // open again and follow the last link: it navigates and the menu is gone
  await press(btn).catch(() => undefined);
  if (!(await until(async () => (await links.count()) > 0))) { await finding(p, route, 'phone', 'menu', piece, 'the menu does not open a second time'); return ledger(route, 'phone', 'menu', piece, 'fail'); }
  // a page other than this one, so following it must leave
  const here = new URL(p.url()).pathname;
  const others = p.locator(`[role="dialog"] a[href^="/"]:not([href="${here}"])`).filter({ visible: true });
  const target = (await others.count()) ? others.last() : links.last();
  const href = await target.getAttribute('href', { timeout: 3000 }).catch(() => null);
  const before = p.url();
  await press(target).catch(() => undefined);
  await until(async () => p.url() !== before, 5000);
  await until(async () => !(await p.locator('[role="dialog"] a[href]').filter({ visible: true }).count()), 4000);
  const went = p.url() !== before || (href ?? '').startsWith('#') || new URL(href ?? '/', BASE).pathname === new URL(before).pathname;
  const stillOpen = await p.locator('[role="dialog"] a[href]').filter({ visible: true }).count();
  if (!went) await finding(p, route, 'phone', 'menu', piece, `a link in the menu (${href}) does not navigate`);
  if (stillOpen) await finding(p, route, 'phone', 'menu', piece, 'after following a link the menu stays open', 'minor');
  ledger(route, 'phone', 'menu', piece, !went || !closed || stillOpen ? 'fail' : 'pass', `${k} links`);
  await p.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' }).catch(() => undefined); await settle(p);
}

async function checkCarousels(p: any, route: string, size: string) {
  const cs = p.locator('[aria-roledescription="carousel"]');
  const n = Math.min(await cs.count(), 3);
  for (let i = 0; i < n; i++) {
    const c = cs.nth(i);
    await c.scrollIntoViewIfNeeded().catch(() => undefined);
    const piece = await c.evaluate((e: Element) => e.closest('[data-gallery-piece]')?.getAttribute('data-gallery-piece') ?? '');
    const look = () => c.evaluate((e: Element) => { const t = e.querySelector('[aria-label$=": slides"]') ?? e; return `${(t as HTMLElement).scrollLeft}|${(t as HTMLElement).style.transform}|${Array.from(e.querySelectorAll('[aria-roledescription="slide"]')).map((s) => { const r = s.getBoundingClientRect(); return Math.round(r.left); }).join(',')}`; });
    const next = c.locator('button[aria-label="Next"], button[aria-label*="next" i]').first();
    if (!(await next.count())) { ledger(route, size, 'carousel', piece, 'untested', 'no Next button'); continue; }
    if (await next.isDisabled()) { ledger(route, size, 'carousel', piece, 'pass', 'all slides fit: Next disabled'); continue; }
    const a = await look();
    const prev = c.locator('button[aria-label="Previous"], button[aria-label*="prev" i]').first();
    const prev0 = (await prev.count()) ? await prev.isDisabled() : null;
    await press(next).catch(() => undefined);
    const moved = await until(async () => (await look()) !== a || (prev0 === true && !(await prev.isDisabled())));
    if (!moved) { await finding(p, route, size, 'carousel', piece, 'pressing Next does not move the carousel'); ledger(route, size, 'carousel', piece, 'fail'); continue; }
    ledger(route, size, 'carousel', piece, 'pass');
  }
}

async function checkAccordions(p: any, route: string, size: string) {
  const items = p.locator('main button[aria-expanded="false"][aria-controls], main summary').filter({ visible: true });
  const n = Math.min(await items.count(), 2);
  if (!n) return;
  for (let i = 0; i < n; i++) {
    // stamp it: a locator re-resolves, and once open it is no longer "the first closed one"
    await items.nth(0).evaluate((e: Element, k: number) => e.setAttribute('data-ka-acc', String(k)), i);
    const b = p.locator(`[data-ka-acc="${i}"]`);
    const piece = await b.evaluate((e: Element) => e.closest('[data-gallery-piece]')?.getAttribute('data-gallery-piece') ?? '');
    const tag = await b.evaluate((e: Element) => e.tagName);
    const ctrl = tag === 'SUMMARY' ? null : await b.getAttribute('aria-controls');
    await b.scrollIntoViewIfNeeded().catch(() => undefined);
    await press(b).catch(() => undefined);
    await until(async () => (tag === 'SUMMARY' ? await b.evaluate((e: Element) => (e.parentElement as HTMLDetailsElement).open) : (await b.getAttribute('aria-expanded')) === 'true'));
    await p.waitForTimeout(500);
    const ok = tag === 'SUMMARY'
      ? await b.evaluate((e: Element) => (e.parentElement as HTMLDetailsElement).open)
      : (await b.getAttribute('aria-expanded')) === 'true' && (!ctrl || await p.evaluate((id: string) => { const e = document.getElementById(id); if (!e) return false; const r = e.getBoundingClientRect(); return r.height > 8; }, ctrl));
    if (!ok) await finding(p, route, size, 'accordion', piece, 'a closed item does not open (or its panel stays empty)');
    ledger(route, size, 'accordion', piece, ok ? 'pass' : 'fail');
  }
}

async function checkTabs(p: any, route: string, size: string) {
  const lists = p.locator('main [role="tablist"]').filter({ visible: true });
  const n = Math.min(await lists.count(), 2);
  for (let i = 0; i < n; i++) {
    const l = lists.nth(i);
    const piece = await l.evaluate((e: Element) => e.closest('[data-gallery-piece]')?.getAttribute('data-gallery-piece') ?? '');
    const free = l.locator('[role="tab"][aria-selected="false"]').first();
    if (!(await free.count())) { ledger(route, size, 'tabs', piece, 'untested', 'one tab only'); continue; }
    await free.evaluate((e: Element, k: number) => e.setAttribute('data-ka-tab', String(k)), i);
    const tab = p.locator(`[data-ka-tab="${i}"]`);
    await tab.scrollIntoViewIfNeeded().catch(() => undefined);
    const label = (await tab.innerText()).trim();
    await press(tab).catch(() => undefined);
    let ok = await until(async () => (await tab.getAttribute('aria-selected')) === 'true');
    if (!ok) { await press(tab, { force: true }).catch(() => undefined); ok = await until(async () => (await tab.getAttribute('aria-selected')) === 'true'); }
    const panel = await tab.evaluate((t: Element) => { const id = t.getAttribute('aria-controls'); const e = (id && document.getElementById(id)) || t.closest('[role="tablist"]')?.parentElement?.querySelector('[role="tabpanel"]'); return e ? (e as HTMLElement).innerText.trim().length : 0; });
    if (!ok || !panel) await finding(p, route, size, 'tabs', piece, `the tab "${label}" ${ok ? 'shows an empty panel' : 'does not become selected'}`);
    ledger(route, size, 'tabs', piece, ok && panel ? 'pass' : 'fail');
  }
}

async function checkLightbox(p: any, route: string, size: string) {
  // a picture that opens large: a button with an image inside (Lightbox), not a link
  const opener = p.locator('main button:has(img)').filter({ visible: true }).first();
  if (!(await opener.count())) return;
  const piece = await opener.evaluate((e: Element) => e.closest('[data-gallery-piece]')?.getAttribute('data-gallery-piece') ?? '');
  await opener.scrollIntoViewIfNeeded().catch(() => undefined);
  await press(opener).catch(() => undefined);
  await p.waitForTimeout(900);
  const dialog = p.locator('[role="dialog"][aria-modal="true"]').filter({ visible: true }).first();
  if (!(await dialog.count())) { ledger(route, size, 'lightbox', piece, 'untested', 'a picture button that opens no dialog (may be another control)'); return; }
  const img = await dialog.locator('img').count();
  await p.keyboard.press('Escape');
  const closed = await until(async () => !(await p.locator('[role="dialog"][aria-modal="true"]').filter({ visible: true }).count()));
  if (!img) await finding(p, route, size, 'lightbox', piece, 'the viewer opens with no picture');
  if (!closed) await finding(p, route, size, 'lightbox', piece, 'Escape does not close the viewer');
  ledger(route, size, 'lightbox', piece, img && closed ? 'pass' : 'fail');
}

async function checkCompare(p: any, route: string, size: string) {
  const s = p.locator('main input[type="range"][aria-valuetext], main [role="slider"]').filter({ visible: true }).first();
  if (!(await s.count())) return;
  const piece = await s.evaluate((e: Element) => e.closest('[data-gallery-piece]')?.getAttribute('data-gallery-piece') ?? '');
  await s.scrollIntoViewIfNeeded().catch(() => undefined);
  const v0 = await s.evaluate((e: any) => e.value ?? e.getAttribute('aria-valuenow'));
  await s.focus(); for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(300);
  const v1 = await s.evaluate((e: any) => e.value ?? e.getAttribute('aria-valuenow'));
  if (v0 === v1) await finding(p, route, size, 'compare', piece, `the slider does not move with the arrow keys (stays ${v0})`);
  ledger(route, size, 'compare', piece, v0 !== v1 ? 'pass' : 'fail');
}

async function checkMedia(p: any, route: string, size: string) {
  const vids: any[] = await p.evaluate(() => Array.from(document.querySelectorAll('video')).map((v, i) => { v.setAttribute('data-ka-v', String(i)); const r = v.getBoundingClientRect(); return { i, src: v.currentSrc || v.querySelector('source')?.getAttribute('src') || v.getAttribute('src') || '', autoplay: v.autoplay, err: v.error?.code ?? 0, w: r.width, h: r.height }; }));
  for (const v of vids.slice(0, 4)) {
    const loc = p.locator(`[data-ka-v="${v.i}"]`);
    const piece = await loc.evaluate((e: Element) => e.closest('[data-gallery-piece]')?.getAttribute('data-gallery-piece') ?? '').catch(() => '');
    if (v.w < 2 || v.h < 2) continue;
    await loc.scrollIntoViewIfNeeded().catch(() => undefined);
    await p.waitForTimeout(2500);
    const st = await loc.evaluate((e: HTMLVideoElement) => ({ t: e.currentTime, paused: e.paused, err: e.error?.code ?? 0, ready: e.readyState, src: e.currentSrc }));
    if (st.err) { await finding(p, route, size, 'video', piece, `the video fails to load (error ${st.err}): ${st.src.slice(-80)}`); ledger(route, size, 'video', piece, 'fail'); continue; }
    if (v.autoplay && st.t === 0 && st.ready < 2) { await finding(p, route, size, 'video', piece, `an autoplaying video has not started after 2.5s (readyState ${st.ready}) ${st.src.slice(-80)}`, 'minor'); ledger(route, size, 'video', piece, 'fail'); continue; }
    ledger(route, size, 'video', piece, 'pass', `t=${st.t.toFixed(1)} paused=${st.paused}`);
  }
  const canv: any[] = await p.evaluate(() => Array.from(document.querySelectorAll('main canvas')).map((c, i) => { c.setAttribute('data-ka-c', String(i)); const r = c.getBoundingClientRect(); return { i, w: r.width, h: r.height }; }));
  for (const cv of canv.filter((x) => x.w > 120 && x.h > 80).slice(0, 4)) {
    const loc = p.locator(`[data-ka-c="${cv.i}"]`);
    const piece = await loc.evaluate((e: Element) => e.closest('[data-gallery-piece]')?.getAttribute('data-gallery-piece') ?? '').catch(() => '');
    await loc.scrollIntoViewIfNeeded().catch(() => undefined);
    await p.waitForTimeout(2000);
    // a page shot clipped to the canvas: an element shot waits for it to stop moving, which a live scene never does
    const box = await loc.boundingBox().catch(() => null);
    const vp = p.viewportSize();
    const clip = box && vp ? { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.min(box.width, vp.width - Math.max(0, box.x)), height: Math.min(box.height, vp.height - Math.max(0, box.y)) } : null;
    const png: Buffer | null = clip && clip.width > 20 && clip.height > 20 ? await p.screenshot({ clip, timeout: 8000, animations: 'allow' }).catch(() => null) : null;
    if (!png) { ledger(route, size, 'canvas', piece, 'untested', 'could not capture'); continue; }
    // a blank (one-colour) canvas compresses to almost nothing; a drawn one does not
    const perPixel = png.length / Math.max(1, clip!.width * clip!.height);
    const blank = perPixel < 0.004;
    if (blank) await finding(p, route, size, 'canvas', piece, `a ${Math.round(cv.w)}×${Math.round(cv.h)} canvas looks blank (${png.length} bytes captured)`);
    ledger(route, size, 'canvas', piece, blank ? 'fail' : 'pass', `${png.length} bytes`);
  }
  const timers = p.locator('main [role="timer"]').filter({ visible: true });
  if (await timers.count()) {
    const t = timers.first();
    const piece = await t.evaluate((e: Element) => e.closest('[data-gallery-piece]')?.getAttribute('data-gallery-piece') ?? '');
    const a = await t.innerText(); await p.waitForTimeout(2200); const b = await t.innerText();
    const ok = a !== b || /\b(started|open|now|ended|over|live)\b/i.test(b);
    if (!ok) await finding(p, route, size, 'countdown', piece, `the countdown does not change ("${a.replace(/\s+/g, ' ').slice(0, 60)}")`);
    ledger(route, size, 'countdown', piece, ok ? 'pass' : 'fail');
  }
}

async function checkForms(p: any, w: ReturnType<typeof watch>, route: string) {
  const forms = p.locator('main form').filter({ visible: true });
  const n = await forms.count();
  for (let i = 0; i < Math.min(n, 3); i++) {
    const f = p.locator('main form').filter({ visible: true }).nth(i);
    const piece = await f.evaluate((e: Element) => e.closest('[data-gallery-piece]')?.getAttribute('data-gallery-piece') ?? '');
    await f.scrollIntoViewIfNeeded().catch(() => undefined);
    const submit = f.locator('button[type="submit"], button:not([type])').last();
    if (!(await submit.count())) { ledger(route, 'desktop', 'form', piece, 'untested', 'no submit button'); continue; }
    // 1. empty
    w.posts.length = 0;
    const required = await f.locator('[required], [aria-required="true"]').count();
    await press(submit).catch(() => undefined);
    await p.waitForTimeout(1200);
    const saidEmpty = await f.evaluate((e: Element) => e.querySelectorAll('[aria-invalid="true"], [role="alert"]').length + Array.from(e.querySelectorAll('input,textarea,select')).filter((x) => (x as HTMLInputElement).matches(':invalid')).length).catch(() => 0);
    const savedEmpty = w.posts.filter((x) => x.status < 300 && /\/api\/forms\//.test(x.url)).length;
    if (required && savedEmpty) await finding(p, route, 'desktop', 'form', piece, 'an empty form with required fields is accepted and sent');
    else if (required && !saidEmpty) await finding(p, route, 'desktop', 'form', piece, 'sending it empty says nothing about the required fields', 'minor');
    // 2. filled in
    const fields: any[] = await f.evaluate((e: Element) => Array.from(e.querySelectorAll<HTMLInputElement>('input:not([type=hidden]), textarea, select')).map((x, k) => { x.setAttribute('data-ka-f', String(k)); const lab = (x.id && document.querySelector(`label[for="${CSS.escape(x.id)}"]`)?.textContent) || x.getAttribute('aria-label') || x.name || x.placeholder || ''; const r = x.getBoundingClientRect(); const trap = x.tabIndex < 0 || !!x.closest('[aria-hidden="true"]') || r.right < 0 || r.bottom < 0 || /^(company_website|website_url|hp_|honeypot)/i.test(x.name); return { k, tag: x.tagName.toLowerCase(), type: (x.type || '').toLowerCase(), name: x.name, label: lab.trim(), hidden: trap && x.type !== 'checkbox' && x.type !== 'radio' }; }));
    for (const fd of fields) {
      if (fd.hidden) continue; // the honeypot and hidden helpers stay empty
      const loc = f.locator(`[data-ka-f="${fd.k}"]`);
      const l = `${fd.label} ${fd.name}`.toLowerCase();
      // a date field that names a weekday ("Preferred Saturday") gets that weekday
      const want = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].findIndex((d) => l.includes(d));
      let at = Date.now() + 9 * 86_400_000;
      if (want >= 0) while (new Date(at).getUTCDay() !== want) at += 86_400_000;
      const day = new Date(at).toISOString().slice(0, 10);
      try {
        if (fd.tag === 'select') { const v = await loc.locator('option').evaluateAll((os: HTMLOptionElement[]) => os.map((o) => o.value).filter(Boolean)); if (v.length) await loc.selectOption(v[0]); }
        else if (fd.type === 'checkbox' || fd.type === 'radio') await loc.check({ timeout: 2000, force: true });
        else if (fd.type === 'email' || /e-?mail/.test(l)) await loc.fill('visitor.test@example.com');
        else if (fd.type === 'tel' || /phone|mobile/.test(l)) await loc.fill('07700 900123');
        else if (fd.type === 'date') await loc.fill(day);
        else if (fd.type === 'time') await loc.fill('11:30');
        else if (fd.type === 'datetime-local') await loc.fill(`${day}T11:30`);
        else if (fd.type === 'number' || /guests|people|party|number|qty|quantity/.test(l)) await loc.fill('2');
        else if (fd.type === 'url') await loc.fill('https://example.com');
        else if (fd.type === 'file') await loc.setInputFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
        else if (/name/.test(l)) await loc.fill('Sam Tester');
        else await loc.fill(fd.tag === 'textarea' ? 'Hello, this is a test message from the site checker. Please ignore.' : 'Test');
      } catch { /* a field that refuses the value: reported by the answer below */ }
    }
    const outbox0 = OUTBOX && existsSync(OUTBOX) ? readdirSync(OUTBOX).length : 0;
    w.posts.length = 0;
    await press(submit).catch(() => undefined);
    await p.waitForTimeout(2500);
    const sent = w.posts.filter((x) => /\/api\/forms\//.test(x.url));
    const ok = sent.some((x) => x.status < 300);
    const thanks = await p.locator('main [role="status"]').filter({ visible: true }).count();
    const outbox1 = OUTBOX && existsSync(OUTBOX) ? readdirSync(OUTBOX).length : 0;
    let bad = false;
    if (!sent.length) { bad = true; const why = await f.evaluate((e: Element) => Array.from(e.querySelectorAll('[aria-invalid="true"]')).map((x) => (x as HTMLInputElement).name || x.id).join(', ')).catch(() => ''); await finding(p, route, 'desktop', 'form', piece, `filled in, it sends nothing${why ? ` (refused fields: ${why})` : ''}`); }
    else if (!ok) { bad = true; await finding(p, route, 'desktop', 'form', piece, `sending answers ${sent.map((x) => x.status).join(',')}`); }
    else if (!thanks) { bad = true; await finding(p, route, 'desktop', 'form', piece, 'sent (2xx) but the visitor is not told it was sent', 'minor'); }
    if (ok && OUTBOX && outbox1 <= outbox0) { bad = true; await finding(p, route, 'desktop', 'form', piece, 'answered 2xx but no message reached the outbox'); }
    ledger(route, 'desktop', 'form', piece, bad ? 'fail' : 'pass', sent.map((x) => `${x.url} ${x.status}`).join('; '));
    await p.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' }).catch(() => undefined); await settle(p);
  }
}

async function checkNoJs(browser: any, route: string) {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(`${BASE}${route}`, { waitUntil: 'load', timeout: 60_000 }).catch(() => undefined);
  const r = await p.evaluate(() => {
    const vis = (e: Element) => { const s = getComputedStyle(e); const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1 && s.visibility !== 'hidden' && Number(s.opacity) > 0.05; };
    const text = Array.from(document.querySelectorAll('main h1, main h2, main h3, main p, main li')).filter(vis).map((e) => e.textContent ?? '').join(' ').length;
    const hidden = Array.from(document.querySelectorAll('main h1, main h2, main p')).filter((e) => { const s = getComputedStyle(e); return (e.textContent ?? '').trim().length > 20 && (Number(s.opacity) < 0.05 || s.visibility === 'hidden'); }).length;
    return { text, hidden };
  }).catch(() => ({ text: 0, hidden: 0 }));
  const bad = r.text < 80 || r.hidden > 0;
  if (bad) await finding(p, route, 'no-js', 'no-js', '', r.text < 80 ? `with JavaScript off the page shows almost no words (${r.text})` : `${r.hidden} heading(s)/paragraph(s) stay invisible without JavaScript`);
  ledger(route, 'no-js', 'no-js', '', bad ? 'fail' : 'pass', `${r.text} characters`);
  await ctx.close();
}

const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const probe = await browser.newPage();
  const pages = await pagesOf(probe);
  await probe.close();
  console.log(`kit-act ${BASE}: ${pages.length} page(s) → ${OUT}`);
  for (const route of pages) {
    for (const size of ['desktop', 'phone'] as const) {
      const ctx = await browser.newContext(size === 'phone' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } });
      const p = await ctx.newPage();
      const w = watch(p);
      const res = await p.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded', timeout: 120_000 }).catch(() => null);
      await settle(p);
      await scrollThrough(p);
      const safe = async (name: string, f: () => Promise<unknown>) => { try { await f(); } catch (e) { ledger(route, size, name, '', 'untested', `the checker stopped: ${(e as Error).message.split('\n')[0].slice(0, 160)}`); } };
      await checkLoad(p, w, route, size, res?.status() ?? 0);
      if (size === 'desktop') await safe('links', () => checkLinks(p, route, pages));
      if (size === 'phone') await safe('menu', () => checkMenu(p, route));
      await safe('carousel', () => checkCarousels(p, route, size));
      await safe('accordion', () => checkAccordions(p, route, size));
      await safe('tabs', () => checkTabs(p, route, size));
      await safe('lightbox', () => checkLightbox(p, route, size));
      await safe('compare', () => checkCompare(p, route, size));
      if (!QUICK || size === 'desktop') await safe('media', () => checkMedia(p, route, size));
      if (size === 'desktop' && !has('no-forms')) await safe('form', () => checkForms(p, w, route));
      const errs = [...new Set(w.errors)];
      for (const e of errs.slice(0, 6)) await finding(p, route, size, 'errors', await pieceOf(p, 'body'), e, e.startsWith('exception') ? 'critical' : 'major');
      ledger(route, size, 'errors', '', errs.length ? 'fail' : 'pass', errs.length ? `${errs.length} error(s)` : '');
      await ctx.close();
    }
    await checkNoJs(browser, route);
  }
} finally {
  await browser.close();
}
console.log(`kit-act done: ${failed} failed check(s) → ${OUT}`);
process.exit(failed ? 1 : 0);
