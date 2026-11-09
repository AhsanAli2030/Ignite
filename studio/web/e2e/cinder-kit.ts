import type { Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * What the Cinder specs share: an arena (perches in a clear room), a per-frame recorder of the live Cinder, and the pointer.
 * Everything Cinder is measured with is read from the page: where it is DRAWN (the transform of its body, whole pixels), never from the runtime's
 * own idea of where it is.
 */
export const OUT = path.join(import.meta.dirname, 'out');
export const SCALE = 2;                                   // Kiln's live Cinder is drawn at 2x: the middle of its bottom edge is (16, 23) sprite pixels in
export const ANCHOR: [number, number] = [16 * SCALE, 23 * SCALE];

export type Frame = {
  t: number; x: number; y: number;                         // where its base sits, drawn (px)
  o: number;                                               // the opacity of Cinder as a whole
  mode: string; pose: string; mood: string; shown: boolean; look: [number, number];
  so: number; sx: number; sy: number; ssx: number;         // its shadow: opacity, position, scale
  svg: string;                                             // the sprite as drawn this frame
  pt: number | null; pl: number | null; pw: number | null; // its perch's top edge, left and width, read in the same frame (null: none)
  ink: number | null; clipTop: number | null;              // the top of its highest drawn pixel, and the top inset of the clip on its layer (null: no clip)
  clipped: boolean;                                        // the layer has a clip and the whole body is outside it: Cinder is not seen
};
/** A marker in the frame log: the tab went `hidden` or `visible`, between frame `at - 1` and frame `at` (frames are classified by where they sit, never by their time stamps). */
export type Mark = { type: 'hidden' | 'visible'; at: number };
export type Recording = { frames: Frame[]; layout: string[]; long: number[]; marks: Mark[] };
type Rec = { on: boolean; f: Frame[]; layout: Set<string>; long: number[]; marks: Mark[]; stop?: () => void };
type W = Window & { __rec?: Rec; __afterFrame?: ((t: number) => void) | null };
/**
 * Read a frame once everything that draws in it has run. The recorders do not use a timer after the frame (which a loaded machine runs late, after the next frame has been drawn:
 * two samples of one drawn state, and a double step beside them). They patch `requestAnimationFrame` so that after each callback of a frame (ours, Cinder's, the page's) a microtask reads
 * the page and keeps that frame's row (the last reading of a frame is the one that has seen every callback). The time stamp of a row is the frame's own, so a step between two rows
 * is exactly the time between those two frames.
 */
const AFTER_FRAME = `(() => {
  const w = window;
  if (w.__afterPatched) return;
  w.__afterPatched = true;
  const orig = w.requestAnimationFrame.bind(w);
  w.requestAnimationFrame = (cb) => orig((t) => { try { cb(t); } finally { const f = w.__afterFrame; if (f) queueMicrotask(() => f(t)); } });
})();`;


/** Records from the first frame of the next page load (a mount is recorded, not just what follows it). Call before `goto`; stop with `stopRecording`. */
export async function recordFromLoad(page: Page) {
  await page.addInitScript(AFTER_FRAME);
  await page.addInitScript((anchor) => {
    const w = window as W;
    const rec: Rec = { on: true, f: [], layout: new Set(), long: [], marks: [] };
    w.__rec = rec;
    rec.stop = () => { rec.on = false; w.__afterFrame = null; };
    const sample = (now: number) => {
      const body = document.querySelector<HTMLElement>('.k-cinder-live__body'), wrap = document.querySelector<HTMLElement>('.k-cinder-live'), sh = document.querySelector<HTMLElement>('.k-cinder-live__shadow'), svg = document.querySelector('.k-cinder-live__body svg');
      if (!body || !wrap || !sh || !svg || !window.Kiln) return;
      const at = (el: HTMLElement) => { const t = getComputedStyle(el).transform; if (!t || t === 'none') return [0, 0, 1]; const m = new DOMMatrix(t); return [m.m41, m.m42, m.a]; };
      const s = window.Kiln.cinder.live().state(), [bx, by] = at(body), [sx, sy, ssx] = at(sh), pr = s.perch?.isConnected ? s.perch.getBoundingClientRect() : null;
      const row = { ink: null, clipTop: null, clipped: false, pt: pr ? pr.top : null, pl: pr ? pr.left : null, pw: pr ? pr.width : null, t: now, x: bx + anchor[0], y: by + anchor[1], o: wrap.closest<HTMLElement>('.k-cinder-layer')!.hidden ? 0 : +getComputedStyle(wrap).opacity, mode: s.mode, pose: s.pose, mood: s.mood, shown: s.shown, look: s.look, so: +getComputedStyle(sh).opacity, sx, sy, ssx, svg: svg.innerHTML };
      const last = rec.f[rec.f.length - 1];
      if (last && last.t === now) rec.f[rec.f.length - 1] = row; else rec.f.push(row);
    };
    w.__afterFrame = (t) => { if (rec.on) sample(t); };
    const frame = () => { if (rec.on) requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  }, ANCHOR);
}

/** Starts recording every animation frame of the live Cinder (and long tasks) until `stopRecording`. */
export async function record(page: Page) {
  await page.evaluate(AFTER_FRAME);
  await page.evaluate((anchor) => {
    const w = window as W;
    w.__rec?.stop?.();
    const rec: Rec = { on: true, f: [], layout: new Set(), long: [], marks: [] };
    w.__rec = rec;
    // the visibility event goes into the same log: a frame sampled after it (whatever its rAF time stamp) shows what came after it
    const onVis = () => { if (rec.on) rec.marks.push({ type: document.hidden ? 'hidden' : 'visible', at: rec.f.length }); };
    document.addEventListener('visibilitychange', onVis);
    const q = (s: string) => document.querySelector<HTMLElement>(s);
    const at = (el: HTMLElement) => { const t = getComputedStyle(el).transform; if (!t || t === 'none') return [0, 0, 1]; const m = new DOMMatrix(t); return [m.m41, m.m42, m.a]; };
    const LAYOUT = ['.k-cinder-layer', '.k-cinder-live', '.k-cinder-live__shadow', '.k-cinder-live__body'];
    let po: PerformanceObserver | null = null;
    try { po = new PerformanceObserver((l) => l.getEntries().forEach((e) => rec.long.push(e.duration))); po.observe({ type: 'longtask' }); } catch { /* not everywhere */ }
    rec.stop = () => { rec.on = false; w.__afterFrame = null; po?.disconnect(); document.removeEventListener('visibilitychange', onVis); };
    // read after each callback of a frame (Cinder's own among them), the last reading of the frame is kept: a frame is read as it was drawn, never a frame late (see AFTER_FRAME)
    const frame = () => { if (rec.on) requestAnimationFrame(frame); };
    const sample = (now: number) => {
      if (!rec.on) return;
      const body = q('.k-cinder-live__body'), wrap = q('.k-cinder-live'), sh = q('.k-cinder-live__shadow'), svg = q('.k-cinder-live__body svg');
      if (body && wrap && sh && svg) {
        const s = window.Kiln.cinder.live().state(), [bx, by] = at(body), [sx, sy, ssx] = at(sh), pr = s.perch?.isConnected ? s.perch.getBoundingClientRect() : null;
        let ink = Infinity;
        for (const r of svg.querySelectorAll('rect')) ink = Math.min(ink, r.getBoundingClientRect().top);
        const m = /inset\(([\d.]+)px/.exec(getComputedStyle(wrap).clipPath), mm = /inset\(([\d.]+)px ([\d.]+)px ([\d.]+)px ([\d.]+)px\)/.exec(getComputedStyle(wrap).clipPath);
        let clipped = false;
        if (mm) { const bb = body.getBoundingClientRect(), [ct, cr, cb, cl] = mm.slice(1).map(Number); clipped = bb.right <= cl || bb.left >= innerWidth - cr || bb.bottom <= ct || bb.top >= innerHeight - cb; }
        const row: Frame = { ink: ink === Infinity ? null : ink, clipTop: m ? +m[1] : null, clipped, pt: pr ? pr.top : null, pl: pr ? pr.left : null, pw: pr ? pr.width : null, t: now, x: bx + anchor[0], y: by + anchor[1], o: wrap.closest<HTMLElement>('.k-cinder-layer')!.hidden ? 0 : +getComputedStyle(wrap).opacity, mode: s.mode, pose: s.pose, mood: s.mood, shown: s.shown, look: s.look, so: +getComputedStyle(sh).opacity, sx, sy, ssx, svg: svg.innerHTML };
        rec.layout.add(LAYOUT.map((k) => { const el = q(k)!, cs = getComputedStyle(el); return [cs.width, cs.height, cs.left, cs.top, cs.right, cs.bottom, cs.margin, cs.padding].join(','); }).join('|'));
        const last = rec.f[rec.f.length - 1];
        if (last && last.t === now) rec.f[rec.f.length - 1] = row; else rec.f.push(row);
      }
    };
    w.__afterFrame = (t) => sample(t);
    requestAnimationFrame(frame);
  }, ANCHOR);
}
export async function stopRecording(page: Page): Promise<Recording> {
  return page.evaluate(() => { const w = window as W; const r = w.__rec!; r.stop?.(); return { frames: r.f, layout: [...r.layout], long: r.long, marks: r.marks }; });
}

/** The room: a stage over the page (so only what is set up here is seen), and perches in it. `fixed` positions are viewport pixels. */
export type Perch = { id: string; left: number; top: number; width: number; where?: string };
export async function arena(page: Page, perches: Perch[], opts: { sit?: string; mood?: string; home?: string } = {}) {
  await page.evaluate(([list, o]) => {
    document.getElementById('arena')?.remove();
    const stage = document.createElement('div');
    stage.id = 'arena';
    stage.style.cssText = 'position:fixed;inset:0;z-index:20;background:#18181b;overflow:hidden';
    for (const p of list) {
      const d = document.createElement('div');
      d.id = p.id; d.setAttribute('data-cinder-perch', p.where ?? 'center');
      d.style.cssText = `position:absolute;left:${p.left}px;top:${p.top}px;width:${p.width}px;height:40px;background:#34343b;border-radius:6px`;
      stage.appendChild(d);
    }
    document.body.appendChild(stage);
    const c = window.Kiln.cinder.live();
    c.dozeAfter = 600_000;
    if (o.home) c.homeSelector = o.home;
    if (o.sit) c.sit(document.getElementById(o.sit)!);
    c.mood((o.mood ?? 'listening') as CinderMood);       // listening: no idle fidgets to come between a test and what it measures
  }, [perches, opts] as const);
  await page.waitForFunction(() => { const s = window.Kiln.cinder.live().state(); return s.shown && s.mode === 'rest'; });
  await page.waitForTimeout(500);
}

/** Where Cinder's base is drawn now: the transform of its body, read from the page. */
export const drawn = (page: Page) => page.evaluate((anchor) => {
  const t = getComputedStyle(document.querySelector('.k-cinder-live__body')!).transform, m = t && t !== 'none' ? new DOMMatrix(t) : new DOMMatrix();
  return { x: m.m41 + anchor[0], y: m.m42 + anchor[1] };
}, ANCHOR);
export const state = (page: Page) => page.evaluate(() => {
  const s = window.Kiln.cinder.live().state();
  return { x: s.x, y: s.y, mode: s.mode, pose: s.pose, mood: s.mood, look: s.look, shown: s.shown, busy: s.busy, hover: s.hover, pressed: s.pressed, perch: (s.perch as HTMLElement | null)?.id || (s.perch as HTMLElement | null)?.className || null, work: !!s.work };
});
/** Picks Cinder up where the hand lands: `fx`, `fy` across and down its body. Returns the grab: where the pointer is, and where Cinder's base is from there. */
export async function grab(page: Page, fx = 0.3, fy = 0.7) {
  const hb = await hitBox(page), at: [number, number] = [hb.x + hb.w * fx, hb.y + hb.h * fy];
  await page.mouse.move(at[0], at[1]);
  await sleep(80);
  await page.mouse.down();
  return { at, ox: hb.cx - at[0], oy: hb.y + hb.h - at[1] };
}
/** Waits until Cinder is resting and idle (a hop, a landing, a shake are over). */
export const still = (page: Page, timeout = 10_000) => page.waitForFunction(() => { const s = window.Kiln.cinder.live().state(); return s.mode === 'rest' && !s.busy; }, undefined, { timeout });
/** Cinder's body (the part that takes the pointer), in the middle of the page's coordinates. */
export const hitBox = (page: Page) => page.evaluate(() => { const r = document.querySelector('.k-cinder-live__hit')!.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });

/** Cinder has been resting and idle for `quiet` ms running: the app's own reactions and trips (a startle, a nod, a hop to its work) are over. */
export const quiet = async (page: Page, ms = 1300, timeout = 25_000) => {
  await page.evaluate(() => { delete (window as Window & { __q?: number }).__q; });      // from now: not from an earlier call
  await page.waitForFunction(([want]) => {
    const w = window as Window & { __q?: number };
    const s = window.Kiln.cinder.live().state(), now = performance.now();
    if (s.mode !== 'rest' || s.busy) { w.__q = now; return false; }
    if (w.__q == null) w.__q = now;
    return now - w.__q >= want;
  }, [ms], { timeout, polling: 100 });
};

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The pointer moves the way a hand does: a point every ~`every` ms along the path. Returns where it ended. */
export async function glide(page: Page, from: [number, number], to: [number, number], steps: number, every = 14): Promise<[number, number]> {
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps);
    if (every) await sleep(every);
  }
  return to;
}
/** Logs every pointer move in the page, with the time the browser stamped it: the velocity of the hand, measured apart from Cinder's idea of it. */
export async function logPointer(page: Page) {
  await page.evaluate(() => {
    const w = window as Window & { __pm?: { t: number; x: number; y: number }[] };
    w.__pm = [];
    document.addEventListener('pointermove', (e) => w.__pm!.push({ t: e.timeStamp, x: e.clientX, y: e.clientY }), { capture: true, passive: true });
  });
}
/** The hand's velocity (px/s) over the last 100 ms of moves before `before` (a performance.now() time in the page, default now). */
export const handSpeed = (page: Page) => page.evaluate(() => {
  const pm = (window as Window & { __pm?: { t: number; x: number; y: number }[] }).__pm ?? [];
  const end = pm[pm.length - 1];
  if (!end) return [0, 0] as [number, number];
  const from = pm.find((p) => end.t - p.t <= 100) ?? end, dt = end.t - from.t;
  return (dt > 0 ? [(end.x - from.x) / dt * 1000, (end.y - from.y) / dt * 1000] : [0, 0]) as [number, number];
});

/** Frames between two moments, or from a predicate on. */
export const between = (fs: Frame[], from: (f: Frame) => boolean, to: (f: Frame) => boolean = () => false) => {
  const a = fs.findIndex(from);
  if (a < 0) return [] as Frame[];
  const rest = fs.slice(a), b = rest.findIndex((f, i) => i > 0 && to(f));
  return b < 0 ? rest : rest.slice(0, b + 1);
};
export const air = (f: Frame) => f.mode === 'air';
/** Per-frame steps of a series. */
export const steps = (ns: number[]) => ns.slice(1).map((n, i) => n - ns[i]);
/** A least-squares quadratic through (t ms, v px): its curvature `a` (px/s², the second derivative) and the largest |residual|. A parabola leaves < 2.5 px (whole-pixel positions). */
export function quadraticFit(ms: number[], vs: number[]) {
  const ts = ms.map((t) => (t - ms[0]) / 1000);      // seconds from the first sample: the powers stay small
  const S = (k: number) => ts.reduce((a, t) => a + t ** k, 0), R = (k: number) => ts.reduce((a, t, i) => a + t ** k * vs[i], 0);
  const det = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const A = [[S(0), S(1), S(2)], [S(1), S(2), S(3)], [S(2), S(3), S(4)]], r = [R(0), R(1), R(2)], d = det(A);
  const col = (c: number) => det(A.map((row, i) => row.map((v, j) => (j === c ? r[i] : v)))) / d;
  const [c0, c1, c2] = [col(0), col(1), col(2)];
  return { a: 2 * c2, resid: Math.max(...ts.map((t, i) => Math.abs(vs[i] - (c0 + c1 * t + c2 * t * t)))) };
}

/**
 * The recording read once per frame, with the frames the page read twice taken out. A frame is sampled in a timer after its animation frame; when the machine is loaded the timer can run
 * after the next frame has been drawn, and two samples then show the same drawn state (a step of 0) with one showing a double step beside it. That is the reader's lag, not motion:
 * of a run of identical samples (same place, pose, mode and opacity) only the last is kept, whose time stamp is when the state was drawn. Every check of steps and speeds (`spikes`,
 * `jerks`, the per-frame steps in the specs) is made on frames passed through this; a stall the runtime really made is then still a long gap between two states, and it shows.
 */
export const settled = (fs: Frame[]) => fs.filter((f, i) => { const n = fs[i + 1]; return !(n && n.x === f.x && n.y === f.y && n.pose === f.pose && n.mode === f.mode && n.o === f.o && n.pt === f.pt && n.pl === f.pl); });

/** The factor that turns the step between two frames into px per 1/60 s: 1 for a normal frame, 1/2 for one the page dropped. */
export const perFrame = (a: Frame, b: Frame) => 16.7 / Math.max(16.7, b.t - a.t);
/**
 * The frame-by-frame bar: every step of the drawn body against its neighbours. A step may be no more than `ratio` times the larger of the steps either side of it
 * (and never less than `floor` px of room): a catch-up jump after a stall, a reversal, a pop. Pairs of frames where it cannot be seen (opacity under .05) are skipped.
 * Returns what broke, as text.
 */
export function spikes(fs: Frame[], opts: { ratio?: number; floor?: number } = {}) {
  const ratio = opts.ratio ?? 1.5, floor = opts.floor ?? 4, bad: string[] = [];
  // a step is read per 1/60 s: a frame the page dropped under load (a gap of 33 ms) doubles it with no change of speed; a stall then a jump still shows (the jump has no gap)
  const step = (i: number) => (i >= 1 && i < fs.length && fs[i].o >= 0.05 && fs[i - 1].o >= 0.05 ? Math.hypot(fs[i].x - fs[i - 1].x, fs[i].y - fs[i - 1].y) * perFrame(fs[i - 1], fs[i]) : null);
  const mid = (i: number) => (fs[i].t + fs[i - 1].t) / 2;
  for (let i = 1; i < fs.length; i++) {
    const s = step(i);
    const near = [i - 1, i + 1].filter((j) => step(j) != null);
    if (s == null || !near.length) continue;
    // A step beside a gap is a speed at another time: what a neighbour read is its mean speed over its own gap, and a body that gravity and the hop's own turn change by up to
    // 0.012 px/ms each ms (the budget the runtime keeps) is faster or slower by that over the extra time between the two readings. Even frames add nothing.
    const extra = Math.max(...near.map((j) => Math.max(0, Math.abs(mid(i) - mid(j)) - 16.7))) * 0.012 * 16.7;
    if (s > Math.max(ratio * Math.max(...near.map((j) => step(j)!)), floor) + extra) bad.push(`step ${i} (${Math.round(fs[i].t - fs[0].t)} ms): ${s.toFixed(1)} px against ${near.map((j) => step(j)!.toFixed(1)).join(' and ')}`);
  }
  return bad;
}
/**
 * The change of the (dx, dy) velocity from one air frame to the next, as a vector: a lunge, a brake, a kink and a one-frame stop show here, though every step
 * is within 1.5x of its neighbour (and `spikes` passes). Bounded by `floor` px a frame a frame, or `ratio` of the faster of the two speeds. Only runs of three air frames count
 * (a landing, a pick-up and a push-off from rest are meant to stop or start a step). Read from the frames' own times, so a frame the page dropped does not read as a kink.
 */
export function jerks(fs: Frame[], opts: { floor?: number; ratio?: number } = {}) {
  const floor = opts.floor ?? 8, ratio = opts.ratio ?? 0.5, bad: string[] = [], F = 16.7;
  for (let i = 2; i < fs.length; i++) {
    if (fs[i].mode !== 'air' || fs[i - 1].mode !== 'air' || fs[i - 2].mode !== 'air' || fs[i].o < 0.05) continue;
    // The change of velocity over the time it took, not over "a frame": frames the page drops under load are uneven, and a step per 1/60 s only means a speed when the
    // frames are even. v is px per ms between neighbouring frames; the acceleration is read at the middle of the two gaps and given back as px a frame a frame.
    const da = Math.max(1, fs[i - 1].t - fs[i - 2].t), db = Math.max(1, fs[i].t - fs[i - 1].t);
    const va = [(fs[i - 1].x - fs[i - 2].x) / da, (fs[i - 1].y - fs[i - 2].y) / da], vb = [(fs[i].x - fs[i - 1].x) / db, (fs[i].y - fs[i - 1].y) / db];
    const j = Math.hypot(vb[0] - va[0], vb[1] - va[1]) / ((da + db) / 2) * F * F, sp = Math.max(Math.hypot(va[0], va[1]), Math.hypot(vb[0], vb[1])) * F;
    if (j > Math.max(floor, ratio * sp)) bad.push(`frame ${i} (${Math.round(fs[i].t - fs[0].t)} ms): the speed went (${va.map((v) => (v * F).toFixed(1))}) to (${vb.map((v) => (v * F).toFixed(1))}) px a frame, an acceleration of ${j.toFixed(1)} px a frame a frame`);
  }
  return bad;
}
/**
 * Where the drawn path crosses itself (a loop, a lasso): every pair of non-neighbouring steps of the polyline through the frames that properly intersect
 * (touching is not crossing; frames standing still are one point). Returns what crossed, as text.
 */
export function crossings(fs: Frame[]) {
  const pts: [number, number][] = [];
  for (const f of fs) { const q = pts[pts.length - 1]; if (!q || q[0] !== f.x || q[1] !== f.y) pts.push([f.x, f.y]); }
  const turn = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const cross = (a: number[], b: number[], c: number[], d: number[]) => turn(c, d, a) * turn(c, d, b) < 0 && turn(a, b, c) * turn(a, b, d) < 0;
  const bad: string[] = [];
  for (let i = 0; i < pts.length - 1; i++) for (let j = i + 2; j < pts.length - 1; j++) if (cross(pts[i], pts[i + 1], pts[j], pts[j + 1])) bad.push(`step ${i} (${pts[i]} to ${pts[i + 1]}) crosses step ${j} (${pts[j]} to ${pts[j + 1]})`);
  return bad;
}
/** A mid-air stall: a step (px per 1/60 s) under `ratio` of the smaller of its two neighbours, all of them in the air (a landing and a take-off are meant to stop and start). */
export function stalls(fs: Frame[], ratio = 0.5) {
  const step = (i: number) => Math.hypot(fs[i].x - fs[i - 1].x, fs[i].y - fs[i - 1].y) * perFrame(fs[i - 1], fs[i]), bad: string[] = [];
  for (let i = 2; i < fs.length - 1; i++) {
    if (![i - 2, i - 1, i, i + 1].every((k) => fs[k].mode === 'air' && fs[k].o >= 0.05)) continue;
    const s = step(i), n = Math.min(step(i - 1), step(i + 1));
    if (n > 2 && s < ratio * n) bad.push(`step ${i} (${Math.round(fs[i].t - fs[0].t)} ms): ${s.toFixed(1)} px between ${step(i - 1).toFixed(1)} and ${step(i + 1).toFixed(1)}`);
  }
  return bad;
}
/** Every air frame whose vertical step turns from down to up after the body has been falling (a second jump). `from`: the index to start looking from. */
export function risesAfterFalling(fs: Frame[], from = 0) {
  let fell = false; const bad: number[] = [];
  for (let i = Math.max(1, from); i < fs.length; i++) {
    if (fs[i].mode !== 'air' || fs[i - 1].mode !== 'air') continue;
    const dy = fs[i].y - fs[i - 1].y;
    if (dy > 2) fell = true;
    else if (fell && dy < -1) bad.push(i);
  }
  return bad;
}

/**
 * A hand that is exactly as fast as the test says: PointerEvents dispatched on Cinder's body, one per animation frame, so the speed is (step / one frame)
 * to the pixel and the browser stamps every event itself. `type` 'touch' makes them touch pointers. Presses at the middle of the body, moves
 * one step per frame, then lets go in the same frame as the last move (unless `release` is false).
 */
export async function hand(page: Page, path: [number, number][], opts: { type?: 'mouse' | 'touch'; release?: boolean; from?: [number, number] } = {}) {
  return page.evaluate(([steps, o]) => new Promise<{ press: [number, number]; at: [number, number] }>((resolve) => {
    const hit = document.querySelector('.k-cinder-live__hit')!, r = hit.getBoundingClientRect();
    const press: [number, number] = o.from ?? [r.left + r.width / 2, r.top + r.height / 2];
    let at: [number, number] = [press[0], press[1]], i = 0;
    const fire = (type: string, x: number, y: number) => hit.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 7, pointerType: o.type ?? 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
    fire('pointerdown', at[0], at[1]);
    const frame = () => {
      if (i >= steps.length) { if (o.release !== false) fire('pointerup', at[0], at[1]); resolve({ press, at }); return; }
      at = [at[0] + steps[i][0], at[1] + steps[i][1]]; i++;
      fire('pointermove', at[0], at[1]);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }), [path, opts] as const);
}
/** A finger on a phone: real touch events through the browser (CDP), which become touch pointers with implicit capture. */
export async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x!, y: y!, id: 1 }] });
  return { down: (x: number, y: number) => send('touchStart', x, y), move: (x: number, y: number) => send('touchMove', x, y), up: () => send('touchEnd'), close: () => cdp.detach() };
}

