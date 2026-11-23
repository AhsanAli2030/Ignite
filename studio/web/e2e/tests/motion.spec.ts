import type { APIRequestContext, Browser, Locator, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { AFTER_FRAME, type AfterFrames } from '../after-frame';
import { quiet, record as recordCinder, stopRecording as stopCinder, type Frame as CinderFrame } from '../cinder-kit';
import { film, luma } from '../film-kit';
import { drawProblem, drawsWithGpu, GPU_DRAW } from '../power';
import { animated, changesAt, easesOut, filmed, frameOf, longWhileMoving, midway, record, series, steps, stopRecording, stopWatching, times, tracks, watch, type Recording } from '../motion-kit';

/**
 * Motion and interaction physics (Task 18), measured in the page frame by frame: the computed opacity, transform and filter of the elements
 * as they were drawn, the Web Animations running on them (which property, how long, which curve) and the main thread's long tasks. Nothing
 * here reads what the code means to do.
 *
 * The rules, from Kiln's README ("Motion") and the fluid-interface rules: things the person moves run on springs (Kiln.motion) and are taken
 * over from where they are drawn; states the person does not drag are CSS transitions (so an interruption turns round from the live value);
 * menus, popovers and dialogs come in within 200 ms on an ease-out and leave faster; what a key does does not animate; reduced motion keeps
 * the fades and drops everything that moves; only transform, opacity and (for the 2 px blur) filter animate, and no frame holds the thread
 * for 50 ms.
 */
const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, status: string, over: object = {}) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, finished: true, onePlan: true, ...over } })).ok()).toBe(true);
/** The Build view in the two states its map is drawn in (every check on Build runs on both): `waiting`, an old project's plan at Ready to build (`SPEC_READY`), and `live`, the built app. */
type Build = 'waiting' | 'live';
const inBuild = (request: APIRequestContext, b: Build, over: object = {}) => (b === 'live' ? scenario(request, 'LIVE', { changes: true, ...over }) : scenario(request, 'SPEC_READY', over));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** The crossfade's trough (its regions dip to this), and how far above it a region's picture may still change: it is made in the frame that is 56 ms into the dip, drawn at about .41 to .5. */
const TROUGH = 0.4, SLACK = 0.15;

/** What may animate: movement is `transform` / `translate`, the rest is `opacity`, the 2 px blur is `filter`. `visibility` only holds the exit's end. */
const MOVES = new Set(['transform', 'translate', 'opacity', 'filter', 'visibility']);
const onlyMoves = (r: Recording, name: string) => expect(animated(r, name).filter((p) => !MOVES.has(p)), `${name}: only transform, opacity and filter animate`).toEqual([]);
const noLongTask = (r: Recording) => expect(longWhileMoving(r).map((l) => Math.round(l.d)), 'no long task over 50 ms while it moved').toEqual([]);
const maxOf = (ns: number[]) => Math.max(...ns);
/** The durations (ms) of the transitions seen on a target that changed `prop` (and ran at all). */
const durations = (r: Recording, name: string, prop: string) => (r.anims[name] ?? []).filter((a) => a.props.includes(prop) && a.duration > 1).map((a) => a.duration);
const easings = (r: Recording, name: string, prop: string) => (r.anims[name] ?? []).filter((a) => a.props.includes(prop) && a.duration > 1).map((a) => a.easing);

/**
 * A press that lands on nothing: the top bar's own padding (a place named by what is there, not by coordinates on live content: a point on the conversation can land on a
 * step link, which switches the whole workspace to another view, and that mount is a long task of its own that no menu's animation has anything to do with).
 */
const elsewhere = (page: Page) => page.locator('header.k-topbar').first().click({ position: { x: 4, y: 4 } });
const convo = (page: Page) => page.locator('.s-body > .s-convo');
const panel = (page: Page) => page.locator('.s-body > .s-panel');
const edge = (page: Page) => page.locator('.s-body > .k-split');
const rail = (page: Page) => page.locator('.s-body > .k-rail:not([hidden])');
const ready = async (page: Page) => { await expect(page.locator('.k-topbar')).toBeVisible(); await expect(edge(page)).toBeVisible(); await sleep(900); };   // Cinder's arrival and the first reads are over

/** Where the pointer must press to take the edge, and its y. */
async function grip(page: Page) {
  const e = (await edge(page).boundingBox())!;
  return { x: e.x + e.width / 2, y: e.y + e.height / 2 };
}
const width = async (loc: Locator) => (await loc.boundingBox())!.width;
/**
 * How wide the conversation looks: where the edge is, from the body's 8 px padding. (A pane squeezed under its minimum is not laid out narrower, which would
 * wrap its words: it keeps its minimum width and is cropped, so its box is not its look.)
 */
const look = async (page: Page) => (await edge(page).boundingBox())!.x - 8;
/** The same in each frame of a recording that has `edge`. */
const widths = (r: Recording) => series(r.frames, 'edge', (l) => l.x - 8);

/**
 * A hand (and a few keys) exactly as fast as the script says, one act at a time on the animation frames of the page, so an interruption lands in a known frame:
 * `down: dx` presses the edge (dx from its middle, where it is drawn right then), `move: dx` takes the pointer dx from where it pressed, `up`, `key` (on the edge),
 * `click` (a selector, the one with this text), `wait: n` the next act n frames later, `mark` says "now" in the recording (`frameOf`). Synthetic events: the browser stamps them itself.
 */
type Act = { down: number } | { move: number } | { up: true } | { key: string; shift?: true } | { click: string; text?: string } | { wait: number } | { mark: string };
const script = (page: Page, acts: Act[]) => page.evaluate((acts) => new Promise<void>((done) => {
  const h = document.querySelector<HTMLElement>('.s-body > .k-split')!;
  const id = 7;
  let x = 0, x0 = 0, y = 0;
  const fire = (type: string) => h.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: id, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
  let i = 0, skip = 0;
  const frame = () => {
    if (skip > 0) { skip--; requestAnimationFrame(frame); return; }
    while (i < acts.length) {
      const a = acts[i++];
      if ('wait' in a) { skip = a.wait - 1; break; }
      if ('down' in a) { const r = h.getBoundingClientRect(); x0 = x = r.left + r.width / 2 + a.down; y = r.top + 200; fire('pointerdown'); }
      else if ('move' in a) { x = x0 + a.move; fire('pointermove'); }
      else if ('up' in a) fire('pointerup');
      else if ('key' in a) { h.focus(); h.dispatchEvent(new KeyboardEvent('keydown', { key: a.key, shiftKey: !!a.shift, bubbles: true, cancelable: true })); }
      else if ('click' in a) [...document.querySelectorAll<HTMLElement>(a.click)].find((el) => !a.text || el.textContent?.includes(a.text))!.click();
      else { const m = (window as unknown as { __motion: { t0: number; marks: Record<string, number> } }).__motion; m.marks[a.mark] = performance.now() - m.t0; }
    }
    if (i >= acts.length && skip <= 0) done(); else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}), acts);
/** The pointer takes the edge, pulls it past the conversation's minimum (320) by `to` px, holds still, and lets go: a spring-back (or a fold, from 160). */
const pull = (to: number): Act[] => [{ down: 0 }, { wait: 2 }, { move: -40 }, { wait: 1 }, { move: -Math.round(to / 2) }, { wait: 1 }, { move: -to }, { wait: 12 }, { up: true }];
const biggest = (ns: number[]) => Math.max(0, ...ns.map(Math.abs));

test.describe('the splitter', () => {
  test.beforeEach(async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await ready(page);
  });

  test('the press answers at once, nothing moves for 10 px, then the edge follows the pointer 1:1, keeping the grab offset', async ({ page }) => {
    const g = await grip(page), from = await look(page);
    expect(from).toBe(420);
    await record(page, { convo: '.s-convo', edge: '.s-body > .k-split' });
    await page.mouse.move(g.x + 3, g.y);                 // the edge is grabbed 3 px off its middle
    await page.mouse.down();
    await expect(edge(page)).toHaveAttribute('data-dragging', '');     // feedback on the press, before anything has moved
    await page.mouse.move(g.x + 3 + 6, g.y);
    await sleep(120);
    expect(await look(page), 'under 10 px: it has not moved').toBe(from);
    const offsets: number[] = [];
    for (let dx = 20; dx <= 100; dx += 16) {
      await page.mouse.move(g.x + 3 + dx, g.y);
      await sleep(70);
      const e = (await edge(page).boundingBox())!;
      offsets.push(e.x + e.width / 2 - (g.x + 3 + dx));
      expect(await look(page), `at +${dx}`).toBe(from + dx);
    }
    expect(Math.max(...offsets) - Math.min(...offsets), 'the edge stays where it was taken: the same offset from the pointer in every frame').toBeLessThanOrEqual(1);
    await page.mouse.up();
    await sleep(250);
    const r = await stopRecording(page);
    expect(await look(page), 'let go inside the minimums: it stays where it was let go, with no slide').toBe(from + 100);
    expect(Math.max(...widths(r)) - (from + 100)).toBeLessThanOrEqual(0.5);
    onlyMoves(r, 'convo');
    expect(animated(r, 'convo'), 'the width is the hand’s, never a CSS animation').not.toContain('width');
    noLongTask(r);
  });

  test('past the minimum it rubber-bands: the pane narrows a little, ever more stubbornly, and springs back with the speed it was let go with, never past the minimum', async ({ page }) => {
    const g = await grip(page);
    await record(page, { convo: '.s-convo', edge: '.s-body > .k-split' });
    await page.mouse.move(g.x, g.y);
    await page.mouse.down();
    const held: number[] = [];
    for (const raw of [380, 340, 320, 300, 280, 260, 240, 220]) {      // the pointer draws the pane to this width
      await page.mouse.move(g.x + (raw - 420), g.y);
      await sleep(90);
      held.push(await look(page));
    }
    expect(held.slice(0, 3), 'inside the minimum it is the hand’s').toEqual([380, 340, 320]);
    const past = held.slice(2);       // 320, 300... : the pane's width past its minimum
    expect(Math.min(...past), 'it never follows all the way').toBeGreaterThan(230);
    for (let i = 1; i < past.length; i++) {
      expect(past[i], 'it keeps narrowing').toBeLessThan(past[i - 1]);
      expect(past[i - 1] - past[i], 'but by less than the 20 px the hand moved').toBeLessThan(20);
    }
    const pulls = past.slice(1).map((w, i) => past[i] - w);
    expect(pulls[pulls.length - 1], 'ever more stubbornly').toBeLessThan(pulls[0]);
    await sleep(160);
    await page.mouse.up();            // let go at rest (the hand has been still)
    await expect.poll(() => look(page), { timeout: 5000 }).toBe(320);
    expect(await width(convo(page)), 'and the pane was never laid out narrower: its words did not wrap').toBe(320);
    await sleep(150);
    const r = await stopRecording(page);
    const back = widths(r).slice(widths(r).findIndex((w, i, a) => i > 0 && w > a[i - 1] + 0.01 && a[i - 1] < 320) - 1);
    expect(Math.max(...back), 'critically damped: it does not overshoot the minimum').toBeLessThanOrEqual(320.5);
    expect(back.length, 'it arrives over several frames, not at once').toBeGreaterThan(3);
    const up = steps(back);
    expect(up.every((s) => s >= -0.01), 'it only goes one way').toBe(true);
    expect(Math.max(...up), 'and eases in: the biggest step is not the first').toBeGreaterThan(up[0]);
    onlyMoves(r, 'convo');
    noLongTask(r);
  });

  test('past half the minimum, letting go folds it: the edge springs to the rail, the pane clears on the way, the rail fades in', async ({ page }) => {
    const g = await grip(page);
    await record(page, { convo: '.s-convo', rail: '.s-body > .k-rail', edge: '.s-body > .k-split', inner: '.s-brief-split > .k-split', brief: '.s-brief-body', briefSplit: '.s-brief-split' });
    await page.mouse.move(g.x, g.y);
    await page.mouse.down();
    for (const raw of [360, 300, 240, 180, 140, 110]) { await page.mouse.move(g.x + (raw - 420), g.y); await sleep(70); }
    await expect(convo(page)).toHaveAttribute('data-fold-ready', '');       // letting go here would fold: the pane dims
    await sleep(300);
    const held = await look(page);
    expect(held, 'it is still there, rubber-banded, not folded under the hand').toBeGreaterThan(240);
    expect(held, 'but pulled in from the minimum').toBeLessThan(320);
    await page.mouse.up();
    await expect(rail(page)).toBeVisible();
    await expect(convo(page)).toBeHidden();
    await sleep(350);
    const r = await stopRecording(page);
    const w = widths(r), after = w.slice(w.findIndex((x) => x === held || Math.abs(x - held) < 0.5));
    const way = after.filter((x) => x > 41 && x < held - 1);
    expect(way.length, 'it goes there over several frames').toBeGreaterThan(2);
    expect(Math.min(...after.filter((x) => x > 0)), 'and stops at the rail’s width, not under it').toBeGreaterThanOrEqual(39.9);
    const dim = series(r.frames, 'convo', (l) => l.o);
    expect(Math.min(...dim), 'the pane clears while it shrinks').toBeLessThan(0.3);
    const fade = midway(r.frames, 'rail', (l) => l.o, 0.05, 0.95);
    expect(fade.length, 'the rail fades in').toBeGreaterThan(0);
    onlyMoves(r, 'convo');
    noLongTask(r);
    // the split inside the panel (the brief and its map) is its own: it never takes the outer edge's columns (a custom property is inherited). The brief's own
    // width shows it: it is its split's share (clamp(300px, 36%, 400px)) in every frame, however wide the panel gets; with the outer edge's columns inherited it is
    // drawn at the outer edge's width, which falls from 400 to 48 px as the outer pane folds
    const brief = series(r.frames, 'brief', (l) => l.w), room = series(r.frames, 'briefSplit', (l) => l.w);
    expect(brief.length, 'the brief pane was measured in every frame').toBe(series(r.frames, 'edge', (l) => l.w).length);
    expect(brief.map((b, i) => Math.abs(b - Math.max(300, Math.min(0.36 * room[i], 400)))).filter((d) => d > 1.5), 'in every frame the brief is its own share of its split').toEqual([]);
    expect(Math.min(...brief), 'and never narrower than its own minimum').toBeGreaterThanOrEqual(300);
    expect(new Set(series(r.frames, 'inner', (l) => l.w)), 'the brief\u2019s own hairline stays a hairline, 1 px wide, the whole way').toEqual(new Set([1]));
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('studio-pane-chat')))!)).toMatchObject({ fold: 'a' });
  });

  test('a flick toward the fold line folds it though it is let go above the minimum; the same place reached slowly does not', async ({ page }) => {
    // a hand exactly as fast as the test says: one PointerEvent per animation frame on the edge, the browser stamps them itself
    const hand = (dx: number, frames: number, hold: number) => page.evaluate(([step, n, rest]) => new Promise<void>((done) => {
      const h = document.querySelector('.s-body > .k-split')!, r = h.getBoundingClientRect();
      let x = r.left + r.width / 2;
      const y = r.top + 200, fire = (type: string) => h.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 5, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
      fire('pointerdown');
      let i = 0;
      const frame = () => {
        if (i < n) { x += step; i++; fire('pointermove'); requestAnimationFrame(frame); }
        else setTimeout(() => { fire('pointerup'); done(); }, rest);
      };
      requestAnimationFrame(frame);
    }), [dx, frames, hold] as const);
    // slowly: 100 px in 25 frames and a pause, let go at 320... well above the fold line (160): it stays
    await hand(-4, 25, 120);
    await sleep(600);
    await expect(convo(page)).toBeVisible();
    expect(await look(page)).toBe(320);
    await edge(page).dblclick();
    await expect.poll(() => look(page), { timeout: 5000 }).toBe(420);
    // fast: 100 px in 5 frames (1200 px/s) and let go while it is moving: the projected end (about 600 px further) passes the fold line
    await hand(-20, 5, 0);
    await expect(rail(page)).toBeVisible({ timeout: 5000 });
    await expect(convo(page)).toBeHidden();
  });

  test('grabbing the edge in the middle of its spring-back, and dragging on, goes on from the width drawn', async ({ page }) => {
    const g = await grip(page);
    await page.mouse.move(g.x, g.y);
    await page.mouse.down();
    for (const raw of [340, 300, 260, 230]) { await page.mouse.move(g.x + (raw - 420), g.y); await sleep(60); }
    await sleep(200);
    await page.mouse.up();                      // springs back from about 290 to 320
    await record(page, { convo: '.s-convo', edge: '.s-body > .k-split' });
    let mid = 0;
    for (let i = 0; i < 60; i++) { mid = await look(page); if (mid > 296 && mid < 316) break; await sleep(8); }
    expect(mid, 'caught on its way back').toBeGreaterThan(290);
    const at = await grip(page);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();                    // taken where it is drawn
    await sleep(120);
    const held = await look(page);
    expect(Math.abs(held - mid), 'it stops where it was drawn, it does not run on to the minimum').toBeLessThan(14);
    expect(held, 'and has not been sent to the minimum').toBeLessThan(319.5);
    await page.mouse.move(at.x + 50, at.y, { steps: 10 });     // and carries on with the hand from there
    await sleep(120);
    expect(await look(page)).toBeGreaterThan(held + 10);
    await page.mouse.up();
    const r = await stopRecording(page);
    noLongTask(r);
  });

  // --- the edge caught in the middle of what it was doing: every one of these starts from the width drawn, never from the one the state still has ---

  test('a tap on the edge in the middle of its spring-back holds it where it is drawn, and lets it go on to the minimum', async ({ page }) => {
    await record(page, { convo: '.s-convo', edge: '.s-body > .k-split' });
    await script(page, [...pull(200), { wait: 5 }, { mark: 'press' }, { down: 0 }, { wait: 3 }, { up: true }, { wait: 70 }]);
    const r = await stopRecording(page), w = widths(r), p = frameOf(r, 'press');
    expect(w[p - 1], 'caught on its way back').toBeGreaterThan(285);
    expect(w[p - 1], 'caught on its way back').toBeLessThan(316);
    const stepBefore = biggest(steps(w.slice(p - 5, p)));
    expect(biggest(steps(w.slice(p - 1, p + 4))), 'the press moves nothing more than the spring would have in that frame').toBeLessThanOrEqual(stepBefore + 0.6);
    expect(w.slice(p + 1, p + 4).map((x) => Math.round(x * 10)), 'held where it is drawn while the pointer is down').toEqual(Array(3).fill(Math.round(w[p + 1] * 10)));
    const after = w.slice(p + 3);
    expect(biggest(steps(after)), 'the spring goes on from there: no step larger than its speed').toBeLessThanOrEqual(stepBefore + 0.6);
    expect(Math.max(...after), 'and does not go to the width the state had before the drag (420)').toBeLessThanOrEqual(320.5);
    expect(steps(after).every((s) => s > -0.01), 'only one way').toBe(true);
    expect(w[w.length - 1]).toBe(320);
    noLongTask(r);
  });

  test('a tap on the edge in the middle of a fold lets the fold go on from where it is drawn', async ({ page }) => {
    await record(page, { convo: '.s-convo', rail: '.s-body > .k-rail', edge: '.s-body > .k-split' });
    await script(page, [...pull(300), { wait: 6 }, { mark: 'press' }, { down: 0 }, { wait: 3 }, { up: true }, { wait: 70 }]);
    const r = await stopRecording(page), w = widths(r), p = frameOf(r, 'press');
    expect(w[p - 1], 'caught on its way to the rail').toBeGreaterThan(60);
    expect(w[p - 1], 'caught on its way to the rail').toBeLessThan(250);
    const stepBefore = biggest(steps(w.slice(p - 5, p)));
    const o = series(r.frames, 'convo', (l) => l.o);
    expect(Math.abs(w[p + 1] - w[p - 1]), 'the press moves nothing more than the spring would have').toBeLessThanOrEqual(stepBefore + 0.6);
    expect(biggest(steps(w.slice(p + 3).filter((x) => x > 0))), 'the fold goes on at the speed it had').toBeLessThanOrEqual(stepBefore + 0.6);
    await expect(rail(page)).toBeVisible();
    await expect(convo(page)).toBeHidden();
    expect(Math.min(...o.slice(p + 3)), 'the pane goes on clearing').toBeLessThan(0.1);
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('studio-pane-chat')))!)).toMatchObject({ fold: 'a' });
    noLongTask(r);
  });

  test('an arrow key in the middle of a spring steps from the width drawn', async ({ page }) => {
    await record(page, { convo: '.s-convo', edge: '.s-body > .k-split' });
    await script(page, [...pull(200), { wait: 5 }, { mark: 'press' }, { key: 'ArrowRight', shift: true }, { wait: 40 }]);
    const r = await stopRecording(page), w = widths(r), p = frameOf(r, 'press');
    expect(w[p - 1], 'on its way back').toBeGreaterThan(285);
    expect(w[p - 1], 'on its way back').toBeLessThan(316);
    const stepBefore = biggest(steps(w.slice(p - 5, p)));
    expect(w[p] - w[p - 1], 'one step of 64 px from where it was drawn (not from the width the state had: 420 + 64)').toBeGreaterThan(64 - stepBefore - 1);
    expect(w[p] - w[p - 1]).toBeLessThan(64 + stepBefore + 1);
    expect(new Set(w.slice(p).map((x) => Math.round(x))).size, 'at once, and there it stays: a key does not animate').toBe(1);
    expect(Math.round(w[p]), 'and it is the width the state has now').toBe(Math.round(await look(page)));
    noLongTask(r);
  });

  test('catching the edge in the middle of a fold takes it from where it is drawn: the pane comes back up under the hand, and the drag back is 1:1', async ({ page }) => {
    await record(page, { convo: '.s-convo', rail: '.s-body > .k-rail', edge: '.s-body > .k-split' });
    const back = Array.from({ length: 10 }, (_, i) => [{ move: 12 * (i + 1) }, { wait: 1 }] as Act[]).flat();
    await script(page, [...pull(300), { wait: 8 }, { mark: 'press' }, { down: 0 }, { wait: 4 }, ...back, { wait: 12 }, { mark: 'let go' }, { up: true }, { wait: 70 }]);
    const r = await stopRecording(page), w = widths(r), o = series(r.frames, 'convo', (l) => l.o), p = frameOf(r, 'press'), q = frameOf(r, 'let go');
    const a0 = w[p + 1];   // where the hand took it
    expect(a0, 'caught on its way to the rail, under half the minimum').toBeGreaterThan(60);
    expect(a0).toBeLessThan(159);
    const stepBefore = biggest(steps(w.slice(p - 5, p)));
    expect(Math.abs(a0 - w[p - 1]), 'the first frame of the grab: no jump out to the band (the old one went from ~140 to ~256)').toBeLessThanOrEqual(2 * stepBefore + 0.6);
    expect(biggest(steps(w.slice(p + 1, p + 4))), 'and the edge stays where it was taken until the hand moves').toBeLessThanOrEqual(0.01);
    expect(o[p - 1], 'the pane was clearing').toBeLessThan(0.6);
    expect(o.slice(p).every((x, i, a) => i === 0 || x >= a[i - 1] - 0.01), 'and from the grab its opacity only goes back up: never left at nothing under the hand').toBe(true);
    expect(Math.min(...o.slice(p + 2)), 'not nothing under the hand').toBeGreaterThan(Math.min(0.1, o[p - 1] - 0.01));
    expect(o[q], 'and it is all there by the time it is let go').toBeGreaterThan(0.98);
    expect(biggest(steps(w.slice(p + 1, q))), 'the drag back is 1:1, 12 px a frame').toBeLessThanOrEqual(12.6);
    expect(w[q] - a0, 'the whole way back, from where it was drawn (120 px of hand, 1:1)').toBeGreaterThan(120 - 1);
    expect(w[q] - a0).toBeLessThan(120 + 1);
    expect(biggest(steps(w.slice(q))), 'let go in the middle of the free zone, it springs to the minimum with no step larger than its speed').toBeLessThanOrEqual(biggest(steps(w.slice(q - 2, q))) + 40);
    await expect(convo(page)).toBeVisible();
    await expect.poll(() => look(page)).toBe(320);
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('studio-pane-chat')))!)).toMatchObject({ fold: null, w: 320 });
    noLongTask(r);
  });

  test('a second toggle in the middle of a spring goes on at the speed it had; one that turns it round does it without a step', async ({ page }) => {
    await page.getByRole('button', { name: 'Layout' }).click();
    const item = page.getByRole('menuitemcheckbox', { name: 'Conversation' });
    await expect(item).toBeVisible();
    await sleep(300);
    const toggle = '[role="menuitemcheckbox"]', text = 'Conversation';
    await record(page, { convo: '.s-convo', rail: '.s-body > .k-rail', edge: '.s-body > .k-split' });
    await script(page, [{ click: toggle, text }, { wait: 9 }, { mark: 'again' }, { click: toggle, text }, { wait: 70 }]);       // fold, and fold once more in the middle of it
    let r = await stopRecording(page), w = widths(r), p = frameOf(r, 'again');
    await expect(rail(page)).toBeVisible();
    const sp = steps(w);
    expect(Math.abs(sp[p - 1]), 'it is going fast when it is toggled again').toBeGreaterThan(6);
    expect(Math.abs(sp[p]) / Math.abs(sp[p - 1]), 'and it goes on at that speed, it does not stop and start again').toBeGreaterThan(0.75);
    expect(Math.abs(sp[p]) / Math.abs(sp[p - 1])).toBeLessThan(1.25);
    expect(Math.min(...w.slice(p).filter((x) => x > 0)), 'and arrives at the rail without going under it').toBeGreaterThanOrEqual(39.9);
    // open it (the rail), and in the middle of that fold it again: turned round from the width drawn, with the speed it had
    await record(page, { convo: '.s-convo', rail: '.s-body > .k-rail', edge: '.s-body > .k-split' });
    await script(page, [{ click: '.s-body > .k-rail:not([hidden])' }, { wait: 7 }, { mark: 'round' }, { click: toggle, text }, { wait: 80 }]);
    r = await stopRecording(page); w = widths(r); p = frameOf(r, 'round');
    const st = steps(w), around = st.slice(p - 3, p + 4);
    expect(Math.abs(st[p - 1]), 'opening, at speed').toBeGreaterThan(6);
    expect(biggest(around), 'turning round does not go faster than it was going').toBeLessThanOrEqual(biggest(st.slice(p - 6, p)) + 0.6);
    expect(Math.max(...around.slice(1).map((s, i) => Math.abs(s - around[i]))), 'and each frame changes the speed gently: a spring, not a hitch').toBeLessThan(Math.abs(st[p - 1]) * 0.8);
    await expect(rail(page)).toBeVisible();
    noLongTask(r);
  });

  test('a double-click springs it back to the default; the arrow keys, Enter and a key-opened rail move it with no animation at all', async ({ page }) => {
    const g = await grip(page);
    await page.mouse.move(g.x, g.y);
    await page.mouse.down();
    await page.mouse.move(g.x + 80, g.y, { steps: 4 });
    await page.mouse.up();
    expect(await look(page)).toBe(500);
    await record(page, { convo: '.s-convo', edge: '.s-body > .k-split' });
    await edge(page).dblclick();
    await expect.poll(() => look(page), { timeout: 5000 }).toBe(420);
    await sleep(100);
    let r = await stopRecording(page);
    let w = widths(r);
    const way = w.filter((x) => x > 421 && x < 499);
    expect(way.length, 'by a spring: through widths in between').toBeGreaterThan(3);
    expect(Math.min(...w), 'critically damped: never under the default').toBeGreaterThanOrEqual(419.9);
    onlyMoves(r, 'convo');
    noLongTask(r);
    // keys
    await edge(page).focus();
    await record(page, { convo: '.s-convo', edge: '.s-body > .k-split' });
    await page.keyboard.press('ArrowRight');
    await sleep(250);
    r = await stopRecording(page);
    w = widths(r);
    expect(w.filter((x) => x > 420.5 && x < 435.5), 'one jump from 420 to 436, nothing in between').toEqual([]);
    expect(await look(page)).toBe(436);
    await record(page, { convo: '.s-convo', rail: '.s-body > .k-rail', edge: '.s-body > .k-split' });
    await page.keyboard.press('Enter');                      // folds it: at once
    await expect(rail(page)).toBeVisible();
    await sleep(250);
    r = await stopRecording(page);
    expect(widths(r).filter((x) => x > 40.5 && x < 435.5), 'no width in between').toEqual([]);
    await record(page, { convo: '.s-convo', rail: '.s-body > .k-rail', edge: '.s-body > .k-split' });
    await rail(page).focus();
    await page.keyboard.press('Enter');                      // a key opens it: at once (the pane fades in, it does not slide)
    await expect(convo(page)).toBeVisible();
    await sleep(300);
    r = await stopRecording(page);
    expect(widths(r).filter((x) => x > 40.5 && x < 435.5), 'a key opening the rail: no width in between').toEqual([]);
  });

  test('the rail opens it on a spring: critically damped, in one go, the pane fades in with a 2 px blur', async ({ page }) => {
    await page.getByRole('button', { name: 'Layout' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Conversation' }).click();        // pointer: folds on a spring
    await page.mouse.click(700, 500);
    await expect(rail(page)).toBeVisible({ timeout: 5000 });
    await sleep(400);
    await record(page, { convo: '.s-convo', edge: '.s-body > .k-split' });
    await rail(page).click();
    await expect.poll(() => look(page), { timeout: 5000 }).toBe(420);
    await sleep(150);
    const r = await stopRecording(page);
    const w = widths(r);
    expect(Math.max(...w), 'never past the width it opens to').toBeLessThanOrEqual(420.5);
    const grow = steps(w);
    expect(grow.every((s) => s > -0.01), 'only one way').toBe(true);
    expect(w.filter((x) => x > 60 && x < 400).length, 'through several widths').toBeGreaterThan(2);
    expect(Math.max(...series(r.frames, 'convo', (l) => l.blur)), 'the pane blurs in').toBeGreaterThan(0);
    expect(Math.max(...series(r.frames, 'convo', (l) => l.blur)), 'by 2 px').toBeLessThanOrEqual(2.01);
    onlyMoves(r, 'convo');
    noLongTask(r);
  });
});

