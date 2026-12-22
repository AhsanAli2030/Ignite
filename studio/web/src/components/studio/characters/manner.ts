/**
 * A character's manner (docs/superpowers/specs/2026-11-18-studio-characters-design.md §3): what makes Bisque calm and
 * upright when the same behaviour drives them all. The behaviour hands every body the same kind of frame (creature/body.ts `BodyFrame`); a
 * manner shapes that frame before the body draws it. `withManner` wraps a body and is itself a `CreatureBody`, so it goes wherever a body goes:
 * the page's creature (hooks/use-cinder.ts) and the line of characters (lineup.ts). Nothing in the creature's own code knows of it.
 *
 * It reads and writes `BodyFrame` fields by name: if that contract changes, this file is the one to look at (the design's merge notes).
 */
import { newFrame, type BodyFrame, type CreatureBody, type CreatureName, type CueKind, type EmoteDef, type Vec3 } from '@/creature/body';
import { bisqueWays } from './bisque-ways';
import { flareWays } from './flare-ways';
import { gatherWays } from './gather-ways';

/**
 * A character's own ways: its emotes, its trip, and how it shapes each frame beyond the numbers of its manner (an emote, drowsy, asleep and
 * waking, a head that turns first, its answer to the page's cues). Made once for each body it is worn by, so its state is that body's own.
 */
export interface Ways {
  readonly emotes: readonly EmoteDef[];
  readonly trip?: CreatureBody['trip'];
  /** Its driver's own numbers (`CreatureBody.drive`). */
  readonly drive?: CreatureBody['drive'];
  /** After the manner's own shaping. It reads `f`, the frame the behaviour made (`rest`, `emote`, `cue`, `trip`, `aim`, `reach`), and may write any field of `out`, the frame the body draws. */
  shape(out: BodyFrame, f: BodyFrame, dt: number): void;
}

export interface Manner {
  /** Seconds its head and its eyes are behind what they turn to (0: at once). */
  lag: number;
  /** How much of a hop shows (1: all of it). */
  hop: number;
  /** How much of the squash and stretch shows. */
  squash: number;
  /** A landing shakes it: how hard (0: not at all). */
  thud: number;
  /** Heat: how much of it shows, what it never goes under, and the seconds it takes to lose it once it has it. */
  heat: { gain: number; floor: number; cool: number };
  /** Added to its smile: below zero it is gruff. */
  smile: number;
  /** Radians its head tips toward what it looks at, for a look all the way to one side. */
  tilt: number;
  /** At rest it turns from side to side: radians, and turns a second. */
  sway: { by: number; hz: number };
  /** How much of a lean shows (below 1 it keeps itself upright). */
  upright: number;
  /** How far out its hands are held (1: where the pose puts them). A hand the page has asked for (`BodyFrame.reach`) goes where it was asked. */
  reach: number;
  /** Its own ways (`Ways`), made for each body that wears this manner. */
  ways?: () => Ways;
}

/**
 * Gather is the measure the behaviour was written to: its manner changes nothing (every number is the one that leaves the frame as it is; `cool` 0 is
 * no heat held), and only its ways are its own. Bisque is calm and upright. Flare is light and quick, never cold (its heat has a floor: a flame
 * always burns), and its hops are high and loose.
 */
export const MANNERS: Record<CreatureName, Manner> = {
  gather: { lag: 0, hop: 1, squash: 1, thud: 0, heat: { gain: 1, floor: 0, cool: 0 }, smile: 0, tilt: 0, sway: { by: 0, hz: 0 }, upright: 1, reach: 1, ways: gatherWays },
  bisque: { lag: .05, hop: .6, squash: .7, thud: 0, heat: { gain: .55, floor: .02, cool: 1 }, smile: .06, tilt: .16, sway: { by: .13, hz: .07 }, upright: .45, reach: .88, ways: bisqueWays },
  flare: { lag: 0, hop: 1.1, squash: 1.15, thud: 0, heat: { gain: .82, floor: .2, cool: .5 }, smile: .08, tilt: .06, sway: { by: .05, hz: .11 }, upright: 1, reach: 1, ways: flareWays },
};
const CUES: readonly CueKind[] = ['blink', 'open', 'shut', 'recoil', 'wind', 'joy', 'wide', 'dip', 'twitch'];

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** `c` moved toward `t`, most of the way in `sec` seconds, whatever the frame rate. No time at all: there at once. */
const toward = (c: number, t: number, sec: number, dt: number) => (sec <= 0 ? t : c + (t - c) * (1 - Math.exp(-dt / sec)));

