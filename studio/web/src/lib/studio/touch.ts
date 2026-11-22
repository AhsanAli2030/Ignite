/**
 * Light and touch (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.6, §11.3, §11.4): what a character throws lights what it nears,
 * and what it hits gives a little and springs back. DOM only, no React. Used by the play (thread/play.ts), the throws (thread/fling.ts), the ember
 * (workspace/ember.ts) and the creature's perch (creature/live.ts). Ported from the prototype's shared `stage()`
 * (studio/design/kiln/prototypes/characters/index.html), which lit and moved its own two panels; here any element of the page can be lit or hit.
 *
 * The light is a layer of its own, fixed, under the sparks (z-index 69; play.css's `.s-spark` is 70) and never in the way of the pointer. Each lit element gets a
 * patch in it, a box on the element's rect with a face and a rim gradient, so the page's own markup is never touched. The give is written to the element itself
 * as the CSS `translate`, `rotate` and `scale` properties, never `transform`, and the patch follows it. One frame loop serves both and stops when nothing is
 * lit and nothing is giving.
 */

/** A glowing thing that lights the elements it is told can be lit: a point light `z` px in front of the page at viewport point (x, y). */
export interface Light {
  /** Where it is and how bright (viewport px, px in front of the page, power: 1 is full at z 45). */
  set(x: number, y: number, z: number, power: number): void;
  /** The elements it may light, from now on. */
  on(els: readonly Element[]): void;
  /** Its colour, from now on (a call, not a per-frame change). */
  color(c: string): void;
  /** It is out: what it lit is cleared. */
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
/** A soft limit on a starting velocity, so the give it starts peaks at `amp`: `m * tanh(v / m)`, `m = amp * 2 pi / response`. */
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

/** A light as the layer knows it. `rgb` is the colour as `r,g,b`; `live`: it is in `active`. */
interface Lamp { x: number; y: number; z: number; power: number; rgb: string; els: readonly Element[]; live: boolean }
/** The boxes of a mounted patch: the patch, its face and its rim. */
interface Nodes { root: HTMLDivElement; face: HTMLDivElement; rim: HTMLDivElement }
/**
 * One lit element. `x y w h`: its border box this frame with its give taken out; `bl bt br bb`: its border widths, which the patch stays inside (the prototype lights the
 * padding box); `n` and `ls`: the lights that reach it this frame; `nodes`: its boxes while it is on the page; the rest is what was last written.
 */
interface Patch {
  el: Element; nodes: Nodes | null; frame: number; ok: boolean; x: number; y: number; w: number; h: number; bl: number; bt: number; br: number; bb: number; n: number; ls: Lamp[];
  key: string; sw: number; sh: number; px: number; py: number; pr: number; ps: number;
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
    layer.style.cssText = 'position:fixed;inset:0;z-index:69;pointer-events:none;overflow:hidden';
  }
  if (!layer.isConnected) document.body.append(layer);
  const lightTheme = document.documentElement.dataset.theme === 'light';
  if (lightTheme !== blend) { blend = lightTheme; layer.style.mixBlendMode = lightTheme ? 'normal' : 'screen'; layer.style.opacity = lightTheme ? '.5' : ''; }
  return layer;
}

/** A colour as `r,g,b`: a hex colour is read as it is, any other CSS colour through the browser. */
function rgbOf(c: string): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (hex) { const n = parseInt(hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1], 16); return `${n >> 16},${(n >> 8) & 255},${n & 255}`; }
  const probe = layerEl();
  probe.style.color = c;
  const m = /^rgba?\((\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)/.exec(getComputedStyle(probe).color);
  return m ? `${Math.round(+m[1])},${Math.round(+m[2])},${Math.round(+m[3])}` : '255,255,255';
}

/** A patch's boxes: the face (a wash of the light's colour) and the rim, a ring 1.5 px inside the border box (a mask: the content box excluded from the border box). */
function makeNodes(): Nodes {
  const root = document.createElement('div'), face = document.createElement('div'), rim = document.createElement('div');
  root.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none';
  face.style.cssText = 'position:absolute;inset:0;border-radius:inherit';
  rim.style.cssText = `${face.style.cssText};padding:1.5px;-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude`;
  root.append(face, rim);
  return { root, face, rim };
}