/**
 * The edge between the map and the spec or checks panel (Build in Technical: the checks and the log, or the spec) is the hand's like the outer one. A view's own stylesheet must never
 * out-specify the split's (frame.css reads `--split-live` for every `[data-split]`): the edge then stays put for the whole drag and fold and jumps when the state lands.
 * A hand exactly as fast as the script says (one pointer event per animation frame), and the edge read in the frame of that event, after everything that draws in it has run (after-frame.ts).
 */
test.describe('the splitter inside the panel (Build, Technical: the checks and the log, and the spec)', () => {
  const LIMITS = { lo: 480, b: 320 };   // the map's minimum and the panel's, as the view sets them
  const RAIL = 40;
  type Row = { dx: number | null; left: number };
  type Geom = { base: number; a0: number; room: number };
  const geom = (page: Page, view: 'build') => page.evaluate((view): Geom => {
    const m = document.querySelector(`.s-${view}-map`)!.getBoundingClientRect(), b = document.querySelector(`.s-${view}-body`)!.getBoundingClientRect();
    return { base: m.left, a0: m.width, room: b.width };
  }, view);
  /** Presses the edge in frame 0, takes the pointer `dx[i]` from where it pressed in frame i + 1, lets go the frame after the last (`dx` is null from then on), and reads `after` more frames. */
  const handOn = async (page: Page, view: 'build', dx: number[], after: number) => {
    await page.evaluate(AFTER_FRAME);
    return page.evaluate(([view, dx, after]) => new Promise<Row[]>((done) => {
      const w = window as unknown as AfterFrames;
      const h = document.querySelector<HTMLElement>(`.s-${view}-body > .k-split`)!;
      const r0 = h.getBoundingClientRect(), x0 = r0.left + r0.width / 2, y = r0.top + 200;
      const fire = (type: string, x: number) => h.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 9, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
      const rows: (Row & { t: number })[] = [];
      let now: number | null = 0, i = 0;
      const hook = (t: number) => {
        const row = { t, dx: now, left: h.getBoundingClientRect().left };
        if (rows.length && rows[rows.length - 1].t === t) rows[rows.length - 1] = row; else rows.push(row);
      };
      w.__afterFrames!.add(hook);
      const frame = () => {
        if (i === 0) fire('pointerdown', x0);
        else if (i <= dx.length) { now = dx[i - 1]; fire('pointermove', x0 + now); }
        else if (i === dx.length + 1) { fire('pointerup', x0 + dx[dx.length - 1]); now = null; }
        if (++i <= dx.length + 1 + after) { requestAnimationFrame(frame); return; }
        requestAnimationFrame(() => requestAnimationFrame(() => { w.__afterFrames!.delete(hook); done(rows.map(({ dx, left }) => ({ dx, left }))); }));   // (the last frame's reading is made in a microtask after it)
      };
      requestAnimationFrame(frame);
    }), [view, dx, after] as const);
  };
  /** What is wrong with where the edge was drawn in the frames the hand held it: it is the hand's 1:1 (once the hand has moved 10 px) inside the minimums; past the map's minimum it is behind the hand, short of the minimum, and moves whenever the hand does. */
  const held = (rows: Row[], { base, a0, room }: Geom, lo: number, b: number) => {
    const bad: string[] = [], hi = room - 1 - b;
    let went = false;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], prev = rows[i - 1];
      if (r.dx === null) break;
      went ||= Math.abs(r.dx) >= 10;
      const to = went ? r.dx : 0, hand = a0 + to;
      if (hand >= lo && hand <= hi) { if (Math.abs(r.left - (base + hand)) > 1) bad.push(`frame ${i}: the hand is at ${Math.round(hand)}, the edge at ${Math.round(r.left - base)}`); }
      else if (hand < lo) {
        if (r.left < base + hand - 1 || r.left > base + lo + 1) bad.push(`frame ${i}: the hand is at ${Math.round(hand)} (minimum ${lo}), the edge at ${Math.round(r.left - base)}`);
        if (prev && prev.dx !== null && r.dx < prev.dx - 2 && !(r.left < prev.left - 0.01)) bad.push(`frame ${i}: the hand moved ${r.dx - prev.dx} px and the edge did not`);
      }
    }
    return bad;
  };
  const split = (rows: Row[]) => { const at = rows.findIndex((r) => r.dx === null); return { held: rows.slice(0, at), after: rows.slice(at - 1) }; };   // `after` begins with the last held frame

  for (const pane of ['checks', 'spec'] as const) {
    const view = 'build';
    test.describe(`${view}, ${pane}`, () => {
      const { lo, b } = LIMITS;
      test.beforeEach(async ({ page, request }) => {
        await inBuild(request, pane === 'spec' ? 'waiting' : 'live');
        await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
        await page.goto(`/p/harbour?view=${view}`);
        await expect(page.locator(`.s-${view}-body > .k-split`)).toBeVisible();
        await expect(page.locator(`.s-${view}-map .s-fm-board`)).toBeVisible();
        if (pane === 'spec') {   // the pane's own Seg turns it to the spec
          await page.locator('.s-build-side__head').getByRole('button', { name: 'Spec', exact: true }).click();
          await expect(page.locator('.s-build-side--spec')).toBeVisible();
        }
        await sleep(1800);   // the 1.6 s cooling of a page that has just been drawn is over
        await page.mouse.move(2, 700);
      });

      test('dragged inside the minimums the edge is under the hand in every frame, and let go it stays where it was let go: no slide, no jump', async ({ page }) => {
        const g = await geom(page, view);
        const rows = await handOn(page, view, [0, -6, -6, -30, -50, -70, -70, -20, 10, 25, ...Array(12).fill(25)], 40);   // at rest for 12 frames before it is let go: a hand still moving to the right is a flick, and a flick folds the panel
        expect(held(rows, g, lo, b), 'the edge follows the hand').toEqual([]);
        expect(rows.slice(0, 4).map((r) => Math.abs(r.left - g.base - g.a0) < 0.5), 'under 10 px it has not moved').toEqual([true, true, true, true]);
        const { held: hs, after } = split(rows), last = hs[hs.length - 1];
        expect(Math.round(last.left - g.base - g.a0), 'it went with the hand').toBe(25);
        expect(after.length).toBeGreaterThan(30);
        expect(Math.max(...after.map((r) => Math.abs(r.left - last.left))), 'after the release it is where it was drawn, in every frame').toBeLessThanOrEqual(1);
      });

      test('past the minimum it rubber-bands under the hand, and let go at rest it springs back from where it is drawn, never past the minimum', async ({ page }) => {
        const g = await geom(page, view), over = g.a0 - lo;
        const rows = await handOn(page, view, [0, -12, -12, -over / 2, -over, -over - 20, -over - 50, -over - 80, ...Array(12).fill(-over - 80)], 90);
        expect(held(rows, g, lo, b), 'the edge follows the hand').toEqual([]);
        const { held: hs, after } = split(rows), last = hs[hs.length - 1];
        expect(last.left, 'it is narrowed a little').toBeLessThan(g.base + lo - 5);
        expect(last.left, 'but never follows all the way').toBeGreaterThan(g.base + lo - 100);
        const back = steps(after.map((r) => r.left));
        expect(Math.abs(back[0]), 'after the release it moves on from where it was drawn (the hand was at rest)').toBeLessThan(3);
        expect(back.every((s) => s >= -0.01), 'it only goes one way').toBe(true);
        expect(back.filter((s) => s > 0.5).length, 'over several frames').toBeGreaterThan(5);
        expect(Math.max(...after.map((r) => r.left)), 'critically damped: never past the minimum').toBeLessThanOrEqual(g.base + lo + 0.5);
        expect(after[after.length - 1].left, 'and it arrives').toBeCloseTo(g.base + lo, 0);
      });

      test('let go past half the minimum it folds from where it is drawn: the edge goes to the rail on a spring, in one direction, with no jump', async ({ page }) => {
        const g = await geom(page, view), over = g.a0 - lo, deep = g.a0 - lo / 2 + 30;
        const rows = await handOn(page, view, [0, -12, -12, -over / 2, -over, -deep, -deep - 40, ...Array(12).fill(-deep - 40)], 90);
        expect(held(rows, g, lo, b), 'the edge follows the hand').toEqual([]);
        const { held: hs, after } = split(rows), last = hs[hs.length - 1];
        expect(last.left, 'it is held short of the minimum, not folded under the hand').toBeGreaterThan(g.base + lo - 120);
        const go = steps(after.map((r) => r.left));
        expect(Math.abs(go[0]), 'it begins from where it was drawn').toBeLessThan(3);
        expect(go.every((s) => s <= 0.01), 'it only goes one way').toBe(true);
        expect(Math.max(...go.map(Math.abs)), 'in no frame does it jump').toBeLessThan(90);
        expect(go.filter((s) => s < -0.5).length, 'over several frames').toBeGreaterThan(5);
        expect(Math.min(...after.map((r) => r.left)), 'and stops at the rail’s width, not under it').toBeGreaterThanOrEqual(g.base + RAIL - 0.5);
        expect(after[after.length - 1].left, 'it arrives').toBeCloseTo(g.base + RAIL, 0);
      });

      test('a flick toward the fold folds it from where it is drawn, carrying its speed: the edge goes to the rail with no jump', async ({ page }) => {
        const g = await geom(page, view);
        const rows = await handOn(page, view, [0, -40, -80, -120, -160, -200, -240], 90);
        expect(held(rows, g, lo, b), 'the edge follows the hand').toEqual([]);
        const { after } = split(rows);
        const go = steps(after.map((r) => r.left));
        expect(Math.abs(go[0]), 'it begins from where it was drawn, at the speed the hand had').toBeLessThan(60);
        expect(go.every((s) => s <= 0.01), 'it only goes one way').toBe(true);
        expect(Math.max(...go.map(Math.abs)), 'in no frame does it jump').toBeLessThan(120);
        expect(after[after.length - 1].left, 'it arrives at the rail').toBeCloseTo(g.base + RAIL, 0);
      });
    });
  }
});

