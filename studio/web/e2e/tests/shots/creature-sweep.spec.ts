import type { APIRequestContext, Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures';
import { CINDER, CREATURE, DRAWN, bodyBox, delayChunks, isShown } from '../../creature-kit';
import { film } from '../../film-kit';

/**
 * Gather on every product screen (`bun run shots`, project `shots`): each screen, dark and light, at 1440 x 900 and 1024 x 768, is opened, left until
 * Gather has taken Cinder's place and come to rest, and shot into out/creature-sweep/<screen>/<theme>-<w>x<h>.png. Gather's hit box must be inside the
 * window, over no visible control or brief piece, and within 240 px of the perch the screen sends it to. Then one swap is filmed (out/creature-sweep/swap/):
 * never both characters drawn, never neither for long. Gather is drawn in software (the `creature` project's launch arguments), so a run is the same on every machine.
 */
test.use({ body: 'gather', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });
test.describe.configure({ timeout: 120_000 });   // the creature's code is compiled on the first page of a run, and every page draws it in software

const MOCK = '/api/mock/studio';
const OUT = path.join(import.meta.dirname, '..', '..', 'out', 'creature-sweep');
const HOME = '.k-hstart .k-composer';
const COMPOSER = '.k-composer';

type Check = 'inside' | 'over' | 'near';
/**
 * There is no room for Gather on the perch (it needs 94 px clear above the edge, and 80 px across): the layout puts a control or words nearer. Only the checks named
 * here are expected to fail, and each is inverted: the test is red the day Gather fits, and the setup, the perch found, Gather held still and the other checks run as for any screen.
 */
type Unfit = { checks: Check[]; why: string };
const PIECES: Unfit = { checks: ['over'], why: 'the map pieces are 37 to 40 px apart: Gather on one covers the piece above it' };
const NO_MAP: Unfit = { checks: ['over', 'near'], why: 'no map pane at this width, so the composer is the perch, and the last answer option ("Decide for me") ends 48 px above it; no spot on its edge is clear, so Gather stands where least is covered, at the left end, 338 px from the composer\u2019s spot' };
const CARD: Unfit = { checks: ['over'], why: 'the approval card\u2019s "Try another look" ends 64 px above the composer: Gather covers the right half of its label' };
const NOTE: Unfit = { checks: ['over'], why: 'the question note is 44 px under the Home node: Gather covers its words' };
const RAIL: Unfit = { checks: ['over'], why: 'the rail foot is 40 px wide and Gather is 80, kept inside the window: its right 4 px is over the brief text, which starts 36 px beside the rail and ends 52 px above the foot' };
const both = (u: Unfit) => ({ 1440: u, 1024: u });

type Scene = {
  name: string;
  url: string;
  /** What to put the mock in first (`_scenario` bodies). */
  post?: object[];
  /** What the page shows once it is in the scene's state: a selector, and the words it carries. Every one is visible. */
  ready: (readonly [selector: string, text?: RegExp])[];
  /** Where the screen sends it, best first: the first that is on the page and visible is the perch (the last is where it is sent when the first is not there). */
  perch: string[];
  /**
   * The screen works on whatever the page fires next, one piece after another (a plan being made): the perch is the last piece of `worked` that fired, read
   * when Gather is at rest. `perch` is then ignored.
   */
  worked?: string;
  /** The screen has no room for Gather at these window widths (see `Unfit`). */
  unfit?: Partial<Record<number, Unfit>>;
  /** Done to the page before it loads (the first visit has no projects). */
  before?: (page: Page) => Promise<void>;
  /** Done on the screen before it is left to rest (the conversation folded to its rail). */
  act?: (page: Page) => Promise<void>;
};

const harbour = (status: string, more: object = {}): object => ({ slug: 'harbour', status, onePlan: true, ...more });
const noProjects = async (page: Page) => { await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback())); };
/** The conversation folded to its rail, as cinder.spec.ts does it: the Layout menu's Conversation switch. */
async function fold(page: Page) {
  await page.getByRole('button', { name: 'Layout' }).click();
  await page.getByRole('menu', { name: 'Layout' }).getByRole('menuitemcheckbox', { name: 'Conversation' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.s-body > .s-convo')).toBeHidden();
}

const SCENES: Scene[] = [
  { name: 'home-first-visit', url: '/', ready: [[HOME], ['h1', /What do you want to make\?/]], perch: [HOME], before: noProjects },
  { name: 'home-projects', url: '/', post: [harbour('BUILDING', { finished: true })], ready: [['.k-ptile', /Harbour Clinics/]], perch: [HOME] },
  { name: 'brief-interview', url: '/p/harbour?view=brief', post: [harbour('DRAFTING')], ready: [['.s-brief-state', /more questions/], ['.s-ask']], perch: ['[data-key="note:q-open"]', COMPOSER], unfit: { 1024: NO_MAP } },
  { name: 'brief-ready', url: '/p/harbour?view=brief', post: [harbour('DRAFTING', { finished: true })], ready: [['.s-brief-state', /Ready to plan/], ['.k-approval', /The brief is ready to plan/]], perch: [COMPOSER] },
  // a held plan has nothing firing: the plan is played, and Gather is looked at where it stops after a piece (the page works on one piece at a time, about 1.5 s each)
  { name: 'plan-planning', url: '/p/harbour?view=plan', post: [harbour('SPECCING', { play: true })], ready: [['.s-plan-state[data-state="running"]']], worked: '.s-plan-map [data-cinder-perch]', perch: [], unfit: both(PIECES) },
  { name: 'plan-ready', url: '/p/harbour?view=plan', post: [harbour('SPEC_READY', { finished: true })], ready: [['.s-plan-state[data-state="ready"]'], ['.k-approval', /The plan is ready/]], perch: [COMPOSER], unfit: both(CARD) },
  { name: 'build-building', url: '/p/harbour?view=build', post: [harbour('BUILDING', { at: 70 })], ready: [['.s-build-state[data-state="running"]'], ['.s-build-counts', /of 8 (pages|routes)/]], perch: ['.s-build-map .s-fm-node[data-state="firing"]'] },
  { name: 'build-built', url: '/p/harbour?view=build', post: [harbour('LIVE', { changes: true })], ready: [['.s-build-state[data-state="done"]'], ['.s-build-counts', /8 (pages|routes)/]], perch: [COMPOSER] },
  { name: 'app-live', url: '/p/harbour?view=app', post: [harbour('LIVE', { changes: true })], ready: [['.s-live-frame[data-state="live"]'], ['.k-change']], perch: [COMPOSER] },
  { name: 'app-asleep', url: '/p/harbour?view=app', post: [harbour('STOPPED')], ready: [['.s-live-frame[data-state="asleep"]'], ['.s-live-sleep', /The preview is asleep/]], perch: ['.s-live-sleep'] },
  { name: 'app-needs-help', url: '/p/nowhere?view=app', ready: [['.s-gone__text', /This project isn’t here/]], perch: ['.s-gone__text'] },
  { name: 'site-brief', url: '/p/northfieldarchitecture?view=brief', post: [{ slug: 'northfieldarchitecture', status: 'DRAFTING' }], ready: [['.s-brief-state', /more questions/], ['.s-ask']], perch: ['[data-key="note:q-open"]', COMPOSER],
    unfit: { 1440: NOTE, 1024: NO_MAP } },
  { name: 'site-plan', url: '/p/marrowgrain?view=plan', post: [{ slug: 'marrowgrain', status: 'SPEC_READY', finished: true }], ready: [['.s-plan-state[data-state="ready"]'], ['.s-plan-counts', /4 (pages|routes) · 12 sections · 2 forms/]], perch: [COMPOSER], unfit: both(CARD) },
  // folded once Gather is the body (the page's composer goes, the rail's foot is home), and folded before it swaps in (Cinder is on the rail already)
  { name: 'folded-rail', url: '/p/harbour?view=brief', post: [harbour('DRAFTING', { finished: true })], ready: [['.s-brief-state', /Ready to plan/]], perch: ['.s-body > .k-rail .k-rail__foot'], unfit: { 1440: RAIL }, act: async (page) => { await isShown(page, CREATURE, 60_000); await fold(page); } },
  { name: 'folded-rail-at-swap', url: '/p/harbour?view=brief', post: [harbour('DRAFTING', { finished: true })], ready: [['.s-brief-state', /Ready to plan/]], perch: ['.s-body > .k-rail .k-rail__foot'], unfit: { 1440: RAIL }, before: async (page) => { await delayChunks(page, 4000); }, act: fold },
];
const THEMES = ['dark', 'light'] as const;
const SIZES = [{ width: 1440, height: 900 }, { width: 1024, height: 768 }];

const put = async (request: APIRequestContext, body: object) => expect((await request.post(`${MOCK}/_scenario`, { data: body })).ok(), JSON.stringify(body)).toBe(true);

/** The creature's hit box has not moved for `quiet` samples, 100 ms apart (1.2 s by default): it is at rest where it will stay. */
async function rested(page: Page, quiet = 12) {
  let last = '', same = 0;
  await expect.poll(async () => {
    const b = await bodyBox(page), at = b ? [b.x, b.y, b.width, b.height].map((v) => v.toFixed(1)).join() : '';
    same = at && at === last ? same + 1 : 0;
    last = at;
    return same;
  }, { message: 'Gather came to rest', intervals: [100], timeout: 20_000 }).toBeGreaterThanOrEqual(quiet);
}

/**
 * Where Gather is, against the page: its hit box and the perch (the first of `perch` on the page and visible), whether the box is inside the window, the visible
 * controls and brief pieces it overlaps (not the perch, nor what the perch is in: a rail that is a button holds its own seat), and how far it is from the spot the
 * perch gives (Kiln's own rule for `data-cinder-perch`: left, center, right or an offset in px; none is right).
 */
const measure = (page: Page, perches: string[]) => page.evaluate((list) => {
  const hit = document.querySelector('.k-creature__hit')!.getBoundingClientRect();
  const clip = (el: Element) => {
    const r = el.getBoundingClientRect(), c = { l: r.left, t: r.top, r: r.right, b: r.bottom };
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const q = p.getBoundingClientRect();
      c.l = Math.max(c.l, q.left); c.t = Math.max(c.t, q.top); c.r = Math.min(c.r, q.right); c.b = Math.min(c.b, q.bottom);
    }
    return c;
  };
  const visible = (el: Element) => { const c = clip(el); return (el as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true }) && c.r - c.l > 0 && c.b - c.t > 0; };
  let perch: Element | null = null, which = '';
  for (const sel of list) { const el = [...document.querySelectorAll(sel)].find(visible); if (el) { perch = el; which = sel; break; } }
  const over: string[] = [];
  for (const el of document.querySelectorAll('button, a, input, textarea, [role="button"], .k-mention, .k-briefpiece')) {
    if (el.closest('.k-creature-layer, .k-cinder-layer') || (perch && el.contains(perch)) || !visible(el)) continue;
    const c = clip(el);
    if (Math.min(hit.right, c.r) - Math.max(hit.left, c.l) > 0 && Math.min(hit.bottom, c.b) - Math.max(hit.top, c.t) > 0) over.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)}"${perch ? `, its bottom ${Math.round(perch.getBoundingClientRect().top - c.b)} px above the perch's top` : ''}`);
  }
  let far: number | null = null, spot: number | null = null;
  if (perch) {
    const r = perch.getBoundingClientRect(), v = (perch.getAttribute('data-cinder-perch') || 'right').trim(), n = parseFloat(v), m = Math.min(16, r.width / 2), inset = 36;
    const px = v === 'left' ? Math.min(inset, r.width / 2) : v === 'center' ? r.width / 2 : !isNaN(n) ? Math.min(Math.max(n < 0 ? r.width + n : n, m), r.width - m) : Math.max(r.width / 2, r.width - inset);
    spot = r.left + px;
    far = Math.hypot(hit.left + hit.width / 2 - spot, hit.bottom - r.top);   // its feet are on the perch's top edge when it stands on it: what is left is how far along
  }
  return {
    box: { x: hit.left, y: hit.top, w: hit.width, h: hit.height },
    inside: hit.left >= 0 && hit.top >= 0 && hit.right <= innerWidth && hit.bottom <= innerHeight,
    window: { w: innerWidth, h: innerHeight },
    perch: perch ? which : null,
    spot,
    far,
    over,
  };
}, perches);

