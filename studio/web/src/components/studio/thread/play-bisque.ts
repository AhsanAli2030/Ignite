/**
 * Bisque's play (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.5; every value is contract-bisque.md §3 and §5's): it thinks like a
 * little robot. A thought lands on its antenna with a blink, and the hand on its side takes it and sets it on its own tilted orbit ring; the three rings
 * turn together, phase-locked 120° apart. While Studio thinks it scans the earlier answers in order (each lights as it is read), probes with one thought
 * shot straight up and caught at the same point, and stacks its thoughts dead still over its head, correcting the wobble with a servo twitch. A thought
 * the pointer bats falls and bounces, and a hand fetches it and sets it back on its ring. Once Studio starts the next question the rings flatten and
 * shrink under the rail's words. When the question arrives each thought goes in through the hatch; a long wait first spins the rings once together, with
 * a double blink. When Studio writes, `take` hands a thought to the shot (thread/fling.ts).
 *
 * The thoughts are the page's sparks (sparks.ts, `.s-spark`). The rings are SVG ellipses in two layers, the half behind the body under the creature's
 * layer and the half in front over it, and a thought on the far side of its ring goes under the creature too (map H11). Its body's moments (a blink, wide
 * eyes, the knob's dip, the hatch, joy, the twitch) are cues (`CinderApi.cue`), its hands go where it reaches (`reach`), and it looks with `attend`.
 * Springs and gravity only. Per frame it writes transform and opacity alone (the rings' and their clips' SVG transforms are transforms too), and makes
 * nothing but the strings it writes; what it makes, it makes when something starts.
 */
import { HEAT } from '@/lib/studio/heat';
import { hit, light, type Light } from '@/lib/studio/touch';
import type { CueKind, Vec3 } from '@/creature/body';
import type { CinderApi } from '@/hooks/use-cinder';
import type { MakeStyle, PlayCtx, PlayStyle, Pt } from './play-style';
import { MANNER, sparkEl } from './sparks';

const TAU = Math.PI * 2, DEG = Math.PI / 180, SVG = 'http://www.w3.org/2000/svg';
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (c: number, t: number, rate: number, dt: number) => c + (t - c) * (1 - Math.exp(-rate * dt));
/** A light's power for a brightness wanted at z px in front of the page (contract-bisque §6, `IZ`). */
const IZ = (z: number) => (z / 45) * (z / 45);

/** The three orbits (§3.2): radius in world units, tilt about x (a) and about z (b) in degrees; the camera tips them all by VIEW rad about x. */
const RINGS = [{ R: 1.62, a: 20, b: 13 }, { R: 1.86, a: 27, b: -15 }, { R: 2.08, a: 15, b: 27 }] as const;
const VIEW = .1;
/** Half the body's width, in world units (creature/bisque.ts `BISQUE_SIZE.width` / 2, not imported: that module brings three.js). */
const HALF_W = 1.025;
/** One turn in 2.6 s; ring i's slot is i thirds of a turn on. */
const OMEGA = TAU / 2.6;
/** The prototype drew the body at 50 px a unit: a body px there is this many units (contract-bisque §0, basis B). */
const B = 1 / 50;
/** Where a thought off its ring is, toward the viewer: in front of the body (the prototype's FRONT, 130 px). */
const FRONT = 130 * B;
/** The comet behind each thought (§3.2): half a turn, in segments each lit `exp(-d / .8)` over the ring's own .2. */
const TAIL = 40, SEG = Math.PI / TAIL;
/** The glad ring's proud hands (§2.1): [x, y, z] in units, from the pose in half-widths (1.025) and half-heights (1.15), its manner's reach .88 on x. */
const PROUD_L: Vec3 = [-1.08 * 1.025 * .88, -.42 * 1.15, .4 * 1.025], PROUD_R: Vec3 = [-PROUD_L[0], PROUD_L[1], PROUD_L[2]];
const MID: Vec3 = [0, 0, 0], ONE: Vec3 = [1, 0, 0];
/** Its thoughts' cool light and its rings' colour, from its room's heat (contract-bisque §0). */
const COOL = HEAT.bisque.glow[0], RING = HEAT.bisque.ramp[3];

type State = 'wait' | 'arrive' | 'antenna' | 'held' | 'free' | 'orbit' | 'stack' | 'up' | 'loose' | 'stow' | 'gone';
interface Thought {
  /** Made when it arrives (a thought that waits its turn is not drawn yet). */
  el: HTMLElement | null; lt: Light; ring: number; state: State;
  /** Page px; z toward the viewer in units; its speed in px/s (measured each frame, but its own while it flies). */
  x: number; y: number; z: number; vx: number; vy: number;
  /** Where a spring takes it while it arrives, moves freely or is stowed: onto the antenna, its slot in the stack, a hand (at `grab` from it), or the hatch. */
  p: KilnPoint; goal: 'antenna' | 'slot' | 'hand' | 'mouth';
  /** Its size, percent: it grows from a point and shrinks into the hatch. */
  k: KilnSpring;
  /** On its ring: its angle from its slot (degrees, a spring to 0), what is left of where it was set (px, springs to 0), and its angle now. */
  e: KilnSpring; off: KilnPoint; offZ: number; th: number; locked: boolean;
  /** Held: the hand (0 left, 1 right) and where it is from that hand. */
  hand: 0 | 1; grab: Pt;
  /** It has touched the antenna; seconds loose since it was batted; its slot in the stack. */
  touched: boolean; age: number; slot: number;
  /** Drawn under the creature's layer; its light's brightness, eased. */
  back: boolean; li: number;
}
/** Something it does, a frame at a time. `step` says whether it goes on; `stop` ends it at once, putting what it held back on its ring. */
interface Act {
  kind: 'arrive' | 'scan' | 'stack' | 'probe' | 'fetch' | 'pocket'; has(b: Thought): boolean; step(dt: number): boolean; stop(): void; /** The pocket: more thoughts were given to it. */ more?(): void;
  /**
   * What a trick looks at now (the scan's head, the stack's middle thought, the probe's thought): `tick` keeps the lid and the eyes on it every frame for as
   * long as it runs, so they never fall back to its work between two looks, and a thought landing meanwhile does not take them.
   */
  eye?: Element | null;
}
/**
 * A hand it reaches with: who has it, where it is sent (`to`, plus a kick spring for a recoil), and where it is drawn now. `near`: the nearest it has come
 * to where it is sent since it was sent (a hand that goes further away again has been taken: a shot reaches for it).
 */
interface Hand { owner: Act | null; on: boolean; to: Pt; z: number; at: Pt; last: Pt; v: number; kx: KilnSpring; ky: KilnSpring; aim: Pt; near: number; fn: () => Pt | null }
/** A ring's shape this frame: angle th is at middle + unit (ax cos th + bx sin th, -(ay cos th + by sin th)), z = az cos th + bz sin th. */
interface Shape { ax: number; bx: number; ay: number; by: number; az: number; bz: number; side: [number, number]; phi: number }
/** A ring's drawing: one group in each layer, each with a clip to its half, and a comet that turns with its thought. */
interface RingEl { g: SVGGElement[]; turn: SVGGElement[]; clip: SVGRectElement[]; a: number; k: number; shown: boolean; head: number; m: string; r: string; c: string; o: string }
/** An answer lit as it is read: a window over a copy of its box, moved so the copy is uncovered from the left (§3.3). */
interface Glow { el: HTMLElement; fill: HTMLElement; chip: Element | null; w: number; a: number; hold: number; lit: number; /** Its answer's box, read at the start of the frame. */ r: DOMRect | null }

let ids = 0;