test.describe('menus and popovers', () => {
  test.beforeEach(async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await ready(page);
  });

  /** Opens a floating panel with the pointer and closes it by clicking elsewhere, recording both; then a key opens it, and Esc closes it. */
  async function floats(page: Page, trigger: Locator, panelSel: string) {
    const open = await trigger.boundingBox();
    await record(page, { p: panelSel });
    await trigger.click();
    await expect(page.locator(panelSel)).toHaveAttribute('data-open', '');
    await sleep(350);
    const opening = await stopRecording(page);
    const box = (await page.locator(panelSel).boundingBox())!;
    await record(page, { p: panelSel });
    await elsewhere(page);        // (not in the running app's frame, which is a document of its own: a click in it is another test)
    await expect(page.locator(panelSel)).not.toHaveAttribute('data-open', '');
    await sleep(350);
    const closing = await stopRecording(page);
    await trigger.focus();
    await record(page, { p: panelSel });
    await page.keyboard.press('Enter');
    await expect(page.locator(panelSel)).toHaveAttribute('data-open', '');
    await sleep(250);
    const keyed = await stopRecording(page);
    await record(page, { p: panelSel });
    await page.keyboard.press('Escape');
    await expect(page.locator(panelSel)).not.toHaveAttribute('data-open', '');
    await sleep(250);
    const keyedOut = await stopRecording(page);
    return { open: open!, box, opening, closing, keyed, keyedOut };
  }

  const check = (m: Awaited<ReturnType<typeof floats>>) => {
    const { opening, closing, keyed, keyedOut } = m;
    // it grows from its trigger: the origin is where the trigger sits along its top edge
    const origin = opening.frames.map((f) => f.at.p).find((l) => l && l.visible && l.o > 0.5)!.origin;
    const [ox, oy] = origin.split(' ').map(parseFloat);
    expect(oy, 'along its top edge').toBe(0);
    const centre = m.open.x + m.open.width / 2 - m.box.x;
    expect(Math.abs(ox - Math.min(Math.max(centre, 12), m.box.width - 12)), `from the trigger’s middle (${centre.toFixed(0)}), not the panel’s`).toBeLessThanOrEqual(3);
    // comes in within 200 ms on an ease-out, goes out faster
    const inn = [...durations(opening, 'p', 'opacity'), ...durations(opening, 'p', 'transform')], out = [...durations(closing, 'p', 'opacity'), ...durations(closing, 'p', 'transform')];
    expect(inn.length, 'it animates in').toBeGreaterThan(0);
    expect(maxOf(inn), 'in within 200 ms').toBeLessThanOrEqual(200);
    expect(maxOf(out), 'out faster than it came in').toBeLessThan(maxOf(inn));
    for (const e of easings(opening, 'p', 'transform')) expect(easesOut(e), `ease-out in: ${e}`).toBe(true);
    // part of the way: opacity and scale are between their ends in some frame
    expect(midway(opening.frames, 'p', (l) => l.o, 0.04, 0.96).length, 'a frame part of the way in').toBeGreaterThan(0);
    expect(midway(closing.frames, 'p', (l) => l.o, 0.04, 0.96).length, 'a frame part of the way out').toBeGreaterThan(0);
    const scale = series(opening.frames, 'p', (l) => l.sx);
    expect(Math.min(...scale), 'it starts at .97').toBeGreaterThanOrEqual(0.969);
    expect(Math.max(...scale), 'and ends at 1').toBeGreaterThan(0.999);
    onlyMoves(opening, 'p'); onlyMoves(closing, 'p');
    noLongTask(opening); noLongTask(closing);
    // a key: no motion at all, in or out
    expect(animated(keyed, 'p'), 'opened from the keyboard: nothing animates').toEqual([]);
    expect(midway(keyed.frames, 'p', (l) => l.o, 0.01, 0.99), 'opened from the keyboard: never part of the way').toEqual([]);
    expect(animated(keyedOut, 'p'), 'closed from the keyboard: nothing animates').toEqual([]);
    expect(midway(keyedOut.frames, 'p', (l) => l.o, 0.01, 0.99)).toEqual([]);
  };

  test('a menu grows from its trigger, opens within 200 ms on an ease-out, closes faster, and a key opens and closes it with no motion', async ({ page }) => {
    const m = await floats(page, page.getByRole('button', { name: 'Layout' }), '.k-topbar__right .k-menu-anchor:has([aria-label="Layout"]) .k-menu');
    check(m);
  });

  test('the account menu, at the other end of the bar, grows from its own trigger', async ({ page }) => {
    const m = await floats(page, page.getByRole('button', { name: 'Account' }), '.k-topbar__right .k-menu-anchor:has([aria-label="Account"]) .k-menu');
    check(m);
  });

  test('the versions popover grows from its trigger the same way', async ({ page }) => {
    const m = await floats(page, page.getByRole('button', { name: 'Versions' }), '.k-versions');
    check(m);
  });

  // the running app is a document of its own: a press in it never reaches this one, the window loses focus to the frame instead (menu.tsx)
  const layout = '.k-topbar__right .k-menu-anchor:has([aria-label="Layout"]) .k-menu';

  test('a click inside the preview frame with a menu open closes it, animated (a pointer did it)', async ({ page }) => {
    await expect(page.locator('iframe')).toBeVisible();
    await page.getByRole('button', { name: 'Layout' }).click();
    await expect(page.locator(layout)).toHaveAttribute('data-open', '');
    await sleep(350);
    await record(page, { p: layout });
    await page.frameLocator('iframe').locator('body').click({ position: { x: 20, y: 20 } });
    await expect(page.locator(layout)).not.toHaveAttribute('data-open', '');
    await sleep(350);
    const r = await stopRecording(page);
    expect(midway(r.frames, 'p', (l) => l.o, 0.04, 0.96).length, 'it fades out: a frame part of the way').toBeGreaterThan(0);
    expect(maxOf(durations(r, 'p', 'opacity')), 'in a quick fade').toBeLessThanOrEqual(200);
    onlyMoves(r, 'p'); noLongTask(r);
  });

  test('a Tab into the preview frame with a menu open closes it at once (a key did it)', async ({ page }) => {
    await expect(page.locator('iframe')).toBeVisible();
    await page.getByRole('button', { name: 'Layout' }).click();            // opened by a pointer
    await expect(page.locator(layout)).toHaveAttribute('data-open', '');
    await sleep(350);
    // focus goes to what comes just before the frame in the tab order (the menu stays open: nothing pressed), and Tab goes into the frame
    await page.evaluate(() => {
      const tabbable = [...document.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, iframe, [tabindex]:not([tabindex="-1"])')].filter((el) => el.getClientRects().length && !el.closest('.k-menu'));
      tabbable[tabbable.findIndex((el) => el instanceof HTMLIFrameElement) - 1].focus();
    });
    await expect(page.locator(layout)).toHaveAttribute('data-open', '');
    await record(page, { p: layout });
    await page.keyboard.press('Tab');
    await expect.poll(() => page.evaluate(() => document.activeElement instanceof HTMLIFrameElement), { message: 'Tab reached the preview frame' }).toBe(true);
    await expect(page.locator(layout)).not.toHaveAttribute('data-open', '');
    await sleep(350);
    const r = await stopRecording(page);
    expect(midway(r.frames, 'p', (l) => l.o, 0.01, 0.99), 'it is gone at once: never part of the way').toEqual([]);
    expect(animated(r, 'p'), 'nothing animates').toEqual([]);
  });
});

test.describe('dialogs', () => {
  test.beforeEach(async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await ready(page);
  });

  /** A dialog's scrim and panel: in within 200 ms on an ease-out (scale .96 and a fade), out faster. */
  const checkDialog = (inn: Recording, out: Recording, trigger: { x: number; y: number }, down = true) => {
    // it grows from what was pressed: the origin of its scale is that control's middle, on the panel
    const shown = inn.frames.map((f) => f.at.panel).filter((l) => l && l.visible && l.o > 0.3), end = inn.frames[inn.frames.length - 1].at.panel!;
    const [ox, oy] = end.origin.split(' ').map(parseFloat);      // (the panel may grow while its numbers arrive: the origin follows its size, so it is read at the end)
    expect(Math.abs(ox - (trigger.x - end.x)), `from the pressed control's middle across (${(trigger.x - end.x).toFixed(0)})`).toBeLessThanOrEqual(4);
    expect(shown.length).toBeGreaterThan(0);
    if (down) expect(Math.abs(oy - (trigger.y - end.y)), `from the pressed control's middle down (${(trigger.y - end.y).toFixed(0)})`).toBeLessThanOrEqual(4);
    const din = [...durations(inn, 'panel', 'opacity'), ...durations(inn, 'panel', 'transform')], dout = [...durations(out, 'panel', 'opacity'), ...durations(out, 'panel', 'transform')];
    expect(din.length, 'it animates in').toBeGreaterThan(0);
    expect(maxOf(din), 'in within 200 ms').toBeLessThanOrEqual(200);
    expect(maxOf(dout), 'out faster than it came in').toBeLessThan(maxOf(din));
    for (const e of easings(inn, 'panel', 'transform')) expect(easesOut(e), `ease-out in: ${e}`).toBe(true);
    expect(midway(inn.frames, 'panel', (l) => l.o, 0.04, 0.96).length, 'a frame part of the way in').toBeGreaterThan(0);
    expect(midway(out.frames, 'panel', (l) => l.o, 0.04, 0.96).length, 'a frame part of the way out').toBeGreaterThan(0);
    const s = series(inn.frames, 'panel', (l) => l.sx);
    expect(Math.min(...s), 'it starts at .96').toBeGreaterThanOrEqual(0.959);
    expect(Math.max(...s)).toBeGreaterThan(0.999);
    expect(midway(inn.frames, 'scrim', (l) => l.o, 0.04, 0.96).length, 'the backdrop fades with it').toBeGreaterThan(0);
    for (const r of [inn, out]) { onlyMoves(r, 'panel'); onlyMoves(r, 'scrim'); noLongTask(r); }
  };

  test('Usage comes in within 200 ms (scale .96 and a fade, ease-out) and goes out faster, from a pointer', async ({ page }) => {
    await page.locator('.k-topbar__crumb').click();
    await sleep(300);
    const targets = { scrim: '.k-dialog:has(.s-usage)', panel: '.k-dialog__panel.s-usage' };
    const row = page.getByText('Usage', { exact: true }).first(), rb = (await row.boundingBox())!;
    await record(page, targets);
    await row.click();
    await expect(page.locator('.k-dialog:has(.s-usage)')).toHaveAttribute('data-open', '');
    await sleep(500);
    const inn = await stopRecording(page);
    await record(page, targets);
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('.k-dialog:has(.s-usage)')).not.toHaveAttribute('data-open', '');
    await sleep(400);
    const out = await stopRecording(page);
    checkDialog(inn, out, { x: rb.x + rb.width / 2, y: rb.y + rb.height / 2 });
  });

  test('Usage starts to come in on the press frame (the closed style is computed in that frame, not two frames later)', async ({ page }) => {
    await page.locator('.k-topbar__crumb').click();
    await sleep(300);
    await record(page, { panel: '.k-dialog__panel.s-usage' });
    await page.evaluate(() => {
      const m = (window as unknown as { __motion: { t0: number; marks: Record<string, number> } }).__motion;
      const row = [...document.querySelectorAll<HTMLElement>('.k-menu__item')].find((el) => el.textContent?.trim().startsWith('Usage'))!;
      m.marks.press = performance.now() - m.t0;
      row.click();
    });
    await expect(page.locator('.k-dialog:has(.s-usage)')).toHaveAttribute('data-open', '');
    await sleep(400);
    const r = await stopRecording(page), at = frameOf(r, 'press');
    // from the first frame the sheet is in the page (mounting it is the page's own work, which a loaded machine stretches) to the first frame it is seen: the transition begins at its start
    // value in the first frame after the sheet is drawn, and has moved in the next. Waiting two animation frames before opening it made that three or four.
    const exists = r.frames.findIndex((f, i) => i >= at && f.at.panel), seen = r.frames.findIndex((f, i) => i >= at && (f.at.panel?.o ?? 0) > 0.02);
    expect(exists, 'the sheet was mounted by the press').toBeGreaterThanOrEqual(0);
    expect(seen - exists, 'seen to come in two frames after it is drawn at the latest').toBeLessThanOrEqual(2);
  });

  test('a key opens and closes a dialog with no motion at all', async ({ page }) => {
    await page.locator('.k-topbar__crumb').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.k-switcher .k-menu__item', { hasText: 'Usage' })).toBeVisible();
    await sleep(300);
    const targets = { scrim: '.k-dialog:has(.s-usage)', panel: '.k-dialog__panel.s-usage' };
    await record(page, targets);
    const picked = page.locator('.k-switcher .k-menu__item[aria-selected="true"]');
    for (let i = 0; i < 14; i++) {                         // arrow down to the row (the list is a combobox's options)
      await page.keyboard.press('ArrowDown');
      if ((await picked.count()) && /Usage/.test(await picked.first().innerText())) break;
    }
    await page.keyboard.press('Enter');
    await expect(page.locator('.k-dialog:has(.s-usage)')).toHaveAttribute('data-open', '');
    await sleep(500);
    const inn = await stopRecording(page);
    expect(animated(inn, 'panel'), 'opened from the keyboard: nothing animates').toEqual([]);
    expect(midway(inn.frames, 'panel', (l) => l.o, 0.01, 0.99), 'never part of the way').toEqual([]);
    await record(page, targets);
    await page.keyboard.press('Escape');
    await expect(page.locator('.k-dialog:has(.s-usage)')).not.toHaveAttribute('data-open', '');
    await sleep(400);
    const out = await stopRecording(page);
    expect(animated(out, 'panel'), 'closed from the keyboard: nothing animates').toEqual([]);
    expect(midway(out.frames, 'panel', (l) => l.o, 0.01, 0.99)).toEqual([]);
  });

  test('Restore (the confirm dialog) does the same', async ({ page, request }) => {
    await scenario(request, 'LIVE', { changes: true });
    await page.goto('/p/harbour');
    await ready(page);
    await page.getByRole('button', { name: 'Versions' }).click();
    const targets = { scrim: '.k-dialog:has([role="alertdialog"])', panel: '.k-dialog__panel[role="alertdialog"]' };
    await sleep(300);
    await record(page, targets);
    const restore = page.getByRole('dialog', { name: 'Versions' }).locator('.k-versions__row').nth(2).getByRole('button', { name: 'Restore to before this' });
    await restore.hover();
    const rb = (await restore.boundingBox())!;
    await restore.click();
    await expect(page.locator('.k-dialog:has([role="alertdialog"])')).toHaveAttribute('data-open', '');
    await sleep(500);
    const inn = await stopRecording(page);
    await record(page, targets);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('.k-dialog:has([role="alertdialog"])')).not.toHaveAttribute('data-open', '');
    await sleep(400);
    const out = await stopRecording(page);
    checkDialog(inn, out, { x: rb.x + rb.width / 2, y: rb.y + rb.height / 2 });
  });
});

test.describe('toasts', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/dev/kiln');
    await expect(page.locator('#toast')).toBeVisible();
    await sleep(600);
  });
  const spawn = (page: Page, kind: string) => page.locator('#toast').getByRole('button', { name: kind, exact: true }).click();

  test('a toast comes in from below and goes out the way it came in; the others slide into the room', async ({ page }) => {
    await record(page, { t: '.k-toast', first: '.k-toast:nth-child(1)', second: '.k-toast:nth-child(2)' });
    await spawn(page, 'Error');
    await sleep(500);
    await spawn(page, 'Success');
    await sleep(500);
    const inn = await stopRecording(page);
    const enter = series(inn.frames, 'second', (l) => l.ty).filter((v) => v > 0.5);
    expect(enter.length, 'a frame part of the way in').toBeGreaterThan(0);
    expect(maxOf(enter), 'it starts below (24 px)').toBeLessThanOrEqual(24.01);
    expect(maxOf(enter)).toBeGreaterThan(18);
    expect(midway(inn.frames, 'second', (l) => l.o, 0.04, 0.96).length).toBeGreaterThan(0);
    const slid = series(inn.frames, 'first', (l) => l.slide).filter((v) => Math.abs(v) > 0.5);
    expect(slid.length, 'the first toast slides up into its place').toBeGreaterThan(1);
    expect(Math.min(...slid), 'up').toBeGreaterThan(0);                  // translate: it starts below its new place and comes up to it
    await record(page, { x: '.k-toast[data-exit]' });
    await page.locator('.k-toast').first().getByRole('button', { name: 'Dismiss' }).click();
    await sleep(500);
    const out = await stopRecording(page);
    const moveOut = series(out.frames, 'x', (l) => l.ty);
    expect(Math.max(...moveOut), 'it leaves below, the way it came in').toBeGreaterThan(5);
    expect(Math.min(...moveOut), 'and never above').toBeGreaterThanOrEqual(-0.5);
    onlyMoves(inn, 'first'); onlyMoves(inn, 'second'); onlyMoves(out, 'x'); noLongTask(inn); noLongTask(out);
  });

  test('it enters and exits in the same direction, and the exit is the quicker', async ({ page }) => {
    await record(page, { t: '.k-toast' });
    await spawn(page, 'Error');
    await sleep(500);
    await page.locator('.k-toast').getByRole('button', { name: 'Dismiss' }).click();
    await sleep(500);
    const r = await stopRecording(page);
    const tr = (r.anims.t ?? []).filter((a) => a.props.includes('transform') && a.duration > 1);
    expect(tr.length).toBeGreaterThanOrEqual(2);
    expect(tr[tr.length - 1].duration, 'the exit is quicker than the enter').toBeLessThan(tr[0].duration);
    const ys = series(r.frames, 't', (l) => l.ty);
    expect(Math.min(...ys), 'never above its place').toBeGreaterThanOrEqual(-0.5);
    expect(Math.max(...ys), 'in and out, below').toBeGreaterThan(5);
  });

  /** Presses a toast and moves along `path` (x offsets from the press) with `pause` ms between moves; returns the toast's drawn translation at each. */
  async function drag(page: Page, path: number[], pause = 40) {
    const b = (await page.locator('.k-toast').last().boundingBox())!, y = b.y + b.height / 2, x0 = b.x + 60;
    await page.mouse.move(x0, y);
    await page.mouse.down();
    const seen: number[] = [];
    for (const dx of path) {
      await page.mouse.move(x0 + dx, y);
      await sleep(pause);
      seen.push(await page.evaluate(() => { const t = document.querySelector('.k-toast:last-child'); const m = t ? getComputedStyle(t).transform : 'none'; return m === 'none' ? 0 : new DOMMatrix(m).m41; }));
    }
    return { seen, x0, y };
  }

  test('a swipe follows the pointer 1:1 after 10 px (the grab offset kept), and a slow, short one springs back, critically damped', async ({ page }) => {
    await spawn(page, 'Neutral');
    await expect(page.locator('.k-toast')).toHaveCount(1);
    await sleep(500);
    const { seen } = await drag(page, [4, 8, 14, 30, 50, 70]);
    expect(seen.slice(0, 2), 'under 10 px it has not moved').toEqual([0, 0]);
    expect(seen[2], 'at the first move past 10 px it is with the pointer').toBeCloseTo(14, 0);
    expect(seen.slice(3), 'then 1:1').toEqual([30, 50, 70].map((v) => expect.closeTo(v, 0)));
    await expect(page.locator('.k-toast')).toHaveAttribute('data-swiping', '');          // pressed: the timer is held and nothing eases it
    await expect(page.locator('.k-toast')).toHaveAttribute('data-held', '');
    await sleep(150);                           // slow and short: let go at rest at 70 px (the 40% line of a 280 px toast is 112)
    await record(page, { t: '.k-toast' });
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.k-toast')!).transform), { timeout: 5000 }).toBe('none');
    const r = await stopRecording(page);
    const x = series(r.frames, 't', (l) => l.tx);
    await expect(page.locator('.k-toast')).toHaveCount(1);
    expect(x[x.length - 1], 'it is back in its place').toBe(0);
    expect(Math.max(...x), 'springing back never goes past where it was let go').toBeLessThanOrEqual(70.5);
    expect(Math.min(...x), 'critically damped: no overshoot to the other side').toBeGreaterThanOrEqual(-0.5);
    expect(x.filter((v) => v > 1 && v < 69).length, 'it comes back over several frames').toBeGreaterThan(3);
    const down = steps(x.slice(x.findIndex((v) => v > 60)));
    expect(Math.max(...down.map((d) => -d)), 'and eases in: the first step is not the biggest').toBeGreaterThan(-down[0]);
    onlyMoves(r, 't');
    noLongTask(r);
    await expect(page.locator('.k-toast'), 'the pointer is still over it: the timer is still held').toHaveAttribute('data-held', '');
    await page.mouse.move(20, 20);
    await expect(page.locator('.k-toast'), 'and goes on when the pointer leaves').not.toHaveAttribute('data-held', '');
  });

  test('pulled to the left it rubber-bands; a fast, short flick to the right is carried off by its speed (the projected endpoint counts)', async ({ page }) => {
    await spawn(page, 'Neutral');
    await sleep(500);
    const { seen, x0, y } = await drag(page, [-4, -14, -40, -80, -120, -160]);
    const left = seen.slice(2);
    expect(left.every((v) => v < 0), 'to the left it moves the other way').toBe(true);
    for (let i = 1; i < left.length; i++) expect(left[i - 1] - left[i], `it resists: less than the pointer's 40 at step ${i}`).toBeLessThan(40);
    expect(Math.abs(left[left.length - 1]), 'and never follows all the way').toBeLessThan(120);
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.k-toast')!).transform), { timeout: 5000 }).toBe('none');
    await expect(page.locator('.k-toast')).toHaveCount(1);
    // a flick: 3 moves of 16 px, one a frame (about 960 px/s), let go while it is moving at 48 px: that is far short of the 40% line (a share of the toast's width, over 110 px), so
    // the speed alone carries it: the projected endpoint (about 480 px further) is what decides
    void x0; void y;
    const hand = await page.evaluate(() => new Promise<{ w: number; at: number; xs: number[] }>((done) => {
      const t = document.querySelector<HTMLElement>('.k-toast')!, r = t.getBoundingClientRect(), w = t.offsetWidth;
      let x = r.left + 60;
      const yy = r.top + r.height / 2, fire = (type: string) => t.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: yy, pointerId: 9, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
      fire('pointerdown');
      const xs: number[] = [];
      let i = 0;
      const frame = () => {
        if (i < 3) { x += 16; i++; fire('pointermove'); requestAnimationFrame(frame); return; }
        const read = () => { const m = getComputedStyle(t).transform; xs.push(m === 'none' ? 0 : new DOMMatrix(m).m41); };
        read();                                   // where it is when it is let go
        fire('pointerup');
        const tick = () => { read(); if (xs.length < 40 && t.isConnected) requestAnimationFrame(tick); else done({ w, at: xs[0], xs: xs.slice(1) }); };
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(frame);
    }));
    expect(hand.at, 'let go at about 48 px').toBeGreaterThan(44);
    expect(hand.at).toBeLessThan(52);
    expect(hand.at, 'which is short of the 40% line by more than half').toBeLessThan(0.2 * hand.w);
    expect(Math.max(...hand.xs), 'it is carried off to the right, past its width').toBeGreaterThan(250);
    const run = hand.xs.filter((v) => v > 0);
    expect(steps(run).filter((s) => s < -1), 'and never turns back').toEqual([]);
    await expect(page.locator('.k-toast')).toHaveCount(0);
  });

  test('hovering a toast holds its timer and its Undo bar; both go on from there when the pointer leaves', async ({ page }) => {
    await spawn(page, 'Undo');
    const t = page.locator('.k-toast');
    await expect(t).toHaveCount(1);
    await sleep(400);
    await t.hover();
    await expect(t).toHaveAttribute('data-held', '');
    const bar = () => page.evaluate(() => getComputedStyle(document.querySelector('.k-toast__bar')!).animationPlayState);
    expect(await bar()).toBe('paused');
    await sleep(6200);                          // longer than its 6 s
    await expect(t, 'still there after its time').toHaveCount(1);
    expect(await bar()).toBe('paused');
    await page.mouse.move(20, 20);
    await expect(t).not.toHaveAttribute('data-held', '');
    expect(await bar()).toBe('running');
    await expect(t, 'it goes when the time it had left is up').toHaveCount(0, { timeout: 8000 });
  });

  test('with three or more, the fourth takes the oldest’s place and the stack holds its order: three at most, newest at the bottom', async ({ page }) => {
    for (const k of ['Neutral', 'Success', 'Error', 'Undo']) { await spawn(page, k); await sleep(120); }
    const live = page.locator('.k-toast:not([data-exit])');
    await expect(live).toHaveCount(3);
    await expect(page.locator('.k-toast')).toHaveCount(3, { timeout: 2000 });         // the oldest has left
    const ys = await page.locator('.k-toast').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    expect(ys, 'newest at the bottom').toEqual([...ys].sort((a, b) => a - b));
    await sleep(500);
    const b = await page.locator('.k-toast').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.top, r.bottom]; }));
    for (let i = 1; i < b.length; i++) expect(b[i][0] - b[i - 1][1], 'an 8 px gap between them').toBeCloseTo(8, 0);
    // a swipe on the middle one does not disturb the others
    const mid = (await page.locator('.k-toast').nth(1).boundingBox())!;
    await page.mouse.move(mid.x + 60, mid.y + mid.height / 2);
    await page.mouse.down();
    await page.mouse.move(mid.x + 200, mid.y + mid.height / 2, { steps: 5 });
    await sleep(100);
    const others = await page.locator('.k-toast').evaluateAll((els) => els.map((e) => getComputedStyle(e).transform));
    expect(others[0]).toBe('none');
    expect(others[2]).toBe('none');
    await page.mouse.up();
  });
});

