/**
 * The juggle: what Cinder and Gather do with their sparks while Studio thinks (a style of the shell's, play.ts `createPlay`; play-style.ts). It is today's
 * play, moved here unchanged: the sparks are tossed from hand to hand (from beside the point over its head, for a body with no hands), a skip touches each
 * earlier answer, one is thrown high and caught with a nod, a tower sways over its head, they trail it in the air, a spark near the pointer is batted, falls,
 * bounces off the rail's edges and the composer and is pulled back, and at the end each goes into it (a long wait ends with a low ring off its head).
 *
 * Gather's glass adds what the approved prototype added (studio/design/kiln/prototypes/characters/gather.js, its think scene; contract-gather §4.4, §5):
 *   - each spark is a small light (lib/studio/touch.ts) on the earlier answers, the only things it lights (spec §4.6): far and dim in the air, a
 *     tight pool as it skims an answer (contract-gather §5.2);
 *   - an answer the skip touches is lit as today (`data-touch`) and gives a little, as a small part of the rail; a batted spark that lands hard on the
 *     composer knocks it (contract-gather §5.3; spec §11.6 D11);
 *   - its light goes back into it with the spark at the end, and goes with the spark when it is thrown (the throw takes it over: `light()`).
 * Cinder's sparks are none of this: its play is exactly today's.
 */
import { HEAT } from '@/lib/studio/heat';
import { hit, light, rectOf, type Light } from '@/lib/studio/touch';
import type { MakeStyle, PlayCtx, PlayStyle, Pt } from './play-style';
import { hot, MANNER, sparkEl } from './sparks';

type Spark = {
  el: HTMLElement; x: number; y: number; vx: number; vy: number; side: number; wait: number; age: number; high: boolean; watch: boolean; caught: boolean;
  state: 'hold' | 'air' | 'stack' | 'skip' | 'loose' | 'back' | 'trail';
  p: KilnPoint | null; path: Element[]; leg: { x0: number; y0: number; x1: number; y1: number; u: number; dur: number; h: number; chip: Element } | null;
  /** Gather's: its light, and how far it has come in (0 to 1 over the spark's own 160 ms fade). */
  gl: Glow | null; lv: number;
  /** Batted, it lies on the composer: it has touched it and not yet risen 2 px off it (one hit per contact, whatever the frame rate). */
  down: boolean;
  /** Skipping, its light has come down to where the hop puts it: from then on it follows the hop down at once (see `lite`). */
  met: boolean;
};

const free = (b: Spark) => b.state === 'hold' || b.state === 'air';
/** It is in its hands or coming to them: the shell raises a body's hands while any is. */
const inHand = (b: Spark) => free(b) || b.state === 'stack' || b.state === 'back';
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* ---------------- Gather's lights (contract-gather §5.2). One per spark, from a pool: never made per frame. ---------------- */

/** The prototype drew the body 120 px tall where the product draws it 76: its flights were that much faster, so a hit is passed the velocity × this (spec §11.4). */
const Z = 120 / 76;
/** The spark's light colour (contract-gather §2 `HOTL`), for each character whose juggled sparks are lights: Gather's blue, Flare's gold. */
const HOTS: { [who: string]: string | undefined } = { gather: hot(HEAT.gather), flare: hot(HEAT.flare) };
/** A juggled spark's power (gather.js:601 `JUG`). */
const JUG = .42;
/** A light and where it is: `z` px in front of the page and its power, eased toward what the spark's physics says, so nothing pops in or out. */
type Glow = { l: Light; x: number; y: number; z: number; p: number };
const pool: Glow[] = [];
const glow = (on: readonly Element[], color: string): Glow => {
  const g = pool.pop() ?? { l: light(color), x: 0, y: 0, z: 60, p: 0 };
  g.l.on(on); g.l.color(color); g.z = 60; g.p = 0;
  return g;
};
/**
 * At (x, y), easing z and power toward (z, p) at rates kz and kp (1/s; gather.js:185 `lite`). `down`: z follows a falling target at once and eases
 * only upward, for a skip's hop once its light has eased down to the hop (the product's answers are 150 to 200 px apart, where the prototype's bars
 * were about 18: eased all the way, a hop's pool lagged at z 35 to 41 when it touched, not spec §4.6's 14 to 18). Until then it eases both ways, so a
 * skip that starts near an answer does not drop its light in one frame.
 */
