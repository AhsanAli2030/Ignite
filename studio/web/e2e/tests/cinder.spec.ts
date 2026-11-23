import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, consoleErrors, shot } from '../fixtures';
import {
  A_G, A_X, ANCHOR, air, arcStart, arena, bandOf, between, crossings, drawn, finger, glide, grab, hand, handSpeed, hitBox, impulses, jerks, logPointer, perFrame, pushOff, PUSH_MS, quadraticFit, quiet, record, recordFromLoad, risesAfterFalling, sleep, spikes, stalls, state, steps, still, stopRecording, strip, trail, velocities,
  type Frame, type Perch,
} from '../cinder-kit';
import { AFTER_FRAME, type AfterFrames } from '../after-frame';

/**
 * Cinder's physics (Task 17), measured in the page frame by frame. Where it is is read from the transform of its drawn body, whole pixels, never from
 * what the runtime thinks. The first group is a clear room (an arena of perches over the page) so every move can be told from every other; the second is
 * the app itself: every view, and every way a perch can move, change or go.
 */
const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, status: string, over: object = {}) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, finished: true, onePlan: true, ...over } })).ok()).toBe(true);

/** Four perches, each within a hop of the next (under 340 px: a single hop, no stepping stones). A low left, B middle, C high, D far right. */
const ROOM: Perch[] = [
  { id: 'A', left: 160, top: 720, width: 280 },        // base at x 300
  { id: 'B', left: 420, top: 540, width: 280 },        // x 560
  { id: 'C', left: 680, top: 400, width: 280 },        // x 820
  { id: 'D', left: 1060, top: 600, width: 280 },       // x 1200
];
const at = (id: string): [number, number] => { const p = ROOM.find((r) => r.id === id)!; return [p.left + p.width / 2, p.top]; };

async function room(page: Page, sit = 'A', perches = ROOM) {
  await page.goto('/');
  await expect(page.locator('.k-hstart .k-composer')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().shown)).toBe(true);
  await arena(page, perches, { sit, home: '#A' });          // home is in the room: the composer under the stage is not a perch it can fly to
  // Home is only the floor under the stage, but it is still there and still running, and the character knows nothing of the stage that covers it:
  // - Home's own perches (its composer, its tiles) are places it can land. Which of them are near decides where a body let go in the air comes down, so a toss
  //   straight up from A came down on B when Home was laid out anew. They are not part of the room: here they are not perches.
  // - When a project needs the person, a second after Home opens it has the character look at that tile and say a line (home-aside.tsx): a line of Home's among
  //   the ones a test said. A look at something outside the room is dropped, and so is Home's own line.
  // Home's data and layout are as they always are.
  await page.evaluate(() => {
    const c = window.Kiln.cinder.live(), stage = document.getElementById('arena')!;
    document.querySelectorAll('[data-cinder-perch]').forEach((el) => { if (!stage.contains(el)) el.removeAttribute('data-cinder-perch'); });
    const attend = c.attend.bind(c), say = c.say.bind(c);
    c.attend = (el, ms) => { if (stage.contains(el)) attend(el, ms); };
    c.say = (text, o) => { if (!o?.once?.startsWith('since:')) say(text, o); };
  });
}
const perchOf = (page: Page) => page.evaluate(() => (window.Kiln.cinder.live().state().perch as HTMLElement | null)?.id ?? null);
/** Where each flight ended: the first frame at rest after the air. */
const landings = (fs: Frame[]) => fs.flatMap((f, i) => (f.mode === 'rest' && fs[i - 1]?.mode === 'air' ? [i] : []));
/** A landing frame is on its perch's edge: its base on the perch's top, between the perch's ends (the perch is read in the same frame; at rest it is the one it landed on). */
const onItsPerch = (f: Frame) => f.pt != null && Math.abs(f.y - f.pt) < 3 && f.x >= f.pl! - 1 && f.x <= f.pl! + f.pw! + 1;

test.describe('Cinder: a hop', () => {
  test('crouches, stretches, flies a parabola whose apex is above both ends, lands in the squash pose, and settles', async ({ page }) => {
    await room(page);
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('B')!, { mood: 'listening' }); });
    await still(page);
    await sleep(300);
    const { frames: fs, layout, long } = await stopRecording(page);

    const start = fs.findIndex((f) => f.pose === 'crouch');
    const flight = between(fs, air, (f) => f.mode === 'rest');
    const flying = flight.filter(air);
    expect(start, 'it crouches first').toBeGreaterThanOrEqual(0);
    expect(fs[start].mode).toBe('rest');
    expect(fs[start].pose).toBe('crouch');
    expect(flying.length).toBeGreaterThan(15);

    // the push blends the crouch into the stretch (crouch, plain body, stretch); the takeoff and the landing are stretched, the middle is the plain body
    const poses = flying.map((f) => f.pose);
    expect(poses.slice(0, 6).filter((p, i, all) => p !== all[i - 1])).toEqual(['crouch', 'n', 'stretch']);
    expect(poses[Math.floor(poses.length / 2)]).toBe('n');
    expect(poses[poses.length - 2]).toBe('stretch');

    // a parabola in y, a straight line in x: apex above both ends
    const [ax, ay] = at('A'), [bx, by] = at('B');
    const ys = flying.map((f) => f.y), xs = flying.map((f) => f.x);
    expect(Math.min(...ys)).toBeLessThan(Math.min(ay, by) - 40);
    expect(ys.indexOf(Math.min(...ys))).toBeGreaterThan(flying.length * 0.3);
    expect(ys.indexOf(Math.min(...ys))).toBeLessThan(flying.length * 0.7);
    const moving = flying.slice(5);                              // the arc: from the end of the push (up to four frames, the body speeding up from rest on the perch)
    const fy = quadraticFit(moving.map((f) => f.t), moving.map((f) => f.y)), fx = quadraticFit(moving.map((f) => f.t), moving.map((f) => f.x));
    expect(fy.resid).toBeLessThan(2.5);
    expect(fy.a).toBeGreaterThan(500);                          // gravity: curving down (px/s²)
    expect(Math.abs(fx.a)).toBeLessThan(fy.a * 0.05);           // x is a line: no curvature to speak of
    expect(fx.resid).toBeLessThan(2.5);
    expect(Math.abs(xs[0] - ax)).toBeLessThan(4);
    for (const s of steps(xs)) expect(s).toBeGreaterThanOrEqual(0);
    const land = fs[fs.indexOf(flight[flight.length - 1])];
    expect(Math.abs(land.x - bx)).toBeLessThan(3);
    expect(Math.abs(land.y - by)).toBeLessThan(3);

    // the landing frame is the squash pose, for a beat; then a crouch; then the plain body
    expect(land.mode).toBe('rest');
    expect(land.pose).toBe('squash');
    const after = fs.slice(fs.indexOf(land));
    const squashMs = (after.find((f) => f.pose !== 'squash')?.t ?? 0) - land.t;
    expect(squashMs).toBeGreaterThan(70);
    expect(after.map((f) => f.pose).filter((p, i, all) => p !== all[i - 1])).toEqual(['squash', 'crouch', 'n']);

    // every drawn position is a whole pixel; only transform and opacity ever change on the layer; no long task
    for (const f of fs) { expect(Number.isInteger(f.x) && Number.isInteger(f.y), `${f.x},${f.y}`).toBe(true); }
    expect(layout, 'no layout property changed on the layer').toHaveLength(1);
    expect(long.filter((d) => d > 50), 'long tasks during the hop').toEqual([]);
    await strip(page, 'cinder-hop', flight.slice(-2).length ? fs.slice(start, fs.indexOf(land) + 30) : fs, { max: 14 });
    await trail(page, 'cinder-hop-path', fs.slice(start));
  });
});

test.describe('Cinder: carried, dropped, thrown', () => {
  test('pressing answers at once; carried, it follows the hand 1:1 from where it was grabbed, whatever the speed of the hand', async ({ page }) => {
    await room(page);
    await record(page);
    await page.evaluate(() => { const w = window as Window & { __down?: number }; document.querySelector('.k-cinder-live__hit')!.addEventListener('pointerdown', () => { w.__down = performance.now(); }); });
    const g = await grab(page);
    await sleep(100);
    const pre = (await stopRecording(page)).frames;
    await record(page);
    // feedback on pointer-down, before the hand has moved a pixel: it braces (crouch pose, wide eyes), within a frame or two
    const pressed = await state(page);
    expect(pressed.pressed).toBe(true);
    expect(pressed.pose).toBe('crouch');
    expect(pressed.mode).toBe('rest');
    // then it is picked up (stretched, dangling), and every stop of the hand finds it the same distance away: the grab offset
    let at = g.at;
    const offsets: [number, number][] = [];
    let pickup: Frame[] = [];
    for (const to of [[g.at[0] + 120, g.at[1] - 90], [g.at[0] + 400, g.at[1] - 260], [g.at[0] + 250, g.at[1] - 40]] as [number, number][]) {
      at = await glide(page, at, to, 14, 10);
      await sleep(260);                                   // held still: the hang has settled
      const f = (await stopRecording(page)).frames; await record(page);
      if (!pickup.length) pickup = [...pre.slice(-5), ...f.slice(0, 18)];
      const last = f[f.length - 1];
      expect(last.mode).toBe('drag');
      expect(last.pose).toBe('stretch');
      offsets.push([last.x - at[0], last.y - at[1]]);
    }
    for (const o of offsets) {
      expect(Math.abs(o[0] - g.ox), 'the grab offset in x').toBeLessThanOrEqual(1);
      expect(Math.abs(o[1] - (g.oy + 4)), 'the grab offset in y, with its 2 sprite pixels of hang').toBeLessThanOrEqual(1);
    }
    await stopRecording(page);
    await strip(page, 'cinder-pickup', pickup, { every: 2, max: 14 });
    const down = await page.evaluate(() => (window as Window & { __down?: number }).__down!);
    const first = pre.find((f) => f.t >= down)!;
    expect(first.pose, 'the first frame after the press').toBe('crouch');
    expect(first.t - down).toBeLessThan(40);
    await page.mouse.up();
    await still(page);
  });

  test('pressed in mid-hop it is caught there, from where it is on screen: no jump, and it follows the hand', async ({ page }) => {
    await room(page);
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('B')!, { mood: 'listening' }); });
    await sleep(330);
    // the pointer goes down on its body, in the same frame as it is read (a real mouse could not aim at a body that is moving 8 px a frame)
    const caught = await page.evaluate(() => {
      const hit = document.querySelector('.k-cinder-live__hit')!, r = hit.getBoundingClientRect(), s = window.Kiln.cinder.live().state();
      const at = [r.left + r.width / 2, r.top + r.height / 2];
      (window as Window & { __at?: number[] }).__at = at;
      hit.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: at[0], clientY: at[1], pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, isPrimary: true }));
      return { before: s.mode, t: performance.now(), x: s.x, y: s.y };
    });
    expect(caught.before, 'it was in the air').toBe('air');
    await sleep(250);
    const fired = (type: string, dx: number, dy: number) => page.evaluate(([t, ox, oy]) => {
      const at = (window as Window & { __at?: number[] }).__at!;
      document.querySelector('.k-cinder-live__hit')!.dispatchEvent(new PointerEvent(t as string, { bubbles: true, clientX: at[0] + (ox as number), clientY: at[1] + (oy as number), pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true }));
    }, [type, dx, dy] as const);
    const held = await state(page);
    expect(held.mode).toBe('drag');
    // the hand carries it off, 10 px at a time, one move in each animation frame, as a browser hands a real hand's moves over (once a frame, ahead of the frame's callbacks).
    // Sent from here (`await fired(...); await sleep(14)`) a move lands whenever the round trip does: 14 ms and a round trip is about one frame, so the moves beat against the
    // frames and one frame gets none, or two: a lone 10.8 px step with still frames either side, or 21.5 px. That is the hand's own step, which `spikes` cannot tell from a jump
    // (Cinder follows the hand 1:1, and the same beat fails on the bundle from before the crossfade's rise).
    await page.evaluate(() => new Promise<void>((done) => {
      const at = (window as Window & { __at?: number[] }).__at!, hit = document.querySelector('.k-cinder-live__hit')!;
      let k = 0;
      const frame = () => {
        k++;
        hit.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: at[0] + k * 10, clientY: at[1] - k * 4, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true }));
        if (k < 15) requestAnimationFrame(frame); else done();
      };
      requestAnimationFrame(frame);
    }));
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    const i = fs.findIndex((f) => f.t >= caught.t);
    expect(fs[i + 2].mode, 'caught within a couple of frames').toBe('drag');
    expect(fs[i + 2].pose).toBe('stretch');
    expect(spikes(fs), 'no step unlike its neighbours, from the hop through the catch to the carry').toEqual([]);
    const still_ = fs.slice(i + 8).filter((f) => f.t < caught.t + 240);
    expect(new Set(still_.map((f) => f.x)).size, 'held still: it hangs still').toBeLessThanOrEqual(1);
    expect(Math.abs(still_[0].x - caught.x), 'it is where it was caught, not where it was going').toBeLessThan(6);
    expect(Math.abs(fs[fs.length - 1].x - (caught.x + 150)), 'then it follows the hand').toBeLessThan(4);
    await fired('pointerup', 150, -60);
    await still(page);
    expect(await perchOf(page)).toBeTruthy();
  });

  test('a drop accelerates under gravity, lands in the squash pose, and shakes it off', async ({ page }) => {
    await room(page);
    const g = await grab(page);
    await glide(page, g.at, [g.at[0] + 260, g.at[1] - 480], 24, 12);       // over B, high above it
    await sleep(250);                                                       // still: let go at rest
    await record(page);
    await page.mouse.up();
    await still(page);
    await sleep(250);
    const { frames: fs, layout, long } = await stopRecording(page);
    expect(long.filter((d) => d > 50), 'long tasks while it falls').toEqual([]);
    const fall = fs.filter(air);
    expect(fall.length).toBeGreaterThan(8);
    const ys = fall.map((f) => f.y), v = steps(ys);
    for (let i = 1; i < v.length; i++) expect(v[i], `step ${i} of ${v.join(' ')}`).toBeGreaterThanOrEqual(v[i - 1] - 1.5);     // never slows: gravity
    expect(v[v.length - 1]).toBeGreaterThan(v[1] * 2 + 4);
    expect(v[0]).toBeLessThan(10);                                          // it started from rest
    const fy = quadraticFit(fall.map((f) => f.t), ys);
    expect(fy.a).toBeGreaterThan(1800);                                      // about 2600 px/s²
    expect(fy.a).toBeLessThan(3600);
    expect(fy.resid).toBeLessThan(3);
    expect(spikes(fs), 'sideways it eases, never jumps').toEqual([]);
    expect(await perchOf(page)).toBe('B');
    const land = fs.find((f, i) => f.mode === 'rest' && fs[i - 1]?.mode === 'air')!;
    expect(land.pose).toBe('squash');
    expect(Math.abs(land.x - at('B')[0])).toBeLessThan(4);
    expect(Math.abs(land.y - at('B')[1])).toBeLessThan(3);
    const shake = fs.slice(fs.indexOf(land)).filter((f) => f.pose === 'crouch').length;
    expect(shake).toBeGreaterThan(6);                                       // the crouch and the four shakes
    expect(layout).toHaveLength(1);
    await strip(page, 'cinder-drop', fs.slice(Math.max(0, fs.indexOf(fall[0]) - 2), fs.indexOf(land) + 24), { max: 14 });
  });

  test('a fling carries the hand’s velocity: it lands on the perch nearest where that speed would take it, and never stops on the way', async ({ page }) => {
    await room(page);
    await logPointer(page);
    const g = await grab(page);
    const p = await glide(page, g.at, [g.at[0], g.at[1] - 90], 6, 10);       // up off A…
    await sleep(160);                                                       // …held still…
    await record(page);
    await glide(page, p, [p[0] + 280, p[1]], 7, 6);                         // …and flicked right, let go while still moving
    const hand = await handSpeed(page);
    await page.mouse.up();
    await still(page);
    await sleep(200);
    const { frames: fs, long } = await stopRecording(page);
    expect(long.filter((d) => d > 50), 'long tasks while it flies').toEqual([]);
    expect(hand[0], 'the flick').toBeGreaterThan(900);
    const flight = between(fs, (f) => f.mode === 'drag', (f) => f.mode === 'rest').filter(air);
    expect(flight.length).toBeGreaterThan(8);
    expect(await perchOf(page), 'projected: x + v/2 beyond the right edge: the nearest perch to that is D').toBe('D');
    // it leaves with the speed of the hand (px/s), and never reverses or stalls before it lands
    const xs = flight.map((f) => f.x), dt = (flight[2].t - flight[0].t) / 1000;
    const left = (xs[2] - xs[0]) / dt;
    expect(left, `left at ${Math.round(left)} px/s, the hand let go at ${Math.round(hand[0])}`).toBeGreaterThan(hand[0] * 0.55);
    expect(left).toBeLessThan(hand[0] * 1.5);
    for (const s of steps(xs)) expect(s).toBeGreaterThanOrEqual(0);
    expect(Math.min(...steps(xs).slice(0, -3))).toBeGreaterThan(2);       // moving at every frame of it (no stall at the top of the arc)
    expect(flight[flight.length - 1].t - flight[0].t, 'thrown fast, there fast').toBeLessThan(800);
    expect(await perchOf(page)).toBe('D');
    await strip(page, 'cinder-fling', fs.slice(Math.max(0, fs.indexOf(flight[0]) - 3), fs.indexOf(flight[flight.length - 1]) + 22), { max: 14 });
    await trail(page, 'cinder-fling-path', fs.filter((f) => f.t >= flight[0].t - 600));

    // and flung back the other way it goes the other way: the sign of the velocity decides
    await sleep(1700);                                                      // it stays a moment where it was put down
    await still(page);
    const g2 = await grab(page);
    const up = await glide(page, g2.at, [g2.at[0], g2.at[1] - 60], 5, 10);
    await sleep(160);
    await glide(page, up, [up[0] - 280, up[1]], 7, 6);
    expect((await handSpeed(page))[0]).toBeLessThan(-900);
    await page.mouse.up();
    await still(page);
    expect(await perchOf(page), 'projected far to the left: the nearest is A, not C or B').toBe('A');
  });

  test('at the window’s edge it rubber-bands: the hand draws it out, it never follows all the way', async ({ page }) => {
    await room(page);
    const g = await grab(page);
    const vw = 1440, edge = vw - 11 * 2;                                    // the base may go as far as 11 sprite pixels from the edge
    let p = await glide(page, g.at, [vw - 120 - g.ox, g.at[1] - 200], 20, 6);
    await sleep(250);
    const rows: { over: number; shown: number; band: number }[] = [];
    for (const pull of [20, 100, 300]) {
      p = await glide(page, p, [edge + pull - g.ox, p[1]], 8, 8);                   // the hand is `pull` px past where the base may go
      await sleep(260);
      rows.push({ over: pull, shown: (await drawn(page)).x - edge, band: await page.evaluate(([o, d]) => window.Kiln.motion.rubberband(o, d), [pull, vw] as const) });
    }
    for (const r of rows) {
      expect(r.over).toBeGreaterThan(0);
      expect(Math.abs(r.shown - r.band), `pulled ${r.over} past the edge: shows ${r.shown}, the band says ${r.band.toFixed(1)}`).toBeLessThanOrEqual(2);
      expect(r.shown).toBeLessThan(r.over * 0.56);
    }
    expect(rows[1].shown).toBeGreaterThan(rows[0].shown);
    expect(rows[2].shown).toBeGreaterThan(rows[1].shown);
    expect(rows[2].shown).toBeLessThan(vw);
    await page.mouse.up();
    await still(page);
    const s = await state(page);
    expect(s.x).toBeLessThan(vw);
    expect(s.perch).toBeTruthy();
  });
});

test.describe('Cinder: trips re-target from where it is', () => {
  test('a newer trip in mid-hop goes on from the live position and speed: no snap back, no landing on the old target', async ({ page }) => {
    await room(page, 'A', [...ROOM, { id: 'E', left: 500, top: 360, width: 280 }]);      // E: 305 px from where it will be, so no stepping stone is used
    await record(page);
    await page.evaluate(() => {
      const c = window.Kiln.cinder.live();
      void c.work(document.getElementById('B')!, { mood: 'listening' });
      setTimeout(() => { void c.work(document.getElementById('E')!, { mood: 'listening' }); }, 300);      // well into the first hop
    });
    await sleep(300);
    await still(page);
    await sleep(300);
    const { frames: fs, layout } = await stopRecording(page);
    const moving = fs.filter((f) => f.mode === 'air');
    const xs = moving.map((f) => f.x), ys = moving.map((f) => f.y);
    expect(await perchOf(page)).toBe('E');
    // continuous the whole way: no frame moves more than a hop's speed, none goes back toward A, none rests at B
    expect(spikes(fs), 'every step like its neighbours').toEqual([]);
    for (const s of steps(xs)) expect(s).toBeGreaterThanOrEqual(0);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(at('A')[0] - 1);
    expect(fs.filter((f) => f.mode === 'rest' && Math.abs(f.x - at('B')[0]) < 12 && Math.abs(f.y - at('B')[1]) < 6), 'it never lands on B').toEqual([]);
    // the speed it had when it was re-targeted is the speed it goes on at (sideways), and one apex is not two: it never rose, fell, then rose again from a landing
    const sx = steps(xs).map((d, i) => d * perFrame(moving[i], moving[i + 1]));      // px per 1/60 s: a frame the page dropped doubles a step with no change of speed
    expect(Math.max(...sx.slice(1).map((v, i) => Math.abs(v - sx[i]) / Math.max(1, (moving[i + 2].t - moving[i].t) / 2 / 16.7))), 'x speed changes smoothly').toBeLessThan(8);
    const apexes = steps(ys).filter((v, i, all) => i > 0 && all[i - 1] < 0 && v >= 0).length;
    expect(apexes).toBeLessThanOrEqual(1);
    expect(layout).toHaveLength(1);
    await strip(page, 'cinder-retarget', fs.filter((f, i) => i > 0), { max: 14 });
    await trail(page, 'cinder-retarget-path', fs.filter((f) => f.mode !== 'rest' || f.t > fs[0].t));
  });
});