test.describe('the segmented pill, and Simple to Technical', () => {
  test.beforeEach(async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await ready(page);
  });
  const detail = (page: Page) => page.locator('.k-topbar').getByRole('group', { name: 'Detail' });
  const pill = '.k-topbar__detail .k-seg__thumb';

  test('the pill slides to the item that was pressed (transform only, at once on the press); a key puts it there with no slide', async ({ page }) => {
    await page.goto('/');       // Home: the words it re-renders for Technical are few (the workspace's take 50 ms in dev, in the middle of the slide, and are not the pill's)
    await expect(page.locator('.k-ptile').first()).toBeVisible();
    await sleep(900);
    await record(page, { thumb: pill });
    await detail(page).getByRole('button', { name: 'Technical', exact: true }).click();
    await expect(detail(page).getByRole('button', { name: 'Technical', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await sleep(450);
    const r = await stopRecording(page);
    const x = series(r.frames, 'thumb', (l) => l.tx), at = series(r.frames, 'thumb', (l) => l.sx);
    expect(x[0], 'it starts on Simple').toBeLessThan(10);
    expect(x[x.length - 1], 'and ends on Technical').toBeGreaterThan(50);
    expect(steps(x).every((s) => s >= -0.01), 'one way').toBe(true);
    expect(x.filter((v) => v > 6 && v < 54).length, 'it is seen part of the way').toBeGreaterThan(0);
    expect(Math.min(...at), 'it takes the new item’s width as it goes (a scale from the old width)').toBeLessThan(1);
    expect(Math.abs(at[at.length - 1] - 1), 'and ends at its own').toBeLessThan(0.001);
    const d = durations(r, 'thumb', 'transform');
    expect(d.length).toBeGreaterThan(0);
    expect(maxOf(d), 'a short slide (160 ms)').toBeLessThanOrEqual(200);
    for (const e of easings(r, 'thumb', 'transform')) expect(easesOut(e), `ease-out: ${e}`).toBe(true);
    onlyMoves(r, 'thumb'); noLongTask(r);
    // from a key: no slide
    await detail(page).getByRole('button', { name: 'Technical', exact: true }).focus();
    await record(page, { thumb: pill });
    await page.keyboard.press('ArrowLeft');                 // the seg's arrow keys press the neighbour
    await expect(detail(page).getByRole('button', { name: 'Simple', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await sleep(350);
    const k = await stopRecording(page);
    expect(series(k.frames, 'thumb', (l) => l.tx).filter((v) => v > 4 && v < 56), 'a key: the pill is just there').toEqual([]);
    expect(animated(k, 'thumb')).toEqual([]);
  });

  test('an interrupted slide goes on from where the pill is drawn: it turns round, no frame jumps back', async ({ page }) => {
    await record(page, { thumb: pill });
    // both presses inside the page, 45 ms apart (the first slide takes 160 and is mostly done by 70: it leaves quickly)
    await page.evaluate(() => new Promise<void>((done) => {
      const q = (n: string) => [...document.querySelectorAll<HTMLButtonElement>('.k-topbar__detail .k-seg__item')].find((b) => b.textContent === n)!;
      q('Technical').click();
      setTimeout(() => { q('Simple').click(); done(); }, 45);
    }));
    await sleep(500);
    const r = await stopRecording(page);
    const x = series(r.frames, 'thumb', (l) => l.tx);
    expect(Math.max(...x), 'it was on its way to Technical').toBeGreaterThan(4);
    expect(Math.max(...x), 'and turned round before it got there').toBeLessThan(57.9);
    expect(x[x.length - 1], 'it ends on Simple').toBeLessThan(2.1);
    // no frame jumps: a step is at most what the slide's own speed gives in the time between the two frames. The slide is 58 px in 160 ms on ease-out (cubic-bezier(.23, 1, .32, 1)), whose
    // steepest slope is 1/.23 at its start: 58 x 4.35 / 160 = 1.6 px a ms. A jump back to Simple in one frame (38 px in 17 ms = 2.2 px a ms) is more than that.
    const at = times(r.frames, 'thumb');
    expect(steps(x).map((s, i) => [s, 1.6 * (at[i + 1] - at[i]) + 1.5] as const).filter(([s, room]) => Math.abs(s) > room), 'no frame jumps').toEqual([]);
    const peak = x.indexOf(Math.max(...x));
    expect(steps(x.slice(peak)).every((s) => s <= 0.01), 'after it turns it only comes back').toBe(true);
  });

  /** The value `pick` reads of `sel` at the moment `data-view` changes (a mutation observer: a microtask after the change is made, before the page draws it). */
  const atTheSwap = (page: Page, sel: string) => page.evaluate((sel) => {
    const w = window as unknown as { __swap: number[] };
    w.__swap = [];
    new MutationObserver(() => { const b = document.querySelector(sel); w.__swap.push(b ? +getComputedStyle(b).opacity : -1); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-view'] });
  }, sel);
  const swapped = (page: Page) => page.evaluate(() => (window as unknown as { __swap: number[] }).__swap);
  /** What is drawn at a point, as the eye sees it: the opacity of the element there times that of everything that holds it, and which pane of the Build view it is in (the map, or the checks), one reading per frame (until `stopPoint`). */
  const watchPoint = async (page: Page, x: number, y: number) => {
    await page.evaluate(AFTER_FRAME);
    await page.evaluate(([x, y]) => {
      const w = window as unknown as AfterFrames & { __pt: { on: boolean; v: [number, number, string][]; stop: () => void } };   // (`__veil`: how much of a veiled pane shows)
      const hook = (t: number) => {
        if (!w.__pt.on) return;
        let o = 1;
        const at = document.elementFromPoint(x, y);
        for (let e = at; e; e = e.parentElement) o *= +getComputedStyle(e).opacity * w.__veil!(e);
        const who = at?.closest('.s-build-map, .s-build-side')?.className ?? '';
        const last = w.__pt.v[w.__pt.v.length - 1];
        if (last && last[0] === t) { last[1] = o; last[2] = who; } else w.__pt.v.push([t, o, who]);
      };
      w.__pt = { on: true, v: [], stop: () => { w.__pt.on = false; w.__afterFrames?.delete(hook); } };
      w.__afterFrames?.add(hook);
      const frame = () => { if (w.__pt.on) requestAnimationFrame(frame); };
      requestAnimationFrame(frame);
    }, [x, y]);
  };
  const stopPoint = (page: Page) => page.evaluate(() => { const w = window as unknown as { __pt: { v: [number, number, string][]; stop: () => void } }; w.__pt.stop(); return w.__pt.v.map((r) => ({ o: r[1], who: r[2] })); });
  /** Only the regions whose content differs dip; what stays the same (the preview, the map, the bar, the composer) is at full opacity in every frame. */
  const stays = (r: Recording, ...names: string[]) => { for (const n of names) expect(new Set(series(r.frames, n, (l) => l.o)), `${n}: never changes opacity`).toEqual(new Set([1])); };

  test('Simple to Technical dips what changes (the thread: to .4, blurred 2 px) and changes it at the trough; the preview, the bar and the composer are at full opacity in every frame', async ({ page }) => {
    await atTheSwap(page, '.s-thread');
    await record(page, { thread: '.s-thread', app: 'iframe', bar: '.k-topbar', composer: '.s-composer' });
    await detail(page).getByRole('button', { name: 'Technical', exact: true }).click();
    await sleep(60);
    await page.getByRole('button', { name: 'Layout' }).click();        // pressed in the middle of the fade: nothing is locked out
    await expect(page.locator('.k-menu[aria-label="Layout"]')).toHaveAttribute('data-open', '');
    await sleep(500);
    const r = await stopRecording(page);
    await expect(page.locator('html')).toHaveAttribute('data-view', 'technical');
    const o = series(r.frames, 'thread', (l) => l.o), b = series(r.frames, 'thread', (l) => l.blur);
    expect(Math.min(...o), 'it dips: never blank').toBeGreaterThan(0.39);
    expect(Math.min(...o), 'but it is seen to dip').toBeLessThan(0.45);
    expect(o[o.length - 1], 'and is back').toBe(1);
    expect(midway(r.frames, 'thread', (l) => l.o, 0.41, 0.95).length, 'seen part of the way, both ways').toBeGreaterThan(1);
    expect(Math.max(...b), 'blurred').toBeGreaterThan(1.5);
    expect(Math.max(...b), 'by 2 px').toBeLessThanOrEqual(2.01);
    stays(r, 'app', 'bar', 'composer');
    expect(r.frames.some((f) => f.at.app), 'the preview was there to be measured').toBe(true);
    const at = await swapped(page);
    expect(at.length).toBe(1);
    // (Kiln makes the change at the first frame 56 ms into the dip, when it is 90% to 96% of the way down, not after the tail of its curve: the tail is time the region would hold at the trough)
    expect(at[0], 'the view changed at the trough').toBeLessThan(0.52);
    expect(at[0]).toBeGreaterThan(0.39);
    expect(at[0], 'which is within a frame or two of the lowest the thread went').toBeLessThanOrEqual(Math.min(...o) + 0.12);
    const fades = (r.anims.thread ?? []).filter((a) => a.props.includes('opacity'));
    expect(maxOf(fades.map((a) => a.duration)), 'a quick fade each way').toBeLessThanOrEqual(150);
    onlyMoves(r, 'thread'); noLongTask(r);
  });

  test('on the Build view the thread, the map and the checks panel dip together: the panel arrives at the trough and leaves at it, and the map is laid out in the narrower pane there, never at full opacity', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour?view=build');
    await ready(page);
    await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
    await sleep(600);
    await atTheSwap(page, '.s-thread');
    await record(page, { thread: '.s-thread', map: '.s-build-map', board: '.s-build-map .s-fm-board', side: '.s-build-side', bar: '.k-topbar', composer: '.s-composer' });
    await detail(page).getByRole('button', { name: 'Technical', exact: true }).click();
    await expect(page.locator('.s-build-side')).toBeVisible();
    await sleep(600);
    const r = await stopRecording(page);
    stays(r, 'board', 'bar', 'composer');   // (the board is inside the map, which is what dips: the opacities do not multiply)
    const o = series(r.frames, 'thread', (l) => l.o), m = series(r.frames, 'map', (l) => l.o), side = series(r.frames, 'side', (l) => l.o);
    expect(Math.min(...o), 'the thread dips, never blank').toBeGreaterThan(0.39);
    expect(Math.min(...o)).toBeLessThan(0.45);
    expect(Math.min(...m), 'the map dips with it, never blank').toBeGreaterThan(0.39);
    expect(Math.min(...m), 'and is seen to dip').toBeLessThan(0.45);
    expect(m[m.length - 1], 'and is back').toBe(1);
    expect(side.length, 'the technical panel was there to be measured').toBeGreaterThan(3);
    expect(side[0], 'the panel arrives at the trough, not at full opacity').toBeLessThanOrEqual(TROUGH + SLACK);
    expect(side[side.length - 1], 'and rises to full').toBe(1);
    expect((await swapped(page))[0], 'the thread changed at the trough').toBeLessThan(0.52);
    // and back to Simple: the panel leaves at the trough too, the map dips and is laid out wide again there
    await record(page, { thread: '.s-thread', map: '.s-build-map', board: '.s-build-map .s-fm-board', side: '.s-build-side' });
    await detail(page).getByRole('button', { name: 'Simple', exact: true }).click();
    await expect(page.locator('.s-build-side')).toHaveCount(0);
    await sleep(500);
    const back = await stopRecording(page);
    stays(back, 'board');
    const gone = back.frames.findIndex((f) => !f.at.side), seen = series(back.frames, 'side', (l) => l.o);
    expect(gone, 'the panel left').toBeGreaterThan(0);
    expect(back.frames[gone].at.thread!.o, 'the panel left in a frame drawn at the trough: the thread was there').toBeLessThanOrEqual(TROUGH + SLACK);
    expect(Math.abs(seen[seen.length - 1] - back.frames[gone - 1].at.thread!.o), 'and it had dipped with the thread, so it did not leave at full opacity').toBeLessThan(0.05);
    const bm = series(back.frames, 'map', (l) => l.o);
    expect(Math.min(...bm), 'the map dips on the way back too').toBeLessThan(0.45);
    expect(bm[bm.length - 1]).toBe(1);
  });

  test('on the Build view the checks panel arrives and leaves with no cut: where it goes the picture dips, changes at the trough and rises, and never steps at full opacity (the map’s last lane becoming the panel was a step of .6 in one frame)', async ({ page }) => {
    await page.goto('/p/harbour?view=build');
    await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
    await sleep(600);
    const b = (await page.locator('.s-build-body').boundingBox())!;
    await record(page, { thread: '.s-thread' });
    await watchPoint(page, b.x + b.width - 100, b.y + b.height / 2);       // inside the right 361 px: the map's last lane in Simple, the checks panel in Technical
    await detail(page).getByRole('button', { name: 'Technical', exact: true }).click();
    await expect(page.locator('.s-build-side')).toBeVisible();
    await sleep(600);
    await detail(page).getByRole('button', { name: 'Simple', exact: true }).click();
    await expect(page.locator('.s-build-side')).toHaveCount(0);
    await sleep(600);
    const r = await stopRecording(page), there = await stopPoint(page), o = there.map((x) => x.o);
    const ramp = Math.max(...steps(series(r.frames, 'thread', (l) => l.o)).map(Math.abs));      // the crossfade's own per-frame step: the thread's ramps, in and out
    expect(there.length, 'the spot was read').toBeGreaterThan(20);
    expect(Math.min(...o), 'never blank there').toBeGreaterThan(0.39);
    expect(Math.min(...o), 'it dips there').toBeLessThan(0.45);
    // what is at the spot (the lane's pane, the panel, the lane's pane again) changes twice, and only in frames drawn at the trough
    const changed = there.flatMap((x, i) => (i && x.who !== there[i - 1].who ? [{ from: there[i - 1].who, to: x.who, o: x.o }] : []));
    expect(changed.map((c) => `${c.from} to ${c.to}`), 'the lane gave way to the panel, and the panel to the lane').toEqual(['s-build-map to s-build-side', 's-build-side to s-build-map']);
    expect(changed.map((c) => c.o.toFixed(2)).filter((v) => +v > TROUGH + SLACK), 'a change of what is there is never drawn above the trough').toEqual([]);
    // the dip is .6 deep over 120 ms: its own frames step by .3, a late frame by up to .5. A cut is the whole depth (.6 or more) in one frame.
    expect(Math.max(...steps(o).map(Math.abs)), `no step there beyond the dip's own per-frame step (the thread's largest ramp is ${ramp.toFixed(2)})`).toBeLessThanOrEqual(Math.min(ramp + 0.1, 0.57));
    expect(o[o.length - 1]).toBe(1);
  });

  test('Kiln.crossfade makes every change asked for, in the order asked: the ones asked in one dip land together at its trough, an instant one makes the waiting ones first', async ({ page }) => {
    const got = await page.evaluate(async () => {
      const K = (window as unknown as { Kiln: { crossfade(f: () => void, o?: { instant?: boolean }): void } }).Kiln, log: string[] = [], wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      K.crossfade(() => log.push('a'));
      K.crossfade(() => log.push('b'));
      await wait(600);
      const landed = [...log];
      K.crossfade(() => log.push('c'));
      K.crossfade(() => log.push('d'));
      K.crossfade(() => log.push('e'), { instant: true });
      const now = [...log];
      await wait(600);
      return { landed, now, end: [...log], fading: document.documentElement.hasAttribute('data-k-fading') };
    });
    expect(got.landed, 'both land').toEqual(['a', 'b']);
    expect(got.now, 'an instant one makes the waiting ones first').toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(got.end).toEqual(got.now);
    expect(got.fading).toBe(false);
  });

  test('a key (⇧⌘T) changes it with no fade, and a second press mid-fade turns it round', async ({ page }) => {
    await record(page, { thread: '.s-thread' });
    await page.keyboard.press('ControlOrMeta+Shift+T');
    await expect(page.locator('html')).toHaveAttribute('data-view', 'technical');
    await sleep(300);
    const k = await stopRecording(page);
    stays(k, 'thread');
    expect(animated(k, 'thread')).toEqual([]);
    await page.keyboard.press('ControlOrMeta+Shift+T');
    await expect(page.locator('html')).toHaveAttribute('data-view', 'simple');
    // turned round by the pointer: Technical, then Simple 40 ms later (before the first change is made)
    await record(page, { thread: '.s-thread' });
    await detail(page).getByRole('button', { name: 'Technical', exact: true }).click();
    await sleep(40);
    await detail(page).getByRole('button', { name: 'Simple', exact: true }).click();
    await sleep(400);
    const r = await stopRecording(page);
    await expect(page.locator('html')).toHaveAttribute('data-view', 'simple');
    const o = series(r.frames, 'thread', (l) => l.o);
    expect(o[o.length - 1]).toBe(1);
    expect(Math.min(...o), 'it dipped no lower than the dip').toBeGreaterThan(0.39);
    expect(Math.max(...steps(o).map((s) => -s)), 'it went on fading out from where it was, then came back: no pop').toBeLessThan(0.5);
  });
});

test.describe('press feedback', () => {
  /** Presses the first visible match of `sel` (looking at `inner` inside it for the part that scales) and reads its scale while it is down; lets go elsewhere. */
  async function pressed(page: Page, sel: string, inner = '') {
    const loc = page.locator(sel).first();
    await expect(loc, sel).toBeVisible();
    await loc.scrollIntoViewIfNeeded();
    const scale = (q: string) => loc.evaluate((el, i) => { const t = i ? el.querySelector(i)! : el; const m = getComputedStyle(t).transform; return m === 'none' ? 1 : new DOMMatrix(m).a; }, q);
    const b = (await loc.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.8);        // low in the control: Cinder may be perched on the top edge of what it is looking at
    await page.mouse.down();
    await sleep(320);
    const during = await scale(inner);
    await page.mouse.move(2, 400);
    await page.mouse.up();
    await sleep(320);
    return { during, after: await scale(inner) };
  }
  /** Kiln's scale for what is pressed: .97 for a control, .985 for a wide one (a row, a card), .98 for an answer's tile, .94 for an icon button or the rail's icon. */
  const CONTROL = 0.97, WIDE = 0.985, TILE = 0.98, ICON = 0.94;
  /** A project tile on Home is in the hand (home/use-tile-hand.ts, `PRESS`): its picture presses in a little further than a wide control's, as the hand that then picks it up does it. */
  const HAND = 0.975;
  type Press = [name: string, sel: string, inner: string, scale: number];
  const check = async (page: Page, list: Press[]) => {
    for (const [name, sel, inner, scale] of list) {
      const { during, after } = await pressed(page, sel, inner);
      expect(during, `${name}: pressed`).toBeCloseTo(scale, 2);
      expect(after, `${name}: let go`).toBe(1);
    }
  };
  const BAR: Press[] = [
    ['the project name', '.k-topbar__crumb', '', CONTROL],
    ['a view', '.k-topbar .k-seg:not(.k-topbar__detail) .k-seg__item[aria-pressed="false"]:not([aria-disabled="true"])', '', CONTROL],
    ['Simple or Technical', '.k-topbar__detail .k-seg__item[aria-pressed="false"]', '', CONTROL],
    ['Search', '.k-topbar .k-iconbtn[aria-label="Search"]', '', ICON],
  ];

  test('the bar: the project name, a view, Simple or Technical, Search; and Kiln\u2019s answered line, button and icon button', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await page.goto('/p/harbour?view=build');
    await ready(page);
    await check(page, BAR);
    await page.goto('/dev/kiln');
    await expect(page.locator('#answered')).toBeVisible();
    await sleep(600);
    await check(page, [['an answered line', '#answered .k-answered', '', WIDE], ['a button', '#toast .k-btn', '', CONTROL], ['a segmented item', '.k-seg__item[aria-pressed="false"]', '', CONTROL]]);
  });

  test('Home: the wordmark, a tile; the brief: an answer, the buttons that approve, a map node, the rail', async ({ page, request }) => {
    await page.goto('/');
    await expect(page.locator('.k-ptile').first()).toBeVisible();
    await sleep(900);
    await check(page, [['the wordmark', '.s-wordmark', '', CONTROL], ['a tile', 'a.k-ptile', '.k-ptile__frame', HAND]]);
    await scenario(request, 'DRAFTING', { finished: false });
    await page.goto('/p/harbour');
    await ready(page);
    await check(page, [['a map node', '.s-fm-node', '', WIDE]]);
    await page.goto('/p/harbour');
    await ready(page);
    await check(page, [['an answer', '.k-tile', '', TILE]]);
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await ready(page);
    await check(page, [['a primary button', '.k-approval .k-btn--primary', '', CONTROL], ['a secondary button', '.k-approval .k-btn--secondary', '', CONTROL]]);
    await edge(page).focus();
    await page.keyboard.press('Enter');
    await expect(rail(page)).toBeVisible();
    await check(page, [['the rail\u2019s icon (a folded pane)', '.s-body > .k-rail', '.k-rail__icon', ICON]]);
  });
});

test.describe('states that change in place', () => {
  const tag = (page: Page, sel: string, name: string) => page.evaluate(([s, n]) => document.querySelector(s)!.setAttribute('data-t', n), [sel, name] as const);
  const gallery = async (page: Page, hash: string) => { await page.goto('/dev/kiln'); await expect(page.locator(hash)).toBeVisible(); await sleep(700); };

  /** A 2 px blur crossfade between two layers: both are part of the way in some frame, the blur never passes 2 px, and it is `dur-base` long. */
  const crossfade = (r: Recording, out: string, into: string) => {
    expect(midway(r.frames, out, (l) => l.o, 0.05, 0.95).length, `${out} is part of the way out`).toBeGreaterThan(0);
    expect(midway(r.frames, into, (l) => l.o, 0.05, 0.95).length, `${into} is part of the way in`).toBeGreaterThan(0);
    const blurs = [...series(r.frames, out, (l) => l.blur), ...series(r.frames, into, (l) => l.blur)];
    expect(Math.max(...blurs), 'blurred').toBeGreaterThan(0.1);
    expect(Math.max(...blurs), 'by at most 2 px').toBeLessThanOrEqual(2.01);
    for (const n of [out, into]) {
      const d = durations(r, n, 'opacity');
      expect(d.length, `${n} fades`).toBeGreaterThan(0);
      expect(maxOf(d), `${n}: one quick fade`).toBeLessThanOrEqual(200);
      onlyMoves(r, n);
    }
  };

  test('a ChangeCard changes state by a crossfade with a 2 px blur (Live to Undone), both words in the same place', async ({ page }) => {
    await gallery(page, '#change');
    await tag(page, '#change .k-change[data-state="applied"][data-latest="true"]', 'chg');
    await record(page, { live: '[data-t=chg] .k-change__b[data-for="applied"]', undone: '[data-t=chg] .k-change__b[data-for="undone"]', card: '[data-t=chg]' });
    await page.locator('[data-t=chg]').getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('[data-t=chg]')).toHaveAttribute('data-state', 'undone');
    await sleep(500);
    const r = await stopRecording(page);
    crossfade(r, 'live', 'undone');
    expect(series(r.frames, 'live', (l) => l.o).pop()).toBe(0);
    expect(series(r.frames, 'undone', (l) => l.o).pop()).toBe(1);
    noLongTask(r);
  });

  test('a step ticks over (doing to done) by the same crossfade: the spinner blurs out as the check blurs in', async ({ page }) => {
    await gallery(page, '#steps');
    await tag(page, '#steps .k-step[data-s="live"]', 'step');
    await record(page, { live: '[data-t=step] .k-step__g--live', done: '[data-t=step] .k-step__g--done' });
    await page.evaluate(() => document.querySelector('[data-t=step]')!.setAttribute('data-s', 'done'));
    await sleep(500);
    const r = await stopRecording(page);
    crossfade(r, 'live', 'done');
    expect(series(r.frames, 'live', (l) => l.o).pop()).toBe(0);
    expect(series(r.frames, 'done', (l) => l.o).pop()).toBe(1);
    noLongTask(r);
  });

  test('the brief’s fresh tint is there at once and fades over dur-highlight (1400 ms) when the mark goes', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await ready(page);
    await expect(page.locator('.k-briefpiece__text[contenteditable]').first()).toBeAttached();
    await tag(page, '.k-briefpiece__text[contenteditable]', 'fresh');
    await record(page, { tint: '[data-t=fresh]::after' });
    await page.evaluate(() => document.querySelector('[data-t=fresh]')!.classList.add('is-fresh'));
    await sleep(250);
    await page.evaluate(() => document.querySelector('[data-t=fresh]')!.classList.remove('is-fresh'));
    await sleep(1700);
    const r = await stopRecording(page);
    const o = series(r.frames, 'tint', (l) => l.o);
    expect(Math.max(...o), 'lit at once').toBe(1);
    expect(durations(r, 'tint', 'opacity'), 'it fades over dur-highlight').toContain(1400);
    expect(midway(r.frames, 'tint', (l) => l.o, 0.1, 0.9).length, 'seen part of the way').toBeGreaterThan(2);
    expect(o[o.length - 1]).toBe(0);
    const down = o.slice(o.lastIndexOf(1));
    expect(steps(down).every((s) => s <= 0.001), 'one way').toBe(true);
    expect(animated(r, 'tint')).toEqual(['opacity']);
  });

  test('the next question comes in piece by piece, 35 ms apart (the question first), and a key answer animates nothing', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', { finished: false });
    await page.goto('/p/harbour');
    await ready(page);
    const asked = page.locator('.k-ask__q');
    await expect(page.locator('.k-tile').first()).toBeVisible();
    const first = await asked.innerText();
    const pieces = { title: '.k-ask__q', dial: '.k-dial', send: '.k-answer-send' };   // what rises in, in the order the question lays it out
    await record(page, { ...pieces, a: '.k-tile:nth-child(1)', b: '.k-tile:nth-child(2)', c: '.k-tile:nth-child(3)' });
    await page.keyboard.press('1');   // the first question is a choice, answered by a key; the next is a number, with a dial and its button
    await expect.poll(async () => { const now = await asked.allInnerTexts(); return now.length === 1 && now[0] !== first; }, { timeout: 15_000 }).toBe(true);   // none while Studio reads the answer
    await expect(page.locator('.k-dial')).toBeVisible();
    await sleep(3500);
    const r = await stopRecording(page);
    const rise = (n: string) => (r.anims[n] ?? []).find((x) => x.kind === 'animation' && x.props.includes('transform'));
    expect(['title', 'dial', 'send'].map((n) => Math.round(rise(n)?.delay ?? NaN)), 'one place after another, 35 ms a place, the question first').toEqual([0, 70, 105]);
    for (const [n, sel] of Object.entries(pieces)) {
      expect([...rise(n)!.props].sort(), `${n} rises and fades`).toEqual(['opacity', 'transform']);
      expect(rise(n)!.duration, `${n}: quick`).toBeLessThanOrEqual(300);
      const curve = await page.evaluate((q) => getComputedStyle(document.querySelector(q)!).animationTimingFunction, sel);   // a CSS animation's curve is on its keyframes, not on the timing the recording reads
      expect(easesOut(curve), `${n}: ease-out`).toBe(true);
    }
    // a key answer: the tiles are picked and the others are at their quiet level in the same frame, with no transition between
    const tiles = [...(r.anims.a ?? []), ...(r.anims.b ?? []), ...(r.anims.c ?? [])];
    expect(tiles.filter((x) => x.kind === 'transition'), 'a key answer animates nothing').toEqual([]);
    for (const n of ['b', 'c']) {
      expect(series(r.frames, n, (l) => l.o).some((o) => o < 0.5), `${n} stepped back`).toBe(true);
      expect(midway(r.frames, n, (l) => l.o, 0.4, 0.95).length, `${n}: at once, in no frame between`).toBe(0);
    }
  });

  test('a pointer answer: its tile takes the picked state, and the ones not picked step back by a fade', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', { finished: false });
    await page.goto('/p/harbour');
    await ready(page);
    const tile = page.locator('.k-tile');
    await expect(tile.first()).toBeVisible();
    const label = (await tile.first().locator('.k-tile__t').innerText()).trim();
    // the picked state is there for 160 ms before the question steps back for the wait: seen by what changed, not by a poll
    await page.evaluate(() => {
      const w = window as unknown as { __picked: string[] };
      w.__picked = [];
      new MutationObserver(() => { const t = document.querySelector('.k-tile[data-picked] .k-tile__t'); if (t && !w.__picked.includes(t.textContent ?? '')) w.__picked.push(t.textContent ?? ''); }).observe(document.body, { subtree: true, attributes: true, childList: true });
    });
    await record(page, { b: '.k-tile:nth-child(2)', c: '.k-tile:nth-child(3)' });
    await tile.first().click();   // a pointer: the tile is the one that is pressed
    await expect.poll(() => page.evaluate(() => (window as unknown as { __picked: string[] }).__picked)).toEqual([label]);
    await sleep(600);
    const r = await stopRecording(page);
    const dim = [...(r.anims.b ?? []), ...(r.anims.c ?? [])].filter((x) => x.kind === 'transition' && x.props.includes('opacity'));
    expect(dim.length, 'the answers not picked step back by a fade').toBeGreaterThan(0);
    expect(maxOf(dim.map((x) => x.duration))).toBeLessThanOrEqual(200);
  });
});

test.describe('the map’s heat', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/dev/kiln?map=harbour');
    await expect(page.locator('#flowmap .s-fm-node').first()).toBeVisible();
    await sleep(900);
    await page.evaluate(() => { const m = window.__map!; (document.querySelector('[data-cinder-perch][data-key]') ?? m.node('today'))?.setAttribute('data-t', 'heat'); m.node('today')?.setAttribute('data-t', 'heat'); });
  });

  test('a piece being made breathes (its glow goes between 40% and 100% over dur-breathe) and, when it is done, cools over dur-cool on ease-cool', async ({ page }) => {
    await page.evaluate(() => window.__map!.state('today', 'firing'));
    await record(page, { glow: '[data-t=heat] > .s-fm-glow', core: '[data-t=heat] > .s-fm-glow::before', piece: '[data-t=heat]' });
    await sleep(3000);                                     // more than one breath
    const live = await stopRecording(page);
    const core = series(live.frames, 'core', (l) => l.o);
    expect(Math.max(...core), 'it breathes up to full').toBeGreaterThan(0.95);
    expect(Math.min(...core), 'and down to about 40%').toBeLessThan(0.55);
    expect(Math.min(...core)).toBeGreaterThan(0.35);
    expect(series(live.frames, 'glow', (l) => l.o).pop(), 'the glow is lit').toBe(1);
    expect((live.anims.core ?? []).find((a) => a.kind === 'animation')?.duration, 'one breath is dur-breathe').toBe(2400);
    expect(animated(live, 'core')).toEqual(['opacity']);
    await record(page, { glow: '[data-t=heat] > .s-fm-glow', piece: '[data-t=heat]' });
    await page.evaluate(() => window.__map!.state('today', 'planned'));
    await sleep(2000);
    const cool = await stopRecording(page);
    expect(durations(cool, 'glow', 'opacity'), 'the glow cools over dur-cool').toContain(1600);
    expect(durations(cool, 'piece', 'border-top-color').length + durations(cool, 'piece', 'border-color').length, 'and so does the edge').toBeGreaterThan(0);
    const o = series(cool.frames, 'glow', (l) => l.o);
    expect(midway(cool.frames, 'glow', (l) => l.o, 0.05, 0.95).length, 'seen part of the way').toBeGreaterThan(4);
    expect(o[o.length - 1]).toBe(0);
    expect(steps(o).every((s) => s <= 0.001), 'one way').toBe(true);
    const edges = new Set(cool.frames.map((f) => f.at.piece!.edge));
    expect(edges.size, 'the edge goes through colours between ember and its hairline').toBeGreaterThan(3);
    for (const e of easings(cool, 'glow', 'opacity')) expect(easesOut(e), `ease-cool is an ease-out: ${e}`).toBe(true);
    onlyMoves(cool, 'glow');
    noLongTask(cool);
  });
});

