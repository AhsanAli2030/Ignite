/**
 * The design matrix: the element gallery (specs/elements) regenerated in every app's design — ShopCart, NORDE,
 * VOLT, EMBER, AFTERGLOW, FOUNDRY, Fluff, ATLAS, HAVEN and its own — with every page photographed at desktop size
 * (and the inputs, display and place pages at phone size). The proof that one element serves every look: each page
 * must load without console errors, without sideways scrolling, with its elements on it and no NaN/undefined text.
 *
 *   bun test/app/elements.matrix.ts [--only=volt,atlas] [--web=URL] [--api=URL]
 *
 * Needs the gallery running (`bun --cwd gen-projects/elements dev`: web :4400, API :4401). Writes
 * test/app/.out/elements/matrix/<design>/<page>.png, index.html (the contact sheet) and contact-sheet.png, then
 * regenerates the gallery in its own design again. playwright-core comes from EDGE_PLAYWRIGHT.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execa } from 'execa';
import { CHROME, PLAYWRIGHT } from '../edge/lib/env';

const args = process.argv.slice(2);
const flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const WEB = flag('web') ?? 'http://localhost:4400';
const API = `${flag('api') ?? 'http://localhost:4401'}/apis/v1`;
const REPO = join(import.meta.dir, '..', '..', '..', '..');
const OUT = join(import.meta.dir, '.out', 'elements', 'matrix');
const ALL = ['elements', 'shopcart', 'norde', 'volt', 'ember', 'afterglow', 'foundry', 'fluff', 'atlas', 'haven'];
const DESIGNS = flag('only') ? ALL.filter((d) => flag('only')!.split(',').includes(d)) : ALL;
const MEMBER = { email: 'ava@elements.dev', password: 'member1234' };
const STUDIO = { email: 'studio@elements.dev', password: 'studio1234' };
const PHONE = new Set(['inputs', 'display', 'place', 'chrome', 'forms']);

interface Shot {
  id: string;
  path: string;
  as?: typeof MEMBER;
}
interface Finding {
  design: string;
  page: string;
  what: string;
}

const findings: Finding[] = [];
const done: { design: string; page: string; phone: boolean }[] = [];

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const { chromium } = await import(PLAYWRIGHT);
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  try {
    const place = ((await (await fetch(`${API}/elements/shop/places?limit=1`)).json()).data?.[0]?.slug as string) ?? 'ridge-cabin';
    const desktop = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const member = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    const studio = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    const studioPhone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const threadId = await signIn(member, MEMBER).then(async (p) => {
      const r = await p.evaluate(async (u: string) => (await fetch(u, { credentials: 'include' })).json(), `${API}/elements/threads?limit=1`);
      return (r.data?.[0]?.id as string) ?? '';
    });
    await signIn(studio, STUDIO);
    await signIn(studioPhone, STUDIO);
    const shots: Shot[] = [
      { id: 'home', path: '/' },
      { id: 'display', path: '/display' },
      { id: 'navigation', path: '/navigation' },
      { id: 'chrome', path: '/chrome' },
      { id: 'inputs', path: '/inputs' },
      { id: 'places', path: '/places' },
      { id: 'place', path: `/places/${place}` },
      { id: 'trips', path: '/me', as: MEMBER },
      ...(threadId ? [{ id: 'thread', path: `/me/messages/${threadId}`, as: MEMBER }] : []),
      { id: 'studio', path: '/studio', as: STUDIO },
      { id: 'charts', path: '/studio/charts', as: STUDIO },
      { id: 'kinds', path: '/studio/kinds', as: STUDIO },
      { id: 'gear', path: '/studio/kinds/softbox-kit', as: STUDIO },
      { id: 'forms', path: '/studio/forms', as: STUDIO },
    ];
    for (const design of DESIGNS) {
      const t0 = Date.now();
      await gen(design === 'elements' ? [] : [`--design-from=${design}`]);
      mkdirSync(join(OUT, design), { recursive: true });
      for (const s of shots) {
        const ctx = s.as === MEMBER ? member : s.as === STUDIO ? studio : desktop;
        await shoot(ctx, design, s, false);
        if (PHONE.has(s.id)) await shoot(s.as === STUDIO ? studioPhone : phone, design, s, true);
      }
      console.log(`  ${findings.some((f) => f.design === design) ? '✗' : '✓'} ${design.padEnd(10)} ${shots.length} pages (+${PHONE.size} at phone size) in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    writeFileSync(join(OUT, 'index.html'), contactSheet(shots));
    const sheet = await desktop.newPage();
    await sheet.goto(`file://${join(OUT, 'index.html')}`);
    await sheet.waitForFunction(() => Array.from(document.images).every((i) => i.complete), null, { timeout: 30_000 }).catch(() => undefined);
    await sheet.screenshot({ path: join(OUT, 'contact-sheet.png'), fullPage: true });
  } finally {
    await browser.close();
    // the gallery in its own design again, whatever happened
    if (DESIGNS.some((d) => d !== 'elements')) await gen([]).catch((err) => console.log(`  ! could not restore the gallery's design: ${(err as Error).message}`));
  }
}

async function gen(extra: string[]) {
  // a design is web files only: the gallery's database is never pushed or re-seeded here
  await execa('bun', ['tools/modctl/src/cli.ts', 'app:gen', 'elements', '--no-db', ...extra], { cwd: REPO });
  // the dev server picks the new files up on the next request; the API restarts if its files changed
  await new Promise((r) => setTimeout(r, 2500));
  for (let i = 0; i < 120; i++) {
    if (await fetch(`${API}/health`).then((x) => x.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('the gallery API did not come back after regenerating');
}

async function signIn(ctx: any, who: typeof MEMBER) {
  const p = await ctx.newPage();
  await p.goto(`${WEB}/sign-in`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const status = await p.evaluate(
    async ([u, b]: [string, unknown]) => (await fetch(u, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).status,
    [`${API}/auth/login`, who],
  );
  if (status >= 300) throw new Error(`sign-in as ${who.email}: ${status}`);
  return p;
}

async function shoot(ctx: any, design: string, s: Shot, phone: boolean) {
  const p = await ctx.newPage();
  const errors: string[] = [];
  p.on('pageerror', (e: Error) => errors.push(`exception ${e.message.slice(0, 160)}`));
  p.on('console', (m: any) => {
    if (m.type() === 'error' && !/Failed to load resource|401/.test(m.text())) errors.push(`console ${m.text().slice(0, 160)}`);
  });
  const page = `${s.id}${phone ? ' (phone)' : ''}`;
  try {
    await p.goto(`${WEB}${s.path}`, { waitUntil: 'networkidle', timeout: 90_000 }).catch(() => undefined);
    await p.waitForTimeout(800);
    // lazy images and map tiles below the fold load only once scrolled to, so walk the page first
    await p.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += Math.round(window.innerHeight * 0.8)) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 120));
      }
      window.scrollTo(0, 0);
    });
    await p.waitForFunction(() => Array.from(document.images).every((i) => i.complete), null, { timeout: 10_000 }).catch(() => undefined);
    const check = await p.evaluate(() => ({
      wide: document.documentElement.scrollWidth - window.innerWidth,
      elements: document.querySelectorAll('[data-el]').length,
      bad: (document.body.innerText.match(/\bNaN\b|\bundefined\b|Invalid Date|\[object Object\]/g) ?? []).slice(0, 3),
    }));
    if (check.wide > 1) findings.push({ design, page, what: `scrolls sideways by ${check.wide}px` });
    if (!check.elements) findings.push({ design, page, what: 'no elements rendered' });
    if (check.bad.length) findings.push({ design, page, what: `shows ${check.bad.join(', ')}` });
    for (const e of [...new Set(errors)]) findings.push({ design, page, what: e });
    await p.screenshot({ path: join(OUT, design, `${s.id}${phone ? '-phone' : ''}.png`), fullPage: true });
    done.push({ design, page: s.id, phone });
  } finally {
    await p.close();
  }
}

function contactSheet(shots: Shot[]): string {
  const cols = shots.flatMap((s) => [{ id: s.id, phone: false }, ...(PHONE.has(s.id) ? [{ id: s.id, phone: true }] : [])]);
  const cell = (design: string, c: { id: string; phone: boolean }) => {
    const ok = done.some((d) => d.design === design && d.page === c.id && d.phone === c.phone);
    const bad = findings.some((f) => f.design === design && f.page === `${c.id}${c.phone ? ' (phone)' : ''}`);
    return `<td class="${bad ? 'bad' : ''}">${ok ? `<a href="${design}/${c.id}${c.phone ? '-phone' : ''}.png"><img loading="eager" src="${design}/${c.id}${c.phone ? '-phone' : ''}.png" class="${c.phone ? 'phone' : ''}"></a>` : '—'}</td>`;
  };
  return `<!doctype html><meta charset="utf-8"><title>Element matrix</title>
<style>
body{font:13px system-ui,sans-serif;margin:24px;background:#f4f4f5;color:#18181b}
h1{font-size:20px;margin:0 0 4px}p{margin:0 0 16px;color:#52525b}
table{border-collapse:separate;border-spacing:8px}th{font-weight:600;text-align:left;white-space:nowrap}
td{background:#fff;border-radius:8px;padding:4px;vertical-align:top;box-shadow:0 1px 2px rgb(0 0 0/.08)}td.bad{outline:3px solid #dc2626}
img{display:block;width:220px;height:300px;object-fit:cover;object-position:top;border-radius:4px}img.phone{width:110px}
</style>
<h1>Every element, every design</h1>
<p>${DESIGNS.length} designs × ${cols.length} views. Red outline: a finding (see the run's output).</p>
<table><tr><th></th>${cols.map((c) => `<th>${c.id}${c.phone ? ' · phone' : ''}</th>`).join('')}</tr>
${DESIGNS.map((d) => `<tr><th>${d}</th>${cols.map((c) => cell(d, c)).join('')}</tr>`).join('\n')}
</table>`;
}

const started = Date.now();
let failed = false;
try {
  await main();
} catch (err) {
  failed = true;
  console.log(`  ✗ ${(err as Error).stack ?? err}`);
}
for (const f of findings) console.log(`  ! ${f.design.padEnd(10)} ${f.page.padEnd(18)} ${f.what}`);
console.log(`\n${failed || findings.length ? '✗' : '✓'} matrix: ${done.length} screenshots, ${findings.length} finding(s) in ${((Date.now() - started) / 1000).toFixed(0)}s`);
console.log(`  contact sheet: ${join(OUT, 'index.html')}`);
process.exit(failed || findings.length ? 1 : 0);
