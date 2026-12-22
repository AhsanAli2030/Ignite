/**
 * One throw for everything a character throws at the page (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.4 to §4.6): a spark at a piece
 * Studio writes, the answer to the character (`catch`), the ember at a note's pin. The page's own, drawn over everything; no body's code knows of it: it talks
 * to the body only through the character's calls (`cue`, `attend`, `reach`, `mouth`, `at`). play.ts `throwSpark` and workspace/ember.ts `throwEmber` are
 * wrappers on it.
 *
 * Each character throws its own way:
 *   Cinder   today's two throws, unchanged: a spark (and the catch) pulled onto its target by a spring, and the ember; each bursts and is gone in .2 s.
 *   Gather   a drop of glass under true gravity (contract-gather §4.1). It lands as a bead that spreads, settles, cools from hot to the glass's blue and is
 *            gone by 2.35 s (§4.3). Its ember comes after a wind-up (§4.2) and sheds three bits where it lands.
 *   Bisque   a straight shot (contract-bisque §4.1): the thought goes to its hand, a beat, a draw back, then fast and nearly straight, with a recoil. A
 *            lock-on bracket and a ring mark the spot and fade over 2.3 s, and the thought stays there as a bead (§4.2). Its ember pops out of its hatch
 *            and is caught first (§4.3). Its shots go one at a time, from one hand.
 * The catch is today's spring for every character (design §4.4: a spring only where today's code has one).
 *
 * What lands follows its target while it lingers: `to()` is read every frame, a flight solved once follows a target that moves (contract-gather D10), and a
 * target that goes fades it out over .3 s where it last was (D8). Landings are drawn with class `s-land` (fling.css), flights with `.s-spark` (play.css)
 * and `.s-ember` (workspace/pointing.css). Each glowing thing has one light (lib/studio/touch.ts). What lands on a piece hits it; the ember on an app's pin
 * never does (design §4.6). Under reduced motion nothing is thrown: `landed` runs at once.
 */
import { cinderNow, type CinderApi } from '@/hooks/use-cinder';
import type { Character } from '@/lib/studio/character';
import { HEAT } from '@/lib/studio/heat';
import { hit as strike, light, type Light } from '@/lib/studio/touch';
import type { Pt } from './play-style';
import { MANNER, sparkEl } from './sparks';
import { reducedMotion } from '@/lib/reduced-motion';

export interface Fling {
  /** What is thrown: a spark at a piece, the answer to the character, or the ember at a note's pin. */
  kind: 'spark' | 'ember' | 'catch';
  from: Pt;
  /** Where it goes, asked every frame (the page may scroll under it); null: the target is gone. */
  to: () => Pt | null;
  /** The element it lands on, which it lights and hits. */
  target?: Element | null;
  /** Elements it lights and does not hit (the ember: the app's frame). */
  lit?: readonly Element[];
  /** Runs as it lands (or at once when nothing is thrown). */
  landed: () => void;
  /** A light already lit for what is thrown (a juggled spark's, a Bisque thought's): the throw adopts it instead of making its own, and turns it off at the end. */
  light?: Light | null;
}