test.describe('home tiles', () => {
  test('the tiles come in with the page, each rising 6 px and fading, 70 ms after the one before', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __tiles: { name: string; delay: number; duration: number; props: string[] }[] };
      w.__tiles = [];
      document.addEventListener('animationstart', (e) => {
        const t = e.target as Element;
        if (!t.matches?.('.k-ptile')) return;
        const a = t.getAnimations().find((x) => (x as CSSAnimation).animationName === e.animationName)!, eff = a.effect as KeyframeEffect;
        w.__tiles.push({ name: e.animationName, delay: +(eff.getTiming().delay ?? 0), duration: +(eff.getTiming().duration ?? 0), props: [...new Set(eff.getKeyframes().flatMap((k) => Object.keys(k)).filter((p) => !['offset', 'easing', 'composite', 'computedOffset'].includes(p)))] });
      }, true);
    });
    await page.goto('/');
    await expect(page.locator('.k-ptile').first()).toBeVisible();
    await sleep(900);
    const tiles = await page.evaluate(() => (window as unknown as { __tiles: { name: string; delay: number; duration: number; props: string[] }[] }).__tiles);
    expect(tiles.length, 'the tiles animate').toBeGreaterThan(1);
    expect(tiles[0].name).toBe('k-ptile-enter');
    expect(tiles[0].props.sort()).toEqual(['opacity', 'transform']);
    expect(tiles[0].duration).toBeLessThanOrEqual(300);
    const delays = tiles.map((t) => t.delay);
    expect(delays.slice(1).map((d, i) => Math.round(d - delays[i])), 'staggered 70 ms apart').toEqual(delays.slice(1).map(() => 70));
  });
});

test.describe('swapping sides', () => {
  test.beforeEach(async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await ready(page);
  });
  const swap = async (page: Page) => { await page.getByRole('button', { name: 'Layout' }).click(); await page.getByRole('menuitem', { name: 'Swap sides' }).click(); };
  /** The most a frame may move a pane: the swap's curve at its steepest (about 4 times the average speed; a frame's time is read a little after its stamp), with room. A jump would be ten times that. */
  const fastest = (distance: number, ms: number) => 6 * distance / ms;
  const perMs = (r: Recording, name: string) => { const f = r.frames.filter((x) => x.at[name]); return f.slice(1).map((x, i) => Math.abs(x.at[name]!.x - f[i].at[name]!.x) / Math.max(1, x.t - f[i].t)); };

  test('the panes slide to their new places on a CSS transition (transform, 360 ms, ease-in-out): a second swap in the middle goes on from where they are drawn', async ({ page }) => {
    const from = (await convo(page).boundingBox())!.x, D = (await panel(page).boundingBox())!.x - from + (await width(panel(page))) - (await width(convo(page)));
    await record(page, { convo: '.s-convo', panel: '.s-panel' });
    await swap(page);
    await sleep(900);
    const r = await stopRecording(page);
    expect((await convo(page).boundingBox())!.x, 'it ended on the other side').toBeGreaterThan(from + 400);
    expect(midway(r.frames, 'convo', (l) => l.tx, -900, -80).length, 'seen part of the way').toBeGreaterThan(1);
    expect(durations(r, 'convo', 'transform')).toContain(360);
    expect(Math.max(...perMs(r, 'convo')), 'no frame jumps').toBeLessThanOrEqual(fastest(Math.abs(D), 360));
    onlyMoves(r, 'convo'); onlyMoves(r, 'panel'); noLongTask(r);
    // interrupted
    await record(page, { convo: '.s-convo' });
    await swap(page);
    await sleep(120);
    await swap(page);
    await sleep(900);
    const t = await stopRecording(page);
    const xs = series(t.frames, 'convo', (l) => l.x);
    expect(xs[xs.length - 1], 'back where it began').toBeCloseTo(xs[0], 0);
    expect(Math.max(...perMs(t, 'convo')), 'turned round with no jump').toBeLessThanOrEqual(fastest(Math.abs(D), 360));
    noLongTask(t);
  });

  test('⌘\\ swaps them at once', async ({ page }) => {
    await record(page, { convo: '.s-convo' });
    await page.keyboard.press('Control+\\');
    await sleep(500);
    const r = await stopRecording(page);
    const xs = series(r.frames, 'convo', (l) => l.x);
    expect(new Set(xs.map(Math.round)).size, 'one place, then the other').toBeLessThanOrEqual(2);
    expect(animated(r, 'convo')).toEqual([]);
  });
});

