/**
 * From what the creature is doing to one `BodyFrame` a frame: the mood table, the hands, blinks and glances, the
 * hop and the squash spring. It knows the body only by its `BodySize`, and has no three.js in it.
 */
import { newFrame, type BodyFrame, type BodySize, type CreatureBody, type HandPose, type Vec3 } from './body';
import { clamp, damp, reduced } from './math';

export type DriveMood = 'idle' | 'listening' | 'working' | 'speaking' | 'pointing' | 'delight' | 'help' | 'asleep';

interface Mood { open?: number; heat?: number; yaw?: number; pitch?: number; roll?: number; lift?: number; smile?: number; arc?: number; droop?: number; hop?: number; shake?: number; breathe?: number; speak?: number; mouth?: number; hands: HandPose; look?: [number, number] }

/** What each mood asks of the body. */
const REST = { open: .9, heat: .1, yaw: 0, pitch: 0, roll: 0, lift: 0, smile: .2, arc: 0, droop: 0, hop: 0, shake: 0, breathe: 0, speak: 0, carry: 0, press: 0, hov: 0 };
type Key = keyof typeof REST;
const KEYS = Object.keys(REST) as Key[];
const MOOD: Record<DriveMood, Mood> = {
  idle:      { heat: .12, smile: .25, hands: 'rest' },
  listening: { open: 1.15, heat: .26, pitch: .1, roll: .09, lift: .04, smile: .1, hands: 'listen' },
  working:   { open: .72, heat: 1, yaw: .32, pitch: .1, lift: .02, smile: 0, hands: 'work', look: [.3, -.5] },
  speaking:  { open: .95, heat: .38, pitch: .03, lift: .03, speak: 1, hands: 'talk' },
  pointing:  { open: 1, heat: .42, yaw: .3, roll: -.05, lift: .05, smile: .5, hands: 'point' },
  delight:   { open: 1, heat: .85, pitch: -.05, lift: .1, smile: 1, arc: 1, hop: 1, mouth: .42, hands: 'cheer' },
  help:      { heat: .2, pitch: .06, roll: .05, lift: -.12, smile: -.75, droop: 1, shake: 1, hands: 'help' },
  asleep:    { open: 0, heat: .03, pitch: .1, roll: .13, lift: -.42, smile: .1, arc: -1, breathe: 1, hands: 'tuck', look: [0, -.4] },
};
/** A jolt: eyes wide, trembling, hands up. Played for a moment by `startle()`. */
const STARTLE: Mood = { open: 1.3, heat: .4, lift: .06, smile: -.4, shake: 1, hands: 'help' };

/** Where the two hands float, in half the body's size from its middle: [left, right] as [x, y, z]. */
const HANDS: Record<HandPose, (t: number, e: number) => [Vec3, Vec3]> = {
  rest:   (t) => [[-1.2, -.3 + .03 * Math.sin(t * 1.3), .27], [1.2, -.3 + .03 * Math.sin(t * 1.3 + 1.7), .27]],
  listen: (t) => [[-1.18, -.3, .27], [1.02, .44 + .02 * Math.sin(t * 2), .5]],
  work:   (t) => [[.18 + .12 * Math.cos(t * 7), -.05 + .13 * Math.sin(t * 7), 1.13], [.9 - .12 * Math.cos(t * 7), -.02 - .13 * Math.sin(t * 7), .96]],
  talk:   (t, e) => [[-1.1, -.22 + .2 * e + .05 * Math.sin(t * 2.1), .5], [1.1, -.15 + .24 * e * (.5 + .5 * Math.sin(t * 1.3)) + .05 * Math.sin(t * 1.7 + 1), .55]],
  point:  (t) => [[-1.18, -.3, .27], [1.8 + .04 * Math.sin(t * 3), .22, .32]],
  cheer:  (t) => [[-1.05, 1.05 + .08 * Math.sin(t * 9), .18], [1.05, 1.05 + .08 * Math.sin(t * 9 + 1.5), .18]],
  help:   (t) => [[-1.1, -.55, .27], [.86, .4 + .05 * Math.sin(t * 5), .64]],
  tuck:   () => [[-.73, -.72, .5], [.73, -.72, .5]],
  dangle: (t) => [[-1.05, -.62 + .06 * Math.sin(t * 3.1), .18], [1.05, -.62 + .06 * Math.sin(t * 3.1 + 1.2), .18]],
  // raised beside its head and tossing, one hand up as the other comes down: what they toss is the page's to draw (`juggle` in live.ts)
  juggle: (t) => [[-.98, .8 + .15 * Math.sin(t * 8.4), .3], [.98, .8 + .15 * Math.sin(t * 8.4 + Math.PI), .3]],
};
/** One hand reaches along (dx, dy) (y up); the other rests. */
const pointAt = (t: number, dx: number, dy: number): [Vec3, Vec3] => {
  const n = Math.hypot(dx, dy) || 1, x = (dx / n) * 1.85, y = (dy / n) * 1.85 + .15, rest: Vec3 = [dx >= 0 ? -1.18 : 1.18, -.3, .27], reach: Vec3 = [x + .04 * Math.sin(t * 3), y, .32];
  return dx >= 0 ? [rest, reach] : [reach, rest];
};

