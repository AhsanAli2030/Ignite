/**
 * Where on a perch's top edge the creature can be without covering text or a control, and whether the edge can be seen at all
 * (a perch inside a scroller is clipped by the scroller's box).
 */
/** The canvas is this many CSS px square, and the body is drawn this tall in it. */
export const BOX = 170;
export const BODY_PX = 76;

export interface Box { l: number; t: number; r: number; b: number }
/** What it takes up above an edge: half its width, and its height from the edge up. */
export interface Foot { hw: number; hh: number }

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

const NOT_ITS_OWN = (e: Element) => !e.closest('.k-creature-layer') && e !== document.documentElement && e !== document.body;
let range: Range | null = null;

/** Text or a control is drawn at this point. */
function covered(x: number, y: number): boolean {
  const top = document.elementsFromPoint(x, y).find(NOT_ITS_OWN);
  if (!top) return false;
  if (top.closest(CONTROL)) return true;
  range ??= document.createRange();
  for (const n of top.childNodes) {
    if (n.nodeType !== 3 || !n.textContent?.trim()) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 2 && y <= r.bottom + 2) return true;
  }
  return false;
}

/**
 * How many of 40 points under the creature, if its middle were at x and its feet at edgeY, have text or a control.
 * ponytail: a 5 x 8 grid of elementsFromPoint (about 14 px apart: a line of text is never between two rows), so anything thinner than the grid's spacing (a caret, a hairline icon) can slip between the points,
 * and an element with pointer-events: none is not seen at all.
 * Upgrade: collect the obstacle rectangles of the perch's surroundings once per layout change and test against those.
 */
export function blockedAt(x: number, edgeY: number, f: Foot): number {
  let n = 0;
  for (let i = 0; i < 5; i++) for (let j = 0; j < 8; j++) if (covered(x + f.hw * (i / 2 - 1), edgeY - 6 - (f.hh - 6) * (j / 7))) n++;
  return n;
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

/** The clearest place on el's edge, as close to `from` as it can be (or to the perch's own hint): its x as an offset from the edge's left, and how much is under it there. */
export function seatFor(el: Element, from: number, f: Foot, chain = scrollersOf(el)): { px: number; n: number } {
  const r = el.getBoundingClientRect(), b = clipOf(chain), m = f.hw + 4;
  const lo = Math.max(r.left, b.l + 8) + m, hi = Math.min(r.right, b.r - 8) - m;
  if (hi < lo) { const x = (lo + hi) / 2; return { px: x - r.left, n: blockedAt(x, r.top, f) }; }
  const base = Math.min(hi, Math.max(lo, hint(el, lo, hi, r) ?? from));
  let best = { x: base, n: Infinity };
  const seenX = new Set<number>();
  for (let i = 0; i <= 16; i++) {
    for (const sign of i ? [1, -1] : [1]) {
      const x = Math.round(Math.min(hi, Math.max(lo, base + sign * i * 24)));
      if (seenX.has(x)) continue;
      seenX.add(x);
      const n = blockedAt(x, r.top, f);
      if (n === 0) return { px: x - r.left, n };
      if (n < best.n) best = { x, n };
    }
    if (seenX.size > 1 && base + i * 24 > hi && base - i * 24 < lo) break;
  }
  return { px: best.x - r.left, n: best.n };
}