/** Cinder rides what moves under it: one perch of each kind this task made move (a pane on a spring, a pane on a CSS transition, a toast on a CSS transition, a toast on the spring). */
test.describe('Cinder rides what moves under it', () => {
  /** In every frame the body is on the perch's top edge (within 3 px) and over the perch. */
  const rides = (fs: CinderFrame[], what: string) => {
    const on = fs.filter((f) => f.pt != null && f.pw! > 0 && f.o > 0.5 && f.mode === 'rest');
    expect(on.length, `${what}: frames with it on the perch`).toBeGreaterThan(8);
    for (const f of on) {
      expect(Math.abs(f.y - f.pt!), `${what}: on the top edge at ${Math.round(f.t - fs[0].t)} ms`).toBeLessThanOrEqual(3);
      expect(f.x, `${what}: over the perch`).toBeGreaterThanOrEqual(f.pl! - 1);
      expect(f.x, `${what}: over the perch`).toBeLessThanOrEqual(f.pl! + f.pw! + 1);
    }
  };
  const app = async (page: Page, request: APIRequestContext) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour?view=brief');
    await expect(page.locator('.k-composer')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().shown), { timeout: 15_000 }).toBe(true);
    await page.mouse.move(2, 2);
    await quiet(page);
  };

  test('the composer, while the edge springs back (the width is written every frame)', async ({ page, request }) => {
    await app(page, request);
    const g = await grip(page);
    await page.mouse.move(g.x, g.y);
    await page.mouse.down();
    await page.mouse.move(g.x + 220, g.y, { steps: 8 });
    await page.mouse.up();
    await sleep(500);
    await recordCinder(page);
    await edge(page).dblclick();
    await expect.poll(() => look(page), { timeout: 5000 }).toBe(420);
    await sleep(600);
    rides((await stopCinder(page)).frames, 'the edge on a spring');
  });

  test('the composer, while the sides swap (a CSS transition on transform)', async ({ page, request }) => {
    await app(page, request);
    await page.mouse.move(2, 2);
    await recordCinder(page);
    await page.getByRole('button', { name: 'Layout' }).click();
    await page.getByRole('menuitem', { name: 'Swap sides' }).click();
    await sleep(1200);
    const fs = (await stopCinder(page)).frames;
    rides(fs, 'the swap');
    const xs = fs.filter((f) => f.pt != null && f.pw! > 0).map((f) => f.x);
    expect(Math.max(...xs) - Math.min(...xs), 'it travelled with the pane').toBeGreaterThan(400);
  });

  /** A live Cinder on the gallery's page, sitting on the toast (a toast is a perch for the test). */
  async function onToast(page: Page, nth: number) {
    await page.evaluate((n) => {
      const t = document.querySelectorAll<HTMLElement>('.k-toast')[n];
      t.setAttribute('data-cinder-perch', 'center');
      const c = window.Kiln.cinder.live({ home: '#toast .k-btn' });
      c.dozeAfter = 600_000;
      c.sit(t);
      c.mood('listening');
    }, nth);
    await expect.poll(() => page.evaluate(() => { const s = window.Kiln.cinder.live().state(); return s.shown && s.mode === 'rest'; }), { timeout: 10_000 }).toBe(true);
    await sleep(600);
  }

  test('a toast, while the others slide up into its room (a CSS transition on translate)', async ({ page }) => {
    await page.goto('/dev/kiln');
    await expect(page.locator('#toast')).toBeVisible();
    await sleep(600);
    await page.locator('#toast').getByRole('button', { name: 'Error', exact: true }).click();
    await sleep(500);
    await onToast(page, 0);
    await recordCinder(page);
    await page.locator('#toast').getByRole('button', { name: 'Success', exact: true }).click();
    await sleep(700);
    const fs = (await stopCinder(page)).frames;
    rides(fs, 'the toast that slides');
    const ys = fs.filter((f) => f.pt != null && f.pw! > 0).map((f) => f.pt!);
    expect(Math.max(...ys) - Math.min(...ys), 'the toast moved up a whole toast').toBeGreaterThan(40);
  });

  test('a toast, while it is swiped and springs back (a spring written every frame)', async ({ page }) => {
    await page.goto('/dev/kiln');
    await expect(page.locator('#toast')).toBeVisible();
    await sleep(600);
    await page.locator('#toast').getByRole('button', { name: 'Error', exact: true }).click();
    await sleep(500);
    await onToast(page, 0);
    const b = (await page.locator('.k-toast').boundingBox())!;
    await recordCinder(page);
    await page.mouse.move(b.x + 60, b.y + b.height - 6);
    await page.mouse.down();
    await page.mouse.move(b.x + 160, b.y + b.height - 6, { steps: 8 });
    await sleep(200);
    await page.mouse.up();
    await sleep(900);
    const fs = (await stopCinder(page)).frames;
    rides(fs, 'the toast that is swiped');
    const xs = fs.filter((f) => f.pt != null && f.pw! > 0).map((f) => f.pl!);
    expect(Math.max(...xs) - Math.min(...xs), 'the toast moved sideways').toBeGreaterThan(60);
  });
});

/** Reduced motion: the fades stay, everything that moves goes (no scale, no slide, no blur, no spring, no breathing), and the person's own hand still moves what it holds. */
test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  const FADES = new Set(['opacity', 'visibility']);
  const onlyFades = (r: Recording, name: string) => expect(animated(r, name).filter((p) => !FADES.has(p)), `${name}: only opacity changes`).toEqual([]);
  const still = (r: Recording, name: string) => {
    const s = (pick: (l: NonNullable<Recording['frames'][number]['at'][string]>) => number) => series(r.frames, name, pick);
    expect(Math.min(...s((l) => l.sx)), `${name}: no scale`).toBeGreaterThan(0.9999);
    expect(Math.max(...s((l) => l.sx))).toBeLessThan(1.0001);
    expect(Math.max(...s((l) => Math.abs(l.ty))), `${name}: no slide`).toBeLessThan(0.01);
    expect(Math.max(...s((l) => l.blur)), `${name}: no blur`).toBe(0);
  };

  test('a menu and a dialog fade, with no scale', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await ready(page);
    const menu = '.k-topbar__right .k-menu-anchor:has([aria-label="Layout"]) .k-menu';
    await record(page, { p: menu });
    await page.getByRole('button', { name: 'Layout' }).click();
    await expect(page.locator(menu)).toHaveAttribute('data-open', '');
    await sleep(350);
    const m = await stopRecording(page);
    expect(midway(m.frames, 'p', (l) => l.o, 0.04, 0.96).length, 'it still fades').toBeGreaterThan(0);
    still(m, 'p'); onlyFades(m, 'p');
    await elsewhere(page);
    await page.locator('.k-topbar__crumb').click();
    await sleep(300);
    const targets = { scrim: '.k-dialog:has(.s-usage)', panel: '.k-dialog__panel.s-usage' };
    await record(page, targets);
    await page.getByText('Usage', { exact: true }).first().click();
    await expect(page.locator('.k-dialog:has(.s-usage)')).toHaveAttribute('data-open', '');
    await sleep(500);
    const d = await stopRecording(page);
    expect(midway(d.frames, 'panel', (l) => l.o, 0.04, 0.96).length, 'it still fades').toBeGreaterThan(0);
    still(d, 'panel'); onlyFades(d, 'panel'); onlyFades(d, 'scrim');
  });

  test('a toast fades in and out in place; a swipe still follows the hand, and a fling fades where it was let go instead of flying', async ({ page }) => {
    await page.goto('/dev/kiln');
    await expect(page.locator('#toast')).toBeVisible();
    await sleep(600);
    await record(page, { t: '.k-toast' });
    await page.locator('#toast').getByRole('button', { name: 'Neutral', exact: true }).click();
    await sleep(500);
    const inn = await stopRecording(page);
    expect(midway(inn.frames, 't', (l) => l.o, 0.04, 0.96).length, 'it fades in').toBeGreaterThan(0);
    still(inn, 't'); onlyFades(inn, 't');
    const b = (await page.locator('.k-toast').boundingBox())!;
    await page.mouse.move(b.x + 60, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 230, b.y + b.height / 2, { steps: 6 });
    await sleep(100);
    expect(await page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.k-toast')!).transform).m41), 'it follows the hand').toBeCloseTo(170, 0);
    await record(page, { t: '.k-toast' });
    await page.mouse.up();
    await expect(page.locator('.k-toast')).toHaveCount(0, { timeout: 4000 });
    const out = await stopRecording(page);
    const xs = series(out.frames, 't', (l) => l.tx);
    expect(Math.max(...xs) - Math.min(...xs), 'it did not fly: it faded where it was let go').toBeLessThan(2);
    expect(midway(out.frames, 't', (l) => l.o, 0.04, 0.96).length, 'it faded').toBeGreaterThan(0);
    onlyFades(out, 't');
  });

  test('the pill does not slide (it fades onto the next item), Simple to Technical fades with no blur, a ChangeCard crossfades with no blur', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await ready(page);
    await record(page, { thumb: '.k-topbar__detail .k-seg__thumb', thread: '.s-thread', body: '.s-body' });
    await page.locator('.k-topbar').getByRole('group', { name: 'Detail' }).getByRole('button', { name: 'Technical', exact: true }).click();
    await sleep(500);
    const r = await stopRecording(page);
    const x = series(r.frames, 'thumb', (l) => l.tx);
    expect(x.filter((v) => v > 4 && v < 56), 'the pill does not travel').toEqual([]);
    expect(midway(r.frames, 'thumb', (l) => l.o, 0.05, 0.95).length, 'it fades in on the next item').toBeGreaterThan(0);
    onlyFades(r, 'thumb');
    expect(series(r.frames, 'thread', (l) => l.blur).every((v) => v === 0), 'what changes fades with no blur').toBe(true);
    expect(Math.min(...series(r.frames, 'thread', (l) => l.o)), 'it dips to .4').toBeLessThan(0.45);
    expect(Math.min(...series(r.frames, 'thread', (l) => l.o)), 'and no lower').toBeGreaterThan(0.39);
    expect(new Set(series(r.frames, 'body', (l) => l.o)), 'the body as a whole stays').toEqual(new Set([1]));
    onlyFades(r, 'thread');
    await page.goto('/dev/kiln');
    await expect(page.locator('#change')).toBeVisible();
    await sleep(600);
    await page.evaluate(() => document.querySelector('#change .k-change[data-state="applied"][data-latest="true"]')!.setAttribute('data-t', 'chg'));
    await record(page, { live: '[data-t=chg] .k-change__b[data-for="applied"]', undone: '[data-t=chg] .k-change__b[data-for="undone"]' });
    await page.locator('[data-t=chg]').getByRole('button', { name: 'Undo' }).click();
    await sleep(500);
    const c = await stopRecording(page);
    for (const n of ['live', 'undone']) {
      expect(midway(c.frames, n, (l) => l.o, 0.05, 0.95).length, `${n} crossfades`).toBeGreaterThan(0);
      expect(series(c.frames, n, (l) => l.blur).every((v) => v === 0), `${n}: no blur`).toBe(true);
      onlyFades(c, n);
    }
  });

  test('the splitter: the hand moves the edge and it clamps at the minimum; a fold fades the pane out over dur-base and is then made; an unfold is made and the pane fades in (no blur, nothing springs)', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await ready(page);
    const g = await grip(page);
    await page.mouse.move(g.x, g.y);
    await page.mouse.down();
    await page.mouse.move(g.x - 60, g.y, { steps: 6 });
    await sleep(100);
    expect(await look(page), 'the hand moves it, 1:1').toBe(360);
    await record(page, { convo: '.s-convo', edge: '.s-body > .k-split' });
    await page.mouse.move(g.x - 140, g.y, { steps: 6 });
    await sleep(100);
    expect(await look(page), 'past the minimum it does not rubber-band: it holds at it').toBe(320);
    await page.mouse.up();
    await sleep(300);
    const back = await stopRecording(page);
    const held = widths(back);
    expect(new Set(held.slice(held.findIndex((x) => x < 320.5)).map(Math.round)), 'and a release has nothing to spring back from: 320 in every frame from the minimum on').toEqual(new Set([320]));
    onlyFades(back, 'convo');
    // a fold: the pane clears over dur-base with the edge where it was let go, then the fold is made and the rail fades in
    const h = await grip(page);
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    await page.mouse.move(h.x - 300, h.y, { steps: 8 });
    await sleep(120);
    await record(page, { convo: '.s-convo', rail: '.s-body > .k-rail', edge: '.s-body > .k-split' });
    await page.mouse.up();
    await expect(rail(page)).toBeVisible({ timeout: 3000 });
    await sleep(400);
    const fold = await stopRecording(page);
    const w = widths(fold), o = series(fold.frames, 'convo', (l) => l.o);
    const made = w.findIndex((x) => x < 100);
    expect(made, 'the fold was made').toBeGreaterThan(0);
    expect(w.filter((x) => x > 40.5 && x < 319.5), 'in one step: the edge never springs').toEqual([]);
    expect(o.slice(made - 1).concat(0)[0], 'and the pane was clear when it was made').toBeLessThan(0.05);
    expect(midway(fold.frames, 'convo', (l) => l.o, 0.05, 0.5).length, 'it faded out over several frames').toBeGreaterThan(3);
    const t = fold.frames.filter((f) => f.at.edge).map((f) => f.t);
    expect(t[made] - t[0], 'over about dur-base (200 ms) from the release').toBeGreaterThan(120);
    expect(t[made] - t[0]).toBeLessThan(480);
    expect(series(fold.frames, 'rail', (l) => l.blur).every((v) => v === 0), 'the rail fades in with no blur').toBe(true);
    expect(midway(fold.frames, 'rail', (l) => l.o, 0.05, 0.95).length, 'the rail fades in').toBeGreaterThan(0);
    onlyFades(fold, 'convo');
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('studio-pane-chat')))!)).toMatchObject({ fold: 'a' });
    // an unfold: the width is made at once, the pane fades in
    await record(page, { convo: '.s-convo', edge: '.s-body > .k-split' });
    await rail(page).click();
    await expect.poll(() => look(page), { timeout: 3000 }).toBe(320);       // at the width it had (the one it was held at)
    await sleep(300);
    const open = await stopRecording(page);
    expect(widths(open).filter((x) => x > 40.5 && x < 319.5), 'opened at once').toEqual([]);
    expect(midway(open.frames, 'convo', (l) => l.o, 0.05, 0.95).length, 'and the pane fades in').toBeGreaterThan(0);
    expect(series(open.frames, 'convo', (l) => l.blur).every((v) => v === 0), 'with no blur').toBe(true);
    onlyFades(open, 'convo');
  });

  test('a toast let go and not sent away is put back by a dip: it is put in its place while it is faint, and never slides home', async ({ page }) => {
    await page.goto('/dev/kiln');
    await expect(page.locator('#toast')).toBeVisible();
    await sleep(600);
    await page.locator('#toast').getByRole('button', { name: 'Neutral', exact: true }).click();
    await sleep(500);
    const b = (await page.locator('.k-toast').boundingBox())!;
    await page.mouse.move(b.x + 60, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 130, b.y + b.height / 2, { steps: 6 });
    await sleep(200);
    const x0 = await page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.k-toast')!).transform).m41);
    expect(x0, 'it follows the hand').toBeCloseTo(70, 0);
    await record(page, { t: '.k-toast' });
    await page.mouse.up();                                  // let go at rest, at 70 px: not enough to go
    await sleep(900);
    const r = await stopRecording(page);
    const x = series(r.frames, 't', (l) => l.tx), o = series(r.frames, 't', (l) => l.o);
    expect(await page.locator('.k-toast').count(), 'it was put back, not sent away').toBe(1);
    expect(x[0]).toBeCloseTo(70, 0);
    expect(x[x.length - 1], 'it ends in its place').toBe(0);
    expect(x.filter((v) => v > 0.5 && v < x0 - 0.5), 'no frame between where it was let go and its place: it does not slide').toEqual([]);
    expect(x.some((v, i) => v > 0.5 && o[i] > 0.99 && x[i + 1] !== undefined && x[i + 1] < 0.5), 'and it is not moved while it is fully opaque').toBe(false);
    const moved = x.findIndex((v) => v < 0.5);
    expect(o[moved], 'it is put in its place while it is faint').toBeLessThan(0.1);
    expect(Math.min(...o), 'it dipped').toBeLessThan(0.05);
    expect(midway(r.frames, 't', (l) => l.o, 0.05, 0.95).length, 'and comes back by a fade').toBeGreaterThan(3);
    expect(o[o.length - 1]).toBe(1);
    onlyFades(r, 't');
    still(r, 't');
    // taken again in the middle of the dip, it is the hand's from where it is drawn, and fully there under it
    await page.mouse.move(b.x + 60, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 130, b.y + b.height / 2, { steps: 6 });
    await sleep(100);
    await page.mouse.up();
    await sleep(60);
    await page.mouse.move(b.x + 60 + 70, b.y + b.height / 2);
    await page.mouse.down();
    await sleep(300);
    expect(await page.evaluate(() => +getComputedStyle(document.querySelector('.k-toast')!).opacity), 'held, it is all there').toBeGreaterThan(0.99);
    await page.mouse.up();
  });

  test('pressing scales nothing; the map’s heat is lit without breathing and still cools by a fade; Home’s tiles fade in without rising', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __tiles: { name: string; props: string[] }[] };
      w.__tiles = [];
      document.addEventListener('animationstart', (e) => {
        const t = e.target as Element;
        if (!t.matches?.('.k-ptile')) return;
        const a = t.getAnimations().find((x) => (x as CSSAnimation).animationName === e.animationName)!;
        w.__tiles.push({ name: e.animationName, props: [...new Set((a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k)).filter((p) => !['offset', 'easing', 'composite', 'computedOffset'].includes(p)))] });
      }, true);
    });
    await page.goto('/');
    await expect(page.locator('.k-ptile').first()).toBeVisible();
    await sleep(900);
    const tiles = await page.evaluate(() => (window as unknown as { __tiles: { name: string; props: string[] }[] }).__tiles);
    expect(tiles.length).toBeGreaterThan(1);
    expect(tiles.every((t) => t.name === 'k-ptile-fade' && t.props.join() === 'opacity'), 'tiles: the fade stays, the rise goes').toBe(true);
    const b = (await page.locator('.s-wordmark').boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.8);
    await page.mouse.down();
    await sleep(300);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.s-wordmark')!).transform), 'press: nothing scales').toBe('none');
    await page.mouse.move(2, 400);
    await page.mouse.up();
    await page.goto('/dev/kiln?map=harbour');
    await expect(page.locator('#flowmap .s-fm-node').first()).toBeVisible();
    await sleep(900);
    await page.evaluate(() => { window.__map!.node('today')!.setAttribute('data-t', 'heat'); window.__map!.state('today', 'firing'); });
    await record(page, { core: '[data-t=heat] > .s-fm-glow::before', glow: '[data-t=heat] > .s-fm-glow' });
    await sleep(2800);
    const lit = await stopRecording(page);
    expect(Math.min(...series(lit.frames, 'core', (l) => l.o)), 'lit and not breathing').toBeGreaterThan(0.99);
    await record(page, { glow: '[data-t=heat] > .s-fm-glow' });
    await page.evaluate(() => window.__map!.state('today', 'planned'));
    await sleep(2000);
    const cool = await stopRecording(page);
    expect(midway(cool.frames, 'glow', (l) => l.o, 0.05, 0.95).length, 'it still cools, by a fade').toBeGreaterThan(2);
    onlyFades(cool, 'glow');
  });

  test('swapping sides is a dip, not a slide: the body fades to .4, the sides change places at the trough, it comes back', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await ready(page);
    const from = (await convo(page).boundingBox())!.x;
    await record(page, { convo: '.s-convo', panel: '.s-panel', body: '.s-body', bar: '.k-topbar' });
    await page.getByRole('button', { name: 'Layout' }).click();
    await page.getByRole('menuitem', { name: 'Swap sides' }).click();
    await sleep(700);
    const r = await stopRecording(page);
    expect((await convo(page).boundingBox())!.x, 'the sides changed places').toBeGreaterThan(from + 200);
    const x = series(r.frames, 'convo', (l) => l.x), o = series(r.frames, 'body', (l) => l.o);
    expect(series(r.frames, 'convo', (l) => l.tx).every((v) => v === 0), 'no slide').toBe(true);
    expect(x.filter((v) => v > from + 0.5 && v < x[x.length - 1] - 0.5), 'the sides are in one place or the other in every frame: they jump only while faint').toEqual([]);
    const jump = x.findIndex((v) => v > from + 0.5);
    expect(o[jump], 'and they change places at the trough').toBeLessThan(0.45);
    expect(Math.min(...o), 'the body dips').toBeLessThan(0.45);
    expect(Math.min(...o), 'but not to nothing').toBeGreaterThan(0.39);
    expect(o[o.length - 1]).toBe(1);
    expect(series(r.frames, 'body', (l) => l.blur).every((v) => v === 0), 'with no blur').toBe(true);
    expect(new Set(series(r.frames, 'bar', (l) => l.o)), 'the bar stays').toEqual(new Set([1]));
    onlyFades(r, 'body');
    expect(animated(r, 'convo').filter((p) => p !== 'opacity')).toEqual([]);
    // the body is as it was after: the attribute that lent it to the fade is gone
    await expect(page.locator('.s-body')).not.toHaveAttribute('data-k-fade', '');
  });

  test('a swap of sides dips the thread no deeper than the body: the opacities of a region and of what holds it do not multiply (the thread is at .4 or more, drawn, in every frame)', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await ready(page);
    await expect(page.locator('.s-body .s-thread')).toHaveCount(1);
    await record(page, { thread: '.s-thread', body: '.s-body' });
    await page.getByRole('button', { name: 'Layout' }).click();
    await page.getByRole('menuitem', { name: 'Swap sides' }).click();
    await sleep(700);
    const r = await stopRecording(page);
    const drawn = r.frames.filter((f) => f.at.thread && f.at.body).map((f) => f.at.thread!.o * f.at.body!.o);
    expect(drawn.length).toBeGreaterThan(10);
    expect(Math.min(...drawn), 'the thread drawn at .4 or more in every frame').toBeGreaterThan(0.39);
    expect(Math.min(...drawn), 'and the dip is seen').toBeLessThan(0.45);
    expect(drawn[drawn.length - 1]).toBe(1);
  });

  test('a swap of sides on Build, waiting and live, dips the map once: its veil does not dip again inside the body that dips (the map is drawn as deep as the body and no deeper, not .4 x .4)', async ({ page, request }) => {
    test.setTimeout(120_000);
    for (const view of ['waiting', 'live'] as const) {
      await inBuild(request, view);
      await page.goto('/p/harbour?view=build');
      await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await sleep(1800);   // the map's own cooling is over
      await watch(page, { map: '.s-build-map', body: '.s-body' });   // each one's drawn opacity: its own times that of everything that holds it (the map's veil counted in)
      await page.getByRole('button', { name: 'Layout' }).click();
      await page.getByRole('menuitem', { name: 'Swap sides' }).click();
      await sleep(900);
      const fs = await stopWatching(page);
      const body = fs.map((f) => f.at.body!.o), map = fs.map((f) => f.at.map!.o);
      expect.soft(Math.min(...body), `${view}: the body dips`).toBeLessThan(TROUGH + 0.05);
      expect.soft(Math.min(...map), `${view}: the map is drawn at ${Math.min(...map).toFixed(2)} at the deepest (the body alone: ${Math.min(...body).toFixed(2)})`).toBeGreaterThan(Math.min(...body) - 0.03);
      expect.soft(map[map.length - 1], `${view}: and is back`).toBe(1);
    }
  });

  /** Presses the first match of each name in one turn of the page, as quick as a hand cannot (the Layout menu is open first, so the press is a pointer's, not a key's). */
  const together = async (page: Page, ...names: string[]) => {
    await page.getByRole('button', { name: 'Layout' }).click();
    await page.evaluate((names) => {
      for (const n of names) [...document.querySelectorAll<HTMLElement>('[role=menuitem], .k-topbar [role=group] button')].find((e) => (e.textContent ?? '').trim().startsWith(n))!.click();
    }, names);
    await sleep(900);
  };

  test('two swaps of sides pressed in the same moment are two swaps: the sides end as they were', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await ready(page);
    const from = (await convo(page).boundingBox())!.x;
    await together(page, 'Swap sides', 'Swap sides');
    expect((await convo(page).boundingBox())!.x, 'back where they were').toBeCloseTo(from, 0);
    await expect(page.locator('html')).not.toHaveAttribute('data-k-fading', '');
    await expect(page.locator('.s-body')).not.toHaveAttribute('data-k-fade', '');
    await together(page, 'Swap sides');
    expect((await convo(page).boundingBox())!.x, 'and one swap swaps').toBeGreaterThan(from + 200);
  });

  test('a swap of sides and a switch to Technical pressed in the same moment both happen', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await ready(page);
    const from = (await convo(page).boundingBox())!.x;
    await together(page, 'Swap sides', 'Technical');
    await expect(page.locator('html')).toHaveAttribute('data-view', 'technical');
    expect((await convo(page).boundingBox())!.x, 'the sides changed places').toBeGreaterThan(from + 200);
  });
});