test.describe('Cinder: its perch moves, resizes, or goes', () => {
  test('a perch that glides (a pane folding): it rides it from the first frame, glued', async ({ page }) => {
    await room(page, 'C');
    await record(page);
    await page.evaluate(() => { const c = document.getElementById('C')!; c.style.transition = 'left 500ms ease-in-out'; requestAnimationFrame(() => { c.style.left = '860px'; }); });
    await sleep(900);
    await still(page);
    const { frames: fs, layout } = await stopRecording(page);
    const over = fs.filter((f) => f.pl != null && f.o > 0.9 && f.pl !== 680 && f.pl !== 860);
    expect(over.length).toBeGreaterThan(15);
    for (const f of over) expect(Math.abs(f.x - (f.pl! + f.pw! / 2)), `at ${Math.round(f.t - fs[0].t)} ms`).toBeLessThanOrEqual(4);
    for (const f of over) expect(f.y).toBe(400);
    const end = fs[fs.length - 1];
    expect(end.x).toBe(860 + 140);
    expect(layout).toHaveLength(1);
  });

  test('a perch that jumps (a relayout): the jump is eased out, never a snap; it ends exactly on the perch', async ({ page }) => {
    await room(page, 'C');
    await record(page);
    await page.evaluate(() => { document.getElementById('C')!.style.left = '900px'; });      // 220 px, at once
    await sleep(1300);
    const { frames: fs } = await stopRecording(page);
    const xs = fs.map((f) => f.x), start = fs.findIndex((f) => f.x !== xs[0]);
    expect(start).toBeGreaterThan(0);
    expect(fs[start].t - fs[0].t, 'it notices within a few frames').toBeLessThan(400);
    const moved = xs.slice(start - 1);
    for (const s of steps(moved)) expect(s, 'it only ever moves toward the perch').toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps(moved)), 'no frame takes more than a third of the jump').toBeLessThan(220 / 3);
    expect(steps(moved)[0], 'it starts gently').toBeLessThan(60);
    expect(Math.max(...xs)).toBeLessThanOrEqual(900 + 140);      // critically damped: no overshoot
    expect(xs[xs.length - 1]).toBe(900 + 140);
    expect(fs[fs.length - 1].y).toBe(400);
    for (const f of fs) expect(f.o).toBe(1);                     // it stayed
  });

  test('a perch that resizes: it keeps its place along the edge and never leaves it', async ({ page }) => {
    await room(page, 'C', [...ROOM.filter((p) => p.id !== 'C'), { id: 'C', left: 680, top: 400, width: 280, where: 'right' }]);
    await record(page);
    await page.evaluate(() => { const c = document.getElementById('C')!; c.style.transition = 'width 400ms ease'; requestAnimationFrame(() => { c.style.width = '120px'; }); });
    await sleep(900);
    const { frames: fs } = await stopRecording(page);
    for (const f of fs.filter((f) => f.pl != null)) {
      expect(f.x, 'on the edge: its base stays over the perch').toBeGreaterThanOrEqual(f.pl! + 16 - 1);
      expect(f.x).toBeLessThanOrEqual(f.pl! + f.pw! - 16 + 1);
    }
    const end = fs[fs.length - 1];
    expect(end.x).toBeLessThanOrEqual(680 + 120 - 15);
    expect(end.x).toBeGreaterThanOrEqual(680 + 60);
  });

  test('a perch that goes: it goes home, by a hop from where it stood, and stays on screen', async ({ page }) => {
    await room(page, 'C', ROOM, );
    await page.evaluate(() => { window.Kiln.cinder.live().homeSelector = '#A'; });
    await record(page);
    await page.evaluate(() => { document.getElementById('C')!.remove(); });
    await sleep(300);
    await still(page);
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    expect(await perchOf(page)).toBe('A');
    const first = fs[0];
    expect(Math.abs(first.x - at('C')[0])).toBeLessThan(3);
    expect(fs.filter((f) => f.mode === 'air').length).toBeGreaterThan(10);
    expect(spikes(fs), 'every step like its neighbours').toEqual([]);
    for (const f of fs) expect(f.o, 'it never fades or flickers on the way').toBe(1);
    const air_ = fs.filter((f) => f.mode === 'air');
    expect(air_[air_.length - 1].x).toBeLessThan(air_[0].x);
  });

  test('a perch that is drawn again in the same place (a re-render): it stays, with no hop', async ({ page }) => {
    await room(page, 'C');
    await record(page);
    await page.evaluate(() => {
      const old = document.getElementById('C')!, fresh = old.cloneNode(true) as HTMLElement;
      old.replaceWith(fresh);
    });
    await sleep(900);
    const { frames: fs } = await stopRecording(page);
    for (const f of fs) { expect(f.mode).toBe('rest'); expect(f.x).toBe(820); expect(f.y).toBe(400); expect(f.o).toBe(1); }
    expect(await perchOf(page)).toBe('C');
    expect(await page.evaluate(() => window.Kiln.cinder.live().state().perch?.isConnected)).toBe(true);
  });

  test('the perch it is heading for is drawn again mid-hop (a re-render): it goes on to the new one and lands on it', async ({ page }) => {
    await room(page);
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('B')!, { mood: 'listening' }); });
    await sleep(330);                                        // in the air
    await page.evaluate(() => { const old = document.getElementById('B')!; old.replaceWith(old.cloneNode(true)); });
    await still(page);
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    expect(await perchOf(page)).toBe('B');
    expect(await page.evaluate(() => window.Kiln.cinder.live().state().perch?.isConnected), 'the new element, not the old').toBe(true);
    const land = fs.find((f, i) => f.mode === 'rest' && fs[i - 1]?.mode === 'air')!;
    expect([land.x, land.y, land.pose]).toEqual([560, 540, 'squash']);
    expect(spikes(fs), 'every step like its neighbours').toEqual([]);
  });

  test('a route that hides the layer and shows it again in one commit, its old perch gone and home elsewhere: it is there, faded in, never seen crossing', async ({ page }) => {
    await room(page, 'C');
    await page.evaluate(() => { window.Kiln.cinder.live().homeSelector = '#A'; });
    await record(page);
    await page.evaluate(() => {
      const c = window.Kiln.cinder.live();
      c.el.hidden = true;                                   // what useCinder's cleanup and the next page's effect do, in one commit
      document.getElementById('C')!.remove();
      c.el.hidden = false;
      void c.home();
    });
    await sleep(1600);
    await still(page);
    const { frames: fs } = await stopRecording(page);
    expect(spikes(fs)).toEqual([]);
    expect(fs.filter((f) => f.o > 0.05 && f.mode === 'air'), 'no hop across the screen').toEqual([]);
    expect(Math.min(...fs.map((f) => f.o))).toBeLessThan(0.05);
    const end = fs[fs.length - 1];
    expect([end.x, end.y, end.o]).toEqual([300, 720, 1]);
    expect(await perchOf(page)).toBe('A');
  });

  test('the work moves to another group (the followed piece changes): it goes to the new one', async ({ page }) => {
    await room(page, 'A');
    await page.evaluate(() => {
      document.getElementById('B')!.setAttribute('data-hot', '');
      window.Kiln.cinder.live().follow('#arena [data-hot]');
    });
    await expect.poll(() => perchOf(page), { timeout: 8000 }).toBe('B');
    await still(page);
    await record(page);
    await page.evaluate(() => { document.getElementById('B')!.removeAttribute('data-hot'); document.getElementById('D')!.setAttribute('data-hot', ''); });
    await expect.poll(() => perchOf(page), { timeout: 8000 }).toBe('D');
    await still(page);
    const { frames: fs } = await stopRecording(page);
    expect(fs.some((f) => f.mode === 'air')).toBe(true);
    expect(spikes(fs)).toEqual([]);
    expect((await state(page)).mood).toBe('working');
    await page.evaluate(() => window.Kiln.cinder.live().follow(null));
  });
});

test.describe('Cinder: scrolling the perch’s scroller', () => {
  test('it rides its perch 1:1 while the scroller scrolls, fades out when the perch leaves the scroller, and returns with it', async ({ page }) => {
    await room(page, 'B');
    await page.evaluate(() => {
      const stage = document.getElementById('arena')!, sc = document.createElement('div');
      sc.id = 'S'; sc.style.cssText = 'position:absolute;left:880px;top:140px;width:380px;height:300px;overflow:auto;background:#1f1f24;border-radius:6px';
      sc.innerHTML = '<div style="height:170px"></div><div id="SP" data-cinder-perch="center" style="height:40px;margin:0 60px;background:#34343b;border-radius:6px"></div><div style="height:900px"></div>';
      stage.appendChild(sc);
      window.Kiln.cinder.live().sit(document.getElementById('SP')!);
    });
    await page.waitForTimeout(600);
    const sc = (await page.locator('#S').boundingBox())!;
    await page.mouse.move(sc.x + 20, sc.y + 150);
    await record(page);
    for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 30); await sleep(24); }       // up through the top of the scroller
    await sleep(500);
    for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, -30); await sleep(24); }      // and back
    await sleep(900);
    const { frames: fs, layout } = await stopRecording(page);
    const seen = fs.filter((f) => f.pt != null && f.o > 0.5);
    expect(seen.length).toBeGreaterThan(30);
    for (const f of seen) expect(Math.abs(f.y - f.pt!), `glued to its perch at ${Math.round(f.t - fs[0].t)} ms`).toBeLessThanOrEqual(1);
    // the perch leaves the scroller: it fades out following it, and is gone within a fade
    const outside = fs.filter((f) => f.pt != null && f.pt < sc.y - 3 && f.t > fs[0].t + 100);
    expect(outside.length).toBeGreaterThan(5);
    const gone = outside.find((f) => f.o < 0.05);
    expect(gone, 'faded out entirely while the perch was outside the scroller').toBeTruthy();
    expect(gone!.t - outside[0].t).toBeLessThan(250);
    const fading = outside.slice(0, outside.indexOf(gone!));
    for (let i = 1; i < fading.length; i++) expect(fading[i].o, 'only ever fading out').toBeLessThanOrEqual(fading[i - 1].o + 0.001);
    expect(Math.min(...fs.map((f) => f.o)), 'it faded out while the perch was out of the scroller').toBeLessThan(0.1);
    expect(fs[fs.length - 1].o).toBe(1);
    expect(Math.abs(fs[fs.length - 1].y - (sc.y + 170))).toBeLessThanOrEqual(1);
    expect(layout).toHaveLength(1);
  });
});

/** The hidden tab, as the page sees it: `document.hidden` and `visibilityState`, then the event (the recorder marks where it falls in its frame log). */
const visibility = (page: Page, hidden: boolean) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
  return performance.now();
}, hidden);

test.describe('Cinder: the tab goes hidden, then visible', () => {
  test('it pauses; back, with its perch moved meanwhile, it is simply there, faded in: never a body crossing the screen', async ({ page }) => {
    await room(page, 'C');
    await record(page);
    await visibility(page, true);
    await page.evaluate(() => { document.getElementById('C')!.style.left = '300px'; });     // the perch moves while nobody is looking
    await sleep(500);
    await visibility(page, false);
    await sleep(900);
    await still(page);
    const { frames: fs, marks } = await stopRecording(page);
    const gone = marks.find((m) => m.type === 'hidden')!.at, back = marks.find((m) => m.type === 'visible')!.at;   // where the events sit in the frame log: before and after are positions, not time stamps
    const hidden = fs.slice(gone, back);
    expect(hidden.length).toBeGreaterThan(5);
    for (const f of hidden) { expect(f.x, 'paused where it was').toBe(820); expect(f.y).toBe(400); expect(f.mode).toBe('rest'); }
    const after = fs.slice(back);
    const shown = after.filter((f) => f.o > 0.05);
    for (const f of shown) { expect(f.x, `${Math.round(f.t - after[0].t)} ms after`).toBe(300 + 140); expect(f.y).toBe(400); }      // visible only at the perch
    const rises = after.every((f, i) => i === 0 || f.o >= after[i - 1].o - 0.001);
    expect((shown[0]?.o ?? 1) < 0.2 || rises, `it comes in from nothing: the first frame seen is faint, or the fade only rises (${after.slice(0, 8).map((f) => f.o.toFixed(2)).join(' ')})`).toBe(true);   // a page that stalls past the 160 ms fade shows it whole at once
    expect(after[after.length - 1].o).toBe(1);
    expect(after.filter((f) => f.mode === 'air')).toEqual([]);
  });

  test('in mid-hop it stops; back, it is at the end of its trip (faded in), not in the air', async ({ page }) => {
    await room(page, 'A');
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('B')!, { mood: 'listening' }); });
    await sleep(380);
    await visibility(page, true);
    const mid = await state(page);
    await sleep(500);
    await visibility(page, false);
    await sleep(900);
    await still(page);
    const { frames: fs, marks } = await stopRecording(page);
    expect(mid.mode).toBe('air');
    const gone = marks.find((m) => m.type === 'hidden')!.at, back = marks.find((m) => m.type === 'visible')!.at;   // positions in the frame log, not time stamps
    const frozen = fs.slice(gone, back);
    expect(frozen.length).toBeGreaterThan(5);
    expect(new Set(frozen.map((f) => `${f.x},${f.y}`)).size, 'paused in the air').toBe(1);
    const shown = fs.slice(back).filter((f) => f.o > 0.05);
    for (const f of shown) { expect(f.x).toBe(560); expect(f.y).toBe(540); }
    expect(await perchOf(page)).toBe('B');
    expect((await state(page)).mode).toBe('rest');
  });

  test('back with nothing moved: nothing happens (no fade, no hop)', async ({ page }) => {
    await room(page, 'C');
    await record(page);
    await visibility(page, true);
    await sleep(300);
    await visibility(page, false);
    await sleep(600);
    const { frames: fs } = await stopRecording(page);
    for (const f of fs) { expect(f.o).toBe(1); expect(f.x).toBe(820); expect(f.y).toBe(400); }
  });
});

test.describe('Cinder: reduced motion gives fades only', () => {
  test.use({ reducedMotion: 'reduce' });

  test('a trip fades out, moves while invisible, and fades in: no hop, no pose, only opacity', async ({ page }) => {
    await room(page, 'A');
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('C')!, { mood: 'listening' }); });
    await still(page);
    await sleep(500);
    const { frames: fs, layout } = await stopRecording(page);
    expect(fs.filter((f) => f.mode === 'air')).toEqual([]);
    expect(new Set(fs.map((f) => f.pose))).toEqual(new Set(['n']));
    let moved = 0;
    for (let i = 1; i < fs.length; i++) if (fs[i].x !== fs[i - 1].x || fs[i].y !== fs[i - 1].y) { moved++; expect(Math.max(fs[i].o, fs[i - 1].o), 'it only moves while it cannot be seen').toBeLessThan(0.2); }
    expect(moved).toBe(1);
    expect(Math.min(...fs.map((f) => f.o))).toBeLessThan(0.05);
    expect(fs[fs.length - 1].o).toBe(1);
    expect(fs[fs.length - 1].x).toBe(820);
    expect(layout).toHaveLength(1);
    expect(await perchOf(page)).toBe('C');
  });

  test('it can still be carried; let go, it fades onto the perch below instead of falling', async ({ page }) => {
    await room(page, 'A');
    const g = await grab(page);
    await glide(page, g.at, [g.at[0] + 260, g.at[1] - 300], 16, 10);
    await sleep(200);
    await record(page);
    const carried = await state(page);
    expect(carried.mode).toBe('drag');
    await page.mouse.up();
    await still(page);
    await sleep(500);
    const { frames: fs } = await stopRecording(page);
    expect(Math.min(...fs.map((f) => f.o)), 'it faded out').toBeLessThan(0.05);
    for (let i = 1; i < fs.length; i++) if (fs[i].x !== fs[i - 1].x || fs[i].y !== fs[i - 1].y) expect(Math.max(fs[i].o, fs[i - 1].o), 'let go, it moves only while it cannot be seen').toBeLessThan(0.2);
    expect(fs.filter((f) => f.o > 0.5 && f.mode === 'air' && f.y !== fs[0].y), 'no fall').toEqual([]);
    expect(await perchOf(page)).toBe('B');
  });

  test('a perch that jumps is simply followed; the reactions do not hop', async ({ page }) => {
    await room(page, 'B');
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().react('nod'); void window.Kiln.cinder.live().react('delight'); });
    await sleep(1800);
    const { frames: fs } = await stopRecording(page);
    expect(fs.filter((f) => f.mode === 'air')).toEqual([]);
    for (const f of fs) { expect(f.x).toBe(560); expect(f.y).toBe(540); }
  });
});

test.describe('Cinder: attention, doze, reactions', () => {
  test('the order is carried > hovered > attended > typing > a nearby hovered control > its work > the pointer, and each is looked at', async ({ page }) => {
    await room(page, 'B');
    await page.evaluate(() => {
      const stage = document.getElementById('arena')!;
      stage.insertAdjacentHTML('beforeend',
        '<div id="H" data-cinder-perch="left" style="position:absolute;left:100px;top:320px;width:300px;height:76px;background:#34343b;border-radius:6px"><textarea aria-label="Say" style="width:280px;height:50px;margin:10px"></textarea></div>' +
        '<button id="ctl" style="position:absolute;left:760px;top:540px;width:80px;height:40px">Go</button>' +
        '<div id="att" style="position:absolute;left:900px;top:800px;width:40px;height:20px;background:#3a3a42"></div>');
      window.Kiln.cinder.live().homeSelector = '#H';
    });
    const look = () => page.evaluate(() => window.Kiln.cinder.live().state().look.join(','));
    const toward = (want: string, why: string) => expect.poll(look, { message: why, timeout: 3000 }).toBe(want);
    await page.mouse.move(2, 2);
    await toward('0,0', 'nothing to look at');
    await page.mouse.move(900, 300);
    await toward('1,-1', 'the pointer, up and to the right');
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('B')!); });
    await toward('0,1', 'its work, below it: over the pointer');
    await page.mouse.move(800, 560);
    await toward('1,0', 'a control it is near, being hovered: over its work');
    await page.locator('#H textarea').click();
    await page.keyboard.type('Hello', { delay: 30 });
    await toward('-1,0', 'someone typing at home: over the hovered control');
    await page.evaluate(() => { window.Kiln.cinder.live().attend(document.getElementById('att')!, 4000); });
    await toward('1,1', 'what it was asked to attend to: over typing');
    const hb = await hitBox(page);
    await page.mouse.move(hb.x + 3, hb.y + hb.h - 3);
    await toward('-1,1', 'the pointer on it: over what it was asked to attend to');
    await page.mouse.down();
    await glide(page, [hb.x + 3, hb.y + hb.h - 3], [hb.x + 3, hb.y + hb.h - 40], 6, 12);
    await sleep(200);
    await toward('0,1', 'carried: it looks down, over everything');
    await page.mouse.up();
    await still(page);
  });

  test('it dozes after dozeAfter (25 s by default) with no input, and a pointer move wakes it with a little shake', async ({ page }) => {
    await page.goto('/p/harbour');
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().shown)).toBe(true);
    expect(await page.evaluate(() => window.Kiln.cinder.live().dozeAfter)).toBe(25000);
    await room(page, 'B');
    await page.evaluate(() => { const c = window.Kiln.cinder.live(); c.dozeAfter = 1200; c.mood('idle'); });
    await page.mouse.move(2, 2);
    await sleep(500);
    expect((await state(page)).mood).toBe('idle');
    await expect.poll(() => state(page).then((s) => s.mood), { timeout: 4000 }).toBe('asleep');
    await record(page);
    await page.mouse.move(700, 400);
    await expect.poll(() => state(page).then((s) => s.mood), { timeout: 1500 }).toBe('idle');
    await sleep(500);
    const { frames: fs } = await stopRecording(page);
    expect(new Set(fs.filter((f) => f.t < fs[0].t + 400).map((f) => f.svg)).size, 'the shake: a few different frames').toBeGreaterThan(3);
  });

  test('nod, delight, startle and done: each plays, each resolves, and Cinder is back on its perch', async ({ page }) => {
    await room(page, 'B');
    const rise = async (kind: 'nod' | 'delight') => {
      await record(page);
      const ok = await page.evaluate((k) => window.Kiln.cinder.live().react(k), kind);
      await still(page); await sleep(150);
      const { frames: fs } = await stopRecording(page);
      expect(ok).toBe(true);
      const y = Math.min(...fs.map((f) => f.y));
      expect(fs[fs.length - 1].x).toBe(560); expect(fs[fs.length - 1].y).toBe(540);
      expect(fs.some((f) => f.pose === 'squash')).toBe(true);
      return { rose: 540 - y, fs };
    };
    const nod = await rise('nod');
    expect(nod.rose).toBeGreaterThanOrEqual(5); expect(nod.rose).toBeLessThanOrEqual(14);
    await sleep(1100);
    const delight = await rise('delight');
    expect(delight.rose).toBeGreaterThanOrEqual(22); expect(delight.rose).toBeLessThanOrEqual(45);
    expect(delight.fs.some((f) => /opacity="0\./.test(f.svg)), 'sparks').toBe(true);
    await strip(page, 'cinder-delight', delight.fs, { max: 14 });

    // startle: away from what it was looking at, and it needs help
    await page.evaluate(() => { const c = window.Kiln.cinder.live(); c.mood('listening'); c.attend(document.getElementById('C')!, 3000); });
    const x0 = (await state(page)).x;
    await page.evaluate(() => window.Kiln.cinder.live().react('startle'));
    await still(page);
    const after = await state(page);
    expect(after.x, 'it jumps away from what startled it').toBeLessThan(x0 - 10);
    expect(after.mood).toBe('help');

    // done: white-hot, then it cools back to graphite
    await page.evaluate(() => { const c = window.Kiln.cinder.live(); c.mood('idle'); void c.react('done'); });
    expect((await state(page)).mood).toBe('done');
    await expect.poll(() => state(page).then((s) => s.mood), { timeout: 6000 }).toBe('idle');
  });

  test('it goes where the work is: work() lands and resolves, the mood is working, home() brings it back and stops the following', async ({ page }) => {
    await room(page, 'A');
    await page.evaluate(() => { window.Kiln.cinder.live().homeSelector = '#A'; });
    const landed = await page.evaluate(() => window.Kiln.cinder.live().work(document.getElementById('B')!));
    expect(landed).toBe(true);
    let s = await state(page);
    expect([s.mode, s.perch, s.mood, s.work]).toEqual(['rest', 'B', 'working', true]);
    const home = await page.evaluate(() => window.Kiln.cinder.live().home());
    expect(home).toBe(true);
    s = await state(page);
    expect([s.mode, s.perch, s.work]).toEqual(['rest', 'A', false]);
    // an older trip is replaced by a newer: the older resolves false
    const both = await page.evaluate(async () => {
      const c = window.Kiln.cinder.live();
      const first = c.work(document.getElementById('B')!), second = c.work(document.getElementById('D')!);
      return [await first, await second];
    });
    expect(both).toEqual([false, true]);
    expect(await perchOf(page)).toBe('D');
  });
});

test.describe('Cinder: never over text or controls, never in a menu', () => {
  test('on a perch with words and a button above its middle, it rests where it covers neither', async ({ page }) => {
    await room(page, 'A', [{ id: 'A', left: 160, top: 720, width: 280 }, { id: 'P', left: 500, top: 520, width: 520 }]);
    await page.evaluate(() => {
      document.getElementById('arena')!.insertAdjacentHTML('beforeend',
        '<p id="words" style="position:absolute;left:640px;top:484px;margin:0;font:14px/20px sans-serif;color:#ddd;width:200px">These words are above its middle</p>' +
        '<button id="btn" style="position:absolute;left:870px;top:484px;width:70px;height:34px">Open</button>');
    });
    await page.evaluate(() => window.Kiln.cinder.live().work(document.getElementById('P')!, { mood: 'listening' }));
    await still(page);
    await sleep(900);
    expect(await covered(page, '#arena')).toEqual([]);
  });

  test('a menu over its perch’s edge: it goes out of sight, and is back when the menu closes', async ({ page }) => {
    await room(page, 'B');
    await page.evaluate(() => {
      document.getElementById('arena')!.insertAdjacentHTML('beforeend', '<div id="menu" role="menu" style="position:absolute;left:380px;top:500px;width:360px;height:120px;background:#2a2a30;border-radius:8px"></div>');
    });
    await expect.poll(() => state(page).then((s) => s.shown), { timeout: 4000 }).toBe(false);
    await page.evaluate(() => document.getElementById('menu')!.remove());
    await expect.poll(() => state(page).then((s) => s.shown), { timeout: 4000 }).toBe(true);
  });
});

