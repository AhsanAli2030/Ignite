/**
 * The crew's flight (2026-11-26 film plan §A.3): how a member flies out of the person's character to the page it works on (the burst, and every member that
 * joins later), or hops from one page to another. One curve for the 3D crew (crew.ts) and for Cinder where 3D can't be drawn (crew-layer.tsx), so both fly
 * alike: its time grows with the square root of the distance (a long throw is not a slow one), the travel eases out (fast off the hand, settling onto the
 * page), the arc peaks early (`APEX`: up quickly, a longer fall into the landing), the body grows from a spark to its size along the way, and it lands with a
 * squash as strong as the speed it comes down at. No three.js here: the page's own code reads it.
 */

/** Where along its way (0 to 1) a flight is at its highest. */
export const APEX = .42;
/** How small a member sets off (of its size), and how far along its flight it has grown to its size. */
export const SPARK = .35, GROWN = .8;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** How long (s) a flight over `d` px takes; a hop from page to page is shorter. */
export const flightTime = (d: number, hop = false) => (hop ? clamp(.28 + Math.sqrt(d) * .013, .32, .62) : clamp(.4 + Math.sqrt(d) * .022, .55, 1.05));

/** How high (px) a flight over `d` px arcs, at most `room` (the space over where it sets off and lands, so it stays on the canvas). */
export const flightPeak = (d: number, room: number, hop = false) => clamp(Math.min(hop ? 22 + d * .14 : 58 + d * .2, room), hop ? 18 : 14, hop ? 96 : 210);

export type FlightPoint = {
  /** How far along the travel (0 to 1, eased out): the place is `from + (to − from) · k`. */
  k: number;
  /** Its height over the line it travels along (px), and how fast that changes (px per unit of `u`, up positive). */
  air: number; dAir: number;
  /** How fast the travel goes (per unit of `u`). */
  dk: number;
  /** Its size, of its full size (it grows from a spark along a flight; a hop keeps it). */
  grow: number;
};

/** The flight `u` (0 to 1) of the way along, arcing `peak` px high. */
export function flightAt(u: number, peak: number, grows = true): FlightPoint {
  const x = clamp(u, 0, 1), e = 2.2;
  const k = 1 - (1 - x) ** e, dk = e * (1 - x) ** (e - 1);
  let air: number, dAir: number;
  if (x <= APEX) { const r = x / APEX; air = peak * (1 - (1 - r) ** 2); dAir = peak * 2 * (1 - r) / APEX; }
  else { const r = (x - APEX) / (1 - APEX); air = peak * (1 - r * r); dAir = -peak * 2 * r / (1 - APEX); }
  const g = clamp(x / GROWN, 0, 1);
  return { k, air, dAir, dk, grow: grows ? SPARK + (1 - SPARK) * (1 - (1 - g) ** 3) : 1 };
}

/** How fast (px/s) a flight `dur` s long arcing `peak` px high comes down onto its page: the landing's squash. */
export const landingSpeed = (peak: number, dur: number) => (2 * peak) / ((1 - APEX) * Math.max(.05, dur));

/**
 * The launches of a wave, after its wind-up: one after another, the first apart by `FIRST_GAP` ms and each a little sooner than the one before (never under
 * `LAST_GAP`), the nearest first. `n` members: their moments, from `start`.
 */
export const FIRST_GAP = 110, LAST_GAP = 70;
export function launches(start: number, n: number): number[] {
  const out: number[] = [];
  let at = start;
  for (let i = 0; i < n; i++) { if (i) at += Math.max(LAST_GAP, FIRST_GAP - (i - 1) * 8); out.push(at); }
  return out;
}
