/**
 * Left alone (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.8, §11.5, §11.6): the ladder (calm, emotes, drowsy, asleep, waking)
 * and the picker of emotes, the same for every character, used by live.ts and the line of characters (lineup.ts). Pure: no DOM, no three.js. What
 * each emote, drowsy, asleep and waking look like is the character's own: its ways read `BodyFrame.rest`, `restT` and `emote`.
 */
import type { EmoteDef, EmoteNow, Rest } from './body';

/** The picks remembered: enough for the no-repeat rule of a character with up to 24 emotes. */
const HISTORY = 12;

/**
 * Picks the next emote from `defs`. By weight; never one of the last `floor(n / 2)` picks (so never the one just done); one that would not end in `room`
 * seconds (the time left before drowsy) is left out; the pointer-aware one (`EmoteDef.pointer`) wins when the pointer is near and moving and those rules
 * let it. Each pick has its own side, about ±18 % in size and ±14 % in speed (contract-gather §7). It names no kind (`kind` -1): only the body's ways
 * know how many kinds an emote has, so they pick one (Bisque's never the kind that emote had last time, contract-bisque §9; Gather's any of its kinds,
 * each as likely, contract-gather §7). Null: nothing may be picked now.
 *
 * Each emote is drawn by the square of its weight. The no-repeat rule evens the bag out (a frequent one is left out more often), so by plain weight a
 * weight-1 emote came up only 1.5 times as often as a weight-.5 one. Drawn by the square, how often each is seen follows its weight: over 200 000
 * picks, Gather's and Bisque's sets came within 12 % of their weights (Bisque's dance, the rarest, 20 % under).
 */
export function picker(defs: readonly EmoteDef[], rnd: () => number = Math.random) {
  const hist: string[] = [], keep = defs.length > 1 ? Math.max(1, defs.length >> 1) : 0;
  const recent = (id: string) => { for (let i = Math.max(0, hist.length - keep); i < hist.length; i++) if (hist[i] === id) return true; return false; };
  /** What the page has, for an emote that needs something there (`EmoteDef.needs`): the last `next` said. */
  let page: Partial<Record<NonNullable<EmoteDef['needs']>, boolean>> | undefined;
  const allowed = (d: EmoteDef, room: number) => d.weight > 0 && d.dur <= room && !recent(d.id) && (!d.needs || page?.[d.needs] !== false);
  const start = (d: EmoteDef): EmoteNow => {
    hist.push(d.id); if (hist.length > HISTORY) hist.shift();
    return { id: d.id, t: 0, dir: rnd() < .5 ? -1 : 1, size: .82 + .36 * rnd(), speed: .86 + .28 * rnd(), kind: -1 };
  };
  return {
    /**
     * The next emote (its clock at 0), or null. `room`: seconds it may take; `pointerNear`: the pointer is near and moving; `has`: what the page has (an
     * emote that needs what it has not is left out, contract-bisque §9; not said: all of it).
     */
    next(room: number, pointerNear: boolean, has?: Partial<Record<NonNullable<EmoteDef['needs']>, boolean>>): EmoteNow | null {
      page = has;
      if (pointerNear) for (const d of defs) if (d.pointer && allowed(d, room)) return start(d);
      let sum = 0;
      for (const d of defs) if (allowed(d, room)) sum += d.weight * d.weight;
      if (!(sum > 0)) return null;
      let r = rnd() * sum, last: EmoteDef | null = null;
      for (const d of defs) {
        if (!allowed(d, room)) continue;
        if (r < d.weight * d.weight) return start(d);
        r -= d.weight * d.weight; last = d;
      }
      return last && start(last);   // (rounding left r a hair over the last one's share)
    },
  };
}

/** Explicit activity starts the idle clock over; a pointer move only holds it at this fraction of `dozeAfter` (60 s of 120, §11.6). */
const HOLD = .5;
/** Seconds of waking, from asleep and from drowsy: the longest of the characters' own wake-ups (Bisque's boot, 3.1 s; Gather's start, 1.9 s). */
const WAKE: Record<'asleep' | 'drowsy', number> = { asleep: 3.1, drowsy: 1.9 };
/** A time on the ladder counts as reached a hair early: steps of a frame do not sum to a round number of seconds. */
const EPS = 1e-9;