/** Everything the behaviour tells the driver on a frame. */
export interface DriveInput {
  mood: DriveMood;
  /** What it looks at: x right, y up, each -1 to 1. null: nothing in particular (it glances about). */
  look: [number, number] | null;
  /** +1 or -1: which way a mood that turns it turns it (toward what it works on). */
  dir: number;
  /** It is talking: the mouth follows `env`, whatever the mood. */
  speaking: boolean;
  /** Mouth loudness 0 to 1 (a voice's, or the made-up rhythm). */
  env: number;
  /** Direction of what it points at (x right, y up), or null. */
  point: [number, number] | null;
  /** Its speed on screen, px/s: it leans into a move. */
  vx: number;
  vy: number;
  hover: boolean;
  pressed: boolean;
  carried: boolean;
  /** White-hot from a `done` burst (0 when none): the heat jumps to it, then follows it down. */
  burst: number;
  /** Its hands are up, tossing what the page draws between them. Carried, or pointing, comes first. */
  juggle?: boolean;
  /** Where the page asks each hand to be ([left, right], world units from the middle of the body), or null: where the pose puts it. It wins over the pose, and is eased to as a pose is. */
  reach?: [Vec3 | null, Vec3 | null];
}

/** Gravity of a hop, in half-body heights a second squared. */
const G = 18;
const RATE = 8;
/** The driver's own numbers, for a body that gives none (`CreatureBody.drive`): its eyes follow at 9 a second, its squash spring is damped at 9 and never stops dead. */
const LOOK = 9, WOB = 9;