for (const scene of SCENES) {
  test.describe(scene.name, () => {
    for (const theme of THEMES) {
      for (const size of SIZES) {
        test(`${theme} ${size.width}x${size.height}`, async ({ page, request }) => {
          await page.setViewportSize(size);
          await page.addInitScript(DRAWN);
          if (theme === 'light') await page.addInitScript(() => localStorage.setItem('theme', 'light'));
          for (const body of scene.post ?? []) await put(request, body);
          await scene.before?.(page);
          if (scene.worked) {   // the key of the piece last fired, from the page's own load
            await page.addInitScript((sel) => {
              const w = window as unknown as { __worked: string | null };
              w.__worked = null;
              new MutationObserver(() => {
                const fired = [...document.querySelectorAll(sel)].filter((el) => el.getAttribute('data-state') === 'firing').at(-1);
                if (fired) w.__worked = fired.getAttribute('data-key');
              }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] });
            }, scene.worked);
          }
          await page.goto(scene.url);
          for (const [selector, text] of scene.ready) await expect(page.locator(selector).filter(text ? { hasText: text } : {}).first()).toBeVisible();
          await page.evaluate(() => document.fonts.ready);
          await scene.act?.(page);
          await isShown(page, CREATURE, 60_000);
          await expect(page.locator(CINDER)).toHaveAttribute('hidden', '');
          await page.mouse.move(2, 2);
          const dir = path.join(OUT, scene.name);
          mkdirSync(dir, { recursive: true });
          // measured where it rests; a screen that keeps moving it (a plan, piece by piece) is looked at again until it is measured while still, on the piece it last worked on
          let m: Awaited<ReturnType<typeof measure>> | undefined;
          for (let again = 0; !m; again++) {
            const worked = () => page.evaluate(() => (window as unknown as { __worked: string | null }).__worked);
            if (scene.worked) await expect.poll(worked, { message: 'the page fired a piece', timeout: 60_000 }).not.toBeNull();
            await rested(page, scene.worked ? 8 : 12);
            const key = scene.worked ? await worked() : null, box = await bodyBox(page);
            const here = await measure(page, key ? [`[data-key="${key}"]`] : scene.perch);
            await page.screenshot({ path: path.join(dir, `${theme}-${size.width}x${size.height}.png`) });
            const moved = (scene.worked && (await worked()) !== key) || JSON.stringify(await bodyBox(page)) !== JSON.stringify(box);
            if (!moved) m = here;
            else if (again >= 10) throw new Error('Gather did not hold still on a piece in 11 looks');
          }
          expect(m.perch, `the perch is on the page (${scene.worked ?? scene.perch.join(' | ')})`).not.toBeNull();
          test.info().annotations.push({ type: 'perch', description: m.perch! });   // which perch it was measured against (a screen with a fallback, or the piece of a plan)
          const checks: Record<Check, () => void> = {
            inside: () => expect(m.inside, `hit box ${JSON.stringify(m.box)} is inside the ${m.window.w} x ${m.window.h} window`).toBe(true),
            over: () => expect(m.over, 'visible controls and brief pieces under the hit box').toEqual([]),
            near: () => expect(m.far, `within 240 px of the spot on ${m.perch} (x ${m.spot}); the hit box is at ${JSON.stringify(m.box)}`).toBeLessThanOrEqual(240),
          };
          const unfit = scene.unfit?.[size.width];
          for (const [name, check] of Object.entries(checks) as [Check, () => void][]) {
            if (unfit?.checks.includes(name)) expect(check, `"${name}" is expected to fail (${unfit.why}) and passes: Gather fits here now, so drop the mark`).toThrow();
            else check();
          }
        });
      }
    }
  });
}