const reduced = () => reducedMotion();
const put = (e: HTMLElement | SVGElement, x: number, y: number, k: number, o: number) => { e.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${k.toFixed(3)})`; e.style.opacity = String(o); };
/** `to()`, or where it last was when the target is gone (`fallback` before it was ever anywhere). */
const lasting = (to: () => Pt | null, fallback: () => Pt) => { let last: Pt | null = null; return (): Pt => (last = to() ?? last ?? fallback()); };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** 0 to 1 as `x` goes from `a` to `b`, eased in and out (the prototypes' `smooth`). */
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** One frame of an ease toward `t` at `k` per second. */
const ease = (v: number, t: number, k: number, dt: number) => v + (t - v) * (1 - Math.exp(-k * dt));
/**
 * The light a throw uses: the one it was handed (it moves on from where it was, now lighting `on`, in the throw's colour), else a new one. `off` turns it
 * off once, whichever path ends the throw: a handed light is the throw's to end, exactly once.
 */
function adopt(f: Fling, color: string, on: readonly Element[]): Light {
  const handed = f.light, lt = handed ?? light(color, on);
  if (handed) { handed.on(on); handed.color(color); }   // the styles hand it in this colour already (contract-gather §5.2 HOTL, contract-bisque §6 glow[0]): no visible step
  let out = false;
  return { set: (x, y, z, p) => { if (!out) lt.set(x, y, z, p); }, on: (els) => lt.on(els), color: (c) => lt.color(c), off: () => { if (!out) { out = true; lt.off(); } } };
}
/** Runs `f` once, however often it is called. */
const once = (f: () => void) => { let done = false; return () => { if (!done) { done = true; f(); } }; };

/** Where an answer thrown to the character (`kind: 'catch'`) goes, asked every frame: 22 px over where it stands. */
export const catchAt = (c: CinderApi) => (): Pt => { const s = c.state(); return [s.x, s.y - 22]; };

/** Throws `f` the way `who` throws. Returns the way to stop it, which takes it off the page. */
export function fling(who: Character, f: Fling): () => void {
  if (who === 'cinder' || f.kind === 'catch') { f.light?.off(); return f.kind === 'ember' ? ember(f) : spark(who, f); }   // today's throws have no light: one handed to them is out
  return who === 'bisque' ? shot(f) : drop(f, who);
}

/**
 * A spark from `from` to where `to()` is now. It leaves up and away and is pulled in by a spring, so it arcs; three fainter ones trail it. `landed` runs as
 * it touches. A target that goes keeps the spark on its way to where it last was. Under reduced motion, or with no motion library, nothing is thrown and
 * `landed` runs at once.
 */
function spark(who: Character, f: Fling): () => void {
  const M = window.Kiln?.motion, m = MANNER[who], landed = f.landed;
  if (!M || reduced()) { landed(); return () => {}; }
  const from = f.from, to = lasting(f.to, () => from);
  const t0 = to(), bits = [m.size + 1, m.size - 2, m.size - 3, m.size - 4].map((d, i) => sparkEl(m.shape, d, i === 0));
  const head = M.point({ x: from[0], y: from[1], tx: t0[0], ty: t0[1], damping: 1, response: .42 });
  head.x.push(Math.sign(from[0] - t0[0] || 1) * 120); head.y.push(-760);
  const tails = [.5, .62, .76].map((response) => M.point({ x: from[0], y: from[1], tx: from[0], ty: from[1], damping: 1, response }));
  const burst = M.spring({ value: 0, target: 0, response: .22, damping: 1 });
  const off = () => bits.forEach((e) => e.remove());
  let t = 0, hit = false;
  const cancel = M.run((dt) => {
    t += dt;
    if (!hit) { const p = to(); head.to(p[0], p[1]); head.step(dt); if (t > .12 && Math.hypot(p[0] - head.x.value, p[1] - head.y.value) < 7) { hit = true; burst.to(1); landed(); } }
    else burst.step(dt);
    const b = burst.value, hx = head.x.value, hy = head.y.value;
    tails.forEach((p, i) => { p.to(hx, hy); p.step(dt); put(bits[i + 1], p.x.value, p.y.value, 1 - .25 * b, (.55 - .17 * i) * (1 - b)); });
    put(bits[0], hx, hy, 1 + 1.8 * b, 1 - b);
    if (hit && burst.settled()) { off(); return false; }
    if (t > 1.8) { if (!hit) landed(); off(); return false; }
  });
  return () => { cancel(); off(); };
}

/** One spark of the ember (workspace/pointing.css `.s-ember`), `d` px across, put on the page (the head has a hot core). */
function emberEl(d: number, head: boolean): HTMLElement {
  const e = document.createElement('i');
  e.className = head ? 's-ember s-ember--head' : 's-ember'; e.setAttribute('aria-hidden', 'true'); e.style.setProperty('--d', `${d}px`);
  document.body.append(e);
  return e;
}

/**
 * The ember thrown at a note's pin: a small spark of Studio's own, drawn over the frame (the app draws only the pin), going from the character's hand to
 * where the pin will be. It leaves up and away from the target and is pulled onto it by a spring, so it arcs and is never on rails; three fainter ones follow
 * it a beat behind on springs of their own. It lands where `to` says (asked every frame); a frame that has gone sends it to the middle of the window.
 * `landed` is called as it touches, so the pin can come in at that moment. It bursts there and is gone. Reduced motion has no throw: the caller does not ask
 * for one.
 */
function ember(f: Fling): () => void {
  const M = window.Kiln?.motion, landed = f.landed;
  if (!M) { landed(); return () => {}; }   // no motion library (not loaded, or it failed): nothing is thrown, and the pin comes in
  const from = f.from, to = (): Pt => f.to() ?? [innerWidth / 2, innerHeight / 2];
  const [tx0, ty0] = to();
  const bits = [11, 7, 6, 5].map((d, i) => emberEl(d, i === 0));
  const head = M.point({ x: from[0], y: from[1], tx: tx0, ty: ty0, damping: 1, response: .38 });
  head.x.push(Math.sign(from[0] - tx0 || 1) * 90); head.y.push(-820);   // up, and a little away from where it is going
  const tails = [.5, .62, .76].map((response) => M.point({ x: from[0], y: from[1], tx: from[0], ty: from[1], damping: 1, response }));
  const off = () => bits.forEach((e) => e.remove());
  const burst = M.spring({ value: 0, target: 0, response: .2, damping: 1 });
  let t = 0, hit = false;
  const cancel = M.run((dt) => {
    t += dt;
    if (!hit) {
      const [x, y] = to();
      head.to(x, y); head.step(dt);
      if (t > .12 && Math.hypot(x - head.x.value, y - head.y.value) < 7) { hit = true; burst.to(1); landed(); }
    } else burst.step(dt);
    const b = burst.value, [hx, hy] = [head.x.value, head.y.value];
    tails.forEach((p, i) => { p.to(hx, hy); p.step(dt); put(bits[i + 1], p.x.value, p.y.value, 1 - .25 * b, (.55 - .17 * i) * (1 - b)); });
    put(bits[0], hx, hy, 1 + 1.6 * b, 1 - b);
    if (hit && burst.settled()) { off(); return false; }
    if (t > 1.6) { if (!hit) { hit = true; landed(); } off(); return false; }   // it never got there (the target left): it goes, and the pin comes in
  });
  return () => { cancel(); off(); };
}

// ---- what the new throws share

/**
 * Runs `frame` on every frame (Kiln's `run`). If it throws, `end` takes the throw off the page and lets `landed` run, and the error goes on to the console: a
 * throw that fails never holds back what waits for it (a note's pin, a screen's heat, Bisque's next shot).
 */
function guarded(M: KilnMotion, frame: (dt: number) => boolean | void, end: () => void): () => void {
  return M.run((dt) => { let ok = false; try { const r = frame(dt); ok = true; return r; } finally { if (!ok) end(); } });
}

/** How long a landing whose target has gone takes to fade where it last was (design §4.4; contract-gather D8). */
const GONE = .3;

/**
 * The target as it moves: `x`, `y` are where `to()` is now, or where it last was once it has said null (`gone`). From then `fade` falls from 1 to 0 over
 * `GONE`, eased out, and everything the throw drew is drawn at that opacity.
 */
function follow(to: () => Pt | null, first: Pt) {
  const t = {
    x: first[0], y: first[1], gone: false, fade: 1, since: 0,
    read(dt: number) {
      if (!t.gone) { const p = to(); if (p) { t.x = p[0]; t.y = p[1]; } else t.gone = true; }
      else { t.since += dt; const u = Math.min(1, t.since / GONE); t.fade = (1 - u) * (1 - u); }
    },
  };
  return t;
}

/**
 * A landing's element (class `s-land`, fling.css), put on the page: `kind` what it is, `shape` how it looks, `d` px across. `over`: it goes over the app's
 * frame, as the ember does. A bead holds two discs, cold under hot, so it cools by the hot one's opacity alone.
 */
function landEl(kind: 'bead' | 'bit' | 'flash', shape: string, d: number, over: boolean): HTMLElement {
  const e = document.createElement('i');
  e.className = 's-land'; e.dataset.kind = kind; e.dataset.shape = shape; e.setAttribute('aria-hidden', 'true'); e.style.setProperty('--d', `${d.toFixed(1)}px`);
  if (over) e.dataset.over = '';
  if (kind === 'bead') e.append(document.createElement('b'), document.createElement('b'));
  document.body.append(e);
  return e;
}

const rgb = (c: string) => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/** `a` toward `b` by `k`, byte by byte (the prototypes mix the heat's colours this way): '#rrggbb'. */
const mix = (a: string, b: string, k: number) => { const p = rgb(a), q = rgb(b); return `#${p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join('')}`; };

