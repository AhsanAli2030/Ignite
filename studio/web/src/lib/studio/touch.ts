import { reducedMotion } from '@/lib/reduced-motion';
/**
 * Light and touch (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.6, §11.3, §11.4): what a character throws lights what it nears,
 * and what it hits gives a little and springs back. DOM only, no React. Used by the play (thread/play.ts), the throws (thread/fling.ts), the ember
 * (workspace/ember.ts) and the creature's perch (creature/live.ts). Ported from the prototype's shared `stage()`
 * (studio/design/kiln/prototypes/characters/index.html), which lit and moved its own two panels; here any element of the page can be lit or hit.
 *
 * The light is a layer of its own, fixed, over the page and under everything that glows, so a pool lies under what casts it (z-index 28: under the creature's
 * layer and its frost at 30, Bisque's scan and the thoughts behind it at 29, the ember at 42, the landings at 69 and the sparks at 70; design §4.6,
 * contract-bisque §6) and never in the way of the pointer. Each lit element gets a
 * patch in it, a box on the element's rect with a face and a rim gradient, so the page's own markup is never touched. The give is written to the element itself
 * as the CSS `translate`, `rotate` and `scale` properties, never `transform`, and the patch follows it. One frame loop serves both. It stops after a frame in
 * which nothing changed, once nothing gives and no patch fades: an idle page with a light on costs nothing. A light set to a new place or power, `on`, `color`,
 * `off`, a hit, a scroll anywhere on the page, a resize and a change of theme start it again, so a patch follows its element when the page moves. Known limit:
 * an element that moves by layout alone (no scroll, no resize, and its light not set again) keeps its patch where it was until the loop next runs.
 */

/** A glowing thing that lights the elements it is told can be lit: a point light `z` px in front of the page at viewport point (x, y). */
export interface Light {
  /** Where it is and how bright (viewport px, px in front of the page, power: 1 is full at z 45). The same values again change nothing and cost nothing. */
  set(x: number, y: number, z: number, power: number): void;
  /** The elements it may light, from now on. */
  on(els: readonly Element[]): void;
  /** Its colour, from now on (a call, not a per-frame change). */
  color(c: string): void;
  /** It is out: what it lit fades out (by e^-1 every .05 s, gone in about .15 s) and is then taken off the page. */
  off(): void;
}

// ---- The maths (§11.3, §11.4), exported for touch.test.ts.

/** The height at which a power of 1 is full (§11.3: Z0, page px). */
const Z0 = 45;

/** The brightness at the middle of a light's pool: `min(1, power * (45 / z)^2)`. */
export const peak = (power: number, z: number): number => Math.min(1, power * (Z0 / z) ** 2);
/** How much of a pool's brightness reaches `d` px along the face from its middle: `(1 + (d / z)^2)^-1.5`. */
export const falloff = (d: number, z: number): number => (1 + (d / z) ** 2) ** -1.5;
/** An element's mass from its layout box (px): `max(.6, sqrt(w * h) / 40)`. */
export const massOf = (w: number, h: number): number => Math.max(0.6, Math.sqrt(w * h) / 40);
/**
 * A soft limit on a starting velocity, so the give it starts never goes past `amp`: `m * tanh(v / m)`, `m = amp * 2 pi / response`. `m` is the velocity that would peak at
 * `amp` with no damping; with the springs' damping (.5 to .55) the real peak of a very hard hit is about half of `amp`, as in the prototype.
 */
export const cap = (v: number, amp: number, response: number): number => {
  const m = (amp * 2 * Math.PI) / response;
  return m * Math.tanh(v / m);
};
/** `el` is a frame, or holds one: a hit never moves it (the preview inside would skew). */
export const hostsFrame = (el: { readonly tagName: string; querySelector?(selectors: string): Element | null }): boolean => /^iframe$/i.test(el.tagName) || !!el.querySelector?.('iframe');

