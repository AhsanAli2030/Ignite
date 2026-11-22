/**
 * One throw for everything a character throws at the page (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.4, §4.5): a spark at a piece
 * Studio writes, the answer to the character (`catch`), the ember at a note's pin. The page's own, drawn over everything; no body's code knows of it.
 * play.ts `throwSpark` and workspace/ember.ts `throwEmber` are wrappers on it.
 *
 * Today's flights, for every character: the spark (and the catch) and the ember are today's two throws, moved here unchanged. Each character's own
 * flight and the landing that stays come later, behind this same call.
 */
import type { CinderApi } from '@/hooks/use-cinder';
import type { Character } from '@/lib/studio/character';
import type { Pt } from './play-style';
import { MANNER, sparkEl } from './sparks';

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
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const put = (e: HTMLElement, x: number, y: number, k: number, o: number) => { e.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${k.toFixed(3)})`; e.style.opacity = String(o); };
/** `to()`, or where it last was when the target is gone (`fallback` before it was ever anywhere). */
const lasting = (to: () => Pt | null, fallback: () => Pt) => { let last: Pt | null = null; return (): Pt => (last = to() ?? last ?? fallback()); };

/** Where an answer thrown to the character (`kind: 'catch'`) goes, asked every frame: 22 px over where it stands. */
export const catchAt = (c: CinderApi) => (): Pt => { const s = c.state(); return [s.x, s.y - 22]; };

/** Throws `f` the way `who` throws. Returns the way to stop it, which takes it off the page. */
export function fling(who: Character, f: Fling): () => void {
  return f.kind === 'ember' ? ember(f) : spark(who, f);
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
  const bits = [11, 7, 6, 5].map((d, i) => {
    const e = document.createElement('i');
    e.className = i ? 's-ember' : 's-ember s-ember--head'; e.setAttribute('aria-hidden', 'true'); e.style.setProperty('--d', `${d}px`);
    document.body.append(e);
    return e;
  });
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
