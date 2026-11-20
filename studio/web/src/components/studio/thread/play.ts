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
 * topples), falls, bounces off the rail's edges and the composer, and is pulled back; the character nods as it catches it.
 * A body with hands juggles with them: it is asked to raise them (`juggle`) and says where they are, so a spark leaves from a hand and lands in one. A body
 * with none (Cinder) tosses from just over its head.
 * Once Studio starts the next question it goes home and plays low: no trick takes a spark away from it, and a toss stays in the air it has under the rail's
 * words, because the question's answers are about to be drawn just above. When the question arrives it pockets what it still has (each spark goes into it and
 * is gone), so nothing is left over the answers that have just come; a long wait then ends gladly, with a low ring of sparks off the top of its head.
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
  /** Studio has started the next question: it is at home, or going there, and does not leave again this wait. */
  let homed = false;
  /** How long it has stood somewhere that is not the slot (the person put it down there), in seconds. */
  let strayed = 0;
  const M = () => window.Kiln?.motion;
  const man = () => MANNER[deps.who()];
  /** Just over its head, and how far to each side a body with no hands tosses. The body's own box says how tall and wide it is, whichever body it is in. */
  const hands = (): { x: number; y: number; reach: number } => {
    const c = deps.cinder(), s = c?.state() ?? { x: 0, y: 0 };
    const box = document.querySelector<HTMLElement>(document.querySelector('.k-creature-layer:not([hidden])') ? '.k-creature__hit' : '.k-cinder-live__hit')?.getBoundingClientRect();   // the body on the page now
    return box && box.width > 4 ? { x: box.left + box.width / 2, y: box.top - 8, reach: Math.max(10, box.width * .24) } : { x: s.x, y: s.y - 44, reach: 10 };
  };
  /** The two hands of a body that has them, as it last said (left, right; viewport px), while it juggles; null for a body with none, or when it cannot say. */
  let palms: [Pt, Pt] | null = null;
  /** The hand on `sd` (-1 left, 1 right): the body's own when it has hands, else a place beside the point over its head. */
  const grip = (sd: number, h: { x: number; y: number; reach: number }): Pt => {
    const g: Pt = palms ? palms[sd < 0 ? 0 : 1] : [h.x + sd * h.reach, h.y];
    return homed && g[1] < roof ? [g[0], roof] : g;   // at home, with the rail's words close over its head, it holds what it has no higher than they end
  };
  /** At home: the highest a held spark's middle may be, so all of it is under where the rail's words end (read once a frame). */
  let roof = -Infinity;
  /**
   * Where the rail's words end over its home: the next question's answers will reach down to here. The lowest edge of anything the rail draws: what it holds
   * only for assistive technology (`.k-sr`) or does not draw at all has no place in it, wherever it sits in the rail.
   */
  const ceiling = () => {
    let low = -Infinity;
    for (const el of deps.rail()?.children ?? []) {
      if (el.matches('.k-sr, [hidden]')) continue;
      const r = el.getBoundingClientRect();
      if (r.height > 2 && r.width > 2) low = Math.max(low, r.bottom);
    }
    return low;
  };
  const nod = () => { if (t - nodAt > .9) { nodAt = t; void deps.cinder()?.react('nod'); } };
  const free = (b: Spark) => b.state === 'hold' || b.state === 'air';
  const spring = (b: Spark, response: number, damping: number) => { b.p = M()!.point({ x: b.x, y: b.y, tx: b.x, ty: b.y, response, damping }); b.p.x.velocity = b.vx || 0; b.p.y.velocity = b.vy || 0; };

  function launch(b: Spark, h: { x: number; y: number; reach: number }) {
    const m = man(), high = b.high; b.high = false;
    const top = deps.rail()?.getBoundingClientRect().top ?? 0, room = h.y - top - 24; let H = high ? Math.max(70, Math.min(240, room)) * Math.min(1, m.toss) : (30 + 9 * list.length) * m.toss;
    if (homed) {   // at home it tosses low: under the rail's words, where the answers are about to be; with no room for a toss it holds what it has
      const under = b.y - ceiling() - m.size;
      if (under < 5) { b.wait = .3; return; }
      H = Math.min(H, under);
    }
    // up to H over the hand it leaves, then down to the other hand, which may be higher or lower (a body's hands go up and down in turn)
    const to = grip(-b.side, h), fall = Math.max(6, H + (to[1] - b.y)); b.vy = -Math.sqrt(2 * m.g * H); const T = -b.vy / m.g + Math.sqrt(2 * fall / m.g);
    b.vx = (to[0] - b.x) / T; b.state = 'air'; b.side = -b.side; b.watch = high;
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
      if (g === rg) await (shelf?.isConnected && !homed ? c.work(shelf, { mood: 'working' }) : c.home());   // and back: to the slot, or home when it has none
    }).then(() => { if (g === rg) trick = null; });
  };

  function frame(dt: number) {
    t += dt;
    const c = deps.cinder(), m = man();
    if (!c) return true;
    const s = c.state(), h = hands(), box = deps.rail()?.getBoundingClientRect(), floor = (deps.floor()?.getBoundingClientRect().top ?? innerHeight) - 5;
    if (s.mode === 'rest') { rx = s.x; ry = s.y; }
    const fly = s.mode !== 'rest' && Math.hypot(s.x - rx, s.y - ry) > 14;   // a trip, or a hand: not a nod where it stands
    roof = homed ? ceiling() + m.size / 2 + 2 : -Infinity;
    // a body with hands raises them while it has something in them or coming to them, and says where they are
    palms = c.juggle ? c.juggle(!fly && list.some((b) => free(b) || b.state === 'stack' || b.state === 'back')) : null;
    if (!trick && !fly && step < steps.length && t > steps[step][0]) { const next = steps[step++][1]; (homed ? high : next)(); }   // at home every trick is a toss in place
    // the person put it down somewhere else: after a moment it goes back to the slot (unless it is on a trip, has gone home, or could not stand there)
    strayed = !fly && !trick && !homed && shelf?.isConnected && s.perch !== shelf && (!c.stands || c.stands(shelf)) ? strayed + dt : 0;
    if (strayed > .9) { strayed = 0; void c.work(shelf!, { mood: 'working' }); }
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
      else if (b.state === 'hold') { [b.x, b.y] = grip(b.side, h); b.wait -= dt; if (b.wait <= 0) launch(b, h); }
      else if (b.state === 'air') {
        b.vy += m.g * dt; b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.vy > 0 && b.y >= grip(b.side, h)[1]) { [b.x, b.y] = grip(b.side, h); b.state = 'hold'; b.wait = .09 / m.pace; if (b.watch) nod(); }   // caught: it is in that hand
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
        const g = grip(b.side, h);
        b.p!.to(g[0], g[1]); b.p!.step(dt); b.x = b.p!.x.value; b.y = b.p!.y.value;
        if (Math.hypot(b.x - g[0], b.y - g[1]) < 5) { b.state = 'hold'; b.wait = .12; if (trick === 'skip') trick = null; if (b.caught) { b.caught = false; nod(); } }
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
      about = typeof piece === 'function' ? piece : () => piece; shelf = null; t = 0; nodAt = 0; trick = null; step = 0; homed = false; strayed = 0; roof = -Infinity; ++rg;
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
    home() {
      ++rg; homed = true; trick = null;
      for (const b of list) if (b.state === 'stack' || b.state === 'skip') { b.state = 'back'; b.leg = null; b.caught = false; b.vx = b.vy = 0; b.p = null; }   // a tower or a skip under way ends: they come back to its hands
      void deps.cinder()?.home();
    },
    /** The wait is over: it pockets what it still has. `glad`: a long one then ends with a low ring of sparks. Says whether it did. */
    end(glad: boolean): boolean {
      const long = glad && t > 12 && list.length > 0, m = man(), c = deps.cinder(); ++rg; trick = null;
      stop?.(); stop = null;
      c?.juggle?.(false); palms = null;
      const h = hands(), into: Pt = [h.x, h.y + 30];   // inside it, under the top of its head
      list.forEach((b, i) => {
        const e = b.el;
        e.animate([
          { transform: `translate3d(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px,0)`, opacity: 1 },
          { transform: `translate3d(${into[0].toFixed(1)}px,${into[1].toFixed(1)}px,0) scale(.4)`, opacity: 0 },
        ], { duration: 200, delay: i * 30, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' }).onfinish = () => e.remove();
      });
      if (long) {
        for (let i = 0; i < 9; i++) {   // off the top of its head, outward and low: it stays in the air the character has under the question
          const a = Math.PI * (i + .5) / 9, R = 30 + (i % 3) * 11, x0 = h.x, y0 = h.y + 6, lift = Math.max(0, Math.min(9, y0 - ceiling() - m.size)), bit = sparkEl(m.shape, i % 2 ? m.size - 4 : m.size - 3, false);
          bit.style.opacity = '0';
          bit.animate([
            { transform: `translate3d(${x0.toFixed(1)}px,${y0.toFixed(1)}px,0)`, opacity: 1, offset: 0 },
            { transform: `translate3d(${(x0 + Math.cos(a) * R * .7).toFixed(1)}px,${(y0 - Math.sin(a) * lift).toFixed(1)}px,0)`, opacity: 1, offset: .4, easing: 'cubic-bezier(.23, 1, .32, 1)' },
            { transform: `translate3d(${(x0 + Math.cos(a) * R).toFixed(1)}px,${(y0 + 16).toFixed(1)}px,0)`, opacity: 0, offset: 1 },
          ], { duration: 620, delay: 200, easing: 'cubic-bezier(.33, 0, .67, 1)', fill: 'forwards' }).onfinish = () => bit.remove();
        }
        void c?.react('delight');
      }
      list = [];
      return long;
    },
    /** The page is leaving: what it had goes, and it is not left standing on a slot or a piece that is going with the page. */
    dispose() { const playing = !!stop; api.end(false); if (playing) void deps.cinder()?.home(); document.removeEventListener('pointermove', bat); },
  };
  return api;
}
export type Play = ReturnType<typeof createPlay>;
export { mid as midOf };