/** Cinder's resting body against every visible word and every control on the page (the design checks' glyph overlap): what it covers, as text. */
const covered = (page: Page, scope = 'body') => page.evaluate((root) => {
  const s = window.Kiln.cinder.live().state();
  if (s.mode !== 'rest' || !s.shown) return [] as string[];
  const hit = document.querySelector('.k-cinder-live__hit')!.getBoundingClientRect(), box = { l: hit.left + 2, t: hit.top + 2, r: hit.right - 2, b: hit.bottom - 1 };
  const hits: string[] = [], rg = document.createRange();
  const skip = (el: Element) => el.closest('.k-cinder-layer, .k-sr, .k-tip') || getComputedStyle(el).visibility === 'hidden';
  for (const walk = document.createTreeWalker(document.querySelector(root)!, NodeFilter.SHOW_TEXT); walk.nextNode();) {
    const n = walk.currentNode as Text, el = n.parentElement;
    if (!/\S/.test(n.data) || !el || skip(el) || el.closest('script,style,textarea')) continue;
    let hidden = false, cl = { l: -1e9, t: -1e9, r: 1e9, b: 1e9 };
    for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || +cs.opacity === 0) { hidden = true; break; }
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const q = e.getBoundingClientRect(); cl = { l: Math.max(cl.l, q.left), t: Math.max(cl.t, q.top), r: Math.min(cl.r, q.right), b: Math.min(cl.b, q.bottom) }; }
    }
    if (hidden) continue;
    rg.selectNodeContents(n);
    for (const q0 of rg.getClientRects()) {
      const q = { left: Math.max(q0.left, cl.l), right: Math.min(q0.right, cl.r), top: Math.max(q0.top, cl.t), bottom: Math.min(q0.bottom, cl.b) };
      if (q.right - q.left > 0 && Math.min(box.r, q.right) - Math.max(box.l, q.left) > 1 && Math.min(box.b, q.bottom - 2) - Math.max(box.t, q.top + 2) > 1) hits.push('text: ' + n.data.trim().slice(0, 30));
    }
  }
  for (const el of document.querySelectorAll(root + ' button, ' + root + ' a[href], ' + root + ' input, ' + root + ' select, ' + root + ' summary, ' + root + ' [role="button"], ' + root + ' [role="tab"]')) {
    if (el.closest('.k-cinder-layer') || el.contains(s.perch) || !(el as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;   // the rail that folds the conversation holds the perch made for it
    const q = el.getBoundingClientRect();
    if (q.width && Math.min(box.r, q.right) - Math.max(box.l, q.left) > 2 && Math.min(box.b, q.bottom) - Math.max(box.t, q.top) > 2) hits.push('control: ' + (el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 20) || el.tagName));
  }
  for (const el of document.querySelectorAll('.k-topbar, [role="menu"], [role="dialog"]')) {      // never in the top bar, a menu or a dialog (the gaps between their controls too)
    if (el.closest('.k-cinder-layer') || !(el as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const q = el.getBoundingClientRect();
    if (q.width && Math.min(box.r, q.right) - Math.max(box.l, q.left) > 2 && Math.min(box.b, q.bottom) - Math.max(box.t, q.top) > 2) hits.push('over: ' + (el.getAttribute('aria-label') || el.className.toString().split(' ')[0]));
  }
  return hits;
}, scope);

/** ───────────────────────────── in the app ───────────────────────────── */

/** A page of the app with Harbour in `status`, and Cinder on it and still. */
async function app(page: Page, request: APIRequestContext, status: string, url: string) {
  await scenario(request, status);
  await page.goto(url);
  await expect(page.locator('.k-composer')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().shown), { timeout: 15_000 }).toBe(true);
  await page.mouse.move(2, 2);
  await quiet(page);
}
const layers = (page: Page) => page.locator('.k-cinder-layer:not([hidden])');
/**
 * A page card of the Build canvas wholly in its pane, by its key: at rest the camera frames what matters now at a size that can be read (canvas.tsx `FLOOR`),
 * so not every card is in view. `far`: the one farthest from where Cinder is; else the first.
 */
const cardInView = (page: Page, far = false) => page.evaluate((far) => {
  const pane = document.querySelector('.s-bc__canvas')!.getBoundingClientRect(), s = window.Kiln.cinder.live().state() as unknown as { x: number; y: number };
  const cards = [...document.querySelectorAll<HTMLElement>('.s-bc [data-key^="page:"]')].map((e) => [e.dataset.key!, e.getBoundingClientRect()] as const)
    .filter(([, r]) => r.top > pane.top + 60 && r.bottom < pane.bottom - 60 && r.left > pane.left && r.right < pane.right);
  const d = (r: DOMRect) => Math.hypot(r.left + r.width / 2 - s.x, r.top - s.y);
  return (far ? cards.sort((a, b) => d(b[1]) - d(a[1])) : cards)[0]?.[0] ?? '';
}, far);
const viewBtn = (page: Page, name: string) => page.getByRole('group', { name: 'View' }).getByRole('button', { name, exact: true });
/** Where Cinder sits, as the page shows it: the perch it is on and whether its base is on that perch's top edge. */
const seated = (page: Page) => page.evaluate(() => {
  const s = window.Kiln.cinder.live().state(), p = s.perch as HTMLElement | null;
  if (!p?.isConnected) return { ok: false, why: 'no perch' };
  const r = p.getBoundingClientRect(), t = getComputedStyle(document.querySelector('.k-cinder-live__body')!).transform, m = new DOMMatrix(t === 'none' ? undefined : t);
  const x = m.m41 + 32, y = m.m42 + 46;
  return { ok: Math.abs(y - r.top) <= 3 && x >= r.left && x <= r.right, why: `base (${x}, ${y}) perch top ${r.top} ${r.left}..${r.right}`, perch: p.className.split(' ')[0] };
});

const VIEWS = [
  { name: 'Home', status: 'DRAFTING', url: '/', mood: 'idle' },
  { name: 'Brief', status: 'DRAFTING', url: '/p/harbour?view=brief', mood: 'idle' },
  { name: 'Build, ready to build', status: 'SPEC_READY', url: '/p/harbour?view=build', mood: 'idle' },
  { name: 'Build, working', status: 'BUILDING', url: '/p/harbour?view=build', mood: 'working' },
  { name: 'Build, failed', status: 'FAILED', url: '/p/harbour?view=build', mood: 'help' },
  { name: 'App', status: 'LIVE', url: '/p/harbour?view=app', mood: 'idle' },
  { name: 'App, asleep', status: 'STOPPED', url: '/p/harbour?view=app', mood: 'asleep' },
];
test.describe('Cinder: every workspace view and Home', () => {
  for (const v of VIEWS) {
    test(`${v.name}: one Cinder, its mood true, on a perch, never over a word or a control, and it can be carried and put down`, async ({ page, request }) => {
      const errors = consoleErrors(page);
      await app(page, request, v.status, v.url);
      if (v.mood === 'working') {   // the canvas is laid out a moment after the page opens, and the character goes to the page being written when it is
        await expect.poll(() => page.evaluate(() => !!window.Kiln.cinder.live().state().work), { timeout: 15_000 }).toBe(true);
        await still(page, 15_000);
      }
      await expect(layers(page)).toHaveCount(1);
      await expect(page.locator('.k-cinder'), 'no static mark while the live one shows').toHaveCount(0);
      expect((await state(page)).mood).toBe(v.mood);
      const at = await seated(page);
      expect(at.ok, at.why).toBe(true);
      // at rest it covers nothing: sampled for four seconds, with the pointer away
      for (let i = 0; i < 26; i++) { expect(await covered(page), `sample ${i}`).toEqual([]); await sleep(150); }
      // carried and put down: it goes where it is dropped, onto a perch, still covering nothing
      const hb = await hitBox(page), g = await grab(page);
      await glide(page, g.at, [Math.min(1300, g.at[0] + 320), Math.max(260, g.at[1] + (hb.y > 450 ? -240 : 200))], 14, 10);
      await sleep(250);
      expect((await state(page)).mode).toBe('drag');
      await page.mouse.up();
      await still(page, 15_000);
      await page.mouse.move(2, 2);
      await sleep(1900);
      await still(page, 15_000);
      const s = await state(page);
      expect(s.shown).toBe(true);
      expect(s.mood).toBe(v.mood);
      const after = await seated(page);
      expect(after.ok, after.why).toBe(true);
      expect(await covered(page)).toEqual([]);
      await expect(layers(page)).toHaveCount(1);
      expect(errors).toEqual([]);
      await shot(page, `cinder-view-${v.name.toLowerCase().replace(/[^a-z]+/g, '-')}`);
    });
  }
});

test.describe('Cinder in the app: hops, and where its perch moves', () => {
  test('a hop to a page of the Build canvas (a plan that waits): no long task, only transform and opacity, apex above both ends', async ({ page, request }) => {
    await app(page, request, 'SPEC_READY', '/p/harbour?view=build');
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.querySelector('.s-bc [data-key="page:patients"]')!, { mood: 'idle' }); });
    await expect.poll(() => perchOf(page).then(() => page.evaluate(() => (window.Kiln.cinder.live().state().perch as HTMLElement).dataset.key ?? '')), { timeout: 10_000 }).toBe('page:patients');
    await still(page);
    await sleep(300);
    const { frames: fs, layout, long } = await stopRecording(page);
    const flying = fs.filter(air);
    expect(flying.length).toBeGreaterThan(15);
    expect(layout, 'no layout property changed on the layer').toHaveLength(1);
    expect(long.filter((d) => d > 50), 'long tasks').toEqual([]);
    const ys = flying.map((f) => f.y), first = fs[0], last = fs[fs.length - 1];
    expect(Math.min(...ys)).toBeLessThan(Math.min(first.y, last.y) - 10);
    expect(fs.find((f, i) => f.mode === 'rest' && fs[i - 1]?.mode === 'air')!.pose).toBe('squash');
    expect((await seated(page)).ok).toBe(true);
    await page.evaluate(() => window.Kiln.cinder.live().home());
    await still(page);
    expect(await covered(page)).toEqual([]);
  });

  test('a hop to a page of the Build canvas (a plan that waits) is a push, not a throw: from its seat and again from the stone it lands on', async ({ page, request }) => {
    await app(page, request, 'SPEC_READY', '/p/harbour?view=build');
    const key = await cardInView(page, true);   // the card farthest from it, of those in view
    await record(page);
    await page.evaluate((k) => { void window.Kiln.cinder.live().work(document.querySelector(`.s-bc [data-key="${k}"]`)!, { mood: 'idle' }); }, key);
    await expect.poll(() => page.evaluate(() => (window.Kiln.cinder.live().state().perch as HTMLElement).dataset.key ?? ''), { timeout: 10_000 }).toBe(key);
    await still(page);
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    expect(pushOff(fs), 'from the seat').toEqual([]);
    const land = fs.findIndex((f, i) => i > 0 && f.mode === 'rest' && fs[i - 1].mode === 'air');
    expect(land, 'the way is two hops: a stone between').toBeGreaterThan(0);
    expect(pushOff(fs.slice(land)), 'from the stone').toEqual([]);
    // the push does not move where it lands: every flight ends on its perch's edge, and the last one where it sits (no step after the squash)
    const ends = landings(fs), seat = await state(page), last = fs[ends[ends.length - 1]];
    expect(ends.length, 'a stone and the page card').toBe(2);
    for (const i of ends) expect(onItsPerch(fs[i]), `landing at frame ${i} (${fs[i].x}, ${fs[i].y}) is on the edge of its perch (${fs[i].pl}..${fs[i].pl! + fs[i].pw!} at ${fs[i].pt})`).toBe(true);
    expect([Math.abs(last.x - seat.x) < 3, Math.abs(last.y - seat.y) < 3], `the last landing (${last.x}, ${last.y}) is where it sits (${seat.x}, ${seat.y})`).toEqual([true, true]);
  });

  test('panning the canvas: Cinder on a page card rides it 1:1, and is back on it when the camera comes back', async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 560 });
    await app(page, request, 'SPEC_READY', '/p/harbour?view=build');
    const key = await cardInView(page);
    await page.evaluate((k) => { void window.Kiln.cinder.live().work(document.querySelector(`.s-bc [data-key="${k}"]`)!, { mood: 'idle' }); }, key);
    await expect.poll(() => page.evaluate(() => (window.Kiln.cinder.live().state().perch as HTMLElement).dataset.key ?? ''), { timeout: 10_000 }).toBe(key);
    await still(page);
    await sleep(300);
    const map = (await page.locator('.s-bc .s-bc__canvas').boundingBox())!, x = map.x + 40, y = map.y + 60;
    await page.mouse.move(x, y);
    await page.mouse.down();   // the person's hand on the canvas: a drag moves the camera, and the card with it
    await record(page);
    for (let i = 1; i <= 10; i++) { await page.mouse.move(x, y - i * 20); await sleep(26); }
    await sleep(600);
    for (let i = 9; i >= 0; i--) { await page.mouse.move(x, y - i * 20); await sleep(26); }
    await sleep(900);
    const { frames: fs, layout } = await stopRecording(page);
    await page.mouse.up();
    const scrolled = fs.filter((f) => f.pt != null && f.o > 0.9);
    expect(scrolled.length).toBeGreaterThan(20);
    for (const f of scrolled) expect(Math.abs(f.y - f.pt!), `glued at ${Math.round(f.t - fs[0].t)} ms`).toBeLessThanOrEqual(1);
    expect(fs[fs.length - 1].o).toBe(1);
    expect(layout).toHaveLength(1);
    expect((await seated(page)).ok).toBe(true);
  });

  test('window resize: the canvas frames again at a size that can be read and its pieces stay in the pane; Cinder rides its page card, never jumps, and ends on it', async ({ page, request }) => {
    /** The camera: the transform of React Flow's viewport. */
    const camera = () => page.locator('.s-bc .react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
    await app(page, request, 'SPEC_READY', '/p/harbour?view=build');
    const key = await cardInView(page);
    await page.evaluate((k) => { void window.Kiln.cinder.live().work(document.querySelector(`.s-bc [data-key="${k}"]`)!, { mood: 'idle' }); }, key);
    await expect.poll(() => page.evaluate(() => (window.Kiln.cinder.live().state().perch as HTMLElement).dataset.key ?? ''), { timeout: 10_000 }).toBe(key);
    await still(page);
    await sleep(500);
    await record(page);
    await page.setViewportSize({ width: 1100, height: 800 });
    await sleep(1400);
    // the narrower pane is framed again, never further than the floor (canvas.tsx `FLOOR`: a 15 px word is 12 px on screen)
    expect(Number(/scale\(([\d.]+)\)/.exec(await camera())?.[1]), 'the canvas framed the narrower pane at a size that can be read').toBeGreaterThanOrEqual(0.8 - 0.001);
    await page.setViewportSize({ width: 1440, height: 900 });
    await sleep(1400);
    const { frames: fs } = await stopRecording(page);
    expect(spikes(fs), 'every step like its neighbours').toEqual([]);
    await still(page);
    const at = await seated(page);
    expect(at.ok, at.why).toBe(true);
    expect(await covered(page)).toEqual([]);
    expect(await page.evaluate((k) => {
      const m = document.querySelector('.s-bc')!.getBoundingClientRect(), r = document.querySelector(`.s-bc [data-key="${k}"]`)!.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      return cx >= m.left && cx <= m.right && cy >= m.top && cy <= m.bottom;
    }, key), 'the page card is in the pane').toBe(true);
  });

  test('dragging the pane edge narrows the composer under it: Cinder stays on the composer’s edge, glued, all the way', async ({ page, request }) => {
    await app(page, request, 'DRAFTING', '/p/harbour?view=brief');
    const e = (await page.locator('.s-body > .k-split').boundingBox())!, y = e.y + e.height / 2;
    await record(page);
    await page.mouse.move(e.x + e.width / 2, y);
    await page.mouse.down();
    for (let i = 1; i <= 16; i++) { await page.mouse.move(e.x + e.width / 2 - i * 12, y); await sleep(16); }
    await sleep(500);
    for (let i = 1; i <= 16; i++) { await page.mouse.move(e.x + e.width / 2 - 192 + i * 12, y); await sleep(16); }
    await page.mouse.up();
    await sleep(900);
    const { frames: fs } = await stopRecording(page);
    const shown = fs.filter((f) => f.pt != null && f.o > 0.9);
    expect(shown.length).toBeGreaterThan(50);
    const limit = (f: Frame) => f.pl! + f.pw! - 16;      // the base may go to 16 px short of the right edge
    for (let i = 1; i < shown.length; i++) {
      const f = shown[i], was = shown[i - 1];
      expect(Math.abs(f.y - f.pt!), `on the top edge at ${Math.round(f.t - fs[0].t)} ms`).toBeLessThanOrEqual(1);
      expect(f.x).toBeGreaterThanOrEqual(f.pl! + 16 - 1);
      expect(f.x, 'never more than a frame behind the edge it rides').toBeLessThanOrEqual(Math.max(limit(f), limit(was)) + 1);
    }
    const edge = (i: number) => (i < 1 ? 0 : Math.abs(shown[i].pl! - shown[i - 1].pl!) + Math.abs(shown[i].pw! - shown[i - 1].pw!));
    const lastEdge = shown.map((_, i) => edge(i)).map((e, i) => (e > 0 ? i : 0)).reduce((a, b) => Math.max(a, b), 0);
    for (let i = 2; i <= lastEdge + 1 && i < shown.length; i++) {      // while the edge moves, it moves with the edge it rides, and by no more (the mouse reports at about 30 Hz here, so the edge itself moves every other frame; a frame's reading of it can be one frame ahead)
      expect(Math.abs(shown[i].x - shown[i - 1].x), `step ${i}`).toBeLessThanOrEqual(Math.max(edge(i), edge(i - 1), edge(i + 1)) + 3);
    }
    await page.mouse.move(2, 2);
    await sleep(500);
    expect((await seated(page)).ok).toBe(true);
    expect(await covered(page)).toEqual([]);
  });

  test('folding the conversation takes its composer away: Cinder is not left over the panel, and is back on the composer when it opens', async ({ page, request }) => {
    await app(page, request, 'DRAFTING', '/p/harbour?view=brief');
    await record(page);
    await page.getByRole('button', { name: 'Layout' }).click();
    const menu = page.getByRole('menu', { name: 'Layout' });
    await menu.getByRole('menuitemcheckbox', { name: 'Conversation' }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.s-body > .s-convo')).toBeHidden();
    await sleep(2500);
    const folded = await state(page);
    const mid = (await stopRecording(page)).frames;
    // The fold is a spring now (Task 18): the composer narrows at up to about 2500 px/s and Cinder rides its edge, so a step is the perch's step, not a
    // pop: while the perch is there (pt) it is on its top edge and inside its width in every frame, whatever the frame gap. Once the pane has folded and
    // the perch is gone, every step is like its neighbours as before (it fades, moves while unseen, fades in on the rail).
    const riding = mid.filter((f) => f.pt != null && f.pw! > 0 && f.o > 0.05);
    for (const f of riding) {
      expect(Math.abs(f.y - f.pt!), `on the composer\u2019s top edge at ${Math.round(f.t - mid[0].t)} ms`).toBeLessThanOrEqual(1);
      expect(f.x, 'inside the composer\u2019s width while it narrows').toBeLessThanOrEqual(f.pl! + f.pw! - 16 + 1);
    }
    expect(spikes(mid.slice(Math.max(0, mid.findIndex((f) => f.pt == null || f.pw === 0)))), 'once the perch is gone, every step like its neighbours').toEqual([]);
    if (folded.shown) expect(((await seated(page)).perch ?? ''), 'on the rail, or nowhere').toMatch(/k-rail__foot|k-rail/);
    expect(await covered(page)).toEqual([]);
    await page.locator('.s-body > .k-rail').click();
    await expect(page.locator('.s-body > .s-convo')).toBeVisible();
    await expect.poll(async () => (await state(page)).shown, { timeout: 8000 }).toBe(true);
    await still(page);
    await sleep(600);
    expect((await seated(page)).perch).toBe('k-composer');
    expect((await seated(page)).ok).toBe(true);
  });

  test('a view switch takes its perches away: Cinder was working on a node of Build; Brief has no such node lit, so it goes home, continuous', async ({ page, request }) => {
    await app(page, request, 'BUILDING', '/p/harbour?view=build');
    // the first page of the mock build is lit about three seconds after the page opens: on a quiet machine `app()` is back before that, on a loaded one after it
    await expect.poll(() => page.evaluate(() => !!window.Kiln.cinder.live().state().work), { timeout: 15_000 }).toBe(true);
    await record(page);
    await viewBtn(page, 'Brief').click();
    await expect(viewBtn(page, 'Brief')).toHaveAttribute('aria-pressed', 'true');
    await sleep(2500);
    await still(page, 15_000);
    const { frames: fs } = await stopRecording(page);
    expect(spikes(fs), 'every step like its neighbours').toEqual([]);
    await expect(layers(page)).toHaveCount(1);
    const at = await seated(page);
    expect(at.ok, at.why).toBe(true);
    expect((await state(page)).shown).toBe(true);
    expect(await covered(page)).toEqual([]);
  });
});

