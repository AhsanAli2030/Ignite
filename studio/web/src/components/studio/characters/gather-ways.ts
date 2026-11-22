/**
 * Gather's ways (docs/superpowers/specs/2026-11-22-gather-and-bisque/contract-gather.md §7, §8; spec §4.8): its seven emotes, drowsy, asleep and
 * waking, as frame shaping, its trip (today's), and its answer to the ember's wind-up and snap (contract-gather §4.2). Ported from the approved
 * prototype (design/kiln/prototypes/characters/gather.js:934-1318), which built them the same way: over the frame the behaviour made.
 *
 * Three small layers, so nothing pops: `XE`, what an emote asks this frame (scaled by its gain, which falls to nothing in about .3 s when it is let
 * go); `XS`, what drowsy, asleep and waking ask (on the sleep spring and the drowse level, smooth by themselves); and `XF`, the two eased into the
 * frame, each channel at its own rate. What the prototype asked of its driver (a kick of the squash spring, a hop, a flash of heat, a look, the hands'
 * pose and their pace, no blinks while asleep) the ways do here on top of the frame, the driver's way. `dx` and `dy` are the prototype's px at its
 * 120 px body (world units are px / 57.14, contract-gather §0 rule B); the spark is in the product's px (rule A); the hands are in half its size.
 * The page decides when (`BodyFrame.emote`, `rest`, `cue`); the ways only how.
 */
import type { BodyFrame, EmoteDef, EmoteNow, Rest, Vec3 } from '@/creature/body';
import type { Placing } from '@/creature/floating';
import { GATHER_MOTION, PERCH_Y, UNIT_PX, placeGather, type GatherOwn } from '@/creature/gather';
import { TAU, clamp, damp, lerp, reduced } from '@/creature/math';
import type { Ways } from './manner';

const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** 0 to 1 and back: rises over `up` from t0, holds, falls over `down` (smooth both ways). */
const env = (t: number, t0: number, up: number, hold: number, down: number) => smooth(t0, t0 + up, t) * (1 - smooth(t0 + up + hold, t0 + up + hold + down, t));
/** A quick attack and a decay, from t0: a beat, a flicker. */
const pulse = (t: number, t0: number, a: number, d: number) => (t < t0 ? 0 : (1 - Math.exp(-(t - t0) / a)) * Math.exp(-(t - t0) / d));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const sgn = () => (Math.random() < .5 ? -1 : 1);
/** `c` eased toward `t` at `rate` a second, also under reduced motion (the layers fade there too, at 7 a second). */
const ease = (c: number, t: number, rate: number, dt: number) => c + (t - c) * (1 - Math.exp(-rate * dt));

/**
 * A spring for values that live between 0 and 1 (gather.js:33): Kiln's exact step, without its rest snap within .05 (a lot here). A spring, a
 * gravity or a drag moves everything in the ways: nothing is tweened.
 */
function fine(response: number, damping: number) {
  const s = {
    value: 0, velocity: 0, target: 0, response, damping,
    to(t: number, r?: number, d?: number) { s.target = t; if (r != null) s.response = r; if (d != null) s.damping = d; return s; },
    set(v: number) { s.value = s.target = v; s.velocity = 0; return s; },
    push(v: number) { s.velocity += v; return s; },
    step(dt: number) {
      const w = TAU / s.response, z = clamp(s.damping, .05, 1), a = s.value - s.target, v = s.velocity, e = Math.exp(-z * w * dt);
      if (z === 1) { const b = v + w * a; s.value = s.target + (a + b * dt) * e; s.velocity = (b - w * (a + b * dt)) * e; }
      else { const wd = w * Math.sqrt(1 - z * z), c = (v + z * w * a) / wd, cs = Math.cos(wd * dt), sn = Math.sin(wd * dt); s.value = s.target + e * (a * cs + c * sn); s.velocity = e * (v * cs - (a * wd + c * z * w) * sn); }
      return s.value;
    },
  };
  return s;
}

/** The prototype's px per world unit (its body was 120 px tall): `dx` and `dy` are in these. */
const PX = 120 / 2.1;
/** The product's px per world unit: the spark is in these. */
const U = UNIT_PX;
/** Half its height and half its width, world units: the hands' poses are in these, as drive.ts's are. */
const HU = 1.05, HW = 1;
/** MANNER.gather.g, its drops' gravity (1450 px/s²), in world units; a hop's (drive.ts `G`, half-heights/s²). */
const G_SPARK = 1450 / U, G_HOP = 18;
/** Its eyes reach the end of their range at 200 px from its middle (gather.js:1398, `200 * Z` there). */
const LOOK = 200 / U;
/** The prototype's look scale in its own px (`200 * Z`), for the looks it gave in page px. */
const LOOK_PX = 200 * 120 / 76;

type V = { dir: 1 | -1; size: number; speed: number; kind: number };
/**
 * One emote: what the picker reads (`w` its weight, small ones the most often; `dur` the end of its longest variant on its own clock, the spark's at its
 * largest and slowest; `pointer`: it wins while the pointer is near; contract-gather §8.1), how many variants it has, and how it plays.
 */
interface Emote { id: string; w: number; kinds: number; dur: number; pointer?: boolean; start(v: V): void; step(dt: number, t: number, v: V): boolean; cancel?(): boolean; end?(): void }
const KX = ['dx', 'dy', 'xsy', 'yaw', 'pitch', 'roll', 'lift', 'heat', 'mouth', 'smile', 'open', 'arc', 'glassP', 'refl', 'dim'] as const;
type K = (typeof KX)[number];
/** How fast each channel follows its target, a second (contract-gather §7); 7 under reduced motion. */
const RX = [25, 25, 30, 100, 22, 60, 30, 18, 22, 12, 20, 14, 12, 12, 10];
type X = Record<K, number> & { lid: number };
const mkX = (): X => ({ dx: 0, dy: 0, xsy: 0, yaw: 0, pitch: 0, roll: 0, lift: 0, heat: 0, mouth: 0, smile: 0, open: 0, arc: 0, glassP: 0, refl: 0, dim: 0, lid: 0 });
const zero = (o: X) => { for (let i = 0; i < KX.length; i++) o[KX[i]] = 0; o.lid = 0; };
const set3 = (a: Vec3, x: number, y: number, z: number) => { a[0] = x; a[1] = y; a[2] = z; };
const pose = (H: [Vec3, Vec3], lx: number, ly: number, lz: number, rx: number, ry: number, rz: number) => { set3(H[0], lx, ly, lz); set3(H[1], rx, ry, rz); };

