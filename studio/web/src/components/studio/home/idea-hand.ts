'use client';

/**
 * What a starter idea does under the hand (spec 2026-11-17-studio-home-alive-design.md §4): it leans toward a fine pointer, presses in on pointer-down, and is clicked (a button's own
 * click) or carried onto the composer. Moved by springs (Kiln.motion), the Kiln way: the press answers at once; after 6px (touch: a 350ms press, so the page still scrolls) it follows the
 * pointer 1:1 keeping the grab; released, it goes home on a spring carrying the speed it was let go at (grab it again on the way and it goes on from where it is), and one whose
 * projected end lies on the composer is dropped there. Reduced motion: no lean, and a carried idea fades home. A key does what a click does and does not animate.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { reducedMotion } from '@/lib/reduced-motion';

const HOLD_MS = 350, START_PX = 6, LEAN = 5, NEAR = 24;
const reduced = () => reducedMotion();

/** `target`: where it can be dropped (the composer); `drop`: it was dropped there. */
export function useIdeaHand(ref: RefObject<HTMLElement | null>, o: { target: () => Element | null; drop: () => void }) {
  // what to do on a drop is the page's, and changes as it draws: the hand keeps the latest, so drawing again never ends a carry
  const latest = useRef(o);
  useEffect(() => { latest.current = o; });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const M = window.Kiln.motion;
    const at = M.point({ damping: 1, response: 0.38 }), tilt = M.point({ damping: 0.8, response: 0.5 }), press = M.spring({ value: 1, response: 0.2 });
    const track = M.tracker();
    let stop: (() => void) | null = null, down: { id: number; x: number; y: number; ox: number; oy: number; touch: boolean } | null = null;
    let carrying = false, armed = false, hold = 0, swallow = false, over = false;

    const draw = () => {
      const rest = at.settled() && tilt.settled() && press.settled() && press.value === 1 && !at.x.value && !at.y.value;
      el.style.transform = rest ? '' : `translate3d(${at.x.value.toFixed(2)}px,${at.y.value.toFixed(2)}px,0) perspective(700px) rotateX(${(-tilt.y.value).toFixed(3)}deg) rotateY(${tilt.x.value.toFixed(3)}deg) scale(${press.value.toFixed(4)})`;
    };
    const run = () => {
      stop ??= M.run((dt) => {
        const a = at.step(dt), b = tilt.step(dt), c = press.step(dt);
        draw();
        if (!(a || b || c) && !down) { stop = null; return false; }
      });
    };
    const target = () => latest.current.target(), drop = () => latest.current.drop();
    const zone = () => { const t = target(); if (!t) return null; const r = t.getBoundingClientRect(); return { t, l: r.left - NEAR, r: r.right + NEAR, top: r.top - NEAR, b: r.bottom + NEAR }; };
    const mark = (x: number, y: number) => {
      const z = zone(), now = !!z && x > z.l && x < z.r && y > z.top && y < z.b;
      if (now !== over) { over = now; z?.t.toggleAttribute('data-drop', now); if (!now) target()?.removeAttribute('data-drop'); }
      return now;
    };
    const lift = (on: boolean) => { el.toggleAttribute('data-grab', on); el.toggleAttribute('data-lift', on); };
    const release = (x: number, y: number, thrown: boolean) => {
      window.clearTimeout(hold);
      press.to(1);
      lift(false);
      const [vx, vy] = track.velocity(performance.now());
      const end = thrown ? [x + M.project(vx), y + M.project(vy)] : [x, y];
      const landed = thrown && carrying && (mark(x, y) || mark(end[0], end[1]));
      target()?.removeAttribute('data-drop');
      over = false;
      if (carrying) swallow = true;
      carrying = false; armed = false; down = null;
      if (reduced()) {   // no travel: a carried idea fades home
        el.style.transition = 'opacity 160ms ease';
        el.style.opacity = '0';
        setTimeout(() => { at.set(0, 0); tilt.set(0, 0); press.set(1); draw(); el.style.opacity = ''; setTimeout(() => { el.style.transition = ''; }, 170); }, 170);
      } else {
        at.x.velocity = vx; at.y.velocity = vy;
        at.to(0, 0, { damping: Math.hypot(vx, vy) > 600 ? 0.8 : 1, response: 0.4 });
        run();
      }
      if (landed) drop();
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || down) return;
      swallow = false;
      at.set(at.x.value, at.y.value);   // grabbed on its way home: caught where it is drawn, and carried on from there
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: at.x.value, oy: at.y.value, touch: e.pointerType === 'touch' };
      track.reset(); track.push(performance.now(), e.clientX, e.clientY);
      press.to(0.97);   // feedback on pointer-down, before anything moves
      if (down.touch) hold = window.setTimeout(() => { armed = true; carrying = false; press.to(1.03); lift(true); run(); }, HOLD_MS);
      run();
    };
    const onMove = (e: PointerEvent) => {
      if (down && e.pointerId === down.id) {
        track.push(performance.now(), e.clientX, e.clientY);
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (!carrying) {
          if (down.touch && !armed) { if (Math.hypot(dx, dy) > 10) { window.clearTimeout(hold); press.to(1); down = null; run(); } return; }   // moved before it was held: the page scrolls
          if (Math.hypot(dx, dy) < START_PX) return;
          carrying = true; swallow = false; lift(true); press.to(1.03);
          el.setPointerCapture(e.pointerId);
        }
        at.set(down.ox + dx, down.oy + dy);   // 1:1, keeping the grab
        mark(e.clientX, e.clientY);
        run();
        return;
      }
      // a fine pointer over it, not carrying: it leans toward it
      if (e.pointerType !== 'mouse' || reduced() || down) return;
      const r = el.getBoundingClientRect();
      tilt.to(((e.clientX - r.left) / r.width - 0.5) * 2 * LEAN, ((e.clientY - r.top) / r.height - 0.5) * 2 * LEAN);
      run();
    };
    const onLeave = () => { if (down) return; tilt.to(0, 0); run(); };
    const onUp = (e: PointerEvent) => { if (down && e.pointerId === down.id) release(e.clientX, e.clientY, true); };
    const onCancel = (e: PointerEvent) => { if (down && e.pointerId === down.id) release(e.clientX, e.clientY, false); };
    // what ends a drag is not a click on the idea
    const onClick = (e: MouseEvent) => { if (swallow) { e.stopImmediatePropagation(); e.preventDefault(); swallow = false; } };
    // an idea held on a touch screen is carried, so the page must not scroll under it
    const onTouchMove = (e: TouchEvent) => { if (armed || carrying) e.preventDefault(); };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    el.addEventListener('click', onClick, true);
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      window.clearTimeout(hold); stop?.();
      el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('pointerup', onUp); el.removeEventListener('pointercancel', onCancel); el.removeEventListener('click', onClick, true); el.removeEventListener('touchmove', onTouchMove);
      el.style.transform = ''; lift(false); target()?.removeAttribute('data-drop');
    };
  }, [ref]);
}
