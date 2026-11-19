/**
 * What the page's character does while Studio thinks (prototype, 2026-11-20: studio/design/screens/interview-v3.html is the approved-in-spirit mockup).
 * It plays with what it was given: the answer first, then a spark for each thought (three at most). They are what it throws at the pieces when Studio starts
 * writing, so nothing here claims progress: it says "thinking", and it has as many sparks as Studio has had thoughts.
 *
 * It leaves the composer for the stage as soon as it has the answer, and the longer the wait, the bigger the play, each in turn and then round again:
 *   skip    a spark skips across the earlier answers, and each lights as it is touched (Studio reads them all again, every turn)
 *   high    one thrown high, watched, caught with a nod
 *   tower   the sparks stacked over its head and balanced, swaying more and more
 *   trip    it leaves the rail: over to the piece the question is about, a look, and back
 * Whenever it is in the air (a trip, or in the person's hand) its sparks trail it. The person can play too: a spark near the pointer is batted away (a tower
 * topples), falls, bounces off the rail's edges and the composer, and is pulled back; the character nods as it catches it. A long wait ends with the sparks let off.
 *
 * Every character plays, each in its own manner (`MANNER`: how heavy its sparks are, how high and how fast it throws, how much a tower sways, and their shape).
 * The sparks are the page's own, drawn over everything like workspace/ember.ts's: no body's code knows of them. Their colour is the room's heat (the palette).
 * Transform and opacity only. Under reduced motion there is none of this: the character's mood says it.
 */
import type { CinderApi } from '@/hooks/use-cinder';
import type { Character } from '@/lib/studio/character';

type Pt = [number, number];
type Shape = 'pixel' | 'drop' | 'shard' | 'dab';
/** `g`: how hard its sparks fall (px/s²). `toss`: how high it throws, of the usual. `pace`: how soon the next trick comes, of the usual. `sway`: how much a tower leans. */
export const MANNER: Record<Character, { g: number; toss: number; pace: number; sway: number; shape: Shape; size: number }> = {
  cinder: { g: 1700, toss: 1, pace: 1, sway: 1, shape: 'pixel', size: 8 },        // a coal: quick, square sparks
  gather: { g: 1450, toss: 1.2, pace: 1, sway: 1.25, shape: 'drop', size: 11 },    // molten glass: round drops, thrown high, a little slow to fall
  clinker: { g: 2400, toss: .78, pace: .82, sway: .55, shape: 'shard', size: 11 }, // cleaved coal: heavy shards, low and unhurried, a steady tower
  bisque: { g: 1050, toss: 1.05, pace: .72, sway: 1.7, shape: 'dab', size: 12 },   // glazed clay: soft dabs that float, slow, and a tower that sways
};

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const mid = (el: Element): Pt => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

function sparkEl(shape: Shape, d: number, head: boolean): HTMLElement {
  const e = document.createElement('i');
  e.className = head ? 's-spark s-spark--head' : 's-spark'; e.setAttribute('aria-hidden', 'true'); e.dataset.shape = shape; e.style.setProperty('--d', `${d}px`);
  document.body.append(e);
  return e;
}

/**
 * A spark from `from` to where `to()` is now (asked every frame: the page may scroll under it). It leaves up and away and is pulled in by a spring, so it arcs;
 * three fainter ones trail it. `landed` runs as it touches. Under reduced motion, or with no motion library, nothing is thrown and `landed` runs at once.
 */
