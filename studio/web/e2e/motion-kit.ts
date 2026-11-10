import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { AFTER_FRAME, type AfterFrames } from './after-frame';

/**
 * What tests/motion.spec.ts measures motion with. Everything is read from the page, frame by frame, as it was drawn: the computed opacity,
 * transform, filter and translate of the elements named, their boxes, the Web Animations running on them (what property, how long, which
 * curve), and the long tasks of the main thread. Nothing is read from what the code intends.
 */
export const OUT = path.join(import.meta.dirname, 'out');

export type Look = {
  o: number;                       // computed opacity (a region the crossfade veils, such as the map: 1 less its veil)
  tx: number; ty: number;          // the transform's translation (px)
  sx: number; sy: number;          // its scale
  blur: number;                    // the filter's blur radius (px)
  slide: number;                   // the `translate` property's Y (px)
  x: number; y: number; w: number; h: number;   // the drawn box
  visible: boolean;                // visibility is not hidden
  color: string;                   // the computed colour of the text
  edge: string;                    // the computed colour of the border
  origin: string;                  // transform-origin
};
/** One animation frame: its time (ms from the first), and how each target looked in it (null: it was not in the page). */
export type Frame = { t: number; at: Record<string, Look | null> };
/** One Web Animation (a CSS transition or animation, or element.animate) seen on a target. */
export type Anim = { kind: 'transition' | 'animation' | 'waapi'; props: string[]; duration: number; delay: number; easing: string };
/** A long task of the main thread: when it began (ms from the first frame's clock) and how long it held the thread. */
export type Long = { at: number; d: number };
/** `marks`: when (ms from the first frame's clock) a script said "now" while recording (`mark`). */
export type Recording = { frames: Frame[]; long: Long[]; anims: Record<string, Anim[]>; marks: Record<string, number> };
type Rec = { on: boolean; t0: number; f: Frame[]; long: Long[]; anims: Record<string, Anim[]>; seen: Set<string>; marks: Record<string, number>; stop?: () => void };
type W = Window & AfterFrames & { __motion?: Rec };

/**
 * Starts recording every animation frame (read in a microtask after each callback of the frame, the last reading kept, so a spring that writes its
 * style in a frame is read as drawn and never a frame late: see `after-frame.ts`) of the elements `targets` names (name -> selector; the first match;
 * `sel::after` reads a pseudo-element), until `stopRecording`.
 */