/** `v` to `d` decimals, as the shortest text (12, not 12.00). */
const short = (v: number, d: number): string => String(Math.round(v * 10 ** d) / 10 ** d);
/** An element's own stylesheet `translate` (px), `rotate` (deg) and `scale`, with a give added (`tx`, `ty` px, `rz` deg, `p` press: scale times `1 - p / 500`), as the CSS values to write. */
export const composeGive = (
  base: { translate: [number, number]; rotate: number; scale: number },
  give: { tx: number; ty: number; rz: number; p: number },
): { translate: string; rotate: string; scale: string } => ({
  translate: `${short(base.translate[0] + give.tx, 2)}px ${short(base.translate[1] + give.ty, 2)}px`,
  rotate: `${short(base.rotate + give.rz, 3)}deg`,
  scale: short(base.scale * (1 - give.p / 500), 4),
});
/** A key for a set of lights (viewport px, px in front, power): equal when none has moved by more than .5 px or changed by more than .005 power, so a paint can be skipped. */
export const paintKey = (lights: readonly { x: number; y: number; z: number; power: number }[]): string => {
  let k = '';
  for (const l of lights) k += `${Math.round(l.x * 2)},${Math.round(l.y * 2)},${Math.round(l.z * 2)},${Math.round(l.power * 200)};`;
  return k;
};

// ---- The layer and its patches (§11.3).

/** The gradient's stops, as (fraction of the pool's radius R = 4 z, relative alpha): `(1 + u^2)^-1.5` at u = 0, .5, 1, 1.5, 2, 3, 4 (§11.3). */
const PROFILE: readonly (readonly [number, number])[] = [[0, 1], [0.125, 0.716], [0.25, 0.354], [0.375, 0.171], [0.5, 0.089], [0.75, 0.032], [1, 0]];
/** The peak alpha of the face (`.6 * I`) and of the rim (`1 * I`). */
const FACE = 0.6, RIM = 1;
/** A light dimmer than this is out; a pool dimmer than this reaches nothing (§11.3). */
const OUT = 0.003, FAINT = 0.004;
/** The time constant of a fade (s): the glow of a patch no light reaches any more goes down by e^-1 in this long, so by e^-3 (5%, and gone) in .15 s; a returning one comes back at the same rate. */
const FADE = 0.05, GONE = 0.05;

/** A light as the layer knows it. `rgb` is the colour as `r,g,b`; `live`: it is in `active`. */
interface Lamp { x: number; y: number; z: number; power: number; rgb: string; els: readonly Element[]; live: boolean }
/** The boxes of a mounted patch: the patch, its face and its rim. */
interface Nodes { root: HTMLDivElement; face: HTMLDivElement; rim: HTMLDivElement }
/**
 * One lit element. `x y w h`: its border box this frame with its give taken out; `bl bt br bb`: its border widths, which the patch stays inside (the prototype lights the
 * padding box); `clips` and `axes`: the ancestors that clip it and the axes each clips (1: across, 2: down), as found at `walked`, and `cl ct cr cb`: the part of the viewport they leave
 * this frame; `n` and `ls`: the lights that reach it this frame; `nodes`: its boxes while it is on the page; `f`: how much of its glow shows (1, less while it fades after the light
 * that reached it has gone or gone elsewhere); the rest is what was last written.
 */
interface Patch {
  el: Element; nodes: Nodes | null; clips: Element[]; axes: number[]; walked: number; frame: number; ok: boolean; x: number; y: number; w: number; h: number; bl: number; bt: number; br: number; bb: number;
  cl: number; ct: number; cr: number; cb: number; n: number; ls: Lamp[];
  f: number; key: string; sw: number; sh: number; px: number; py: number; pr: number; ps: number; po: number; kl: number; kt: number; kr: number; kb: number;
}

const active: Lamp[] = [];
const patches = new Map<Element, Patch>();
/** Boxes taken off the page, to be put on again (no new ones when a pool moves from one element to the next). */
const spare: Nodes[] = [];
let layer: HTMLDivElement | null = null, blend: boolean | null = null, epoch = 0;