export function throwSpark(from: Pt, to: () => Pt, landed: () => void, who: Character): void {
  const M = window.Kiln?.motion, m = MANNER[who];
  if (!M || reduced()) { landed(); return; }
  const t0 = to(), bits = [m.size + 1, m.size - 2, m.size - 3, m.size - 4].map((d, i) => sparkEl(m.shape, d, i === 0));
  const head = M.point({ x: from[0], y: from[1], tx: t0[0], ty: t0[1], damping: 1, response: .42 });
  head.x.push(Math.sign(from[0] - t0[0] || 1) * 120); head.y.push(-760);
  const tails = [.5, .62, .76].map((response) => M.point({ x: from[0], y: from[1], tx: from[0], ty: from[1], damping: 1, response }));
  const burst = M.spring({ value: 0, target: 0, response: .22, damping: 1 });
  const put = (e: HTMLElement, x: number, y: number, k: number, o: number) => { e.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${k.toFixed(3)})`; e.style.opacity = String(o); };
  const off = () => bits.forEach((e) => e.remove());
  let t = 0, hit = false;
  M.run((dt) => {
    t += dt;
    if (!hit) { const p = to(); head.to(p[0], p[1]); head.step(dt); if (t > .12 && Math.hypot(p[0] - head.x.value, p[1] - head.y.value) < 7) { hit = true; burst.to(1); landed(); } }
    else burst.step(dt);
    const b = burst.value, hx = head.x.value, hy = head.y.value;
    tails.forEach((p, i) => { p.to(hx, hy); p.step(dt); put(bits[i + 1], p.x.value, p.y.value, 1 - .25 * b, (.55 - .17 * i) * (1 - b)); });
    put(bits[0], hx, hy, 1 + 1.8 * b, 1 - b);
    if (hit && burst.settled()) { off(); return false; }
    if (t > 1.8) { if (!hit) landed(); off(); return false; }
  });
}

type Spark = {
  el: HTMLElement; x: number; y: number; vx: number; vy: number; side: number; wait: number; age: number; high: boolean; watch: boolean; caught: boolean;
  state: 'hold' | 'air' | 'stack' | 'skip' | 'loose' | 'back' | 'trail';
  p: KilnPoint | null; path: Element[]; leg: { x0: number; y0: number; x1: number; y1: number; u: number; dur: number; h: number; chip: Element } | null;
};

export interface PlayDeps {
  /** The page's character right now (it may change body mid-wait), or none yet. */
  cinder(): CinderApi | null;
  who(): Character;
  /** The rail a batted spark stays inside, and the composer it bounces off. */
  rail(): Element | null;
  floor(): Element | null;
  /** The earlier answers, oldest first: what a skip touches. */
  chips(): Element[];
}

export function createPlay(deps: PlayDeps) {
  let list: Spark[] = [], stop: (() => void) | null = null, t = 0, nodAt = 0, side = 1, trick: 'skip' | 'tower' | 'trip' | null = null, towerT = 0, rg = 0;
  let about: () => Element | null = () => null, shelf: Element | null = null, steps: [number, () => void][] = [], step = 0, rx = 0, ry = 0;
  const M = () => window.Kiln?.motion;
  const man = () => MANNER[deps.who()];
  /** Where its hands are: just over its head, a little to each side. The body's own box says how tall and wide it is, whichever body it is in. */
  const hands = (): { x: number; y: number; reach: number } => {
    const c = deps.cinder(), s = c?.state() ?? { x: 0, y: 0 };
    const box = document.querySelector<HTMLElement>(document.querySelector('.k-creature-layer:not([hidden])') ? '.k-creature__hit' : '.k-cinder-live__hit')?.getBoundingClientRect();   // the body on the page now
    return box && box.width > 4 ? { x: box.left + box.width / 2, y: box.top - 8, reach: Math.max(10, box.width * .24) } : { x: s.x, y: s.y - 44, reach: 10 };
  };
  const nod = () => { if (t - nodAt > .9) { nodAt = t; void deps.cinder()?.react('nod'); } };
  const free = (b: Spark) => b.state === 'hold' || b.state === 'air';
  const spring = (b: Spark, response: number, damping: number) => { b.p = M()!.point({ x: b.x, y: b.y, tx: b.x, ty: b.y, response, damping }); b.p.x.velocity = b.vx || 0; b.p.y.velocity = b.vy || 0; };

  function launch(b: Spark, h: { x: number; y: number; reach: number }) {
    const m = man(), high = b.high; b.high = false;
    const top = deps.rail()?.getBoundingClientRect().top ?? 0, room = h.y - top - 24, H = high ? Math.max(70, Math.min(240, room)) * Math.min(1, m.toss) : (30 + 9 * list.length) * m.toss;
    const x1 = h.x - b.side * h.reach; b.vy = -Math.sqrt(2 * m.g * H); const T = 2 * -b.vy / m.g; b.vx = (x1 - b.x) / T; b.state = 'air'; b.side = -b.side; b.watch = high;
    deps.cinder()?.attend(b.el, high ? T * 1000 + 200 : 260);
  }
  const high = () => { const b = list.find((x) => x.state === 'hold') ?? list.find(free); if (b) b.high = true; };
  const skip = () => {
    const b = list.filter(free).pop(), chips = deps.chips().slice().reverse();
    if (!b || !chips.length) return;
    b.state = 'skip'; b.path = chips; b.leg = null; trick = 'skip'; deps.cinder()?.attend(b.el, 2600);
  };
  const tower = () => {
    if (list.filter(free).length < 2) { high(); return; }
    trick = 'tower'; towerT = 0;
    list.forEach((b, i) => { if (free(b)) { b.state = 'stack'; spring(b, .22 + .06 * i, .7); } });
  };
  const trip = () => {
    const c = deps.cinder(), to = about(), g = ++rg;
    if (!c || !to?.isConnected || (c.stands && !c.stands(to))) return;   // a body that could not show itself standing there does not go
    trick = 'trip';
    void c.work(to, { mood: 'working' }).then(async () => {
      if (g !== rg) return;
      c.attend(to, 1600);
      await new Promise((r) => setTimeout(r, 2200));
      if (g === rg) await (shelf?.isConnected ? c.work(shelf, { mood: 'working' }) : c.home());   // and back: to the slot, or home when it has none
    }).then(() => { if (g === rg) trick = null; });
  };

  function frame(dt: number) {
    t += dt;
    const c = deps.cinder(), m = man();
    if (!c) return true;
    const s = c.state(), h = hands(), box = deps.rail()?.getBoundingClientRect(), floor = (deps.floor()?.getBoundingClientRect().top ?? innerHeight) - 5;
    if (s.mode === 'rest') { rx = s.x; ry = s.y; }
    const fly = s.mode !== 'rest' && Math.hypot(s.x - rx, s.y - ry) > 14;   // a trip, or a hand: not a nod where it stands
    if (!trick && !fly && step < steps.length && t > steps[step][0]) steps[step++][1]();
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
      else if (b.state === 'hold') { b.x = h.x + b.side * h.reach; b.y = h.y; b.wait -= dt; if (b.wait <= 0) launch(b, h); }
      else if (b.state === 'air') {
        b.vy += m.g * dt; b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.vy > 0 && b.y >= h.y) { b.y = h.y; b.state = 'hold'; b.wait = .09 / m.pace; if (b.watch) nod(); }
      } else if (b.state === 'stack') {   // balanced over its head: the higher, the more it sways, and more as it goes on
        const lean = Math.sin(towerT * 2.7 * m.pace) * (1 + towerT * 1.1) * m.sway;
        b.p!.to(h.x + lean * (k + 1), h.y + 4 - k * (m.size + 3)); b.p!.step(dt); b.x = b.p!.x.value; b.y = b.p!.y.value; k++;
        if (k === 1) c.attend(b.el, 300);
      } else if (b.state === 'skip') {   // from one earlier answer to the next, a low arc each
        if (!b.leg) {
          const chip = b.path.shift();
          if (!chip?.isConnected) { b.state = 'back'; b.vx = b.vy = 0; spring(b, .34, .85); b.caught = true; }
          else { const r = chip.getBoundingClientRect(), tx = r.left + r.width / 2, ty = r.top - 3, d = Math.hypot(tx - b.x, ty - b.y); b.leg = { x0: b.x, y0: b.y, x1: tx, y1: ty, u: 0, dur: (.15 + d / 1500) / m.pace, h: 12 + d * .16, chip }; }
        }
        if (b.leg) {
          const L = b.leg; L.u = Math.min(1, L.u + dt / L.dur);
          b.x = L.x0 + (L.x1 - L.x0) * L.u; b.y = L.y0 + (L.y1 - L.y0) * L.u - 4 * L.h * L.u * (1 - L.u);
          if (L.u >= 1) { const chip = L.chip; chip.setAttribute('data-touch', ''); setTimeout(() => chip.removeAttribute('data-touch'), 420); b.leg = null; }
        }
      } else if (b.state === 'loose') {   // batted: it falls, and bounces off the rail's edges and the composer
        b.vy += m.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.age += dt;
        if (box) {
          if (b.x < box.left + 6) { b.x = box.left + 6; b.vx = Math.abs(b.vx) * .6; } else if (b.x > box.right - 6) { b.x = box.right - 6; b.vx = -Math.abs(b.vx) * .6; }
          if (b.y < box.top + 6) { b.y = box.top + 6; b.vy = Math.abs(b.vy) * .5; }
        }
        if (b.y > floor) { b.y = floor; b.vy = -Math.abs(b.vy) * .55; b.vx *= .8; }
        if (b.age > .95) { b.state = 'back'; spring(b, .36, .8); b.caught = true; c.attend(b.el, 700); }
      }
      if (b.state === 'back') {   // pulled back to its hands
        if (!b.p) spring(b, .34, .85);
        b.p!.to(h.x + b.side * h.reach, h.y); b.p!.step(dt); b.x = b.p!.x.value; b.y = b.p!.y.value;
        if (Math.hypot(b.x - h.x - b.side * h.reach, b.y - h.y) < 5) { b.state = 'hold'; b.wait = .12; if (trick === 'skip') trick = null; if (b.caught) { b.caught = false; nod(); } }
      }
      b.el.style.transform = `translate3d(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px,0)`;
    });
    return true;
  }

  const bat = (e: PointerEvent) => {
    if (!stop) return;
    list.forEach((b) => {
      if (b.state === 'hold' || b.state === 'trail') return;
      const dx = b.x - e.clientX, dy = b.y - e.clientY, d = Math.hypot(dx, dy);
      if (d >= 30) return;
      const hit = (x: Spark, kx: number, ky: number) => { const q = 460 / Math.max(10, d); x.state = 'loose'; x.age = 0; x.leg = null; x.vx = dx * q * kx + e.movementX * 16; x.vy = dy * q - 300 * ky + e.movementY * 16; };
      if (b.state === 'stack') { list.forEach((x, i) => { if (x.state === 'stack') hit(x, .6 + .5 * i, .5 + .4 * i); }); trick = null; }   // one touched: the tower topples
      else { if (b.state === 'skip') trick = null; hit(b, 1, 1); }
      deps.cinder()?.attend(b.el, 900);
    });
  };
  document.addEventListener('pointermove', bat);

  const api = {
    /** A wait begins. `piece`: what the question was about (where a trip goes), or how to find it when the trip is due (a map is drawn again, a pane folds). */
    start(piece: Element | null | (() => Element | null)) {
      api.end(false);
      const m = M();
      if (!m || reduced()) return;
      about = typeof piece === 'function' ? piece : () => piece; shelf = null; t = 0; nodAt = 0; trick = null; step = 0; ++rg;
      const pace = man().pace;
      steps = [[2.6 / pace, skip], [5 / pace, high], [7.2 / pace, tower], [10.4 / pace, trip]];
      for (let at = 16 / pace, n = 0; at < 95; at += 3.6 / pace, n++) steps.push([at, [high, skip, tower, n % 8 === 7 ? trip : high][n % 4]]);
      stop = m.run(frame);
    },
    /** It leaves the composer for the stage: `el` is what it stands on while Studio thinks (if it can show itself standing there). */
    shelf(el: Element) { shelf = el; const c = deps.cinder(); if (stop && c && (!c.stands || c.stands(el))) void c.work(el, { mood: 'working' }); },
    /** One more in the air: the answer, or a thought. */
    add() {
      if (!stop || list.length >= 3) return;
      const m = man(), h = hands(), e = sparkEl(m.shape, m.size, true);
      side = -side;
      list.push({ el: e, x: h.x, y: h.y, vx: 0, vy: 0, side, state: 'hold', wait: .05 + .16 * list.length, age: 0, high: false, watch: false, caught: false, p: null, leg: null, path: [] });
      e.animate({ opacity: [0, 1] }, { duration: 160 });
    },
    /** One leaves to be thrown at a piece: where it is now. With none (or under reduced motion), where its hands are. */
    take(): Pt {
      const b = list.pop();
      if (!b) { const h = hands(); return [h.x, h.y + 20]; }
      if (b.state === 'skip' && trick === 'skip') trick = null;
      b.el.remove();
      return [b.x, b.y];
    },
    /** The writing is done: it goes back to the composer, where the next question will be. */
    home() { ++rg; if (trick === 'trip') trick = null; void deps.cinder()?.home(); },
    /** The wait is over. `glad`: a long one ends with the sparks let off. Says whether it did. */
    end(glad: boolean): boolean {
      const long = glad && t > 12 && list.length > 0, m = man(); ++rg; trick = null;
      stop?.(); stop = null;
      list.forEach((b) => {
        const e = b.el;
        if (!long) { e.animate({ opacity: [1, 0] }, { duration: 180, fill: 'forwards' }).onfinish = () => e.remove(); return; }
        e.remove();
        for (let i = 0; i < 9; i++) {   // let off: up, then a ring of sparks that fall
          const a = i / 9 * Math.PI * 2, R = 46 + (i % 3) * 14, up = 96, bit = sparkEl(m.shape, i % 2 ? m.size - 4 : m.size - 3, false);
          bit.animate([
            { transform: `translate3d(${b.x}px,${b.y}px,0)`, opacity: 1, offset: 0 },
            { transform: `translate3d(${b.x}px,${b.y - up}px,0)`, opacity: 1, offset: .32, easing: 'cubic-bezier(.23,1,.32,1)' },
            { transform: `translate3d(${(b.x + Math.cos(a) * R).toFixed(1)}px,${(b.y - up + Math.sin(a) * R + 26).toFixed(1)}px,0)`, opacity: 0, offset: 1 },
          ], { duration: 900, easing: 'cubic-bezier(.33,0,.67,1)', fill: 'forwards' }).onfinish = () => bit.remove();
        }
      });
      if (long) void deps.cinder()?.react('delight');
      list = [];
      return long;
    },
    /** The page is leaving. */
    dispose() { api.end(false); document.removeEventListener('pointermove', bat); },
  };
  return api;
}
export type Play = ReturnType<typeof createPlay>;
export { mid as midOf };