test.describe('Cinder in the app: theme, Simple and Technical, routes, StrictMode', () => {
  test('the theme and Simple/Technical change under it: it is the same Cinder, still shown, on a perch, covering nothing, with no jump', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await app(page, request, 'BUILDING', '/p/harbour?view=build');
    await expect.poll(() => page.evaluate(() => !!window.Kiln.cinder.live().state().work), { timeout: 15_000 }).toBe(true);   // the canvas is laid out and the character is at work on the page being written
    await still(page, 15_000);
    const before = await page.evaluate(() => document.querySelector('.k-cinder-layer') === window.Kiln.cinder.live().el);
    expect(before).toBe(true);
    await record(page);
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('menu', { name: 'Account' }).getByRole('menuitem', { name: 'Light theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await sleep(1200);
    await page.keyboard.press('ControlOrMeta+Shift+T');
    await expect(page.locator('html')).toHaveAttribute('data-view', 'technical');
    await sleep(2500);
    await page.keyboard.press('ControlOrMeta+Shift+T');
    await expect(page.locator('html')).toHaveAttribute('data-view', 'simple');
    await sleep(2500);
    await still(page, 15_000);
    const { frames: fs } = await stopRecording(page);
    expect(spikes(fs), 'every step like its neighbours').toEqual([]);
    await expect(layers(page)).toHaveCount(1);
    expect(await page.evaluate(() => document.querySelectorAll('.k-cinder-layer').length)).toBe(1);
    const s = await state(page);
    expect(s.shown).toBe(true);
    expect(s.mood).toBe('working');
    const at = await seated(page);
    expect(at.ok, at.why).toBe(true);
    expect(await covered(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('a route change: Home to a project and back; the one Cinder follows, appears at the composer with a fade, never crosses the screen', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await app(page, request, 'DRAFTING', '/');
    const layer = await page.evaluate(() => { (document.querySelector('.k-cinder-layer') as HTMLElement & { __mark?: number }).__mark = 7; return 1; });
    expect(layer).toBe(1);
    await record(page);
    await page.locator('a.k-ptile').first().click();
    await expect(page).toHaveURL(/\/p\//);
    await expect(page.locator('.s-body')).toBeVisible();
    await sleep(2500);
    await still(page, 15_000);
    let fs = (await stopRecording(page)).frames;
    expect(await page.evaluate(() => (document.querySelector('.k-cinder-layer') as HTMLElement & { __mark?: number }).__mark), 'the same layer: one per page, not one per route').toBe(7);
    await expect(layers(page)).toHaveCount(1);
    expect(spikes(fs), 'no crossing').toEqual([]);
    expect(fs.some((f) => f.o > 0.5 && f.x > 600 && f.y < 200), 'it was on the Home composer').toBe(true);
    // it was seen going: out (or the layer away), then back in at the new page's composer, at rest. (The Brief may then send it to wait by a question's note, by a hop of its own.)
    const gap = fs.findIndex((f) => f.o < 0.05), back = fs.findIndex((f, i) => i > gap && f.o >= 0.05);
    expect(gap, 'it went out').toBeGreaterThan(0);
    expect(back, 'and came back in').toBeGreaterThan(gap);
    expect(fs.slice(gap, back + 20).filter((f) => f.mode === 'air' && f.o > 0.05), 'it fades in at the new page, it does not hop across the screen').toEqual([]);
    expect(fs[back].x, 'at the workspace composer').toBeLessThan(500);
    let at = await seated(page);
    expect(at.ok, at.why).toBe(true);
    expect(at.perch).toMatch(/k-composer|s-fm-piece/);
    // and back
    await record(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.k-hstart .k-composer')).toBeVisible();
    await sleep(2500);
    await still(page, 15_000);
    fs = (await stopRecording(page)).frames;
    expect(spikes(fs), 'every step like its neighbours').toEqual([]);
    await expect(layers(page)).toHaveCount(1);
    at = await seated(page);
    expect(at.ok, at.why).toBe(true);
    expect(await covered(page)).toEqual([]);
    // a page without Cinder takes its layer away (one per page), and the Home that comes back has it again
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('menu', { name: 'Account' }).getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(layers(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Home' }).click();
    await expect(page.locator('.k-hstart .k-composer')).toBeVisible();
    await expect(layers(page)).toHaveCount(1);
    await expect.poll(async () => (await state(page)).shown, { timeout: 8000 }).toBe(true);
    expect(errors).toEqual([]);
  });

  test('a route change is a fade, never a cut: out over --dur-base, in over --dur-base, the same both ways', async ({ page, request }) => {
    /** The fade down from the last full frame to the first dark one, and up from the last dark one to the first full one: frames, ms and the largest step in one frame. */
    const fades = (fs: Frame[]) => {
      const out = fs.findIndex((f) => f.o < 0.99), dark = fs.findIndex((f, i) => i > out && f.o < 0.02), back = fs.findIndex((f, i) => i > dark && f.o > 0.01), full = fs.findIndex((f, i) => i > back && f.o > 0.98);
      const step = (a: number, b: number) => Math.max(...fs.slice(a, b + 1).map((f, i, all) => (i ? Math.abs(f.o - all[i - 1].o) * perFrame(all[i - 1], f) : 0)));      // per 1/60 s: a frame the page dropped doubles a step with no change of speed
      return { out, dark, back, full, outMs: fs[dark]?.t - fs[out]?.t, inMs: fs[full]?.t - fs[back]?.t, outStep: step(out, dark), inStep: step(back, full), outMonotone: fs.slice(out, dark + 1).every((f, i, all) => !i || f.o <= all[i - 1].o + 0.001), inMonotone: fs.slice(back, full + 1).every((f, i, all) => !i || f.o >= all[i - 1].o - 0.001) };
    };
    await app(page, request, 'DRAFTING', '/');
    await record(page);
    await page.locator('a.k-ptile').first().click();
    await expect(page).toHaveURL(/\/p\//);
    await expect(page.locator('.s-body')).toBeVisible();
    await sleep(2000);
    let f = fades((await stopRecording(page)).frames);
    expect([f.out > 0, f.dark > f.out, f.back > f.dark, f.full > f.back], 'it faded out, and in').toEqual([true, true, true, true]);
    // out and in take --dur-base (200 ms) between the first visible change and the last, the same time both ways, with no step the size of a cut
    expect(f.outMs, 'out').toBeGreaterThan(120);
    expect(f.outMs, 'out').toBeLessThan(260);
    expect(f.inMs, 'in').toBeGreaterThan(120);
    expect(f.inMs, 'in').toBeLessThan(260);
    expect(Math.abs(f.outMs - f.inMs), `the same both ways (${f.outMs.toFixed(0)} ms out, ${f.inMs.toFixed(0)} ms in)`).toBeLessThan(45);
    expect(f.outStep, 'out: no frame is a cut').toBeLessThan(0.3);
    expect(f.inStep, 'in: no frame is a cut').toBeLessThan(0.3);
    expect([f.outMonotone, f.inMonotone], 'each fade goes one way only').toEqual([true, true]);
    // a page that takes the layer away for good (Settings has no Cinder): out over --dur-base, and only then is the layer gone
    await still(page, 15_000);
    await page.goto('/');
    await expect(page.locator('.k-hstart .k-composer')).toBeVisible();
    await expect.poll(async () => (await state(page)).shown, { timeout: 8000 }).toBe(true);
    await quiet(page);
    await record(page);
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('menu', { name: 'Account' }).getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await sleep(700);
    f = fades((await stopRecording(page)).frames);
    await expect(layers(page)).toHaveCount(0);
    expect(f.out, 'it was seen going').toBeGreaterThan(0);
    expect(f.outMs, 'out').toBeGreaterThan(120);
    expect(f.outMs, 'out').toBeLessThan(260);
    expect(f.outStep, 'out: no frame is a cut').toBeLessThan(0.3);
    expect(f.outMonotone).toBe(true);
  });

  test('StrictMode mounts twice: one layer, sitting at home from the first frame, with no hop and no flicker', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    await recordFromLoad(page);
    await page.goto('/p/harbour?view=brief');
    await expect(page.locator('.k-composer')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().shown), { timeout: 15_000 }).toBe(true);
    await sleep(1800);
    const { frames: fs } = await stopRecording(page);
    await expect(page.locator('.k-cinder-layer')).toHaveCount(1);
    await expect(layers(page)).toHaveCount(1);
    expect(fs.length).toBeGreaterThan(10);
    expect(fs.filter((f) => f.mode !== 'rest'), 'no motion at all while it mounts').toEqual([]);
    const appears = fs.find((f) => f.o > 0.5)!;
    for (const f of fs.filter((f) => f.t >= appears.t)) { expect(f.x, 'first paint is at home: it never moves').toBe(appears.x); expect(f.y).toBe(appears.y); expect(f.o).toBe(1); }
    const at = await seated(page);
    expect(at.ok, at.why).toBe(true);
    expect(at.perch).toBe('k-composer');
    expect(errors).toEqual([]);
  });
});

/** ───────────── fix round 1: its velocity survives every interruption ───────────── */

test.describe('Cinder: it keeps its velocity through every interruption', () => {
  const STEP = 20;                                                         // px a frame: 1.2 px/ms at 60 fps
  const lift = (n = 8): [number, number][] => [[0, -6], ...Array.from({ length: n }, () => [0, -STEP] as [number, number])];

  test('re-targeted on the way down toward a lower perch, the fall goes on: it never rises a second time', async ({ page }) => {
    await room(page, 'C', [...ROOM, { id: 'F', left: 560, top: 700, width: 280 }]);
    await record(page);
    // The re-target is made from the state of the flight, not at a time. A trip over 340 px is routed over a perch on the way (here B, where it is going: it lands, and hops on,
    // which does rise); a shorter one is a single hop. On the way down F is 344 px from the body in one frame and 335 px in the next, so a timer's frame decided which: 3 runs in 20
    // landed on B. Past the height it started from, F is 310 px away or less in every frame: a single hop, and the fall goes on.
    await page.evaluate(() => {
      const c = window.Kiln.cinder.live();
      void c.work(document.getElementById('B')!, { mood: 'listening' });
      let last = Infinity;
      const watch = () => {
        const s = c.state();
        if (s.mode === 'air' && s.y > last && s.y >= 400) { void c.work(document.getElementById('F')!, { mood: 'listening' }); return; }
        last = s.mode === 'air' ? s.y : Infinity;
        requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    });
    await sleep(400);
    await still(page);
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    expect(await perchOf(page)).toBe('F');
    expect(risesAfterFalling(fs), 'frames where it rose after it had begun to fall').toEqual([]);
    expect(spikes(fs)).toEqual([]);
    expect(jerks(fs), 'no kink, brake or lunge').toEqual([]);
    expect(fs.find((f, i) => f.mode === 'rest' && fs[i - 1]?.mode === 'air')!.pose).toBe('squash');
    await trail(page, 'cinder-retarget-down-path', fs);
  });

  test('flung up onto a perch above, it comes down onto the edge: never up through it', async ({ page }) => {
    await room(page, 'A', [...ROOM, { id: 'G', left: 180, top: 410, width: 240 }]);
    await record(page);
    await hand(page, lift());
    await still(page);
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    expect(await perchOf(page)).toBe('G');
    const flight = fs.filter(air), top = flight.findIndex((f) => f.y === Math.min(...flight.map((q) => q.y)));
    expect(top, 'it rose first').toBeGreaterThan(3);
    const down = flight.slice(top + 1);
    for (const f of down.slice(-5)) expect(f.y - flight[flight.indexOf(f) - 1].y, `the last air frames go down (${f.y})`).toBeGreaterThan(0);
    for (const f of down) if (f.x > 180 && f.x < 420) expect(f.y, 'coming down it is never below the edge it lands on').toBeLessThanOrEqual(411);
    expect(Math.min(...flight.map((f) => f.y)), 'the apex is above the perch').toBeLessThan(410 - 10);
    const land = fs.find((f, i) => f.mode === 'rest' && fs[i - 1]?.mode === 'air')!;
    expect([land.x > 180 && land.x < 420, land.y, land.pose]).toEqual([true, 410, 'squash']);
    expect(spikes(fs.slice(fs.findIndex((f) => f.mode === 'air')))).toEqual([]);
    expect(jerks(fs), 'no kink, brake or lunge').toEqual([]);
    await trail(page, 'cinder-fling-up-path', fs);
  });

  test('tossed straight up with nothing above, it goes on up at the speed it was let go at, then falls with gravity', async ({ page }) => {
    await room(page, 'A');
    await record(page);
    await hand(page, lift());
    await still(page);
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    expect(await perchOf(page)).toBe('A');
    const flight = fs.filter(air), dys = steps(flight.map((f) => f.y)).slice(0, 4);
    for (const dy of dys.slice(0, 3)) { expect(dy, `up at the speed of the hand (${dys.join(' ')})`).toBeLessThan(-14); expect(dy).toBeGreaterThan(-27); }
    const fy = quadraticFit(flight.map((f) => f.t), flight.map((f) => f.y));
    expect(fy.a, 'one parabola with the fall’s gravity (px/s²)').toBeGreaterThan(2200);
    expect(fy.a).toBeLessThan(3000);
    expect(fy.resid).toBeLessThan(3);
    expect(flight[flight.length - 1].t - flight[0].t, 'a toss that long is not cut short').toBeGreaterThan(900);
    expect(fs.find((f, i) => f.mode === 'rest' && fs[i - 1]?.mode === 'air')!.pose).toBe('squash');
    expect(jerks(fs), 'no kink, brake or lunge').toEqual([]);
    await trail(page, 'cinder-toss-path', fs);
  });

  test('its destination removed mid-hop, it goes on at once to home: no frame standing still in the air, no catch-up jump', async ({ page }) => {
    await room(page, 'A');
    await page.evaluate(() => { window.Kiln.cinder.live().homeSelector = '#A'; });
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('B')!, { mood: 'listening' }); });
    await sleep(330 + PUSH_MS);                                            // the same place in the arc as before the push was in front of it
    await page.evaluate(() => { document.getElementById('B')!.remove(); });
    await sleep(300);
    await still(page);
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    expect(await perchOf(page)).toBe('A');
    const flight = fs.filter(air);
    for (let i = 1; i < flight.length; i++) expect([flight[i].x, flight[i].y], `air frame ${i} stood still`).not.toEqual([flight[i - 1].x, flight[i - 1].y]);
    expect(spikes(fs)).toEqual([]);
    expect(jerks(fs), 'no kink, brake or lunge').toEqual([]);
    await trail(page, 'cinder-gone-path', fs);
  });

  test('a press holds it: a trip asked for meanwhile waits, the pick-up does not snap, and the trip goes on after the hand lets go', async ({ page }) => {
    await room(page, 'A');
    await record(page);
    const g = await grab(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('B')!, { mood: 'listening' }); });
    await sleep(600);
    const held = (await stopRecording(page)).frames; await record(page);
    expect(new Set(held.map((f) => `${f.x},${f.y}`)).size, 'it did not leave while the hand was on it').toBe(1);
    expect(held.filter((f) => f.mode === 'air')).toEqual([]);
    expect((await state(page)).pressed).toBe(true);
    await glide(page, g.at, [g.at[0] + 8, g.at[1]], 4, 14);
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    expect(fs.some((f) => f.mode === 'drag')).toBe(true);
    expect(Math.max(...steps(fs.map((f) => f.x)).map(Math.abs)), 'picked up with the hand, not snapped under it').toBeLessThan(10);
    expect(spikes(fs)).toEqual([]);
    expect(jerks(fs), 'no kink, brake or lunge').toEqual([]);
    await page.mouse.up();
    await expect.poll(() => perchOf(page), { timeout: 12_000 }).toBe('B');          // the trip it had been asked for
  });

  test('a perch drawn again is the work too: the ember on it and the look down at it go on', async ({ page }) => {
    await room(page);
    await page.evaluate(() => window.Kiln.cinder.live().work(document.getElementById('B')!));
    await still(page);
    await page.evaluate(() => { const old = document.getElementById('B')!; old.replaceWith(old.cloneNode(true)); });
    await sleep(700);
    expect(await page.evaluate(() => { const s = window.Kiln.cinder.live().state(); return [s.work === s.perch, s.work?.isConnected, s.mood]; })).toEqual([true, true, 'working']);
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().look.join(',')), { timeout: 3000 }).toBe('0,1');
  });

  test('a perch moved by animation frames (Kiln.motion.run) is ridden 1:1 from the first frame', async ({ page }) => {
    await room(page, 'C');
    await record(page);
    await page.evaluate(() => {
      const el = document.getElementById('C')!;
      let top = 400;
      window.Kiln.motion.run((dt) => { top += 130 * dt; el.style.top = `${top}px`; return top < 560; });
    });
    await sleep(1700);
    await still(page);
    const { frames: fs } = await stopRecording(page);
    const moving = fs.filter((f) => f.pt != null && f.o > 0.9 && f.pt > 401 && f.pt < 559);
    expect(moving.length).toBeGreaterThan(40);
    for (const f of moving) { expect(Math.abs(f.y - f.pt!), `on its edge at ${Math.round(f.t - fs[0].t)} ms`).toBeLessThanOrEqual(1); expect(Math.abs(f.x - (f.pl! + f.pw! / 2))).toBeLessThanOrEqual(1); }
    expect(spikes(fs)).toEqual([]);
  });

  test('a live window resize moves the perch a pixel at a time: it is ridden 1:1', async ({ page }) => {
    await room(page, 'C');
    await page.evaluate(() => { document.getElementById('C')!.style.left = 'calc(50% - 140px)'; });
    await sleep(900);
    await record(page);
    for (let k = 1; k <= 36; k++) { await page.setViewportSize({ width: 1440 - 2 * k, height: 900 }); await sleep(22); }
    await sleep(500);
    const { frames: fs } = await stopRecording(page);
    const rode = fs.filter((f) => f.pt != null && f.o > 0.9);
    expect(rode.length).toBeGreaterThan(30);
    for (const f of rode) expect(Math.abs(f.x - (f.pl! + f.pw! / 2)), `at ${Math.round(f.t - fs[0].t)} ms`).toBeLessThanOrEqual(3);
    expect(Math.abs(rode[rode.length - 1].x - (rode[rode.length - 1].pl! + rode[rode.length - 1].pw! / 2))).toBeLessThanOrEqual(1);
    expect(spikes(fs)).toEqual([]);
  });

  test('a perch moved by a Web Animation is followed without a jump, and it ends on it', async ({ page }) => {
    await room(page, 'C');
    await record(page);
    await page.evaluate(() => { document.getElementById('C')!.animate([{ transform: 'translate(0, 0)' }, { transform: 'translate(120px, 60px)' }], { duration: 800, easing: 'ease-in-out', fill: 'forwards' }); });
    await sleep(1500);
    await still(page);
    const { frames: fs } = await stopRecording(page);
    const end = fs[fs.length - 1];
    expect([Math.round(end.x - (end.pl! + end.pw! / 2)), Math.round(end.y - end.pt!)]).toEqual([0, 0]);
    expect(spikes(fs)).toEqual([]);
    for (const f of fs.filter((q) => q.pt != null && q.o > 0.9 && q.t > fs[0].t + 450 && q.t < fs[0].t + 700)) expect(Math.abs(f.y - f.pt!)).toBeLessThanOrEqual(2);
  });

  test('let go past the rubber-banded edge, it leaves with the speed of the body, not of the hand', async ({ page }) => {
    await room(page, 'A');
    await record(page);
    await hand(page, [[0, -8], ...Array.from({ length: 10 }, () => [0, -18] as [number, number]), ...Array.from({ length: 56 }, () => [24, 0] as [number, number])]);
    await still(page);
    await sleep(200);
    const { frames: fs } = await stopRecording(page);
    const drag = fs.filter((f) => f.mode === 'drag'), air_ = fs.filter(air);
    const bodyDx = (drag[drag.length - 1].x - drag[drag.length - 4].x) / 3, handDx = 24;
    const firstDx = air_[0].x - drag[drag.length - 1].x;                      // the first free frame's step
    expect(drag[drag.length - 1].x, 'it was past the edge, banded').toBeGreaterThan(1418);
    expect(bodyDx, `the body moved at the band's rate (${bodyDx.toFixed(1)} px a frame), not the hand's 24`).toBeLessThan(handDx * 0.75);
    expect(firstDx / bodyDx, `the first free frame (${firstDx.toFixed(1)}) goes on at the body's speed (${bodyDx.toFixed(1)})`).toBeGreaterThan(0.7);       // (a flight slows as it turns round, so one step, not an average)
    expect(firstDx / bodyDx).toBeLessThan(1.35);
  });

  test('a perch scrolled to just under the scroller’s top: no pixel of it is drawn above the scroller’s top edge, at any opacity', async ({ page }) => {
    await room(page, 'B');
    await page.evaluate(() => {
      const stage = document.getElementById('arena')!, sc = document.createElement('div');
      sc.id = 'S'; sc.style.cssText = 'position:absolute;left:880px;top:140px;width:380px;height:300px;overflow:auto;background:#1f1f24;border-radius:6px';
      sc.innerHTML = '<div style="height:170px"></div><div id="SP" data-cinder-perch="center" style="height:40px;margin:0 60px;background:#34343b;border-radius:6px"></div><div style="height:900px"></div>';
      stage.appendChild(sc);
      window.Kiln.cinder.live().sit(document.getElementById('SP')!);
    });
    await page.waitForTimeout(700);
    const sc = (await page.locator('#S').boundingBox())!;
    await page.mouse.move(sc.x + 20, sc.y + 150);
    await record(page);
    for (let i = 0; i < 22; i++) { await page.mouse.wheel(0, 12); await sleep(40); }
    await sleep(500);
    for (let i = 0; i < 22; i++) { await page.mouse.wheel(0, -12); await sleep(40); }
    await sleep(900);
    const { frames: fs } = await stopRecording(page);
    expect(fs.some((f) => f.clipTop != null), 'it was clipped to the scroller while it faded').toBe(true);
    for (const f of fs) {
      if (f.ink == null || f.o <= 0.01) continue;
      const gone = f.clipTop != null && f.y <= f.clipTop;                          // wholly under the clip: nothing of it is drawn
      const top = Math.max(f.ink, f.clipTop ?? -1e9);
      if (!gone) expect(top, `ink at ${Math.round(f.t - fs[0].t)} ms (opacity ${f.o.toFixed(2)}, clip ${f.clipTop})`).toBeGreaterThanOrEqual(sc.y - 0.5);
      if (f.o >= 0.99 && f.clipTop == null) expect(f.ink, 'at full opacity, unclipped, none of it is above the scroller').toBeGreaterThanOrEqual(sc.y - 0.5);
    }
    expect(fs[fs.length - 1].o).toBe(1);
  });
});

/** ───────────── fix round 2: a re-target eases, it does not lunge ───────────── */

/** The least-squares line of x against time through some frames: its slope `m` (px/ms) and where it passes (`mt` ms, `mx` px). */
const lineFit = (a: Frame[]) => {
  const mt = a.reduce((s, f) => s + f.t, 0) / a.length, mx = a.reduce((s, f) => s + f.x, 0) / a.length;
  return { mt, mx, m: a.reduce((s, f) => s + (f.t - mt) * (f.x - mx), 0) / a.reduce((s, f) => s + (f.t - mt) ** 2, 0) };
};
/**
 * The frames from the re-target (`k`) to the landing (`r0`) that are off the hop's line. A hop's x is a straight line in time, so if nothing steered the whole flight (`a0` to `r0`) is one
 * line, re-target or not. The room is 1.2 px (whole pixels, and a line fitted through them) and, for the time the page took over a frame where the new hop starts, that extra time at the
 * hop's speed: on even frames it is 1.2 px, and a stall of one frame that leaves the body 5 px behind the line is a miss.
 *
 * Where the new hop starts is measured, not assumed (the probe of the 10x runs under load, 24 rows, every gap of 20 ms or more in a flight and the travel the body lost across it): the
 * hop's clock begins `min(dt, 17 ms)` before its first frame (the runtime's rule: "the first frame already moves by one frame at most"), so a gap that ends on that first frame costs
 * the body (gap - 16.7) ms of travel (0.86 to 1.09 of it, in every row); a gap anywhere else in the flight, before the re-target or after the hop's first frame, cost nothing. That first
 * frame is the first after the re-target, or the one after it (the plan waits a frame): `k` is the first frame within 5 ms of the re-target, so it is `k`, `k + 1` or `k + 2`.
 */
const lineMisses = (fs: Frame[], a0: number, k: number, r0: number) => {
  const { mt, mx, m: slope } = lineFit(fs.slice(a0, r0));
  const gap = Math.max(16.7, ...[k, k + 1, k + 2].filter((i) => i > 0 && i < fs.length).map((i) => fs[i].t - fs[i - 1].t));
  const room = 1.2 + Math.abs(slope) * Math.max(0, gap - 16.7), bad: string[] = [];
  for (let i = k; i < r0; i++) {
    const off = Math.abs(fs[i].x - (mx + slope * (fs[i].t - mt)));
    if (off > room) bad.push(`frame ${i - k} after the re-target is ${off.toFixed(1)} px off the hop's line (room ${room.toFixed(1)})`);
  }
  return bad;
};

const STALL = 100;   // ms between two frames
/** The longest time between two frames from just before the re-target (frame `k`) to just after the landing (`r0`, or the end). */
const stallOf = (fs: Frame[], k: number, r0: number) => {
  let ms = 0;
  const end = Math.min(fs.length - 1, (r0 < 0 ? fs.length - 1 : r0) + 3);
  for (let i = Math.max(1, k - 2); i <= end; i++) ms = Math.max(ms, fs[i].t - fs[i - 1].t);
  return ms;
};
/** A row's label, saying so when the page stalled in it (see `farRow`). */
const named = (label: string, fs: Frame[], k: number, r0: number) => {
  const ms = stallOf(fs, k, r0);
  if (ms <= STALL) return label;
  console.log(`STALLED ROW ${label}: ${Math.round(ms)} ms between two frames`);
  const named = `${label} (the page stalled for ${Math.round(ms)} ms here)`;
  // a stall that leaves fewer than three frames in the air after the re-target leaves nothing to read speeds from: that fails, with that reason
  expect(fs.slice(k, r0 < 0 ? fs.length : r0).filter(air).length, `${named}: too few frames to read after the re-target`).toBeGreaterThanOrEqual(3);
  return named;
};

test.describe('Cinder: no velocity change without a force', () => {
  /** From the last carried frame through the last frame in the air: the free flight after a release. */
  const freeFlight = (fs: Frame[]) => {
    const drag = fs.map((f) => f.mode).lastIndexOf('drag'), land = fs.findIndex((f, i) => i > drag && f.mode === 'rest');
    return fs.slice(Math.max(0, drag), land < 0 ? fs.length : land);
  };
  const CARRY_UP_THEN_RIGHT = (flick: number, frames: number): [number, number][] => [[0, -8], ...Array.from({ length: 10 }, () => [0, -18] as [number, number]), ...Array.from({ length: frames }, () => [flick, 0] as [number, number])];

  test('a hop from a perch is a push, not a throw: the legs speed it up from rest over a few frames with the pose blending crouch to stretch, and it lands where it always did', async ({ page }) => {
    await room(page);
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('B')!, { mood: 'listening' }); });
    await still(page);
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    expect(pushOff(fs)).toEqual([]);
    const land = fs.find((f, i) => f.mode === 'rest' && fs[i - 1]?.mode === 'air')!, [bx, by] = at('B');
    expect([Math.abs(land.x - bx) < 3, Math.abs(land.y - by) < 3]).toEqual([true, true]);
    const flight = between(fs, air, (f) => f.mode === 'rest');
    expect(flight[flight.length - 1].t - flight[0].t - 553, 'the flight is the 553 ms of this distance after the push (33 to 66 ms, and a frame either way)').toBeGreaterThan(20);
    expect(flight[flight.length - 1].t - flight[0].t - 553).toBeLessThan(110);
  });

  test('a hop of 400 px straight up leaves faster than 1.25 px/ms: the push is as long as the legs need, never harder than A_LEG, and it lands where it was sent', async ({ page }) => {
    await room(page, 'A', [{ id: 'A', left: 160, top: 780, width: 280 }, { id: 'T', left: 160, top: 360, width: 280 }]);
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('T')!, { mood: 'listening' }); });
    await still(page);
    await sleep(300);
    const { frames: fs } = await stopRecording(page), go = fs.findIndex((f, i) => i > 0 && (f.x !== fs[i - 1].x || f.y !== fs[i - 1].y)), v = velocities(fs.slice(go - 1, go + 14));
    expect(Math.max(...v.map((q) => Math.hypot(q.vx, q.vy))), 'a launch above 1.25 px/ms: the old 66 ms push would have been harder than A_LEG').toBeGreaterThan(1.25);
    expect(pushOff(fs)).toEqual([]);
    expect(await perchOf(page)).toBe('T');
    expect(onItsPerch(fs[landings(fs).pop()!])).toBe(true);
  });

  test('the perch it pushes off from moves during the push (0.3 px/ms to the right): the body goes with it, as it does at rest, and lands on B', async ({ page }) => {
    await room(page, 'A');
    await record(page);
    await page.evaluate(() => {
      const c = window.Kiln.cinder.live(), a = document.getElementById('A')!;
      void c.work(document.getElementById('B')!, { mood: 'listening' });
      const wait = () => {
        if (c.state().mode !== 'air') { requestAnimationFrame(wait); return; }
        const t0 = performance.now(), step = () => { const e = performance.now() - t0; a.style.left = `${160 + 0.3 * e}px`; if (e < 200) requestAnimationFrame(step); };     // the push has begun: the perch goes
        step();
      };
      requestAnimationFrame(wait);
    });
    await still(page);
    await sleep(300);
    const { frames: fs } = await stopRecording(page), first = fs.findIndex((f) => f.mode === 'air'), push = fs.slice(first, first + 4);
    const rel = push.slice(1).map((f, i) => f.x - (push[i].pl! + push[i].pw! / 2));        // where the body is on its perch as the frame before had it (this mover runs after Cinder's own frame): it only gains on it, going toward B (the legs push it that way), never loses it to the perch moving off
    expect(push.every((f) => f.mode === 'air'), 'the first four frames are the push').toBe(true);
    expect(push[3].pl! - push[0].pl!, 'the perch moved').toBeGreaterThan(8);
    expect(rel.every((r, i) => !i || r >= rel[i - 1] - 1), `the body goes with its perch: ${rel.map((r) => r.toFixed(1)).join(' ')}`).toBe(true);
    const [bx, by] = at('B'), land = fs[landings(fs)[0]];
    expect([Math.abs(land.x - bx) < 3, Math.abs(land.y - by) < 3], 'and it lands on B').toEqual([true, true]);
  });

  test('let go past the rubber-banded edge: free flight changes its velocity only by forces, from the speed of the body', async ({ page }) => {
    await room(page, 'A');
    await record(page);
    await hand(page, CARRY_UP_THEN_RIGHT(24, 56));
    await still(page);
    await sleep(200);
    const { frames: fs } = await stopRecording(page), free = freeFlight(fs);
    expect(free.filter(air).length, 'a flight').toBeGreaterThan(8);
    expect(impulses(free)).toEqual([]);
    expect(await perchOf(page), 'it landed on a perch').toBeTruthy();
  });

  test('a fling: free flight changes its velocity only by forces, from the speed of the hand', async ({ page }) => {
    await room(page, 'A');
    await record(page);
    await hand(page, [[0, -8], ...Array.from({ length: 6 }, () => [0, -14] as [number, number]), ...Array.from({ length: 4 }, () => [0, 0] as [number, number]), ...Array.from({ length: 6 }, () => [24, 0] as [number, number])]);
    await still(page);
    await sleep(200);
    const { frames: fs } = await stopRecording(page), free = freeFlight(fs);
    expect(free.filter(air).length, 'a flight').toBeGreaterThan(8);
    expect(impulses(free)).toEqual([]);
  });

  test('caught in mid-hop and let go: it goes on under gravity from where it is, never a push off the air', async ({ page }) => {
    await room(page, 'A');
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('C')!, { mood: 'listening' }); });
    await expect.poll(() => state(page).then((s) => s.mode)).toBe('air');
    await sleep(300);
    await hand(page, [[8, -4], [8, -4], [8, -4], [8, -4], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]);       // caught, carried a little, held, let go
    await still(page);
    await sleep(200);
    const { frames: fs } = await stopRecording(page), free = freeFlight(fs);
    expect(free.filter(air).length, 'a flight').toBeGreaterThan(5);
    expect(impulses(free)).toEqual([]);
  });

  test('a mood change and a re-target in mid-hop change the velocity only by forces', async ({ page }) => {
    await room(page, 'A', [...ROOM, { id: 'F', left: 560, top: 700, width: 280 }]);
    await record(page);
    await page.evaluate(() => {
      const c = window.Kiln.cinder.live();
      void c.work(document.getElementById('C')!, { mood: 'listening' });
      setTimeout(() => c.mood('working'), 280);
      setTimeout(() => { void c.work(document.getElementById('F')!, { mood: 'listening' }); }, 420);
    });
    await sleep(400);
    await still(page);
    await sleep(300);
    const { frames: fs } = await stopRecording(page), go = fs.findIndex((f, i) => i > 0 && (f.x !== fs[i - 1].x || f.y !== fs[i - 1].y));
    const flight = between(fs, (f) => fs.indexOf(f) >= go + 5 && f.mode === 'air', (f) => f.mode === 'rest').filter(air);       // from the end of the push to the first landing
    expect(flight.length).toBeGreaterThan(10);
    expect(impulses(flight)).toEqual([]);
  });

  /** The scale Cinder is drawn at (2 or 3 pixels to a sprite pixel): its body is 32 sprite pixels wide. */
  const scaleOf = (page: Page) => page.evaluate(() => document.querySelector<HTMLElement>('.k-cinder-live__body')!.offsetWidth / 32);

  for (const [speed, step] of [[2, 33], [3, 50]] as const) {
    test(`a hard flick up near the top (${speed} px/ms): it goes on up at the speed of the hand, slowed only by gravity and the band's spring and damper; the speed is never swapped`, async ({ page }) => {
      await room(page, 'A');
      const s = await scaleOf(page), vp = page.viewportSize()!, y0 = (await drawn(page)).y;
      await record(page);
      // carried up, then 6 frames at `step` px a frame (6 frames fill the tracker's 100 ms: the hand is at full speed), let go at about y 160 in the frame of the last move
      await hand(page, [[0, -8], ...Array.from({ length: Math.round((y0 - 160 - 6 * step) / 18) }, () => [0, -18] as [number, number]), ...Array.from({ length: 6 }, () => [0, -step] as [number, number])]);
      await still(page);
      await sleep(200);
      const { frames: fs } = await stopRecording(page), free = freeFlight(fs), v = velocities(free);
      expect(free.filter(air).length, 'a flight').toBeGreaterThan(20);
      expect(v[1].vy, `it leaves at the speed of the hand (${speed} px/ms up)`).toBeLessThan(-0.85 * speed);
      expect(Math.min(...free.map((f) => f.y)), 'it goes on up past the top of the window: no ceiling cuts its speed').toBeLessThan(18 * s - 10);
      expect(impulses(free, A_X, A_G, bandOf(vp.width, vp.height, s))).toEqual([]);
      expect(await perchOf(page), 'it came down onto a perch').toBeTruthy();
    });
  }

  test('let go at rest under a perch that nothing reaches from there: it falls onto the perch below and never climbs with nothing under it', async ({ page }) => {
    const perches: Perch[] = [{ id: 'A', left: 160, top: 720, width: 280 }, { id: 'U', left: 700, top: 300, width: 300 }, { id: 'L', left: 1150, top: 800, width: 240 }];
    await room(page, 'A', perches);
    const g = await grab(page);
    await glide(page, g.at, [850 - g.ox, 350 - g.oy], 16, 14);      // 50 px under U; no perch under it there, so U is the nearest
    await sleep(300);
    await record(page);
    await sleep(100);
    await page.mouse.up();
    await still(page, 15_000);
    await sleep(200);
    const { frames: fs } = await stopRecording(page), free = freeFlight(fs), top = Math.min(...free.map((f) => f.y));
    expect(free.filter(air).length, 'a flight').toBeGreaterThan(8);
    expect(top, `it never climbs (released at y ${free[0].y}, highest ${top})`).toBeGreaterThanOrEqual(free[0].y - 2);
    expect(impulses(free, A_X, A_G), 'gravity down, nothing else').toEqual([]);
    expect(await perchOf(page), 'it landed on the perch below').toBe('L');
  });

  test('let go at rest 50 px above and 80 px beside the end of a perch: the spring that carries it over is a bounded push', async ({ page }) => {
    const perches: Perch[] = [{ id: 'A', left: 100, top: 720, width: 240 }, { id: 'P', left: 500, top: 600, width: 300 }];
    await room(page, 'A', perches);
    const g = await grab(page);
    await glide(page, g.at, [866 - g.ox, 550 - g.oy], 16, 14);
    await sleep(300);
    await record(page);
    await sleep(100);
    await page.mouse.up();
    await still(page, 15_000);
    await sleep(200);
    const { frames: fs } = await stopRecording(page), land = landings(fs), drag = fs.map((f) => f.mode).lastIndexOf('drag');
    const free = fs.slice(Math.max(0, drag - 2), land[land.length - 1]);      // from two frames before the release: the hand holds it still, so the first frame of the flight is read against a speed of 0
    expect(free.filter(air).length, 'a flight').toBeGreaterThan(8);
    expect(impulses(free)).toEqual([]);
    expect(await perchOf(page)).toBe('P');
    expect(onItsPerch(fs[land[land.length - 1]]), 'on the edge of P').toBe(true);
  });

  test('a route change in mid-hop: it goes on in the air under gravity while it fades, never frozen where it was', async ({ page }) => {
    await room(page, 'A');
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('C')!, { mood: 'listening' }); });
    await expect.poll(() => state(page).then((s) => s.mode)).toBe('air');
    await sleep(120);                                                       // in the push and the first of the flight: well over 0.5 px/ms
    await page.evaluate(() => { window.Kiln.cinder.live().el.hidden = true; });     // what useCinder's cleanup does when the next route has none
    await sleep(700);
    const { frames: fs } = await stopRecording(page);
    const out = fs.findIndex((f) => f.o < 0.99), dark = fs.findIndex((f, i) => i > out && f.o < 0.05), seen = fs.slice(Math.max(0, out - 2), dark);
    expect(out, 'it fades out').toBeGreaterThan(0);
    expect(dark - out, 'over several frames').toBeGreaterThan(5);
    expect(velocities(seen).slice(-3).every((q) => Math.hypot(q.vx, q.vy) > 0.3), 'still moving in the last frames it is seen').toBe(true);
    expect(impulses(seen), 'every frame seen: its velocity changes only by forces').toEqual([]);
  });

  test('a fade turned round halfway goes on from the opacity drawn: no step to either end, out and in alike', async ({ page }) => {
    await room(page, 'A');
    await page.evaluate(() => { window.Kiln.cinder.live().el.hidden = true; document.getElementById('A')!.remove(); });       // a route that has no Cinder: the layer goes, and its perch with the page
    await expect.poll(() => page.evaluate(() => +getComputedStyle(document.querySelector('.k-cinder-live')!).opacity), { timeout: 5000 }).toBeLessThan(0.01);
    await record(page);
    const turned = await page.evaluate(() => new Promise<number>((resolve) => {
      const c = window.Kiln.cinder.live(), wrap = document.querySelector('.k-cinder-live')!, home = document.createElement('div');
      home.id = 'A2'; home.setAttribute('data-cinder-perch', 'center'); home.style.cssText = 'position:absolute;left:160px;top:720px;width:280px;height:40px;background:#34343b;border-radius:6px';
      document.getElementById('arena')!.appendChild(home);
      c.homeSelector = '#A2'; c.el.hidden = false;                                  // the next page, with its home where the old one was: it fades in there...
      const poll = () => { const o = +getComputedStyle(wrap).opacity; if (o > 0.4) { c.el.hidden = true; home.remove(); resolve(o); } else requestAnimationFrame(poll); };   // ...and the page after takes it away again, halfway
      requestAnimationFrame(poll);
    }));
    await sleep(900);
    const { frames: fs } = await stopRecording(page), peak = fs.reduce((a, f, i) => (f.o > fs[a].o ? i : a), 0);
    expect(fs[peak].o, `turned round at ${turned.toFixed(2)}`).toBeGreaterThan(0.35);
    expect(fs[peak].o, 'it never got to full').toBeLessThan(0.85);
    expect(Math.abs(fs[peak].o - turned), 'the top of the turn is the opacity drawn when it turned').toBeLessThan(0.15);
    expect(fs.slice(0, peak + 1).every((f, i, all) => !i || f.o >= all[i - 1].o - 0.001), 'up to the turn it only rises').toBe(true);
    expect(fs.slice(peak).every((f, i, all) => !i || f.o <= all[i - 1].o + 0.001), 'from the turn it only falls').toBe(true);
    expect(Math.max(...fs.map((f, i) => (i ? Math.abs(f.o - fs[i - 1].o) * perFrame(fs[i - 1], f) : 0))), 'no frame is a step to an end').toBeLessThan(0.3);
    expect(Math.min(...fs.slice(peak).map((f) => f.o)), 'and it ends faded out').toBeLessThan(0.02);
  });

  test('let go with nothing it can reach to land on: it goes on falling as it fades, and comes back at a perch faded in', async ({ page }) => {
    await room(page, 'A', [{ id: 'A', left: 160, top: 720, width: 280 }, { id: 'H', left: 700, top: 120, width: 200 }]);
    const g = await grab(page);
    await glide(page, g.at, [1250 - g.ox, 860 - g.oy], 16, 8);               // far from both, low
    await sleep(250);
    await record(page);
    await page.mouse.up();
    await still(page, 15_000);
    await sleep(200);
    const { frames: fs } = await stopRecording(page), free = freeFlight(fs);
    expect(impulses(free)).toEqual([]);
    const dark = fs.findIndex((f, i) => i > 0 && f.o < 0.02);
    expect(dark, 'it faded out').toBeGreaterThan(0);
    expect(fs.slice(0, dark + 1).filter((f) => f.o > 0.05 && f.o < 0.95).every((f, i, all) => i === 0 || f.o <= all[i - 1].o), 'out, never back up').toBe(true);
    expect(fs.slice(0, dark).every((f, i) => i === 0 || Math.abs(f.o - fs[i - 1].o) < 0.3), 'a fade, not a cut').toBe(true);
    expect(fs.filter((f) => f.mode === 'air' && f.o > 0.05 && fs.indexOf(f) > dark), 'it does not fly back across the screen').toEqual([]);
    expect(await perchOf(page)).toBeTruthy();
  });
});