/** The frame strips the person will look at: what the browser really drew, out/motion-*.png. (They assert only that the browser drew enough frames.) */
test.describe('frame strips', () => {
  test('the splitter: dragged, let go in the rubber band, flicked into a fold, caught in the middle', async ({ page, request }) => {
    test.setTimeout(120_000);
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await ready(page);
    const clip = { x: 0, y: 470, width: 760, height: 260 };      // the conversation's last lines and the panel's first (the thread sits at the bottom)
    const cols = 3, note = (i: number, ms: number) => `${ms} ms`;
    let g = await grip(page);
    // 1. dragged 1:1 (over 10 px of hysteresis first)
    let n = await filmed(page, 'motion-splitter-drag', clip, async () => {
      await page.mouse.move(g.x, g.y);
      await page.mouse.down();
      for (let dx = 8; dx <= 128; dx += 10) { await page.mouse.move(g.x + dx, g.y); await sleep(32); }
      await sleep(120);
      await page.mouse.up();
    }, { max: 12, cols, scale: 0.6, note });
    expect(n).toBeGreaterThan(4);
    await edge(page).dblclick();
    await expect.poll(() => look(page), { timeout: 5000 }).toBe(420);
    // 2. let go in the rubber band: the pane was pulled in under its minimum, springs back
    g = await grip(page);
    n = await filmed(page, 'motion-splitter-spring-back', clip, async () => {
      await page.mouse.move(g.x, g.y);
      await page.mouse.down();
      for (let dx = -20; dx >= -190; dx -= 20) { await page.mouse.move(g.x + dx, g.y); await sleep(32); }
      await sleep(300);
      await page.mouse.up();
      await sleep(700);
    }, { max: 15, cols, scale: 0.6, note });
    expect(n).toBeGreaterThan(4);
    // 3. flicked toward the fold line: it folds by its speed, though let go above the minimum
    g = await grip(page);
    n = await filmed(page, 'motion-splitter-fling-fold', clip, async () => {
      await page.evaluate(() => new Promise<void>((done) => {
        const h = document.querySelector('.s-body > .k-split')!, r = h.getBoundingClientRect();
        let x = r.left + r.width / 2;
        const y = r.top + 200, fire = (type: string) => h.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 6, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
        fire('pointerdown');
        let i = 0;
        const frame = () => { if (i < 5) { x -= 20; i++; fire('pointermove'); requestAnimationFrame(frame); } else { fire('pointerup'); done(); } };
        requestAnimationFrame(frame);
      }));
      await expect(rail(page)).toBeVisible({ timeout: 5000 });
      await sleep(700);
    }, { max: 15, cols, scale: 0.6, note });
    expect(n).toBeGreaterThan(4);
    await rail(page).click();
    await expect.poll(() => look(page), { timeout: 5000 }).toBe(320);       // it opens at the width it had
    await edge(page).dblclick();
    await expect.poll(() => look(page), { timeout: 5000 }).toBe(420);
    await sleep(300);
    // 4. caught in the middle of its spring: let go in the band, grabbed on the way back, carried on
    g = await grip(page);
    await page.mouse.move(g.x, g.y);
    await page.mouse.down();
    for (let dx = -20; dx >= -150; dx -= 25) { await page.mouse.move(g.x + dx, g.y); await sleep(32); }
    await sleep(250);
    n = await filmed(page, 'motion-splitter-interrupt', clip, async () => {
      await page.mouse.up();
      for (let i = 0; i < 80; i++) { const w = await look(page); if (w > 296 && w < 312) break; await sleep(6); }
      const at = await grip(page);
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      for (let dx = 8; dx <= 108; dx += 10) { await page.mouse.move(at.x + dx, at.y); await sleep(32); }
      await sleep(150);
      await page.mouse.up();
      await sleep(300);
    }, { max: 15, cols, scale: 0.6, note });
    expect(n).toBeGreaterThan(4);
    // 5. caught in the middle of a fold: let go below half the minimum, grabbed eight frames into the fold, dragged back out, let go (it springs to the minimum)
    await edge(page).dblclick();
    await expect.poll(() => look(page), { timeout: 5000 }).toBe(420);
    await sleep(300);
    const back = Array.from({ length: 10 }, (_, i) => [{ move: 12 * (i + 1) }, { wait: 1 }] as Act[]).flat();
    n = await filmed(page, 'motion-splitter-caught-fold', clip, async () => {
      await script(page, [...pull(300), { wait: 8 }, { down: 0 }, { wait: 4 }, ...back, { wait: 12 }, { up: true }, { wait: 60 }]);
      await sleep(300);
    }, { max: 18, cols, scale: 0.6, note });
    expect(n).toBeGreaterThan(4);
  });

  test('a toast swiped away, a menu opening and closing, Simple to Technical', async ({ page, request }) => {
    test.setTimeout(120_000);
    await page.goto('/dev/kiln');
    await expect(page.locator('#toast')).toBeVisible();
    await sleep(600);
    await page.locator('#toast').getByRole('button', { name: 'Success', exact: true }).click();
    await sleep(800);
    const b = (await page.locator('.k-toast').boundingBox())!;
    const vp = page.viewportSize()!;
    let n = await filmed(page, 'motion-toast-swipe', { x: vp.width - 460, y: vp.height - 120, width: 460, height: 120 }, async () => {
      await page.mouse.move(b.x + 60, b.y + b.height / 2);
      await page.mouse.down();
      for (let dx = 12; dx <= 72; dx += 12) { await page.mouse.move(b.x + 60 + dx, b.y + b.height / 2); await sleep(30); }
      await sleep(250);
      for (let dx = 96; dx <= 168; dx += 24) { await page.mouse.move(b.x + 60 + dx, b.y + b.height / 2); await sleep(14); }     // and a flick
      await page.mouse.up();
      await sleep(600);
    }, { max: 12, cols: 4, scale: 0.85 });
    expect(n).toBeGreaterThan(4);
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await ready(page);
    const layout = page.getByRole('button', { name: 'Layout' });
    n = await filmed(page, 'motion-menu', { x: vp.width - 420, y: 0, width: 420, height: 300 }, async () => {
      await layout.click();
      await expect(page.locator('.k-menu[aria-label="Layout"]')).toHaveAttribute('data-open', '');
      await sleep(450);
      await elsewhere(page);
      await sleep(350);
    }, { max: 12, cols: 4, scale: 0.85 });
    expect(n).toBeGreaterThan(4);
    const seg = page.locator('.k-topbar').getByRole('group', { name: 'Detail' });
    n = await filmed(page, 'motion-technical-app', { x: 0, y: 0, width: 1100, height: 520 }, async () => {      // the running app: its frame never changes
      await seg.getByRole('button', { name: 'Technical', exact: true }).click();
      await sleep(600);
      await seg.getByRole('button', { name: 'Simple', exact: true }).click();
      await sleep(600);
    }, { max: 16, cols: 4, scale: 0.45 });
    expect(n).toBeGreaterThan(4);
    await page.goto('/p/harbour?view=build');
    await ready(page);
    await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
    await sleep(500);
    n = await filmed(page, 'motion-technical', { x: 0, y: 0, width: 1440, height: 640 }, async () => {      // the build: the map stays, the thread dips, the checks come in
      await seg.getByRole('button', { name: 'Technical', exact: true }).click();
      await sleep(700);
      await seg.getByRole('button', { name: 'Simple', exact: true }).click();
      await sleep(600);
    }, { max: 20, cols: 4, scale: 0.4 });
    expect(n).toBeGreaterThan(4);
  });
});

/** The same, under reduced motion: gentle fades, never a slide and never a jump. out/motion-reduced-*.png */
test.describe('frame strips, reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('a toast put back after a swipe, and a pane folded', async ({ page, request }) => {
    test.setTimeout(120_000);
    await page.goto('/dev/kiln');
    await expect(page.locator('#toast')).toBeVisible();
    await sleep(600);
    await page.locator('#toast').getByRole('button', { name: 'Success', exact: true }).click();
    await sleep(800);
    const b = (await page.locator('.k-toast').boundingBox())!;
    const vp = page.viewportSize()!;
    let n = await filmed(page, 'motion-reduced-toast-putback', { x: vp.width - 460, y: vp.height - 120, width: 460, height: 120 }, async () => {
      await page.mouse.move(b.x + 60, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + 60 + 90, b.y + b.height / 2, { steps: 5 });
      await sleep(350);
      await page.mouse.up();                       // let go at 90 px, at rest: put back
      await sleep(800);
    }, { max: 16, cols: 4, scale: 0.85 });
    expect(n).toBeGreaterThan(4);
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await ready(page);
    const clip = { x: 0, y: 470, width: 760, height: 260 };
    const g = await grip(page);
    n = await filmed(page, 'motion-reduced-fold', clip, async () => {
      await page.mouse.move(g.x, g.y);
      await page.mouse.down();
      await page.mouse.move(g.x - 300, g.y, { steps: 8 });
      await sleep(250);
      await page.mouse.up();
      await expect(rail(page)).toBeVisible({ timeout: 5000 });
      await sleep(600);
    }, { max: 16, cols: 4, scale: 0.6, note: (i, ms) => `${ms} ms` });
    expect(n).toBeGreaterThan(4);
  });
});

