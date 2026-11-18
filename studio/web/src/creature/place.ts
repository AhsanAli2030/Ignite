/**
 * How much room there is above a perch's top edge for the creature (up to the text or control over it), where on the edge there is most, and whether the edge
 * can be seen at all (a perch inside a scroller is clipped by the scroller's box).
 */
/** The canvas is this many CSS px square, and the body is drawn this tall in it. */
export const BOX = 170;
export const BODY_PX = 76;

export interface Box { l: number; t: number; r: number; b: number }
/** What it takes up above an edge: half its width, and its height from the edge up (with a gap over its head). */
export interface Foot { hw: number; hh: number }
/** How far a hop lifts it at most, in px: room is measured this far above a whole body, so a hop never goes above it. */
const HOP = 50;

export const CONTROL = 'a[href], button, input, textarea, select, summary, label, [role="button"], [role="tab"], [role="link"], [role="menuitem"], [contenteditable=""], [contenteditable="true"], [tabindex]:not([tabindex="-1"])';
export const TEXT_FIELD = 'textarea, input:not([type]), input[type="text"], input[type="search"], [contenteditable=""], [contenteditable="true"]';

/** The ancestors that clip what is inside them. */
export function scrollersOf(el: Element): Element[] {
  const out: Element[] = [];
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (/auto|scroll|hidden|clip/.test(s.overflowX + s.overflowY)) out.push(p);
  }
  return out;
}

/** The window, cut down by each clipping ancestor. */
export function clipOf(chain: Element[]): Box {
  const b: Box = { l: 0, t: 0, r: innerWidth, b: innerHeight };
  for (const e of chain) { const r = e.getBoundingClientRect(); b.l = Math.max(b.l, r.left); b.t = Math.max(b.t, r.top); b.r = Math.min(b.r, r.right); b.b = Math.min(b.b, r.bottom); }
  return b;
}

/** Its top edge can be seen: the edge is inside the box that clips it, with room for the creature's feet. */
export function seen(el: Element, chain = scrollersOf(el)): boolean {
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const b = clipOf(chain);
  return r.top > b.t + 30 && r.top < b.b + 10 && r.right > b.l + 20 && r.left < b.r - 20;
}

/* (a dialog and its scrim, the command menu: they are a layer above the creature, which stays where it stands under them. Only what is on the page with it is in its way) */
const NOT_ITS_OWN = (e: Element) => !e.closest('.k-creature-layer, .k-dialog, .k-cmdk, .k-cmdk__scrim') && e !== document.documentElement && e !== document.body;
let range: Range | null = null;

/** Text or a control is drawn at this point (a control the perch is in is its seat, not in the way). */
function covered(x: number, y: number, perch?: Element): boolean {
  const top = document.elementsFromPoint(x, y).find(NOT_ITS_OWN);
  if (!top) return false;
  const ctl = top.closest(CONTROL);
  // a separator (the pane splitter) is a thin full-height handle, grabbed anywhere along it: nothing Gather could be said to cover
  if (ctl && ctl.getAttribute('role') !== 'separator' && !(perch && ctl.contains(perch))) return true;
  range ??= document.createRange();
  for (const n of top.childNodes) {
    if (n.nodeType !== 3 || !n.textContent?.trim()) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 2 && y <= r.bottom + 2) return true;
  }
  return false;
}

/**
 * A perch the page cannot look into (the stand-in for a part of a framed app, which is another document) can say how much clear room there is above its edge at x
 * (px; the app measured it): that stands in for the page's own sampling there. `undefined`: the page's own sampling applies (nothing is known at that x).
 */
const clearance = new WeakMap<Element, (x: number) => number | undefined>();
export function setClearance(el: Element, give: ((x: number) => number | undefined) | null) { if (give) clearance.set(el, give); else clearance.delete(el); }

/**
 * How high the clear space above an edge goes at x, in px: up to the lowest text or control over five points across the creature (found to the pixel), or to `top`
 * (the window's, or the scroller's), and no more than a whole body and a hop (`f.hh + HOP`).
 * ponytail: a column of elementsFromPoint every 14 px (a line of text is never between two rows), so anything thinner than that (a caret, a hairline icon) can slip between the points,
 * and an element with pointer-events: none is not seen at all.
 * Upgrade: collect the obstacle rectangles of the perch's surroundings once per layout change and test against those.
 */
export function roomAt(x: number, edgeY: number, f: Foot, top = 0, perch?: Element): number {
  top = Math.max(top, +(perch?.getAttribute('data-cinder-top') ?? 0) || 0);   // `data-cinder-top`: px under the window's top the body keeps clear of (a perch near it: never cut by the window)
  let room = Math.max(0, Math.min(f.hh + HOP, edgeY - top));
  const give = perch && clearance.get(perch);
  for (let i = 0; i < 5 && room > 0; i++) {
    const cx = x + f.hw * (i / 2 - 1);
    const told = give?.(cx);
    if (told !== undefined) { room = Math.min(room, Math.max(0, told)); continue; }
    let lo = 0;
    for (let h = Math.min(6, room); lo < room; h = Math.min(room, h + 14)) {
      if (!covered(cx, edgeY - h, perch)) { lo = h; continue; }
      let hi = h;
      while (hi - lo > 1) { const m = (lo + hi) / 2; if (covered(cx, edgeY - m, perch)) hi = m; else lo = m; }
      room = lo;
    }
  }
  return room;
}

/** `data-cinder-perch`: "left", "center", "right", or an offset in px (negative from the right). Where it likes to be on the edge. */
function hint(el: Element, lo: number, hi: number, r: DOMRect): number | null {
  const v = el.getAttribute('data-cinder-perch');
  if (v === 'left') return lo;
  if (v === 'center') return (lo + hi) / 2;
  if (v === 'right') return hi;
  const n = v === null || v === '' ? NaN : Number(v);
  return Number.isNaN(n) ? null : n >= 0 ? r.left + n : r.right + n;
}

/** The place on el's edge with the most room, as close to `from` as it can be (or to the perch's own hint): its x as an offset from the edge's left, and the room there. One where all of it fits wins. */
export function seatFor(el: Element, from: number, f: Foot, chain = scrollersOf(el)): { px: number; room: number } {
  const r = el.getBoundingClientRect(), b = clipOf(chain), m = f.hw + 4;
  const lo = Math.max(r.left, b.l + 8) + m, hi = Math.min(r.right, b.r - 8) - m;
  if (hi < lo) { const x = (lo + hi) / 2; return { px: x - r.left, room: roomAt(x, r.top, f, b.t, el) }; }
  const base = Math.min(hi, Math.max(lo, hint(el, lo, hi, r) ?? from));
  let best = { x: base, room: -1 };
  const seenX = new Set<number>();
  for (let i = 0; i <= 16; i++) {
    for (const sign of i ? [1, -1] : [1]) {
      const x = Math.round(Math.min(hi, Math.max(lo, base + sign * i * 24)));
      if (seenX.has(x)) continue;
      seenX.add(x);
      const room = roomAt(x, r.top, f, b.t, el);
      if (room >= f.hh) return { px: x - r.left, room };
      if (room > best.room) best = { x, room };
    }
    if (seenX.size > 1 && base + i * 24 > hi && base - i * 24 < lo) break;
  }
  return { px: best.x - r.left, room: best.room };
}