// ---- Gather: a drop of glass, and the bead it leaves

/**
 * Gather's light colours (contract-gather §5.2, gather.js:178-180): the spark's blue (`HOTL`, the heat's glow toward its spark), and six steps from it to the
 * ramp's deep blue that a landing's light takes as it cools.
 */
const tones = (h: (typeof HEAT)[keyof typeof HEAT]) => { const hotl = mix(h.glow[0], h.spark, .25); return { ramp: h.ramp, hotl, cool: [0, 1, 2, 3, 4, 5].map((i) => mix(hotl, h.ramp[2], i / 5)) }; };
/** The same, for each character that throws a drop: Gather's blue, and Flare's fire (its drop is a gout of flame on the same arc). */
const TONES = { gather: tones(HEAT.gather), flare: tones(HEAT.flare) };
/** Gather's flights ran 1.579× faster in the prototype, whose close-up scaled them with the body: its hits pass the landing's velocity times this (§11.4). */
const Z = 120 / 76;
/**
 * The two drops (contract-gather §4.1, §4.3, §5.2, §5.3): the sizes of the head and its three followers (px), the light's power, how far the impact's flash
 * grows and its spring, and the hit's mass (soft glass gives gently; the ember hits nothing).
 */
const DROP = { d: [MANNER.gather.size + 1, MANNER.gather.size - 2, MANNER.gather.size - 3, MANNER.gather.size - 4], lp: .4, grow: 1.8, burst: .22, mass: .8 };
const EMBER = { d: [11, 7, 6, 5], lp: .46, grow: 1.6, burst: .2 };
/** The three bits the ember sheds as it lands (§4.3): their angle off straight up (rad), speed (px/s: the prototype's / 1.579) and life (s). */
const BITS = { a: [-.95, -.15, .7], v: [190, 228, 152], life: [.55, .7, .5] };
/**
 * The ember's wind-up (contract-gather §4.2), in seconds after the throw is asked for: it squats (`wind`), snaps (`recoil`) and lets go. The prototype counts
 * from the note being placed: .25, .47, .53. The page asks for the throw 70 ms after that at the soonest (use-pointing.ts, "after the character has crouched
 * to leave"), so those 70 ms have gone already.
 */
const WIND = .25 - .07, SNAP = .47 - .07, RELEASE = .53 - .07;

/**
 * Gather's throw (contract-gather §4.1 to §4.3, §5): a projectile under `MANNER.gather.g`, solved once to reach the spot in `T` and then carried along with a
 * target that moves. Its three followers come in on springs and run into the bead it leaves; the bead spreads, smears along the way it came, slides a little,
 * cools and fades. The ember waits for its wind-up, sheds three bits, and does not hit (the pin is the app's); Gather reacts with delight as it lands.
 */