export async function record(page: Page, targets: Record<string, string>) {
  await page.evaluate(AFTER_FRAME);
  await page.evaluate((targets) => {
    const w = window as W;
    w.__motion?.stop?.();
    const t0 = performance.now();
    const rec: Rec = { on: true, t0, f: [], long: [], anims: {}, seen: new Set(), marks: {} };
    w.__motion = rec;
    let po: PerformanceObserver | null = null;
    try { po = new PerformanceObserver((l) => l.getEntries().forEach((e) => rec.long.push({ at: e.startTime - t0, d: e.duration }))); po.observe({ type: 'longtask' }); } catch { /* not everywhere */ }
    const hook = (now: number) => { if (rec.on) sample(now); };
    rec.stop = () => { rec.on = false; w.__afterFrames?.delete(hook); po?.disconnect(); };
    const names = Object.keys(targets);
    const look = (el: Element, pseudo: string | null): Look => {
      const cs = getComputedStyle(el, pseudo), r = el.getBoundingClientRect(), m = cs.transform && cs.transform !== 'none' ? new DOMMatrix(cs.transform) : new DOMMatrix();
      const b = /blur\(([\d.]+)px\)/.exec(cs.filter), tr = cs.translate === 'none' ? 0 : parseFloat(cs.translate.split(' ')[1] ?? '0') || 0;
      return { o: +cs.opacity * (pseudo ? 1 : (window as W).__veil!(el)), tx: m.e, ty: m.f, sx: m.a, sy: m.d, blur: b ? +b[1] : 0, slide: tr, x: r.left, y: r.top, w: r.width, h: r.height, visible: cs.visibility !== 'hidden', color: cs.color, edge: cs.borderTopColor, origin: cs.transformOrigin };
    };
    const note = (a: Animation, el: Element, name: string, pseudo: string | null) => {
      const eff = a.effect as KeyframeEffect | null;
      if (!eff) return;
      const target = eff.target;
      if (!target) return;
      if (target !== el || (eff.pseudoElement ?? null) !== pseudo) return;   // the target's own animations (or its pseudo-element's, when that is what was asked for), not its descendants'
      const t = eff.getComputedTiming();
      const props = a instanceof CSSTransition ? [a.transitionProperty] : [...new Set(eff.getKeyframes().flatMap((k) => Object.keys(k).filter((p) => !['offset', 'easing', 'composite', 'computedOffset'].includes(p))))];
      const kind = a instanceof CSSTransition ? 'transition' : a instanceof CSSAnimation ? 'animation' : 'waapi';
      const key = `${name}|${kind}|${props.join(',')}|${t.duration}|${t.delay}|${eff.getTiming().easing}`;
      if (rec.seen.has(key)) return;
      rec.seen.add(key);
      (rec.anims[name] ??= []).push({ kind, props, duration: +(t.duration ?? 0), delay: +(t.delay ?? 0), easing: String(eff.getTiming().easing) });
    };
    const sample = (now: number) => {
      const row: Frame = { t: now - t0, at: {} };
      for (const n of names) {
        const [sel, pseudo] = targets[n].split('::');   // 'sel::after': the pseudo-element's style
        const el = document.querySelector(sel);
        row.at[n] = el ? look(el, pseudo ? `::${pseudo}` : null) : null;
        if (el) for (const a of el.getAnimations({ subtree: true })) note(a, el, n, pseudo ? `::${pseudo}` : null);
      }
      const last = rec.f[rec.f.length - 1];
      if (last && last.t === row.t) rec.f[rec.f.length - 1] = row; else rec.f.push(row);   // a frame has one row: the last reading of it
    };
    w.__afterFrames!.add(hook);
    const frame = () => { if (rec.on) requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  }, targets);
}

export async function stopRecording(page: Page): Promise<Recording> {
  return page.evaluate(() => { const r = (window as W).__motion!; r.stop?.(); return { frames: r.f, long: r.long, anims: r.anims, marks: r.marks }; });
}

/** What a region held in one animation frame: how it was drawn (its opacity times that of everything that holds it) and its picture (null: it was not in the page). */
export type Held = { t: number; at: Record<string, { o: number; sig: string } | null> };
type Watch = { on: boolean; t0: number; f: Held[]; stop?: () => void };

/**
 * Watches regions (name -> selector, the first match) frame by frame, read after every callback of the frame like `record`: each one's drawn opacity and a signature of its
 * picture, which is its box, its words, how many elements it holds and the boxes of the map's pieces in it. A region whose signature differs from the frame before has changed in
 * that frame, and `changesAt` says how it was drawn then. Until `stopWatching`.
 */
export async function watch(page: Page, targets: Record<string, string>) {
  await page.evaluate(AFTER_FRAME);
  await page.evaluate((targets) => {
    const w = window as Window & AfterFrames & { __held?: Watch };
    w.__held?.stop?.();
    const t0 = performance.now(), rec: Watch = { on: true, t0, f: [] };
    w.__held = rec;
    // read a few microtasks after the callback of the frame: the work a change queues for itself (the map's own redraw, React's flush) is one landing, not two.
    // A microtask runs after everything already queued, and each link of such a chain (React's flush, an effect, the map's redraw) queues the next one when it runs, so
    // every hop lets one more link in before the read. 5 is a margin chosen by hand, not a measured depth: the chains here are shorter. A longer chain would be read
    // before it has landed (a landing seen as two), and this is the number to raise.
    const hook = (now: number) => { let n = 0; const hop = () => { if (++n < 5) queueMicrotask(hop); else if (rec.on) sample(now); }; queueMicrotask(hop); };
    rec.stop = () => { rec.on = false; w.__afterFrames?.delete(hook); };
    const box = (e: Element) => { const r = e.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`; };
    const sample = (now: number) => {
      const row: Held = { t: now - t0, at: {} };
      for (const [name, sel] of Object.entries(targets)) {
        const el = document.querySelector<HTMLElement>(sel);
        if (!el) { row.at[name] = null; continue; }
        let o = 1;
        for (let e: Element | null = el; e; e = e.parentElement) o *= +getComputedStyle(e).opacity * w.__veil!(e);
        const pieces = [...el.querySelectorAll('.s-fm-node, .s-fm-rec, .s-fm-node__slot, .s-fm-sec')].map(box).join(';');
        row.at[name] = { o, sig: [box(el), el.innerText, el.querySelectorAll('*').length, pieces].join('|') };
      }
      const last = rec.f[rec.f.length - 1];
      if (last && last.t === row.t) rec.f[rec.f.length - 1] = row; else rec.f.push(row);
    };
    w.__afterFrames!.add(hook);
    const frame = () => { if (rec.on) requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  }, targets);
}

export async function stopWatching(page: Page): Promise<Held[]> {
  return page.evaluate(() => { const r = (window as Window & { __held?: Watch }).__held!; r.stop?.(); return r.f; });
}

/**
 * The frames in which a watched region changed (it came into the page, left it, or its signature differs from the frame before), and how it was drawn in each: its own
 * opacity, or for a region that has just left, the opacity of `like` in that frame (the region is gone, so it is read off the one that dips beside it: `tracks` checks that the
 * two were the same in every frame the region was there).
 */
export function changesAt(fs: Held[], name: string, like: string) {
  const out: { i: number; t: number; o: number; what: 'came' | 'left' | 'changed' }[] = [];
  for (let i = 1; i < fs.length; i++) {
    const a = fs[i - 1].at[name], b = fs[i].at[name];
    if (!a && !b) continue;
    const what = !a ? 'came' : !b ? 'left' : a.sig !== b.sig ? 'changed' : null;
    if (what) out.push({ i, t: fs[i].t, what, o: b ? b.o : fs[i].at[like]?.o ?? 1 });
  }
  return out;
}
/**
 * The frames in which a watched region was drawn at an opacity other than `like`'s by more than `tol`: it dips with it and rises with it when this is empty. (The frame in which a
 * region comes into the page is not counted: it has no fade of its own to be part-way through, it is drawn at the trough, which `changesAt` holds to account.)
 */
export const tracks = (fs: Held[], name: string, like: string, tol = 0.05) =>
  fs.filter((f, i) => i > 0 && fs[i - 1].at[name] && f.at[name] && f.at[like] && Math.abs(f.at[name]!.o - f.at[like]!.o) > tol).map((f) => `${Math.round(f.t)} ms: ${f.at[name]!.o.toFixed(2)} against ${f.at[like]!.o.toFixed(2)}`);

/** Says "now" in the recording (from a test): the frame in which it was said is `frameOf(r, name)`. */
export const mark = (page: Page, name: string) => page.evaluate((n) => { const r = (window as W).__motion!; r.marks[n] = performance.now() - r.t0; }, name);
/** The index of the frame in which `name` was marked inside the page (the frame being made when the mark was taken: the first one whose time is later is the next). */
export const frameOf = (r: Recording, name: string) => Math.max(0, r.frames.findIndex((f) => f.t >= r.marks[name]) - 1);

/** The series of one number over the frames where the target exists. */
export const series = (fs: Frame[], name: string, pick: (l: Look) => number) => fs.filter((f) => f.at[name]).map((f) => pick(f.at[name]!));
/** Time (ms from the first frame) of each frame where the target exists. */
export const times = (fs: Frame[], name: string) => fs.filter((f) => f.at[name]).map((f) => f.t);

/** The frames in which `pick` is strictly between `lo` and `hi`: a thing that is part of the way through a change. */
export const midway = (fs: Frame[], name: string, pick: (l: Look) => number, lo: number, hi: number) => fs.filter((f) => f.at[name] && pick(f.at[name]!) > lo && pick(f.at[name]!) < hi);

/** Every property a target was animated on, across the Web Animations seen. */
export const animated = (r: Recording, name: string) => [...new Set((r.anims[name] ?? []).flatMap((a) => a.props))];

/** A cubic-bezier easing as its four numbers (`ease-out` family: it starts fast and ends slowly). null for a keyword it does not know. */
export function bezier(easing: string): [number, number, number, number] | null {
  const kw: Record<string, [number, number, number, number]> = { ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1], linear: [0, 0, 1, 1] };
  if (kw[easing]) return kw[easing];
  const m = /cubic-bezier\(([^)]*)\)/.exec(easing);
  if (!m) return null;
  const n = m[1].split(',').map(Number);
  return n.length === 4 ? (n as [number, number, number, number]) : null;
}
/** An easing that leaves quickly and arrives slowly (what the UI uses): at the half of the time it is more than half the way. */
export function easesOut(easing: string) {
  const b = bezier(easing);
  if (!b) return false;
  const [x1, y1, x2, y2] = b, at = (t: number) => { const u = 1 - t; return [3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3, 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3]; };
  let best = at(0.5);
  for (let i = 0; i <= 100; i++) { const p = at(i / 100); if (Math.abs(p[0] - 0.5) < Math.abs(best[0] - 0.5)) best = p; }
  return best[1] > 0.55;
}

/** Steps between neighbouring values. */
export const steps = (ns: number[]) => ns.slice(1).map((n, i) => n - ns[i]);

/** Writes a frame strip of one thing in motion: its sampled frames, one cell per frame, as a picture. out/<name>.png. */
export async function strip(page: Page, name: string, cells: { label: string; html: string }[], opts: { width?: number; height?: number; cols?: number } = {}) {
  const w = Math.ceil(opts.width ?? 150), h = Math.ceil(opts.height ?? 90), cols = opts.cols ?? 8;
  const html = `<!doctype html><meta charset=utf-8><body style="margin:0;background:#0f0f11;color:#b7b7bd;font:11px/14px ui-monospace,monospace"><div style="display:grid;grid-template-columns:repeat(${cols},${w}px);gap:6px;padding:10px">${cells.map((c) => `<figure style="margin:0"><div style="width:${w}px;height:${h}px;background:#18181b;border-radius:4px;position:relative;overflow:hidden">${c.html}</div><figcaption style="padding-top:3px;white-space:pre-line">${c.label.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</figcaption></figure>`).join('')}</div>`;
  const ctx = await page.context().browser()!.newContext({ viewport: { width: Math.ceil(cols * (w + 6) + 30), height: 600 }, deviceScaleFactor: 2 });
  try {
    const p = await ctx.newPage();
    await p.setContent(html);
    mkdirSync(OUT, { recursive: true });
    await p.locator('body > div').screenshot({ path: path.join(OUT, `${name}.png`) });
  } finally { await ctx.close(); }
}

/**
 * The frames the browser really drew while `run` did its work (CDP screencast: a frame whenever the screen changed, with the browser's own time stamp),
 * cropped to `clip` and laid out as a contact sheet with the time under each, at most `max` of them, picked evenly over the motion. out/<name>.png.
 * Returns how many frames the browser gave (the sheet shows a subset).
 */
export async function filmed(page: Page, name: string, clip: { x: number; y: number; width: number; height: number }, run: () => Promise<void>, opts: { max?: number; cols?: number; scale?: number; note?: (i: number, ms: number) => string } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const got: { ts: number; data: string }[] = [];
  cdp.on('Page.screencastFrame', (f) => { got.push({ ts: f.metadata.timestamp ?? Date.now() / 1000, data: f.data }); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, everyNthFrame: 1 });
  await run();
  await new Promise((r) => setTimeout(r, 120));
  await cdp.send('Page.stopScreencast');
  await cdp.detach();
  if (!got.length) return 0;
  const max = opts.max ?? 16, pick = got.length <= max ? got : Array.from({ length: max }, (_, i) => got[Math.round((i * (got.length - 1)) / (max - 1))]);
  const scale = opts.scale ?? 1, t0 = pick[0].ts, vp = page.viewportSize()!;
  await strip(page, name, pick.map((f, i) => {
    const ms = Math.round((f.ts - t0) * 1000);
    return { label: opts.note ? opts.note(i, ms) : `${ms} ms`, html: `<img src="data:image/jpeg;base64,${f.data}" style="position:absolute;left:${-clip.x * scale}px;top:${-clip.y * scale}px;width:${vp.width * scale}px;height:${vp.height * scale}px;max-width:none">` };
  }), { width: clip.width * scale, height: clip.height * scale, cols: opts.cols ?? 4 });
  return got.length;
}

/**
 * The long tasks (50 ms or more) that held the main thread while something moved: the window is from the first frame in which any target changed to the last. A task that
 * ended before the first frame that moved (or only touches the window by a frame) is the page answering the input (a state change, a re-render), not the motion; it is not counted.
 */
export function longWhileMoving(r: Recording, names: string[] = Object.keys(r.frames[0]?.at ?? {})) {
  const key = (f: Frame, n: string) => { const l = f.at[n]; return l ? [l.o, l.tx, l.ty, l.sx, l.sy, l.blur, l.slide, l.x, l.y, l.w, l.h, l.color, l.edge].join() : ''; };
  let from = Infinity, to = -Infinity;
  for (const n of names) for (let i = 1; i < r.frames.length; i++) if (key(r.frames[i], n) !== key(r.frames[i - 1], n)) { from = Math.min(from, r.frames[i].t); to = Math.max(to, r.frames[i].t); }
  return r.long.filter((l) => Math.min(l.at + l.d, to) - Math.max(l.at, from) > 16);      // (a frame's stamp is when it began, which can be a little before the task that held it ended: one frame of overlap is the page answering)
}
