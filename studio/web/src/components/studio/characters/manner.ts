/**
 * A character's manner (docs/superpowers/specs/2026-11-18-studio-characters-design.md §3): what makes Clinker slow and heavy and Bisque calm and
 * upright when the same behaviour drives them all. The behaviour hands every body the same kind of frame (creature/body.ts `BodyFrame`); a
 * manner shapes that frame before the body draws it. `withManner` wraps a body and is itself a `CreatureBody`, so it goes wherever a body goes:
 * the page's creature (hooks/use-cinder.ts) and the line of characters (lineup.ts). Nothing in the creature's own code knows of it.
 *
 * It reads and writes `BodyFrame` fields by name: if that contract changes, this file is the one to look at (the design's merge notes).
 */
import type { BodyFrame, CreatureBody, Vec3 } from '@/creature/body';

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
  /** How far out its hands are held (1: where the pose puts them). */
  reach: number;
}

/** Gather is the measure the behaviour was written to: it has no manner but its own. */
export const MANNERS: { clinker: Manner; bisque: Manner } = {
  clinker: { lag: .22, hop: .35, squash: .5, thud: 1, heat: { gain: 1, floor: .05, cool: 2.8 }, smile: -.18, tilt: 0, sway: { by: 0, hz: 0 }, upright: .7, reach: 1.04 },
  bisque: { lag: .05, hop: .6, squash: .7, thud: 0, heat: { gain: .55, floor: .02, cool: 1 }, smile: .06, tilt: .16, sway: { by: .13, hz: .07 }, upright: .45, reach: .88 },
};

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** `c` moved toward `t`, most of the way in `sec` seconds, whatever the frame rate. No time at all: there at once. */
const toward = (c: number, t: number, sec: number, dt: number) => (sec <= 0 ? t : c + (t - c) * (1 - Math.exp(-dt / sec)));

/** `body`, drawn in `m`'s manner. It owns `body`: disposing of it disposes of the body. `drawn` is the frame the body was last given (what its heat and its lift really were). */
export function withManner(body: CreatureBody, m: Manner): CreatureBody & { readonly drawn: BodyFrame } {
  const g: BodyFrame = { dt: 0, time: 0, open: .9, look: [0, 0], smile: 0, droop: 0, arc: 0, mouth: 0, mouthWide: .5, heat: 0, breathe: 0, turn: 0, pitch: 0, roll: 0, lift: 0, hop: 0, squash: 0, hands: [[0, 0, 0], [0, 0, 0]], pose: 'rest', carried: false };
  let turn = 0, pitch = 0, lx = 0, ly = 0, held = 0, was = 0, thud = 0, first = true;
  return {
    object: body.object,
    size: body.size,
    heat: body.heat,
    drawn: g,
    setLight: body.setLight?.bind(body),
    draw(f) {
      const dt = f.dt;
      if (first) { turn = f.turn; pitch = f.pitch; lx = f.look[0]; ly = f.look[1]; held = f.heat; first = false; }
      // what it turns to, a beat late
      turn = toward(turn, f.turn, m.lag, dt); pitch = toward(pitch, f.pitch, m.lag, dt);
      lx = toward(lx, f.look[0], m.lag * .6, dt); ly = toward(ly, f.look[1], m.lag * .6, dt);
      // heat it has is kept for a while
      held = Math.max(f.heat, held - dt / Math.max(.05, m.heat.cool));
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
      g.lift = f.lift - f.hop + g.hop;
      g.squash = f.squash * m.squash - .45 * thud * m.thud;
      for (let i = 0; i < 2; i++) { const h: Vec3 = f.hands[i]; g.hands[i][0] = h[0] * m.reach; g.hands[i][1] = h[1]; g.hands[i][2] = h[2]; }
      g.pose = f.pose; g.carried = f.carried;
      body.draw(g);
    },
    dispose: () => body.dispose(),
  };
}
