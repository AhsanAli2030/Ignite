/**
 * Bisque's ways (design §4.5, §4.7, §4.8; contract-bisque §2, §8 to §11, as design/kiln/prototypes/characters/bisque.js builds them): a little android.
 * The lid is its head: it turns first to what it attends to and leans toward it, and the body follows a beat late; it opens like a hatch. The knob is an
 * antenna light that blinks and glows. Its hands are motors (creature/floating.ts runs their servo on the `aim` written here). It answers the page's
 * cues, plays seven emotes of its own, gets drowsy on low battery, sleeps in standby and boots up again. All of it as frame shaping: what is written
 * here goes to its body (creature/bisque.ts) in `BodyFrame.head` and `own.bisque`.
 *
 * Its springs run in the prototype's units, where Kiln's .05 settle is invisible: degrees, percent, and the body's px at 50 a world unit (`SERVO_PX`,
 * contract-bisque §0). The scripts (the emotes, drowsy, standby, the boot) are written step by step as the prototype's are, and `play` runs them a frame
 * at a time.
 */
import type { BodyFrame, CueKind, EmoteDef, EmoteNow, Vec3 } from '@/creature/body';
import { BISQUE_SIZE, GROUND, type BisqueFrame } from '@/creature/bisque';
import { SERVO_PX as B, servo } from '@/creature/floating';
import { clamp, reduced } from '@/creature/math';
import type { Ways } from './manner';

const TAU = Math.PI * 2, DEG = Math.PI / 180;
/** Half its size box (drive.ts poses the hands in these), and its manner's reach: a change to `MANNERS.bisque.reach` (manner.ts) is made here too. */
const W = BISQUE_SIZE.width / 2, U = BISQUE_SIZE.height / 2, REACH = .88;
/** Its own hand poses, in drive.ts's units (contract-bisque §2.1), held still as a motor holds: `ready`, where it thinks; `tucked`, for a trip. */
type Pose = [Vec3, Vec3];
const REST: Pose = [[-1.2, -.3, .27], [1.2, -.3, .27]];
const READY: Pose = [[-1.16, .5, .34], [1.16, .5, .34]];
const TUCKED: Pose = [[-1.18, -.08, .04], [1.18, -.08, .04]];
const PROUD: Pose = [[-1.08, -.42, .4], [1.08, -.42, .4]];
const DOCK: Pose = [[-1.1, -.4, .05], [1.1, -.4, .05]];
const MID: Pose = [[-1.14, -.2, .12], [1.14, -.2, .12]];
/** A servo that goes there and stops: the wrist, the lid knocked level (contract-bisque §2.1). The hatch's open and close (§2.2). */
const SNAP = { response: .1, damping: .62 }, SNAPQ = { response: .08, damping: .7 };
const OPEN = { response: .18, damping: .5 }, OPEN_T = { response: .2, damping: .5 }, CLOSE = { response: .14, damping: .75 }, CLOSE_T = { response: .15, damping: .75 };
/**
 * Seconds a hand takes to get where it was sent, on its servo. The prototype waits until it is there (at most .5 s): over the emotes' moves that is .117
 * to .167 s (its servo, run at 60 fps), so the scripts hold this long instead; at the fastest an emote runs (1.15) it is still .122 s. The servo is the
 * body's, which the ways do not see.
 */
const ARRIVE = .14;

const STOPS = [[75, -75], [30, 60, 90, 120]], RADAR_A = [58, 48, 62], RADAR_F = [-1, -.33, .33, 1, .33, -.33, -1];
/** The polish's circle: its middle (x by side, y) and how many turns. */
const POLISH = [[.4, .62, 2.5], [.12, .78, 3], [.36, .55, 2]];
/** A dance step: [left hand, right hand, lid degrees]. */
type Step = [Vec3, Vec3, number];
const DANCE: Step[][] = [
  [[[-1.55, .75, .4], [1.55, .75, .4], 45], [[-1.15, -.75, .3], [1.15, -.75, .3], -45], [[-1.4, .95, .3], [1.5, -.1, .35], 45], [[-1.5, -.1, .35], [1.4, .95, .3], -45]],
  [[[-.55, -.4, .95], [.55, -.4, .95], 0], [[-1.5, .6, .4], [1.5, .6, .4], 50], [[-.55, -.4, .95], [.55, -.4, .95], 0], [[-1.5, .6, .4], [1.5, .6, .4], -50]],
  [[[-1.5, .9, .35], [1.2, -.5, .3], 40], [[-1.2, -.5, .3], [1.5, .9, .35], -40], [[-1.5, .9, .35], [1.5, .9, .35], 0], [[-1.15, -.75, .3], [1.15, -.75, .3], 0]],
];
const HELD: Step[] = [[[-1.6, .85, .4], [1.6, .85, .4], 0], [[-1.2, .95, .35], [1.6, .2, .4], -28], [[-1.6, -.2, .4], [1.6, -.2, .4], 0]];
/** A dream's blink pattern: on, off, on... (seconds). */
const DREAMS = [[.12, .14, .12], [.1, .16, .4, .16, .1], [.4, .15, .1, .12, .1]];
/** The boot's look around (contract-bisque §10.4): woken by the pointer (or not told), and the shorter one when Studio woke it. */
const LOOK_ROUND = [[-50, .45], [44, .5], [0, .22]], LOOK_GO = [[-40, .35], [0, .2]];
const CUES: readonly CueKind[] = ['blink', 'open', 'shut', 'recoil', 'wind', 'joy', 'wide', 'dip', 'twitch'];
type Z = 'eyes' | 'dim' | 'sink' | 'stby' | 'droop' | 'lids';
const ZK: readonly Z[] = ['eyes', 'dim', 'sink', 'stby', 'droop', 'lids'], STANDBY: readonly Z[] = ['eyes', 'dim', 'sink', 'stby'];
const MOOD = ['open', 'smile', 'pitch', 'lift', 'mouth'] as const;

/**
 * A script played a frame at a time without a generator (one allocates on every step): it is run again from its top each frame, and each `hold` it has
 * already passed is passed again at once. `on(r)` is true once, the frame its step begins (that step's actions go in it); `now(r)`, every frame of it.
 */
interface Run { i: number; n: number; t: number; fresh: boolean; held: boolean }
const run = (): Run => ({ i: 0, n: 0, t: 0, fresh: true, held: false });
const on = (r: Run) => r.n === r.i && r.fresh;
const now = (r: Run) => r.n === r.i;
/** Holds the script here for `sec` seconds of this step. True: it stops here this frame. */
const hold = (r: Run, sec: number) => {
  if (r.n++ < r.i) return false;
  if (r.t >= sec) { r.i++; r.t -= sec; r.fresh = true; return false; }   // what is over carries into the next step: the same at any frame rate
  r.fresh = false; r.held = true; return true;
};
const restart = (r: Run) => { r.i = r.n = 0; r.t = 0; r.fresh = true; r.held = false; };
/** One frame of `script`, `dt` seconds on: true while it has more to do. */
const play = (r: Run, dt: number, script: (r: Run) => void) => { r.t += dt; r.n = 0; r.held = false; script(r); return r.held; };

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const sgn = () => (Math.random() < .5 ? -1 : 1);
const ease = (c: number, t: number, rate: number, dt: number) => c + (t - c) * (1 - Math.exp(-rate * dt));   // for fades: they run under reduced motion too

