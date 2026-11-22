import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/**
 * What the specs that look at the creature share (tests/creature.spec.ts, tests/shots/creature-sweep.spec.ts): which layer is drawn, where its hit box
 * is, and the creature's own code held back so the swap comes late. A spec cannot import another spec (the runner refuses it), so they live here.
 */

/** How much of an element is drawn: its opacity times its ancestors' (a layer fades as a whole), and 0 where it is not displayed or is `visibility: hidden`. */
declare global { interface Window { __drawn(el: Element | null): number } }
/** Defines `window.__drawn`: `page.addInitScript(DRAWN)` before the page loads. */
export const DRAWN = () => {
  window.__drawn = (el) => {
    if (!el || getComputedStyle(el).visibility === 'hidden') return 0;
    let o = 1;
    for (let e: Element | null = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none') return 0;
      o *= +cs.opacity;
    }
    return o;
  };
};

export const CINDER = '.k-cinder-layer', CREATURE = '.k-creature-layer';
const BODY = { [CINDER]: '.k-cinder-live', [CREATURE]: '.k-creature' };
export const CINDER_HIT = '.k-cinder-live__hit', CREATURE_HIT = '.k-creature__hit';

/** The layer is there, is not hidden, and its body is drawn (computed opacity above 0.9: past the fade). */
export const shown = (page: Page, layer: typeof CINDER | typeof CREATURE) => page.evaluate(([l, body]) => {
  const el = document.querySelector(l);
  return !!el && !el.hasAttribute('hidden') && window.__drawn(el.querySelector(body)) > 0.9;
}, [layer, BODY[layer]] as const);
export const isShown = (page: Page, layer: typeof CINDER | typeof CREATURE, timeout = 10_000) => expect.poll(() => shown(page, layer), { timeout }).toBe(true);

/**
 * px that the part of the body that shows may be short of what its eyes need: the runtime keeps a size it already has until the room passes that size's threshold by this much
 * (live.ts `sizeAt`), so a size kept through a moving layout is allowed to show that much less.
 */
export const KEPT_SLOP = 3;
/** Its eyes show: the hit box is at least `peek * k` (the part of the body that shows) and 4 px at the top less 1 at the bottom, at size `k`, less what a kept size may lack. */
export const eyesShow = (h: number, k: number, peek: number) => h >= peek * k + 4 * k - 1 - KEPT_SLOP;

/** The bounding box of the character's hit box (the creature's, or with `hit` Cinder's). */
export const bodyBox = (page: Page, hit = CREATURE_HIT) => page.locator(hit).boundingBox();

/** The creature's code in `next dev`'s chunks: its own files and three.js (Turbopack names a chunk after the modules in it). */
export const CREATURE_CODE = /\/_next\/static\/chunks\/[^?]*(creature|three_build)[^?]*\.js/;

/**
 * Holds the chunks of the creature's code for `ms` each, so the swap comes late: the page itself, which has to load for any of this to be seen, goes at
 * once. The code comes in two steps (the module, then the stage and three.js), and each is held. `held()` is how many were: a test that needs the
 * delay says so, so a rename of the chunks fails it instead of letting it pass without one.
 */
export async function delayChunks(page: Page, ms = 3000) {
  let held = 0;
  await page.route(CREATURE_CODE, async (route) => {
    held++;
    await new Promise((done) => setTimeout(done, ms));
    await route.continue().catch(() => {});   // the page went away while it was held
  });
  return { held: () => held };
}

/**
 * The colour a clip of the page is drawn in: of its pixels that are coloured (HSL saturation `minSat` or more, .3 unless a caller asks for less; lightness .25 to .92:
 * not the page's greys, its shadow or its white-hot), `n` is how many, and `share` the fraction in each hue family (all 0 when `n` is 0: check `n` before
 * reading a share as proof). A soft colour, such as Bisque's glass, needs a lower `minSat`. The shot is decoded on a canvas of a page of its own (as film-kit.ts `luma` does).
 */
export async function hotHues(page: Page, clip: { x: number; y: number; width: number; height: number }, minSat = .3) {
  const shot = await page.screenshot({ clip });
  const scratch = await page.context().newPage();
  try {
    await scratch.setContent('<canvas id="c"></canvas>');
    return await scratch.evaluate(async ({ b64, floor }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const c = document.getElementById('c') as HTMLCanvasElement;
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height).data;
      const count = { orange: 0, aqua: 0, blue: 0, violet: 0 };
      let n = 0;
      for (let i = 0; i < px.length; i += 4) {
        const r = px[i] / 255, gr = px[i + 1] / 255, b = px[i + 2] / 255;
        const hi = Math.max(r, gr, b), lo = Math.min(r, gr, b), l = (hi + lo) / 2, d = hi - lo;
        if (d === 0 || d / (1 - Math.abs(2 * l - 1)) < floor || l < .25 || l > .92) continue;
        n++;
        const h = 60 * (hi === r ? ((gr - b) / d + 6) % 6 : hi === gr ? (b - r) / d + 2 : (r - gr) / d + 4);
        if (h < 60 || h >= 330) count.orange++;
        else if (h >= 160 && h < 200) count.aqua++;
        else if (h >= 200 && h < 235) count.blue++;
        else if (h >= 235 && h < 300) count.violet++;
      }
      const share = (k: number) => (n ? k / n : 0);
      return { n, share: { orange: share(count.orange), aqua: share(count.aqua), blue: share(count.blue), violet: share(count.violet) } };
    }, { b64: shot.toString('base64'), floor: minSat });
  } finally {
    await scratch.close();
  }
}