export function createDriver() {
  const s = {
    ...REST, wide: .5, lookX: 0, lookY: 0, blinkAt: 1 + Math.random() * 3, blink: 0, wob: 0, wobV: 0, hopY: 0, hopPh: 0, air: 0, airV: 0,
    poke: 0, startle: 0, flash: 0, sacAt: 0, sac: [0, 0] as [number, number], phase: Math.random() * 20, lean: 0, leanY: 0, mouth: 0,
    hl: [-1.2, -.3, .27] as Vec3, hr: [1.2, -.3, .27] as Vec3,
  };
  const frame = newFrame();
  return {
    /** A glad hop in place and a moment of cheer. */
    poke(sec = 1.15) { s.poke = sec; s.wobV -= 3; },
    /** A jump (half-heights a second up): lands with a squash. Nothing under reduced motion. */
    hop(v: number) { if (!reduced()) s.airV = Math.max(s.airV, v); },
    /** Eyes wide and trembling for a moment. */
    startle(sec = .7) { s.startle = sec; s.wobV -= 2; },
    /** Braced: it feels a hand on it. */
    brace() { s.wobV -= 2.4; },
    /** Lands after a glide: a squash as big as the speed it arrived at. */
    land(px: number) { s.wobV -= clamp(px / 650, .35, 3); },
    /** A kick of the squash spring (the mood changed, the body was swapped). */
    wobble(v = 1.6) { s.wobV += v; },
    /** The heat blinks once: what a nod is under reduced motion. */
    flashHeat() { s.flash = 1; },
    /** Still settling: the frame is not at rest, so draw at the full rate. */
    get live() { return s.poke > 0 || s.startle > 0 || s.air > 0 || s.airV !== 0 || Math.abs(s.wob) > .003 || Math.abs(s.wobV) > .02 || s.flash > 0; },

    /** One frame. `own`: the body's own numbers (contract-bisque §2.4, §2.5: Bisque's eyes follow at 16, its squash is damped at 11.8 and snaps still; `blink` false: no blinks of the driver's own). */
    step(dt: number, time: number, inp: DriveInput, size: BodySize, own?: CreatureBody['drive']): BodyFrame {
      const rm = reduced(), t = rm ? 0 : time + s.phase, look = own?.look ?? LOOK, wob = own?.wob;
      let m: Mood = MOOD[inp.mood];
      if (s.poke > 0) { m = MOOD.delight; s.poke -= dt; } else if (s.startle > 0) { m = STARTLE; s.startle -= dt; }
      const target = (k: Key): number => {
        switch (k) {
          case 'yaw': return (m.yaw ?? 0) * inp.dir + (inp.point ? .3 * (Math.sign(inp.point[0]) || 1) : 0);
          case 'speak': return inp.speaking ? 1 : m.speak ?? 0;
          case 'carry': return inp.carried ? 1 : 0;
          case 'press': return inp.pressed ? 1 : 0;
          case 'hov': return inp.hover ? 1 : 0;
          case 'open': return inp.pressed || inp.carried ? Math.max(m.open ?? REST.open, 1.2) : m.open ?? REST.open;
          default: return m[k] ?? REST[k];
        }
      };
      for (const k of KEYS) s[k] = damp(s[k], target(k), k === 'heat' ? 3 : RATE, dt);
      if (inp.burst > s.heat) s.heat = inp.burst;
      s.flash = Math.max(0, s.flash - dt * 2.5);

      s.mouth = damp(s.mouth, (m.mouth ?? 0) + inp.env * s.speak, 28, dt);
      s.wide = damp(s.wide, .5 + .5 * Math.sin(t * 6.3), 12, dt);

      // eyes: a blink now and then; they go where they are told, or wander. While it points it glances back at you.
      if (own?.blink === false) { s.blink = 0; s.blinkAt = time + 1; }   // the body blinks by itself (Gather's ways draw every blink, asleep or awake)
      else if (time > s.blinkAt) { s.blink = .16; s.blinkAt = time + 2.2 + Math.random() * 4; }
      s.blink = Math.max(0, s.blink - dt);
      if (time > s.sacAt) { s.sac = Math.random() < .35 ? [0, 0] : [(Math.random() - .5) * 1.3, (Math.random() - .5) * .6]; s.sacAt = time + 1.4 + Math.random() * 3; }
      const glance = !!inp.point && !rm && t % 3.2 >= 2.2;
      const aimed = inp.mood === 'asleep' ? m.look : glance ? null : inp.look ?? m.look ?? null;
      // what it looks at on purpose, before easing: an explicit target only (`inp.look`: what it attends to, points at, or the pointer it follows), else
      // null. Never the mood's stand-in look (working's [.3, -.5]) nor its own glances: Bisque's lid turns to the gaze, and its glance away from a point
      // every 3.2 s would swing the lid up to 62 degrees and back
      frame.gaze = inp.look ?? null;
      const want: [number, number] = aimed ?? (rm ? [0, 0] : s.sac);
      s.lookX = damp(s.lookX, want[0], look, dt); s.lookY = damp(s.lookY, want[1], look, dt);

      // body: a hop, and a spring that squashes and stretches it
      const u = size.height / 2;
      s.hopY = 0;
      if (s.hop > .02 && !rm) { const ph = (t * 1.45) % 1; s.hopY = 4 * ph * (1 - ph) * .6 * s.hop; if (ph < s.hopPh) s.wobV -= 2.4; s.hopPh = ph; }
      if (s.air > 0 || s.airV !== 0) {
        s.airV -= G * dt; s.air += s.airV * dt;
        if (s.air <= 0) { if (s.airV < -1) s.wobV -= clamp(-s.airV * .3, .4, 2); s.air = 0; s.airV = 0; }
      }
      s.wobV += (-90 * s.wob - (wob?.damp ?? WOB) * s.wobV) * dt; s.wob += s.wobV * dt;
      if (rm || (wob?.snap && Math.abs(s.wob) < .006 && Math.abs(s.wobV) < .08)) s.wob = s.wobV = 0;   // (a snap: no jelly tail once it is all but still)
      const speed = Math.hypot(inp.vx, inp.vy);
      s.lean = damp(s.lean, clamp(-inp.vx / 1100, -.4, .4), 10, dt);
      s.leanY = damp(s.leanY, clamp(inp.vy / 2600, -.16, .16), 10, dt);

      frame.dt = dt; frame.time = t;
      frame.open = s.open * (1 - (s.blink > 0 ? Math.sin(Math.PI * (1 - s.blink / .16)) : 0)) * (1 + .12 * s.hov);
      frame.look[0] = s.lookX; frame.look[1] = s.lookY;
      frame.smile = s.smile; frame.droop = s.droop; frame.arc = s.arc; frame.mouth = s.mouth; frame.mouthWide = s.wide; frame.breathe = s.breathe;
      frame.heat = clamp(s.heat + s.flash * .45 + (inp.mood === 'working' ? Math.sin(t * 13) * .05 : 0) - (s.shake > .5 && Math.sin(t * 9) > .6 ? .1 : 0), 0, 1);
      frame.turn = s.yaw + s.lookX * .38 * (1 - Math.abs(s.yaw)) + Math.sin(t * 3.8) * .13 * s.shake;
      frame.pitch = s.pitch - s.lookY * .2 + s.leanY;
      frame.roll = s.roll + s.lean + Math.sin(t * .7) * .02;
      frame.hop = (s.hopY + s.air) * u;
      frame.lift = (s.lift + s.hopY + s.air - .1 * s.carry - .08 * s.press) * u;
      frame.squash = clamp(s.wob, -.5, .5) + Math.min(.8, speed / 1800) * .8 + .3 * s.carry - .3 * s.press;
      frame.carried = inp.carried;

      // hands: they float where the pose puts them (or where the page asks), a beat after the body
      const pose: HandPose = inp.carried ? 'dangle' : inp.point ? 'point' : inp.juggle ? 'juggle' : m.hands === 'rest' && inp.speaking ? 'talk' : m.hands;
      const [pl, pr] = inp.point && !inp.carried ? pointAt(t, inp.point[0], inp.point[1]) : HANDS[pose](t, inp.env);
      const w = size.width / 2, rl = inp.reach?.[0] ?? null, rr = inp.reach?.[1] ?? null;
      if (rl) { pl[0] = rl[0] / w; pl[1] = rl[1] / u; pl[2] = rl[2] / w; }   // (the pose's arrays are made fresh each frame: changing them changes nothing else)
      if (rr) { pr[0] = rr[0] / w; pr[1] = rr[1] / u; pr[2] = rr[2] / w; }
      for (let i = 0; i < 3; i++) { s.hl[i] = damp(s.hl[i], pl[i], 11, dt); s.hr[i] = damp(s.hr[i], pr[i], 11, dt); }
      frame.hands[0][0] = s.hl[0] * w; frame.hands[0][1] = s.hl[1] * u; frame.hands[0][2] = s.hl[2] * w;
      frame.hands[1][0] = s.hr[0] * w; frame.hands[1][1] = s.hr[1] * u; frame.hands[1][2] = s.hr[2] * w;
      frame.aim[0][0] = pl[0] * w; frame.aim[0][1] = pl[1] * u; frame.aim[0][2] = pl[2] * w;
      frame.aim[1][0] = pr[0] * w; frame.aim[1][1] = pr[1] * u; frame.aim[1][2] = pr[2] * w;
      frame.reach[0] = rl; frame.reach[1] = rr;
      frame.pose = pose;
      return frame;
    },
  };
}
export type Driver = ReturnType<typeof createDriver>;