/** It is thinking: Studio works and the play has its hands (contract-bisque §2.5, the thinking mood). */
const thinking = (f: BodyFrame) => f.pose === 'juggle' || f.pose === 'work';

export const bisqueWays = (): Ways => {
  const M = window.Kiln.motion, sp = (response: number, damping: number) => M.spring({ value: 0, response, damping });
  let rm = false, rt = 0, first = true;
  const step = (s: KilnSpring, dt: number) => { if (rm) s.set(s.target); else s.step(dt); };
  const sv = (s: KilnSpring, dt: number, h: number) => { if (rm) s.set(s.target); else servo(s, dt, h); };
  const damp = (c: number, t: number, rate: number, dt: number) => (rm ? t : ease(c, t, rate, dt));

  // the head (degrees): the lid's servo and its lean, the body's turn after it, a nod; the body knocked aside (px) and rolled (degrees); the knob pushed (px)
  const headYaw = sp(.16, .62), headLean = sp(.18, .64), turnS = sp(.3, .85), nodS = sp(.2, .55), kickX = sp(.26, .6), rollK = sp(.24, .6), knobDip = sp(.1, .5);
  const lidTilt = sp(.14, .6), hatchLift = sp(.2, .55), hatchTilt = sp(.2, .55), pulse = sp(.25, 1);
  const wrist = [sp(.1, .62), sp(.1, .62)], flex = [sp(.1, .6), sp(.1, .6)];
  let bodyAim = 0, ho = 0, hoOn = false, think = 0, thinkE = 0, antBlink = 0;
  let joyUntil = -1, wideUntil = -1, joyA = 0, wob = 0, wobV = 0, air = 0, airV = 0, dreamP = 0, sweep = -1, glitchT = 0, glintT = -1, glintDir = 1, glintLook = false;
  let blinkAt = 1.2, blinkT = 0, tripT = 0, tucked = false, tripWas = false, windT = 0, windSide = 1, shakeK = 0, thinkM = 0;
  const Zv: Record<Z, number> = { eyes: 0, dim: 0, sink: 0, stby: 0, droop: 0, lids: 0 }, ZT = { ...Zv }, ZR = { eyes: 4, dim: 4, sink: 4, stby: 4, droop: 4, lids: 4 };
  const zTo = (k: Z, t: number, rate: number) => { ZT[k] = t; ZR[k] = rm ? 10 : rate; };
  const zSet = (k: Z, v: number) => { Zv[k] = ZT[k] = v; };
  // its own mood while it is not plainly awake (drowsy, asleep, waking): the driver's sleep is not Bisque's (contract-bisque §10)
  const CALM = { open: .9, smile: .25, heat: .12, pitch: 0, lift: 0, mouth: 0 }, st = { ...CALM }, stT = { ...CALM };
  let held = .12;
  // what an emote adds to the driver's mood, eased in and out (contract-bisque §9)
  const em = { smile: 0, pitch: 0, lift: 0, mouth: 0, open: 1 }, emT = { ...em };
  // each hand: where the driver's pose puts it (0), a pose of its own (1), or a point near its middle (2: world units, not turned with it); a nudge (px)
  const hm = [0, 0], hp: Pose[] = [REST, REST], ha: Pose = [[0, 0, 0], [0, 0, 0]], off: Pose = [[0, 0, 0], [0, 0, 0]];
  /** Where each hand was last sent (world units from its middle, in the viewer's frame): the eyes that watch a hand follow it there, home too. */
  const sent: Pose = [[0, 0, 0], [0, 0, 0]];
  // what its eyes are on: nothing of its own (0), a point near its middle (1, `lp`), a hand (2, `lh`, `lho` px over it), what it attends to (3: as 0)
  let lm = 0, lh = 0, lho = 0, lw = 0, lx = 0, ly = 0;
  /** Waking, it looks only where its act says (its look round, then the pointer when the pointer woke it): until then its eyes are level, its lid home. */
  let blind = false;
  const lp: Vec3 = [0, 0, 0];
  let phase: 'awake' | 'drowsy' | 'asleep' | 'waking' = 'awake', restWas: BodyFrame['rest'] = 'awake', dreamAt = Infinity, slowAt = Infinity;
  /** What woke it (`BodyFrame.woke`, given on the frame the wake starts only), and what this wake was woken by (taken when it starts: a script's steps must not change under it). */
  let wakeBy: BodyFrame['woke'] = null, wokeBy: BodyFrame['woke'] = null;
  const seen = { blink: 0, open: 0, shut: 0, recoil: 0, wind: 0, joy: 0, wide: 0, dip: 0, twitch: 0 };
  const o: BisqueFrame = { lift: 0, hinge: 0, tilt: 0, hue: .62, dip: 0, wrist: [0, 0], flex: [0, 0], flat: 0, sweep: -1, sink: 0, dream: 0, x: 0, kick: [[0, 0, 0], [0, 0, 0]], press: 0, pressV: [0, 0], glint: -1, glintDir: 1 };

  // ---- what the scripts call (contract-bisque §0)
  const blink = (k = 1) => { antBlink = Math.max(antBlink, k); };
  const joy = (s: number) => { joyUntil = rt + s; };
  const wide = (s: number) => { wideUntil = rt + s; };
  const hop = (v: number) => { if (!rm) airV = Math.max(airV, v); };
  const nod = () => { if (rm) { blink(.5); return; } nodS.push(260); hop(2.2); };
  const headTo = (deg: number) => { ho = deg; hoOn = true; };
  const headFree = () => { hoOn = false; };
  const lookAt = (x: number, y: number, z: number) => { lm = 1; lp[0] = x; lp[1] = y; lp[2] = z; };
  const watch = (i: number, over = 0) => { lm = 2; lh = i; lho = over; };
  const lookFree = () => { lm = 0; glintLook = false; };
  const handAt = (i: number, x: number, y: number, z: number) => { hm[i] = 2; ha[i][0] = x; ha[i][1] = y; ha[i][2] = z; };
  const handPose = (i: number, p: Pose) => { hm[i] = 1; hp[i] = p; };
  const handFree = (i: number) => { hm[i] = 0; };
  const openHatch = (px: number, deg: number) => { hatchLift.to(px, OPEN); hatchTilt.to(deg, OPEN_T); };
  const closeHatch = () => { hatchLift.to(0, CLOSE); hatchTilt.to(0, CLOSE_T); };
  /** What it was doing in an emote, put back (the prototype's `settle`). */
  const settle = () => {
    headFree(); lookFree(); thinkE = 0; emT.smile = emT.pitch = emT.lift = emT.mouth = 0; emT.open = 1;
    closeHatch(); lidTilt.to(0, SNAPQ); sweep = -1; glitchT = 0; glintT = -1;
    for (let i = 0; i < 2; i++) { handFree(i); off[i][0] = off[i][1] = off[i][2] = 0; wrist[i].to(0, SNAPQ); flex[i].to(0, SNAPQ); }
  };

  // ---- the emotes (contract-bisque §9), each played on its own clock: `ek` its variant, `ed` its side or way, `es` its size; `eR` a random of its own
  let e: EmoteNow | null = null, eT = 0, ek = 0, ed = 1, es = 1, eq = 1, eR = 0, eD = 1, aware = false, lastC = 1, th = 0, script: ((r: Run) => void) | null = null;
  /** The kind each emote played last: a kind picked here is never that one (contract-bisque §9). */
  const lastKind: Record<string, number> = {};
  const er = run();
  /** A dance step, mirrored when m < 0: hands at points near its middle, the lid turned. */
  const dancePose = (p: Step, m: number) => {
    const l = m > 0 ? p[0] : p[1], r = m > 0 ? p[1] : p[0];
    handAt(0, m * l[0], l[1], l[2]); handAt(1, m * r[0], r[1], r[2]); headTo(p[2] * m);
  };
  /** The polish's hand: on a circle on the dome, its z on the clay's surface, a hand's depth in front of it. */
  const rub = () => {
    const P = POLISH[ek], x = ed * P[0] + .17 * Math.cos(th), y = P[1] + .17 * .75 * Math.sin(th), q = Math.max(.05, 1 - x * x - ((y + .07) / 1.06) ** 2);
    handAt(ed < 0 ? 0 : 1, x, y, .97 * Math.sqrt(q) + .2);
  };
  /** A tidy's press: onto the edge, the knock (`vx` toward its middle), and lift (the prototype's px: 23 over to press, 21 back up). True: stop here. */
  const press = (r: Run, x: number, vx: number, vy: number) => {
    const i = ed < 0 ? 0 : 1, y = -GROUND + .17;
    if (on(r)) handAt(i, x, y, .3); if (hold(r, .07)) return true;   // (the prototype waits until it is within 5 px: about .07 s)
    if (on(r)) { o.press = ed; o.pressV[0] = -ed * vx; o.pressV[1] = vy; blink(.6); knobDip.push(-20); } if (hold(r, .1)) return true;
    if (on(r)) handAt(i, x, y + 21 / B, .3); return hold(r, .14);
  };
  /** Servo self-check: each hand in turn is raised, turned through its stops, flexed and snapped still; the antenna blinks with each step. */
  const check = (r: Run) => {
    if (ek === 2) {   // both at once, mirrored, then three blinks: all clear
      if (on(r)) { handAt(0, -1.5, .2, .75); handAt(1, 1.5, .2, .75); } if (hold(r, ARRIVE)) return;
      for (let j = 0; j < 2; j++) { if (on(r)) { const d = j ? -65 : 65; wrist[0].to(-d, SNAP); wrist[1].to(d, SNAP); blink(.6); } if (hold(r, .2)) return; }
      for (let j = 0; j < 2; j++) {
        if (on(r)) { flex[0].to(36, SNAP); flex[1].to(36, SNAP); } if (hold(r, .12)) return;
        if (on(r)) { flex[0].to(0, SNAP); flex[1].to(0, SNAP); } if (hold(r, .12)) return;
      }
      if (on(r)) { wrist[0].to(0, SNAPQ); wrist[1].to(0, SNAPQ); } if (hold(r, .15)) return;
      for (let j = 0; j < 3; j++) { if (on(r)) blink(.9); if (hold(r, .14)) return; }
      if (on(r)) joy(.3); hold(r, .25);
      return;
    }
    const stops = STOPS[ek];
    for (let q = 0; q < 2; q++) {
      const i = ed < 0 ? q : 1 - q, s = i ? 1 : -1;
      if (on(r)) { watch(i); handAt(i, s * 1.5, .2, .75); } if (hold(r, ARRIVE)) return;
      if (on(r)) blink(.5); if (hold(r, .1)) return;
      for (let j = 0; j < stops.length; j++) { if (on(r)) { wrist[i].to(stops[j], SNAP); blink(.5); } if (hold(r, ek ? .15 : .2)) return; }
      for (let j = 0; j < (ek ? 1 : 2); j++) {
        if (on(r)) flex[i].to(36, SNAP); if (hold(r, .12)) return;
        if (on(r)) flex[i].to(0, SNAP); if (hold(r, .12)) return;
      }
      if (on(r)) { wrist[i].to(0, SNAPQ); blink(.9); } if (hold(r, .2)) return;   // snapped still
      if (on(r)) handFree(i); if (hold(r, .12)) return;
    }
    if (on(r)) joy(.25); hold(r, .2);
  };
  /** Radar sweep: the lid turns and tips side to side like a scanner, the antenna pings in time and the eyes follow it. */
  const radar = (r: Run) => {
    const A = RADAR_A[ek] * es;
    if (on(r)) { thinkE = 1; emT.smile = .15 - CALM.smile; } if (hold(r, .15)) return;
    if (ek === 1) {   // stepped: a stop, a ping, the next stop
      for (let j = 0; j < RADAR_F.length; j++) { if (on(r)) { headTo(ed * A * RADAR_F[j]); blink(.8); } if (hold(r, .3)) return; }
    } else {
      const T = ek === 2 ? 1.5 : 2;
      if (now(r)) { const ph = TAU * r.t / T, c = Math.cos(ph); headTo(ed * A * Math.sin(ph)); if (c * lastC < 0) blink(.85); lastC = c; }
      if (hold(r, (ek === 2 ? 1.5 : 2) * T)) return;
    }
    if (on(r)) headTo(0); if (hold(r, .25)) return;
    if (ek === 2) {   // it found something: it locks on, three quick blinks and a nod (no piece here: a point 200 px to the side it faces, 40 px under its edge)
      if (on(r)) { headFree(); lookAt(ed * 200 / B, -GROUND - 40 / B, 0); } if (hold(r, .35)) return;
      for (let j = 0; j < 3; j++) { if (on(r)) blink(1); if (hold(r, .11)) return; }
      if (on(r)) { nod(); joy(.4); } hold(r, .5);
    }
  };
  /** Polish: a hand rubs its glazed dome in small circles, a glint runs across the glaze, and it sits up a little prouder. */
  const polish = (r: Run) => {
    const i = ed < 0 ? 0 : 1;
    if (on(r)) { emT.pitch = -.06; watch(i, 6); th = 0; rub(); }   // its eyes go up to the hand
    if (ek === 2) { if (on(r)) emT.mouth = .22; if (hold(r, .35)) return; if (on(r)) emT.mouth = 0; }   // a breath on it first
    if (hold(r, ARRIVE)) return;
    if (now(r)) { th = 8.5 * r.t; rub(); }
    if (hold(r, POLISH[ek][2] * TAU / 8.5)) return;
    if (on(r)) { handFree(i); lookFree(); emT.pitch = 0; } if (hold(r, .15)) return;
    if (on(r)) { glintDir = eD; glintT = 0; glintLook = true; } if (hold(r, .6)) return;   // the glint, across the glaze; the eyes follow it
    if (on(r)) { lookFree(); emT.lift = .1; emT.pitch = -.08; emT.smile = .6 - CALM.smile; handPose(0, PROUD); handPose(1, PROUD); joy(.7); } if (hold(r, .55)) return;
    if (on(r)) nod(); hold(r, .8);
  };
  /** Tidy: a hand reaches down to what it stands on and nudges it straight, a knock its perch answers; then one satisfied nod (contract-bisque §9.4). */
  const tidy = (r: Run) => {
    // beside its foot, where the prototype's hand reaches down to a rail bar under it (within .7 of its middle); here what it stands on is the perch's edge
    const x0 = ed * .95, toward = -ed;   // `toward`: the prototype's `dir`, +1 when the press is left of its middle
    if (on(r)) { lookAt(x0, -GROUND, 0); handAt(ed < 0 ? 0 : 1, x0, -GROUND + .17 + 23 / B, .3); } if (hold(r, .2 + ARRIVE)) return;
    if (ek === 0) { if (press(r, x0, 150, 240)) return; }
    else if (ek === 1) { if (press(r, x0, 120, 220) || hold(r, .1) || press(r, x0 - toward * 8 / B, 150, 260)) return; }
    else for (let n = 0; n < 3; n++) if (press(r, x0 - toward * (n - 1) * 26 / B, 90, 170)) return;   // it smooths along it: three small presses
    if (on(r)) { lookFree(); handFree(ed < 0 ? 0 : 1); } if (hold(r, .25)) return;
    if (on(r)) { nod(); joy(.5); } hold(r, .7);
  };
  /** Dance: four crisp stepped beats of hands and lid, then a held pose (mirrored at random). */
  const dance = (r: Run) => {
    const steps = DANCE[ek];
    if (on(r)) { emT.smile = .5 - CALM.smile; dancePose(steps[0], ed); headTo(0); } if (hold(r, .22)) return;   // a beat in, in time
    for (let j = 0; j < 4; j++) { if (on(r)) { dancePose(steps[j], ed); blink(.7); knobDip.push(-16); hop(1.2); } if (hold(r, .4)) return; }
    if (on(r)) { dancePose(HELD[ek], ed); blink(1); joy(.9); hop(2); } hold(r, 1);   // held
  };
  /** Wave (pointer-aware): a crisp robot wave to its side; it looks at what it attends to there, or turns its lid 26° that way. */
  const wave = (r: Run) => {
    const i = ed < 0 ? 0 : 1;
    if (on(r)) { if (aware) lm = 3; else headTo(ed * 26); emT.smile = .55 - CALM.smile; }
    if (ek === 2) {   // a salute: up to the lid, a beat, and away
      if (on(r)) handAt(i, ed * .75, 1.2, .55); if (hold(r, ARRIVE)) return;
      if (on(r)) blink(.8); if (hold(r, .45)) return;
      if (on(r)) handAt(i, ed * 1.6, .9, .3); if (hold(r, .3)) return;
      if (on(r)) joy(.3); hold(r, .3);
      return;
    }
    if (on(r)) handAt(i, ed * 1.55, .95, .5); if (hold(r, ARRIVE)) return;
    const n = ek === 0 ? 4 : 2, d = ek === 0 ? 26 : 38;
    for (let j = 0; j < n; j++) { if (on(r)) { if (!j) blink(.7); wrist[i].to(j % 2 ? -d : d, SNAP); blink(.45); } if (hold(r, ek === 0 ? .15 : .22)) return; }
    if (on(r)) { wrist[i].to(0, SNAPQ); joy(.4); } hold(r, .4);
  };
  /** Recalibrate: a glitch twitch, its lid knocked off level, an error blink or two, then a precise snap back to level. */
  const recal = (r: Run) => {
    const a = (18 + 6 * eR) * ed;
    if (hold(r, .25)) return;
    if (on(r)) { glitchT = .05; lidTilt.set(a); knobDip.push(-30); blink(1); } if (hold(r, .4)) return;   // the glitch: 3 frames at 60 a second
    if (ek === 1) { if (on(r)) { glitchT = .033; lidTilt.set(-a * .8); blink(1); } if (hold(r, .3)) return; }   // twice
    if (on(r)) { emT.open = .55 / CALM.open; blink(.7); } if (hold(r, .14)) return;   // an error squint
    if (on(r)) blink(.7); if (hold(r, .25)) return;
    if (ek === 2) {   // the other hand comes up and taps it level
      const i = ed < 0 ? 1 : 0;
      if (on(r)) handAt(i, -ed * .9, 1.15, .55); if (hold(r, ARRIVE)) return;
      if (on(r)) off[i][1] = -4; if (hold(r, .12)) return;
    }
    if (on(r)) { lidTilt.to(0, SNAPQ); emT.open = 1; blink(1); nodS.push(120); wide(.3); } if (hold(r, .35)) return;   // the precise snap
    if (on(r)) joy(.3); hold(r, .25);
  };
  /**
   * Its emotes (contract-bisque §9), in one table: the picker's numbers beside each script, and every one has 3 kinds. `dur` covers the longest kind at the
   * slowest of its own speeds and its ease-out: check, radar, polish and recal run past the contract's 3.4, 3.6, 4.4 and 2.6 s.
   */
  const TABLE: Record<string, { weight: number; dur: number; pointer?: boolean; needs?: EmoteDef['needs']; run: (r: Run) => void }> = {
    check: { weight: 1, dur: 4.3, run: check }, radar: { weight: .8, dur: 5.6, run: radar }, polish: { weight: .45, dur: 5.7, run: polish },
    tidy: { weight: .5, dur: 3.4, needs: 'perch', run: tidy }, dance: { weight: .3, dur: 3.8, run: dance }, wave: { weight: .6, dur: 2.6, pointer: true, run: wave },
    recal: { weight: 1, dur: 2.8, run: recal },
  };
  const emotes: readonly EmoteDef[] = Object.keys(TABLE).map((id) => {
    const d = TABLE[id], def: EmoteDef = { id, weight: d.weight, dur: d.dur };
    if (d.pointer) def.pointer = true;
    if (d.needs) def.needs = d.needs;
    return def;
  });

  // ---- left alone (contract-bisque §10): low battery, standby with a dream now and then, and the boot (or a start, from drowsy)
  let act: ((r: Run) => void) | null = null, actDone: (() => void) | null = null, dreamN = 0, twitch = -1, wakeDir = 1;
  const ar = run();
  const begin = (s: (r: Run) => void, done: (() => void) | null) => { act = s; actDone = done; sweep = -1; restart(ar); };
  const slowBlink = (r: Run) => { if (on(r)) zTo('lids', 1, 4); if (hold(r, .45)) return; if (on(r)) zTo('lids', 0, 3.5); hold(r, .4); };
  /** Low battery: the antenna dims, the hands go down in servo steps, a slow blink, a power-down yawn of the hatch. */
  const drowsy = (r: Run) => {
    if (on(r)) { stT.heat = .05; stT.smile = .12; zTo('eyes', .3, 2); zTo('dim', .4, 1.4); } if (hold(r, .4)) return;
    if (on(r)) { off[0][1] = -.1 * B; blink(.3); } if (hold(r, .3)) return;
    if (on(r)) zTo('lids', 1, 4); if (hold(r, .45)) return;
    if (on(r)) zTo('lids', 0, 3.5); if (hold(r, .4)) return;
    if (on(r)) { off[1][1] = -.1 * B; blink(.3); } if (hold(r, .2)) return;
    if (on(r)) {   // the yawn: the hatch opens a crack, glows inside, and shuts
      zTo('eyes', .6, 4); stT.lift = .05; stT.pitch = -.06;
      hatchLift.to(3, { response: .55, damping: .9 }); hatchTilt.to(11, { response: .6, damping: .9 }); pulse.to(55, { response: .5, damping: 1 });
    }
    if (hold(r, 1.05)) return;
    if (on(r)) {
      pulse.to(0, { response: .5, damping: 1 }); zTo('eyes', .35, 2.5); stT.lift = 0; stT.pitch = 0;
      hatchLift.to(0, { response: .4, damping: .85 }); hatchTilt.to(0, { response: .45, damping: .85 });
    }
    if (hold(r, .5)) return;
    if (on(r)) off[0][1] = -.2 * B; hold(r, .15);
  };
  /** Standby: the hands dock, the eyes go to a line, it sinks a little and bows, the lid seats with a click, the antenna becomes a standby LED. */
  const powerDown = (r: Run) => {
    if (on(r)) {   // (a yawn it cuts short: its glow goes out and the hatch shuts)
      off[0][1] = 0; handPose(0, DOCK); blink(.3); knobDip.push(-18); zTo('eyes', 1, 3.2); zTo('dim', 1, 2.4); stT.heat = 0; stT.smile = 0;
      pulse.to(0, { response: .5, damping: 1 }); closeHatch();
    }
    if (hold(r, .35)) return;
    if (on(r)) { off[1][1] = 0; handPose(1, DOCK); blink(.3); knobDip.push(-18); } if (hold(r, .3)) return;
    if (on(r)) { zTo('sink', 1, 3); zTo('droop', .3, 2.4); } if (hold(r, .45)) return;
    if (on(r)) { knobDip.push(-34); wobV -= .35; } if (hold(r, .25)) return;   // the lid seats: a click
    if (on(r)) zTo('stby', 1, 2.2); hold(r, .25);
  };
  /** A dream: a tiny blink pattern the eye line answers; now and then a hand twitches. */
  const dream = (r: Run) => {
    const pat = DREAMS[dreamN];
    if (on(r) && twitch >= 0) { o.kick[twitch][1] -= 170; rollK.push(twitch ? 18 : -18); }
    for (let j = 0; j < pat.length; j++) { if (on(r) && j % 2 === 0) { blink(.85); dreamP = 1; } if (hold(r, pat[j])) return; }
    hold(r, .3);
  };
  /** The boot: three blinks, the eyes scan open, the lid lifts a hair, the hands unfold with click-stops, a look around, a look at you, a nod. */
  const boot = (r: Run) => {
    if (on(r)) { zTo('stby', 0, 9); zTo('lids', 0, 9); }
    for (let j = 0; j < 3; j++) { if (on(r)) blink(1); if (hold(r, .19)) return; }
    if (on(r)) zTo('dim', 0, 6);
    if (now(r)) sweep = Math.min(r.t / .5, .999);   // the eyes scan open
    if (hold(r, .5)) return;
    if (on(r)) { sweep = -1; zSet('eyes', 0); blink(.6); hatchLift.to(3.2, { response: .12, damping: .6 }); zTo('sink', 0, 4.5); zTo('droop', 0, 5); } if (hold(r, .16)) return;
    if (on(r)) { closeHatch(); stT.heat = .12; stT.smile = .25; }
    for (let q = 0; q < 2; q++) {   // a stop on the way, and a stop
      const i = wakeDir < 0 ? q : 1 - q;
      if (on(r)) { handPose(i, MID); blink(.35); knobDip.push(-14); } if (hold(r, .2)) return;
      if (on(r)) { handPose(i, REST); knobDip.push(-14); } if (hold(r, .2)) return;
    }
    const round = wokeBy === 'studio' ? LOOK_GO : LOOK_ROUND;
    for (let j = 0; j < round.length; j++) { if (on(r)) headTo(round[j][0] * wakeDir); if (hold(r, round[j][1])) return; }
    if (wokeBy === 'pointer') { if (on(r)) { headFree(); lm = 3; blind = false; } if (hold(r, .9)) return; }   // woken by the pointer, it looks at it (its gaze)
    if (on(r)) { headFree(); lookFree(); nod(); joy(.4); } hold(r, .3);
  };
  /** From drowsy, a small embarrassed start: head up, eyes wide, a hop and a jolt of the lid, a sheepish look away, and back. */
  const startled = (r: Run) => {
    if (on(r)) {
      zTo('droop', 0, 26); zTo('eyes', 0, 9); zTo('dim', 0, 5); zTo('lids', 0, 12); wide(.6);
      for (let i = 0; i < 2; i++) { off[i][0] = off[i][1] = off[i][2] = 0; handPose(i, REST); }
      closeHatch(); pulse.to(0, { response: .5, damping: 1 }); hop(2.2); blink(1); headYaw.push(-wakeDir * 220); wobV -= .5; stT.heat = .12; stT.smile = .05;   // (woken in its yawn: the glow goes out)
    }
    if (hold(r, .45)) return;
    if (on(r)) headTo(wakeDir * 34); if (hold(r, .5)) return;   // looks away, a little embarrassed
    if (on(r)) { headFree(); stT.smile = .35; if (wokeBy === 'pointer') { lm = 3; blind = false; } } if (wokeBy === 'pointer' && hold(r, .7)) return;   // and back, at the pointer
    if (on(r)) { lookFree(); blink(.5); } hold(r, .2);
  };
  // reduced motion: no acts, a short fade to each still pose (contract-bisque §11); its standby LED is steady
  const rmAsleep = (r: Run) => {
    if (on(r)) { for (let j = 0; j < STANDBY.length; j++) zTo(STANDBY[j], 1, 10); stT.heat = stT.smile = 0; off[0][1] = off[1][1] = 0; handPose(0, DOCK); handPose(1, DOCK); }
    hold(r, 0);
  };
  const rmWake = (r: Run) => { if (on(r)) { for (let j = 0; j < ZK.length; j++) zTo(ZK[j], 0, 10); off[0][1] = off[1][1] = 0; handPose(0, REST); handPose(1, REST); } hold(r, .35); };
  const awake = () => { for (let j = 0; j < ZK.length; j++) zSet(ZK[j], 0); phase = 'awake'; blind = false; settle(); };
  /** Into its own rest, from awake: its mood its own from today's calm, its hands its own, at rest; an emote put back first. */
  const own = () => {
    if (e) { e = null; script = null; settle(); }
    if (phase !== 'awake') return;
    Object.assign(st, CALM); Object.assign(stT, CALM); held = CALM.heat; handPose(0, REST); handPose(1, REST);
  };
  const toDrowsy = () => { own(); phase = 'drowsy'; begin(drowsy, () => { slowAt = rt + rnd(8, 14); }); };
  const toAsleep = () => { own(); phase = 'asleep'; slowAt = Infinity; begin(rm ? rmAsleep : powerDown, () => { dreamAt = rt + rnd(6, 10); }); };
  const toWake = () => {
    const deep = Zv.sink > .4 || Zv.eyes > .8;
    phase = 'waking'; wakeDir = sgn(); wokeBy = wakeBy; wakeBy = null; headFree(); lookFree(); blind = true; dreamAt = slowAt = Infinity;
    begin(rm ? rmWake : deep ? boot : startled, awake);
  };

  /** The still stack's servo twitch, against the wobble's side (contract-bisque §3.4): the lid and the roll kick the other way, a blink; no sideways kick. */
  const servoTwitch = (side: number) => { headYaw.push(-side * 260); rollK.push(-side * 90); blink(.8); };

  // ---- the page's cues (body.ts `Cues`; interfaces.md, the cue table)
  const cue = (k: CueKind, v: number) => {
    switch (k) {
      case 'blink': blink(v > 0 ? v : 1); break;
      case 'open': if (v >= .5) openHatch(6, 30); else openHatch(7, 26); break;   // 1: the ember's pop; 0: a thought stowed (contract-bisque §2.2)
      case 'shut': closeHatch(); break;
      case 'wind': windSide = v < 0 ? -1 : 1; windT = .4; break;   // the shooting hand draws back a hair, away from its target (contract-bisque §4.1)
      case 'recoil': {   // the hand kicks back, the body gives a little, the lid ticks (contract-bisque §4.1)
        const s = v < 0 ? -1 : 1;
        windT = 0; o.kick[s < 0 ? 0 : 1][0] -= s * 380; kickX.push(-s * 70); rollK.push(s * 70); headYaw.push(-s * 120); wobV -= .25;
        break;
      }
      case 'joy': joy(v > 0 ? v : .3); break;
      case 'wide': wide(v > 0 ? v : .35); break;
      case 'dip': knobDip.push(-Math.abs(v || 28)); break;
      case 'twitch': servoTwitch(v < 0 ? -1 : 1); break;
    }
  };

  return {
    emotes,
    // the head turns first (.3 s), then it tucks and unlatches (.14 s), then a crisp move with one small overshoot (contract-bisque §8, spec §11.6)
    trip: { lead: .44, damping: .72, thrown: .78, press: { mass: 2.5, vx: 0, vy: .22, base: 80, max: 500, dy: 6 } },   // its arrival's soft press (§7, §8)
    // its eyes are quicker than the driver's 9 a second, and its squash stops dead, with no jelly tail (contract-bisque §2.4, §2.5)
    drive: { look: 16, wob: { damp: 11.8, snap: true } },
    shape(out, f, dt) {
      rm = reduced(); rt += dt;
      o.kick[0][0] = o.kick[0][1] = o.kick[0][2] = o.kick[1][0] = o.kick[1][1] = o.kick[1][2] = 0; o.press = 0;
      if (first) {   // what the page sent before it was made is not its to answer; a body put on while it sleeps is asleep already
        first = false;
        for (let j = 0; j < CUES.length; j++) seen[CUES[j]] = f.cue[CUES[j]];
        if (f.rest === 'asleep') {
          own(); phase = 'asleep'; restWas = 'asleep'; dreamAt = rt + rnd(6, 10);
          for (let j = 0; j < STANDBY.length; j++) zSet(STANDBY[j], 1);
          zSet('droop', rm ? 0 : .3); stT.heat = st.heat = 0; stT.smile = st.smile = 0; handPose(0, DOCK); handPose(1, DOCK);
        }
      }
      for (let j = 0; j < CUES.length; j++) { const k = CUES[j], c = f.cue[k]; if (c > seen[k]) cue(k, f.cue.v[k]); seen[k] = c; }

      // where it is on the ladder: its own act for each change (it plays out, whatever the ladder says next, unless it is sent back to sleep)
      wakeBy = f.woke;   // (said on the frame its rest becomes 'waking', the frame `toWake` reads it; null on every other)
      if (f.rest !== restWas) {
        if (f.rest === 'drowsy' && !rm && phase === 'awake') toDrowsy();   // a boot plays out (contract-bisque §10); reduced motion: no drowsy, only the standby
        else if (f.rest === 'asleep' && phase !== 'asleep') toAsleep();
        else if ((f.rest === 'awake' || f.rest === 'waking') && (phase === 'drowsy' || phase === 'asleep')) toWake();
        restWas = f.rest;
      }
      if (!act && phase === 'asleep' && !rm && rt >= dreamAt) {
        dreamN = Math.floor(Math.random() * 3); twitch = Math.random() < .35 ? (Math.random() < .5 ? 0 : 1) : -1;
        begin(dream, () => { dreamAt = rt + rnd(6, 10); });
      }
      if (!act && phase === 'drowsy' && !rm && rt >= slowAt) begin(slowBlink, () => { slowAt = rt + rnd(8, 14); });   // so it does not freeze (contract-bisque §10)
      if (act && !play(ar, dt, act)) { const d = actDone; act = actDone = null; d?.(); }

      // an emote: played on its own clock while it is awake (never under reduced motion), and put back when it ends or the ladder ends it. With no kind
      // given (kind -1: the picker gives none), it picks one of the emote's own 3 at random, never the last (contract-bisque §9), and its own speed and
      // size, about 15% either way (the prototype's). A kind of 0 or more is the caller's choice.
      const fe = phase === 'awake' && !rm ? f.emote : null;
      if (fe && (fe !== e || fe.t < eT)) {
        const given = fe.kind >= 0;
        let k = given ? Math.min(2, Math.floor(fe.kind)) : Math.floor(Math.random() * 3);
        if (!given && k === lastKind[fe.id]) k = (k + 1 + Math.floor(Math.random() * 2)) % 3;
        settle(); e = fe; eT = 0; ek = lastKind[fe.id] = k; ed = fe.dir; es = given ? fe.size : rnd(.88, 1.08); eq = given ? 1 : rnd(.85, 1.15);
        eR = Math.random(); eD = sgn(); lastC = 1; script = TABLE[fe.id]?.run ?? null; restart(er);
        const g = f.gaze; aware = !!g;
        if (g && !given && TABLE[fe.id]?.pointer) ed = g[0] < 0 ? -1 : 1;   // the picker's wave goes to the side of what it looks at (the pointer); a dir given wins
      }
      if (e && fe !== e) { e = null; script = null; settle(); }
      if (e && script) {
        const de = Math.max(0, e.t - eT) * eq; eT = e.t;
        if (glintT >= 0) glintT = glintT + de / .55 >= 1 ? -1 : glintT + de / .55;   // the glint runs .55 s
        if (!play(er, de, script)) { script = null; settle(); }
      }

      // a trip: the head goes first; then it tucks its hands and unlatches its lid; the lid clicks down when it lands (contract-bisque §8)
      if (f.trip) {
        tripT += dt;
        if (!tucked && (f.trip === 'go' || tripT >= .3)) { tucked = true; hatchLift.to(2.4, { response: .12, damping: .6 }); }
      } else if (tripWas) { tucked = false; tripT = 0; closeHatch(); }
      tripWas = !!f.trip;
      windT = Math.max(0, windT - dt);

      // what moves by itself: the sleep layers, the moods it keeps, a dream, joy, the springs
      for (let j = 0; j < ZK.length; j++) { const k = ZK[j]; Zv[k] = ease(Zv[k], ZT[k], ZR[k], dt); }
      dreamP *= Math.exp(-dt / .14);
      joyA = damp(joyA, rt < joyUntil ? 1 : 0, 14, dt);
      for (let j = 0; j < MOOD.length; j++) { const k = MOOD[j]; st[k] = ease(st[k], stT[k], rm ? 10 : 8, dt); em[k] = damp(em[k], emT[k], 8, dt); }
      st.heat = rm ? ease(st.heat, stT.heat, 10, dt) : ease(st.heat, stT.heat, 3, dt);
      if (glitchT > 0) glitchT -= dt;
      const gj = glitchT > 0 && !rm;
      step(nodS, dt); step(kickX, dt); step(rollK, dt); sv(knobDip, dt, .1); sv(lidTilt, dt, .2); step(pulse, dt); step(hatchLift, dt); step(hatchTilt, dt);
      // the lid on its seat: what goes past it is stopped there with a little bounce, the click (contract-bisque §2.2)
      if (hatchLift.value < 0) { const v = -hatchLift.velocity; hatchLift.value = 0; hatchLift.velocity = v > 30 ? v * .2 : 0; if (v > 20) { knobDip.push(-Math.min(60, v * .25)); wobV -= Math.min(.25, v / 900); } }
      if (hatchTilt.value < 0) { const v = -hatchTilt.velocity; hatchTilt.value = 0; hatchTilt.velocity = v > 30 ? v * .2 : 0; }
      for (let i = 0; i < 2; i++) { sv(wrist[i], dt, .5); sv(flex[i], dt, .6); }
      // its own hop and squash beside the driver's: the same spring, one that stops dead (contract-bisque §2.5)
      if (air > 0 || airV !== 0) { airV -= 18 * dt; air += airV * dt; if (air <= 0) { if (airV < -1) wobV -= clamp(-airV * .3, .4, 2); air = airV = 0; } }
      wobV += (-90 * wob - 11.8 * wobV) * dt; wob += wobV * dt;
      if (rm || (Math.abs(wob) < .006 && Math.abs(wobV) < .08)) wob = wobV = 0;
      const ownRest = phase !== 'awake', hopU = air * U * .6;

      // the eyes and the head: the lid turns first on its servo, the body after it, a beat late (contract-bisque §2.2)
      // what it attends to (`gaze`: the driver's explicit look, never a glance or the working mood's stand-in): the lid turns to it and goes home with none
      const gaze = f.gaze, thinks = !ownRest && !f.trip && thinking(f);   // (a trip keeps its glide's lean: contract-bisque §8)
      thinkM = damp(thinkM, thinks ? 1 : 0, 8, dt);
      let tx = 0, ty = 0, raw = 0, ax = 0, ay = 0, mine = true, aimed = true;   // (ax, ay: what the lid leans to)
      if (Zv.eyes > .5) aimed = false;
      else if (lm === 1 || lm === 2 || glintLook) {   // a point near its middle: aimed as the prototype aims, by its px from the face
        const p = glintLook ? null : lm === 1 ? lp : sent[lh], gt = Math.max(0, glintT);
        const x = p ? p[0] : glintDir * (-.62 + 1.24 * gt), y = p ? p[1] + (lm === 2 ? lho / B : 0) : .36 + .44 * Math.sin(Math.PI * gt);
        tx = ax = clamp(x * B / 240, -1, 1); ty = ay = clamp((y * B + 4) / 240, -1, 1); raw = x * B / 150;
      } else if (hoOn) { tx = ho / 62 * .9; aimed = false; }
      else if (blind && phase === 'waking') aimed = false;   // (eyes level, lid home: `blind`)
      else if (thinks && !gaze) aimed = false;   // thinking with nothing to look at: face up, eyes level (contract-bisque §2.5)
      // what it attends to, or glances: a page look is its px over 240, the head's over 150; a glance leaves the lid where it is
      else if (gaze) { mine = false; raw = 1.6 * gaze[0]; ax = gaze[0]; ay = gaze[1]; }
      else { mine = false; aimed = false; }
      if (!mine) { tx = f.look[0]; ty = f.look[1]; }
      lw = damp(lw, mine ? 1 : 0, 16, dt); lx = damp(lx, tx, 16, dt); ly = damp(ly, ty, 16, dt);
      headYaw.to(hoOn ? ho : aimed ? clamp(raw, -1, 1) * 62 : 0);
      headLean.to(hoOn ? 9 * Math.min(1, Math.abs(ho) / 40) : aimed ? clamp(9 * Math.abs(ax) - 10 * ay, -9, 12) : 0);
      sv(headYaw, dt, .4); sv(headLean, dt, .3);
      bodyAim = damp(bodyAim, headYaw.value, 6, dt);
      turnS.to(bodyAim * .4); step(turnS, dt);

      // the antenna: a blink, its think glow, a pulse, the lens dim when the head is turned from its body, the standby LED (contract-bisque §2.3)
      think = ease(think, Math.max(f.pose === 'juggle' || f.pose === 'work' ? 1 : 0, thinkE), 3, dt);
      antBlink *= Math.exp(-dt / .14);
      const breathing = think * (.42 + (rm ? 0 : .16 * Math.sin(f.time * TAU * .8)));
      const seek = clamp(Math.abs(headYaw.value - turnS.value) / 45, 0, 1) * .3, pl = pulse.value / 100, dimA = 1 - .6 * Zv.dim;
      const stby = Zv.stby * (rm ? .12 : .05 + .2 * (.5 - .5 * Math.cos(TAU * f.time / 3)));
      const lvl = Math.max(breathing * dimA, antBlink * (1 - .3 * Zv.dim), pl * dimA, seek * dimA, stby);

      // the frame: its own mood while it is not plainly awake, else the driver's with what an emote adds
      const wideK = rt < wideUntil ? 1.18 : 1, eyesK = sweep >= 0 ? 0 : Zv.eyes, shut = (1 - eyesK) * (1 - Zv.lids) * (gj ? .25 + Math.random() * .9 : 1);
      if (ownRest) {
        if (rt > blinkAt) { blinkT = .16; blinkAt = rt + 2.2 + Math.random() * 4; }
        blinkT = Math.max(0, blinkT - dt);
        held = Math.max(st.heat, held - dt);
        out.open = st.open * wideK * (1 - (blinkT > 0 ? Math.sin(Math.PI * (1 - blinkT / .16)) : 0)) * shut;
        out.smile = clamp(st.smile + .06 + joyA * .4, -1, 1); out.arc = joyA; out.droop = 0; out.mouth = st.mouth; out.breathe = 0;
        out.heat = clamp(.02 + .55 * held, 0, 1) * (1 - .6 * Zv.dim);
        out.pitch = st.pitch - ly * .2;
        out.roll = (rm ? 0 : Math.sin(f.time * .7) * .02 * .45) + .16 * lx;
        out.lift = st.lift * U; out.hop = 0;
      } else {
        // thinking, its own face: eyes open .9, not the working mood's squint (.72); a small smile (.15); face up, the mood's pitch and its look down gone
        out.open += (Math.min(.9, out.open * 1.25) - out.open) * thinkM;
        out.smile += (.15 + .06 - out.smile) * thinkM;
        out.pitch += (-ly * .2 - out.pitch) * thinkM;
        out.open *= wideK * em.open * shut;
        out.smile = clamp(out.smile + em.smile + joyA * .4, -1, 1); out.arc = Math.max(out.arc, joyA); out.mouth = Math.min(1, out.mouth + em.mouth);
        out.heat *= 1 - .6 * Zv.dim;
        out.pitch += em.pitch; out.lift += em.lift * U;
      }
      out.lift += hopU; out.hop += hopU;
      out.pitch += nodS.value * DEG * .45 + Zv.sink * .1 + Zv.droop * .08;
      out.roll += rollK.value * DEG + (gj ? (Math.random() - .5) * .09 : 0);
      out.squash += wob * .7;
      out.turn = turnS.value * DEG + (rm ? 0 : Math.sin(f.time * TAU * .07) * .13);
      out.look[0] = f.look[0] + (lx - f.look[0]) * lw + (gj ? (Math.random() - .5) * 1.2 : 0); out.look[1] = f.look[1] + (ly - f.look[1]) * lw;
      out.dim = clamp(Zv.dim * (1 - dreamP), 0, 1);

      // the hands: the driver's pose held still, a pose of its own (a trip's tuck, where it thinks, asleep), or an emote's points, turned into its frame
      const c = Math.cos(out.turn), s = Math.sin(out.turn), wind = windT > 0 ? (windSide < 0 ? 0 : 1) : -1;
      for (let i = 0; i < 2; i++) {
        const a = out.aim[i], back = i === wind ? windSide * 5 : 0;
        if (f.reach[i]) { a[0] -= back / B; continue; }   // where the page asked: left as it is
        const mode = ownRest ? 1 : hm[i], p = mode === 1 ? hp[i] : tucked ? TUCKED : f.pose === 'rest' ? REST : f.pose === 'juggle' ? READY : null;
        if (mode === 2) { const h = ha[i]; a[0] = h[0] * c - h[2] * s; a[1] = h[1]; a[2] = h[0] * s + h[2] * c; }
        else if (p) { a[0] = p[i][0] * W * REACH; a[1] = p[i][1] * U; a[2] = p[i][2] * W; }
        a[0] += (off[i][0] - back) / B; a[1] += off[i][1] / B; a[2] += off[i][2] / B;
        sent[i][0] = a[0] * c + a[2] * s; sent[i][1] = a[1]; sent[i][2] = a[2] * c - a[0] * s;   // in the viewer's frame, as the eyes aim
      }

      // and to its body
      const lift = hatchLift.value, tip = headLean.value + nodS.value * .9 + Zv.droop * 16 + Zv.sink * 5;
      // the help mood's worried shake (drive.ts: its turn, sin 3.8 t x .13 rad): Bisque's body turns after its lid, so the lid shakes it
      shakeK = damp(shakeK, !ownRest && f.pose === 'help' ? 1 : 0, 8, dt);   // (not over its own boot or start: the driver's startle is 'help' too)
      out.head.turn = headYaw.value * DEG - out.turn + Math.sin(f.time * 3.8) * .13 * shakeK; out.head.lean = tip * DEG; out.head.hatch = lift / 6; out.head.light = lvl;
      o.lift = lift / B; o.hinge = hatchTilt.value * DEG; o.tilt = lidTilt.value * DEG;
      o.hue = antBlink > breathing ? .5 + .5 * antBlink : .62 + .2 * pl; o.dip = knobDip.value / B;
      for (let i = 0; i < 2; i++) { o.wrist[i] = wrist[i].value * DEG; o.flex[i] = flex[i].value / 100; }
      o.flat = Zv.eyes > .015 || Zv.lids > .015 || sweep >= 0 ? 1 : 0; o.sweep = sweep; o.sink = Zv.sink; o.dream = dreamP;
      o.x = (kickX.value + (gj ? (Math.random() - .5) * 6 : 0)) / B;
      o.glint = glintT; o.glintDir = glintDir;
      out.own.bisque = o;
    },
  };
};