/**
 * `body`, drawn in `m`'s manner. It owns `body`: disposing of it disposes of the body. `drawn` is the frame the body was last given (what its heat and
 * its lift really were). Every field of the frame is handed on, and every member a body may have is read from the body as it is now (getters;
 * `emotes`, `trip` and `drive` from its ways first): a field or a member that is not handed on here is lost to every character that wears a manner.
 */
export function withManner(body: CreatureBody, m: Manner): CreatureBody & { readonly drawn: BodyFrame } {
  const g = newFrame(), ways = m.ways?.();
  let turn = 0, pitch = 0, lx = 0, ly = 0, held = 0, was = 0, thud = 0, first = true;
  return {
    object: body.object,
    size: body.size,
    heat: body.heat,
    drawn: g,
    setLight: body.setLight?.bind(body),
    get emotes() { return ways?.emotes ?? body.emotes; },
    get trip() { return ways?.trip ?? body.trip; },
    get drive() { return ways?.drive ?? body.drive; },
    get top() { return body.top; },
    get mouth() { return body.mouth; },
    get palms() { return body.palms; },
    get frost() { return body.frost; },
    get lights() { return body.lights; },
    get knock() { return body.knock; },
    get bits() { return body.bits; },
    draw(f) {
      const dt = f.dt;
      if (first) { turn = f.turn; pitch = f.pitch; lx = f.look[0]; ly = f.look[1]; held = f.heat; first = false; }
      // what it turns to, a beat late
      turn = toward(turn, f.turn, m.lag, dt); pitch = toward(pitch, f.pitch, m.lag, dt);
      lx = toward(lx, f.look[0], m.lag * .6, dt); ly = toward(ly, f.look[1], m.lag * .6, dt);
      // heat it has is kept for a while (none kept: it follows the frame's)
      held = m.heat.cool > 0 ? Math.max(f.heat, held - dt / m.heat.cool) : f.heat;
      // a landing: the hop came down to nothing this frame
      if (m.thud && was > .02 && f.hop <= .02) thud = 1;
      was = f.hop;
      thud = Math.max(0, thud - dt * 3.2);
      const still = f.time === 0;   // reduced motion holds the time at 0: nothing here moves by itself then

      g.dt = dt; g.time = f.time;
      g.open = f.open; g.look[0] = lx; g.look[1] = ly;
      g.smile = clamp(f.smile + m.smile, -1, 1); g.droop = f.droop; g.arc = f.arc; g.mouth = f.mouth; g.mouthWide = f.mouthWide; g.breathe = f.breathe;
      g.heat = clamp(m.heat.floor + m.heat.gain * held, 0, 1);
      g.turn = turn + (still ? 0 : Math.sin(f.time * TAU * m.sway.hz) * m.sway.by * (1 - f.breathe));
      g.pitch = pitch;
      g.roll = f.roll * m.upright + m.tilt * lx + (still ? 0 : Math.sin(thud * 22) * .05 * thud * m.thud);
      g.hop = f.hop * m.hop;
      g.lift = m.hop === 1 ? f.lift : f.lift - f.hop + g.hop;
      g.squash = f.squash * m.squash - .45 * thud * m.thud;
      for (let i = 0; i < 2; i++) {
        const h: Vec3 = f.hands[i], a: Vec3 = f.aim[i], k = f.reach[i] ? 1 : m.reach;
        g.hands[i][0] = h[0] * k; g.hands[i][1] = h[1]; g.hands[i][2] = h[2];
        g.aim[i][0] = a[0] * k; g.aim[i][1] = a[1]; g.aim[i][2] = a[2];
        g.reach[i] = f.reach[i];
      }
      g.pose = f.pose; g.carried = f.carried;
      // what the manner does not shape, handed on as it is: the ladder, an emote, a trip, the page's cues, the ways' fields, the character's own
      g.gaze = f.gaze; g.rest = f.rest; g.restT = f.restT; g.woke = f.woke; g.emote = f.emote; g.trip = f.trip;
      for (const c of CUES) { g.cue[c] = f.cue[c]; g.cue.v[c] = f.cue.v[c]; }
      g.cue.dir = f.cue.dir;
      g.lid = f.lid; g.dim = f.dim; g.glow = f.glow; g.shiver = f.shiver;
      g.head.turn = f.head.turn; g.head.lean = f.head.lean; g.head.hatch = f.head.hatch; g.head.light = f.head.light;
      Object.assign(g.own, f.own);
      ways?.shape(g, f, dt);
      body.draw(g);
    },
    dispose: () => body.dispose(),
  };
}