/**
 * The sweeps' checks, shown to fail. Frames of a hop made up in the test (a body falling at 12 px a frame, 5 px a frame to the left, gravity .5 px a frame a frame, even 16.7 ms frames) with the
 * re-target in the middle of it: the real hop passes every check; the two cases the review of round 1 worked out are put into a copy and must fail them, so the tolerance cannot be loosened
 * past them without this saying so.
 */
test.describe('the sweeps\' own checks can fail', () => {
  const frame = (t: number, x: number, y: number, mode = 'air', pose = 'fall'): Frame => ({ t, x, y, o: 1, mode, pose, mood: 'listening', shown: true, look: [0, 0], so: 1, sx: x, sy: y, ssx: 1, svg: '', pt: null, pl: null, pw: null, ink: null, clipTop: null, clipped: false });
  const AIR = 24, K = 10;   // 24 frames in the air, the re-target before the eleventh
  const hop = (mutate: (i: number) => [number, number] = () => [0, 0]) => {
    const fs: Frame[] = [];
    for (let i = 0; i < AIR; i++) { const [dx, dy] = mutate(i); fs.push(frame(i * 16.7, 900 - 5 * i + dx, 200 + 12 * i + 0.25 * i * i + dy)); }
    for (let i = AIR; i < AIR + 4; i++) fs.push(frame(i * 16.7, 900 - 5 * AIR, 200 + 12 * AIR + 0.25 * AIR * AIR, 'rest', 'squash'));
    return fs;
  };
  const flight = (fs: Frame[]) => ({ a0: 0, k: K, r0: fs.findIndex((f) => f.mode === 'rest') });

  test('the real hop passes: on its line, no kink, no spike, no stall', () => {
    const fs = hop(), { a0, k, r0 } = flight(fs);
    expect(lineMisses(fs, a0, k, r0)).toEqual([]);
    expect(jerks(fs)).toEqual([]);
    expect(spikes(fs)).toEqual([]);
    expect(stallOf(fs, k, r0)).toBeLessThanOrEqual(STALL);
  });

  test('a one-frame stall at the re-target (the body 5 px behind its line from there on, the frames even) is a miss, though jerks and spikes let it by', () => {
    const fs = hop((i) => (i >= K ? [5, 0] : [0, 0])), { a0, k, r0 } = flight(fs);
    expect(jerks(fs), '5 px a frame a frame is under the floor of 8').toEqual([]);
    expect(spikes(fs)).toEqual([]);
    expect(lineMisses(fs, a0, k, r0).length, 'the line check catches it').toBeGreaterThan(0);
    // what the page really dropping a frame where the new hop starts looks like is not a miss: a frame missing there, and the body one frame of travel behind its line for it (the runtime's
    // first-frame rule), as the probe of the runs under load saw it
    const lost = hop((i) => (i >= K + 1 ? [5, 0] : [0, 0])).filter((_, i) => i !== K), mRest = lost.findIndex((f) => f.mode === 'rest');
    expect(lineMisses(lost, a0, K, mRest), 'a dropped frame at the new hop\'s first frame, which costs the body its travel').toEqual([]);
    // the same loss at a frame far from it (the probe saw none there) is a miss
    const late = hop((i) => (i >= K + 6 ? [5, 0] : [0, 0])).filter((_, i) => i !== K + 6), lRest = late.findIndex((f) => f.mode === 'rest');
    expect(lineMisses(late, a0, K, lRest).length, 'the same loss six frames later is not the first-frame rule: a miss').toBeGreaterThan(0);
  });

  test('a lunge below the new perch at the re-target (the body 40 px lower in the next frame, the frames even) is not a stall, and the checks of the row fail it', () => {
    const fs = hop((i) => (i > K ? [0, 40] : [0, 0])), { k, r0 } = flight(fs);
    expect(stallOf(fs, k, r0), 'the frames are even: the page did not stall').toBeLessThanOrEqual(STALL);
    expect(named('row', fs, k, r0), 'and the label does not say it did').toBe('row');
    expect(jerks(fs).length, 'a lunge is a kink').toBeGreaterThan(0);
    expect(spikes(fs).length, 'and a spike').toBeGreaterThan(0);
  });
});