/** A frame strip: the sampled frames of one move as the sprite was drawn, in a row, with where and when under each. Written to out/<name>.png. */
export async function strip(page: Page, name: string, frames: Frame[], opts: { every?: number; max?: number; note?: (f: Frame, i: number) => string } = {}) {
  const every = opts.every ?? Math.max(1, Math.ceil(frames.length / (opts.max ?? 14)));
  const picks = frames.filter((_, i) => i % every === 0 || i === frames.length - 1);
  const t0 = frames[0]?.t ?? 0;
  const cells = picks.map((f, i) => {
    const note = opts.note ? opts.note(f, i) : `${Math.round(f.t - t0)}ms ${f.mode} ${f.pose}\n${Math.round(f.x)},${Math.round(f.y)}  o${f.o.toFixed(2)}`;
    return `<figure><div class="cell"><svg width="64" height="52" viewBox="0 0 32 26" shape-rendering="crispEdges" style="opacity:${Math.max(0.15, f.o)}">${f.svg}</svg></div><figcaption>${note.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</figcaption></figure>`;
  }).join('');
  const html = `<!doctype html><meta charset=utf-8><body style="margin:0;background:#101012;color:#b7b7bd;font:11px/14px ui-monospace,monospace"><div style="display:flex;flex-wrap:wrap;gap:6px;padding:10px;width:${Math.min(picks.length, 7) * 112 + 20}px">${cells}</div><style>figure{margin:0;width:106px}.cell{background:#1d1d21;height:60px;display:flex;align-items:center;justify-content:center;border-radius:4px}figcaption{padding-top:3px;white-space:normal}</style>`;
  const ctx = await page.context().browser()!.newContext({ viewport: { width: 800, height: 400 }, deviceScaleFactor: 2 });
  try {
    const p = await ctx.newPage();
    await p.setContent(html);
    mkdirSync(OUT, { recursive: true });
    await p.locator('body > div').screenshot({ path: path.join(OUT, `${name}.png`) });
  } finally { await ctx.close(); }
}
/** A path strip: the page as it was, with every sampled position of the body laid over it. out/<name>.png. */
export async function trail(page: Page, name: string, frames: Frame[], clip?: { x: number; y: number; width: number; height: number }) {
  mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${name}.png`);
  const dots = frames.filter((f) => f.o > 0.05).map((f, i, all) => `<circle cx="${f.x}" cy="${f.y}" r="${i === 0 || i === all.length - 1 ? 5 : 2.5}" fill="${f.mode === 'air' ? '#ff8a1f' : f.mode === 'drag' ? '#5ab0ff' : '#ffe2a0'}" opacity="${0.35 + 0.65 * i / all.length}"/>`).join('');
  await page.evaluate((svg) => {
    document.getElementById('trail')?.remove();
    const d = document.createElement('div');
    d.id = 'trail'; d.style.cssText = 'position:fixed;inset:0;z-index:29;pointer-events:none';
    d.innerHTML = `<svg width="100%" height="100%">${svg}</svg>`;
    document.body.appendChild(d);
  }, dots);
  await page.screenshot({ path: file, clip });
  await page.evaluate(() => document.getElementById('trail')?.remove());
  return file;
}
export function writeJson(name: string, data: unknown) { mkdirSync(OUT, { recursive: true }); writeFileSync(path.join(OUT, name), JSON.stringify(data)); }