test.describe('the map and the crossfade, as the browser draws them', () => {
  const THUMB = '.s-fm [data-node="patients"]';
  const rectOf = (page: Page) => page.evaluate((sel) => { const r = document.querySelector(sel)!.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, THUMB);
  const detail = (page: Page, n: string) => page.locator('.k-topbar').getByRole('group', { name: 'Detail' }).getByRole('button', { name: n, exact: true });
  const tab = (page: Page, n: string) => page.locator('.k-topbar').getByText(n, { exact: true }).first();
  /** Opens the Build view (or, with `at`, the Brief) in `state` (a plan that waits, or the built app), Simple or Technical; `look`: the mock's look is ready, so the Brief's map is dressed in it. */
  const open = async (page: Page, request: APIRequestContext, state: Build, from: 'simple' | 'technical', at: 'build' | 'brief' = 'build', look = false) => {
    await inBuild(request, state, look ? { look: 'ready' } : {});
    await page.addInitScript((v) => localStorage.setItem('studio.view', v), from);   // (the last one set is the one a page load reads)
    await page.goto(`/p/harbour?view=${at}`);
    await expect(page.locator(`.s-${at}-map .s-fm-board`)).toBeVisible();
    await expect(page.locator(THUMB)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await sleep(1800);   // the 1.6 s cooling of a page that has just been drawn is over: the picture is settled
    await page.mouse.move(2, 700);
  };

  test('every region whose picture changes with Simple and Technical dips with the thread and changes at the trough, in the frame where the thread’s change lands: the thread, the map, the spec or checks panel coming and going, the counts; what does not change stays at 1 (Build, a plan that waits and the built app, both ways)', async ({ page, request }) => {
    test.setTimeout(240_000);
    for (const view of ['waiting', 'live'] as const) {
      await open(page, request, view, 'simple');
      for (const to of ['Technical', 'Simple']) {   // one round trip that is not measured: the dev server compiles what a view has not shown yet, and that is a long frame in the swap
        await detail(page, to).click();
        await expect(page.locator('html')).toHaveAttribute('data-view', to.toLowerCase());
        await sleep(900);
      }
      for (const [dir, to] of [['Simple to Technical', 'Technical'], ['Technical to Simple', 'Simple']] as const) {
        const say = `${view}, ${dir}`;
        await watch(page, { thread: '.s-thread', map: '.s-build-map', panel: '.s-build-side', edge: '.s-build-body > .k-split', counts: '.s-build-counts', head: '.s-build-head', bar: '.k-topbar', composer: '.s-composer', thumb: THUMB });
        await sleep(100);
        await detail(page, to).click();
        await expect(page.locator('html')).toHaveAttribute('data-view', to.toLowerCase());
        await sleep(700);
        const fs = await stopWatching(page);
        const swap = changesAt(fs, 'thread', 'thread');
        expect.soft(swap.length, `${say}: the thread changed (once)`).toBe(1);
        expect.soft(Math.min(...fs.map((f) => f.at.thread!.o)), `${say}: the thread dipped to the trough`).toBeLessThan(TROUGH + 0.05);
        for (const name of ['thread', 'map', 'panel', 'edge', 'counts']) {   // the edge: the hairline between the map and the panel comes and goes with the panel, dipped, not at full opacity beside it
          const ch = changesAt(fs, name, 'thread');
          expect.soft(ch.length, `${say}: ${name} changed`).toBeGreaterThan(0);
          for (const c of ch) expect.soft(c.o, `${say}: ${name} ${c.what} in the frame at ${Math.round(c.t)} ms, drawn at opacity ${c.o.toFixed(2)} (the most it may be is ${TROUGH + SLACK})`).toBeLessThanOrEqual(TROUGH + SLACK);
          expect.soft(ch.map((c) => c.i), `${say}: ${name} changed in the frame where the thread's change landed (${swap.map((c) => c.i)})`).toEqual(swap.map((c) => c.i));
          expect.soft(tracks(fs, name, 'thread'), `${say}: ${name} dips and rises with the thread`).toEqual([]);
        }
        // one dip and never two: a thumbnail in the map is drawn with the thread in every frame, by the veil alone (a region inside the map that dipped as well would draw it at .4 of .4)
        expect.soft(tracks(fs, 'thumb', 'thread'), `${say}: the map's thumbnail is dipped once, with the thread`).toEqual([]);
        expect.soft(changesAt(fs, 'panel', 'thread').map((c) => c.what), `${say}: the panel`).toEqual([to === 'Technical' ? 'came' : 'left']);
        expect.soft(changesAt(fs, 'edge', 'thread').map((c) => c.what), `${say}: the edge`).toEqual([to === 'Technical' ? 'came' : 'left']);
        for (const name of ['head', 'bar', 'composer']) expect.soft(new Set(fs.map((f) => f.at[name]?.o)), `${say}: ${name} stays at full opacity in every frame`).toEqual(new Set([1]));
      }
    }
  });

  test('a press in the middle of the rise turns it round from where the regions are drawn: the thread goes on down from its value, not back up and not to the trough in one frame, and comes up again to 1 (Build, a plan that waits)', async ({ page, request }) => {
    test.setTimeout(90_000);
    await open(page, request, 'waiting', 'simple');
    for (const to of ['Technical', 'Simple']) {   // one round trip that is not measured: the dev server compiles what a view has not shown yet
      await detail(page, to).click();
      await expect(page.locator('html')).toHaveAttribute('data-view', to.toLowerCase());
      await sleep(900);
    }
    // the press is made by the page, in the frame where it first sees the thread above .6 in its rise (a pointer would come a frame or two late)
    await page.evaluate(() => {
      const w = window as unknown as { __turn: { o: number }[]; __at: number }, rows: { o: number }[] = [], thread = document.querySelector('.s-thread')!, root = document.documentElement;
      w.__turn = rows;
      let pressed = false;
      const frame = () => {
        const o = +getComputedStyle(thread).opacity;
        rows.push({ o });
        if (!pressed && root.dataset.view === 'technical' && o > 0.6) {
          pressed = true;
          w.__at = rows.length - 1;
          [...document.querySelectorAll<HTMLElement>('.k-topbar button')].find((b) => b.textContent!.trim() === 'Simple')!.click();
        }
        if (rows.length < 240) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    await detail(page, 'Technical').click();
    await sleep(1500);
    const { rows, at } = await page.evaluate(() => { const w = window as unknown as { __turn: { o: number }[]; __at: number }; return { rows: w.__turn, at: w.__at }; });
    expect(at, 'the press was made in the rise').toBeGreaterThan(0);
    await expect(page.locator('html')).toHaveAttribute('data-view', 'simple');
    const was = rows[at].o, o = rows.slice(at + 1).map((r) => r.o), trough = o.findIndex((v) => v < TROUGH + 0.05);
    expect(trough, 'the thread went down to the trough').toBeGreaterThan(0);
    const down = o.slice(0, trough + 1);
    expect(down[0], 'the frame after the press is not higher than the one before it (it was drawn at ' + was.toFixed(2) + ')').toBeLessThanOrEqual(was + 0.01);
    expect((was - down[0]) / (was - TROUGH), `and it is not at the trough already: it goes on from where it was drawn (${down.map((v) => v.toFixed(2)).join(' ')})`).toBeLessThan(0.8);
    expect(down.filter((v, i) => i && v > down[i - 1] + 0.02).length, 'it only goes down until the trough').toBe(0);
    expect(o[o.length - 1], 'and it comes back to 1').toBe(1);
  });

  test('the spec whose reads finish after Technical’s Spec is pressed fades in from the drawn value over the blank panel: no frame shows the document at more than the trough on its first frame, and it rises to 1 (slow reads)', async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.route((u) => u.pathname.startsWith(`${MOCK}/projects/harbour/spec`), async (route) => {   // the list and the file: one after the other, each a long beat late (the press of Spec starts them, the swap is long over)
      const res = await route.fetch();
      await sleep(600);
      await route.fulfill({ response: res });
    });
    await open(page, request, 'waiting', 'simple');
    await watch(page, { thread: '.s-thread', panel: '.s-build-side', doc: '.s-build-side .s-plan-doc .k-specdoc__h1' });
    await sleep(100);
    await detail(page, 'Technical').click();
    await sleep(700);   // the swap is over and the panel (the checks and the log) has risen: the spec's reads begin when it is first shown
    await page.locator('.s-build-side__head').getByRole('button', { name: 'Spec', exact: true }).click();
    await expect(page.locator('.s-build-side .s-plan-doc .k-specdoc__h1')).toBeVisible({ timeout: 20_000 });
    await sleep(700);
    const fs = await stopWatching(page);
    const came = changesAt(fs, 'panel', 'thread').find((c) => c.what === 'came'), doc = changesAt(fs, 'doc', 'thread').find((c) => c.what === 'came');
    expect(came, 'the panel came with the swap').toBeTruthy();
    expect(doc && came && doc.t - came.t, 'and the document came more than half a second after it (the premise: the swap is over, the panel has risen)').toBeGreaterThan(500);
    const o = fs.slice(doc!.i).map((f) => f.at.doc?.o ?? 1);
    expect(o[0], `the document's first frame is drawn at ${o[0].toFixed(2)} (the most it may be is ${TROUGH + SLACK}): it did not pop in at full opacity`).toBeLessThanOrEqual(TROUGH + SLACK);
    expect(o.map((v, i) => (i && v < o[i - 1] - 0.02 ? `${v.toFixed(2)} after ${o[i - 1].toFixed(2)}` : null)).filter(Boolean), 'it only rises').toEqual([]);
    expect(o.filter((v) => v > 0.05 && v < 0.95).length, 'by a fade (some frames part-way), not a step').toBeGreaterThan(0);
    expect(o[o.length - 1], 'to full opacity').toBe(1);
  });

  test('a thumbnail on the map is never darker in a frame the browser draws than the crossfade makes it: Simple and Technical (no frame under the map’s drawn opacity times the settled picture, less 3%), and Build and Brief (no frame under 85% of it)', async ({ page, request }) => {
    test.setTimeout(240_000);
    // `fade`: a crossfade, the map dips with the thread, so the floor is the picture at the opacity it is drawn at; a tab is not a crossfade, the map is never dimmer than 85% of its picture
    // (the two tabs are the Build map and the Brief map, both of lit pages: an app's Brief map is drawn with page cells and wears the look once the mock's look is ready)
    const switches: { name: string; build: Build; from: 'simple' | 'technical'; at?: 'build' | 'brief'; look?: boolean; fade?: boolean; act: () => Promise<void> }[] = [
      { name: 'Build, waiting, Simple to Technical', build: 'waiting', from: 'simple', fade: true, act: () => detail(page, 'Technical').click() },
      { name: 'Build, waiting, Technical to Simple', build: 'waiting', from: 'technical', fade: true, act: () => detail(page, 'Simple').click() },
      { name: 'Build, Simple to Technical', build: 'live', from: 'simple', fade: true, act: () => detail(page, 'Technical').click() },
      { name: 'Build, Technical to Simple', build: 'live', from: 'technical', fade: true, act: () => detail(page, 'Simple').click() },
      { name: 'Build tab to Brief tab', build: 'live', from: 'simple', at: 'build', look: true, act: () => tab(page, 'Brief').click() },
      { name: 'Brief tab to Build tab', build: 'live', from: 'simple', at: 'brief', look: true, act: () => tab(page, 'Build').click() },
    ];
    for (const s of switches) {
      await open(page, request, s.build, s.from, s.at, s.look);
      const before = await rectOf(page);
      // when the click lands, and when the page has changed (the thumbnail is another element, or in another box), read right after the callback that makes the change (the after-frame hook, a
      // microtask behind each callback of a frame) and stamped with the time of that frame, not of the reading: no frame drawn before that can show the new picture (the change is made in a
      // task that holds the thread, and the browser goes on drawing the old one meanwhile), so until then the picture is the old one, after it the new. The clock at the reading would come
      // late: the work of a frame that sees the change can run long, and the compositor draws the change in a frame stamped before the page has looked (2 ms, judged as the old picture)
      await page.evaluate(AFTER_FRAME);
      await page.evaluate(([sel, r]) => {
        const w = window as unknown as AfterFrames & { __sw: { click: number; swap: number } }, me = (w.__sw = { click: 0, swap: 0 });
        const el0 = document.querySelector(sel), root0 = document.querySelector('.s-fm'), box = r as { x: number; y: number; w: number; h: number };
        document.addEventListener('click', (e) => { me.click ||= performance.timeOrigin + e.timeStamp; }, { capture: true });
        const look = (t: number) => {
          if (w.__sw !== me || me.swap) { w.__afterFrames!.delete(look); return; }
          if (!me.click) return;
          const el = document.querySelector(sel as string), b = el?.getBoundingClientRect();
          if (!el || el !== el0 || document.querySelector('.s-fm') !== root0 || Math.abs(b!.left - box.x) > 0.5 || Math.abs(b!.top - box.y) > 0.5 || Math.abs(b!.width - box.w) > 0.5) me.swap = performance.timeOrigin + t;
        };
        w.__afterFrames!.add(look);
        const frame = () => { if (w.__sw === me && !me.swap) requestAnimationFrame(frame); };   // (the hook runs behind the callbacks of a frame, so frames have to keep coming)
        requestAnimationFrame(frame);
      }, [THUMB, before] as const);
      // two squares in the map's pane, one white and one black: how the pane is drawn in a frame is (white - black) / 255 there, whatever is behind it (the screencast stamps its frames later than the page makes them, so the page's own reading of its opacity cannot be set against them)
      const probes = s.fade ? await page.evaluate((map) => {
        const pane = document.querySelector<HTMLElement>(map)!;
        pane.style.position = 'relative';   // (the squares sit in the pane's own corner: a pane that is dipping has a filter, and a filter holds a fixed element in its own box)
        return [0, 1].map((k) => {
          const d = document.createElement('div');
          d.setAttribute('data-probe', '');
          d.style.cssText = `position:absolute;left:${8 + k * 40}px;top:8px;width:28px;height:28px;pointer-events:none;z-index:5;background:${k ? '#000' : '#fff'}`;
          pane.appendChild(d);
          const r = d.getBoundingClientRect();
          return { x: r.left + 6, y: r.top + 6, w: 16, h: 16 };
        });
      }, '.s-build-map') : [];
      const shots = await film(page, async () => { await s.act(); await sleep(1500); }, 120);
      await expect(page.locator(THUMB)).toBeVisible();
      const after = await rectOf(page), at = await page.evaluate(() => (window as unknown as { __sw: { click: number; swap: number } }).__sw);
      const L = await luma(page.context(), shots, [before, after, ...probes], page.viewportSize()!);
      expect.soft(at.swap, `${s.name}: the page changed`).toBeGreaterThan(at.click);
      const lastBefore = shots.reduce((k, x, i) => (x.t < at.click ? i : k), 0);
      const was = L[lastBefore][0], now = L[L.length - 1][1], settled = Math.min(was, now);   // `was`: the picture as it stood before the click
      // how the map was drawn in each frame the browser drew, read off the two squares in it (1 when the pane is at full opacity: the frames at the end)
      const full = L[L.length - 1][2] - L[L.length - 1][3];
      const o = L.map((r) => (s.fade ? Math.max(0, Math.min(1, (r[2] - r[3]) / full)) : 1)), floor = o.map((v) => (s.fade ? v * settled - 0.03 * settled : 0.85 * settled));
      // every drawn frame shows the old picture (at its old place) until the page changes, then the new one (at its new place). The browser draws what the page has made a while after it
      // made it (it rasters first, and that is long on a slow machine), so from the change until the new picture is first drawn at the floor or above, a frame is judged at whichever place
      // it shows the thumbnail in, and after that at the new one alone
      // In that window the picture is at the old place while that place shows anything but its bare ground (what it reads at the end, with the picture gone from it), and at the
      // new place when it does not. Taking the brighter of the two places would let a ground brighter than a dim picture (the light theme's) hide a thumbnail that is too dark.
      // The bare ground is read as the frame draws it: under the veil it is the ground at the map's drawn opacity plus what the veil lays over it, which is what the black square reads
      // (the black square is veiled and nothing else); at 1 that is the ground itself. Set against the ground at full strength, a frame that already shows the new layout would read as the old picture.
      const first = shots.findIndex((x) => x.t >= at.swap), bare = L[L.length - 1][0], bareIn = (i: number) => (s.fade ? o[i] * bare + L[i][3] : bare);
      let arrived = false;
      const seen = L.map((r, i) => {
        if (i >= first && !arrived && r[1] >= floor[i]) arrived = true;
        return Math.round(i < first ? r[0] : arrived ? r[1] : Math.abs(r[0] - bareIn(i)) > 6 ? r[0] : r[1]);
      });
      expect.soft(was, `${s.name}: a lit picture to begin with`).toBeGreaterThan(100);
      expect.soft(now, `${s.name}: and one to end with`).toBeGreaterThan(100);
      if (s.fade) expect.soft(Math.min(...o), `${s.name}: the map dipped with the crossfade (drawn opacity in each frame: ${o.map((v) => v.toFixed(2)).join(' ')})`).toBeLessThan(TROUGH + 0.08);
      const under = seen.map((v, i) => (v < floor[i] ? `${v} < ${Math.round(floor[i])} at ${Math.round(shots[i].t - at.click)} ms (map drawn at ${o[i].toFixed(2)})` : null)).filter(Boolean);
      expect.soft(under, `${s.name}: the thumbnail's brightness in each drawn frame (settled ${Math.round(settled)}, swap at ${Math.round(at.swap - at.click)} ms): ${seen.join(' ')}`).toEqual([]);
    }
  });

  test('a map made again (Simple and Technical, a tab) starts no colour transition: it is drawn as it stands, not eased from the neutrals it was built in', async ({ page, request }) => {
    test.setTimeout(90_000);
    for (const view of ['waiting', 'live'] as const) {
      await open(page, request, view, 'simple');
      await detail(page, 'Technical').click();
      await expect(page.locator('html')).toHaveAttribute('data-view', 'technical');
      await sleep(120);
      const eased = await page.evaluate(() => document.getAnimations().filter((a) => a instanceof CSSTransition && ((a.effect as KeyframeEffect).target as Element | null)?.closest?.('.s-fm') && /color/.test(a.transitionProperty)).map((a) => `${((a.effect as KeyframeEffect).target as Element).className} ${(a as CSSTransition).transitionProperty}`));
      expect(eased, `${view}: map colours easing after the switch`).toEqual([]);
      for (const [to, at] of [['Brief', 'brief'], ['Build', 'build']] as const) {   // each map is made again by the tab that comes back to it
        await tab(page, to).click();
        await expect(page.locator(`.s-${at}-map .s-fm-board`)).toBeVisible();
        await sleep(120);
        const eased2 = await page.evaluate(() => document.getAnimations().filter((a) => a instanceof CSSTransition && ((a.effect as KeyframeEffect).target as Element | null)?.closest?.('.s-fm') && /color/.test(a.transitionProperty)).map((a) => `${((a.effect as KeyframeEffect).target as Element).className} ${(a as CSSTransition).transitionProperty}`));
        expect(eased2, `${view} to the ${to} tab: map colours easing after the switch`).toEqual([]);
      }
    }
  });

  /**
   * A region's dip as the frames drew it. The hold: from the first frame within .01 of the trough to the first frame above it by .01. The rise: from that first frame
   * above (the gap that ended the hold counts: it is the rise's own first frame) to full; `gaps` are the time between its frames.
   */
  const dipOf = (r: Recording, name: string) => {
    const f = r.frames.filter((x) => x.at[name]).map((x, i, all) => ({ t: x.t, o: x.at[name]!.o, dt: i ? x.t - all[i - 1].t : 0 }));
    const low = Math.min(...f.map((q) => q.o)), a = f.findIndex((q) => q.o <= low + 0.01), b = f.findIndex((q, i) => i > a && q.o > low + 0.01);
    const end = f.findIndex((q, i) => i >= b && q.o >= 0.999);
    expect(a, 'the dip was seen').toBeGreaterThanOrEqual(0);
    expect(b, 'and its rise').toBeGreaterThan(a);
    expect(end, 'and the rise reached full opacity').toBeGreaterThanOrEqual(0);   // (a rise that never ends would give `gaps` nothing, and `Math.max()` of nothing is -Infinity, which passes every bar)
    return { low, hold: f[b].t - f[a].t, gaps: f.slice(b, end + 1).map((q) => q.dt), frames: f.slice(a, end + 1).map((q) => `${q.o.toFixed(2)}@${q.dt.toFixed(0)}`).join(' ') };
  };
  const HOLD = 50, FRAME = 20;   // ms: the most a region holds at the trough, and the longest frame in its rise
  const middle = (ns: number[]) => [...ns].sort((a, b) => a - b)[Math.floor(ns.length / 2)];

  // The frames this gate holds to 20 ms are frames of a fade with a blur. A browser that draws in software pays for the blur on the processor: the display compositor took
  // 20 to 33 ms a frame for the Build view (traced, 2026-11-22), and that is the measure's time, not the product's: no person's browser draws that way. So this one gate has a
  // browser of its own that draws as theirs does, on the graphics processor, where the machine has one (power.ts; MOTION_DRAW=software is the way it was). The other gates
  // stay in software: their frames carry no blur, and Cinder's re-target check lost frames more often when everything was drawn this way.
  const drawn = drawsWithGpu()
    ? test.extend<object, { browser: Browser }>({ browser: [async ({ playwright }, use) => { const b = await playwright.chromium.launch({ channel: GPU_DRAW.channel, args: GPU_DRAW.launchOptions.args }); await use(b); await b.close(); }, { scope: 'worker' }] })
    : test;

  drawn('Simple to Technical and back, on Build waiting and live: the thread holds at the trough for under 50 ms, and no frame of its rise is over 20 ms', async ({ page, request }) => {
    test.setTimeout(240_000);
    if (drawsWithGpu()) {   // (a browser that fell back to software would be measured at the software renderer's time, and nothing would say so)
      const why = drawProblem(await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl'), info = gl?.getExtension('WEBGL_debug_renderer_info'); return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''; }));
      if (why) throw new Error(`This gate did not measure: ${why}`);
    }
    for (const view of ['waiting', 'live'] as const) {
      await open(page, request, view, 'simple');
      const got: Record<string, { hold: number; worst: number; frames: string }[]> = { 'Simple to Technical': [], 'Technical to Simple': [] };
      for (let round = 0; round < 6; round++) {   // the first round is the page warming up (fonts, the first draw of Technical); the next five are measured
        for (const [dir, to] of [['Simple to Technical', 'Technical'], ['Technical to Simple', 'Simple']] as const) {
          await record(page, { thread: '.s-thread' });
          await sleep(100);
          await detail(page, to).click();
          await expect(page.locator('html')).toHaveAttribute('data-view', to.toLowerCase());
          await sleep(700);
          const d = dipOf(await stopRecording(page), 'thread');
          if (round > 0) got[dir].push({ hold: d.hold, worst: Math.max(...d.gaps), frames: d.frames });
        }
      }
      // the middle of five swaps: a frame that a loaded machine drops (or a task of the page's own, such as Cinder's, or the dev server's) does not decide it, a swap that always holds does
      for (const [dir, rs] of Object.entries(got)) {
        const say = `${view}, ${dir}: ${rs.map((r) => `hold ${r.hold.toFixed(0)} ms, longest frame ${r.worst.toFixed(0)} ms (${r.frames})`).join(' | ')}`;
        expect.soft(middle(rs.map((r) => r.hold)), `${say}: the hold at the trough`).toBeLessThan(HOLD);
        expect.soft(middle(rs.map((r) => r.worst)), `${say}: the longest frame in the rise`).toBeLessThanOrEqual(FRAME);
      }
    }
  });

  test('Kiln.crossfade: a change that holds the thread for 70 ms is made in the trough: the region holds under 50 ms and its rise has no frame over 20 ms', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await ready(page);
    const got: { hold: number; worst: number; frames: string }[] = [];
    for (let i = 0; i < 5; i++) {
      await record(page, { thread: '.s-thread' });
      await sleep(100);
      await page.evaluate(() => (window as unknown as { Kiln: { crossfade(f: () => void): void } }).Kiln.crossfade(() => { const t = performance.now(); while (performance.now() - t < 70); }));   // a swap that holds the thread for 70 ms
      await sleep(700);
      const d = dipOf(await stopRecording(page), 'thread');
      got.push({ hold: d.hold, worst: Math.max(...d.gaps), frames: d.frames });
    }
    const say = got.map((r) => `hold ${r.hold.toFixed(0)} ms, longest frame ${r.worst.toFixed(0)} ms (${r.frames})`).join(' | ');
    expect.soft(middle(got.map((r) => r.hold)), `${say}: the hold at the trough`).toBeLessThan(HOLD);
    expect.soft(middle(got.map((r) => r.worst)), `${say}: the longest frame in the rise`).toBeLessThanOrEqual(FRAME);
  });

  test('a change asked for while the regions are at the trough (the last one is made, they have not begun to rise) lands on the next frame, not after a dip of its own', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await ready(page);
    const got = await page.evaluate(() => new Promise<{ a: number; b: number; fading: boolean; log: string[] }>((done) => {
      const K = (window as unknown as { Kiln: { crossfade(f: () => void): void } }).Kiln, root = document.documentElement, log: string[] = [];
      let a = 0, b = 0, fading = false;
      K.crossfade(() => {
        a = performance.now(); log.push('a');
        setTimeout(() => K.crossfade(() => { b = performance.now(); fading = root.hasAttribute('data-k-fading'); log.push('b'); }), 1);   // asked a moment after the first is made: the page has not drawn it yet
      });
      setTimeout(() => done({ a, b, fading, log }), 900);
    }));
    expect(got.log, 'both made, in order').toEqual(['a', 'b']);
    expect(got.b - got.a, 'the second one landed within two frames of the first (a dip of its own would be 66 ms more)').toBeLessThan(40);
    expect(got.fading, 'the regions were still down when it landed: it did not wait for them to come back and go down again').toBe(true);
    await expect(page.locator('html')).not.toHaveAttribute('data-k-fading', '');   // and they are back
  });

  test('the edge does not restyle the page when it is pressed and moves nothing (a double-click), and its live columns are its own: never inherited by what is inside', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await ready(page);
    const g = await grip(page);
    const resizing = () => page.evaluate(() => document.documentElement.classList.contains('k-resizing'));
    await page.mouse.move(g.x, g.y);
    await page.mouse.down();
    await sleep(60);
    expect(await resizing(), 'a press that has moved nothing leaves the root alone (html.k-resizing * restyles every element)').toBe(false);
    await page.mouse.up();
    await page.mouse.down();
    await page.mouse.move(g.x + 40, g.y, { steps: 5 });
    await sleep(60);
    expect(await resizing(), 'the cursor and no-select begin when the edge moves').toBe(true);
    const live = await page.evaluate(() => ({ own: getComputedStyle(document.querySelector('.s-body')!).getPropertyValue('--split-live').trim(), inside: getComputedStyle(document.querySelector('.s-thread')!).getPropertyValue('--split-live').trim() }));
    expect(live.own, 'the container has the live columns').not.toBe('');
    expect(live.inside, 'what is inside does not inherit them (every frame would restyle the whole workspace)').toBe('');
    await page.mouse.up();
    await expect.poll(resizing).toBe(false);
  });
});