const lite = (g: Glow, x: number, y: number, z: number, p: number, dt: number, kz = 8, kp = 14, down = false) => {
  g.z = down && z < g.z ? z : g.z + (z - g.z) * (1 - Math.exp(-kz * dt)); g.p += (p - g.p) * (1 - Math.exp(-kp * dt)); g.x = x; g.y = y;
  g.l.set(x, y, g.z, g.p);
};
const out = (g: Glow) => { g.l.off(); g.l.on([]); g.p = 0; pool.push(g); };   // (a pooled light holds on to no element of a page that may be gone)
/** Lights whose spark has left: each goes from where it was to (x1, y1) (eased in, `u²`) and dims to nothing over `dur` s after `delay` s, then back to the pool (gather.js:191 `retire`). */
type Fade = { g: Glow; x0: number; y0: number; x1: number; y1: number; delay: number; dur: number; p0: number; t: number };
const fading: Fade[] = [];
let fadeStop: (() => void) | null = null;
const fade = (dt: number) => {
  for (let i = fading.length - 1; i >= 0; i--) {
    const q = fading[i]; q.t += dt;
    const u = clamp((q.t - q.delay) / q.dur, 0, 1), e = u * u;
    q.g.l.set(q.x0 + (q.x1 - q.x0) * e, q.y0 + (q.y1 - q.y0) * e, q.g.z, q.p0 * (1 - u));
    if (u >= 1) { out(q.g); fading.splice(i, 1); }
  }
  if (fading.length) return true;
  fadeStop = null;
  return false;
};
const retire = (g: Glow, x1: number, y1: number, delay: number, dur: number) => {
  const M = window.Kiln?.motion;
  if (!M) { out(g); return; }   // (no motion library: it is simply out)
  fading.push({ g, x0: g.x, y0: g.y, x1, y1, delay, dur, p0: g.p, t: 0 });
  fadeStop ??= M.run(fade);
};
/** The card that holds `el` on the rail (35 % of a hit goes on to it), or none. */
const cardOf = (el: Element, x: PlayCtx) => (x.railEl && x.railEl !== el && x.railEl.contains(el) ? x.railEl : null);