/** The one layer, made on first use (and put back if the page lost it). Its blend follows the theme: screen in dark, normal at half the alpha in light (§11.3). */
function layerEl(): HTMLDivElement {
  if (!layer) {
    layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:fixed;inset:0;z-index:calc(var(--layer-cinder, 30) - 2);pointer-events:none;overflow:hidden';
  }
  if (!layer.isConnected) document.body.append(layer);
  const lightTheme = document.documentElement.dataset.theme === 'light';
  if (lightTheme !== blend) { blend = lightTheme; layer.style.mixBlendMode = lightTheme ? 'normal' : 'screen'; layer.style.opacity = lightTheme ? '.5' : ''; }
  return layer;
}

let swatch: CanvasRenderingContext2D | null = null;
/** The `r,g,b` of each colour string already resolved. */
const known = new Map<string, string>();

/**
 * A colour as `r,g,b`. A hex colour is read as it is. Any other CSS colour is resolved by the page (a `var()`, a keyword, `color-mix()`) and read back as sRGB through a 1 x 1
 * canvas, which takes `oklch()` and `color()` too. The answer for a string is kept, except for one with a `var()`: a theme changes what it means. A colour the browser
 * cannot read, here or in the canvas, is white.
 */
function rgbOf(c: string): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (hex) { const n = parseInt(hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1], 16); return `${n >> 16},${(n >> 8) & 255},${n & 255}`; }
  const kept = known.get(c);
  if (kept) return kept;
  const probe = layerEl();
  probe.style.color = '';
  probe.style.color = c;   // left empty when the browser does not take it
  swatch ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  let rgb = '255,255,255';
  if (probe.style.color && swatch) {
    swatch.clearRect(0, 0, 1, 1);
    swatch.fillStyle = '#010203';   // a colour the canvas does not take leaves this as it was
    swatch.fillStyle = getComputedStyle(probe).color;
    if (swatch.fillStyle !== '#010203') {
      swatch.fillRect(0, 0, 1, 1);
      const [r, g, b] = swatch.getImageData(0, 0, 1, 1).data;
      rgb = `${r},${g},${b}`;
    }
  }
  if (!c.includes('var(')) { if (known.size > 64) known.clear(); known.set(c, rgb); }
  return rgb;
}

/** A patch's boxes: the face (a wash of the light's colour) and the rim, a ring 1.5 px inside the padding box, inside the border (a mask: the content box excluded from the padding box; spec §11.3 as amended at build). */
function makeNodes(): Nodes {
  const root = document.createElement('div'), face = document.createElement('div'), rim = document.createElement('div');
  root.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none';
  face.style.cssText = 'position:absolute;inset:0;border-radius:inherit';
  rim.style.cssText = `${face.style.cssText};padding:1.5px;-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude`;
  root.append(face, rim);
  return { root, face, rim };
}

/** How often the walk for a patch's clippers is made again (ms): a page changes what clips (a stage that begins to scroll), and a patch can live as long as the page does. */
const REWALK = 150;

/**
 * Finds the ancestors that clip `p.el` into `p.clips`, and the axes each clips into `p.axes` (1 across, 2 down; `overflow-x: clip` alone clips across only): those whose overflow is
 * not visible, up to the body, as far as the element's containing block lets them (a fixed element escapes them all; an absolute one, those between it and its containing
 * block). An inline box has no overflow and a `display: contents` one has no box. Not looked for: `contain: paint`, `clip-path` on an ancestor, a transform that makes a containing block.
 */
function clippersOf(p: Patch) {
  p.clips.length = p.axes.length = 0;
  let pos = getComputedStyle(p.el).position;
  for (let a = p.el.parentElement; a && a !== document.body && pos !== 'fixed'; a = a.parentElement) {
    const cs = getComputedStyle(a);
    if (cs.display === 'contents') continue;
    if (pos === 'absolute' && cs.position === 'static') continue;
    const axes = (cs.overflowX !== 'visible' ? 1 : 0) | (cs.overflowY !== 'visible' ? 2 : 0);
    if (axes && cs.display !== 'inline') { p.clips.push(a); p.axes.push(axes); }
    pos = cs.position;
  }
}