const REST_H: [Vec3, Vec3] = [[-1.2, -.3, .27], [1.2, -.3, .27]];
const SAG: [Vec3, Vec3] = [[-1.12, -.5, .27], [1.12, -.5, .27]], TUCK: [Vec3, Vec3] = [[-.98, -.2, .38], [.98, -.2, .38]];
const START_H: [Vec3, Vec3] = [[-1.32, .62, .25], [1.32, .62, .25]], MOUTH_H: Vec3 = [.16, -.26, 1.22];

export const gatherWays = (): Ways => {
  // ---- the layers, and what the prototype's driver did for them
  const XE = mkX(), XS = mkX(), XF = mkX();
  const HE: [Vec3, Vec3] = [[0, 0, 0], [0, 0, 0]], HS: [Vec3, Vec3] = [[0, 0, 0], [0, 0, 0]];
  let wE = 0, wS = 0;
  /** Its own squash spring (drive.ts's: a kick here adds to the driver's), its own hop, its own flash of heat. */
  let wob = 0, wobV = 0, air = 0, airV = 0, flash = 0, rm = false;
  const wobble = (v: number) => { wobV += v; };
  const hop = (v: number) => { if (!rm) airV = Math.max(airV, v); };
  const flashHeat = () => { flash = 1; };
  /** What it looks at (x right, y up, -1 to 1), until when (`clock`), and how much of its eyes it has (eased). */
  let clock = 0, lookX = 0, lookY = 0, lookUntil = -1, lw = 0, ax = 0, ay = 0, drvLook = 0;
  const attend = (x: number, y: number, sec: number) => { lookX = clamp(x, -1, 1); lookY = clamp(y, -1, 1); lookUntil = clock + sec; };
  const o: GatherOwn = {
    sl: 0, xsy: 0, dx: 0, dy: 0, glassP: 0, refl: 0,
    rip: { n: 0, x: 0, y: 1, z: .3, a: 0 }, spark: { on: false, x: 0, y: 0, d: 12, a: 0, lx: 0, ly: 0, z: 60, p: 0 }, knock: { n: 0, x: 0, y: 0, vx: 0, vy: 0 },
  };
  /** A ring runs out over the glass from (x, y, z), in the body's own space. */
  const ripple = (x: number, y: number, z: number, a: number) => { const r = o.rip; r.n++; r.x = x; r.y = y; r.z = z; r.a = a; };

  /** Where it was drawn last frame (as drawn, world units): its middle, the top of its head, its two palms. */
  const geo = { mx: 0, my: 0, top: 1.04, palms: [[-1.2, -.3], [1.2, -.3]] as [number, number][] };
  const pl: Placing = { bob: 0, squash: 0, breath: 0, stretch: 0, lift: 0, x: 0 };
  /**
   * Places the body as floatingBody will draw it from `out`, so a held spark sits in its hand. It repeats floating.ts `draw`'s placing (the bob,
   * squash and breath at floating.ts:143-145, the height at :148, the hands at :168 and the palms at :175) and then Gather's own
   * `placeGather`: a change to either is a change here.
   */
  function measure(out: BodyFrame) {
    const t = out.time, M = GATHER_MOTION;
    pl.bob = Math.sin(t * M.hz * TAU) * M.bob * HU * (1 - .7 * out.breathe);
    pl.squash = clamp(out.squash, -.5, .8) * .14 * (.35 + M.squash);
    pl.breath = Math.sin(t * (out.breathe > .5 ? 1.5 : 2.4)) * (.01 + .024 * out.breathe);
    pl.stretch = 0; pl.lift = out.lift; pl.x = 0;
    placeGather(pl, o);
    const sy = (1 + pl.squash + pl.breath) * (1 + pl.stretch), c = Math.cos(out.turn), s = Math.sin(out.turn);
    geo.mx = pl.x; geo.my = pl.lift + pl.bob; geo.top = geo.my + 1.04 * sy;
    for (let i = 0; i < 2; i++) { const h = out.hands[i], p = geo.palms[i]; p[0] = pl.x + h[0] * c + h[2] * s; p[1] = h[1] + pl.lift + pl.bob * .6; }
  }

  // ---- the spark it tosses to itself: on its own, so that pocketing it finishes whatever becomes of the emote (contract-gather §8.2.2)
  const sp = { on: false, st: 'hold' as 'hold' | 'air' | 'pocket', x: 0, y: 0, vx: 0, vy: 0, hand: 1, kind: 1, age: 0, lv: 0, pt: 0, x0: 0, y0: 0, p0: 0, z: 60, p: 0 };
  const sparkForm = (hand: number) => { sp.on = true; sp.st = 'hold'; sp.hand = hand; sp.x = geo.palms[hand][0]; sp.y = geo.palms[hand][1] + 3 / U; sp.age = 0; sp.lv = 0; sp.z = 60; sp.p = 0; };
  const sparkPocket = () => { sp.st = 'pocket'; sp.pt = 0; sp.x0 = sp.x; sp.y0 = sp.y; sp.p0 = sp.p; };
  /** After `measure`: the spark held in a hand as the hand is drawn, pulled into its body as it is pocketed, and its light (gather.js:1117-1152). */
  function sparkStep(dt: number) {
    const s = o.spark;
    if (!sp.on) { s.on = false; s.p = 0; return; }
    sp.age += dt;
    let a = clamp(sp.age / .2, 0, 1), d = 12;   // it forms in the hand over 200 ms
    if (sp.st === 'hold') { sp.x = geo.palms[sp.hand][0]; sp.y = geo.palms[sp.hand][1] + 3 / U; }
    if (sp.st === 'pocket') {   // into it, under the top of its head, as if by gravity: faster and faster, smaller, gone in .22 s; its light goes with it
      sp.pt += dt;
      const u = clamp(sp.pt / .22, 0, 1), e = u * u;
      sp.x = lerp(sp.x0, geo.mx, e); sp.y = lerp(sp.y0, geo.my + 6 / U, e); a *= 1 - e; d = 12 * (1 - .6 * e); sp.p = sp.p0 * (1 - u);
      if (u >= 1) sp.on = false;
    } else {   // far and faint up high, a tight pool as it skims the perch
      sp.lv = Math.min(1, sp.lv + dt / .16);
      sp.z = ease(sp.z, clamp(16 + .45 * Math.max(0, (sp.y - PERCH_Y) * U), 14, 78), 9, dt); sp.p = ease(sp.p, .42 * sp.lv, 14, dt);
    }
    s.on = sp.on; s.x = sp.x; s.y = sp.y; s.d = d; s.a = a; s.lx = sp.x; s.ly = sp.y; s.z = sp.z; s.p = sp.on ? sp.p : 0;
  }

  // ---- the emotes (contract-gather §8.2). step(dt, t, v) writes XE and the hands' pose (HE, wE) and says when it is over; `t` is its own clock.
  const STRETCH: Emote = (() => {   // it grows tall and thin (the volume is kept), holds a beat, drops back with a jiggle
    const s = fine(.36, .7); let i = 0, sc: number[][] = [];
    return {
      id: 'stretch', w: 2.2, kinds: 3, dur: 3,
      start(v) { s.set(0); i = 0; sc = v.kind === 2 ? [[.1, .4, .26, .55], [.55, 0, .3, .5], [1, 1, .38, .7], [2, 0, .34, .3]] : [[.16, 1, .38, .72], [1.3, 0, .34, .3]]; },
      step(dt, t, v) {
        while (i < sc.length && t >= sc[i][0]) { s.to(sc[i][1], sc[i][2], sc[i][3]); i++; }
        s.step(dt);
        const e = s.value, hold = v.kind === 2 ? env(t, 1.15, .25, .65, .3) : env(t, .5, .2, .6, .2), tremor = .012 * Math.sin(t * TAU * 9) * hold;
        XE.xsy = .3 * v.size * e - .05 * env(t, 0, .1, .05, .12);   // a small crouch first, then up; the drop overshoots below rest: a squash and a jiggle
        XE.lift = .1 * clamp(e, 0, 1.3);                            // up on tiptoe
        XE.roll = (v.kind === 1 ? -v.dir * .1 * clamp(e, 0, 1.2) : 0) + tremor; XE.dx = v.kind === 1 ? v.dir * 5 * clamp(e, 0, 1) : 0;
        XE.lid = .95 * hold; XE.mouth = .3 * hold; XE.smile = .5 * hold; XE.heat = .14 * hold;
        wE = v.kind === 2 ? env(t, .85, .3, .85, .35) : env(t, .06, .3, .95, .35);
        pose(HE, -1.12, 1.05 + .04 * Math.sin(t * 7), .3, 1.12, 1.05 + .04 * Math.sin(t * 7 + 1.4), .3);   // arms up and out, a V
        return t > (v.kind === 2 ? 3 : 2.4);
      },
    };
  })();

  const SHIVER: Emote = (() => {   // a ripple runs over its glass like a chill, the glow flickers once
    let a = false, b = false;
    return {
      id: 'shiver', w: 2.5, kinds: 2, dur: 2,
      start() { a = b = false; },
      step(dt, t, v) {
        if (!a && t > .1) { a = true; ripple(0, .95, .3, 1); wobble(-.8); }
        if (v.kind === 1 && !b && t > .62) { b = true; ripple(.2, .9, .3, .85); wobble(-.5); }
        const d = Math.exp(-Math.max(0, t - .05) * 1.8) * smooth(0, .06, t);
        XE.roll = .05 * v.size * Math.sin(t * TAU * 13) * d; XE.dx = 1.6 * Math.sin(t * TAU * 17 + .6) * d;
        XE.xsy = .02 * Math.sin(t * TAU * 19) * d - .03 * env(t, 0, .1, 1, .4);
        XE.heat = .4 * pulse(t, .44, .04, .22) - .09 * pulse(t, .28, .03, .12);   // it dims a hair, then flickers once
        XE.glassP = .3 * pulse(t, .44, .04, .22);
        XE.lid = .4 * env(t, .04, .1, 1.1, .4); XE.mouth = .1 * env(t, .08, .1, 1, .3); XE.smile = -.35 * env(t, .06, .1, 1.1, .4);
        wE = env(t, 0, .12, 1.1, .4);
        const jx = .03 * Math.sin(t * TAU * 15) * d, jy = .04 * Math.sin(t * TAU * 18 + 1) * d;
        pose(HE, -.7 + jx, -.1 + jy, .62, .7 - jx, -.1 - jy, .62);   // the hands pulled in close, trembling
        return t > 2;
      },
    };
  })();

  const SPIN: Emote = (() => {   // a happy pirouette: a hop, hands flung out and trailing, settling with a wobble
    const y = fine(.8, .55); let turns = 1, dir = 1, go = false, tgt = 0;
    return {
      id: 'spin', w: 1.1, kinds: 3, dur: 3.4,
      start(v) { turns = v.kind === 2 ? 2 : 1; dir = v.dir; go = false; tgt = TAU * turns * dir; y.set(0); y.to(-dir * .38, .3, .6); },
      cancel() { go = true; y.to(tgt, .38, .8); return true; },   // let go of a spin by finishing the turn quickly, never by unwinding it
      step(dt, t, v) {
        if (!go && t >= .4) { go = true; y.to(tgt, (turns === 2 ? 1.1 : .8) / v.speed, .55); hop(3.4); wobble(1); }
        y.step(dt);
        const w = y.velocity, lag = clamp(w * .055, -1.1, 1.1), fl = 1.5 + .3 * Math.min(1, Math.abs(w) / 8), e = env(t, .3, .2, 1.5, .5);
        XE.yaw = y.value; XE.roll = -dir * .06 * Math.min(1, Math.abs(w) / 10);
        XE.arc = .95 * e; XE.smile = .8 * e; XE.mouth = .3 * e; XE.heat = .3 * e; XE.glassP = .15 * e;
        wE = env(t, .1, .25, 1.7, .4);
        const c = Math.cos(-lag), s = Math.sin(-lag);   // arms out, turned back by `lag` about the body's own up: they trail the spin
        set3(HE[0], -fl * c + .1 * s, .3, fl * s + .1 * c); set3(HE[1], fl * c + .1 * s, .3, -fl * s + .1 * c);
        if ((go && t > .8 && Math.abs(y.value - tgt) < .02 && Math.abs(y.velocity) < .15) || t > 3.4) { y.set(0); XF.yaw = 0; XE.yaw = 0; return true; }   // a whole turn is the same pose: back to 0 with nothing to see
        return false;
      },
    };
  })();

  const HUM: Emote = (() => {   // it bobs to a little rhythm, hands swaying, a soft glow on each beat
    const PAT = [[2, 1, 1, 2, 1, 1], [2, 1, 1.4, 1, 2, 1], [1, 2, 1, 2, 1, 2]], T0 = .45, B0 = .4, hit = [false, false, false, false, false, false];
    let pat = PAT[0];
    return {
      id: 'hum', w: 1.8, kinds: 3, dur: 3.6,
      start(v) { pat = PAT[v.kind]; hit.fill(false); },
      step(dt, t, v) {
        let beat = 0;
        for (let k = 0; k < 6; k++) { const tk = B0 + k * T0; if (!hit[k] && t >= tk) { hit[k] = true; wobble(-pat[k] * 3); } beat += pat[k] * .5 * pulse(t, tk, .03, .17); }
        const e = env(t, .2, .3, 6 * T0 - .1, .5), ph = (t - B0) / T0 * Math.PI, sw = Math.sin(ph);
        XE.roll = -.085 * sw * e * (v.kind === 0 ? 1.3 : .8); XE.dx = 4 * Math.sin(ph + .6) * e;
        XE.heat = .08 * e + .24 * beat; XE.glassP = .06 * e + .3 * beat; XE.dy = 5 * beat * e;   // each beat: a dip, a glow
        if (v.kind === 1) XE.arc = .9 * e; else XE.lid = .9 * e;
        XE.mouth = (.13 + .12 * beat) * e; XE.smile = .6 * e;
        wE = e; pose(HE, -1.2 + .12 * sw, -.1 + .34 * Math.max(0, sw), .3, 1.2 + .12 * sw, -.1 + .34 * Math.max(0, -sw), .3);
        return t > B0 + 6 * T0 + .5;
      },
    };
  })();

  const REFLECT: Emote = (() => {   // it leans down to look at its own glow on the perch under it, and smiles
    const lean = fine(.42, .7); let i = 0, sc: number[][] = [], bump = false, until = 0;
    return {
      id: 'reflect', w: 1.6, kinds: 3, dur: 3.7,
      start(v) {
        lean.set(0); i = 0; bump = false;
        sc = v.kind === 1 ? [[.1, 1, .42, .7], [1.5, .12, .3, .55], [2, 1.05, .4, .55], [3.1, 0, .5, .7]] : [[.1, 1, .42, .7], [2.8, 0, .5, .7]];
        until = v.kind === 1 ? 3.6 : 3.2;
      },
      step(dt, t, v) {
        while (i < sc.length && t >= sc[i][0]) { lean.to(sc[i][1], sc[i][2], sc[i][3]); i++; }
        lean.step(dt);
        if (t < until) attend(0, -.74, .1);   // its eyes on the edge 150 px under it (gather.js:956), as the prototype's went there
        const l = lean.value, lc = clamp(l, 0, 1.1);
        XE.pitch = .5 * l; XE.dy = 9 * l; XE.lift = -.05 * l; XE.xsy = -.045 * l;
        if (v.kind === 2) XE.roll = .07 * Math.sin(t * 3.4) * clamp(l, 0, 1);
        const R = .85 * smooth(.35, .9, t) * (1 - smooth(2.6, 3.3, t)) * (v.kind === 1 ? .4 + .6 * lc : 1) * (1 + .07 * Math.sin(t * 7.3));
        XE.refl = R; XE.glassP = .18 * R; XE.heat = .16 * R / .85;
        XE.smile = .9 * smooth(.75, 1.2, t) * (1 - smooth(2.7, 3.3, t)); XE.arc = .7 * env(t, 1.4, .3, 1, .4); XE.open = .1 * l;
        if (!bump && t > 1) { bump = true; wobble(1.1); ripple(0, -.85, .4, .55); }   // a delighted bounce, a ripple from underneath
        wE = env(t, .35, .3, 2.1, .4);
        if (v.kind === 0) pose(HE, -1.2, -.3, .27, .6, -1.45 + .05 * Math.sin(t * 3), .38);   // one hand points at it
        else pose(HE, -.62, -1.25, .55, .62, -1.25, .55);                                      // both cup toward it
        return t > (v.kind === 1 ? 3.7 : 3.3);
      },
    };
  })();

  const PEEK: Emote = (() => {   // pointer-aware: it leans toward its side (the pointer's, from the page), eyes wide, a ripple through the glass, eases back
    const lean = fine(.32, .62); let dir = 1, i = 0, sc: number[][] = [], rp = false, tx = 0, ty = 0;
    return {
      id: 'peek', w: 2.5, kinds: 3, dur: 2.9, pointer: true,
      start(v) {
        dir = v.dir; tx = dir * 280 / LOOK_PX; ty = (20 + rnd(0, 70)) / LOOK_PX;   // with nothing there, a spot off to that side (gather.js:1076)
        lean.set(0); i = 0; rp = false;
        sc = v.kind === 2 ? [[.1, 1, .3, .6], [.95, .25, .3, .6], [1.4, 1.1, .3, .55], [2.2, 0, .42, .55]] : v.kind === 1 ? [[.5, 1, .34, .5], [1.9, 0, .42, .55]] : [[.12, 1, .3, .6], [1.6, 0, .42, .55]];
      },
      step(dt, t, v) {
        while (i < sc.length && t >= sc[i][0]) { lean.to(sc[i][1], sc[i][2], sc[i][3]); i++; }
        lean.step(dt);
        if (drvLook * dir <= .15) attend(tx, ty, .1);   // its eyes already that way are on the pointer: they stay with it
        const l = lean.value, duck = v.kind === 1 ? env(t, 0, .22, .2, .3) : 0;   // kind 1 ducks first, then rises over the edge
        if (!rp && t > (v.kind === 1 ? .6 : .26)) { rp = true; ripple(dir * .8, .1, .55, .75); }
        XE.roll = -dir * .17 * l * v.size; XE.yaw = dir * .38 * l; XE.dx = dir * 15 * l * v.size; XE.pitch = .06 * l;
        XE.lift = (v.kind === 1 ? .2 : .1) * l; XE.xsy = .04 * l - .11 * duck; XE.dy = 4 * duck;
        XE.open = .22 * l; XE.mouth = .12 * smooth(.25, .5, t) * (1 - smooth(1.5, 1.8, t)); XE.smile = .6 * smooth(1.7, 2.2, t);
        wE = env(t, .2, .3, 1.3, .4);
        pose(HE, REST_H[0][0], REST_H[0][1], REST_H[0][2], REST_H[1][0], REST_H[1][1], REST_H[1][2]);
        set3(HE[dir > 0 ? 1 : 0], 1.3 * dir, .1 + .3 * clamp(l, 0, 1), .3);   // the hand on its side of the peek lifts
        return t > (v.kind === 2 ? 2.9 : 2.5);
      },
    };
  })();

  /** A spark it tosses to itself: real gravity, caught, bounced off its head (or the perch), caught, pocketed. It lights the perch as it passes. */
  const SPARK: Emote = (() => {
    const hk = [fine(.22, .45), fine(.22, .45)];
    /** Each leg: where it goes (0 left hand, 1 right, 2 head, 3 the perch) and how high over the higher end it goes, px (times its size). */
    const PLANS = [[[0, 88], [2, 40], [1, 50]], [[0, 88], [3, 50], [0, 45]], [[0, 88], [1, 60], [2, 40], [0, 50]]];
    let plan = PLANS[0], pi = 0, ph: 'wind' | 'run' | 'end' = 'wind', wait = 0, tDone = 99, lastT = 0, sz = 1, hd = 1, firstCatch = true;
    const held = () => sp.on && sp.st !== 'pocket';
    function leg() {
      const s = plan[pi++];
      if (!s) { pocket(); return; }
      const k = s[0];
      let tx: number, ty: number;
      if (k < 2) { tx = geo.palms[k][0]; ty = geo.palms[k][1] + 3 / U; }
      else if (k === 2) { tx = geo.mx + hd * 7 / U; ty = geo.top + 6 / U; }
      else { tx = geo.palms[0][0] - 20 / U; ty = PERCH_Y + 5 / U; }
      const H = Math.max(sp.y, ty) + s[1] / U * sz - sp.y;   // up to its apex, then down onto where it goes: a true arc
      sp.vy = Math.sqrt(2 * G_SPARK * H);
      const T = (sp.vy + Math.sqrt(Math.max(0, sp.vy * sp.vy - 2 * G_SPARK * (ty - sp.y)))) / G_SPARK;
      sp.vx = (tx - sp.x) / T; sp.st = 'air'; sp.kind = k;
    }
    function pocket() { sparkPocket(); flashHeat(); wobble(.8); tDone = lastT; ph = 'end'; }
    return {
      id: 'spark', w: 1.3, kinds: 3, dur: 4.9,
      start(v) { sz = v.size; hd = v.dir; plan = PLANS[v.kind]; pi = 0; ph = 'wind'; wait = 0; tDone = 99; firstCatch = true; hk[0].set(0); hk[1].set(0); },
      cancel() { if (held()) pocket(); return false; },
      end() { if (held()) pocket(); },
      step(dt, t) {
        lastT = t; hk[0].step(dt); hk[1].step(dt);
        if (ph === 'wind' && !sp.on && t >= .1) sparkForm(1);                               // a drop of glass forms in its right hand
        if (ph === 'wind' && held() && t >= .42) { ph = 'run'; hk[1].push(15); wobble(1.1); leg(); }
        if (held()) {
          if (sp.st === 'hold') { sp.x = geo.palms[sp.hand][0]; sp.y = geo.palms[sp.hand][1] + 3 / U; if (ph === 'run' && (wait -= dt) <= 0) { hk[sp.hand].push(15); leg(); } }
          else {
            sp.vy -= G_SPARK * dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt;
            const k = sp.kind;
            if (k < 2 && sp.vy < 0 && sp.y <= geo.palms[k][1] + 3 / U) {   // caught: the hand gives (a dip), a little nod, a flash of glow
              sp.st = 'hold'; sp.hand = k; wait = .26; sp.vx = sp.vy = 0; hk[k].push(-12); wobble(-.7); if (firstCatch) { firstCatch = false; flashHeat(); }
            } else if (k === 2 && sp.vy < 0 && sp.y <= geo.top + 6 / U) {   // off its head: the head dips, a ripple, and up it goes again
              sp.y = geo.top + 6 / U; wobble(-1.7); ripple(0, 1, .2, .55); leg();
            } else if (k === 3 && sp.vy < 0 && sp.y <= PERCH_Y + 5 / U) {   // off the perch: it hits it as it is moving
              sp.y = PERCH_Y + 5 / U; const n = o.knock; n.n++; n.x = sp.x; n.y = PERCH_Y - 3 / U; n.vx = sp.vx; n.vy = sp.vy; leg();
            }
          }
          if (held()) { XE.roll = clamp((sp.x - geo.mx) / 3, -1, 1) * -.04; attend((sp.x - geo.mx) / LOOK, (sp.y - geo.my) / LOOK, .25); }   // it leans after the spark, its eyes on it
        }
        const h = held() ? 1 : 0;
        XE.heat = .1 * h; XE.smile = .5 * h; XE.mouth = .1 * h;
        wE = smooth(0, .3, t) * (1 - smooth(tDone + .05, tDone + .5, t));
        pose(HE, -.98, .74 + hk[0].value + .04 * Math.sin(t * 4), .3, .98, .74 + hk[1].value + .04 * Math.sin(t * 4 + 2), .3);
        return (ph === 'end' && t > tDone + .55) || t > 9;
      },
    };
  })();

  const ALL = [STRETCH, SPARK, PEEK, SHIVER, SPIN, HUM, REFLECT];
  const emotes: readonly EmoteDef[] = ALL.map((e) => ({ id: e.id, weight: e.w, dur: e.dur, pointer: e.pointer }));
  /** The emote playing (its own copy of the page's), its clock and its gain: let go of, the gain falls to nothing and it is over. */
  const EM = { cur: null as Emote | null, t: 0, k: 1, kT: 1, v: { dir: 1, size: 1, speed: 1, kind: 0 } as V };
  let had: EmoteNow | null = null, hadId = '', hadT = 0;
  const emoteDone = () => { EM.cur?.end?.(); EM.cur = null; EM.k = EM.kT = 1; };
  const emoteAbort = () => { const e = EM.cur; if (!e || EM.kT === 0) return; if (e.cancel?.()) return; EM.kT = 0; };
  /** What the frame asks: a new emote starts (a new one, or the same one from its start); one the page has let go of eases out. */
  function emoteFrom(e: EmoteNow | null) {
    if (e && !rm && (!had || e.id !== hadId || e.t < hadT)) {
      const m = ALL.find((x) => x.id === e.id);
      if (m) {
        if (EM.cur) emoteDone();
        // its variant: the page's when it gave one (the playground, a look check); else one of this emote's own kinds, a side and a size (contract-gather §7)
        const v = EM.v;
        v.kind = Number.isInteger(e.kind) && e.kind >= 0 ? Math.min(e.kind, m.kinds - 1) : Math.floor(Math.random() * m.kinds);
        v.dir = e.dir === 1 || e.dir === -1 ? e.dir : sgn(); v.size = e.size > 0 ? e.size : rnd(.82, 1.18); v.speed = e.speed;
        EM.cur = m; EM.k = EM.kT = 1; m.start(v);
      }
    }
    if (EM.cur && (!e || rm) && had) emoteAbort();
    if (e && !rm) EM.t = e.t;
    had = rm ? null : e; hadId = e?.id ?? ''; hadT = e?.t ?? 0;
  }
  function emoteStep(dt: number) {
    zero(XE); wE = 0;
    const e = EM.cur;
    if (!e) return;
    EM.k += (EM.kT - EM.k) * (1 - Math.exp(-11 * dt));
    if (!had) EM.t += dt * EM.v.speed;   // the page is done with it: it goes on on its own clock while it eases out
    if (EM.kT === 0 && EM.k < .04) { emoteDone(); zero(XE); wE = 0; return; }
    if (e.step(dt, EM.t, EM.v)) emoteDone();
  }

  // ---- drowsy, asleep, waking (contract-gather §8.3; the product's clock, §8.4). The shape of sleep rides one spring (`sl`: 0 awake, 1 a low
  // dome; waking drives it back under-damped, so it overshoots and jiggles); the drowse level is eased. Reduced motion: the still pose, a short fade.
  const Zs = {
    mode: 'awake' as Rest, t: 0, slp: fine(.5, .5), slT: 0, slr: 0, slc: 0, dr: 0, ph: 0, full: true, fl: false, lk: false,
    b0: -9, blinkAt: .6, yawns: [6, 18], nodAt: 25, dk: -1, d0: 0, dreamAt: 3, lastDk: -1,
  };
  /**
   * What woke it, kept for the whole wake (`BodyFrame.woke` says so on its first frame only; none said: the pointer's wake, as before). A Studio wake
   * from asleep is the shorter one (contract-gather §8.3: 1.75 s, not 2.5). Its look at the pointer is the driver's: while it wakes, live.ts looks at
   * the pointer only when the pointer woke it, and the ways hold its eyes down until the contract's moment (1.5 s from asleep, .2 s from drowsy).
   */
  let lastRest: Rest = 'awake', wakeBy: 'pointer' | 'studio' = 'pointer';
  const startDrowsy = () => { Zs.mode = 'drowsy'; Zs.t = 0; Zs.b0 = -9; Zs.blinkAt = .6; Zs.yawns[0] = 6 + rnd(-.1, .2); Zs.yawns[1] = 18 + rnd(-.5, .5); Zs.nodAt = 25; Zs.dk = -1; };
  const fallAsleep = () => { Zs.mode = 'asleep'; Zs.t = 0; Zs.slT = 1; Zs.slp.to(1, 1.25, .55); Zs.ph = Math.PI * .45; Zs.dk = -1; Zs.lastDk = -1; Zs.dreamAt = rnd(2.8, 4); };   // a little plop
  const asleepNow = () => { Zs.mode = 'asleep'; Zs.t = 0; Zs.slT = 1; Zs.dk = -1; Zs.dreamAt = rnd(2.8, 4); };
  /** From asleep: a shudder, a spring back past its shape, two blinks (2.5 s; 1.75 s woken by Studio). From drowsy: a small embarrassed start (1.9 s). */
  function wake(woke: 'pointer' | 'studio' | null) {
    const m = Zs.mode;
    if (m !== 'drowsy' && m !== 'asleep') return;
    Zs.full = m === 'asleep'; Zs.mode = 'waking'; Zs.t = 0; Zs.fl = Zs.lk = false; Zs.dk = -1; Zs.slT = 0; wakeBy = woke ?? 'pointer';
    if (Zs.full) Zs.slp.to(0, .5, .4); else Zs.slp.to(0, .4, .8);
  }
  /** What the frame's `rest` asks, when it changes (the page holds the clock; the ways play each state through). */
  function restFrom(r: Rest, woke: 'pointer' | 'studio' | null) {
    if (r === lastRest) return;
    lastRest = r;
    if (r === 'drowsy') { if (!rm) startDrowsy(); }   // reduced motion: no drowsy; the still pose comes at the ladder's asleep (contract-gather D6)
    else if (r === 'asleep') { if (rm || Zs.mode === 'asleep') asleepNow(); else fallAsleep(); }
    else wake(woke);
  }
  const blinkAt = (t: number, t0: number) => env(t, t0, .08, .03, .12);   // a quick blink: down in .08 s, up in .12 s
  function sleepStep(dt: number) {
    zero(XS); wS = 0;
    const m = Zs.mode, S = XS;
    if (m !== 'awake') Zs.t += dt;
    Zs.slp.step(dt);
    if (rm) Zs.slr += (Zs.slT - Zs.slr) * (1 - Math.exp(-7 * dt));
    const sl = rm ? Zs.slr : Zs.slp.value, slc = clamp(sl, 0, 1), t = Zs.t;
    Zs.slc = slc;
    const rate = m === 'drowsy' ? 1.1 : m === 'asleep' ? 2 : m === 'waking' && !Zs.full ? 7 : 3;
    Zs.dr += ((m === 'drowsy' || m === 'asleep' ? 1 : 0) - Zs.dr) * (1 - Math.exp(-(rm ? 7 : rate) * dt));
    const dr = Zs.dr;
    if (m === 'awake' && dr < .002 && Math.abs(sl) < .002) { Zs.dr = 0; return; }
    // it sags, the glow dims, the glass goes dull; asleep it is a low dome that has sunk toward the perch
    S.xsy += -.06 * dr * (1 - slc) - .2 * sl; S.lift += -.3 * sl; S.heat += -.1 * dr - .03 * slc; S.dim += clamp(.4 * dr * (1 - slc) + .95 * slc, 0, 1);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) HS[i][j] = SAG[i][j] + (TUCK[i][j] - SAG[i][j]) * slc;   // hands lower, then tuck in against its sides
    wS = Math.max(slc, dr * (1 - slc) * .6);
    if (m === 'drowsy') drowsy(t, S); else if (m === 'asleep') asleep(t, dt, S); else if (m === 'waking') waking(t, S);
  }
  function drowsy(t: number, S: X) {
    let lid = .36 * Zs.dr;   // eyes half shut
    if (t >= Zs.blinkAt) { Zs.b0 = Zs.blinkAt; Zs.blinkAt = t + rnd(3, 5); }   // a slow, heavy blink every few seconds
    lid = Math.max(lid, env(t, Zs.b0, .5, .25, .45));
    for (let k = 0; k < Zs.yawns.length; k++) {
      const y = t - Zs.yawns[k];
      if (y > 0 && y < 2.4) {   // a big slow yawn: the mouth opens wide, it stretches tall, then sinks; a hand comes up to its mouth
        const open = env(y, 0, .8, .6, .7), tall = smooth(0, .8, y) * (1 - smooth(1.4, 2.1, y)), sink = smooth(1.5, 2.1, y) * (1 - smooth(2.1, 2.4, y));
        S.mouth += 1.1 * open; S.xsy += .08 * tall - .05 * sink; S.pitch += -.12 * tall; S.lift += .03 * tall; lid = Math.max(lid, .95 * env(y, .1, .4, 1.3, .5));
        const hand = env(y, .45, .35, .9, .4);
        for (let j = 0; j < 3; j++) HS[1][j] += (MOUTH_H[j] - HS[1][j]) * hand;
        wS = Math.max(wS, .9 * hand);
      }
    }
    const n = t - Zs.nodAt;
    if (n > 0 && n < 1.6) {   // it nods off: forward and down, slowly; then a jerk back, eyes wide
      const sag = smooth(0, .9, n) * (1 - smooth(1, 1.1, n));
      S.pitch += .3 * sag; S.dy += 4 * sag; S.lift += -.04 * sag; lid = Math.max(lid, .9 * sag); S.open += .2 * env(n, 1.08, .05, .15, .3);
    }
    S.lid = Math.max(S.lid, lid);
  }
  function asleep(t: number, dt: number, S: X) {
    S.lid = Math.max(S.lid, rm ? 1 : smooth(0, .8, t));   // eyes closed, as arcs
    if (rm) return;   // the still pose: no breath, no dreams
    Zs.ph += dt * TAU / (4.5 * (1 + .05 * Math.sin(clock * .37)));   // a slow deep breath, about 4.5 s
    const b = .5 - .5 * Math.cos(Zs.ph), a = smooth(.7, 2.2, t);
    S.xsy += .05 * (b - .5) * a; S.lift += .03 * (b - .5) * a; S.heat += .04 * b * a; S.glassP += .035 * b * a;
    if (Zs.dk < 0 && t >= Zs.dreamAt) {   // a small dream every 6 to 10 s, never the same twice running
      let k = Math.floor(Math.random() * 3); if (k === Zs.lastDk) k = (k + 1 + Math.floor(Math.random() * 2)) % 3;
      Zs.dk = Zs.lastDk = k; Zs.d0 = t; Zs.dreamAt = t + rnd(6, 10);
      if (k === 0) ripple(0, -.2, .8, .55); else if (k === 1) wobble(1.1);
    }
    if (Zs.dk >= 0) {
      const d = t - Zs.d0;
      if (Zs.dk === 0) { const e = env(d, 0, .55, .25, .95); S.heat += .34 * e; S.glassP += .3 * e; S.smile += .4 * e; if (d > 1.9) Zs.dk = -1; }   // a soft glow
      else if (Zs.dk === 1) {   // a twitch
        const q = Math.exp(-d * 9) * Math.sin(d * TAU * 7) + (d > .45 ? .5 * Math.exp(-(d - .45) * 10) * Math.sin((d - .45) * TAU * 8) : 0);
        S.roll += .07 * q; S.xsy += .03 * q; HS[1][1] += .2 * q; HS[1][0] += .05 * q; S.heat += .06 * Math.exp(-d * 6); if (d > 1.2) Zs.dk = -1;
      } else {   // a murmur of light
        S.heat += .2 * pulse(d, 0, .05, .25) + .24 * pulse(d, .55, .05, .3); S.glassP += .15 * pulse(d, 0, .05, .25) + .18 * pulse(d, .55, .05, .3);
        S.mouth += .14 * env(d, .05, .2, .8, .4); S.smile += .3 * env(d, .05, .2, .8, .4); if (d > 1.7) Zs.dk = -1;
      }
    }
  }
  function waking(t: number, S: X) {
    if (rm) { if (t > .6) Zs.mode = 'awake'; return; }
    if (Zs.full) {   // a jiggle shudder; the dome springs back past its shape and settles; two blinks; a smile
      S.roll += .1 * Math.exp(-t * 6.5) * Math.sin(t * TAU * 11); S.xsy += .035 * Math.exp(-t * 7) * Math.sin(t * TAU * 14 + 1);
      S.heat += .3 * env(t, .3, .12, .1, .7);
      S.lid = Math.max(S.lid, 1 - smooth(.5, .82, t), blinkAt(t, 1.05), blinkAt(t, 1.4));
      S.smile += .4 * env(t, 1.6, .4, .5, .5);
      if (t > (wakeBy === 'studio' ? 1.75 : 2.5)) Zs.mode = 'awake';
    } else {   // a start (a hop, eyes wide, a flash of warmth, hands up), then a sheepish glance away
      if (!Zs.fl) { Zs.fl = true; hop(2.8); wobble(1.1); flashHeat(); }
      S.open += .28 * env(t, 0, .05, .25, .5); S.roll += .06 * Math.exp(-t * 7) * Math.sin(t * TAU * 9);
      const e = env(t, 0, .08, .2, .45);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) HS[i][j] += (START_H[i][j] - HS[i][j]) * e;
      wS = Math.max(wS, e);
      S.smile += .5 * env(t, .6, .3, .8, .5); S.mouth += .08 * env(t, .6, .3, .6, .4);
      if (!Zs.lk && t >= .85) { Zs.lk = true; attend(sgn() * 240 / LOOK_PX, -70 / LOOK_PX, .7); }
      if (t > 1.9) Zs.mode = 'awake';
    }
  }

  // ---- the ember (contract-gather §4.2): the page cues its wind-up (a squat, the hand back) and its snap (the hand up and out toward the spot)
  const emb = { ph: 0, t: 0, side: 1, roll: 0 };
  const WIND: Vec3 = [.82, -.55, -.25];
  let wound = 0, recoiled = 0, first = true;
  function cues(f: BodyFrame, dt: number) {
    const c = f.cue;
    if (first) { first = false; wound = c.wind; recoiled = c.recoil; }
    if (c.wind !== wound) { wound = c.wind; emb.ph = 1; emb.t = 0; emb.side = c.v.wind < 0 ? -1 : 1; wobble(-1.5); }
    if (c.recoil !== recoiled) { recoiled = c.recoil; emb.ph = 2; emb.t = 0; if (c.v.recoil) emb.side = c.v.recoil < 0 ? -1 : 1; wobble(1.9); }
    emb.t += dt;
    if (emb.ph === 1 && emb.t > .4) emb.ph = 0;   // a wind-up with no snap lets go
    if (emb.ph === 2 && emb.t > .06) emb.ph = 3;
    if (emb.ph === 3 && emb.t > .58) emb.ph = 0;   // the follow-through ends: the hand comes home on its own
    const r = emb.ph === 1 ? .07 * emb.side : emb.ph === 2 ? -.05 * emb.side : 0;
    emb.roll = r ? emb.roll + (r - emb.roll) * (1 - Math.exp(-14 * dt)) : emb.roll * Math.exp(-10 * dt);
  }

  // ---- into the frame
  let handsOn = false;
  /** Its blinks (drive.ts's, which its driver leaves to it: `drive.blink` false): when the next is due, and how far the one now is from done (s). */
  let nextBlink = 1 + Math.random() * 3, blink = 0;
  const hs: [Vec3, Vec3] = [[0, 0, 0], [0, 0, 0]], halves = [HW, HU, HW];
  function applyX(out: BodyFrame, dt: number) {
    const k = EM.cur ? EM.k : 0;
    for (let i = 0; i < KX.length; i++) { const key = KX[i]; XF[key] += (XE[key] * k + XS[key] - XF[key]) * (1 - Math.exp(-(rm ? 7 : RX[i]) * dt)); }
    XF.lid += (Math.max(XE.lid * k, XS.lid) - XF.lid) * (1 - Math.exp(-(rm ? 7 : 28) * dt));
    o.dx = XF.dx / PX; o.dy = XF.dy / PX; o.xsy = XF.xsy; o.glassP = XF.glassP; o.refl = XF.refl; o.sl = Zs.slc;
    out.turn += XF.yaw; out.pitch += XF.pitch; out.roll += XF.roll + emb.roll; out.lift += XF.lift + air * HU; out.hop += air * HU;
    out.squash += clamp(wob, -.5, .5);
    out.heat = clamp(out.heat + XF.heat + flash * .45, 0, 1); out.mouth = clamp(out.mouth + XF.mouth, 0, 1.2); out.smile += XF.smile;
    out.open = Math.max(0, out.open * (1 + XF.open)); out.arc += XF.arc;
    out.mouthWide = lerp(out.mouthWide, .6, smooth(0, .3, XF.mouth));   // an open mouth is not the talking wobble
    out.lid = XF.lid; out.dim = clamp(XF.dim, 0, 1);
    out.glow = XF.refl;   // its reflection glows on the edge it stands on (stage.ts draws it in the floor glow)
  }
  /** Its eyes, where the ways look (the driver's way: its head turns a little after them); drowsy or asleep with nothing to look at, down at nothing. */
  function look(out: BodyFrame, dt: number) {
    let on = clock < lookUntil, tx = lookX, ty = lookY;
    const groggy = Zs.mode === 'waking' && wakeBy === 'pointer' && Zs.t < (Zs.full ? 1.5 : .2);   // woken by the pointer: it looks at it only from then (§8.3)
    if (!on && (Zs.mode === 'drowsy' || Zs.mode === 'asleep' || groggy)) { on = true; tx = 0; ty = -.25; }
    const lx = out.look[0], ly = out.look[1];
    lw = damp(lw, on ? 1 : 0, 9, dt); ax = damp(ax, on ? tx : lx, 9, dt); ay = damp(ay, on ? ty : ly, 9, dt);
    if (lw < .001) return;
    const nx = lerp(lx, ax, lw), ny = lerp(ly, ay, lw);
    out.turn += (nx - lx) * .38; out.pitch -= (ny - ly) * .2;   // drive.ts: the head follows the eyes
    out.look[0] = nx; out.look[1] = ny;
  }
  /**
   * The hands: toward an emote's pose or the sleeper's, whichever asks more, blended into where the frame's pose puts them (`aim`) and eased there as
   * the driver eases them (11 a second; 6 drowsy, asleep and waking); the ember's hand by its own pace. A hand the page holds (`reach`) is its own.
   */
  function hands(out: BodyFrame, dt: number) {
    const e = EM.cur ? wE * EM.k : 0, w = Math.max(e, wS), H = e >= wS ? HE : HS, rate = Zs.mode !== 'awake' ? 6 : 11, eh = emb.ph ? (emb.side > 0 ? 1 : 0) : -1;
    const want = w > .001 || rate !== 11 || eh >= 0;
    if (want && !handsOn) { handsOn = true; for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) hs[i][j] = out.hands[i][j]; }
    if (!handsOn) return;
    let near = true;
    for (let i = 0; i < 2; i++) {
      const h = out.hands[i], a = out.aim[i];
      if (out.reach[i]) { for (let j = 0; j < 3; j++) hs[i][j] = h[j]; continue; }
      const own = i === eh, r = own ? (emb.ph === 1 ? 18 : emb.ph === 2 ? 34 : 11) : rate;
      for (let j = 0; j < 3; j++) {
        const to = own ? (emb.ph === 1 ? WIND[j] * (j ? 1 : emb.side) * halves[j] : a[j]) : a[j] + (H[i][j] * halves[j] - a[j]) * w;
        hs[i][j] = damp(hs[i][j], to, r, dt);
        if (Math.abs(hs[i][j] - h[j]) > 1e-3) near = false;
        h[j] = hs[i][j];
      }
    }
    if (!want && near) handsOn = false;   // back with the driver's own: the frame's hands as they are
  }

  return {
    emotes,
    trip: { lead: 0, damping: .86, thrown: .78 },   // today's glide (contract-gather §6, D2, D3); no `press`: absent is Gather's own arrival press
    drive: { blink: false },   // its driver makes no blinks: its ways draw every one, and none while drowsy, asleep or waking (the lids are the sleep's)
    shape(out, f, dt) {
      rm = reduced(); clock += dt; drvLook = f.look[0];
      out.own.gather = o;
      emoteFrom(f.emote);
      restFrom(f.rest, f.woke);
      emoteStep(dt);
      sleepStep(dt);
      cues(f, dt);
      // its own squash spring, hop and flash of heat (drive.ts's own maths)
      if (air > 0 || airV !== 0) { airV -= G_HOP * dt; air += airV * dt; if (air <= 0) { if (airV < -1) wobV -= clamp(-airV * .3, .4, 2); air = 0; airV = 0; } }
      wobV += (-90 * wob - 9 * wobV) * dt; wob += wobV * dt; if (rm) wob = wobV = 0;
      flash = Math.max(0, flash - dt * 2.5);
      // its blinks, as the driver would make them (drive.ts: one every 2.2 to 6.2 s, .16 s long), held off while the sleep has the lids (contract-gather §7 `noBlink`)
      if (Zs.mode !== 'awake') nextBlink = clock + 1;
      else if (clock > nextBlink) { blink = .16; nextBlink = clock + 2.2 + Math.random() * 4; }
      blink = Math.max(0, blink - dt);
      if (blink > 0) out.open *= 1 - Math.sin(Math.PI * (1 - blink / .16));
      applyX(out, dt);
      look(out, dt);
      hands(out, dt);
      measure(out);
      sparkStep(dt);
    },
  };
};