export const juggleStyle: MakeStyle = (): PlayStyle => {
  let list: Spark[] = [], side = 1, trick: 'skip' | 'tower' | null = null, towerT = 0;
  /** The light of the spark `take` just gave up, until the shell asks for it (`light`). */
  let given: Glow | null = null;
  const M = () => window.Kiln?.motion;
  const spring = (b: Spark, response: number, damping: number) => { b.p = M()!.point({ x: b.x, y: b.y, tx: b.x, ty: b.y, response, damping }); b.p.x.velocity = b.vx || 0; b.p.y.velocity = b.vy || 0; };
  /** Where the rail's words end over its home (the shell's ceiling), from the roof it set a little under it. */
  const ceiling = (x: PlayCtx) => x.roof - MANNER[x.who].size / 2 - 2;
  /**
   * The hand on `sd` (-1 left, 1 right): the body's own when it has hands, else a place beside the point over its head. One pair, written again on each
   * call (asked every frame): read it at once.
   */
  const G: Pt = [0, 0];
  const grip = (sd: number, x: PlayCtx): Pt => {
    const p = x.palms ? x.palms[sd < 0 ? 0 : 1] : null;
    G[0] = p ? p[0] : x.h.x + sd * x.h.reach; G[1] = p ? p[1] : x.h.y;
    if (x.homed && G[1] < x.roof) G[1] = x.roof;   // at home, with the rail's words close over its head, it holds what it has no higher than they end
    return G;
  };

  function launch(b: Spark, x: PlayCtx) {
    const m = MANNER[x.who], h = x.h, high = b.high; b.high = false;
    const top = x.rail?.top ?? 0, room = h.y - top - 24; let H = high ? Math.max(70, Math.min(240, room)) * Math.min(1, m.toss) : (30 + 9 * list.length) * m.toss;
    if (x.homed) {   // at home it tosses low: under the rail's words, where the answers are about to be; with no room for a toss it holds what it has
      const under = b.y - ceiling(x) - m.size;
      if (under < 5) { b.wait = .3; return; }
      H = Math.min(H, under);
    }
    // up to H over the hand it leaves, then down to the other hand, which may be higher or lower (a body's hands go up and down in turn)
    const to = grip(-b.side, x), fall = Math.max(6, H + (to[1] - b.y)); b.vy = -Math.sqrt(2 * m.g * H); const T = -b.vy / m.g + Math.sqrt(2 * fall / m.g);
    b.vx = (to[0] - b.x) / T; b.state = 'air'; b.side = -b.side; b.watch = high;
    x.c.attend(b.el, high ? T * 1000 + 200 : 260);
  }
  const high = () => { const b = list.find((s) => s.state === 'hold') ?? list.find(free); if (b) b.high = true; };

  return {
    get busy() { return trick !== null; },
    get hands() { return list.some(inHand); },
    add(x) {
      if (list.length >= 3) return;
      const m = MANNER[x.who], h = x.h, e = sparkEl(m.shape, m.size, true);
      side = -side;
      list.push({ el: e, x: h.x, y: h.y, vx: 0, vy: 0, side, state: 'hold', wait: .05 + .16 * list.length, age: 0, high: false, watch: false, caught: false, p: null, leg: null, path: [], gl: HOTS[x.who] ? glow(x.chips(), HOTS[x.who]!) : null, lv: 0, down: false, met: false });
      e.animate({ opacity: [0, 1] }, { duration: 160 });
    },
    skip(x) {
      const b = list.filter(free).pop(), chips = x.chips().slice().reverse();
      if (!b || !chips.length) return;
      b.state = 'skip'; b.path = chips; b.leg = null; trick = 'skip'; x.c.attend(b.el, 2600);
      b.gl?.l.on([...chips]);   // the answers as they are now (a copy: the skip uses up its path): one drawn again since it came is lit as well as touched
    },
    high,
    tower() {
      if (list.filter(free).length < 2) { high(); return; }
      trick = 'tower'; towerT = 0;
      list.forEach((b, i) => { if (free(b)) { b.state = 'stack'; spring(b, .22 + .06 * i, .7); } });
    },
    frame(x, dt) {
      const c = x.c, m = MANNER[x.who], h = x.h, fly = x.fly, box = x.rail, floor = x.floor, lit = !!HOTS[x.who];
      if (trick === 'tower') {
        towerT += dt;
        if (towerT > 3) { trick = null; list.forEach((b, i) => { if (b.state === 'stack') { b.state = 'hold'; b.wait = .1 * i; } }); }
      }
      let k = 0;
      list.forEach((b, i) => {
        if (fly && (free(b) || b.state === 'stack' || b.state === 'trail')) {   // it is in the air, or in a hand: its sparks trail it
          if (b.state !== 'trail') { if (b.state === 'stack' && trick === 'tower') trick = null; b.state = 'trail'; spring(b, .16 + .07 * i, .85); }
          b.p!.to(h.x, h.y + 12); b.p!.step(dt); b.x = b.p!.x.value; b.y = b.p!.y.value;
        }
        else if (b.state === 'trail') { b.state = 'back'; b.caught = false; }
        else if (b.state === 'hold') { const g = grip(b.side, x); b.x = g[0]; b.y = g[1]; b.wait -= dt; if (b.wait <= 0) launch(b, x); }
        else if (b.state === 'air') {
          b.vy += m.g * dt; b.x += b.vx * dt; b.y += b.vy * dt;
          const g = grip(b.side, x);
          if (b.vy > 0 && b.y >= g[1]) { b.x = g[0]; b.y = g[1]; b.state = 'hold'; b.wait = .09 / m.pace; if (b.watch) x.nod(); }   // caught: it is in that hand
        } else if (b.state === 'stack') {   // balanced over its head: the higher, the more it sways, and more as it goes on
          const lean = Math.sin(towerT * 2.7 * m.pace) * (1 + towerT * 1.1) * m.sway;
          b.p!.to(h.x + lean * (k + 1), h.y + 4 - k * (m.size + 3)); b.p!.step(dt); b.x = b.p!.x.value; b.y = b.p!.y.value; k++;
          if (k === 1) c.attend(b.el, 300);
        } else if (b.state === 'skip') {   // from one earlier answer to the next, a low arc each
          if (!b.leg) {
            const chip = b.path.shift();
            if (!chip?.isConnected) { b.state = 'back'; b.vx = b.vy = 0; spring(b, .34, .85); b.caught = true; }
            else { const r = rectOf(chip), tx = r.left + r.width / 2, ty = r.top - 3, d = Math.hypot(tx - b.x, ty - b.y); b.leg = { x0: b.x, y0: b.y, x1: tx, y1: ty, u: 0, dur: (.15 + d / 1500) / m.pace, h: 12 + d * .16, chip }; }
          }
          if (b.leg) {
            const L = b.leg; L.u = Math.min(1, L.u + dt / L.dur);
            b.x = L.x0 + (L.x1 - L.x0) * L.u; b.y = L.y0 + (L.y1 - L.y0) * L.u - 4 * L.h * L.u * (1 - L.u);
            if (L.u >= 1) {
              const chip = L.chip; chip.setAttribute('data-touch', ''); setTimeout(() => chip.removeAttribute('data-touch'), 420);
              // Gather's glass touches it: the answer takes the velocity the spark had just before (the end of its arc: x even, y the parabola's slope), at
              // its middle, as a small part of the rail (contract-gather §5.3, mass .8)
              if (lit) { const r = rectOf(chip); hit(chip, r.left + r.width / 2, r.top + r.height / 2, (L.x1 - L.x0) / L.dur * Z, ((L.y1 - L.y0) + 4 * L.h) / L.dur * Z, .8, cardOf(chip, x)); }
              b.leg = null;
            }
          }
        } else if (b.state === 'loose') {   // batted: it falls, and bounces off the rail's edges and the composer
          b.vy += m.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.age += dt;
          if (box) {
            if (b.x < box.left + 6) { b.x = box.left + 6; b.vx = Math.abs(b.vx) * .6; } else if (b.x > box.right - 6) { b.x = box.right - 6; b.vx = -Math.abs(b.vx) * .6; }
            if (b.y < box.top + 6) { b.y = box.top + 6; b.vy = Math.abs(b.vy) * .5; }
          }
          if (b.y > floor) {
            const vx = b.vx, vy = b.vy;
            b.y = floor; b.vy = -Math.abs(b.vy) * .55; b.vx *= .8;
            // Gather's glass lands on the composer: it takes the velocity just before the bounce, 3 px in from its top edge (contract-gather §5.3, mass .7),
            // once as it comes down on it. A settling micro-bounce (60 px/s in the prototype's units) does not count.
            if (lit && x.floorEl && !b.down && vy * Z > 60) hit(x.floorEl, b.x, floor + 5 + 3, vx * Z, vy * Z, .7, cardOf(x.floorEl, x));
            b.down = true;
          } else if (b.y < floor - 2) b.down = false;
          if (b.age > .95) { b.state = 'back'; spring(b, .36, .8); b.caught = true; c.attend(b.el, 700); }
        }
        if (b.state === 'back') {   // pulled back to its hands
          if (!b.p) spring(b, .34, .85);
          const g = grip(b.side, x);
          b.p!.to(g[0], g[1]); b.p!.step(dt); b.x = b.p!.x.value; b.y = b.p!.y.value;
          if (Math.hypot(b.x - g[0], b.y - g[1]) < 5) { b.state = 'hold'; b.wait = .12; if (trick === 'skip') trick = null; if (b.caught) { b.caught = false; x.nod(); } }
        }
        b.el.style.transform = `translate3d(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px,0)`;
        if (b.gl) {   // its light: far and dim in the air, a tight pool as it skims an answer (contract-gather §5.2; gather.js:602-613)
          b.lv = Math.min(1, b.lv + dt / .16);
          const L = b.leg, z = b.state === 'skip' ? (L ? clamp(12 + Math.hypot(L.x1 - b.x, L.y1 - b.y) * .5, 12, 70) : 16)
            : b.state === 'loose' ? clamp(12 + Math.max(0, floor - b.y) * .5, 12, 78)
            : b.state === 'air' ? 54 + 24 * clamp((h.y - b.y) / 140, 0, 1)
            : 60;
          b.met = b.state === 'skip' && (b.met || z >= b.gl.z);
          lite(b.gl, b.x, b.y, z, lit ? JUG * b.lv : 0, dt, 9, 14, b.met);
        }
      });
    },
    bat(x, e) {
      list.forEach((b) => {
        if (b.state === 'hold' || b.state === 'trail') return;
        const dx = b.x - e.clientX, dy = b.y - e.clientY, d = Math.hypot(dx, dy);
        if (d >= 30) return;
        const hitIt = (s: Spark, kx: number, ky: number) => { const q = 460 / Math.max(10, d); s.state = 'loose'; s.age = 0; s.leg = null; s.vx = dx * q * kx + e.movementX * 16; s.vy = dy * q - 300 * ky + e.movementY * 16; };
        if (b.state === 'stack') { list.forEach((s, i) => { if (s.state === 'stack') hitIt(s, .6 + .5 * i, .5 + .4 * i); }); trick = null; }   // one touched: the tower topples
        else { if (b.state === 'skip') trick = null; hitIt(b, 1, 1); }
        x.c.attend(b.el, 900);
      });
    },
    take() {
      given?.l.off(); given = null;   // a light given up before and never asked for (the shell asks at once): out, so the touch loop can stop
      const b = list.pop();
      if (!b) return null;
      if (b.state === 'skip' && trick === 'skip') trick = null;
      b.el.remove();
      given = b.gl;   // its light goes with it to the throw, which moves it, recolours it and puts it out (gather.js:671; contract-gather §5.2)
      return [b.x, b.y];
    },
    /** The light of the spark `take` just gave up: the throw's from now on, so it never comes back to the pool, and nothing here moves it again. */
    light() { const g = given; given = null; return g?.l ?? null; },
    home() {
      trick = null;
      for (const b of list) if (b.state === 'stack' || b.state === 'skip') { b.state = 'back'; b.leg = null; b.caught = false; b.vx = b.vy = 0; b.p = null; }   // a tower or a skip under way ends: they come back to its hands
    },
    end(x, glad) {
      const long = glad && x.t > 12 && list.length > 0, m = MANNER[x.who], h = x.h, into: Pt = [h.x, h.y + 30];   // inside it, under the top of its head
      trick = null;
      list.forEach((b, i) => {
        const e = b.el;
        e.animate([
          { transform: `translate3d(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px,0)`, opacity: 1 },
          { transform: `translate3d(${into[0].toFixed(1)}px,${into[1].toFixed(1)}px,0) scale(.4)`, opacity: 0 },
        ], { duration: 200, delay: i * 30, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' }).onfinish = () => e.remove();
        if (b.gl) retire(b.gl, into[0], into[1], i * .03, .2);   // its light goes into it with it (contract-gather §4.4)
      });
      if (long) {
        for (let i = 0; i < 9; i++) {   // off the top of its head, outward and low: it stays in the air the character has under the question
          const a = Math.PI * (i + .5) / 9, R = 30 + (i % 3) * 11, x0 = h.x, y0 = h.y + 6, lift = Math.max(0, Math.min(9, y0 - ceiling(x) - m.size)), bit = sparkEl(m.shape, i % 2 ? m.size - 4 : m.size - 3, false);
          bit.style.opacity = '0';
          bit.animate([
            { transform: `translate3d(${x0.toFixed(1)}px,${y0.toFixed(1)}px,0)`, opacity: 1, offset: 0 },
            { transform: `translate3d(${(x0 + Math.cos(a) * R * .7).toFixed(1)}px,${(y0 - Math.sin(a) * lift).toFixed(1)}px,0)`, opacity: 1, offset: .4, easing: 'cubic-bezier(.23, 1, .32, 1)' },
            { transform: `translate3d(${(x0 + Math.cos(a) * R).toFixed(1)}px,${(y0 + 16).toFixed(1)}px,0)`, opacity: 0, offset: 1 },
          ], { duration: 620, delay: 200, easing: 'cubic-bezier(.33, 0, .67, 1)', fill: 'forwards' }).onfinish = () => bit.remove();
        }
        void x.c.react('delight');
      }
      list = [];
      given?.l.off(); given = null;
      return long;
    },
    dispose() { for (const b of list) if (b.gl) out(b.gl); list = []; given?.l.off(); given = null; },
  };
};