/** What a clipper shows this frame (viewport px): its padding box, inside the border and the scrollbars, as drawn (a scaled clipper shows a scaled box). */
interface Shown { frame: number; l: number; t: number; r: number; b: number }
const shown = new WeakMap<Element, Shown>();
/** `a`'s shown box, read once a frame however many patches it clips. */
function shownOf(a: Element, frame: number): Shown {
  let k = shown.get(a);
  if (!k) shown.set(a, (k = { frame: -1, l: 0, t: 0, r: 0, b: 0 }));
  if (k.frame !== frame) {
    const r = a.getBoundingClientRect(), sx = a instanceof HTMLElement && a.offsetWidth ? r.width / a.offsetWidth : 1, sy = a instanceof HTMLElement && a.offsetHeight ? r.height / a.offsetHeight : 1;
    k.frame = frame; k.l = r.x + a.clientLeft * sx; k.t = r.y + a.clientTop * sy; k.r = k.l + a.clientWidth * sx; k.b = k.t + a.clientHeight * sy;
  }
  return k;
}

const patchOf = (el: Element): Patch => {
  let p = patches.get(el);
  if (!p) patches.set(el, (p = { el, nodes: null, clips: [], axes: [], walked: -Infinity, frame: -1, ok: false, x: 0, y: 0, w: 0, h: 0, bl: 0, bt: 0, br: 0, bb: 0, cl: 0, ct: 0, cr: 0, cb: 0, n: 0, ls: [], f: 1, key: '', sw: -1, sh: -1, px: 0, py: 0, pr: 0, ps: 1, po: 1, kl: 0, kt: 0, kr: 0, kb: 0 }));
  return p;
};

/** A face or rim gradient for the lights that reach `p`: each a circle of radius R = 4 z at the light's point on the element, `strength` the alpha at its middle at full brightness (§11.3). */
function wash(p: Patch, strength: number): string {
  let g = '';
  for (let i = 0; i < p.n; i++) {
    const L = p.ls[i], k = peak(L.power, L.z) * strength;
    g += `${i ? ',' : ''}radial-gradient(circle ${(4 * L.z).toFixed(1)}px at ${(L.x - p.x - p.bl).toFixed(1)}px ${(L.y - p.y - p.bt).toFixed(1)}px,${PROFILE.map(([s, a]) => `rgba(${L.rgb},${(a * k).toFixed(3)}) ${(s * 100).toFixed(1)}%`).join(',')})`;
  }
  return g;
}

/** Measures `p`'s element for this frame: its box with its give taken out, and what shows of it (the viewport less what the scrollers and hidden boxes around it cut off). */
function measure(p: Patch, frame: number, now: number, vw: number, vh: number) {
  const r = rectOf(p.el);
  p.frame = frame; p.n = 0; p.x = r.x; p.y = r.y; p.w = r.width; p.h = r.height;
  p.cl = 0; p.ct = 0; p.cr = vw; p.cb = vh;
  if (now - p.walked > REWALK) { clippersOf(p); p.walked = now; }
  for (let i = 0; i < p.clips.length; i++) {
    const k = shownOf(p.clips[i], frame), ax = p.axes[i];
    if (ax & 1) { p.cl = Math.max(p.cl, k.l); p.cr = Math.min(p.cr, k.r); }
    if (ax & 2) { p.ct = Math.max(p.ct, k.t); p.cb = Math.min(p.cb, k.b); }
  }
  p.ok = r.width > 0 && r.height > 0 && Math.max(p.x, p.cl) < Math.min(p.x + p.w, p.cr) && Math.max(p.y, p.ct) < Math.min(p.y + p.h, p.cb);
}