function drop(f: Fling, who: Character = 'gather'): () => void {
  const mine = who === 'flare' ? 'flare' : 'gather', { hotl: HOTL, cool: COOL, ramp: RAMP } = TONES[mine];
  const M = window.Kiln?.motion, done = once(f.landed), first = f.to();
  if (!M || reduced() || !first) { f.light?.off(); done(); return () => {}; }   // nothing is thrown: a light handed to it is out
  const isEmber = f.kind === 'ember', K = isEmber ? EMBER : DROP, g = MANNER[mine].g, c = cinderNow(), at = follow(f.to, first);
  const side = Math.sign(first[0] - f.from[0]) || 1, over = isEmber;
  const lt = adopt(f, COOL[0], f.lit ?? (f.target ? [f.target] : []));
  // A thrown thought goes on from the light its juggled spark had: held at z 60, power .42 (§5.2), handed over (`f.light`) or, with none, lit so at once.
  // The ember's is new: far, and ramping in.
  let lz = isEmber ? 78 : 60, lp = isEmber ? 0 : .42, lstep = 0;
  const els: (HTMLElement | null)[] = [], tails: KilnPoint[] = [], merged = [-1, -1, -1];
  let bead: HTMLElement | null = null, hot: HTMLElement | null = null, bits: { el: HTMLElement | null; x: number; y: number; vx: number; vy: number; life: number }[] = [];
  let phase: 'wind' | 'fly' | 'land' = isEmber && c ? 'wind' : 'fly', time = 0, t = 0, age = 0, wound = false, snapped = false;
  let x0 = 0, y0 = 0, vx = 0, vy = 0, T = 1, px = 0, py = 0;
  let r: KilnSpring | null = null, el: KilnSpring | null = null, burst: KilnSpring | null = null, so = 0, sv = 0, ca = 1, sa = 0, rot = '0', unrot = '0';

  const makeBead = () => {
    const b = landEl('bead', isEmber ? 'ember' : 'drop', K.d[0], over), s = b.style;
    s.setProperty('--tint', HOTL); RAMP.slice(0, 4).forEach((v, i) => s.setProperty(`--r${i}`, v));
    s.opacity = '0'; hot = b.lastElementChild as HTMLElement;
    return b;
  };
  const release = () => {
    x0 = f.from[0]; y0 = f.from[1]; px = at.x; py = at.y;
    K.d.forEach((d, i) => { const e = isEmber ? emberEl(d, i === 0) : sparkEl('drop', d, i === 0); put(e, x0, y0, 1, 0); els.push(e); });
    [.5, .62, .76].forEach((response) => tails.push(M.point({ x: x0, y: y0, tx: x0, ty: y0, damping: 1, response })));
    T = clamp(.42 + Math.hypot(px - x0, py - y0) / 1100, .5, .8);
    vx = (px - x0) / T; vy = (py - y0 - .5 * g * T * T) / T;
    phase = 'fly'; t = 0;
    if (isEmber) c?.attend(els[0]!, 1400);   // it watches the ember all the way
  };
  const land = () => {
    phase = 'land'; age = 0;
    const ivx = vx, ivy = vy + g * T, sp = Math.hypot(ivx, ivy), ang = Math.atan2(ivy, ivx);   // the velocity it has as it touches
    ca = Math.cos(ang); sa = Math.sin(ang); rot = ang.toFixed(3); unrot = (-ang).toFixed(3);
    if (!bead) { bead = makeBead(); els[0]?.before(bead); }   // under the sparks still in the air
    // in percent, so Kiln's .05 settle never shows: it spreads past where it rests and rings (thick glass), and is smeared along the way it came
    r = M.spring({ value: 85, target: 125, response: .3, damping: .36 }); r.push(400);
    el = M.spring({ value: 100 * (1 + clamp(sp / 2000, 0, .45)), target: 100, response: .26, damping: .32 });
    burst = M.spring({ value: 0, target: 1, response: K.burst, damping: 1 });
    so = 0; sv = sp * .22;   // and it slides a little that way, held back by the page
    if (isEmber) bits = BITS.a.map((a, i) => {   // fire sheds sparks as it hits: small, falling, gone in about half a second
      const an = -Math.PI / 2 + a - Math.sign(ivx || 1) * .35, v = BITS.v[i], e = landEl('bit', 'drop', 3.2, over);
      e.style.setProperty('--tint', HOTL); e.style.opacity = '0'; els[0]?.before(e);   // under the flash and the followers
      return { el: e, x: 0, y: 0, vx: Math.cos(an) * v, vy: Math.sin(an) * v, life: BITS.life[i] };
    });
    else if (f.target?.isConnected && !at.gone) strike(f.target, at.x, at.y, ivx * Z, ivy * Z, DROP.mass);
    done();
    if (isEmber) void c?.react('delight');
  };
  if (phase === 'wind') { bead = makeBead(); put(bead, at.x, at.y, 1, 0); c!.attend(bead, RELEASE * 1000 + 100); }   // it looks at the spot first (the bead waits there, unseen)
  else { release(); if (!isEmber) lt.set(x0, y0, lz, lp); }   // lit at once, before the first frame

  const off = () => { for (const e of els) e?.remove(); for (const b of bits) b.el?.remove(); bead?.remove(); lt.off(); };
  const cancel = guarded(M, (dt) => {
    time += dt; at.read(dt);
    if (at.fade <= 0) { off(); done(); return false; }
    if (phase === 'wind') {
      put(bead!, at.x, at.y, 1, 0);
      if (!wound && time >= WIND) { wound = true; c?.cue?.('wind', side); }
      if (!snapped && time >= SNAP) { snapped = true; c?.cue?.('recoil', side); }
      if (time < RELEASE) return;
      release();
    }
    if (phase === 'fly') {
      t += dt;
      const u = Math.min(t, T), k = u / T;
      const x = x0 + vx * u + (at.x - px) * k, y = y0 + vy * u + .5 * g * u * u + (at.y - py) * k;   // solved once; a target that moves is met on the way (D10)
      put(els[0]!, x, y, 1, at.fade);
      for (let i = 0; i < 3; i++) { const p = tails[i]; p.to(x, y); p.step(dt); put(els[i + 1]!, p.x.value, p.y.value, 1, (.55 - .17 * i) * at.fade); }
      // its light: a soft wash grows as it comes (z falls with the distance left)
      lz = ease(lz, clamp(14 + .5 * Math.hypot(at.x - x, at.y - y), 14, 78), 8, dt); lp = ease(lp, K.lp * at.fade, 14, dt); lt.set(x, y, lz, lp);
      if (t < T) return;
      land();
    }
    // what landed: settling, cooling, fading (§4.3)
    age += dt; r!.step(dt); el!.step(dt); burst!.step(dt);
    so += sv * dt; sv *= Math.exp(-dt / .05);
    const bx = at.x + ca * so, by = at.y + sa * so, temp = Math.exp(-age / .5), fade = (1 - smooth(1.5, 2.3, age)) * at.fade;
    const rr = r!.value / 100, ee = el!.value / 100;
    bead!.style.transform = `translate3d(${bx.toFixed(1)}px,${by.toFixed(1)}px,0) rotate(${rot}rad) scale(${(rr * ee).toFixed(3)},${(rr / ee).toFixed(3)}) rotate(${unrot}rad)`;
    bead!.style.opacity = fade.toFixed(3); hot!.style.opacity = temp.toFixed(3);
    for (let i = 0; i < 3; i++) {   // the three followers come in a beat behind and run into it, each a little kick
      const e = els[i + 1];
      if (!e) continue;
      const p = tails[i]; p.to(bx, by); p.step(dt);
      if (merged[i] < 0 && Math.hypot(p.x.value - bx, p.y.value - by) < 4) { merged[i] = age; r!.push(160 - 30 * i); }
      const m = merged[i] < 0 ? 1 : clamp(1 - (age - merged[i]) / .12, 0, 1);
      if (m > 0) put(e, p.x.value, p.y.value, .6 + .4 * m, (.55 - .17 * i) * m * fade); else { e.remove(); els[i + 1] = null; }
    }
    for (const q of bits) {   // they leave from where it landed, and go with it
      if (!q.el) continue;
      if (age > q.life) { q.el.remove(); q.el = null; continue; }
      q.vy += g * .45 * dt; const dr = Math.exp(-1.6 * dt); q.vx *= dr; q.vy *= dr; q.x += q.vx * dt; q.y += q.vy * dt;
      put(q.el, at.x + q.x, at.y + q.y, 1 - .5 * smooth(0, q.life, age), (1 - smooth(.12, q.life, age)) * at.fade);
    }
    const h = els[0], b = burst!.value;   // the flash of the impact (today's burst)
    if (h) { if (b < 1) put(h, bx, by, 1 + K.grow * b, (1 - b) * at.fade); else { h.remove(); els[0] = null; } }
    // its light: a tight pool where it hit, opening as it cools, its colour stepping toward the deep blue (at most five calls)
    const step = Math.min(5, Math.floor((1 - temp) * 6));
    if (step !== lstep) { lstep = step; lt.color(COOL[step]); }
    lz = ease(lz, 14 + 14 * Math.pow(1 - temp, .7), 10, dt); lp = ease(lp, K.lp * (.15 + .85 * temp) * fade, 16, dt); lt.set(bx, by, lz, lp);
    if (age > 2.35) { off(); return false; }
  }, () => { try { off(); } catch { /* the error that ended it is the one told */ } finally { done(); } });
  return () => { cancel(); off(); };
}