type Sample = { t: number; k: number; c: number };

test('the swap, frame by frame: never both characters drawn, never neither for long', async ({ page, request }) => {
  await page.addInitScript(DRAWN);
  // Cinder first, up and drawn well before the creature's code is in: the swap is then seen from a settled Cinder
  const delay = await delayChunks(page, 1500);
  await page.addInitScript(() => {
    const w = window as unknown as { __frames: Sample[] };
    w.__frames = [];
    // Cinder's body, and the creature's canvas, as drawn (opacity times its ancestors') in every animation frame, on the clock the screencast stamps with
    const tick = () => {
      if (w.__frames.length < 30_000) w.__frames.push({ t: performance.timeOrigin + performance.now(), k: window.__drawn(document.querySelector('.k-cinder-layer .k-cinder-live')), c: window.__drawn(document.querySelector('.k-creature canvas')) });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await put(request, { slug: 'harbour', status: 'BUILDING', finished: true, onePlan: true });
  const shots = await film(page, async () => {
    await page.goto('/p/harbour');
    await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
    await expect(page.locator('.s-fm-node[data-state="firing"]')).toHaveCount(1);
    await isShown(page, CREATURE, 60_000);
  }, 900);
  expect(delay.held(), 'the creature\'s code was held').toBeGreaterThan(0);
  const all = await page.evaluate(() => (window as unknown as { __frames: Sample[] }).__frames);
  const swap = all.find((s) => s.c > 0.01);
  expect(swap, 'the creature was drawn').toBeTruthy();
  const from = swap!.t - 300, to = swap!.t + 600;
  const win = all.filter((s) => s.t >= from && s.t <= to);
  expect(all.at(-1)!.t, 'the page was watched to 600 ms after the swap').toBeGreaterThanOrEqual(to);

  // frames, as the browser drew them: the creature's box, from 300 ms before the swap to 600 ms after, one tile each with its time from the swap
  const area = (await page.locator('.k-creature').boundingBox())!, pad = 20, vp = page.viewportSize()!;
  const crop = { x: Math.max(0, area.x - pad), y: Math.max(0, area.y - pad), w: Math.min(vp.width, area.width + 2 * pad), h: Math.min(vp.height, area.height + 2 * pad) };
  const tiles = shots.filter((s) => s.t >= from && s.t <= to);
  // in software WebGL the page presents no frame for some hundreds of ms just after the swap (rAF runs, the screencast gets nothing): the strip has the frames before it, and those after it when there are any
  expect(tiles.filter((s) => s.t < swap!.t).length, 'screencast frames before the swap').toBeGreaterThan(4);
  const dir = path.join(OUT, 'swap');
  mkdirSync(dir, { recursive: true });
  const strip = await (async () => {
    const scratch = await page.context().newPage();
    try {
      await scratch.setContent('<body style="margin:0"><canvas id="c"></canvas></body>');
      return await scratch.evaluate(async ([datas, stamps, labels, box, vw, cols]) => {
        const rows = Math.ceil(datas.length / cols), c = document.getElementById('c') as HTMLCanvasElement, g = c.getContext('2d')!;
        c.width = cols * box.w; c.height = rows * box.h;
        g.fillStyle = '#888'; g.fillRect(0, 0, c.width, c.height);
        for (let i = 0; i < datas.length; i++) {
          const img = new Image();
          img.src = 'data:image/jpeg;base64,' + datas[i];
          await img.decode();
          const k = img.naturalWidth / vw, x = (i % cols) * box.w, y = Math.floor(i / cols) * box.h;
          g.drawImage(img, box.x * k, box.y * k, box.w * k, box.h * k, x, y, box.w, box.h);
          g.font = '12px monospace'; g.fillStyle = '#000'; g.fillRect(x, y, box.w, 28); g.fillStyle = '#fff';
          g.fillText(`${stamps[i] > 0 ? '+' : ''}${stamps[i]} ms`, x + 3, y + 12);
          g.fillText(labels[i], x + 3, y + 25);
        }
        return c.toDataURL('image/png').split(',')[1];
      }, [tiles.map((s) => s.data), tiles.map((s) => Math.round(s.t - swap!.t)), tiles.map((s) => { const d = win.filter((f) => f.t <= s.t).at(-1); return d ? `cinder ${d.k.toFixed(2)} creature ${d.c.toFixed(2)}` : ''; }), { x: crop.x, y: crop.y, w: Math.round(crop.w), h: Math.round(crop.h) }, vp.width, 8] as const);
    } finally {
      await scratch.close();
    }
  })();
  writeFileSync(path.join(dir, 'strip.png'), Buffer.from(strip, 'base64'));
  writeFileSync(path.join(dir, 'frames.json'), JSON.stringify(win.map((s) => ({ ms: Math.round(s.t - swap!.t), cinder: +s.k.toFixed(3), creature: +s.c.toFixed(3) }))));

  expect(win.filter((s) => s.k > 0.9 && s.c === 0).length, 'frames on Cinder alone before the swap').toBeGreaterThan(0);
  expect(win.filter((s) => s.c > 0.9 && s.k === 0).length, 'frames on the creature alone after the swap').toBeGreaterThan(0);
  expect(win.filter((s) => s.k > 0.5 && s.c > 0.5), 'frames with both above 0.5').toEqual([]);
  // neither: the time from the first frame that shows no one (both under 0.1) to the first that shows someone
  let longest = 0;
  for (let i = 0; i < win.length; i++) {
    if (win[i].k >= 0.1 || win[i].c >= 0.1) continue;
    let j = i;
    while (j < win.length && win[j].k < 0.1 && win[j].c < 0.1) j++;
    longest = Math.max(longest, (win[j]?.t ?? win.at(-1)!.t) - win[i].t);
    i = j;
  }
  expect(longest, 'the longest time neither is drawn (ms)').toBeLessThanOrEqual(120);
});
