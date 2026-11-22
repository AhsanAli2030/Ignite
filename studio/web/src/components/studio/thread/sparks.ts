/**
 * The sparks every character plays with and throws, as the page draws them (play.css `.s-spark`): each character's manner of play (`MANNER`) and the
 * element of one spark. Read by the play (play.ts and its styles) and the throws (fling.ts), so neither imports the other for them.
 */
import type { Character } from '@/lib/studio/character';

export type Shape = 'pixel' | 'drop' | 'dab';
/** `g`: how hard its sparks fall (px/s²). `toss`: how high it throws, of the usual. `pace`: how soon the next trick comes, of the usual. `sway`: how much a tower leans. */
export const MANNER: Record<Character, { g: number; toss: number; pace: number; sway: number; shape: Shape; size: number }> = {
  cinder: { g: 1700, toss: 1, pace: 1, sway: 1, shape: 'pixel', size: 8 },        // a coal: quick, square sparks
  gather: { g: 1450, toss: 1.2, pace: 1, sway: 1.25, shape: 'drop', size: 11 },    // molten glass: round drops, thrown high, a little slow to fall
  bisque: { g: 1050, toss: 1.05, pace: .72, sway: 1.7, shape: 'dab', size: 12 },   // glazed clay: soft dabs that float, slow, and a tower that sways
};

/** One spark of `shape`, `d` px across, put on the page (the head of a throw is brighter). */
export function sparkEl(shape: Shape, d: number, head: boolean): HTMLElement {
  const e = document.createElement('i');
  e.className = head ? 's-spark s-spark--head' : 's-spark'; e.setAttribute('aria-hidden', 'true'); e.dataset.shape = shape; e.style.setProperty('--d', `${d}px`);
  document.body.append(e);
  return e;
}