// ---- Bisque: a straight shot, its mark, and the bead it leaves

const BH = HEAT.bisque;
/** Its lights' colours (contract-bisque §0): a thought's glow before it is shot, and the shot's, the ember's and a landing's. */
const B_COOL = BH.glow[0], B_HOT = BH.spark;
/** A shot's light runs this far ahead of it (s), so the pool is on the card before the shot is (§6). */
const LEAD = .07;
/** The power that gives brightness `b` at `z` px: the light's maths is `power * (45 / z)^2` (§6, `IZ`). */
const iz = (b: number, z: number) => b * (z / 45) * (z / 45);
/** The three that follow a shot (§4.1): tight springs, for a straight shot, and their opacities. */
const B_TAIL = { response: [.035, .06, .085], o: [.55, .38, .21] };

/**
 * Bisque's shots go one at a time from one hand (the prototype's volley, §4.1): the first here holds it; the next may take it at `gunAt` (s), .2 s after a
 * fire. Each can be ended from outside (`end`: off the page, and `landed` runs).
 */
const gun: { end(): void; ember: boolean }[] = [];
let gunAt = 0;
/**
 * The shot that holds the hand counts its frames here. A shot waiting behind it that sees no new count for 2 s of its own frames ends it: it stopped without
 * ending (a frame that throws ends itself), and must not hold back every throw after it.
 */
let gunTick = 0;
/** Where the hand that shoots is drawn now (viewport px), as the shot that holds it last read it: where the next thought waits its turn. Forgotten when no shot is left. */
const gunPalm = { x: 0, y: 0, known: false };
/** `s` leaves the gun; with none left, where the hand was is no longer known (the body may change before the next). */
const unload = (s: (typeof gun)[number]) => { const i = gun.indexOf(s); if (i >= 0) gun.splice(i, 1); if (!gun.length) gunPalm.known = false; return i; };
const now = () => performance.now() / 1000;

/** A mark on the spot (§4.2): the four corners of a lock-on bracket, which turn and close in, and a ring that opens; drawn in SVG, moved and faded only. */
function markEl(over: boolean) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), br = document.createElementNS(NS, 'g');
  s.setAttribute('class', 's-land'); s.setAttribute('viewBox', '-36 -36 72 72'); s.setAttribute('aria-hidden', 'true'); s.dataset.kind = 'mark';
  s.style.setProperty('--d', '72px'); s.style.opacity = '0';
  if (over) s.dataset.over = '';
  br.setAttribute('class', 's-land__br');
  const corners = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => {
    const g = document.createElementNS(NS, 'g'), p = document.createElementNS(NS, 'path');
    p.setAttribute('d', 'M-5 0H0V-5'); p.setAttribute('transform', `scale(${sx} ${sy})`);   // an L with its corner at the bracket's corner, its arms 5 px in
    g.append(p); br.append(g);
    return { g, sx, sy };
  });
  // the ring's width eases from 2 px to .8 (§4.2) by opacity alone: a .8 px line under a 2 px one
  const rings = [.8, 2].map((w) => { const e = document.createElementNS(NS, 'circle'); e.setAttribute('r', '17'); e.setAttribute('class', 's-land__ring'); e.style.strokeWidth = `${w}px`; s.append(e); return e; });
  s.append(br); document.body.append(s);
  return { s, br, corners, rings };
}