/**
 * First half of a frame: measures each element a light may light, and each patch still on the page that no light may light any more (it fades out where it is), before anything is
 * written, so the page is not made to lay out twice; and finds the lights that reach each element.
 */
function gather(frame: number, now: number) {
  for (let i = active.length - 1; i >= 0; i--) if (active[i].power <= OUT) { active[i].live = false; active[i] = active[active.length - 1]; active.pop(); }
  const vw = innerWidth, vh = innerHeight;
  for (const L of active) {
    if (peak(L.power, L.z) < FAINT) continue;
    const R = 4 * L.z;
    for (const el of L.els) {
      const p = patchOf(el);
      if (p.frame !== frame) measure(p, frame, now, vw, vh);
      if (!p.ok) continue;
      // the pool reaches it if the nearest point of what shows of the element is within R
      if (Math.hypot(L.x - Math.max(p.x, p.cl, Math.min(p.x + p.w, p.cr, L.x)), L.y - Math.max(p.y, p.ct, Math.min(p.y + p.h, p.cb, L.y))) > R) continue;
      p.ls[p.n++] = L;
    }
  }
  for (const p of patches.values()) if (p.nodes && p.frame !== frame) measure(p, frame, now, vw, vh);
}

/** Takes a patch's boxes off the page, cleared: nothing is written to them until a light reaches the element again. */
function unmount(p: Patch) {
  if (!p.nodes) return;
  p.nodes.root.remove();
  p.nodes.face.style.background = p.nodes.rim.style.background = '';
  spare.push(p.nodes);
  p.nodes = null;
}

/**
 * Last half of a frame: each patch on its element's rect, moved as the element is, painted only when a light moved. A patch no light reaches (its element left the light's list,
 * the light went out or moved off) keeps the glow it had and fades it at a fixed rate, and is taken off when it has faded; one a light reaches again while it fades comes back from
 * where it is, with no jump. A patch whose element no longer shows (cut off by a scroller, or gone) is taken off at once.
 */