test.describe('Cinder: a re-target eases instead of lunging', () => {
  /** Cinder falls from C toward F; as it passes `trig` the new target is asked for. Returns the page's clock at the re-target and the state there. */
  const retarget = (page: Page, trig: number, to: string) => page.evaluate(([trig, to]) => new Promise<{ t: number; x: number; y: number }>((resolve) => {
    const c = window.Kiln.cinder.live();
    void c.work(document.getElementById('F')!, { mood: 'listening' });
    const poll = () => {
      const s = c.state();
      if (s.mode === 'air' && s.y >= (trig as number)) { const at = { t: performance.now(), x: s.x, y: s.y }; void c.work(document.getElementById(to as string)!, { mood: 'listening' }); resolve(at); } else requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  }), [trig, to] as const);
  const per = perFrame;   // steps are read as px per 1/60 s here too: a frame the page dropped under load doubles a step with no change of speed
  const stepsPer = (fl: Frame[], key: 'x' | 'y') => steps(fl.map((f) => f[key])).map((d, i) => d * per(fl[i], fl[i + 1]));
  const speedBefore = (fs: Frame[], t: number) => { const k = fs.findIndex((f) => f.t >= t - 5); return Math.hypot(fs[k].x - fs[k - 1].x, fs[k].y - fs[k - 1].y) * per(fs[k - 1], fs[k]); };

  // A perch whose edge falling can reach on its way down (its middle 120 px across, 320 wide: the edge is under it already): the fall is gravity to the end.
  for (const c of [{ side: -1, top: 500, label: 'left, about 50 px below' }, { side: 1, top: 500, label: 'right, about 50 px below' }, { side: -1, top: 540, label: 'left, about 90 px below' }, { side: 1, top: 540, label: 'right, about 90 px below' }]) {
    test(`re-targeted mid-fall toward a perch across, ${c.label}: it keeps falling like gravity, no lunge, and lands on it`, async ({ page }) => {
      const centre = 736 + c.side * 120;
      await room(page, 'C', [...ROOM.filter((p) => p.id !== 'B'), { id: 'F', left: 600, top: 720, width: 200 }, { id: 'P', left: centre - 160, top: c.top, width: 320 }]);
      await record(page);
      const at = await retarget(page, 430, 'P');
      await sleep(900);
      await still(page, 12_000);
      await sleep(500);
      const { frames: fs } = await stopRecording(page);
      expect(await perchOf(page)).toBe('P');
      const k = fs.findIndex((f) => f.t >= at.t - 5), pre = speedBefore(fs, at.t);
      const flight = fs.slice(k).filter(air), land = fs.findIndex((f, i) => i > k && f.mode === 'rest' && fs[i - 1].mode === 'air');
      expect(fs[land].pose).toBe('squash');
      for (let i = 1; i < flight.length; i++) expect(Math.hypot(flight[i].x - flight[i - 1].x, flight[i].y - flight[i - 1].y) * per(flight[i - 1], flight[i]), `step ${i} against its speed before the re-target (${pre.toFixed(1)})`).toBeLessThanOrEqual(1.5 * pre + 8);
      const dys = stepsPer(flight, 'y').slice(1);
      for (let i = 1; i < dys.length; i++) expect(dys[i], `the fall keeps growing (${dys.join(' ')})`).toBeGreaterThanOrEqual(dys[i - 1] - 1.5);
      expect(risesAfterFalling(fs)).toEqual([]);
      expect(spikes(fs)).toEqual([]);
      expect(jerks(fs), 'no kink, brake or lunge').toEqual([]);
    });
  }

  // A lower perch far across (200 wide, its middle 120 to 250 px to the side of the body, 25 to 60 px below it, built at the re-target from the live body): there is one budget for
  // every push beyond gravity, |a - g| <= A (3.35 px/frame²) on both axes together. An arc within it comes down onto the perch (slowing by no more than A a frame, still
  // falling at the end). When none does, the flight goes on as it was, lands on what it was going to (the squash), and the hop to the new perch starts the moment that squash is over.
  const A_FRAME = 0.012 * 16.7 * 16.7;
  /** How many frames of time lie between the readings a step is compared across (1 when the page drew every frame; the speed may change by the budget for each). `fl[i + 1]` is the step's end: steps are one shorter than frames. */
  const gapOf = (fl: Frame[], i: number) => Math.max(1, ((fl[Math.min(i + 2, fl.length - 1)].t - fl[i].t) / 2) / 16.7);
  /**
   * One row of a sweep: Cinder hops from C toward `head`, and `below` px under where it was last seen a perch is made `across` px to the side, as it falls past y 430 (or `delay` ms into
   * the hop), and it is sent there. Each row is run once and every check of it is made: nothing is run again and nothing is left out. A page that stalled (a gap of 100 ms or more
   * between two frames from just before the re-target to just after the landing) leaves few frames to read and a body that is lower than the row meant; that is named, in the label of the row
   * (so a check that fails says so) and in the output (`STALLED ROW`, so the stalled rows of a run are counted), and the checks scale with the time between frames as they always did.
   */
  async function farRow(page: Page, below: number, across: number, side: number, delay?: number, head = 'F') {   // delay: re-target that long after it leaves, else as it falls past y 430; head: the perch the hop from C is going to
    await page.evaluate(() => { document.getElementById('P')?.remove(); window.Kiln.cinder.live().sit(document.getElementById('C')!); });
    await expect.poll(() => page.evaluate(() => { const s = window.Kiln.cinder.live().state(); return s.shown && s.mode === 'rest' && !s.busy && (s.perch as HTMLElement | null)?.id === 'C'; }), { timeout: 8000 }).toBe(true);
    await sleep(250);
    await record(page);
    const rt = await page.evaluate(([below, across, side, delay, head, push]) => new Promise<{ t: number; x: number; y: number; top: number; left: number }>((resolve) => {
      const c = window.Kiln.cinder.live();
      void c.work(document.getElementById(head as string)!, { mood: 'listening' });
      const make = () => {
        const s = c.state(), p = document.createElement('div'), left = Math.round(s.x + side * across - 100), top = Math.round(s.y + below);
        p.id = 'P'; p.setAttribute('data-cinder-perch', 'center');
        p.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:200px;height:40px;background:#34343b;border-radius:6px`;
        document.getElementById('arena')!.appendChild(p);
        resolve({ t: performance.now(), x: s.x, y: s.y, top, left });
        void c.work(p, { mood: 'listening' });
      };
      const poll = () => {
        const s = c.state();
        if (delay != null) { if (s.mode === 'air') setTimeout(make, (delay as number) + (push as number)); else requestAnimationFrame(poll); }
        else if (s.mode === 'air' && s.y >= 430) make();
        else requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    }), [below, across, side, delay ?? null, head, PUSH_MS] as const);
    await sleep(1200);
    await still(page, 12_000);
    await sleep(300);
    const { frames } = await stopRecording(page);
    return { fs: frames, rt };
  }
  const onPerch = (f: Frame | undefined, left: number, top: number) => !!f && Math.abs((f.pl ?? -1e9) - left) < 1.5 && Math.abs((f.pt ?? -1e9) - top) < 1.5;
  for (const side of [-1, 1]) {
    test(`re-targeted mid-fall toward a lower perch far across, ${side < 0 ? 'left' : 'right'}, 25 to 60 px below and 120 to 250 px across: steered inside the budget, or landed on first and hopped on at once`, async ({ page }) => {
      test.setTimeout(240_000);                                    // twelve rows of about three seconds (a loaded machine is slower)
      await room(page, 'C', [...ROOM.filter((p) => p.id !== 'B'), { id: 'F', left: 600, top: 720, width: 200 }]);
      const arcs: string[] = [], firsts: string[] = [];
      for (const below of [25, 40, 50, 60]) for (const across of [120, 180, 250]) {
        const { fs, rt } = await farRow(page, below, across, side);
        const k = fs.findIndex((f) => f.t >= rt.t - 5), r0 = fs.findIndex((f, i) => i > k && f.mode === 'rest'), label = named(`${below} px below, ${across} px across`, fs, k, r0);
        expect(r0, `${label}: it lands`).toBeGreaterThan(k);
        const first = fs.slice(k, r0).filter(air), dys = stepsPer(first, 'y').slice(1);
        expect(jerks(fs.slice(Math.max(0, k - 3))), `${label}: no kink, brake or lunge`).toEqual([]);
        expect(spikes(fs), `${label}: every step like its neighbours`).toEqual([]);
        expect(risesAfterFalling(fs.slice(0, r0 + 1)), `${label}: it never rises once it falls`).toEqual([]);
        for (let i = 1; i < dys.length; i++) expect(dys[i], `${label}: each step grows by gravity or slows by no more than A a frame (${dys.map((d) => d.toFixed(1)).join(' ')})`).toBeGreaterThanOrEqual(dys[i - 1] - (A_FRAME + 1.5) * gapOf(first, i));
        if (onPerch(fs[r0], rt.left, rt.top)) {            // an arc inside the budget: down onto the edge, still falling at the end
          arcs.push(label);
          expect(fs[r0].pose, `${label}: squash on the perch`).toBe('squash');
          expect(dys.slice(-3).every((d) => d > 0), `${label}: it comes down onto the edge (${dys.slice(-4).map((d) => d.toFixed(1)).join(' ')})`).toBe(true);
          for (let i = Math.max(1, dys.length - 3); i < dys.length; i++) expect(dys[i], `${label}: and speeds up at the end`).toBeGreaterThanOrEqual(dys[i - 1] - 1.5);
        } else {                                           // no arc: it lands on what it was going to, then hops on with no idle frame between
          firsts.push(label);
          expect(onPerch(fs[r0], 600, 720), `${label}: the first landing is on F, the seat it was going to`).toBe(true);
          expect(fs[r0].pose, `${label}: the first landing squashes`).toBe('squash');
          const r1 = fs.findIndex((f, i) => i > r0 && f.mode === 'air');
          expect(r1, `${label}: it hops on`).toBeGreaterThan(r0);
          expect(fs.slice(r0, r1).every((f) => f.mode === 'rest' && f.pose === 'squash'), `${label}: from the landing to the next hop every frame is the squash (no idle frame)`).toBe(true);
          expect(r1 - r0, `${label}: the squash is a beat, not a wait`).toBeLessThanOrEqual(7);
          const r2 = fs.findIndex((f, i) => i > r1 && f.mode === 'rest');
          expect(onPerch(fs[r2], rt.left, rt.top), `${label}: the hop lands on the perch it was sent to`).toBe(true);
          expect(fs[r2].pose).toBe('squash');
          if (below === 40 && across === 250 && side === 1) await trail(page, 'cinder-retarget-across-path', fs);
        }
        expect(await perchOf(page), label).toBe('P');
      }
      expect(arcs.length + firsts.length).toBe(12);
    });
  }

  /** Round 5: Cinder steers only ahead of itself (the way it is going), or when it hardly moves sideways (under 2 px a frame). A reversal lands and hops. */
  /** The hop's own gravity, px per frame per frame: a parabola fitted through its air frames before the re-target. */
  const hopG = (fs: Frame[], k: number) => { const a0 = arcStart(fs, k), pre = fs.slice(a0, k + 1); return quadraticFit(pre.map((f) => f.t), pre.map((f) => f.y)).a * (16.7 / 1000) ** 2; };
  /**
   * A steered flight (from the re-target to the landing): its last frames are gravity alone (the last 8, or its last 40% if that is fewer), so every change of step
   * there is the hop's gravity down and nothing sideways (within 2 px: a change of whole-pixel steps); and when it is 15 frames or longer, its heading steepens by at least
   * 15° over its last 10 frames (a curve, never a ray). Returns what broke, as text.
   */
  function steeredEnd(first: Frame[], g: number) {
    const dxs = stepsPer(first, 'x').slice(1), dys = stepsPer(first, 'y').slice(1), n = Math.min(8, Math.floor(0.4 * first.length)), bad: string[] = [];
    for (let i = dys.length - n + 2; i < dys.length; i++) {
      if (Math.abs(dys[i] - dys[i - 1] - g) > 2) bad.push(`down, step ${i}: ${(dys[i] - dys[i - 1]).toFixed(1)} against g ${g.toFixed(2)} (${dys.slice(-n).map((d) => d.toFixed(0)).join(' ')})`);
      if (Math.abs(dxs[i] - dxs[i - 1]) > 2) bad.push(`sideways, step ${i}: ${(dxs[i] - dxs[i - 1]).toFixed(1)} (${dxs.slice(-n).map((d) => d.toFixed(0)).join(' ')})`);
    }
    if (first.length >= 15) {
      const down = (i: number) => Math.atan2(dys[i] + dys[i - 1], Math.abs(dxs[i] + dxs[i - 1])) * 180 / Math.PI, m = dys.length - 1;
      if (down(m) - down(m - 9) < 15) bad.push(`the last ten frames steepen by only ${(down(m) - down(m - 9)).toFixed(0)}°`);
    }
    return bad;
  }
  /** A land-and-hop: nothing steered (it stays on the old hop's line until it lands where that hop was going), the squash there, the hop on within 7 frames, no crossing in any hop after. */
  async function landsAndHops(page: Page, fs: Frame[], k: number, r0: number, to: Perch, label: string) {
    const a0 = arcStart(fs, k);
    // The re-target is made between two frames, and the new hop starts from where the body was last drawn (it goes on from the live position and speed, the clock begun at most a frame
    // early). On a page that drops frames, the time between those frames can be 80 ms: the body is behind where the old hop's line had it by the time over a frame at its speed,
    // whatever it does next (see `lineMisses`). So the room is 1.2 px (whole pixels and a fitted line) and, for that time, it at the hop's speed: on even frames it is 1.2 px.
    // "Nothing steered" is also said by the speed itself, which the re-target must not change: the line through the frames before it and the line through the frames after it have the same slope.
    expect(lineMisses(fs, a0, k, r0), `${label}: nothing steered`).toEqual([]);
    if (k - a0 >= 4 && r0 - k >= 4) {
      const before = lineFit(fs.slice(a0, k)).m, after = lineFit(fs.slice(k, r0)).m;
      expect(Math.abs(after - before) * 16.7, `${label}: the sideways speed after the re-target is the speed before it (px a frame: ${(before * 16.7).toFixed(2)} then ${(after * 16.7).toFixed(2)})`).toBeLessThanOrEqual(1.2);
    }
    expect(onPerch(fs[r0], to.left, to.top), `${label}: it lands where it was going`).toBe(true);
    expect(fs[r0].pose, `${label}: the squash`).toBe('squash');
    const r1 = fs.findIndex((f, i) => i > r0 && f.mode === 'air');
    expect(r1 - r0, `${label}: and hops on after the squash`).toBeLessThanOrEqual(7);
    let last = -1;
    for (let a = r1; a > 0;) {                           // every hop from there on (a stepping stone may be on the way) never crosses itself
      const b = fs.findIndex((f, i) => i > a && f.mode === 'rest');
      if (b < 0) break;
      expect(crossings(fs.slice(a, b + 1)), `${label}: the hop on from ${Math.round(fs[a].x)},${Math.round(fs[a].y)} never crosses itself`).toEqual([]);
      last = b; a = fs.findIndex((f, i) => i > b && f.mode === 'air');
    }
    expect(fs[last].pose, `${label}: and squashes on the perch it was sent to`).toBe('squash');
    expect(await perchOf(page), label).toBe('P');
  }
  const V: Perch = { id: 'V', left: 690, top: 720, width: 200 };   // a hop from C to V falls almost straight down (about 1 px a frame sideways)

  // The strip of a steered arc: the hop from C to V (almost straight down) re-targeted near its top, 200 ms in, toward a perch 90 px below and 180 px across, ahead.
  // One steered arc: the push is at its fullest at the re-target and falls off, the last frames are gravity alone, so the descent curves and steepens onto the edge.
  test('a hop that falls almost straight, re-targeted near its top toward a perch 90 px below and 180 px across: one steered arc whose descent ends in gravity', async ({ page }) => {
    await room(page, 'C', [...ROOM.filter((p) => p.id !== 'B'), V]);
    const { fs, rt } = await farRow(page, 90, 180, -1, 200, 'V');
    const k = fs.findIndex((f) => f.t >= rt.t - 5), r0 = fs.findIndex((f, i) => i > k && f.mode === 'rest'), first = fs.slice(k, r0).filter(air), dys = stepsPer(first, 'y').slice(1), dxs = stepsPer(first, 'x').slice(1);
    const a0 = arcStart(fs, k);
    expect(onPerch(fs[r0], rt.left, rt.top), 'it lands on the perch itself, not on V first').toBe(true);
    expect(fs[r0].pose).toBe('squash');
    expect(jerks(fs.slice(Math.max(0, k - 3))), 'no kink, brake or lunge').toEqual([]);
    expect(spikes(fs)).toEqual([]);
    expect(risesAfterFalling(fs.slice(0, r0 + 1))).toEqual([]);
    expect(crossings(fs.slice(a0, r0 + 1)), 'its path never crosses itself').toEqual([]);
    expect(steeredEnd(first, hopG(fs, k)), 'its last frames are gravity alone').toEqual([]);
    for (let i = 1; i < dys.length; i++) expect(dys[i], `slows by no more than A a frame (${dys.map((d) => d.toFixed(1)).join(' ')})`).toBeGreaterThanOrEqual(dys[i - 1] - (A_FRAME + 1.5) * gapOf(first, i));
    expect(dys.slice(-3).every((d) => d > 0), `down onto the edge (${dys.slice(-4).map((d) => d.toFixed(1)).join(' ')})`).toBe(true);
    for (let i = 1; i < dxs.length; i++) expect(Math.abs(dxs[i] - dxs[i - 1]), `sideways speed changes at a bounded rate (${dxs.map((d) => d.toFixed(0)).join(' ')})`).toBeLessThanOrEqual((A_FRAME + 2) * gapOf(first, i));   // a change of whole-pixel steps reads up to 2 px off
    expect(dxs[dxs.length - 1] < -6, `it comes in going left, toward the perch (${dxs.map((d) => d.toFixed(0)).join(' ')})`).toBe(true);
    await trail(page, 'cinder-retarget-steer-path', fs);
  });

  // The reversal sweep: re-targeted 100, 200 and 300 ms into a hop toward a perch on the other side of where it heads (left to F at 3.5 px a frame, right to H at 6.5),
  // at three distances. A reversal never steers: it goes on along its hop, lands where it was going, and hops on to the perch. The strip is the round-4 reverse case.
  for (const head of ['F', 'H'] as const) {
    test(`re-targeted the other way from where a hop heads (${head === 'F' ? 'left' : 'right'}), 100 to 300 ms in, at three distances: it lands where it was going and hops on`, async ({ page }) => {
      test.setTimeout(240_000);
      const H: Perch = { id: 'H', left: 900, top: 600, width: 260 }, F: Perch = { id: 'F', left: 600, top: 720, width: 200 }, to = head === 'F' ? F : H, side = head === 'F' ? 1 : -1;
      await room(page, 'C', [...ROOM.filter((p) => p.id !== 'B'), F, H]);
      for (const delay of [100, 200, 300]) for (const [below, across] of [[60, 120], [90, 180], [130, 250]]) {
        const { fs, rt } = await farRow(page, below, across, side, delay, head);
        const k = fs.findIndex((f) => f.t >= rt.t - 5), r0 = fs.findIndex((f, i) => i > k && f.mode === 'rest'), label = named(`${delay} ms in, ${below} px below, ${across} px across`, fs, k, r0);
        expect(r0, `${label}: it lands`).toBeGreaterThan(k);
        expect(jerks(fs.slice(Math.max(0, k - 3))), `${label}: no kink, brake or lunge`).toEqual([]);
        expect(spikes(fs), `${label}: every step like its neighbours`).toEqual([]);
        await landsAndHops(page, fs, k, r0, to, label);
        if (head === 'H' && delay === 100 && below === 130) await trail(page, 'cinder-retarget-reverse-path', fs);
      }
    });
  }

  // The steered sweep: re-targeted toward a perch ahead of a hop (C to F, heading left), and to either side of a hop that falls almost straight (C to V), 100 to 300 ms in,
  // at three distances. A steered row lands on the perch itself, never crosses its path, and ends in gravity, curving; a row no steered arc can reach lands and hops.
  for (const [hop, sides, label] of [['F', [-1], 'ahead of a hop heading left'], ['V', [-1, 1], 'to either side of a hop that falls almost straight']] as const) {
    test(`re-targeted ${label}, 100 to 300 ms in, at three distances: it steers, and every steered descent ends in gravity`, async ({ page }) => {
      test.setTimeout(240_000);
      const to: Perch = hop === 'F' ? { id: 'F', left: 600, top: 720, width: 200 } : V;
      await room(page, 'C', [...ROOM.filter((p) => p.id !== 'B'), to]);
      let steered = 0, rows = 0;
      for (const side of sides) for (const delay of hop === 'F' ? [100, 200, 300] : [100, 200]) for (const [below, across] of [[60, 120], [90, 180], [130, 250]]) {
        const { fs, rt } = await farRow(page, below, across, side, delay, hop);
        const k = fs.findIndex((f) => f.t >= rt.t - 5), r0 = fs.findIndex((f, i) => i > k && f.mode === 'rest'), row = named(`${side < 0 ? 'left' : 'right'}, ${delay} ms in, ${below} px below, ${across} px across`, fs, k, r0);
        expect(r0, `${row}: it lands`).toBeGreaterThan(k);
        expect(jerks(fs.slice(Math.max(0, k - 3))), `${row}: no kink, brake or lunge`).toEqual([]);
        expect(spikes(fs), `${row}: every step like its neighbours`).toEqual([]);
        rows++;
        if (onPerch(fs[r0], rt.left, rt.top)) {
          steered++;
          const a0 = arcStart(fs, k);
          expect(crossings(fs.slice(a0, r0 + 1)), `${row}: the path never crosses itself`).toEqual([]);
          expect(fs[r0].pose, `${row}: squash on the perch`).toBe('squash');
          expect(steeredEnd(fs.slice(k, r0).filter(air), hopG(fs, k)), `${row}: its last frames are gravity alone`).toEqual([]);
        } else await landsAndHops(page, fs, k, r0, to, row);
      }
      expect(steered, `rows that steer (of ${rows})`).toBeGreaterThanOrEqual(hop === 'F' ? 4 : 6);
    });
  }

  // Just past a perch's edge: the perch is above the body now. The body never moves against its velocity: it goes on to what it was falling to, then hops up.
  test('re-targeted mid-fall toward a perch the body has just passed (4 to 20 px above it): no snap up, it lands on what it was going to and hops up to it', async ({ page }) => {
    await room(page, 'C', [...ROOM.filter((p) => p.id !== 'B'), { id: 'F', left: 600, top: 720, width: 200 }]);
    for (const [below, across] of [[-4, 0], [-10, 0], [-20, 0], [-6, 60]]) {
      const label = `${-below} px above, ${across} px across`, { fs, rt } = await farRow(page, below, across, 1);      // (the perch is above on purpose)
      const k = fs.findIndex((f) => f.t >= rt.t - 5), r0 = fs.findIndex((f, i) => i > k && f.mode === 'rest');
      expect(risesAfterFalling(fs.slice(0, r0 + 1)), `${label}: it does not rise until it has landed`).toEqual([]);
      for (let i = k + 1; i < r0; i++) expect(fs[i].y - fs[i - 1].y, `${label}: frame ${i - k} never moves against the fall`).toBeGreaterThan(-1.5);
      expect(jerks(fs.slice(Math.max(0, k - 3))), `${label}: no kink, brake or lunge`).toEqual([]);
      expect(spikes(fs), label).toEqual([]);
      expect(onPerch(fs[r0], 600, 720), `${label}: it lands on F first`).toBe(true);
      expect(await perchOf(page), label).toBe('P');
    }
  });

  test('re-targeted mid-fall toward a perch 8 to 25 px below it, under it: it lands on the edge, never below it, never rises', async ({ page }) => {
    for (const [top, label] of [[470, '24 px'], [458, '12 px']] as const) {
      await room(page, 'C', [...ROOM.filter((p) => p.id !== 'B'), { id: 'F', left: 600, top: 720, width: 200 }, { id: 'Q', left: 650, top, width: 160 }]);
      await record(page);
      await retarget(page, top - 16, 'Q');
      await sleep(700);
      await still(page, 12_000);
      await sleep(400);
      const { frames: fs } = await stopRecording(page);
      expect(await perchOf(page), label).toBe('Q');
      for (const f of fs) if (f.mode === 'air' && f.x > 666 && f.x < 794 && f.t > fs[0].t + 200) expect(f.y, `${label} below: never below the edge while over it (${f.y})`).toBeLessThanOrEqual(top + 1);
      expect(risesAfterFalling(fs), label).toEqual([]);
      const land = fs.find((f, i) => f.mode === 'rest' && fs[i - 1]?.mode === 'air')!;
      expect([land.y, land.pose], label).toEqual([top, 'squash']);
    }
  });

  test('its destination removed after 100 ms of air with home behind: the sideways speed turns at a bounded rate, it never drops in one frame', async ({ page }) => {
    await room(page, 'A');
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('B')!, { mood: 'listening' }); });
    await expect.poll(() => state(page).then((s) => s.mode)).toBe('air');
    await sleep(100);
    await page.evaluate(() => { document.getElementById('B')!.remove(); });
    await sleep(500);
    await still(page, 12_000);
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    expect(await perchOf(page)).toBe('A');
    const air_ = fs.filter(air), dx = steps(air_.map((f) => f.x)).map((d, i) => d * perFrame(air_[i], air_[i + 1]));   // px per 1/60 s: a frame the page dropped doubles a step with no change of speed
    for (let i = 1; i < dx.length; i++) {
      const gap = Math.max(1, ((air_[i + 1].t - air_[i].t) + (air_[i].t - air_[i - 1].t)) / 2 / 16.7);      // the speed may change by the budget for every frame of time between the two readings
      expect(Math.abs(dx[i] - dx[i - 1]), `sideways speed at frame ${i}: ${dx.map((d) => d.toFixed(1)).join(' ')}`).toBeLessThanOrEqual((A_FRAME + 2) * gap);   // it turns at the full budget at once; a change of whole-pixel steps reads up to 2 px off
    }
    expect(jerks(fs)).toEqual([]);
    expect(spikes(fs)).toEqual([]);
  });

  test('its destination removed with no home in sight, only the seat it left: no two identical air frames', async ({ page }) => {
    await room(page, 'A');
    await page.evaluate(() => { window.Kiln.cinder.live().homeSelector = '#nowhere'; });
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('B')!, { mood: 'listening' }); });
    await expect.poll(() => state(page).then((s) => s.mode)).toBe('air');
    await sleep(150);
    await page.evaluate(() => { document.getElementById('B')!.remove(); });
    await sleep(500);
    await still(page, 12_000);
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    expect(await perchOf(page)).toBe('A');
    const flight = fs.filter(air);
    for (let i = 1; i < flight.length; i++) expect([flight[i].x, flight[i].y], `air frame ${i} stood still`).not.toEqual([flight[i - 1].x, flight[i - 1].y]);
    expect(spikes(fs)).toEqual([]);
  });

  test('a reaction asked for while a hand is on it runs after the click that lets go: held, not dropped', async ({ page }) => {
    await room(page, 'B');
    await record(page);
    await grab(page);
    const asked = page.evaluate(() => window.Kiln.cinder.live().react('delight'));
    await sleep(350);
    await page.mouse.up();                                   // no move: a click, which nods
    expect(await asked, 'the reaction resolved true').toBe(true);
    await still(page, 12_000);
    const { frames: fs } = await stopRecording(page);
    expect(540 - Math.min(...fs.map((f) => f.y)), 'the delight hop (26 px) ran, not only the nod (8 px)').toBeGreaterThanOrEqual(22);
  });

  for (const [mood, label] of [['asleep', 'asleep (the wisp)'], ['done', 'done (the burst)'], ['hop', 'a hop in place']] as const) {
    test(`the layer is clipped to the scroller its perch is in: ${label} draws nothing above the scroller's top`, async ({ page }) => {
      await room(page, 'B');
      await page.evaluate(() => {
        const stage = document.getElementById('arena')!, sc = document.createElement('div');
        sc.id = 'S'; sc.style.cssText = 'position:absolute;left:880px;top:140px;width:380px;height:300px;overflow:auto;background:#1f1f24;border-radius:6px';
        sc.innerHTML = '<div style="height:44px"></div><div id="SP" data-cinder-perch="center" style="height:40px;margin:0 60px;background:#34343b;border-radius:6px"></div><div style="height:900px"></div>';
        stage.appendChild(sc);
        window.Kiln.cinder.live().sit(document.getElementById('SP')!);
      });
      await sleep(900);
      await still(page);
      await record(page);
      await page.evaluate((m) => { const c = window.Kiln.cinder.live(); if (m === 'hop') void c.react('delight'); else if (m === 'done') void c.react('done'); else c.mood('asleep'); }, mood);
      await sleep(2600);
      const { frames: fs } = await stopRecording(page);
      const top = (await page.locator('#S').boundingBox())!.y;
      expect(fs.filter((f) => f.ink != null && f.o > 0.5).length).toBeGreaterThan(30);
      expect(fs.some((f) => f.clipTop != null), 'the layer is clipped to the scroller while its perch rests in it').toBe(true);
      for (const f of fs) if (f.ink != null && f.o > 0.01) expect(Math.max(f.ink, f.clipTop ?? -1e9), `ink at ${Math.round(f.t - fs[0].t)} ms in ${mood}`).toBeGreaterThanOrEqual(top - 0.5);
      if (mood === 'asleep' || mood === 'done') expect(Math.min(...fs.filter((f) => f.ink != null).map((f) => f.ink!)), 'the effect really does reach above the scroller unclipped').toBeLessThan(top);
    });
  }

  // The clip is for a body that stays in the scroller's box. Carried out of it and dropped, sent out of it and turned back, or its destination gone and sent back to the seat it left,
  // the body is in the air outside the box with the seat it left as its target: it must be seen there, never clipped away.
  async function scrollerRoom(page: Page) {
    await room(page, 'A', [{ id: 'A', left: 160, top: 720, width: 280 }]);
    await page.evaluate(() => {
      const stage = document.getElementById('arena')!, sc = document.createElement('div');
      sc.id = 'S'; sc.style.cssText = 'position:absolute;left:880px;top:140px;width:380px;height:300px;overflow:auto;background:#1f1f24;border-radius:6px';
      sc.innerHTML = '<div style="height:44px"></div><div id="SP" data-cinder-perch="center" style="height:40px;margin:0 60px;background:#34343b;border-radius:6px"></div><div style="height:900px"></div>';
      stage.appendChild(sc);
      window.Kiln.cinder.live().homeSelector = '#nowhere';
      window.Kiln.cinder.live().sit(document.getElementById('SP')!);
    });
    await expect.poll(() => page.evaluate(() => { const s = window.Kiln.cinder.live().state(); return s.shown && s.mode === 'rest' && !s.busy && (s.perch as HTMLElement | null)?.id === 'SP'; }), { timeout: 8000 }).toBe(true);
    await sleep(600);
  }
  async function seenOutside(page: Page, fs: Frame[]) {
    const box = (await page.locator('#S').boundingBox())!, flight = fs.filter(air);
    const outside = flight.filter((f) => f.x < box.x || f.x > box.x + box.width || f.y < box.y || f.y > box.y + box.height);
    expect(flight.length, 'it flew').toBeGreaterThan(8);
    expect(outside.length, 'and was outside the scroller for a while in the air').toBeGreaterThan(5);
    expect(outside.filter((f) => f.clipped).map((f) => `${Math.round(f.x)},${Math.round(f.y)}`), 'no air frame outside the scroller is clipped away').toEqual([]);
    expect(flight.filter((f) => f.o < 0.5).length, 'and it is not faded').toBe(0);
  }

  test('carried out of the scroller and dropped above the perch it left: it falls onto it, seen the whole way down', async ({ page }) => {
    await scrollerRoom(page);
    await record(page);
    const g = await grab(page);
    await glide(page, g.at, [1060 - g.ox, 90 - g.oy], 14, 16);           // out of the top of the scroller, over its perch: a release has nothing to climb with, so a perch it could only climb to is not this test
    await sleep(150);
    await page.mouse.up();
    await sleep(900);
    await still(page, 12_000);
    const { frames: fs } = await stopRecording(page);
    expect(await perchOf(page)).toBe('SP');
    await seenOutside(page, fs);
  });

  test('sent out of the scroller and turned back to the seat it left in mid-hop: seen the whole way back', async ({ page }) => {
    await scrollerRoom(page);
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('A')!, { mood: 'listening' }); });
    await sleep(260);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('SP')!, { mood: 'listening' }); });
    await sleep(900);
    await still(page, 12_000);
    const { frames: fs } = await stopRecording(page);
    expect(await perchOf(page)).toBe('SP');
    await seenOutside(page, fs);
  });

  test('its destination removed in mid-hop, only the seat it left in sight: seen the whole way back', async ({ page }) => {
    await scrollerRoom(page);
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('A')!, { mood: 'listening' }); });
    await sleep(260);
    await page.evaluate(() => { document.getElementById('A')!.remove(); });
    await sleep(900);
    await still(page, 12_000);
    const { frames: fs } = await stopRecording(page);
    expect(await perchOf(page)).toBe('SP');
    await seenOutside(page, fs);
  });

  // A hop between two perches of one scroller, both 44 px under its top: the layer stays clipped to the scroller (the hop never leaves it), and the hop is planned low enough
  // that all of it is inside. The clip is only a backstop: no air frame is clipped away whole, and no ink is above the scroller's top even without the clip.
  test('a hop between two perches of one scroller, close under its top: planned low enough to stay inside, never clipped away', async ({ page }) => {
    await room(page, 'A', [{ id: 'A', left: 160, top: 720, width: 280 }]);
    await page.evaluate(() => {
      const stage = document.getElementById('arena')!, sc = document.createElement('div');
      sc.id = 'S'; sc.style.cssText = 'position:absolute;left:880px;top:140px;width:420px;height:300px;overflow:auto;background:#1f1f24;border-radius:6px';
      sc.innerHTML = '<div style="position:relative;height:900px">' + [20, 220].map((l, i) => `<div id="S${i + 1}" data-cinder-perch="center" style="position:absolute;left:${l}px;top:44px;width:120px;height:30px;background:#34343b"></div>`).join('') + '</div>';
      stage.appendChild(sc);
      window.Kiln.cinder.live().sit(document.getElementById('S1')!);
    });
    await expect.poll(() => page.evaluate(() => { const s = window.Kiln.cinder.live().state(); return s.shown && s.mode === 'rest' && !s.busy && (s.perch as HTMLElement | null)?.id === 'S1'; }), { timeout: 8000 }).toBe(true);
    await sleep(400);
    await record(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('S2')!, { mood: 'listening' }); });
    await sleep(900);
    await still(page, 12_000);
    const { frames: fs } = await stopRecording(page);
    expect(await perchOf(page)).toBe('S2');
    const top = (await page.locator('#S').boundingBox())!.y, flight = fs.filter(air);
    expect(flight.length, 'it hopped').toBeGreaterThan(8);
    expect(Math.min(...flight.map((f) => f.y)), 'a hop, lower, still a hop').toBeLessThan(fs[0].y - 2);
    expect(flight.filter((f) => f.clipped).map((f) => `${f.x},${f.y}`), 'no air frame is clipped away whole').toEqual([]);
    for (const f of flight) expect(f.ink!, `the hop at ${Math.round(f.t - fs[0].t)} ms draws inside the scroller, clip or no clip`).toBeGreaterThanOrEqual(top - 0.5);
    for (const f of fs) if (f.ink != null && f.o > 0.01) expect(Math.max(f.ink, f.clipTop ?? -1e9), 'no ink above the top').toBeGreaterThanOrEqual(top - 0.5);
    expect(jerks(fs)).toEqual([]);
  });

  // A re-target in the frame the old flight reaches its edge (A to B, sent on as it comes down onto B): it has landed there, so the new trip is a hop from B after the squash's beat.
  // Never a short step in the air (the old flight cut at the edge, then the new one at a fraction of the speed): no mid-air step under half of its neighbours, no jerk.
  test('re-targeted in the last frame of a flight: no mid-air stall, no jerk', async ({ page }) => {
    await room(page, 'A', [...ROOM, { id: 'F', left: 600, top: 720, width: 200 }]);
    for (const to of ['F', 'A']) {
      await page.evaluate(() => { void window.Kiln.cinder.live().home(); });          // home is A; no work left to go back to
      await expect.poll(() => page.evaluate(() => { const s = window.Kiln.cinder.live().state(); return s.shown && s.mode === 'rest' && !s.busy && (s.perch as HTMLElement | null)?.id === 'A'; }), { timeout: 8000 }).toBe(true);
      await sleep(250);
      await record(page);
      const asked = await page.evaluate((to) => new Promise<number>((resolve) => {
        const c = window.Kiln.cinder.live(), edge = document.getElementById('B')!.getBoundingClientRect();
        void c.work(document.getElementById('B')!, { mood: 'listening' });
        let prev: number | null = null, prev2: number | null = null;
        const poll = () => {
          const s = c.state(), step = prev != null && prev2 != null ? prev - prev2 : 0, next = prev != null ? s.y - prev + (s.y - prev - step) : 0;   // the step it is on, and the one it will take next (the steps grow: it falls)
          if (s.mode === 'air' && prev != null && prev2 != null && s.y > prev && s.y < edge.top && edge.top - s.y <= next && s.x > edge.left && s.x < edge.right) { void c.work(document.getElementById(to)!, { mood: 'listening' }); resolve(performance.now()); return; }
          if (s.mode === 'rest' && prev != null) { resolve(-1); return; }
          if (s.mode === 'air') { prev2 = prev; prev = s.y; }
          requestAnimationFrame(poll);
        };
        requestAnimationFrame(poll);
      }), to);
      expect(asked > 0, `sent to ${to} in the last frame of the hop to B`).toBe(true);
      await sleep(900);
      await still(page, 12_000);
      await sleep(300);
      const { frames: fs } = await stopRecording(page);
      const asking = fs.filter((f) => f.t <= asked).length - 1, landed = fs.findIndex((f, i) => i > asking && f.mode === 'rest');
      expect(landed - asking, `to ${to}: it was sent in the frame before the landing frame, the last of the flight (not one earlier)`).toBeLessThanOrEqual(1);
      expect(await perchOf(page), to).toBe(to);
      expect(stalls(fs), `to ${to}: no mid-air step under half of its neighbours`).toEqual([]);
      expect(jerks(fs), `to ${to}: no kink, brake or lunge`).toEqual([]);
      expect(spikes(fs), to).toEqual([]);
    }
  });
});

