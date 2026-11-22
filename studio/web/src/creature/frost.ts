/**
 * What Gather draws on the page beside its canvas, the same way in both places that draw a body (the stage, stage.ts, and the line of characters,
 * components/studio/characters/lineup.ts): its frosted backdrop (contract-gather §3.4), one element with a backdrop blur under the glass, placed on the
 * outline the body drew (`CreatureBody.frost`); and the bits an emote has in the air outside the body (`CreatureBody.bits`: Gather's spark to itself),
 * which would be cut off at the edge of the body's small canvas (code-map H20).
 *
 * The backdrop blur sees the page only if no ancestor of the element is a backdrop root: no clip-path, filter, mask, blend mode or opacity under 1
 * (contract-gather H1). Its owner keeps those off its ancestors; an opacity of its own is fine.
 */
import type { CreatureBody, Heat } from './body';

/** A hex colour `k` of the way from `a` to `b`, byte by byte in sRGB (contract-gather §2: `mix`). */
export const mixHex = (a: string, b: string, k: number) => {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  return '#' + [16, 8, 0].map((s) => Math.round(((x >> s) & 255) + (((y >> s) & 255) - ((x >> s) & 255)) * k).toString(16).padStart(2, '0')).join('');
};

/** The size the element was laid out at (px per world unit) and the transform last written. A change of size is drawn by the transform, not by layout. */
const frosts = new WeakMap<HTMLElement, { u0: number; tf: string; a: string }>();

/**
 * Places `el` on `frost` (world units, as drawn) for a body whose middle is at (cx, cy) in `el`'s parent's px, drawn at `unit` px per world unit. Sets
 * only what it owns (size, shape, the blur, the transform, the opacity): where `el` is in the page (its position, its layer) is its owner's.
 */
export function placeFrost(el: HTMLElement, frost: NonNullable<CreatureBody['frost']>, unit: number, cx: number, cy: number): void {
  let s = frosts.get(el);
  if (!s || unit > s.u0 * 2 || unit < s.u0 * .5) {   // laid out once at this size; the transform scales it from there
    frosts.set(el, s = { u0: unit, tf: '', a: '' });
    const blur = (2.1 * unit / 120 * 5).toFixed(2);   // the prototype's 5 px at a 120 px body, scaled with the body (spec §11.6, contract-gather D4): 3.2 px at 76 px
    const st = el.style;
    st.width = `${(2 * frost.rx * unit).toFixed(2)}px`; st.height = `${(2 * frost.ry * unit).toFixed(2)}px`;
    st.borderRadius = '50% 50% 50% 50% / 60% 60% 40% 40%'; st.transformOrigin = '50% 50%'; st.willChange = 'transform'; st.pointerEvents = 'none';
    st.setProperty('backdrop-filter', `blur(${blur}px) saturate(1.2)`); st.setProperty('-webkit-backdrop-filter', `blur(${blur}px) saturate(1.2)`);
  }
  if (el.hidden) el.hidden = false;
  // its squash and its roll, about its middle, y flipped to the page's down (gather.js:803-806); `k` scales it from the size it was laid out at
  const k = unit / s.u0, r = frost.roll, c = Math.cos(r) * k, n = Math.sin(r) * k;
  const tf = `matrix(${(c * frost.sx).toFixed(4)},${(-n * frost.sx).toFixed(4)},${(n * frost.sy).toFixed(4)},${(c * frost.sy).toFixed(4)},${(cx + frost.x * unit - frost.rx * s.u0).toFixed(2)},${(cy - frost.y * unit - frost.ry * s.u0).toFixed(2)})`;
  if (tf !== s.tf) { s.tf = tf; el.style.transform = tf; }
  const a = frost.a >= .999 ? '1' : frost.a.toFixed(3);
  if (a !== s.a) { s.a = a; el.style.opacity = a; }
}

/**
 * Sets the colours `placeBits` draws in on `el` (the layer the bits go in), from the body's heat: its spark's own blue, never the room's (the room may
 * be another character's). Called when the body changes, not each frame.
 */
export function tintBits(el: HTMLElement, heat: Heat): void {
  el.style.setProperty('--tint', mixHex(heat.glow[0], heat.spark, .25));   // contract-gather §2 HOTL: the room's --amber goes teal when a dim spark is drawn
  el.style.setProperty('--ember', heat.glow[1]); el.style.setProperty('--spark', heat.ramp[5]);
}

/** The elements drawn in each layer, the size each was made at (`d` px), and the transform and opacity last written to each. */
const layers = new WeakMap<HTMLElement, { els: HTMLElement[]; d0: number[]; tf: string[]; op: string[]; shown: number }>();
const BIT = 'position:absolute;left:0;top:0;border-radius:50%;pointer-events:none;will-change:transform,opacity;opacity:0;'
  + 'background:radial-gradient(circle at 34% 30%,#fff 0 16%,var(--spark) 42%,var(--tint,var(--ember)) 100%);box-shadow:0 0 0 1.5px var(--ember),0 0 14px 3px var(--ember)';

/**
 * Draws `bits` (world units, as drawn) in `el`, a layer of its own over the body, for a body whose middle is at (cx, cy) in `el`'s px, drawn at `unit` px
 * per world unit. Each bit is Gather's spark as the play draws one (contract-gather §4.3, the head of a drop). No bits (an empty list, or none): `el`
 * shows nothing. Elements are made the first time a bit needs one and kept.
 */
export function placeBits(el: HTMLElement, bits: NonNullable<CreatureBody['bits']>, unit: number, cx: number, cy: number): void {
  let s = layers.get(el);
  const n = bits?.length ?? 0;
  if (!s) { if (!n) return; layers.set(el, s = { els: [], d0: [], tf: [], op: [], shown: 0 }); }
  for (let i = 0; i < n; i++) {
    const b = bits[i];
    let e = s.els[i];
    if (!e) {
      e = document.createElement('i'); e.setAttribute('aria-hidden', 'true');
      e.style.cssText = `${BIT};width:${b.d}px;height:${b.d}px;margin:${-b.d / 2}px 0 0 ${-b.d / 2}px`;
      el.append(e); s.els[i] = e; s.d0[i] = b.d; s.tf[i] = ''; s.op[i] = '0';
    }
    const tf = `translate3d(${(cx + b.at[0] * unit).toFixed(1)}px,${(cy - b.at[1] * unit).toFixed(1)}px,0) scale(${(b.d / s.d0[i]).toFixed(3)})`, op = b.a.toFixed(3);
    if (tf !== s.tf[i]) { s.tf[i] = tf; e.style.transform = tf; }
    if (op !== s.op[i]) { s.op[i] = op; e.style.opacity = op; }
  }
  for (let i = n; i < s.shown; i++) { s.op[i] = '0'; s.els[i].style.opacity = '0'; }   // what it drew last time and does not now
  s.shown = n;
  if (el.hidden && n) el.hidden = false;
}