function place(frame: number, dt: number): boolean {
  let fading = false;
  for (const p of patches.values()) {
    const reached = p.frame === frame && p.n > 0;
    if (!reached) {
      const fading = p.nodes && p.ok && (p.f *= Math.exp(-dt / FADE)) >= GONE;
      if (!fading) {
        unmount(p);
        p.f = 1;
        if (p.frame !== frame) patches.delete(p.el);   // no light may light it any more
        continue;
      }
    } else {
      p.f = p.f < 0.996 ? 1 - (1 - p.f) * Math.exp(-dt / FADE) : 1;
      p.ls.length = p.n;
      if (!p.nodes) {
        p.nodes = spare.pop() ?? makeNodes();
        const cs = getComputedStyle(p.el);
        p.nodes.root.style.borderRadius = cs.borderRadius;
        p.bl = parseFloat(cs.borderLeftWidth) || 0; p.bt = parseFloat(cs.borderTopWidth) || 0; p.br = parseFloat(cs.borderRightWidth) || 0; p.bb = parseFloat(cs.borderBottomWidth) || 0;
        p.nodes.root.style.rotate = p.nodes.root.style.scale = p.nodes.root.style.opacity = '';
        p.nodes.root.style.clipPath = '';
        p.key = ''; p.sw = p.sh = -1; p.pr = 0; p.ps = 1; p.po = 1; p.px = p.py = NaN; p.kl = p.kt = p.kr = p.kb = 0;
        layerEl().append(p.nodes.root);
      }
    }
    if (!p.nodes) continue;
    if (p.f !== 1) fading = true;   // it fades out, or back in
    const { root, face, rim } = p.nodes, g = gives.get(p.el);
    if (Math.abs(p.w - p.sw) > 0.01 || Math.abs(p.h - p.sh) > 0.01) { p.sw = p.w; p.sh = p.h; root.style.width = `${p.w - p.bl - p.br}px`; root.style.height = `${p.h - p.bt - p.bb}px`; }
    // the patch is given what the element is given, about the same middle, so a rim stays on the element's edge
    const x = p.x + p.bl + (g ? g.tx.value : 0), y = p.y + p.bt + (g ? g.ty.value : 0), r = g ? g.rz.value : 0, s = g ? 1 - g.p.value / 500 : 1;
    if (!(Math.abs(x - p.px) < 0.01 && Math.abs(y - p.py) < 0.01)) { p.px = x; p.py = y; root.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`; }
    if (Math.abs(r - p.pr) > 0.001) { p.pr = r; root.style.rotate = `${r.toFixed(3)}deg`; }
    if (Math.abs(s - p.ps) > 0.00005) { p.ps = s; root.style.scale = s.toFixed(4); }
    // a scroller's edge or a hidden box cuts the patch as it cuts the element (the clip in the patch's own px, so it stays where the edge is while the patch is given)
    const kl = Math.max(0, p.cl - x), kt = Math.max(0, p.ct - y), kr = Math.max(0, x + p.w - p.bl - p.br - p.cr), kb = Math.max(0, y + p.h - p.bt - p.bb - p.cb);
    if (Math.abs(kl - p.kl) > 0.25 || Math.abs(kt - p.kt) > 0.25 || Math.abs(kr - p.kr) > 0.25 || Math.abs(kb - p.kb) > 0.25) {
      p.kl = kl; p.kt = kt; p.kr = kr; p.kb = kb;
      root.style.clipPath = kl || kt || kr || kb ? `inset(${kt.toFixed(1)}px ${kr.toFixed(1)}px ${kb.toFixed(1)}px ${kl.toFixed(1)}px)` : '';
    }
    if (Math.abs(p.f - p.po) > 0.004 || (p.f === 1 && p.po !== 1)) { p.po = p.f; root.style.opacity = p.f === 1 ? '' : p.f.toFixed(3); }
    if (reached) {
      const key = `${epoch}|${Math.round(p.x * 2)},${Math.round(p.y * 2)}|${paintKey(p.ls)}`;
      if (key !== p.key) { p.key = key; face.style.background = wash(p, FACE); rim.style.background = wash(p, RIM); }
    }
  }
  if (patches.size) layerEl();   // the blend follows the theme
  return fading;
}

// ---- The give (§11.4).

/** An element's own stylesheet values, read once when a give starts. */
interface Base { translate: [number, number]; rotate: number; scale: number }
/** One element giving: four springs back to rest (push `tx` `ty` px, press `p` for a scale of `1 - p / 500`, twist `rz` deg), its own values, and what to put back when it settles. */
interface Give { el: HTMLElement; small: boolean; base: Base; inline: [string, string, string]; hold: string | null; tx: KilnSpring; ty: KilnSpring; p: KilnSpring; rz: KilnSpring }

const gives = new Map<Element, Give>();
const scratch = { tx: 0, ty: 0, rz: 0, p: 0 };

/** A computed length as px: `5px`, `40%` (of `of`), or `calc(60% + 6px)`, which is the sum of its percentages and lengths. */
const lengthPx = (t: string | undefined, of: number): number => {
  let px = 0;
  for (const [, sign, n, unit] of (t ?? '').matchAll(/([+-]?)\s*(\d*\.?\d+(?:e[+-]?\d+)?)(%|px)/g)) px += (sign === '-' ? -1 : 1) * +n * (unit === '%' ? of / 100 : 1);
  return px;
};
/** A computed value's parts: split at the spaces outside any brackets (`calc(60% + 6px) 0px` is two). */
const partsOf = (v: string): string[] => v.match(/(?:[^\s(]|\([^)]*\))+/g) ?? [];

// Known limit: it reads the first scale value and a rotation about z, so an element that scales unevenly or turns about another axis gets the give added to those alone.
/** What the stylesheet (or the element's inline style) says now, from the computed values: `none`, or `10px 5%`, `3deg` and `1.1`. */
function baseOf(el: HTMLElement, cs: CSSStyleDeclaration): Base {
  const t = partsOf(cs.translate), r = cs.rotate === 'none' ? '' : (partsOf(cs.rotate).pop() ?? ''), s = cs.scale === 'none' ? '' : partsOf(cs.scale)[0];
  return { translate: [lengthPx(t[0], el.offsetWidth), lengthPx(t[1], el.offsetHeight)], rotate: parseFloat(r) || 0, scale: parseFloat(s) || 1 };
}

/** The give of `el`, started if it is not giving: its own values read now, and the transitions that would smooth the give held off until it settles. */
function giveOf(el: HTMLElement, small: boolean): Give | null {
  const M = window.Kiln?.motion;
  if (!M) return null;
  let g = gives.get(el);
  if (g) return g;
  const cs = getComputedStyle(el), st = el.style, response = small ? 0.3 : 0.42, damping = small ? 0.5 : 0.55;
  const spring = (r: number) => M.spring({ value: 0, target: 0, velocity: 0, response: r, damping });
  // a stylesheet's transition on translate, rotate or scale would lag every frame's write behind the spring
  const slow = /\b(all|translate|rotate|scale)\b/.test(cs.transitionProperty) && /[1-9]/.test(cs.transitionDuration);
  g = { el, small, base: baseOf(el, cs), inline: [st.translate, st.rotate, st.scale], hold: slow ? st.transition : null, tx: spring(response), ty: spring(response), p: spring(response), rz: spring(response * 1.15) };
  if (slow) st.transition = 'none';
  gives.set(el, g);
  run();
  return g;
}

/** Middle step of a frame: each give a step on, written to its element; a settled one puts the element's own values back (not `''`: they may be inline) and is let go. */
function stepGives(dt: number) {
  for (const g of gives.values()) {
    const a = g.tx.step(dt), b = g.ty.step(dt), c = g.p.step(dt), d = g.rz.step(dt), st = g.el.style;
    if (a || b || c || d) {
      scratch.tx = g.tx.value; scratch.ty = g.ty.value; scratch.rz = g.rz.value; scratch.p = g.p.value;
      const v = composeGive(g.base, scratch);
      st.translate = v.translate; st.rotate = v.rotate; st.scale = v.scale;
    } else {
      [st.translate, st.rotate, st.scale] = g.inline;
      if (g.hold !== null) st.transition = g.hold;
      gives.delete(g.el);
    }
  }
}

/** The width (`i` 0) or height (1) on the page of a `w` by `h` box turned by `deg` and scaled by `s`. */
const turned = (w: number, h: number, deg: number, s: number, i: 0 | 1): number => {
  const t = (deg * Math.PI) / 180, c = Math.abs(Math.cos(t)), n = Math.abs(Math.sin(t));
  return s * (i ? w * n + h * c : w * c + h * n);
};

/** `el`'s box on the page (viewport px) with its own live give taken out: what perches, targets, chips and lights measure, so a hit never moves what is measured. */
export function rectOf(el: Element): DOMRect {
  const r = el.getBoundingClientRect(), g = gives.get(el);
  if (!g) return r;
  // The push moves the middle; the twist and the press change the box on the page (a box turned by a degree is wider by its height times the sine): take out what they added.
  const w = g.el.offsetWidth, h = g.el.offsetHeight, deg = g.base.rotate + g.rz.value, s = g.base.scale * (1 - g.p.value / 500);
  const W = r.width - turned(w, h, deg, s, 0) + turned(w, h, g.base.rotate, g.base.scale, 0);
  const H = r.height - turned(w, h, deg, s, 1) + turned(w, h, g.base.rotate, g.base.scale, 1);
  return new DOMRect(r.x + r.width / 2 - g.tx.value - W / 2, r.y + r.height / 2 - g.ty.value - H / 2, W, H);
}

const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v));

/** One element's share of an impulse: pushed along the motion, pressed into the screen, and turned about its middle by where it was struck (torque `r x v`). */
function strike(el: Element, x: number, y: number, vx: number, vy: number, mass: number, share: number, small: boolean) {
  if (!(el instanceof HTMLElement) || !el.isConnected || hostsFrame(el)) return;
  const g = giveOf(el, small);
  if (!g) return;
  const r = rectOf(el), k = (share * mass) / (mass + massOf(el.offsetWidth, el.offsetHeight)), speed = Math.hypot(vx, vy);
  const ox = clamp1((x - r.x - r.width / 2) / (r.width / 2 || 1)), oy = clamp1((y - r.y - r.height / 2) / (r.height / 2 || 1));
  g.tx.push(cap(vx * k * 0.3, g.small ? 3 : 5, g.tx.response));
  g.ty.push(cap(vy * k * 0.3, g.small ? 3 : 5, g.ty.response));
  g.p.push(cap(speed * k * 1.3, g.small ? 18 : 7, g.p.response));   // limit 18 (3.6%) for a small part, 7 (1.4%) for a card; the damping keeps the real peak at about half of it
  g.rz.push(cap((ox * vy - oy * vx) * k * 0.35, g.small ? 4 : 1.2, g.rz.response));
}

// ---- The frame loop.

/** `dirty`: something changed since the last frame (a light, a hit, the page scrolled); `hooked`: the page's own changes start the loop (`run`). */
let running = false, dirty = false, hooked = false, last = 0, frameNo = 0;

/** Something changed: the loop draws the next frame, and the one after (what changed this frame may change again in the next), then stops itself. */
function run() {
  dirty = true;
  if (running) return;
  if (!hooked) {   // a scroll, a resize or a theme moves what is lit, or changes the layer's blend, while no light is set: the patches follow (passive, once a page)
    hooked = true;
    const page = () => { if (active.length || patches.size) run(); };
    addEventListener('scroll', page, { capture: true, passive: true });
    addEventListener('resize', page, { passive: true });
    new MutationObserver(page).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }
  running = true;
  last = performance.now();
  requestAnimationFrame(tick);
}

function tick(now: number) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)), changed = dirty;
  last = now; dirty = false;
  frameNo++;
  gather(frameNo, now);
  stepGives(dt);
  const fading = place(frameNo, dt);
  if (changed || gives.size || fading) requestAnimationFrame(tick);
  else running = false;
}

// ---- The calls.

/** A light of colour `color`, lighting `on` (and whatever `Light.on` adds). */
export function light(color: string, on?: readonly Element[]): Light {
  const L: Lamp = { x: 0, y: 0, z: 40, power: 0, rgb: rgbOf(color), els: on ? on.slice() : [], live: false };
  return {
    set(x, y, z, power) {
      z = Math.max(4, z); power = Math.max(0, power || 0);
      if (x === L.x && y === L.y && z === L.z && power === L.power) return;
      L.x = x; L.y = y; L.z = z; L.power = power;
      if (L.power > OUT && !L.live) { L.live = true; active.push(L); }
      if (L.live) run();
    },
    on(els) { L.els = els.slice(); if (L.live) run(); },
    color(c) { L.rgb = rgbOf(c); epoch++; if (L.live) run(); },
    off() { if (L.power) { L.power = 0; if (L.live) run(); } },   // the next frame lets it go; what it lit fades out over about .15 s, then is taken off the page
  };
}

/** An impulse at viewport point (x, y) on `el` by something of `mass` (1: one spark) moving at (vx, vy) px/s, y down; `card`: the element that holds it, which takes 35 % of it. Nothing under reduced motion, and never on an element that is, or holds, a frame. */
export function hit(el: Element, x: number, y: number, vx: number, vy: number, mass: number, card?: Element | null): void {
  if (reducedMotion()) return;
  strike(el, x, y, vx, vy, mass, 1, !!card && card !== el);   // a part held by a card is a small part; an element alone is a card
  if (card && card !== el) strike(card, x, y, vx, vy, mass, 0.35, false);
}