/** ───────────── a phone: 390 × 844, a finger ───────────── */

test.describe('Cinder on a phone (390 × 844, touch)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('Brief: a finger presses (it braces), carries it 1:1 and puts it down; a flick carries its speed; it covers no word or control', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await app(page, request, 'DRAFTING', '/p/harbour?view=brief');
    await expect(layers(page)).toHaveCount(1);
    expect((await seated(page)).ok).toBe(true);
    for (let i = 0; i < 8; i++) { expect(await covered(page), `sample ${i}`).toEqual([]); await sleep(150); }

    // a real finger (CDP touch events become touch pointers, captured by the body)
    const hb = await hitBox(page), at: [number, number] = [hb.cx + 6, hb.cy + 4], f = await finger(page);
    await record(page);
    await f.down(at[0], at[1]);
    await sleep(120);
    expect((await state(page)).pressed, 'braced at once').toBe(true);
    expect((await state(page)).pose).toBe('crouch');
    for (let k = 1; k <= 12; k++) { await f.move(at[0] - k * 9, at[1] - k * 7); await sleep(16); }      // (the phone is 390 wide: left, not off the edge)
    await sleep(350);
    expect((await state(page)).mode).toBe('drag');
    const now = await drawn(page);
    expect(Math.abs(now.x - (at[0] - 108) - (hb.cx - at[0])), 'it follows the finger 1:1 with the grab').toBeLessThanOrEqual(1.5);
    await f.up();
    await still(page);
    await sleep(1800);
    await still(page);
    const carried = (await stopRecording(page)).frames;
    const lastCarried = carried.map((q) => q.mode).lastIndexOf('drag');
    expect(spikes(carried.slice(lastCarried)), 'put down: every step like its neighbours (the finger itself reports at 30 Hz through CDP, so the carry is not held to it)').toEqual([]);
    expect((await seated(page)).ok).toBe(true);
    expect(await covered(page)).toEqual([]);

    // a flick: dispatched touch pointers, one per frame, so its speed is exact; it goes on at that speed
    await record(page);
    await hand(page, [[-6, -4], ...Array.from({ length: 8 }, () => [-14, -10] as [number, number])], { type: 'touch' });
    await still(page);
    await sleep(300);
    const flick = (await stopRecording(page)).frames;
    const d = flick.filter((q) => q.mode === 'drag'), a = flick.filter(air);
    expect(a.length).toBeGreaterThan(3);
    const handDx = (d[d.length - 1].x - d[d.length - 3].x) / 2, freeDx = (a[2].x - a[0].x) / 2;
    expect(Math.sign(freeDx), 'it goes the way the finger went').toBe(Math.sign(handDx));
    expect(Math.abs(freeDx) / Math.abs(handDx), `the finger let go at ${handDx.toFixed(1)} px a frame; it went on at ${freeDx.toFixed(1)}`).toBeGreaterThan(0.4);
    expect(Math.abs(freeDx) / Math.abs(handDx)).toBeLessThan(1.8);
    expect((await seated(page)).ok).toBe(true);
    await f.close();
    expect(errors).toEqual([]);
  });

  test('Build: on the phone Cinder works where the panel shows it, a finger can carry it onto another piece, and it goes home when the conversation shows; no word or control is covered', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'BUILDING');
    await page.goto('/p/harbour?view=build');
    await expect(page.locator('.s-panel')).toBeVisible();                       // the panel is the tab a building project opens on
    await expect.poll(async () => (await state(page)).shown, { timeout: 15_000 }).toBe(true);
    await page.mouse.move(2, 2);
    await quiet(page, 1500);
    expect((await state(page)).mood).toBe('working');
    const at = await seated(page);
    expect(at.ok, at.why).toBe(true);
    expect(await page.evaluate(() => { const p = window.Kiln.cinder.live().state().perch as HTMLElement | null; return p?.closest('.s-bc') ? p.dataset.key ?? '' : ''; }), 'on the page being written, on the canvas in the panel').toMatch(/^page:/);
    for (let i = 0; i < 8; i++) { expect(await covered(page), `sample ${i}`).toEqual([]); await sleep(150); }
    const hb = await hitBox(page), f = await finger(page), from: [number, number] = [hb.cx, hb.cy];
    await f.down(from[0], from[1]);
    for (let k = 1; k <= 10; k++) { await f.move(from[0] - k * 5, from[1] + k * 14); await sleep(16); }
    await sleep(200);
    expect((await state(page)).mode).toBe('drag');
    await f.up();
    await still(page, 15_000);
    await sleep(1900);
    await still(page, 15_000);
    const after = await seated(page);
    expect(after.ok, after.why).toBe(true);
    expect((await state(page)).shown).toBe(true);
    expect(await covered(page)).toEqual([]);
    // the conversation tab: home shows, and it goes there
    await page.locator('.s-tabs').getByRole('button', { name: 'Conversation' }).click();
    await expect(page.locator('.k-composer')).toBeVisible();
    await quiet(page, 1500, 30_000);
    const home = await seated(page);
    expect(home.ok, home.why).toBe(true);
    expect(await covered(page)).toEqual([]);
    await f.close();
    expect(errors).toEqual([]);
  });

  test('Build: a hop from piece to piece on the phone is a push, not a throw', async ({ page, request }) => {
    await scenario(request, 'BUILDING', { at: 70 });
    await page.goto('/p/harbour?view=build');
    await expect(page.locator('.s-panel')).toBeVisible();
    await expect.poll(async () => (await state(page)).shown, { timeout: 15_000 }).toBe(true);
    await page.mouse.move(2, 2);
    await quiet(page, 1500);
    await record(page);
    await page.evaluate(() => {
      const K = window.Kiln.cinder.live(), cur = K.state().perch as HTMLElement | null, c = cur!.getBoundingClientRect();
      const pieces = [...document.querySelectorAll<HTMLElement>('.s-bc [data-cinder-perch]')].filter((e) => { const r = e.getBoundingClientRect(); return e !== cur && r.width > 0 && r.top > 60 && r.bottom < innerHeight - 60; });
      const d = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return Math.hypot(r.left - c.left, r.top - c.top); };
      pieces.sort((a, b) => d(a) - d(b));
      void K.work(pieces[Math.min(1, pieces.length - 1)], { mood: 'working' });
    });
    await sleep(300);
    await still(page, 15_000);
    await sleep(300);
    const { frames: fs } = await stopRecording(page);
    expect(fs.some((f) => f.mode === 'air'), 'it hopped').toBe(true);
    expect(pushOff(fs)).toEqual([]);
    const ends = landings(fs), seat = await state(page), last = fs[ends[ends.length - 1]];
    expect(ends.length, 'it landed').toBeGreaterThanOrEqual(1);
    for (const i of ends) expect(onItsPerch(fs[i]), `landing at frame ${i} is on the edge of its perch`).toBe(true);
    expect(onItsPerch(last), `it landed on the edge of the piece (${last.x}, ${last.y}; the edge ${last.pl}..${last.pl! + last.pw!} at ${last.pt})`).toBe(true);
    expect([Math.abs(last.x - seat.x) < 3, Math.abs(last.y - seat.y) < 3], `where it landed (${last.x}, ${last.y}) is where it sits (${seat.x}, ${seat.y})`).toEqual([true, true]);
  });

  test('Brief, the panel tab: Cinder is not left on the conversation; whatever it sits on covers no word', async ({ page, request }) => {
    await app(page, request, 'DRAFTING', '/p/harbour?view=brief');
    await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
    await expect(page.locator('.s-panel')).toBeVisible();
    await sleep(2200);
    await still(page, 15_000);
    for (let i = 0; i < 8; i++) { expect(await covered(page), `sample ${i}`).toEqual([]); await sleep(150); }
    const s = await state(page);
    if (s.shown) { const at = await seated(page); expect(at.ok, at.why).toBe(true); }
  });
});

/** ───────────────────────────── what Cinder says ───────────────────────────── */

