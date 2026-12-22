/**
 * Flare's ways: its six emotes, drowsy, asleep (banked down to coals) and waking (a whoosh), as frame shaping, built the way Gather's are
 * (gather-ways.ts): over the frame the behaviour made. The page decides when (`BodyFrame.emote`, `rest`, `cue`); the ways only how.
 *
 * Three small layers, so nothing pops: `XE`, what an emote asks this frame (scaled by its gain, which falls to nothing in about .3 s when it is let
 * go); `XS`, what drowsy, asleep and waking ask (on the bank spring and the drowse level, smooth by themselves); and `XF`, the two eased into the
 * frame, each channel at its own rate. What is its own as a flame goes to its body through `FlareOwn` (creature/flare.ts): how tall the flame is,
 * its bend, its twist, a draught, how banked it is, and the embers it throws off. Every hop sheds a few, whoever asked for the hop.
 * Lengths are world units; the hands are in halves of its size, as drive.ts's are.
 */
import type { BodyFrame, EmoteDef, EmoteNow, Rest, Vec3 } from '@/creature/body';
import type { FlareOwn } from '@/creature/flare';
import { TAU, clamp, damp, lerp, reduced } from '@/creature/math';
import type { Ways } from './manner';

const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** 0 to 1 and back: rises over `up` from t0, holds, falls over `down` (smooth both ways). */
const env = (t: number, t0: number, up: number, hold: number, down: number) => smooth(t0, t0 + up, t) * (1 - smooth(t0 + up + hold, t0 + up + hold + down, t));
/** A quick attack and a decay, from t0: a beat, a flicker. */
const pulse = (t: number, t0: number, a: number, d: number) => (t < t0 ? 0 : (1 - Math.exp(-(t - t0) / a)) * Math.exp(-(t - t0) / d));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const sgn = () => (Math.random() < .5 ? -1 : 1);

/** A spring for values that live between 0 and 1 (gather-ways.ts `fine`): Kiln's exact step, without its rest snap. Nothing in the ways is tweened. */
function fine(response: number, damping: number) {
  const s = {
    value: 0, velocity: 0, target: 0, response, damping,
    to(t: number, r?: number, d?: number) { s.target = t; if (r != null) s.response = r; if (d != null) s.damping = d; return s; },
    set(v: number) { s.value = s.target = v; s.velocity = 0; return s; },
    step(dt: number) {
      const w = TAU / s.response, z = clamp(s.damping, .05, 1), a = s.value - s.target, v = s.velocity, e = Math.exp(-z * w * dt);
      if (z === 1) { const b = v + w * a; s.value = s.target + (a + b * dt) * e; s.velocity = (b - w * (a + b * dt)) * e; }
      else { const wd = w * Math.sqrt(1 - z * z), c = (v + z * w * a) / wd, cs = Math.cos(wd * dt), sn = Math.sin(wd * dt); s.value = s.target + e * (a * cs + c * sn); s.velocity = e * (v * cs - (a * wd + c * z * w) * sn); }
      return s.value;
    },
  };
  return s;
}

/** Half its height and half its width, world units: the hands' poses are in these. A hop's gravity (drive.ts `G`, half-heights/s²). */
const HU = 1.15, HW = 1, G_HOP = 18;

type V = { dir: 1 | -1; size: number; speed: number; kind: number };
/** One emote: what the picker reads (`w` its weight; `dur` the end of its longest variant on its own clock; `pointer`: it wins while the pointer is near), how many variants it has, and how it plays. */
interface Emote { id: string; w: number; kinds: number; dur: number; pointer?: boolean; start(v: V): void; step(dt: number, t: number, v: V): boolean; cancel?(): boolean }
const KX = ['dx', 'dy', 'tall', 'bend', 'twist', 'gust', 'yaw', 'pitch', 'roll', 'lift', 'heat', 'mouth', 'smile', 'open', 'arc', 'dim'] as const;
type K = (typeof KX)[number];
/** How fast each channel follows its target, a second; 7 under reduced motion. */
const RX = [22, 22, 16, 14, 40, 18, 100, 22, 40, 30, 18, 22, 12, 20, 14, 8];
type X = Record<K, number> & { lid: number };
const mkX = (): X => ({ dx: 0, dy: 0, tall: 0, bend: 0, twist: 0, gust: 0, yaw: 0, pitch: 0, roll: 0, lift: 0, heat: 0, mouth: 0, smile: 0, open: 0, arc: 0, dim: 0, lid: 0 });
const zero = (o: X) => { for (let i = 0; i < KX.length; i++) o[KX[i]] = 0; o.lid = 0; };
const set3 = (a: Vec3, x: number, y: number, z: number) => { a[0] = x; a[1] = y; a[2] = z; };
const pose = (H: [Vec3, Vec3], lx: number, ly: number, lz: number, rx: number, ry: number, rz: number) => { set3(H[0], lx, ly, lz); set3(H[1], rx, ry, rz); };