/** The colour a hot bead cools to (§4.1: the head's own times `(.62, .5, .98)`, multiplied as three.js does, in linear light), for `--spark` and `--ember`. */
function cooled(css: string): string {
  const v = css.trim();
  if (!/^#[0-9a-f]{6}$/i.test(v)) return v;
  return `#${rgb(v).map((b, i) => {
    const l = b / 255, lin = (l <= .04045 ? l / 12.92 : ((l + .055) / 1.055) ** 2.4) * [.62, .5, .98][i];
    return Math.round(255 * (lin <= .0031308 ? 12.92 * lin : 1.055 * lin ** (1 / 2.4) - .055)).toString(16).padStart(2, '0');
  }).join('')}`;
}

/**
 * Px per world unit of the character's body now (`at` does not turn with the body), for what contract-bisque §0 gives in body px (B, / 50 = units). `keep`
 * when the body cannot say (hidden for a moment, or none): the last reading, else contract-bisque §0's unit at size 1.
 */
const unitOf = (c: CinderApi | null, keep = 32.9) => { const a = c?.at?.([0, 0, 0]), b = c?.at?.([1, 0, 0]); return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : keep; };

/**
 * Bisque's shot (contract-bisque §4, §6, §7). A thought waits its turn at the hand, goes to the hand's tip as the bracket comes in on the spot, a beat, the
 * hand draws back (`cue('wind')`), and it is fired: straight and fast in `clamp(d / 820, .22, .4)` s under `MANNER.bisque.g`, with a recoil
 * (`cue('recoil')`) and a flash at the hand. It lands with the ring and the bracket's snap, happy eyes and a blink, a crisp knock on its piece, and stays as a
 * bead that cools from white-hot to violet. The ember (§4.3): the hatch pops (`cue('open', 1)`), it comes out of the mouth (`mouth()`) in a little arc and the
 * hand catches it, the hatch shuts, and it is shot the same way; it lights the app's frame and hits nothing.
 */
function shot(f: Fling): () => void {
  const M = window.Kiln?.motion, done = once(f.landed), first = f.to();
  if (!M || reduced() || !first) { f.light?.off(); done(); return () => {}; }   // nothing is thrown: a light handed to it is out
  const isEmber = f.kind === 'ember', g = MANNER.bisque.g, c = cinderNow(), at = follow(f.to, first), over = isEmber, size = MANNER.bisque.size;
  const me = { end: () => { cancel(); fail(); }, ember: isEmber };
  let U = unitOf(c);   // read again at its turn and as the ember comes out: the body's size may change meanwhile
  const lt = adopt(f, isEmber ? B_HOT : B_COOL, f.lit ?? (f.target ? [f.target] : []));   // a thought's own, handed over as it is taken, goes on from where it was
  let li = isEmber ? 0 : .22, lz = 62, spk = 0, tick = -1, stall = 0;   // a thought was lit as it orbited (§6): it keeps its glow
  // the ember answers the person's note, and use-pointing lets its pin in after 2.5 s whatever happens: it goes next, after the shot that has the hand
  // and after any ember already waiting (first come, first served among them)
  if (isEmber && gun.length) { let k = 1; for (let j = 1; j < gun.length; j++) if (gun[j].ember) k = j + 1; gun.splice(k, 0, me); } else gun.push(me);
  const els: (HTMLElement | null)[] = [], tails: KilnPoint[] = [];
  // a thought is on the page already (it was orbiting): it is drawn where it was taken. The ember is not, until it comes out of the hatch
  let head: HTMLElement | null = isEmber ? null : sparkEl('dab', size + 1, true);
  if (head) { put(head, f.from[0], f.from[1], 1, 1); lt.set(f.from[0], f.from[1], lz, iz(li, lz)); }   // lit at once, before the first frame
  const tp = M.point({ x: f.from[0], y: f.from[1], tx: f.from[0], ty: f.from[1], damping: .68, response: .2 });
  let phase: 'queue' | 'look' | 'hatch' | 'pop' | 'hold' | 'take' | 'beat' | 'draw' | 'fly' | 'land' = 'queue';
  let pt = 0, side: 0 | 1 = 1, holding = false, gx = 0, gy = 0, palmX = 0, palmY = 0, palmV = 0, hasPalm = false;
  let x = f.from[0], y = f.from[1], x0 = x, y0 = y, vx = 0, vy = 0, T = 1, px = 0, py = 0, t = 0, age = 0;
  let mx = 0, my = 0, cx = 0, cy = 0;   // the ember's pop: from the mouth to where the hand catches it
  const grow = M.spring({ value: 100, target: 100, response: .12, damping: .8 });   // its size, percent: the ember grows out of the hatch
  const give = M.spring({ value: 0, target: 0, response: .14, damping: .66 });   // the catching hand gives a little (px)
  const grip: Pt = [0, 0];   // the hand under and beside the catch (§4.3: B (14, -4) px), asked every frame: one point, written again
  const catchTo = (): Pt => { grip[0] = cx + (side ? 1 : -1) * .28 * U; grip[1] = cy + .08 * U + give.value; return grip; };
  let mark: ReturnType<typeof markEl> | null = null, flash: HTMLElement | null = null, flashA = 0, bead: HTMLElement | null = null, hot: HTMLElement | null = null;
  let br: KilnSpring | null = null, rot: KilnSpring | null = null, ring: KilnSpring | null = null, kS: KilnSpring | null = null, brA = 0, hitT = -1;

  /** Where the hand that shoots is drawn (`to` null: it is the pose's, pointing at the spot from `attend`), and how fast it moves. */
  const palm = (dt: number, to: (() => Pt) | null) => {
    const p = c?.reach?.(side, to);
    if (!p) { hasPalm = false; return; }
    palmV = hasPalm && dt > 0 ? Math.hypot(p[0] - palmX, p[1] - palmY) / dt : 0;
    palmX = gunPalm.x = p[0]; palmY = gunPalm.y = p[1]; hasPalm = gunPalm.known = true;
  };
  const turn = () => {   // its turn with the hand: it looks at the spot, the hand points, and the bracket comes in wide and turned and locks tight
    const s = c?.state();
    side = s && at.x < s.x ? 0 : 1; U = unitOf(c, U);
    mark = markEl(over); head?.before(mark.s);   // under the thought (the ember's head comes later, over it)
    br = M.spring({ value: 26, target: 13, response: .2, damping: .6 });
    rot = M.spring({ value: 45, target: 0, response: .22, damping: .7 });
    ring = M.spring({ value: 0, target: 0, response: .26, damping: .62 });
    phase = isEmber ? 'look' : 'take'; pt = 0;
    tp.to(tp.x.value, tp.y.value, { response: .13, damping: .7 });
  };
  const fire = () => {
    const dir = Math.sign(at.x - x) || 1;
    x0 = x; y0 = y; px = at.x; py = at.y;
    T = clamp(Math.hypot(px - x0, py - y0) / 820, .22, .4);
    vx = (px - x0) / T; vy = (py - y0 - .5 * g * T * T) / T;
    phase = 'fly'; t = 0;
    c?.cue?.('recoil', dir);
    if (!isEmber) lt.color(B_HOT);
    spk = .6;   // a flash of light at the hand as it goes
    (isEmber ? [7, 6, 5] : [size - 2, size - 3, size - 4]).forEach((d, i) => {   // the three that follow it, from the hand
      els.push(isEmber ? emberEl(d, false) : sparkEl('dab', d, false));
      tails.push(M.point({ x: x0, y: y0, tx: x0, ty: y0, damping: 1, response: B_TAIL.response[i] }));
    });
    flash = landEl('flash', 'soft', .76 * U, over); flashA = 1; put(flash, x0, y0, 16 / 38, .9);   // the muzzle flash: 16 + 22 (1 - a) of 38 B px (§4.1)
    head?.before(flash);   // under the shot and its tails
    unload(me);
    gunAt = now() + .2;
    if (mark) c?.attend(mark.s, 900);   // it watches it land
  };
  const land = () => {
    phase = 'land'; age = 0; hitT = 0;
    head?.remove(); head = null;
    bead = landEl('bead', isEmber ? 'pip' : 'dab', isEmber ? 11 : size + 1, over); hot = bead.lastElementChild as HTMLElement;
    const css = getComputedStyle(document.body);
    bead.style.setProperty('--cs', cooled(css.getPropertyValue('--spark'))); bead.style.setProperty('--ce', cooled(css.getPropertyValue('--ember')));
    els[0]?.before(bead);   // under the three that follow it
    kS = M.spring({ value: 100, target: 72, response: .16, damping: .55 }); kS.push(900);
    br!.to(10, { response: .12, damping: .55 }); br!.push(-120); rot!.set(0); ring!.set(3); ring!.to(17, { response: .26, damping: .62 });
    spk = 1;
    c?.cue?.('joy', .32); c?.cue?.('blink', .9);
    if (!isEmber && f.target?.isConnected && !at.gone) strike(f.target, at.x, at.y, vx, vy + g * T, 1.5);   // a crisp knock, at the speed it had
    done();
  };

  // The next shot may have the hand, then the hand is let go (its pose again): in that order, so a body that fails to let go holds back no one.
  const free = () => {
    if (unload(me) === 0) gunAt = Math.min(gunAt, now());
    if (holding) { holding = false; c?.reach?.(side, null); }
  };
  const off = () => { head?.remove(); for (const e of els) e?.remove(); bead?.remove(); flash?.remove(); mark?.s.remove(); lt.off(); free(); };
  /** Ended from outside its own frame (a frame that threw, or the watchdog): whatever fails as it is taken off, it leaves the gun and `landed` runs, once. */
  const fail = () => { try { off(); } catch { /* the error that ended it is the one told; this one would replace it */ } finally { unload(me); done(); } };
  const cancel = guarded(M, (dt) => {
    at.read(dt);
    if (at.fade <= 0) { off(); done(); return false; }
    pt += dt; grow.step(dt); give.step(dt);
    if (gun[0] === me) gunTick++;
    else if (gun.length && gun.indexOf(me) > 0) {   // waiting: the one ahead must still be running
      if (gunTick !== tick) { tick = gunTick; stall = 0; } else if ((stall += dt) > 2) { gun[0].end(); gunTick++; stall = 0; }   // (the count moves on, so no other waiter ends the next one)
    }
    if (phase === 'queue') {
      if (gun[0] === me && now() >= gunAt) turn();
      else if (head && gunPalm.known) { tp.to(gunPalm.x, gunPalm.y - .45 * U * gun.indexOf(me)); tp.step(dt); x = tp.x.value; y = tp.y.value; }   // it waits at the hand, over the one before it
    }
    if (phase === 'look' && pt >= .2) { c?.cue?.('open', 1); phase = 'hatch'; pt = 0; }
    if (phase === 'hatch' && pt >= .08) {   // the ember comes out of the mouth in a little arc, toward the hand that will catch it
      const m = c?.mouth?.() ?? f.from;
      U = unitOf(c, U); mx = x = m[0]; my = y = m[1]; cx = mx + (side ? 1 : -1) * .6 * U; cy = my - .6 * U;
      head = emberEl(11, true); grow.set(0); grow.to(100); phase = 'pop'; pt = 0; holding = true;
    }
    if (phase === 'pop') {
      const u = Math.min(pt, .3);
      x = mx + (cx - mx) / .3 * u; y = my + (cy - my - .5 * g * .09) / .3 * u + .5 * g * u * u;
      palm(dt, catchTo);
      if (pt >= .3) { if (hasPalm) { gx = x - palmX; gy = y - palmY; } give.push(1.8 * U); c?.cue?.('shut'); phase = 'hold'; pt = 0; }   // caught: the hand gives
    } else if (phase === 'hold') {
      palm(dt, catchTo);
      if (hasPalm) { x = palmX + gx; y = palmY + gy; }
      if (pt >= .12) { holding = false; c?.reach?.(side, null); phase = 'beat'; pt = 0; }
    } else if (phase === 'take') {   // to the hand's tip, 15 B px out along the line to the spot
      palm(dt, null);
      if (hasPalm) { const dx = at.x - palmX, dy = at.y - palmY, n = Math.hypot(dx, dy) || 1; tp.to(palmX + dx / n * .3 * U, palmY + dy / n * .3 * U); }
      tp.step(dt); x = tp.x.value; y = tp.y.value;
      if (!hasPalm || pt >= .55 || (Math.hypot(tp.x.target - x, tp.y.target - y) < 1.6 && palmV < 60)) { gx = x - palmX; gy = y - palmY; phase = 'beat'; pt = 0; }
    } else if (phase === 'beat' || phase === 'draw') {   // held at the tip: a beat aimed, then the hand draws back a hair
      palm(dt, null);
      if (hasPalm) { x = palmX + gx; y = palmY + gy; }
      if (phase === 'beat' && pt >= .12) { c?.cue?.('wind', Math.sign(at.x - x) || 1); phase = 'draw'; pt = 0; }
      else if (phase === 'draw' && pt >= .09) fire();
    }
    // its eyes stay on the spot until it lands, renewed each frame: Bisque's play renews a trick's own look each frame too (play-bisque.ts `tick`), and
    // this loop, started after the play's, runs after it in each frame, so the shot's look wins
    if (mark && phase !== 'land') c?.attend(mark.s, 400);
    if (phase === 'fly') {
      t += dt;
      const u = Math.min(t, T), k = u / T;
      x = x0 + vx * u + (at.x - px) * k; y = y0 + vy * u + .5 * g * u * u + (at.y - py) * k;   // solved once; a target that moves is met on the way
      for (let i = 0; i < 3; i++) { const p = tails[i]; p.to(x, y); p.step(dt); put(els[i]!, p.x.value, p.y.value, 1, B_TAIL.o[i] * at.fade); }
      if (t >= T) land();
    }
    if (phase === 'land') {   // the bead: it stays on the spot and cools, then it is gone (§4.1)
      age += dt; kS!.step(dt);
      const cool = Math.exp(-age / .45), a = (1 - smooth(.9, 2.2, age)) * at.fade, tail = Math.exp(-age / .07);
      put(bead!, at.x, at.y, kS!.value / 100, a); hot!.style.opacity = cool.toFixed(3);
      for (let i = 0; i < 3; i++) {
        const e = els[i];
        if (!e) continue;
        if (tail < .02) { e.remove(); els[i] = null; continue; }
        const p = tails[i]; p.to(at.x, at.y); p.step(dt); put(e, p.x.value, p.y.value, 1, B_TAIL.o[i] * tail * at.fade);
      }
    }
    if (head) put(head, x, y, grow.value / 100, at.fade);
    if (flash) { flashA *= Math.exp(-dt / .07); if (flashA < .01) { flash.remove(); flash = null; } else put(flash, x0, y0, (16 + 22 * (1 - flashA)) / 38, flashA * .9 * at.fade); }
    if (mark) {   // the bracket and the ring (§4.2)
      br!.step(dt); rot!.step(dt); ring!.step(dt);
      let ringA = 0, wide = 0;
      if (hitT < 0) brA = ease(brA, .6, 14, dt);
      else {
        hitT += dt;
        brA = hitT < .9 ? 1 - .2 * hitT / .9 : .8 * (1 - smooth(.9, 2.2, hitT));
        ringA = Math.exp(-hitT / .62) * (hitT < .02 ? hitT / .02 : 1);
        wide = ringA * Math.exp(-hitT / .5);   // the 2 px line's share: the ring is .8 + 1.2 exp(-t / .5) px wide
      }
      const s = mark.s.style, b = br!.value, k = Math.max(.001, ring!.value / 17), thin = wide < 1 ? (ringA - wide) / (1 - wide) : 0;   // under the wide one, the thin one makes up `ringA`
      s.transform = `translate3d(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px,0)`; s.opacity = at.fade.toFixed(3);
      mark.br.style.transform = `rotate(${rot!.value.toFixed(2)}deg)`; mark.br.style.opacity = brA.toFixed(3);
      for (const q of mark.corners) q.g.style.transform = `translate(${(q.sx * b).toFixed(2)}px,${(q.sy * b).toFixed(2)}px)`;
      mark.rings[0].style.transform = mark.rings[1].style.transform = `scale(${k.toFixed(3)})`;
      mark.rings[0].style.opacity = thin.toFixed(3); mark.rings[1].style.opacity = wide.toFixed(3);
    }
    // its light (§6): a thought's faint wash before it is shot; in flight it runs ahead of the shot and tightens onto the spot; a landing's cools and fades
    let I = head ? .22 * clamp(grow.value / 100, 0, 1) : 0, z = 62, rate = head ? 14 : 22, lx = x, ly = y;
    if (phase === 'fly') {
      const u = Math.min(T, t + LEAD), p = (u / T) * (u / T), k = u / T;
      lx = x0 + vx * u + (at.x - px) * k; ly = y0 + vy * u + .5 * g * u * u + (at.y - py) * k;
      I = .22 + .68 * p; z = 78 - 60 * p; rate = 45;
    } else if (phase === 'land') {
      const cool = Math.exp(-age / .45);
      I = (.25 + .65 * cool) * (1 - smooth(.9, 2.2, age)); z = 18 + 12 * (1 - cool); rate = 40; lx = at.x; ly = at.y;
    }
    spk *= Math.exp(-dt / .08);   // the muzzle flash and the impact: a spike that falls away at once
    li = ease(li, I * at.fade, rate, dt); lz = ease(lz, z, rate, dt);
    lt.set(lx, ly, lz, iz(Math.min(1, li + .35 * spk * at.fade), lz));
    if (hitT > 2.3) { off(); return false; }
  }, fail);
  return () => { cancel(); off(); };
}