const SAYS = '[data-cinder-says]';
const REGION = '.k-cinder-says-region';
const BODY_HALF = 22, GAP = 6;                       // the tag sits 6 px off the body, which is drawn 22 px either side of the middle of its base (scale 2)
type TagFrame = { t: number; mode: string; bx: number; shown: string | null; side: string | null; op: number; left: number; top: number; w: number; pane: number | null };
type TagRec = { on: boolean; f: TagFrame[]; hook?: (t: number) => void };
/** Every frame: where Cinder's base is drawn (its body's transform) and where the tag is drawn (its transform), read after everything that draws in the frame has run. */
async function recordTag(page: Page) {
  await page.evaluate(AFTER_FRAME);
  await page.evaluate((anchor) => {
    const w = window as Window & AfterFrames & { __tag?: TagRec };
    const rec: TagRec = { on: true, f: [] };
    w.__tag = rec;
    rec.hook = (t) => {
      if (!rec.on) return;
      const at = (el: Element) => { const m = new DOMMatrix(getComputedStyle(el).transform); return [m.m41, m.m42]; };
      const tag = document.querySelector<HTMLElement>('[data-cinder-says]'), [bx] = at(document.querySelector('.k-cinder-live__body')!);
      const row: TagFrame = { t, mode: window.Kiln.cinder.live().state().mode, bx: bx + anchor[0], shown: null, side: null, op: 0, left: 0, top: 0, w: 0, pane: document.querySelector('.s-convo')?.getBoundingClientRect().right ?? null };
      if (tag) {
        const [left, top] = at(tag);
        Object.assign(row, { shown: tag.getAttribute('data-shown'), side: tag.getAttribute('data-side'), op: +getComputedStyle(tag).opacity, left, top, w: tag.offsetWidth });
      }
      const last = rec.f[rec.f.length - 1];
      if (last && last.t === t) rec.f[rec.f.length - 1] = row; else rec.f.push(row);
    };
    w.__afterFrames!.add(rec.hook);
    const frame = () => { if (rec.on) requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  }, ANCHOR);
}
const stopTag = (page: Page) => page.evaluate(() => { const w = window as Window & AfterFrames & { __tag?: TagRec }; const r = w.__tag!; r.on = false; w.__afterFrames?.delete(r.hook!); return r.f; });
const say = (page: Page, text: string, opts: { ms?: number; once?: string; asked?: boolean } = {}) => page.evaluate(([t, o]) => window.Kiln.cinder.live().say(t, o), [text, opts] as const);
const saying = (page: Page) => page.locator(SAYS);
/** The tag is where its side says: 6 px off the body's edge, to the right or to the left. */
const beside = (f: TagFrame) => (f.side === 'right' ? f.left - (f.bx + BODY_HALF + GAP) : f.left + f.w - (f.bx - BODY_HALF - GAP));

test.describe('Cinder: says', () => {
  test('the tag is placed in the frame that places Cinder: through a hop and its landing it is never a frame behind, and it is out while Cinder is in the air', async ({ page }) => {
    await room(page);
    await page.evaluate(() => { const c = window.Kiln.cinder.live(); c.hush(); c.say('Updated', { ms: 20_000 }); });
    await expect(saying(page)).toHaveAttribute('data-shown', '');
    await sleep(300);
    await recordTag(page);
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('B')!, { mood: 'listening' }); });
    await still(page);
    await sleep(600);
    const fs = await stopTag(page);
    const flight = fs.filter((f) => f.mode === 'air');
    expect(flight.length, 'it hopped').toBeGreaterThan(15);
    const on = fs.filter((f) => f.shown === '');
    for (const f of on) {
      expect(f.mode, 'a tag that is shown is shown at rest').toBe('rest');
      expect(f.side).toBe('right');
      expect(Math.abs(beside(f)), `the tag is ${GAP} px off the body's edge in the frame that draws the body (${f.left} for a base at ${f.bx})`).toBeLessThanOrEqual(1);
      expect(Number.isInteger(f.left) && Number.isInteger(f.top), `whole pixels: ${f.left}, ${f.top}`).toBe(true);
    }
    // it was beside Cinder at A before the hop, and is beside it at B after the landing (the line has not run out)
    const [ax, bx] = [at('A')[0], at('B')[0]];
    expect(on.some((f) => Math.abs(f.bx - ax) < 3), 'beside Cinder at A').toBe(true);
    expect(on.filter((f) => Math.abs(f.bx - bx) < 3).length, 'beside Cinder at B, from the landing').toBeGreaterThan(10);
    // out while it is in the air: told to go (shown "no") in the first frame of the air, and drawn as nothing from 130 ms in (out over 120 ms)
    for (const f of fs.filter((q) => q.mode !== 'rest')) expect(f.shown, `out in every frame that is not at rest, the first of the air included (frame at ${Math.round(f.t - fs[0].t)} ms, ${f.mode})`).toBe('no');
    // and back only once it rests: the first frame the tag is shown after the flight is a frame at rest, at or after the landing
    const landed = fs.findIndex((f, i) => f.mode === 'rest' && fs[i - 1]?.mode === 'air');
    expect(landed, 'it landed').toBeGreaterThan(0);
    const back = fs.findIndex((f, i) => i >= landed && f.shown === '');
    expect(back, 'the tag comes back').toBeGreaterThanOrEqual(landed);
    for (const f of fs.slice(fs.indexOf(flight[0]), landed)) expect(f.shown, 'out from the push-off until it has landed').toBe('no');
    for (const f of flight.filter((q) => q.t - flight[0].t > 130)) expect(f.op, 'drawn as nothing').toBeLessThan(0.02);
    await page.evaluate(() => window.Kiln.cinder.live().hush());
  });

  test('carried, the tag is out; put down, it is back beside Cinder, and only once it rests: no frame shows it in a hand or in the air', async ({ page }) => {
    await room(page);
    await say(page, 'Updated', { ms: 20_000 });
    await expect(saying(page)).toHaveAttribute('data-shown', '');
    await recordTag(page);
    const g = await grab(page);
    await glide(page, g.at, [g.at[0] + 140, g.at[1] - 80], 12, 12);
    await sleep(300);
    expect((await state(page)).mode).toBe('drag');
    expect(await saying(page).getAttribute('data-shown'), 'out in a hand').toBe('no');
    expect(+(await saying(page).evaluate((e) => getComputedStyle(e).opacity)), 'drawn as nothing').toBeLessThan(0.02);
    await page.mouse.up();
    await still(page);
    await sleep(500);
    await expect(saying(page)).toHaveAttribute('data-shown', '');
    const fs = await stopTag(page);
    expect(fs.some((f) => f.mode === 'drag') && fs.some((f) => f.mode === 'air'), 'it was carried and it fell').toBe(true);
    for (const f of fs) {
      if (f.mode === 'rest') continue;
      expect(f.shown, `out in every frame in a hand or in the air (${f.mode} at ${Math.round(f.t - fs[0].t)} ms)`).toBe('no');
    }
    const on = fs.filter((f) => f.shown === '');
    for (const f of on) { expect(f.mode, 'shown only at rest').toBe('rest'); expect(Math.abs(beside(f)), 'and beside the body in that frame').toBeLessThanOrEqual(1); }
    const lastNotRest = fs.map((f) => f.mode).lastIndexOf('air'), back = fs.findIndex((f, i) => i > lastNotRest && f.shown === '');
    expect(back, 'it comes back after the fall, once it rests').toBeGreaterThan(lastNotRest);
    const [bx, side] = await page.evaluate((anchor) => {
      const m = new DOMMatrix(getComputedStyle(document.querySelector('.k-cinder-live__body')!).transform), t = new DOMMatrix(getComputedStyle(document.querySelector('[data-cinder-says]')!).transform);
      return [m.m41 + anchor[0], t.m41] as const;
    }, ANCHOR);
    expect(Math.abs(side - (bx + BODY_HALF + GAP))).toBeLessThanOrEqual(1);
    await page.evaluate(() => window.Kiln.cinder.live().hush());
  });

  test('where there is no room to its right, it is on its left: inside the pane, 6 px off the body', async ({ page }) => {
    await room(page, 'A', [{ left: 1100, top: 700, width: 240, id: 'A' }, ...ROOM.slice(1)]);        // its base at 1220: 28 + the line is more than the 220 px left of the window's edge
    await say(page, 'Longer than usual, still going', { ms: 20_000 });
    await expect(saying(page)).toHaveAttribute('data-shown', '');
    await sleep(300);
    await recordTag(page);
    await sleep(100);
    const fs = await stopTag(page);
    const on = fs.filter((f) => f.shown === '');
    expect(on.length).toBeGreaterThan(3);
    for (const f of on) { expect(f.side).toBe('left'); expect(Math.abs(beside(f))).toBeLessThanOrEqual(1); }
    await page.evaluate(() => window.Kiln.cinder.live().hush());
  });

  test('in a pane that is dragged narrower and wider, the tag rides Cinder frame for frame and stays inside the pane', async ({ page, request }) => {
    await app(page, request, 'DRAFTING', '/p/harbour?view=brief');
    await page.evaluate(() => { const c = window.Kiln.cinder.live(); c.hush(); c.say('Updated', { ms: 60_000 }); });
    await expect(saying(page)).toHaveAttribute('data-shown', '');
    const e = (await page.locator('.s-body > .k-split').boundingBox())!, y = e.y + e.height / 2;
    await recordTag(page);
    await page.mouse.move(e.x + e.width / 2, y);
    await page.mouse.down();
    for (let i = 1; i <= 16; i++) { await page.mouse.move(e.x + e.width / 2 - i * 12, y); await sleep(16); }
    await sleep(500);
    for (let i = 1; i <= 16; i++) { await page.mouse.move(e.x + e.width / 2 - 192 + i * 12, y); await sleep(16); }
    await page.mouse.up();
    await sleep(900);
    const fs = await stopTag(page);
    const on = fs.filter((f) => f.shown === '');
    expect(on.length, 'the tag was shown through the drag').toBeGreaterThan(50);
    expect(new Set(fs.map((f) => Math.round(f.pane ?? 0))).size, 'the pane was dragged').toBeGreaterThan(8);
    for (const f of on) {
      expect(Math.abs(beside(f)), `at ${Math.round(f.t - fs[0].t)} ms the tag is ${GAP} px off the body (${f.side}, left ${f.left}, base ${f.bx})`).toBeLessThanOrEqual(1);
      expect(f.left + f.w, `inside the pane it is in (its right edge is at ${f.pane})`).toBeLessThanOrEqual(f.pane! + 1);
    }
    await page.evaluate(() => window.Kiln.cinder.live().hush());
  });

  test('one line at a time: a line that comes meanwhile waits (the latest wins); one asked for is said at once; nothing is said over typing; a hint counts when shown', async ({ page }) => {
    await room(page);
    await page.evaluate((sel) => {
      localStorage.removeItem('kiln-cinder-said');
      const w = window as Window & { __said?: string[] }, region = document.querySelector(sel)!;
      w.__said = [];
      new MutationObserver(() => { const t = region.textContent ?? ''; if (t !== w.__said![w.__said!.length - 1]) w.__said!.push(t); }).observe(region, { childList: true, subtree: true, characterData: true });
      const c = window.Kiln.cinder.live();
      c.hush(); c.say('First', { ms: 900 }); c.say('Second', { ms: 900 }); c.say('Third', { ms: 900, once: 'third' });
      w.__said!.push('|waiting:' + localStorage.getItem('kiln-cinder-said'));
    }, REGION);
    await expect.poll(() => page.evaluate(() => (window as Window & { __said?: string[] }).__said!.join(',')), { timeout: 8000 }).toBe('|waiting:null,First,,Third,');
    // the hint was counted when it was shown, not while it waited: asked for again, it is not said
    expect(await page.evaluate(() => localStorage.getItem('kiln-cinder-said'))).toContain('third');
    await say(page, 'Third again', { ms: 900, once: 'third' });
    await sleep(300);
    expect(await page.locator(REGION).textContent()).toBe('');
    // one asked for replaces the line at once, and what waited is gone
    await page.evaluate(() => { const w = window as Window & { __said?: string[] }; w.__said = []; window.Kiln.cinder.live().say('Long', { ms: 5000 }); });
    await sleep(200);
    await page.evaluate(() => { const c = window.Kiln.cinder.live(); c.say('Later', { ms: 900 }); c.say('Asked', { ms: 900, asked: true }); });
    await expect.poll(() => page.evaluate(() => (window as Window & { __said?: string[] }).__said!.join(',')), { timeout: 8000 }).toBe('Long,Asked,');
    await sleep(2200);
    expect(await page.evaluate(() => (window as Window & { __said?: string[] }).__said!.join(','))).toBe('Long,Asked,');
    // typing: nothing is said over it
    await page.evaluate(() => { const t = document.querySelector<HTMLTextAreaElement>('textarea')!; t.focus(); t.value = 'half a sentence'; window.Kiln.cinder.live().say('Over typing', { ms: 900 }); });
    await sleep(400);
    expect(await page.locator(REGION).textContent()).toBe('');
  });

  test('a hint counts when it is first shown, and its time begins then: said while Cinder is in the air, it is shown after the landing for its full time', async ({ page }) => {
    await room(page);
    await page.evaluate(() => {
      localStorage.removeItem('kiln-cinder-said');
      window.Kiln.cinder.live().hush();
      const w = window as Window & { __line?: { shown?: number; end?: number; modeAtShown?: string } }, region = document.querySelector('.k-cinder-says-region')!;
      w.__line = {};
      new MutationObserver(() => {
        const tag = region.querySelector('.k-cinder-says'), now = performance.now();
        if (tag?.getAttribute('data-shown') === '' && w.__line!.shown == null) { w.__line!.shown = now; w.__line!.modeAtShown = window.Kiln.cinder.live().state().mode; }
        if (tag && !tag.hasAttribute('data-cinder-says') && w.__line!.end == null) w.__line!.end = now;
      }).observe(region, { attributes: true, subtree: true, childList: true });
    });
    await page.evaluate(() => { void window.Kiln.cinder.live().work(document.getElementById('C')!, { mood: 'listening' }); });
    await page.waitForFunction(() => window.Kiln.cinder.live().state().mode === 'air');
    await say(page, 'Pick one, or write your own', { once: 'mid', ms: 1500 });
    expect(await saying(page).getAttribute('data-shown'), 'not shown in the air').toBe('no');
    expect(await page.evaluate(() => localStorage.getItem('kiln-cinder-said')), 'not counted while it cannot be seen').toBeNull();
    await still(page);
    await expect(saying(page)).toHaveAttribute('data-shown', '');
    expect(await page.evaluate(() => localStorage.getItem('kiln-cinder-said')), 'counted when it is shown').toContain('mid');
    await expect.poll(() => page.evaluate(() => (window as Window & { __line?: { end?: number } }).__line!.end != null), { timeout: 5000 }).toBe(true);
    const line = await page.evaluate(() => (window as Window & { __line?: { shown?: number; end?: number; modeAtShown?: string } }).__line!);
    expect(line.modeAtShown, 'first shown at rest').toBe('rest');
    expect(line.end! - line.shown!, 'for its full time, from when it was first shown').toBeGreaterThan(1400);
    expect(line.end! - line.shown!).toBeLessThan(1800);
    await say(page, 'Pick one, or write your own', { once: 'mid' });
    await sleep(300);
    expect(await page.locator(REGION).textContent(), 'said once ever').toBe('');
  });

  test('a line that waits more than 3 s to be shown is stale: dropped, never said, no hint used up; the line behind it starts with its own 3 s; a line said after is shown normally', async ({ page }) => {
    await room(page);
    await page.evaluate(() => { localStorage.removeItem('kiln-cinder-said'); window.Kiln.cinder.live().hush(); });
    const g = await grab(page);
    await glide(page, g.at, [g.at[0] + 140, g.at[1] - 80], 12, 12);
    await sleep(300);
    expect((await state(page)).mode).toBe('drag');
    await say(page, 'Longer than usual, still going', { once: 'late', ms: 1500 });
    await say(page, 'Behind it', { ms: 1500 });                      // waits behind the one that cannot be shown
    expect(await saying(page).getAttribute('data-shown'), 'not shown in a hand').toBe('no');
    await sleep(3400);                                                // still carried: the first line is 3 s old, and gone; the one behind it has had 0.4 s of its own
    expect(await page.evaluate(() => document.querySelector('.k-cinder-says-region')!.textContent), 'the stale line is gone; the next is the line now').toBe('Behind it');
    expect(await page.evaluate(() => localStorage.getItem('kiln-cinder-said')), 'its hint is not used up').toBeNull();
    expect(await saying(page).getAttribute('data-shown'), 'still in a hand').toBe('no');
    await page.mouse.up();
    await still(page);
    await expect(saying(page)).toHaveAttribute('data-shown', '');       // the line behind it, shown after the landing: it waited less than its own 3 s
    await expect(page.locator(REGION)).toHaveText('Behind it');
    await expect(page.locator(REGION)).toHaveText('', { timeout: 4000 });
    // and a line that was stale is never said afterwards, whenever Cinder rests
    await sleep(500);
    expect(await page.locator(REGION).textContent()).toBe('');
    await say(page, 'Pick one, or write your own', { once: 'late', ms: 1500 });
    await expect(page.locator(REGION)).toHaveText('Pick one, or write your own');
    await expect(saying(page)).toHaveAttribute('data-shown', '');
    expect(await page.evaluate(() => localStorage.getItem('kiln-cinder-said')), 'counted now that it is shown').toContain('late');
    await page.evaluate(() => window.Kiln.cinder.live().hush());
  });

  // The stale drop that comes through the tag's own check (Cinder rests after the line's 3 s, and the timer that drops it has not fired yet): the clock is put past the line's
  // age while Cinder is carried, so it is the first draw at rest that finds the line stale. The timer that was set for it must not outlive it.
  const pastThreeSeconds = (page: Page) => page.evaluate(() => { const real = Date.now.bind(Date); Date.now = () => real() + 4000; });
  const heardLines = (page: Page) => page.evaluate(() => {
    const w = window as Window & { __heard?: string[] }, region = document.querySelector('.k-cinder-says-region')!;
    w.__heard = [];
    new MutationObserver(() => { const tag = region.querySelector('[data-cinder-says][data-shown=""]'); if (tag && w.__heard![w.__heard!.length - 1] !== tag.textContent) w.__heard!.push(tag.textContent ?? ''); }).observe(region, { attributes: true, subtree: true, childList: true });
  });
  const heard = (page: Page) => page.evaluate(() => (window as Window & { __heard?: string[] }).__heard!);
  async function carried(page: Page) {
    const g = await grab(page);
    await glide(page, g.at, [g.at[0] + 140, g.at[1] - 80], 12, 12);
    await sleep(300);
    expect((await state(page)).mode).toBe('drag');
  }

  test('a stale line dropped by the first draw at rest leaves no timer behind: no error when its own timer is due, the line is never shown, and a line said after is shown for its full time', async ({ page }) => {
    const errors = consoleErrors(page);
    await room(page);
    await page.evaluate(() => { localStorage.removeItem('kiln-cinder-said'); window.Kiln.cinder.live().hush(); });
    await heardLines(page);
    await carried(page);
    await say(page, 'Longer than usual, still going', { once: 'late', ms: 1500 });
    const said = Date.now();
    await pastThreeSeconds(page);
    await page.mouse.up();
    await still(page);
    await sleep(Math.max(0, 3600 - (Date.now() - said)));                  // past the 3 s at which the line's own timer is due
    expect(await page.locator(REGION).textContent(), 'the stale line is gone').toBe('');
    expect(await heard(page), 'and was never shown').toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('kiln-cinder-said')), 'no hint used').toBeNull();
    expect(errors, 'no error when the dropped line\'s timer is due').toEqual([]);
    await say(page, 'Updated', { ms: 1500 });
    await expect(saying(page)).toHaveAttribute('data-shown', '');
    await sleep(1200);
    await expect(page.locator(REGION), 'shown for its full time, not cut by what was left behind').toHaveText('Updated');
    await expect(page.locator(REGION)).toHaveText('', { timeout: 3000 });
    expect(await heard(page)).toEqual(['Updated']);
    expect(errors).toEqual([]);
  });

  test('a stale line dropped by the first draw at rest does not cut the line that waited behind it when its own timer is due', async ({ page }) => {
    const errors = consoleErrors(page);
    await room(page);
    await page.evaluate(() => { localStorage.removeItem('kiln-cinder-said'); window.Kiln.cinder.live().hush(); });
    await heardLines(page);
    await carried(page);
    await say(page, 'Longer than usual, still going', { once: 'late', ms: 1500 });
    const said = Date.now();
    await say(page, 'Updated', { ms: 8000 });
    await pastThreeSeconds(page);
    await page.mouse.up();
    await still(page);
    await expect(saying(page)).toHaveAttribute('data-shown', '');
    await sleep(Math.max(0, 3800 - (Date.now() - said)));                  // past the 3 s at which the stale line's own timer was due
    await expect(page.locator(REGION), 'the line behind it is still being said').toHaveText('Updated');
    await expect(saying(page)).toHaveAttribute('data-shown', '');
    expect(await heard(page), 'only the line behind it was shown').toEqual(['Updated']);
    expect(await page.evaluate(() => localStorage.getItem('kiln-cinder-said')), 'the stale line used no hint').toBeNull();
    expect(errors).toEqual([]);
    await page.evaluate(() => window.Kiln.cinder.live().hush());
  });

  test('a line that is waiting when the layer hides is gone: it is not said when the layer shows again', async ({ page }) => {
    await room(page);
    await page.evaluate(() => { localStorage.removeItem('kiln-cinder-said'); window.Kiln.cinder.live().hush(); });
    const g = await grab(page);
    await glide(page, g.at, [g.at[0] + 140, g.at[1] - 80], 12, 12);
    await sleep(300);
    await say(page, 'Longer than usual, still going', { once: 'route', ms: 5000 });
    expect(await saying(page).getAttribute('data-shown'), 'waiting: Cinder is in a hand').toBe('no');
    await page.evaluate(() => { document.querySelector<HTMLElement>('.k-cinder-layer')!.hidden = true; });       // the page goes
    await expect(page.locator(SAYS), 'gone with the page').toHaveCount(0);
    await sleep(600);
    await page.evaluate(() => { document.querySelector<HTMLElement>('.k-cinder-layer')!.hidden = false; });      // the next page's Cinder
    await page.mouse.up();
    await still(page);
    await sleep(1500);
    expect(await page.locator(REGION).textContent(), 'a line about one page is not said on another').toBe('');
    expect(await page.evaluate(() => localStorage.getItem('kiln-cinder-said')), 'no hint used').toBeNull();
  });

  test('a line that comes while the tab is hidden is dropped, and a hint is not used up by it, nor by a waiting line that starts there', async ({ page }) => {
    await room(page);
    await page.evaluate(() => { localStorage.removeItem('kiln-cinder-said'); window.Kiln.cinder.live().hush(); });
    await visibility(page, true);
    await say(page, 'Pick one, or write your own', { once: 'hid', ms: 900 });
    await sleep(300);
    expect(await page.locator(REGION).textContent(), 'nothing said to a hidden tab').toBe('');
    expect(await page.evaluate(() => localStorage.getItem('kiln-cinder-said')), 'the hint is not used up').toBeNull();
    await visibility(page, false);
    // a line that waits, and whose turn comes while the tab is hidden
    await page.evaluate(() => { const c = window.Kiln.cinder.live(); c.say('First', { ms: 700 }); c.say('Second', { ms: 700, once: 'queued' }); });
    await expect(page.locator(REGION)).toHaveText('First');
    await visibility(page, true);
    await sleep(1800);
    expect(await page.locator(REGION).textContent(), 'the waiting line did not start in a hidden tab').toBe('');
    expect(await page.evaluate(() => localStorage.getItem('kiln-cinder-said')), 'its hint is not used up').toBeNull();
    await visibility(page, false);
    await say(page, 'Pick one, or write your own', { once: 'hid', ms: 5000 });
    await expect(page.locator(REGION)).toHaveText('Pick one, or write your own');
    expect(await page.evaluate(() => localStorage.getItem('kiln-cinder-said'))).toContain('hid');
    await page.evaluate(() => window.Kiln.cinder.live().hush());
  });

  test('a line the person asked for is said whatever is focused; nothing else is said over words in the composer', async ({ page }) => {
    await room(page);
    await page.evaluate(() => { window.Kiln.cinder.live().hush(); const t = document.querySelector<HTMLTextAreaElement>('textarea')!; t.focus(); t.value = 'half a sentence'; });
    await say(page, 'Over typing', { ms: 5000 });
    await sleep(300);
    expect(await page.locator(REGION).textContent(), 'nobody asked for it: not over typing').toBe('');
    await say(page, '62% covered, about 4 to go', { ms: 5000, asked: true });
    await expect(page.locator(REGION)).toHaveText('62% covered, about 4 to go');
    await expect(saying(page)).toHaveAttribute('data-shown', '');
    expect(await page.evaluate(() => document.activeElement?.tagName), 'the focus stayed in the composer').toBe('TEXTAREA');
    await page.evaluate(() => window.Kiln.cinder.live().hush());
  });

  test('a screen reader hears it: the region the runtime makes is one role="status", outside the layer, there before the first line, and its text is the line', async ({ page }) => {
    await room(page);
    const region = page.locator(REGION);
    await expect(region).toHaveCount(1);
    await expect(region).toHaveAttribute('role', 'status');
    expect(await region.textContent(), 'there before the first line, empty').toBe('');
    await say(page, 'New screen', { ms: 20_000 });
    await expect(region).toHaveText('New screen');
    await say(page, '2 new screens', { ms: 20_000, asked: true });
    await expect(region).toHaveText('2 new screens');
    await expect(region).toHaveCount(1);
    const where = await page.evaluate(() => {
      const r = document.querySelector('.k-cinder-says-region')!, t = document.querySelector('[data-cinder-says]')!, layer = document.querySelector('.k-cinder-layer')!;
      return { inLayer: layer.contains(r) || layer.contains(t), hidden: !!r.closest('[aria-hidden="true"]'), inRegion: r.contains(t), pointer: getComputedStyle(t).pointerEvents, position: getComputedStyle(t).position, z: +getComputedStyle(r).zIndex };
    });
    expect(where).toMatchObject({ inLayer: false, hidden: false, inRegion: true, pointer: 'none', position: 'fixed' });
    expect(where.z, 'above Cinder, under every popover').toBeGreaterThan(30);
    await page.evaluate(() => window.Kiln.cinder.live().hush());
    await expect(region).toHaveText('');
  });

  test('what it says stays in its box: the longest fixed line is one line, and a note of 48 characters takes two and never spills out', async ({ page }) => {
    await room(page);
    const box = (text: string) => page.evaluate((t) => {
      const c = window.Kiln.cinder.live(); c.hush(); c.say(t, { ms: 20_000, asked: true });
      const e = document.querySelector<HTMLElement>('[data-cinder-says]')!;
      return { w: e.offsetWidth, h: e.offsetHeight, spill: e.scrollWidth - e.clientWidth };
    }, text);
    const one = await box('Longer than usual, still going');
    expect([one.h, one.spill], 'one line, inside its box').toEqual([24, 0]);
    const note = await box('They will get a message when it is sent now');
    expect(note.h, 'two lines').toBe(40);
    expect(note.w).toBeLessThanOrEqual(240);
    expect(note.spill).toBe(0);
    await page.evaluate(() => window.Kiln.cinder.live().hush());
  });

  test('it comes in over 180 ms with a little scale from the side Cinder is on; with reduced motion it appears with no scale', async ({ page }) => {
    await room(page);
    const keys = () => page.evaluate(() => {
      const c = window.Kiln.cinder.live();
      c.hush(); c.say('Updated', { ms: 20_000 });
      const tag = document.querySelector<HTMLElement>('[data-cinder-says]')!;
      return tag.getAnimations().flatMap((a) => (a.effect as KeyframeEffect).getKeyframes().map((k) => ({ props: Object.keys(k).filter((p) => !['offset', 'easing', 'composite', 'computedOffset'].includes(p)), ms: +(a.effect!.getTiming().duration as number) })));
    });
    const normal = await keys();
    expect(normal.length, 'it comes in by an animation').toBeGreaterThan(0);
    expect(normal.some((k) => k.props.includes('scale')), 'with a little scale').toBe(true);
    expect(normal.every((k) => k.ms === 180), 'over 180 ms').toBe(true);
    await sleep(400);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const calm = await keys();
    expect(calm.length, 'it still fades in').toBeGreaterThan(0);
    expect(calm.some((k) => k.props.includes('scale') || k.props.includes('transform')), 'with no scale').toBe(false);
    for (let i = 0; i < 12; i++) { expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-cinder-says]')!).scale), 'no scale in any frame').toBe('none'); await sleep(20); }
    await page.evaluate(() => window.Kiln.cinder.live().hush());
  });
});