/**
 * The ladder, on one idle clock `t` (seconds). Its thresholds are fractions of `dozeAfter()` (ms, read on every step; asleep at 1): calm until
 * `emoteAt` (1/6: 20 s of 120), then an emote every `gap` (a fraction picked between the two; 12 to 25 s start to start, and never sooner than the last
 * one's length and 1.2 s), drowsy at `drowsyAt` (.75: 90 s), asleep at 1 (2 min). A compressed `dozeAfter` (the playground's 3 s) compresses all of it.
 * `first`: when the first emote comes (default `emoteAt`; the line of characters jitters it, so two characters do not start together).
 *
 * The two clocks (§11.6). `wake()` is explicit activity (a press, a key, scroll, typing, every Studio call): the clock goes back to 0, and a drowsy or
 * sleeping character wakes. `pointer()` is a pointer move, presence: a drowsy or sleeping character wakes back to the emote phase (`t = emoteAt`);
 * otherwise the clock is held at no more than half of `dozeAfter`, so someone moving the pointer never sees it fall asleep.
 */
export function ladder(dozeAfter: () => number, o: { emoteAt?: number; drowsyAt?: number; gap?: [number, number]; first?: [number, number]; rnd?: () => number } = {}) {
  const emoteAt = o.emoteAt ?? 1 / 6, drowsyAt = o.drowsyAt ?? .75, gap = o.gap ?? [.1, 25 / 120], first = o.first ?? [emoteAt, emoteAt], rnd = o.rnd ?? Math.random;
  const D = () => dozeAfter() / 1000, between = (r: readonly [number, number]) => r[0] + (r[1] - r[0]) * rnd();
  /** `nextAt`: when the next emote is due, as a fraction of `dozeAfter` (so `dozeAfter` is not read before the first step, and a new one rescales it). */
  let t = 0, rest: Rest = 'awake', restT = 0, from: 'asleep' | 'drowsy' = 'asleep', held = false, nextAt = between(first);
  /** What `step` answers: one object, written on every step. `room`: seconds before drowsy, less .3 (an emote longer than that is not started). */
  const out: { rest: Rest; restT: number; emoteDue: boolean; room: number } = { rest, restT, emoteDue: false, room: 0 };
  const go = (r: Rest) => { rest = r; restT = 0; };
  const rouse = () => { if (rest === 'drowsy' || rest === 'asleep') { from = rest; go('waking'); } };
  return {
    /** Seconds on the idle clock. */
    get t() { return t; },
    /**
     * `dt` seconds on. `free`: nothing holds it (no work, speech, trip, hand, play). Held, and while it wakes (so a compressed ladder is not over before
     * its wake-up is), the clock does not run. `emoting`: an emote plays (drowsy waits for it to end, and no other is due). `sleep`: Studio has put it
     * to sleep (the `asleep` mood): asleep, whatever else happens, until it lets go.
     */
    step(dt: number, free = true, emoting = false, sleep = false) {
      restT += dt;
      if (rest !== 'waking') { if (free) t += dt; }
      else if (restT >= WAKE[from]) { const over = restT - WAKE[from]; go('awake'); restT = over; if (free) t += over; }   // awake: the clock runs on from here
      const d = D();
      if (sleep) { held = true; if (rest !== 'asleep') go('asleep'); }
      else if (held) { held = false; t = 0; nextAt = between(first); rouse(); }   // let go: it wakes in its own way, and the clock starts over
      if (rest === 'awake' && free && !emoting && t >= drowsyAt * d - EPS) go('drowsy');
      if (rest === 'drowsy' && t >= d - EPS) go('asleep');
      out.rest = rest; out.restT = restT;
      out.emoteDue = rest === 'awake' && free && !emoting && t >= nextAt * d - EPS;
      out.room = drowsyAt * d - t - .3;
      return out;
    },
    /** Explicit activity: the clock starts over, and a drowsy or sleeping character wakes in its own way (a wake already under way plays out). True when it woke one. */
    wake() {
      t = 0; nextAt = between(first);
      const was = rest;
      if (!held) rouse();
      return rest !== was;
    },
    /** A pointer move. True when it woke a drowsy or sleeping character. */
    pointer() {
      if (held) return false;
      if (rest === 'drowsy' || rest === 'asleep') { t = emoteAt * D(); nextAt = emoteAt + between(gap); rouse(); return true; }
      t = Math.min(t, HOLD * D());
      return false;
    },
    /** An emote `dur` seconds long started now (0: none could be picked): the next is due a gap after this one started. */
    played(dur: number) { const d = D(); nextAt = (t + Math.max(between(gap) * d, dur > 0 ? dur + 1.2 : 0)) / d; },
  };
}
export type Ladder = ReturnType<typeof ladder>;
