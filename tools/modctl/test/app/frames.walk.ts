/**
 * The app frames, walked in a browser on the elements gallery (:4400/:4401, `specs/elements`, areas fr*): each frame
 * draws its shape (data-frame), and someone signed in reaches three inner pages through the frame's own navigation —
 * never the account menu — on a desktop; on a phone nothing scrolls sideways and the frame's navigation is reachable.
 * Then the way in: a signed-in visit to the sign-in page goes on, and signing in from the public home never lands
 * back on it.
 *
 *   EDGE_PLAYWRIGHT=<playwright-core/index.mjs> bun test/app/frames.walk.ts
 */
import { CHROME, PLAYWRIGHT } from '../edge/lib/env';

const WEB = process.env.FRAMES_WEB ?? 'http://localhost:4400';
const API = process.env.FRAMES_API ?? 'http://localhost:4401';
const { chromium } = await import(PLAYWRIGHT);
const FRAMES = ['sidebar', 'rail', 'dual', 'topbar', 'tabs', 'dock', 'tabbar', 'launcher', 'drawer', 'column'] as const;
const STOPS = [
  { label: 'Queue', path: 'queue', section: 'Work' },
  { label: 'People', path: 'people', section: 'People' },
  { label: 'Settings', path: 'settings', section: 'Admin' },
];

type Page = any;
const failures: string[] = [];
const until = async (what: () => Promise<boolean>, ms = 15_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await what().catch(() => false)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
};

async function signIn(p: Page, email: string, password: string) {
  await p.goto(`${WEB}/sign-in`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const st = await p.evaluate(
    async ([api, e, pw]: string[]) => (await fetch(`${api}/apis/v1/auth/login`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: e, password: pw }) })).status,
    [API, email, password],
  );
  if (st >= 300) throw new Error(`sign-in failed: ${st}`);
}

/** Goes to one inner page through the frame's own navigation, as a person would. */
async function go(p: Page, frame: string, stop: (typeof STOPS)[number]) {
  const want = `/frames/${frame}/${stop.path}`;
  const area = p.locator('[data-frame]');
  if (frame === 'launcher') {
    // no lasting menu: back to the tiles through the crumbs, then the tile
    if (!p.url().endsWith(`/frames/${frame}`)) await area.locator('[data-el="breadcrumbs"] a').first().click();
    await until(async () => new URL(p.url()).pathname === `/frames/${frame}`);
    await area.locator('[data-el="launcher"][data-part="tile"]', { hasText: stop.label }).click();
  } else if (frame === 'dual') {
    await area.locator('[data-el="dualSide"][data-part="section"]', { hasText: stop.section }).click();
    await area.locator('[data-el="dualSide"] [role="tabpanel"] a', { hasText: stop.label }).click();
  } else if (frame === 'dock' || frame === 'tabbar') {
    await area.locator('[data-el="tabBar"][data-part="tab"]', { hasText: stop.label }).click();
  } else if (frame === 'drawer') {
    // the drawer closed on the last navigation: open it again once it has gone
    const panel = p.locator('[data-el="mobileNav"][data-part="panel"]');
    await until(async () => (await panel.count()) === 0, 5000);
    await area.locator('[data-el="mobileNav"][data-part="trigger"]').click();
    if (!(await until(async () => await panel.isVisible(), 5000))) await area.locator('[data-el="mobileNav"][data-part="trigger"]').click();
    await panel.locator('a', { hasText: stop.label }).click();
  } else {
    await area.locator('[data-el="navLinks"][data-part="root"] a', { hasText: stop.label }).first().click();
  }
  if (!(await until(async () => new URL(p.url()).pathname === want))) failures.push(`${frame}: the frame's navigation didn't reach ${want} (at ${new URL(p.url()).pathname})`);
}

const b = await chromium.launch({ executablePath: CHROME, headless: true });
try {
  // desktop: every frame's shape, and three pages through its own navigation
  {
    const ctx = await b.newContext({ viewport: { width: 1360, height: 860 } });
    const p = await ctx.newPage();
    await signIn(p, 'studio@elements.dev', 'studio1234');
    for (const f of FRAMES) {
      await p.goto(`${WEB}/frames/${f}`, { waitUntil: 'networkidle', timeout: 90_000 }).catch(() => undefined);
      if (!(await until(async () => (await p.locator(`[data-frame="${f}"]`).count()) === 1, 30_000))) {
        failures.push(`${f}: no data-frame="${f}" on its area`);
        continue;
      }
      for (const stop of STOPS) await go(p, f, stop);
      const crumbs = await p.locator('[data-frame] [data-el="breadcrumbs"]').count();
      if ((f === 'launcher' || f === 'rail') && !crumbs) failures.push(`${f}: no breadcrumbs`);
      console.log(`  ✓ ${f}: ${STOPS.map((s) => s.label).join(' → ')} through its own navigation`);
    }
    // the way in: a signed-in visit to the sign-in page goes on to where they work
    await p.goto(`${WEB}/sign-in`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    if (!(await until(async () => new URL(p.url()).pathname !== '/sign-in', 45_000))) failures.push('a signed-in visit to /sign-in stayed on the sign-in page');
    else console.log(`  ✓ signed in, /sign-in goes on to ${new URL(p.url()).pathname}`);
    await ctx.close();
  }
  // signing in from the public home with ?next=/ lands on the person's own page, not back on the home
  {
    const ctx = await b.newContext({ viewport: { width: 1360, height: 860 } });
    const p = await ctx.newPage();
    await p.goto(`${WEB}/sign-in?next=%2F`, { waitUntil: 'networkidle', timeout: 90_000 }).catch(() => undefined);
    await p.locator('input[type="email"]').first().fill('ava@elements.dev');
    await p.locator('input[type="password"]').first().fill('member1234');
    await p.locator('form:has(input[type="password"]) button[type="submit"]').first().click();
    if (!(await until(async () => !['/', '/sign-in'].includes(new URL(p.url()).pathname), 30_000))) failures.push(`signing in with ?next=/ ended on ${new URL(p.url()).pathname}, not the member's landing page`);
    else console.log(`  ✓ signing in from the public home lands on ${new URL(p.url()).pathname}`);
    await ctx.close();
  }
  // phone: nothing scrolls sideways, and the navigation is reachable
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    await signIn(p, 'studio@elements.dev', 'studio1234');
    for (const f of FRAMES) {
      await p.goto(`${WEB}/frames/${f}/people/ada`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await until(async () => (await p.locator(`[data-frame="${f}"]`).count()) === 1, 30_000);
      await p.waitForTimeout(400);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (wide) failures.push(`${f} (phone): the page scrolls sideways`);
      const nav = ['dock', 'tabbar'].includes(f)
        ? p.locator('[data-el="tabBar"][data-part="root"]')
        : f === 'launcher'
          ? p.locator('[data-el="breadcrumbs"]')
          : f === 'tabs' || f === 'column'
            ? p.locator('[data-el="navLinks"][data-part="root"]')
            : p.locator('[data-el="mobileNav"][data-part="trigger"]');
      if (!(await nav.first().isVisible().catch(() => false))) failures.push(`${f} (phone): its navigation isn't visible`);
      else console.log(`  ✓ ${f} (phone): no sideways scroll, navigation in reach`);
    }
    await ctx.close();
  }
} finally {
  await b.close();
}

if (failures.length) {
  console.log(`\n✗ frames: ${failures.length} problem(s)\n${failures.map((f) => `  - ${f}`).join('\n')}`);
  process.exit(1);
}
console.log('\n✓ frames: every frame drawn, walked through its own navigation, and fit on a phone; the way in lands where people work');