const REST_H: [Vec3, Vec3] = [[-1.2, -.3, .27], [1.2, -.3, .27]];
const SAG: [Vec3, Vec3] = [[-1.1, -.52, .27], [1.1, -.52, .27]], TUCK: [Vec3, Vec3] = [[-.8, -.7, .45], [.8, -.7, .45]];
const START_H: [Vec3, Vec3] = [[-1.3, .6, .25], [1.3, .6, .25]], MOUTH_H: Vec3 = [.16, -.4, 1.15];

export const flareWays = (): Ways => {
  // ---- the layers, and what it does for itself on top of the driver
  const XE = mkX(), XS = mkX(), XF = mkX();
  const HE: [Vec3, Vec3] = [[0, 0, 0], [0, 0, 0]], HS: [Vec3, Vec3] = [[0, 0, 0], [0, 0, 0]];
  let wE = 0, wS = 0;
  /** Its own squash spring (a kick here adds to the driver's), its own hop, its own flash of heat. */
  let wob = 0, wobV = 0, air = 0, airV = 0, flash = 0, rm = false;
  const wobble = (v: number) => { wobV += v; };
  const hop = (v: number) => { if (!rm) airV = Math.max(airV, v); };
  const flashHeat = () => { flash = 1; };
  /** What it looks at (x right, y up, -1 to 1), until when (`clock`), and how much of its eyes it has (eased). */
  let clock = 0, lookX = 0, lookY = 0, lookUntil = -1, lw = 0, ax = 0, ay = 0, drvLook = 0;
  const attend = (x: number, y: number, sec: number) => { lookX = clamp(x, -1, 1); lookY = clamp(y, -1, 1); lookUntil = clock + sec; };
  const o: FlareOwn = { bank: 0, tall: 0, bend: 0, twist: 0, gust: 0, dx: 0, dy: 0, burst: { n: 0, count: 0, power: 1 } };
  /** It throws off `count` embers at once. */
  const burst = (count: number, power = 1) => { if (rm) return; o.burst.n++; o.burst.count = count; o.burst.power = power; };

  // ---- the emotes. step(dt, t, v) writes XE and the hands' pose (HE, wE) and says when it is over; `t` is its own clock.
  const FLARE_UP: Emote = (() => {   // it draws itself in, then roars up tall and white-gold, and settles pleased with itself
    let went = false, again = false;
    return {
      id: 'flare', w: 1.6, kinds: 2, dur: 3.2,
      start() { went = again = false; },
      step(_dt, t, v) {
        if (!went && t > .42) { went = true; hop(2.6); wobble(1.2); flashHeat(); burst(11, 1.3); }
        if (v.kind === 1 && !again && t > 1.25) { again = true; wobble(.9); flashHeat(); burst(7, 1.1); }
        const draw = env(t, 0, .22, .12, .12), up = env(t, .42, .12, v.kind === 1 ? 1.5 : 1, .7), second = v.kind === 1 ? pulse(t, 1.25, .05, .4) : 0;
        XE.tall = -.3 * draw + (.6 * up + .25 * second) * v.size; XE.lift = -.06 * draw + .08 * up; XE.dy = .05 * draw;
        XE.heat = -.08 * draw + .5 * up + .2 * second; XE.gust = .35 * pulse(t, .42, .04, .3);
        XE.open = -.3 * draw + .12 * pulse(t, .42, .05, .3); XE.arc = .95 * env(t, .7, .25, 1.1, .5); XE.smile = .9 * env(t, .5, .25, 1.5, .5); XE.mouth = .35 * env(t, .45, .1, .5, .4);
        wE = env(t, 0, .2, 2, .5);
        const a = smooth(.36, .6, t), w = .05 * Math.sin(t * 9);
        pose(HE, lerp(-.72, -1.12, a), lerp(-.3, 1.05 + w, a), lerp(.6, .28, a), lerp(.72, 1.12, a), lerp(-.3, 1.05 - w, a), lerp(.6, .28, a));   // drawn in, then flung up in a V
        return t > (v.kind === 1 ? 3.2 : 2.7);
      },
    };
  })();

  const GUTTER: Emote = (() => {   // a draught finds it: it leans over, gutters and thins, then catches again with a small puff
    let caught = false;
    return {
      id: 'gutter', w: 2.4, kinds: 2, dur: 2.6,
      start() { caught = false; },
      step(_dt, t, v) {
        const blow = env(t, .05, .18, v.kind === 1 ? 1.1 : .7, .4), end = v.kind === 1 ? 1.75 : 1.35;
        if (!caught && t > end) { caught = true; wobble(.9); flashHeat(); burst(5, 1); }
        const tremble = Math.sin(t * TAU * 11) * blow, catchUp = pulse(t, end, .06, .35);
        XE.gust = .95 * blow; XE.bend = v.dir * (.55 * v.size + .08 * tremble) * blow; XE.tall = -.34 * blow + .3 * catchUp;
        XE.roll = -v.dir * .08 * blow + .015 * tremble; XE.dx = v.dir * .06 * blow; XE.heat = -.14 * blow + .3 * catchUp;
        XE.lid = .45 * blow; XE.smile = -.4 * blow + .6 * env(t, end + .1, .25, .5, .4); XE.mouth = .1 * blow; XE.open = .15 * pulse(t, end, .05, .25);
        wE = env(t, 0, .15, end, .4);
        pose(HE, -.72 + .03 * tremble, -.12, .62, .72 + .03 * tremble, -.12, .62);   // its hands pulled in close, sheltering itself
        return t > end + .9;
      },
    };
  })();

  const WHIRL: Emote = (() => {   // a fire whirl: it spins once (or twice), its flame wound round and thrown up tall, its hands trailing
    const y = fine(.8, .55); let turns = 1, dir = 1, go = false, tgt = 0;
    return {
      id: 'whirl', w: 1.1, kinds: 3, dur: 3.4,
      start(v) { turns = v.kind === 2 ? 2 : 1; dir = v.dir; go = false; tgt = TAU * turns * dir; y.set(0); y.to(-dir * .38, .3, .6); },
      cancel() { go = true; y.to(tgt, .38, .8); return true; },   // let go of a spin by finishing the turn quickly, never by unwinding it
      step(dt, t, v) {
        if (!go && t >= .4) { go = true; y.to(tgt, (turns === 2 ? 1.1 : .8) / v.speed, .55); hop(3.2); wobble(1); burst(8, 1.2); }
        y.step(dt);
        const w = y.velocity, fast = Math.min(1, Math.abs(w) / 9), lag = clamp(w * .055, -1.1, 1.1), fl = 1.5 + .3 * fast, e = env(t, .3, .2, 1.5, .5);
        XE.yaw = y.value; XE.twist = clamp(-w * .16, -1.6, 1.6); XE.tall = .38 * fast * v.size; XE.roll = -dir * .06 * fast;
        XE.arc = .95 * e; XE.smile = .8 * e; XE.mouth = .3 * e; XE.heat = .34 * e + .2 * fast;
        wE = env(t, .1, .25, 1.7, .4);
        const c = Math.cos(-lag), s = Math.sin(-lag);   // arms out, turned back by `lag` about the body's own up: they trail the spin
        set3(HE[0], -fl * c + .1 * s, .3, fl * s + .1 * c); set3(HE[1], fl * c + .1 * s, .3, -fl * s + .1 * c);
        if ((go && t > .8 && Math.abs(y.value - tgt) < .02 && Math.abs(y.velocity) < .15) || t > 3.4) { y.set(0); XF.yaw = 0; XE.yaw = 0; return true; }   // a whole turn is the same pose: back to 0 with nothing to see
        return false;
      },
    };
  })();

  const WARM: Emote = (() => {   // it rubs its hands together over its own heat, then holds them out to it, content
    return {
      id: 'warm', w: 2, kinds: 2, dur: 3.6,
      start() {},
      step(_dt, t, v) {
        const rub = env(t, .2, .25, 1.1, .3), hold = env(t, 1.6, .35, 1.1, .5), r = Math.sin(t * TAU * 3.4) * rub;
        XE.heat = .1 * rub + .26 * hold * (1 + .12 * Math.sin(t * 5)); XE.tall = .1 * hold - .05 * rub; XE.pitch = .12 * rub + .05 * hold;
        XE.lid = v.kind === 1 ? .55 * hold : .25 * rub; XE.arc = v.kind === 0 ? .85 * hold : 0; XE.smile = .4 * rub + .75 * hold; XE.mouth = .08 * hold;
        XE.roll = .025 * r;
        wE = env(t, .1, .25, 2.9, .45);
        const out = smooth(1.5, 1.95, t);
        pose(HE, lerp(-.2 + .09 * r, -.62, out), lerp(-.42 + .05 * r, -.5, out), lerp(1.15, 1.02, out), lerp(.2 + .09 * r, .62, out), lerp(-.42 - .05 * r, -.5, out), lerp(1.15, 1.02, out));
        if (t < 3) attend(0, -.45, .1);   // its eyes on its hands
        return t > 3.4;
      },
    };
  })();

  const PEEK: Emote = (() => {   // pointer-aware: it leans toward its side (the pointer's, from the page) and its tip bends over to look too
    const lean = fine(.32, .62); let dir = 1, i = 0, sc: number[][] = [], tx = 0, ty = 0;
    return {
      id: 'peek', w: 2.5, kinds: 2, dur: 2.8, pointer: true,
      start(v) {
        dir = v.dir; tx = dir * .9; ty = rnd(.05, .3); lean.set(0); i = 0;
        sc = v.kind === 1 ? [[.1, 1, .3, .6], [.95, .3, .3, .6], [1.4, 1.1, .3, .55], [2.1, 0, .42, .55]] : [[.12, 1, .3, .6], [1.6, 0, .42, .55]];
      },
      step(dt, t, v) {
        while (i < sc.length && t >= sc[i][0]) { lean.to(sc[i][1], sc[i][2], sc[i][3]); i++; }
        lean.step(dt);
        if (drvLook * dir <= .15) attend(tx, ty, .1);   // its eyes already that way are on the pointer: they stay with it
        const l = lean.value;
        XE.roll = -dir * .15 * l * v.size; XE.yaw = dir * .36 * l; XE.dx = dir * .24 * l * v.size; XE.bend = dir * .5 * l; XE.tall = .12 * l;
        XE.lift = .1 * l; XE.open = .22 * l; XE.heat = .12 * l; XE.mouth = .12 * smooth(.25, .5, t) * (1 - smooth(1.5, 1.8, t)); XE.smile = .6 * smooth(1.6, 2.1, t);
        wE = env(t, .2, .3, 1.3, .4);
        pose(HE, REST_H[0][0], REST_H[0][1], REST_H[0][2], REST_H[1][0], REST_H[1][1], REST_H[1][2]);
        set3(HE[dir > 0 ? 1 : 0], 1.3 * dir, .1 + .3 * clamp(l, 0, 1), .3);   // the hand on its side of the peek lifts
        return t > (v.kind === 1 ? 2.8 : 2.4);
      },
    };
  })();

  const PUFF: Emote = (() => {   // it breathes in, then blows a puff of embers up into the air and watches them go
    const AT = [[.62], [.62, 1.02, 1.4]]; const done = [false, false, false];
    return {
      id: 'puff', w: 1.8, kinds: 2, dur: 3.2,
      start() { done.fill(false); },
      step(_dt, t, v) {
        const at = AT[v.kind], last = at[at.length - 1];
        let blow = 0;
        for (let k = 0; k < at.length; k++) { if (!done[k] && t >= at[k]) { done[k] = true; wobble(-.8); burst(k ? 5 : 8, 1.5); } blow += pulse(t, at[k], .04, .22); }
        const breath = env(t, .05, .3, .12, .12), watch = env(t, .62, .2, last - .62 + .9, .5);
        XE.tall = .16 * breath - .22 * blow; XE.lift = .05 * breath; XE.pitch = -.2 * watch - .08 * breath;
        XE.mouth = .14 * breath + .6 * clamp(blow, 0, 1) + .12 * watch; XE.heat = .1 * breath + .3 * blow; XE.gust = .25 * blow;
        XE.open = .16 * watch; XE.smile = .7 * env(t, last + .5, .3, .5, .4);
        if (t > .5 && t < last + 1.3) attend(.12 * v.dir, .85, .1);   // its eyes follow them up
        wE = env(t, .05, .25, last + .7, .4);
        pose(HE, -1.05, -.05 + .5 * watch, .35, 1.05, -.05 + .5 * watch, .35);
        return t > last + 1.8;
      },
    };
  })();

  const ALL = [FLARE_UP, PUFF, PEEK, GUTTER, WHIRL, WARM];
  const emotes: readonly EmoteDef[] = ALL.map((e) => ({ id: e.id, weight: e.w, dur: e.dur, pointer: e.pointer }));
  /** The emote playing (its own copy of the page's), its clock and its gain: let go of, the gain falls to nothing and it is over. */
  const EM = { cur: null as Emote | null, t: 0, k: 1, kT: 1, v: { dir: 1, size: 1, speed: 1, kind: 0 } as V };
  let had: EmoteNow | null = null, hadId = '', hadT = 0;
  const emoteDone = () => { EM.cur = null; EM.k = EM.kT = 1; };
  const emoteAbort = () => { const e = EM.cur; if (!e || EM.kT === 0) return; if (e.cancel?.()) return; EM.kT = 0; };
  /** What the frame asks: a new emote starts (a new one, or the same one from its start); one the page has let go of eases out. */
  function emoteFrom(e: EmoteNow | null) {
    if (e && !rm && (!had || e.id !== hadId || e.t < hadT)) {
      const m = ALL.find((x) => x.id === e.id);
      if (m) {
        if (EM.cur) emoteDone();
        const v = EM.v;   // its variant: the page's when it gave one (the playground); else one of this emote's own kinds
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

  // ---- drowsy, asleep, waking. Sleep rides one spring (`bank`: 0 a flame, 1 a low bed of coals; waking drives it back under-damped, so the flame
  // leaps past its height and settles); the drowse level is eased. Reduced motion: the still pose, a short fade.
  const Zs = {
    mode: 'awake' as Rest, t: 0, bk: fine(.6, .6), bkT: 0, bkr: 0, bkc: 0, dr: 0, ph: 0, full: true, fl: false, lk: false,
    b0: -9, blinkAt: .6, yawns: [5, 15], popAt: 3, pop0: -9,
  };
  let lastRest: Rest = 'awake', wakeBy: 'pointer' | 'studio' = 'pointer';
  const startDrowsy = () => { Zs.mode = 'drowsy'; Zs.t = 0; Zs.b0 = -9; Zs.blinkAt = .6; Zs.yawns[0] = 5 + rnd(-.2, .4); Zs.yawns[1] = 15 + rnd(-.5, .5); };
  const fallAsleep = () => { Zs.mode = 'asleep'; Zs.t = 0; Zs.bkT = 1; Zs.bk.to(1, 1.5, .7); Zs.ph = Math.PI * .45; Zs.popAt = rnd(3, 5); Zs.pop0 = -9; burst(3, .6); };   // it sinks, a last few embers
  const asleepNow = () => { Zs.mode = 'asleep'; Zs.t = 0; Zs.bkT = 1; Zs.popAt = rnd(3, 5); Zs.pop0 = -9; };
  /** From asleep: the coals catch, a whoosh up past its height, embers everywhere, two blinks, a smile (2.3 s; 1.7 s woken by Studio). From drowsy: a small start (1.8 s). */
  function wake(woke: 'pointer' | 'studio' | null) {
    const m = Zs.mode;
    if (m !== 'drowsy' && m !== 'asleep') return;
    Zs.full = m === 'asleep'; Zs.mode = 'waking'; Zs.t = 0; Zs.fl = Zs.lk = false; Zs.bkT = 0; wakeBy = woke ?? 'pointer';
    if (Zs.full) Zs.bk.to(0, .55, .38); else Zs.bk.to(0, .4, .8);
  }
  /** What the frame's `rest` asks, when it changes (the page holds the clock; the ways play each state through). */
  function restFrom(r: Rest, woke: 'pointer' | 'studio' | null) {
    if (r === lastRest) return;
    lastRest = r;
    if (r === 'drowsy') { if (!rm) startDrowsy(); }   // reduced motion: no drowsy; the still pose comes at the ladder's asleep
    else if (r === 'asleep') { if (rm || Zs.mode === 'asleep') asleepNow(); else fallAsleep(); }
    else wake(woke);
  }
  const blinkAt = (t: number, t0: number) => env(t, t0, .08, .03, .12);
  function sleepStep(dt: number) {
    zero(XS); wS = 0;
    const m = Zs.mode, S = XS;
    if (m !== 'awake') Zs.t += dt;
    Zs.bk.step(dt);
    if (rm) Zs.bkr += (Zs.bkT - Zs.bkr) * (1 - Math.exp(-7 * dt));
    const bk = rm ? Zs.bkr : Zs.bk.value, bkc = clamp(bk, 0, 1), t = Zs.t;
    Zs.bkc = bkc;
    const rate = m === 'drowsy' ? 1.1 : m === 'asleep' ? 2 : m === 'waking' && !Zs.full ? 7 : 3;
    Zs.dr += ((m === 'drowsy' || m === 'asleep' ? 1 : 0) - Zs.dr) * (1 - Math.exp(-(rm ? 7 : rate) * dt));
    const dr = Zs.dr;
    if (m === 'awake' && dr < .002 && Math.abs(bk) < .002) { Zs.dr = 0; return; }
    // drowsy it burns low and dull; a wake's overshoot (bk under 0) is the flame leaping past its height
    S.tall += -.2 * dr * (1 - bkc) + (bk < 0 ? -1.4 * bk : 0); S.heat += -.1 * dr - .1 * bkc + (bk < 0 ? -1.2 * bk : 0); S.dim += clamp(.3 * dr * (1 - bkc) + .92 * bkc, 0, 1);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) HS[i][j] = SAG[i][j] + (TUCK[i][j] - SAG[i][j]) * bkc;   // hands lower, then tucked in against its sides
    wS = Math.max(bkc, dr * (1 - bkc) * .6);
    if (m === 'drowsy') drowsy(t, S); else if (m === 'asleep') asleep(t, dt, S); else if (m === 'waking') waking(t, S);
  }
  function drowsy(t: number, S: X) {
    let lid = .38 * Zs.dr;   // eyes half shut
    if (t >= Zs.blinkAt) { Zs.b0 = Zs.blinkAt; Zs.blinkAt = t + rnd(3, 5); }   // a slow, heavy blink every few seconds
    lid = Math.max(lid, env(t, Zs.b0, .5, .25, .45));
    for (let k = 0; k < Zs.yawns.length; k++) {
      const y = t - Zs.yawns[k];
      if (y > 0 && y < 2.4) {   // a big slow yawn: the mouth opens wide, the flame draws up tall, then sinks; a hand comes up to its mouth
        const open = env(y, 0, .8, .6, .7), up = smooth(0, .8, y) * (1 - smooth(1.4, 2.1, y)), sink = smooth(1.5, 2.1, y) * (1 - smooth(2.1, 2.4, y));
        S.mouth += 1.05 * open; S.tall += .3 * up - .12 * sink; S.pitch += -.1 * up; S.lift += .03 * up; S.heat += .08 * up; lid = Math.max(lid, .95 * env(y, .1, .4, 1.3, .5));
        const hand = env(y, .45, .35, .9, .4);
        for (let j = 0; j < 3; j++) HS[1][j] += (MOUTH_H[j] - HS[1][j]) * hand;
        wS = Math.max(wS, .9 * hand);
      }
    }
    S.gust += .12 * Zs.dr * (.5 + .5 * Math.sin(t * 1.7));   // it wavers a little as it goes
    S.lid = Math.max(S.lid, lid);
  }
  function asleep(t: number, dt: number, S: X) {
    S.lid = Math.max(S.lid, rm ? 1 : smooth(0, .8, t));   // eyes closed, as arcs
    if (rm) return;   // the still pose: no breath, no pops
    Zs.ph += dt * TAU / (4.8 * (1 + .05 * Math.sin(clock * .37)));   // the coals breathe: a slow glow, about 4.8 s
    const b = .5 - .5 * Math.cos(Zs.ph), a = smooth(.7, 2.2, t);
    S.heat += .09 * b * a; S.dim += -.14 * b * a; S.tall += .07 * (b - .5) * a; S.lift += .02 * (b - .5) * a;
    if (t >= Zs.popAt) { Zs.pop0 = t; Zs.popAt = t + rnd(5, 9); burst(Math.random() < .35 ? 2 : 1, .8); wobble(.5); }   // a coal pops: one ember, a little start
    const p = t - Zs.pop0;
    if (p >= 0 && p < 1.2) { const q = Math.exp(-p * 8) * Math.sin(p * TAU * 7); S.roll += .05 * q; S.heat += .22 * Math.exp(-p * 4); S.dim += -.25 * Math.exp(-p * 4); S.smile += .3 * env(p, .1, .2, .4, .4); }
  }
  function waking(t: number, S: X) {
    if (rm) { if (t > .6) Zs.mode = 'awake'; return; }
    if (Zs.full) {
      if (!Zs.fl && t > .12) { Zs.fl = true; wobble(1.4); flashHeat(); burst(12, 1.4); }   // it catches
      S.gust += .5 * pulse(t, .1, .04, .3); S.roll += .06 * Math.exp(-t * 6) * Math.sin(t * TAU * 10);
      S.lid = Math.max(S.lid, 1 - smooth(.35, .65, t), blinkAt(t, .95), blinkAt(t, 1.3));
      S.open += .2 * env(t, .5, .08, .25, .4); S.smile += .5 * env(t, 1.4, .4, .5, .5);
      if (t > (wakeBy === 'studio' ? 1.7 : 2.3)) Zs.mode = 'awake';
    } else {   // a start (a hop, eyes wide, a flash, hands up), then a sheepish glance away
      if (!Zs.fl) { Zs.fl = true; hop(2.6); wobble(1.1); flashHeat(); burst(4, 1); }
      S.open += .28 * env(t, 0, .05, .25, .5); S.roll += .06 * Math.exp(-t * 7) * Math.sin(t * TAU * 9); S.tall += .3 * pulse(t, 0, .05, .3);
      const e = env(t, 0, .08, .2, .45);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) HS[i][j] += (START_H[i][j] - HS[i][j]) * e;
      wS = Math.max(wS, e);
      S.smile += .5 * env(t, .6, .3, .8, .5);
      if (!Zs.lk && t >= .85) { Zs.lk = true; attend(sgn() * .75, -.2, .7); }
      if (t > 1.8) Zs.mode = 'awake';
    }
  }

  // ---- what the page cues (a throw's wind-up and its snap), and every hop: it gathers itself, lets go, and sheds embers
  let wound = 0, recoiled = 0, first = true, wasHop = 0, cueTall = 0;
  function cues(f: BodyFrame, dt: number) {
    const c = f.cue;
    if (first) { first = false; wound = c.wind; recoiled = c.recoil; }
    if (c.wind !== wound) { wound = c.wind; wobble(-1.5); cueTall = -.3; }
    if (c.recoil !== recoiled) { recoiled = c.recoil; wobble(1.9); cueTall = .4; burst(4, 1.2); }
    cueTall *= Math.exp(-6 * dt);
    const hopNow = f.hop + air * HU;
    if (wasHop <= .02 && hopNow > .02) burst(4, 1.1);   // leaving the ground
    else if (wasHop > .3 && hopNow <= .02) burst(3, .8);   // and coming back to it
    wasHop = hopNow;
  }

  // ---- into the frame
  let handsOn = false;
  const hs: [Vec3, Vec3] = [[0, 0, 0], [0, 0, 0]], halves = [HW, HU, HW];
  function applyX(out: BodyFrame, dt: number) {
    const k = EM.cur ? EM.k : 0;
    for (let i = 0; i < KX.length; i++) { const key = KX[i]; XF[key] += (XE[key] * k + XS[key] - XF[key]) * (1 - Math.exp(-(rm ? 7 : RX[i]) * dt)); }
    XF.lid += (Math.max(XE.lid * k, XS.lid) - XF.lid) * (1 - Math.exp(-(rm ? 7 : 28) * dt));
    o.dx = XF.dx; o.dy = XF.dy; o.tall = XF.tall + cueTall; o.bend = XF.bend; o.twist = XF.twist; o.gust = clamp(XF.gust, 0, 1.2); o.bank = Zs.bkc;
    out.turn += XF.yaw; out.pitch += XF.pitch; out.roll += XF.roll; out.lift += XF.lift + air * HU; out.hop += air * HU;
    out.squash += clamp(wob, -.5, .5);
    out.heat = clamp(out.heat + XF.heat + flash * .5, 0, 1); out.mouth = clamp(out.mouth + XF.mouth, 0, 1.2); out.smile += XF.smile;
    out.open = Math.max(0, out.open * (1 + XF.open)); out.arc += XF.arc;
    out.mouthWide = lerp(out.mouthWide, .6, smooth(0, .3, XF.mouth));   // an open mouth is not the talking wobble
    out.lid = XF.lid; out.dim = clamp(XF.dim, 0, 1);
  }
  /** Its eyes, where the ways look (its head turns a little after them); drowsy or asleep with nothing to look at, down at nothing. */
  function look(out: BodyFrame, dt: number) {
    let on = clock < lookUntil, tx = lookX, ty = lookY;
    const groggy = Zs.mode === 'waking' && wakeBy === 'pointer' && Zs.t < (Zs.full ? 1.2 : .2);
    if (!on && (Zs.mode === 'drowsy' || Zs.mode === 'asleep' || groggy)) { on = true; tx = 0; ty = -.25; }
    const lx = out.look[0], ly = out.look[1];
    lw = damp(lw, on ? 1 : 0, 9, dt); ax = damp(ax, on ? tx : lx, 9, dt); ay = damp(ay, on ? ty : ly, 9, dt);
    if (lw < .001) return;
    const nx = lerp(lx, ax, lw), ny = lerp(ly, ay, lw);
    out.turn += (nx - lx) * .38; out.pitch -= (ny - ly) * .2;
    out.look[0] = nx; out.look[1] = ny;
  }
  /** The hands: toward an emote's pose or the sleeper's, whichever asks more, blended into where the frame's pose puts them and eased there. A hand the page holds (`reach`) is its own. */
  function hands(out: BodyFrame, dt: number) {
    const e = EM.cur ? wE * EM.k : 0, w = Math.max(e, wS), H = e >= wS ? HE : HS, rate = Zs.mode !== 'awake' ? 6 : 11;
    const want = w > .001 || rate !== 11;
    if (want && !handsOn) { handsOn = true; for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) hs[i][j] = out.hands[i][j]; }
    if (!handsOn) return;
    let near = true;
    for (let i = 0; i < 2; i++) {
      const h = out.hands[i], a = out.aim[i];
      if (out.reach[i]) { for (let j = 0; j < 3; j++) hs[i][j] = h[j]; continue; }
      for (let j = 0; j < 3; j++) {
        hs[i][j] = damp(hs[i][j], a[j] + (H[i][j] * halves[j] - a[j]) * w, rate, dt);
        if (Math.abs(hs[i][j] - h[j]) > 1e-3) near = false;
        h[j] = hs[i][j];
      }
    }
    if (!want && near) handsOn = false;   // back with the driver's own: the frame's hands as they are
  }

  return {
    emotes,
    trip: { lead: 0, damping: .84, thrown: .78, press: { mass: 1.2, vx: .2, vy: .12, base: 0, dy: 4 } },   // a quick, light glide: a flame lands softly
    shape(out, f, dt) {
      rm = reduced(); clock += dt; drvLook = f.look[0];
      out.own.flare = o;
      emoteFrom(f.emote);
      restFrom(f.rest, f.woke);
      emoteStep(dt);
      sleepStep(dt);
      // its own squash spring, hop and flash of heat (drive.ts's own maths)
      if (air > 0 || airV !== 0) { airV -= G_HOP * dt; air += airV * dt; if (air <= 0) { if (airV < -1) wobV -= clamp(-airV * .3, .4, 2); air = 0; airV = 0; } }
      wobV += (-90 * wob - 9 * wobV) * dt; wob += wobV * dt; if (rm) wob = wobV = 0;
      flash = Math.max(0, flash - dt * 2.5);
      cues(f, dt);
      applyX(out, dt);
      look(out, dt);
      hands(out, dt);
    },
  };
};
