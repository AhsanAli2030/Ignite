/**
 * Left alone (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.8, §11.5, §11.6): the ladder (calm, emotes, drowsy, asleep, waking)
 * and the picker of emotes, the same for every character, used by live.ts and the line of characters. Pure: no DOM, no three.js.
 *
 * Not built yet: the picker picks nothing, and the ladder is today's doze (asleep once `dozeAfter` has passed with nothing holding it).
 */
/* eslint-disable @typescript-eslint/no-unused-vars -- the stubs take the arguments of the real calls */
import type { EmoteDef, EmoteNow, Rest } from './body';

/** Picks the next emote from `defs`: by weight, never one of the last few, the pointer-aware one when the pointer is near and moving. `room`: seconds before drowsy (one that would not end by then is left out). */
export function picker(defs: readonly EmoteDef[], rnd: () => number = Math.random): { next(room: number, pointerNear: boolean): EmoteNow | null } {
  return { next: () => null };
}

/**
 * The ladder. Its thresholds are fractions of `dozeAfter()` (asleep at 1): emotes from `emoteAt` (1/6: 20 s of 120), `gap` apart (a fraction picked
 * between the two; [.1, 25/120]: 12 to 25 s), drowsy at `drowsyAt` (.75: 90 s). A compressed `dozeAfter` (the playground's 3 s) compresses all of it.
 * `step`: `idleMs` since the last activity, `free`: nothing holds it (no work, speech, hand, trip). `wake()`: an activity woke it.
 */
export function ladder(dozeAfter: () => number, o: { emoteAt?: number; drowsyAt?: number; gap?: [number, number] } = {}) {
  return {
    step(dt: number, idleMs: number, free: boolean): { rest: Rest; restT: number; emoteDue: boolean } {
      return { rest: free && idleMs > dozeAfter() ? 'asleep' : 'awake', restT: 0, emoteDue: false };
    },
    wake() {},
  };
}
