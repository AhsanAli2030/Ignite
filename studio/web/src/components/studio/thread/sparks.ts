/**
 * The sparks every character plays with and throws, as the page draws them (play.css `.s-spark`): each character's manner of play (`MANNER`) and the
 * element of one spark. Read by the play (play.ts and its styles) and the throws (fling.ts), so neither imports the other for them.
 */
import type { Heat } from '@/creature/body';
import type { Character } from '@/lib/studio/character';
import { HEAT } from '@/lib/studio/heat';

/** The colour of a spark's own light: the heat's glow a quarter of the way to its spark (contract-gather §2 `HOTL`), byte by byte. */
export const hot = (h: Heat): string => '#' + [1, 3, 5].map((i) => {
  const a = parseInt(h.glow[0].slice(i, i + 2), 16), b = parseInt(h.spark.slice(i, i + 2), 16);
  return Math.round(a + (b - a) * .25).toString(16).padStart(2, '0');
}).join('');

export type Shape = 'pixel' | 'drop' | 'dab' | 'flame';
/** `g`: how hard its sparks fall (px/s²). `toss`: how high it throws, of the usual. `pace`: how soon the next trick comes, of the usual. `sway`: how much a tower leans. */
export const MANNER: Record<Character, { g: number; toss: number; pace: number; sway: number; shape: Shape; size: number }> = {
  cinder: { g: 1700, toss: 1, pace: 1, sway: 1, shape: 'pixel', size: 8 },        // a coal: quick, square sparks
  gather: { g: 1450, toss: 1.2, pace: 1, sway: 1.25, shape: 'drop', size: 11 },    // molten glass: round drops, thrown high, a little slow to fall
  bisque: { g: 1050, toss: 1.05, pace: .72, sway: 1.7, shape: 'dab', size: 10 },   // glazed clay: soft dabs that float, slow, and a tower that sways (size 10, not 12: beside the 76 px body its rings read heavy at 12; spec §11.6)
  flare: { g: 1300, toss: 1.3, pace: 1.15, sway: 1.1, shape: 'flame', size: 11 },   // living flame: small tongues of fire, thrown high and quickly, light on the way down
};

/**
 * A shape's own colour where the room's would not do (play.css `--tint`): Gather's drops are its spark blue, because the room's `--amber` reads teal at a
 * drop's edge (contract-gather §2, "CSS tint"); Flare's tongues are its own gold. The others are the room's.
 */
const TINT: Partial<Record<Shape, string>> = { drop: hot(HEAT.gather), flame: hot(HEAT.flare) };

/** One spark of `shape`, `d` px across, put on the page (the head of a throw is brighter). */
export function sparkEl(shape: Shape, d: number, head: boolean): HTMLElement {
  const e = document.createElement('i'), tint = TINT[shape];
  e.className = head ? 's-spark s-spark--head' : 's-spark'; e.setAttribute('aria-hidden', 'true'); e.dataset.shape = shape; e.style.setProperty('--d', `${d}px`);
  if (tint) e.style.setProperty('--tint', tint);
  document.body.append(e);
  return e;
}