export const bisqueStyle: MakeStyle = (): PlayStyle => {
  const man = MANNER.bisque, G = man.g, D = man.size + 1;
  /** A thought resting on the antenna sits this far over its tip, and the stack's thoughts are this far apart (§3.4: the spark's own size, basis S). */
  const OVER = man.size / 2 + 1, GAP = man.size + 1;
  let M: KilnMotion | null = null;
  let list: Thought[] = [], going: Thought[] = [];
  /**
   * What it does, each in its own slot: `main`, the trick under way (scan, probe, stack; the schedule waits for it, and the next waits in `queue`);
   * `landing`, the thought arriving now, with the thoughts still to land after it in `waiting` (each lands as soon as the last has, so a thought from
   * Studio shows at once, even mid-trick); `fetches`, the hands bringing back batted thoughts; `ending`, the pocket after the wait.
   */
  let main: Act | null = null, landing: Act | null = null, ending: Act | null = null, endStop: (() => void) | null = null;
  const queue: (() => Act | null)[] = [], fetches: Act[] = [], waiting: Thought[] = [];
  /** Thoughts that have gone: their light fades out (§6, 22/s) where they were last. */
  const dim: Thought[] = [];
  let X: PlayCtx | null = null, C: CinderApi | null = null, clock = 0, retry = 0;
  /** The light of the thought `take` just gave up, until the shell asks for it (`light`): the throw's from then on, never moved or put out here. */
  let given: Light | null = null;
  /** The body this frame: its middle (page px), px per unit, B px in page px, the antenna's tip, the hatch. */
  let mx = 0, my = 0, u = 32.9, f = u * B, tipX = 0, tipY = 0, mouX = 0, mouY = 0, seen = false, placed = false;
  /** Where the body's middle was last frame: a body on a trip moves its hands' targets (the rings trail it), so a hand's drift then is no taken hand. */
  let pmx = 0, pmy = 0;
  let stackOff = 0, stackV = 0, falling = false;
  const P: Vec3 = [0, 0, 0], Q: Vec3 = [0, 0, 0], GL: Pt = [0, 0];
  const shapes: Shape[] = RINGS.map(() => ({ ax: 0, bx: 0, ay: 0, by: 0, az: 0, bz: 0, side: [0, 0], phi: 0 }));
  // what it draws with, made with its first thought
  let rc: KilnPoint, low: KilnSpring, spin: KilnSpring, scanX: KilnSpring, hands: [Hand, Hand], scanLt: Light;
  let layers: SVGSVGElement[] = [], rings: RingEl[] = [], head: HTMLElement | null = null;
  const glows: Glow[] = [], scan = { on: false, chip: null as Element | null, r: null as DOMRect | null, w: 0, a: 0, o: '', lit: false };

  const cue = (k: CueKind, v?: number) => C?.cue?.(k, v);
  /** The stack's servo twitch toward `side` (§3.4: the head snaps back at -side x 260 deg/s, the body rolls back at -side x 90 deg/s, no sideways kick). */
  const twitch = (side: number) => cue('twitch', side);
  const slotOf = (i: number) => OMEGA * clock + i * TAU / 3;
  /** Where angle th of ring i is: page px into out[0], out[1], and z (units) into out[2]. */
  const ringAt = (i: number, th: number, out: Vec3) => {
    const s = shapes[i], c = Math.cos(th), n = Math.sin(th);
    out[0] = rc.x.value + u * (s.ax * c + s.bx * n); out[1] = rc.y.value - u * (s.ay * c + s.by * n); out[2] = s.az * c + s.bz * n;
    return out;
  };
  /**
   * The rings' shapes, from their radius and tilts, on a spring. At home (§5 "Low") the tilts are .3 of theirs and the rings shrink inside the body's own
   * width, the outer one to its half-width less a thought's half: the next question's control is drawn beside it, and nothing of its play may be over it
   * (the interview's rule; the contract's .85 left the rings a thought's width and more beyond the body on each side).
   */
  const shape = (lk: number) => {
    const sv = Math.sin(VIEW), cv = Math.cos(VIEW), fit = Math.max(.3, HALF_W - (D / 2 + 1) / u) / RINGS[2].R;
    for (let i = 0; i < 3; i++) {
      const r = RINGS[i], s = shapes[i], R = r.R * (1 - (1 - fit) * lk), a = r.a * (1 - .7 * lk) * DEG, b = r.b * (1 - .7 * lk) * DEG;
      const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
      // a point R (cos th, 0, -sin th) of the ring, tilted about x by a, then z by b (Euler ZYX), then the camera's tip about x (bisque.js:298-308)
      s.ax = R * cb; s.bx = -R * sa * sb;
      s.ay = R * sb * cv; s.by = R * (sa * cb * cv + ca * sv);
      s.az = R * sb * sv; s.bz = R * (sa * cb * sv - ca * cv);
      const th = Math.atan2(-sa * sb, cb); s.side[0] = th + Math.PI; s.side[1] = th;   // where the ring is furthest to the left and to the right
      s.phi = Math.atan2(s.bz, s.az);   // the middle of its front half
    }
  };

  // ---- the hands
  const makeHand = (): Hand => {
    const h: Hand = { owner: null, on: false, to: [0, 0], z: 0, at: [0, 0], last: [0, 0], v: 0, kx: M!.spring({ response: .14, damping: .66 }), ky: M!.spring({ response: .14, damping: .66 }), aim: [0, 0], near: Infinity, fn: () => null };
    h.fn = () => (h.on ? aimOf(h) : null);   // asked by the creature every frame (the array reused): the creature's `reach` lands the drawn hand on it
    return h;
  };
  /**
   * Where hand h is sent now: `to`, kicked, and never further than 2.2 units from the middle of the body on either axis: the hands are drawn in the
   * creature's canvas (170 px, 2.58 units each side at any size), and one sent further would leave it.
   */
  const aimOf = (h: Hand) => { h.aim[0] = clamp(h.to[0] + h.kx.value, mx - 2.2 * u, mx + 2.2 * u); h.aim[1] = clamp(h.to[1] + h.ky.value, my - 2.2 * u, my + 2.2 * u); return h.aim; };
  const own = (i: 0 | 1, a: Act) => { const h = hands[i]; if (h.owner && h.owner !== a) return false; h.owner = a; return true; };
  const reachOn = (i: 0 | 1, z: number) => { const h = hands[i]; h.on = true; h.z = z; h.near = Infinity; C?.reach?.(i, h.fn, z); };
  const give = (i: 0 | 1, a: Act) => { const h = hands[i]; if (h.owner !== a) return; h.owner = null; h.on = false; C?.reach?.(i, null); };
  /** The hand is where it was sent and has stopped there (§2.1: 1.5 px and 60 px/s, basis B; at least 2 px, since the body draws a hand a px or so off where it reaches). */
  const reached = (h: Hand, eps: number) => { aimOf(h); return Math.hypot(h.at[0] - h.aim[0], h.at[1] - h.aim[1]) < Math.max(2, eps * f) && h.v < 60 * f; };
  /**
   * The hand has come up to a moving thought it is sent to (B 12 px): an orbiting or falling thought never holds still for `reached`, and a hand chasing
   * it trails by 3 or 4 px; a hand a shot has taken is tens of px away.
   */
  const closeTo = (h: Hand) => { aimOf(h); return Math.hypot(h.at[0] - h.aim[0], h.at[1] - h.aim[1]) < 12 * f; };
  const hold = (b: Thought, i: 0 | 1) => { b.hand = i; b.grab[0] = b.x - hands[i].at[0]; b.grab[1] = b.y - hands[i].at[1]; b.state = 'held'; };
  /** A moving thought the hand has come for is pulled onto it, at (gx, gy) from it (§4.1's "thought to the hand": {.13, .7}); `taken` once it is there. */
  const pull = (b: Thought, i: 0 | 1, gx: number, gy: number) => { b.hand = i; b.grab[0] = gx; b.grab[1] = gy; free(b, 'hand', .13, .7, 'free'); };
  const taken = (b: Thought) => { goalOf(b, GL); return Math.hypot(b.x - GL[0], b.y - GL[1]) < 1.6; };

  // ---- the thoughts
  const make = (ring: number): Thought => ({
    el: null, lt: light(COOL, X?.railEl ? [X.railEl] : undefined), ring, state: 'wait', x: mx, y: my, z: FRONT, vx: 0, vy: 0,
    p: M!.point({ response: .2, damping: .62 }), goal: 'antenna', k: M!.spring({ value: 0, target: 0, response: .14, damping: .75 }),
    e: M!.spring({ response: .42, damping: .78 }), off: M!.point({ response: .3, damping: .78 }), offZ: 0, th: 0, locked: false,
    hand: 1, grab: [0, 0], touched: false, age: 0, slot: 0, back: false, li: 0,
  });
  const show = (b: Thought) => { if (!b.el) { b.el = sparkEl(man.shape, D, true); b.el.style.transform = 'scale(0)'; } };
  const drop = (b: Thought) => { if (b.state === 'gone') return; b.el?.remove(); b.el = null; b.state = 'gone'; if (b.li > .003) dim.push(b); else b.lt.off(); };
  /** From wherever it is, onto its ring: at the angle nearest it, at the speed it has along the ring; the rest is an offset that springs away (§3.1). */
  function release(b: Thought) {
    let best = 0, bd = Infinity;
    for (let j = 0; j < 48; j++) { const th = j / 48 * TAU; ringAt(b.ring, th, P); const d = (P[0] - b.x) ** 2 + (P[1] - b.y) ** 2 + ((P[2] - b.z) * u) ** 2 * .3; if (d < bd) { bd = d; best = th; } }
    ringAt(b.ring, best, P); ringAt(b.ring, best + .01, Q);
    const tx = (Q[0] - P[0]) / .01, ty = (Q[1] - P[1]) / .01, tl = Math.hypot(tx, ty) || 1, w0 = (b.vx * tx + b.vy * ty) / (tl * tl);
    let e0 = ((best - slotOf(b.ring)) / DEG) % 360; if (e0 > 30) e0 -= 360; if (e0 < -330) e0 += 360;
    b.e.set(e0); b.e.velocity = (w0 - OMEGA) / DEG; b.e.to(0, { response: .42 + Math.abs(e0) / 360 * .45, damping: .78 });
    b.off.set(b.x - P[0], b.y - P[1]); b.off.to(0, 0); b.off.x.velocity = b.vx - tx * w0; b.off.y.velocity = b.vy - ty * w0;
    b.offZ = b.z - P[2]; b.state = 'orbit'; b.locked = false;
  }
  /** Straight onto its ring at its slot, growing from a point: a thought that comes at home, or that never had its turn to land. */
  const seat = (b: Thought) => {
    show(b); b.e.set(0); b.off.set(0, 0); b.offZ = 0; b.locked = false; b.state = 'orbit';
    b.k.set(0); b.k.to(100, { response: .14, damping: .75 });
    ringAt(b.ring, slotOf(b.ring), P); b.x = P[0]; b.y = P[1]; b.z = P[2]; b.vx = b.vy = 0;
  };
  /** What an act that ends early leaves: what it held, or was moving, goes back onto its ring. */
  const settle = (b: Thought) => {
    if (b.state === 'arrive' || b.state === 'antenna' || b.state === 'held' || b.state === 'free' || b.state === 'stack' || b.state === 'up') release(b);
    else if (b.state === 'wait') seat(b);
  };
  /** It leaves for its goal on a spring, from where it is at the speed it has. */
  const free = (b: Thought, goal: Thought['goal'], response: number, damping: number, state: State) => {
    b.p.set(b.x, b.y); b.p.x.velocity = b.vx; b.p.y.velocity = b.vy; b.p.to(b.x, b.y, { response, damping }); b.goal = goal; b.state = state;
  };
  const goalOf = (b: Thought, out: Pt) => {
    if (b.goal === 'antenna') { out[0] = tipX; out[1] = tipY - OVER; }
    else if (b.goal === 'slot') { out[0] = tipX + stackOff * (b.slot === 0 ? .06 : b.slot === 1 ? .35 : 1); out[1] = tipY - OVER - GAP * b.slot; }
    else if (b.goal === 'hand') { const h = hands[b.hand]; out[0] = h.at[0] + b.grab[0]; out[1] = h.at[1] + b.grab[1]; }
    else { out[0] = mouX; out[1] = mouY - 2 * f; }   // just inside the hatch
    return out;
  };
  const front = (): Thought | null => { let best: Thought | null = null; for (const b of list) if (b.state === 'orbit' && (!best || b.z > best.z)) best = b; return best; };
  /** The thought furthest out to a side and not behind the body: shot straight up from there, it is clear of the body. */
  const outer = (): Thought | null => { let best: Thought | null = null; for (const b of list) if (b.state === 'orbit' && b.z > -.3 && (!best || Math.abs(b.x - mx) > Math.abs(best.x - mx))) best = b; return best ?? front(); };

  // ---- what it does
  const start = (make: () => Act | null) => { if (main) queue.push(make); else main = make(); };
  /** A probe of the thought furthest out to a side, by the hand on its side. */
  const probeNow = (): Act | null => { const b = outer(); return b && probeOf(b, b.x < mx ? 0 : 1); };
  const abortMain = () => { const a = main; main = null; a?.stop(); };
  const abortLanding = () => { const a = landing; landing = null; a?.stop(); };
  /** Hand i holds a thought. */
  const holding = (i: number) => { for (const b of list) if (b.state === 'held' && b.hand === i) return true; return false; };
  /** An act is ended wherever it runs: what it held goes back onto its ring. */
  const quit = (a: Act) => { if (a === main) abortMain(); else if (a === landing) abortLanding(); else { const k = fetches.indexOf(a); if (k >= 0) fetches.splice(k, 1)[0].stop(); } };

  /** A thought lands on the antenna with a blink; the hand on its side takes it and sets it on its own ring (§3.1). */
  const arrive = (b: Thought): Act | null => {
    if (b.state !== 'wait') return null;
    const i: 0 | 1 = b.ring % 2 ? 0 : 1, sd = i ? 1 : -1, h = hands[i];
    let phase = 0, t = 0;
    show(b);
    // beside and over the antenna (B: 6 and 74 px), from a point, onto it
    b.x = tipX + sd * 6 * f; b.y = tipY - OVER - 74 * f; b.z = FRONT; b.vx = b.vy = 0; b.touched = false;
    b.k.set(0); b.k.to(100, { response: .14, damping: .75 });
    free(b, 'antenna', .2, .62, 'arrive');
    const grip = () => { h.to[0] = tipX + sd * 15 * f; h.to[1] = tipY - OVER + 2 * f; };   // beside the antenna (B: 15, 2 px)
    const side = () => { ringAt(b.ring, shapes[b.ring].side[i], P); h.to[0] = P[0] - b.grab[0]; h.to[1] = P[1] - b.grab[1]; };   // held there, the thought is on its ring
    const act: Act = {
      kind: 'arrive', has: (x) => x === b,
      step(dt) {
        t += dt;
        // the lid and the eyes follow it while it lands, unless a trick has them: a scan or a probe keeps its own look, and the two never take it in turn
        if (!main?.eye && phase < 5) C?.attend(b.el!, 400);
        if (phase === 0) { if (b.state === 'antenna' || t > 1.4) { phase = 1; t = 0; } }
        else if (phase === 1) { if (t > .1 && own(i, act)) { grip(); reachOn(i, 4 * B); phase = 2; t = 0; } }   // a beat, then the hand goes to the antenna
        else if (phase === 2) {
          grip();
          if (t > .03 && reached(h, 1.2)) { hold(b, i); phase = 3; t = 0; }
          else if (t > .6) { give(i, act); settle(b); return false; }   // its hand did not come (a shot has it): the thought floats to its ring by itself
        } else if (phase === 3) {
          if (t > .05) { side(); reachOn(i, P[2] - 14 * B); phase = 4; t = 0; }   // a moment in the hand, then out to where its ring is furthest to that side
        } else if (phase === 4) {
          side();
          if ((t > .03 && reached(h, 1.5)) || t > .7) { release(b); give(i, act); phase = 5; t = 0; }
        } else if (t > .25) { if (!main?.eye) C?.attend(b.el!, 2400); return false; }   // and a while longer on its ring
        return true;
      },
      stop() { give(i, act); settle(b); },
    };
    return act;
  };

  /** It reads the earlier answers in turn, top to bottom: a head runs along each, lighting it as it passes, and the antenna blinks at its end (§3.3). */
  const scanOf = (chips: Element[]): Act => {
    let n = -1, phase = 0, t = 0;
    const act: Act = {
      kind: 'scan', has: () => false,
      step(dt) {
        t += dt;
        if (phase === 0) {
          const chip = chips[++n];
          if (!chip) return false;
          if (!chip.isConnected) return true;
          const r = chip.getBoundingClientRect();
          scan.chip = chip; scan.r = r; scan.w = r.width; scan.on = true; scanX.set(0);
          glowFor(chip, r); scanLt.on([chip]); act.eye = head;
          phase = 1; t = 0;
        } else if (phase === 1) { if (t > (n ? .1 : .22)) { scanX.to(scan.w, { response: .3, damping: 1 }); phase = 2; t = 0; } }   // a saccade to its start, a beat
        else if (scanX.value > scan.w - 4 || t > .8) { scan.on = false; cue('blink', .35); phase = 0; t = 0; }
        return true;
      },
      stop() { scan.on = false; },
    };
    return act;
  };

  /** Its thoughts set precisely over its head, dead still; then the top one starts to go, and a servo twitch puts the stack straight (§3.4). */
  const stackOf = (): Act => {
    let phase = -1, t = 0, n = 0, on: Thought[] = [];
    const tw = M!.spring({ response: .07, damping: .5 });
    const near = () => { for (const b of on) { if (b.state !== 'free') continue; goalOf(b, GL); if (Math.hypot(b.x - GL[0], b.y - GL[1]) >= .8) return false; } return true; };
    const act: Act = {
      // its thoughts are its own until it lets them go (phase 6): a thought already let go is on its ring again
      kind: 'stack', has: (b) => on.includes(b) && (phase < 6 || b.state === 'free' || b.state === 'stack'),
      step(dt) {
        t += dt;
        if (phase === -1) {   // the antenna is free (a thought landing there first), then the thoughts on their rings are the stack
          if (landing) return true;
          on = list.filter(onRing);
          if (on.length < 2) { queue.unshift(probeNow); return false; }   // they went meanwhile: a probe instead (today's rule)
          stackOff = stackV = 0; falling = false; phase = 0; t = 0;
          act.eye = on[Math.min(1, on.length - 1)].el;   // it looks at the middle slot
        }
        if (phase === 0) {   // each to its slot, .13 s apart
          while (n < on.length && t >= .13 * n) { if (on[n].state === 'orbit') { on[n].slot = n; free(on[n], 'slot', .19, .68, 'free'); } n++; }
          if (t >= .13 * on.length) { phase = 1; t = 0; }
        } else if (phase === 1) {
          if (near() || t > 1) { for (const b of on) if (b.state === 'free') b.state = 'stack'; cue('blink', .5); phase = 2; t = 0; }
        } else if (phase === 2) {
          if (t > .6) { stackOff = (Math.random() < .5 ? -1 : 1) * .7; stackV = 0; falling = true; phase = 3; t = 0; }   // dead still, then balanced on a point
        } else if (phase === 3) {
          if (Math.abs(stackOff) > 4.2 || t > 1.4) {
            // the twitch: the lid jolts against it, the antenna blinks, and the stack springs straight in a frame or two
            falling = false; twitch(-Math.sign(stackOff)); cue('blink', .8);
            tw.set(stackOff); tw.to(0); phase = 4; t = 0;
          }
        } else if (phase === 4) {
          tw.step(dt); stackOff = tw.value;
          if (Math.abs(tw.value) <= .02 && Math.abs(tw.velocity) <= .5) { stackOff = 0; cue('joy', .3); phase = 5; t = 0; }
        } else if (phase === 5) {
          if (t > .4) { act.eye = null; C?.attend(on[0].el!, 0); phase = 6; t = 0; n = 0; }   // it looks away (its last look ends now)
        } else {
          while (n < on.length && t >= .08 * n) { if (on[n].state === 'stack') release(on[n]); n++; }   // and lets them go back to their rings, .08 s apart
          if (t >= .08 * on.length + .2) { const b = on[on.length - 1]; if (b.el) C?.attend(b.el, 1500); return false; }
        }
        return true;
      },
      stop() { falling = false; stackOff = 0; for (const b of on) settle(b); },
    };
    return act;
  };

  /** One thought taken off its ring by the hand on its side, shot straight up and caught by that hand at the same point (§5 "Probe"). */
  const probeOf = (b: Thought, i: 0 | 1): Act | null => {
    const h = hands[i];
    let phase = -1, t = 0, ly = 0;
    const side = () => { ringAt(b.ring, shapes[b.ring].side[i], P); h.to[0] = P[0] - b.grab[0]; h.to[1] = P[1] - b.grab[1]; };
    const act: Act = {
      kind: 'probe', has: (x) => x === b,
      step(dt) {
        t += dt;
        if (phase === -1) {   // its hand, once it is free (a thought landing may have it)
          if (b.state !== 'orbit') return false;
          if (!own(i, act)) return true;
          h.to[0] = b.x; h.to[1] = b.y + 15 * f; reachOn(i, b.z - 14 * B);
          act.eye = b.el;
          phase = 0; t = 0;
        }
        if (phase === 0) {   // the hand to the thought on its ring; it is taken onto the tip of the hand, pointing up (B 15 px)
          h.to[0] = b.x; h.to[1] = b.y + 15 * f;
          if (t > .03 && closeTo(h)) { h.to[0] = h.at[0]; h.to[1] = h.at[1]; pull(b, i, 0, -15 * f); phase = 6; t = 0; }
          else if (t > .5) { give(i, act); return false; }   // its hand did not come: the thought stays on its ring
        } else if (phase === 6) {
          if (taken(b)) { hold(b, i); side(); reachOn(i, P[2] - 14 * B); phase = 7; t = 0; }
          else if (t > .55) { give(i, act); settle(b); return false; }   // (not onto the hand in time: back to its ring)
        } else if (phase === 7) {   // out to where its ring is furthest to that side, clear of the body, as a thought is set (§3.1)
          side();
          if ((t > .03 && reached(h, 1.5)) || t > .7) { ly = h.to[1]; phase = 1; t = 0; }
        } else if (phase === 1) {
          if (t > .12) { h.to[1] = ly + 5 * f; phase = 2; t = 0; }   // aimed up, a beat; then it draws back a hair
        } else if (phase === 2) {
          if (t > .09) {
            const H = height(b.y);
            h.to[1] = ly;
            if (H < 5) { release(b); give(i, act); retry = .3; return false; }   // the room went while it aimed (the page moved): it holds, and tries again
            b.state = 'up'; b.vx = 0; b.vy = -Math.sqrt(2 * G * H);
            h.ky.push(190 * f); cue('blink', .8);   // the recoil, weaker than a shot's: the hand kicks down
            phase = 3; t = 0;
          }
        } else if (phase === 3) {
          if (b.state === 'held') { h.ky.push(90 * f); X?.nod(); cue('blink', .4); phase = 4; t = 0; }   // caught, at the same point: the hand gives
          else if (t > 2) { settle(b); give(i, act); return false; }
        } else if (t > .12) { release(b); give(i, act); return false; }   // a beat in the hand, and back onto its ring
        return true;
      },
      stop() { give(i, act); settle(b); },
    };
    ringAt(b.ring, shapes[b.ring].side[i], P);
    if (height(P[1]) < 5) { retry = .3; return null; }   // at home with no room under the rail's words for a toss from its side: it holds, and tries again (today's)
    return act;
  };
  /**
   * How high a probe from `y` goes: as high as the room over it allows (P), 70 to 106 px, so up and down takes .73 to .9 s (§4.9's longest flight;
   * §5's 110 px would take .92 s); at home no higher than the rail's words.
   */
  const height = (y: number) => { const x = X!, top = x.rail ? x.rail.top + 24 : 0, H = clamp(y - top, 70, 106); return x.homed ? Math.min(H, y - x.roof) : H; };

  /** A thought the pointer batted: the nearer hand snaps out to it, takes it and sets it back on its ring (§5 "Bat"). */
  const fetchOf = (b: Thought, i: 0 | 1): Act => {
    const h = hands[i];
    let phase = 0, t = 0;
    const side = () => { ringAt(b.ring, shapes[b.ring].side[i], P); h.to[0] = P[0] - b.grab[0]; h.to[1] = P[1] - b.grab[1]; };
    const act: Act = {
      kind: 'fetch', has: (x) => x === b,
      step(dt) {
        t += dt;
        if (phase === 0) {
          if (b.state !== 'loose') { give(i, act); return false; }
          h.to[0] = b.x; h.to[1] = b.y;
          if (t > .03 && closeTo(h)) { h.to[0] = h.at[0]; h.to[1] = h.at[1]; pull(b, i, 0, 0); cue('blink', .9); phase = 2; t = 0; }   // it snaps it up
          else if (t > .5) { give(i, act); release(b); return false; }   // its hand did not come: the thought floats back to its ring by itself
        } else if (phase === 2) {
          if (b.state !== 'free') { give(i, act); return false; }
          if (taken(b)) { hold(b, i); side(); reachOn(i, P[2] - 14 * B); phase = 1; t = 0; }
          else if (t > .55) { give(i, act); release(b); return false; }
        } else {
          if (b.state !== 'held') { give(i, act); return false; }
          side();
          if ((t > .03 && reached(h, 1.5)) || t > .7) { release(b); give(i, act); return false; }
        }
        return true;
      },
      stop() { give(i, act); if (b.state === 'held' || b.state === 'free') release(b); },
    };
    own(i, act); h.to[0] = b.x; h.to[1] = b.y; reachOn(i, .34);   // about where its raised hands are, toward the viewer
    if (b.el) C?.attend(b.el, 1600);
    return act;
  };

  /**
   * The wait is over: what it still has goes in through the hatch. Recommended speed-up of the prototype's stow (§5 "Pocket"): the hatch opens .06 s
   * before, the thoughts .05 s apart on {.13, .75}, and it closes as the last goes. A long wait first spins the rings once together, with a double blink
   * of the antenna, happy eyes and proud hands (§5 "Glad ring").
   */
  const pocketOf = (glad: boolean): Act => {
    // phase 2: the next thought leaves at `next`, .05 s after the last; what is still out at `until` is taken in at once
    let phase = glad ? 0 : 1, t = 0, n = 0, twice = false, next = 0, until = 0;
    const act: Act = {
      kind: 'pocket', has: (b) => going.includes(b),
      /** More thoughts (a second `end` while it pockets): they go in after the others, with the time each needs. */
      more() { if (phase === 2) { next = Math.max(next, t); until = Math.max(until, next + 1.2); } },   // the 1.2 s the first had, from when these start
      step(dt) {
        t += dt;
        if (phase === 0) {
          proud();
          if (!twice && t > .2) { twice = true; cue('blink', 1); }
          if ((Math.abs(spin.value - 360) < .5 && Math.abs(spin.velocity) < 5) || t > 1.6) { spin.set(0); give(0, act); give(1, act); phase = 1; t = 0; }   // 360 is 0 again
        } else if (phase === 1) { cue('open', 0); phase = 2; t = 0; next = .06; until = 1.2; }   // at most 1.2 s (the prototype's stow)
        else {
          while (n < going.length && t >= next) {
            const b = going[n++];
            next += .05;
            if (b.state === 'gone') continue;
            free(b, 'mouth', .13, .75, 'stow');
            if (n === 1 && b.el) C?.attend(b.el, 900);
          }
          let left = 0;
          for (const b of going) if (b.state !== 'gone') left++;
          if ((n >= going.length && !left) || t > until) { for (const b of going) drop(b); going = []; cue('shut'); return false; }
        }
        return true;
      },
      stop() { give(0, act); give(1, act); spin.set(0); for (const b of going) drop(b); going = []; },
    };
    const proud = () => { for (let i = 0; i < 2; i++) { const p = C?.at?.(i ? PROUD_R : PROUD_L); if (p) { hands[i].to[0] = p[0]; hands[i].to[1] = p[1]; } } };
    if (glad) {
      own(0, act); own(1, act); proud(); reachOn(0, PROUD_L[2]); reachOn(1, PROUD_R[2]);
      cue('blink', 1); cue('joy', .7); spin.to(360, { response: .6, damping: 1 });
    }
    return act;
  };

  // ---- drawing
  /** The rings' two layers, the scan's head, its springs and hands: made with its first thought. */
  function ensure() {
    if (M) return true;
    M = window.Kiln?.motion ?? null;
    if (!M) return false;
    rc = M.point({ response: .22, damping: .82 }); low = M.spring({ response: .35, damping: 1 }); spin = M.spring({ response: .6, damping: 1 });
    scanX = M.spring({ response: .4, damping: 1 }); hands = [makeHand(), makeHand()]; scanLt = light(COOL);
    const id = `s-orbit-${++ids}`, w = (1 / (devicePixelRatio || 1)).toFixed(3);   // one device px, as the prototype's lines
    layers = ['back', 'front'].map((side) => {
      const s = document.createElementNS(SVG, 'svg');
      s.setAttribute('class', `s-orbits s-orbits--${side}`); s.setAttribute('aria-hidden', 'true');
      s.append(document.createElementNS(SVG, 'defs'));
      document.body.append(s);
      return s;
    });
    rings = RINGS.map((_, i) => {
      const ring: RingEl = { g: [], turn: [], clip: [], a: 0, k: 0, shown: false, head: 0, m: '', r: '', c: '', o: '' };
      layers.forEach((s, L) => {
        const clip = document.createElementNS(SVG, 'clipPath'), rect = document.createElementNS(SVG, 'rect');
        clip.id = `${id}-${i}-${L}`; clip.setAttribute('clipPathUnits', 'userSpaceOnUse');
        // the half of the unit circle behind the body (L 0) or in front of it (L 1), turned by phi
        rect.setAttribute('x', L ? '0' : '-3'); rect.setAttribute('y', '-3'); rect.setAttribute('width', '3'); rect.setAttribute('height', '6');
        clip.append(rect); s.firstChild!.appendChild(clip);
        const g = document.createElementNS(SVG, 'g'), half = document.createElementNS(SVG, 'g'), turn = document.createElementNS(SVG, 'g'), base = document.createElementNS(SVG, 'circle');
        g.style.display = 'none';
        half.setAttribute('clip-path', `url(#${clip.id})`);
        for (const [k, v] of [['r', '1'], ['fill', 'none'], ['stroke', RING], ['stroke-width', w], ['stroke-opacity', '.2'], ['vector-effect', 'non-scaling-stroke']]) base.setAttribute(k, v);
        for (let j = 0; j < TAIL; j++) {   // the comet: behind the thought's angle (0 here, the group turns with it), each segment lit as exp(-d / .8)
          const seg = document.createElementNS(SVG, 'path'), a0 = -(j + 1) * SEG, a1 = -j * SEG;
          seg.setAttribute('d', `M${Math.cos(a0).toFixed(4)} ${Math.sin(a0).toFixed(4)}L${Math.cos(a1).toFixed(4)} ${Math.sin(a1).toFixed(4)}`);
          for (const [k, v] of [['fill', 'none'], ['stroke', RING], ['stroke-width', w], ['stroke-opacity', Math.exp(-(j + .5) * SEG / .8).toFixed(3)], ['vector-effect', 'non-scaling-stroke']]) seg.setAttribute(k, v);
          turn.append(seg);
        }
        half.append(base, turn); g.append(half); s.append(g);
        ring.g.push(g); ring.turn.push(turn); ring.clip.push(rect);
      });
      return ring;
    });
    head = document.createElement('i'); head.className = 's-scan'; head.setAttribute('aria-hidden', 'true'); document.body.append(head);
    return true;
  }

  function glowFor(chip: Element, r: DOMRect) {
    let g = glows.find((x) => x.chip === chip) ?? glows.find((x) => !x.chip);
    if (!g) {
      const el = document.createElement('i'), fill = document.createElement('i');
      el.className = 's-scan-glow'; el.setAttribute('aria-hidden', 'true'); el.append(fill); document.body.append(el);
      g = { el, fill, chip: null, w: 0, a: 0, hold: 0, lit: 0, r: null };
      glows.push(g);
    }
    if (g.chip !== chip) { g.lit = 0; g.a = 0; }
    g.chip = chip; g.r = r; g.w = r.width;
    g.el.style.width = `${r.width}px`; g.el.style.height = `${r.height}px`; g.el.style.borderRadius = getComputedStyle(chip).borderRadius;   // a copy of the answer's box (once, as it starts)
  }

  function drawRings(dt: number) {
    for (let i = 0; i < 3; i++) {
      const ring = rings[i], s = shapes[i];
      let b: Thought | null = null;
      for (const x of list) if (x.ring === i && x.state === 'orbit') { b = x; break; }
      if (!b) for (const x of going) if (x.ring === i && x.state === 'orbit') { b = x; break; }
      // it shows while its thought is on it: .3, and .5 once the thought is locked to its slot; it fades when the thought leaves it
      ring.a = ease(ring.a, b ? (b.locked ? .5 : .3) : 0, b ? 6 : 4, dt);
      if (b) ring.k = Math.min(1, Math.max(0, b.k.value / 100));   // x its thought's alpha: here, how much of the thought there is (it grows from a point)
      const on = ring.a * ring.k > .01;
      if (on !== ring.shown) { ring.shown = on; for (const g of ring.g) g.style.display = on ? '' : 'none'; }
      if (!on) continue;
      if (b) ring.head = b.th;
      const m = `matrix(${(u * s.ax).toFixed(3)},${(-u * s.ay).toFixed(3)},${(u * s.bx).toFixed(3)},${(-u * s.by).toFixed(3)},${rc.x.value.toFixed(2)},${rc.y.value.toFixed(2)})`;
      const r = `rotate(${((ring.head / DEG) % 360).toFixed(2)})`, c = `rotate(${(s.phi / DEG).toFixed(2)})`, o = (ring.a * ring.k).toFixed(3);
      for (let L = 0; L < 2; L++) {
        if (m !== ring.m) ring.g[L].setAttribute('transform', m);
        if (r !== ring.r) ring.turn[L].setAttribute('transform', r);
        if (c !== ring.c) ring.clip[L].setAttribute('transform', c);
        if (o !== ring.o) ring.g[L].style.opacity = o;
      }
      ring.m = m; ring.r = r; ring.c = c; ring.o = o;
    }
  }

  function drawScan(dt: number) {
    if (!head) return;
    scan.a = ease(scan.a, scan.on ? 1 : 0, scan.on ? 20 : 8, dt);
    const r = scan.r, o = r ? (scan.a < .002 ? '0' : scan.a.toFixed(3)) : '0';
    if (r && o !== '0') {
      const x = r.left + scanX.value, y = r.top + r.height / 2;
      head.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      scanLt.set(x, y, 16, scan.a * .6 * IZ(16)); scan.lit = true;   // a small bright pool that rides the head along the answer
    } else if (scan.lit) { scanLt.off(); scan.lit = false; }
    if (o !== scan.o) head.style.opacity = scan.o = o;
    if (o === '0' && !scan.on) scan.chip = null;
    for (const g of glows) {
      if (!g.chip) continue;
      if (!g.r) { g.chip = null; g.el.style.opacity = '0'; continue; }   // its answer has gone
      if (scan.on && g.chip === scan.chip) { g.lit = clamp(scanX.value / g.w, 0, 1); g.a = ease(g.a, .85, 24, dt); g.hold = .25; }
      else if ((g.hold -= dt) < 0) g.a = ease(g.a, 0, 2.2, dt);   // it stays lit a moment, then goes out
      if (g.a < .002 && g.chip !== scan.chip) { g.chip = null; g.el.style.opacity = '0'; continue; }
      const b = g.r, hide = (1 - g.lit) * g.w;
      g.el.style.transform = `translate3d(${(b.left - hide).toFixed(1)}px,${b.top.toFixed(1)}px,0)`;   // the window moves left as the copy in it moves right: the copy stays put, uncovered from the left
      g.fill.style.transform = `translate3d(${hide.toFixed(1)}px,0,0)`;
      g.el.style.opacity = g.a.toFixed(3);
    }
  }

  /** Each thought, by what is happening to it, then drawn and lit. */
  function stepThought(b: Thought, dt: number) {
    if (b.state === 'gone' || b.state === 'wait') return;
    const ox = b.x, oy = b.y;
    b.k.step(dt);
    switch (b.state) {
      case 'arrive': {   // it comes down onto the antenna and stops there with a little bounce
        goalOf(b, GL); b.p.to(GL[0], GL[1]); b.p.step(dt);
        if (b.p.y.value > GL[1]) {
          const v = b.p.y.velocity; b.p.y.value = GL[1]; b.p.y.velocity = v > 25 ? -v * .22 : 0;
          if (!b.touched && v > 0) { b.touched = true; cue('blink', 1); cue('dip', -Math.min(70, .12 * v / f)); cue('wide', .35); }   // the knob's push in the prototype's px/s (§2.3)
        }
        if (b.touched && Math.abs(b.p.y.velocity) < 15 && GL[1] - b.p.y.value < .8) b.state = 'antenna';
        b.x = b.p.x.value; b.y = b.p.y.value; b.z = FRONT;
        break;
      }
      case 'antenna': b.x = tipX; b.y = tipY - OVER; break;
      case 'stack': goalOf(b, GL); b.x = GL[0]; b.y = GL[1]; break;   // set: exactly where its slot is
      case 'held': { const h = hands[b.hand]; b.x = h.at[0] + b.grab[0]; b.y = h.at[1] + b.grab[1]; b.z = h.z + 14 * B; break; }
      case 'free': case 'stow':
        goalOf(b, GL); b.p.to(GL[0], GL[1]); b.p.step(dt); b.x = b.p.x.value; b.y = b.p.y.value; b.z = FRONT;
        if (b.state === 'stow' && Math.hypot(b.x - GL[0], b.y - GL[1]) < 4 * f) b.k.to(0, { response: .1, damping: 1 });   // in through the hatch
        if (b.state === 'stow' && b.k.value < 2) { drop(b); return; }
        break;
      case 'orbit': {
        b.e.step(dt); b.off.step(dt); b.offZ *= Math.exp(-dt / .12);
        b.th = slotOf(b.ring) + (b.e.value + spin.value) * DEG; ringAt(b.ring, b.th, P);
        b.x = P[0] + b.off.x.value; b.y = P[1] + b.off.y.value; b.z = P[2] + b.offZ;
        if (X?.homed) b.y = Math.max(b.y, X.roof);   // at home, never over the rail's words
        if (!b.locked && Math.abs(b.e.value) < 1 && Math.abs(b.e.velocity) < 20) { b.locked = true; cue('blink', .4); }
        break;
      }
      case 'up': {   // straight up and down under its own weight; the hand that threw it catches it where it left
        b.vy += G * dt; b.y += b.vy * dt; b.z = FRONT;
        const h = hands[b.hand];
        if (b.vy > 0 && b.y >= h.at[1] + b.grab[1]) b.state = 'held';
        break;
      }
      case 'loose': {   // batted: it falls, and bounces off the rail's edges and the composer (today's play.ts)
        const x = X!, box = x.rail, vx = b.vx, vy = b.vy;
        b.vy += G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.age += dt; b.z = FRONT;
        if (box) {
          if (b.x < box.left + 6) { b.x = box.left + 6; b.vx = Math.abs(b.vx) * .6; knock(x.railEl, b, vx, vy); }
          else if (b.x > box.right - 6) { b.x = box.right - 6; b.vx = -Math.abs(b.vx) * .6; knock(x.railEl, b, vx, vy); }
          if (b.y < box.top + 6) { b.y = box.top + 6; b.vy = Math.abs(b.vy) * .5; knock(x.railEl, b, vx, vy); }
        }
        if (b.y > x.floor) { b.y = x.floor; b.vy = -Math.abs(b.vy) * .55; b.vx *= .8; knock(x.floorEl, b, vx, vy); }
        break;
      }
    }
    if (b.state !== 'loose' && b.state !== 'up' && dt > 0) {
      b.vx = (b.x - ox) / dt; b.vy = (b.y - oy) / dt;
      if (Math.hypot(b.vx, b.vy) > 4000) b.vx = b.vy = 0;   // a placement, not a speed
    }
    const el = b.el!, k = Math.max(0, b.k.value / 100), back = b.state === 'orbit' && b.z < 0;
    el.style.transform = `translate3d(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px,0) scale(${k.toFixed(3)})`;
    if (back !== b.back) { b.back = back; el.classList.toggle('s-spark--back', back); }   // behind the body: under the creature's layer
    // a thought is a faint light on what is under it, growing as it appears (§6: z 62, .22)
    b.li = ease(b.li, .22 * Math.min(1, k), b.state === 'stow' ? 22 : 14, dt);   // a thought going into the hatch goes out at the off rate
    b.lt.set(b.x, b.y, 62, b.li * IZ(62));
  }
  /** A batted thought knocks what it bounces off, once a contact (§5 "Bat": mass 1.2, at the speed it had). A thought resting on the floor does not. */
  const knock = (el: Element | null, b: Thought, vx: number, vy: number) => { if (el && Math.hypot(vx, vy) > 60) hit(el, b.x, b.y, vx, vy, 1.2); };

  /** Where the body is now: its middle, px per unit (`at`), the antenna's tip (`top`) and, while it pockets, the hatch (`mouth`). */
  function measure(x: PlayCtx) {
    const c = x.c, m = c.at?.(MID), e = m && c.at?.(ONE);
    if (m && e) { mx = m[0]; my = m[1]; u = Math.max(1, e[0] - m[0]); seen = true; }
    else if (!seen) { mx = x.h.x; my = x.h.y + 8 + 1.15 * u; }   // it cannot say yet: half a body under the point over its head
    f = u * B;
    const tp = c.top?.();
    if (tp) { tipX = tp[0]; tipY = tp[1]; } else { tipX = mx; tipY = my - 1.23 * u; }
    const mo = ending ? c.mouth?.() : null;
    if (mo) { mouX = mo[0]; mouY = mo[1]; } else if (ending) { mouX = mx; mouY = my - .9 * u; }
    if (!placed) { placed = true; rc.set(mx, my); shape(low.value / 100); }
  }
  const fetching = (b: Thought) => { for (const a of fetches) if (a.has(b)) return true; return false; };
  const onRing = (b: Thought) => b.state === 'orbit', isGone = (b: Thought) => b.state === 'gone', isShown = (r: RingEl) => r.shown, isLit = (g: Glow) => !!g.chip;

  /** A frame. `fresh`: the shell's own, with this frame's palms; else its own loop after the wait, which reads the hands from the creature. */
  function tick(x: PlayCtx, dt: number, fresh: boolean) {
    X = x; C = x.c; clock += dt;
    const c = C;
    // what it reads of the page, before it writes anything this frame
    measure(x);
    scan.r = scan.chip?.isConnected ? scan.chip.getBoundingClientRect() : null;
    for (const g of glows) g.r = g.chip?.isConnected ? g.chip.getBoundingClientRect() : null;
    // the rings follow the middle of the body a little behind (a trip drags them), and sit low at home
    rc.to(mx, my); rc.step(dt);
    low.to(x.homed ? 100 : 0); low.step(dt); spin.step(dt); scanX.step(dt);
    shape(low.value / 100);
    const palms = fresh ? x.palms : null, still = dt <= 0 || Math.hypot(mx - pmx, my - pmy) < 60 * f * dt;   // (60 B px/s: a trip, not its bob)
    pmx = mx; pmy = my;
    for (let i = 0; i < 2; i++) {
      const h = hands[i], p = palms ? palms[i] : h.on ? c.reach?.(i as 0 | 1, h.fn, h.z) : null;
      h.last[0] = h.at[0]; h.last[1] = h.at[1];
      if (p) { h.at[0] = p[0]; h.at[1] = p[1]; } else { h.at[0] = mx + (i ? 1.05 : -1.05) * u; h.at[1] = my - .57 * u; }   // where its raised hands are, roughly, when it cannot say
      h.v = dt > 0 ? Math.hypot(h.at[0] - h.last[0], h.at[1] - h.last[1]) / dt : 0;
      h.kx.step(dt); h.ky.step(dt);
      if (!h.on || !p || !h.owner) continue;
      aimOf(h);
      const d = Math.hypot(h.at[0] - h.aim[0], h.at[1] - h.aim[1]);
      if (!still) { h.near = Infinity; continue; }   // on a trip the rings trail the body and a carrying hand chases its point: it is measured again once it stops
      if (d < h.near) h.near = d;
      else if (d > h.near + 10 * f && holding(i)) quit(h.owner);   // a hand taken from the thought it holds: the act lets go, and the thought floats to its ring
    }
    if (main && !main.step(dt)) main = null;
    while (!main && queue.length) main = queue.shift()!();
    // (renewed each frame while the trick runs. A shot's look wins only because fling.ts's loop, started later, runs after this one in each frame and
    // renews its own: keep the two renewals, or give the shot's look a priority)
    if (main?.eye?.isConnected) c.attend(main.eye, 400);
    // The next thought lands as soon as the last has, whatever trick is under way (its hand waits if it is at work). While the stack has the antenna it
    // shows at once too, straight onto its ring, growing from a point, as at home.
    if (!landing && waiting.length) { const b = waiting.shift()!; if (main?.kind === 'stack') seat(b); else landing = arrive(b); }
    if (landing && !landing.step(dt)) landing = null;
    for (let i = fetches.length - 1; i >= 0; i--) if (!fetches[i].step(dt)) fetches.splice(i, 1);
    if (ending && !ending.step(dt)) ending = null;
    if (retry > 0 && (retry -= dt) <= 0 && !main) api.high(x);
    // a batted thought is fetched after .95 s, by the nearer free hand
    for (const b of list) {
      if (b.state !== 'loose' || b.age < .95 || fetching(b)) continue;
      const d0 = Math.hypot(hands[0].at[0] - b.x, hands[0].at[1] - b.y), d1 = Math.hypot(hands[1].at[0] - b.x, hands[1].at[1] - b.y);
      const i = !hands[0].owner && (d0 <= d1 || hands[1].owner) ? 0 : !hands[1].owner ? 1 : -1;
      if (i !== -1) fetches.push(fetchOf(b, i));
    }
    if (falling) { stackV += stackOff / (.25 * .25) * dt; stackOff += stackV * dt; }   // an inverted pendulum: it goes faster as it goes
    for (const b of list) stepThought(b, dt);
    for (const b of going) stepThought(b, dt);
    if (list.some(isGone)) list = list.filter((b) => !isGone(b));
    for (let i = dim.length - 1; i >= 0; i--) {   // a thought that has gone: its light goes out at 22/s where it was (§6)
      const b = dim[i];
      b.li = ease(b.li, 0, 22, dt);
      if (b.li < .003) { b.lt.off(); dim.splice(i, 1); } else b.lt.set(b.x, b.y, 62, b.li * IZ(62));
    }
    drawRings(dt); drawScan(dt);
  }
  /** Anything still to draw after the wait: a pocket under way, a ring or a light fading. */
  const lingering = () => !!ending || dim.length > 0 || rings.some(isShown) || scan.a > .002 || glows.some(isLit);

  const api: PlayStyle = {
    add(x) {
      X = x; C = x.c;
      if (list.length >= 3 || !ensure()) return;
      let ring = 0;
      while (list.some((b) => b.ring === ring)) ring++;
      const b = make(ring);
      list.push(b);
      measure(x);   // where it lands is where the body is now
      if (x.homed) seat(b);   // at home it plays low: straight onto its ring, nothing over the rail's words
      else waiting.push(b);   // it lands as soon as the thought before it has
    },
    skip(x) {
      X = x; C = x.c;
      if (!M) return;
      if (x.homed) { api.high(x); return; }   // at home the scan does not run (§5 "Low")
      const box = x.rail, chips = x.chips().filter((el) => { const r = el.getBoundingClientRect(); return r.width > 2 && (!box || (r.bottom > box.top && r.top < box.bottom)); });
      if (chips.length) start(() => scanOf(chips));
    },
    high(x) {
      X = x; C = x.c;
      // at home it holds its thoughts low and throws none up: the next question's control is about to be drawn over the composer, beside it (a change to
      // §5 "Low", where every trick was a low probe)
      if (M && !x.homed) start(probeNow);
    },
    tower(x) {
      X = x; C = x.c;
      if (!M) return;
      if (x.homed || list.filter(onRing).length + waiting.length + (landing ? 1 : 0) < 2) { api.high(x); return; }   // (a thought still to land counts: the stack waits for it)
      start(stackOf);
    },
    get busy() { return !!main || queue.length > 0 || retry > 0; },
    get hands() { return list.length > 0; },
    frame(x, dt) {
      if (!M) return;
      if (endStop) { endStop(); endStop = null; }   // a new wait: the shell's frames take over from its own
      tick(x, dt, true);
    },
    bat(x, e) {
      X = x; C = x.c;
      for (const b of list) {
        if (!b.el || b.state === 'wait' || b.state === 'held' || b.state === 'stow' || b.state === 'gone') continue;
        const dx = b.x - e.clientX, dy = b.y - e.clientY, d = Math.hypot(dx, dy);
        if (d >= 30) continue;
        const q = 460 / Math.max(10, d);
        const loose = (t: Thought, kx: number, ky: number, n: number) => { t.state = 'loose'; t.age = -.1 * n; t.vx = dx * q * kx + e.movementX * 16; t.vy = dy * q - 300 * ky + e.movementY * 16; };
        if (main?.kind === 'stack' && main.has(b)) {   // one touched: the stack topples, and each is fetched .1 s after the last
          let n = 0;
          for (const t of list) if (main.has(t) && (t === b || t.state === 'stack' || t.state === 'free')) { loose(t, .6 + .5 * n, .5 + .4 * n, n); n++; }   // (one still on its ring stays there)
          abortMain(); C?.attend(b.el, 900);
          break;
        }
        loose(b, 1, 1, 0);
        if (main?.has(b)) abortMain();
        if (landing?.has(b)) abortLanding();
        C?.attend(b.el, 900);
      }
    },
    take(x) {
      X = x; C = x.c;
      const b = front() ?? list.find((t) => t.el && t.state !== 'stow' && t.state !== 'gone' && t.state !== 'wait') ?? null;
      if (!b) return null;
      if (main?.has(b)) abortMain();
      if (landing?.has(b)) abortLanding();
      for (let i = fetches.length - 1; i >= 0; i--) if (fetches[i].has(b)) fetches.splice(i, 1)[0].stop();
      const at: Pt = [b.x, b.y];
      given?.off(); given = b.lt;   // its glow goes with it, to the throw (a light kept from a take nobody asked about goes out)
      b.el?.remove(); b.el = null; b.state = 'gone'; list = list.filter((t) => t !== b);
      return at;
    },
    light: () => { const lt = given; given = null; return lt; },
    home(x) {
      X = x; C = x.c;
      abortMain(); abortLanding();
      queue.length = 0; retry = 0;
      for (const b of waiting) seat(b);   // the thoughts still to land go straight onto their rings
      waiting.length = 0;
    },
    end(x, glad) {
      X = x; C = x.c;
      given?.off(); given = null;   // a glow given up and never asked for
      if (!M) return false;
      const long = !ending && glad && x.t > 12 && list.some((b) => b.el && !isGone(b));
      abortMain(); abortLanding(); queue.length = 0; retry = 0; waiting.length = 0;
      for (const a of fetches.splice(0)) a.stop();
      scan.on = false;
      for (const b of list) {
        if (b.state === 'wait') drop(b);   // it had not landed yet: it never shows
        else if (long && b.state !== 'orbit') release(b);   // all on their rings for the glad ring
      }
      const left = list.filter((b) => !isGone(b)); list = [];
      if (left.length) { going = going.concat(left); if (ending) ending.more?.(); else ending = pocketOf(long); }   // (a pocket already under way takes these too, in their own time)
      // the shell's frames stop with the wait: it pockets them, and lets what is lit fade, on its own
      if (!endStop) endStop = M.run((dt) => { tick(x, dt, false); if (lingering()) return true; endStop = null; return false; });
      return long;
    },
    dispose() {
      endStop?.(); endStop = null;
      given?.off(); given = null;
      abortMain(); abortLanding(); queue.length = 0; waiting.length = 0;
      for (const a of fetches.splice(0)) a.stop();
      ending?.stop(); ending = null;
      for (const b of list) drop(b);
      list = [];
      for (const b of dim) b.lt.off();
      dim.length = 0;
      if (M) { for (let i = 0; i < 2; i++) { const h = hands[i]; h.owner = null; h.on = false; C?.reach?.(i as 0 | 1, null); } scanLt.off(); }
      for (const s of layers) s.remove();
      for (const g of glows) g.el.remove();
      head?.remove();
      layers = []; rings = []; glows.length = 0; head = null; M = null; seen = placed = false;
    },
  };
  return api;
};