const patchOf = (el: Element): Patch => {
  let p = patches.get(el);
  if (!p) patches.set(el, (p = { el, nodes: null, frame: -1, ok: false, x: 0, y: 0, w: 0, h: 0, bl: 0, bt: 0, br: 0, bb: 0, n: 0, ls: [], key: '', sw: -1, sh: -1, px: 0, py: 0, pr: 0, ps: 1 }));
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

/** First half of a frame: measures each element a light may light (before anything is written, so the page is not made to lay out twice) and finds the lights that reach it. */
function gather(frame: number) {
  for (let i = active.length - 1; i >= 0; i--) if (active[i].power <= OUT) { active[i].live = false; active[i] = active[active.length - 1]; active.pop(); }
  const vw = innerWidth, vh = innerHeight;
  for (const L of active) {
    if (peak(L.power, L.z) < FAINT) continue;
    const R = 4 * L.z;
    for (const el of L.els) {
      const p = patchOf(el);
      if (p.frame !== frame) {
        const r = rectOf(el);
        p.frame = frame; p.n = 0; p.x = r.x; p.y = r.y; p.w = r.width; p.h = r.height;
        p.ok = r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.x < vw && r.y < vh;
      }
      if (!p.ok) continue;
      // the pool reaches it if the nearest point of the element is within R
      if (Math.hypot(L.x - Math.max(p.x, Math.min(p.x + p.w, L.x)), L.y - Math.max(p.y, Math.min(p.y + p.h, L.y))) > R) continue;
      p.ls[p.n++] = L;
    }
  }
}

/** Last half of a frame: each patch on its element's rect, moved as the element is, painted only when a light moved. A patch no light reaches is taken off and cleared. */
function place(frame: number) {
  for (const p of patches.values()) {
    if (p.frame !== frame || !p.n) {
      if (p.nodes) { p.nodes.root.remove(); p.nodes.face.style.background = p.nodes.rim.style.background = ''; spare.push(p.nodes); p.nodes = null; }
      if (p.frame !== frame) patches.delete(p.el);   // no light may light it any more
      continue;
    }
    p.ls.length = p.n;
    if (!p.nodes) {
      p.nodes = spare.pop() ?? makeNodes();
      const cs = getComputedStyle(p.el);
      p.nodes.root.style.borderRadius = cs.borderRadius;
      p.bl = parseFloat(cs.borderLeftWidth) || 0; p.bt = parseFloat(cs.borderTopWidth) || 0; p.br = parseFloat(cs.borderRightWidth) || 0; p.bb = parseFloat(cs.borderBottomWidth) || 0;
      p.nodes.root.style.rotate = p.nodes.root.style.scale = '';
      p.key = ''; p.sw = p.sh = -1; p.pr = 0; p.ps = 1; p.px = p.py = NaN;
      layerEl().append(p.nodes.root);
    }
    const { root, face, rim } = p.nodes, g = gives.get(p.el);
    if (Math.abs(p.w - p.sw) > 0.01 || Math.abs(p.h - p.sh) > 0.01) { p.sw = p.w; p.sh = p.h; root.style.width = `${p.w - p.bl - p.br}px`; root.style.height = `${p.h - p.bt - p.bb}px`; }
    // the patch is given what the element is given, about the same middle, so a rim stays on the element's edge
    const x = p.x + p.bl + (g ? g.tx.value : 0), y = p.y + p.bt + (g ? g.ty.value : 0), r = g ? g.rz.value : 0, s = g ? 1 - g.p.value / 500 : 1;
    if (!(Math.abs(x - p.px) < 0.01 && Math.abs(y - p.py) < 0.01)) { p.px = x; p.py = y; root.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`; }
    if (Math.abs(r - p.pr) > 0.001) { p.pr = r; root.style.rotate = `${r.toFixed(3)}deg`; }
    if (Math.abs(s - p.ps) > 0.00005) { p.ps = s; root.style.scale = s.toFixed(4); }
    const key = `${epoch}|${Math.round(p.x * 2)},${Math.round(p.y * 2)}|${paintKey(p.ls)}`;
    if (key !== p.key) { p.key = key; face.style.background = wash(p, FACE); rim.style.background = wash(p, RIM); }
  }
  if (patches.size) layerEl();   // the blend follows the theme
}

// ---- The give (§11.4).

/** An element's own stylesheet values, read once when a give starts. */
interface Base { translate: [number, number]; rotate: number; scale: number }
/** One element giving: four springs back to rest (push `tx` `ty` px, press `p` for a scale of `1 - p / 500`, twist `rz` deg), its own values, and what to put back when it settles. */
interface Give { el: HTMLElement; small: boolean; base: Base; inline: [string, string, string]; hold: string | null; tx: KilnSpring; ty: KilnSpring; p: KilnSpring; rz: KilnSpring }

const gives = new Map<Element, Give>();
const scratch = { tx: 0, ty: 0, rz: 0, p: 0 };

/** A computed length as px: a percentage is of `of`. */
const lengthPx = (t: string | undefined, of: number): number => (!t ? 0 : t.endsWith('%') ? (parseFloat(t) * of) / 100 : parseFloat(t) || 0);

// Known limit: it reads the first scale value and a rotation about z, so an element that scales unevenly or turns about another axis gets the give added to those alone.
/** What the stylesheet (or the element's inline style) says now, from the computed values: `none`, or `10px 5%`, `3deg` and `1.1`. */
function baseOf(el: HTMLElement, cs: CSSStyleDeclaration): Base {
  const t = cs.translate === 'none' ? [] : cs.translate.split(' '), r = cs.rotate === 'none' ? '' : (cs.rotate.split(' ').pop() ?? ''), s = cs.scale === 'none' ? '' : cs.scale.split(' ')[0];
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
  g.p.push(cap(speed * k * 1.3, g.small ? 18 : 7, g.p.response));   // up to 3.6% smaller for a small part, 1.4% for a card
  g.rz.push(cap((ox * vy - oy * vx) * k * 0.35, g.small ? 4 : 1.2, g.rz.response));
}

// ---- The frame loop.

let running = false, last = 0, frameNo = 0;

/** Starts the loop if it is not going. It stops itself when nothing is lit and nothing is giving. */
function run() {
  if (running) return;
  running = true;
  last = performance.now();
  requestAnimationFrame(tick);
}

function tick(now: number) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  frameNo++;
  gather(frameNo);
  stepGives(dt);
  place(frameNo);
  if (active.length || gives.size || patches.size) requestAnimationFrame(tick);
  else running = false;
}

// ---- The calls.

/** A light of colour `color`, lighting `on` (and whatever `Light.on` adds). */
export function light(color: string, on?: readonly Element[]): Light {
  const L: Lamp = { x: 0, y: 0, z: 40, power: 0, rgb: rgbOf(color), els: on ? on.slice() : [], live: false };
  return {
    set(x, y, z, power) {
      L.x = x; L.y = y; L.z = Math.max(4, z); L.power = Math.max(0, power || 0);
      if (L.power > OUT && !L.live) { L.live = true; active.push(L); run(); }
    },
    on(els) { L.els = els.slice(); },
    color(c) { L.rgb = rgbOf(c); epoch++; },
    off() { L.power = 0; },   // the next frame lets it go and takes what it lit off the page, before that frame is drawn
  };
}

/** An impulse at viewport point (x, y) on `el` by something of `mass` (1: one spark) moving at (vx, vy) px/s, y down; `card`: the element that holds it, which takes 35 % of it. Nothing under reduced motion, and never on an element that is, or holds, a frame. */
export function hit(el: Element, x: number, y: number, vx: number, vy: number, mass: number, card?: Element | null): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  strike(el, x, y, vx, vy, mass, 1, !!card && card !== el);   // a part held by a card is a small part; an element alone is a card
  if (card && card !== el) strike(card, x, y, vx, vy, mass, 0.35, false);
}
