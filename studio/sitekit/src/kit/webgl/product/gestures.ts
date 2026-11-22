'use client';

import { useEffect, type RefObject } from 'react';
import { POSTER_ANGLE, clampOrbit, type ProductControl } from './control';

/**
 * Turning a product by hand, on its stage element:
 * - drag (mouse, pen or one finger sideways) turns it, a flick keeps it spinning a moment; vertical swipes on a phone
 *   still scroll the page (the stage is `touch-action: pan-y`), and a mouse drag also tips it up and down;
 * - pinch (two fingers, or a trackpad pinch, which arrives as ctrl + wheel) zooms; a plain wheel scrolls the page;
 * - keys when the stage has focus: arrows turn and tip, + and − zoom, 0 or Home puts it back;
 * - a pointer over it is reported (for a hero that leans towards it).
 */
export function useOrbitGestures(ref: RefObject<HTMLElement | null>, ctl: ProductControl, opts: { tilt?: boolean; zoom?: boolean; onTouch?: () => void } = {}) {
  const { tilt = true, zoom = true, onTouch } = opts;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pointers = new Map<number, { x: number; y: number }>();
    let lastX = 0;
    let lastY = 0;
    let lastT = 0;
    let pinch = 0;
    const touch = () => {
      ctl.touchedAt = performance.now();
      ctl.focus = null;
      onTouch?.();
      ctl.emit();
    };
    const move = (dx: number, dy: number, w: number) => {
      const k = (Math.PI * 1.6) / Math.max(320, w);
      ctl.goal = clampOrbit({ ...ctl.goal, yaw: ctl.goal.yaw - dx * k, pitch: tilt ? ctl.goal.pitch + dy * k * 0.8 : ctl.goal.pitch });
      ctl.emit();
    };

    const down = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        lastX = e.clientX;
        lastY = e.clientY;
        lastT = performance.now();
        ctl.velocity = 0;
      }
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
      el.setPointerCapture?.(e.pointerId);
      touch();
    };
    const moveP = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ctl.pointer = [((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1];
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2 && zoom) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0) ctl.goal = clampOrbit({ ...ctl.goal, zoom: ctl.goal.zoom * (d / pinch) });
        ctl.emit();
        pinch = d;
        touch();
        return;
      }
      const now = performance.now();
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      // on touch the page keeps vertical swipes; only a mouse or pen tips it
      move(dx, e.pointerType === 'touch' ? 0 : dy, r.width);
      const dt = Math.max(1, now - lastT);
      ctl.velocity = (-dx * ((Math.PI * 1.6) / Math.max(320, r.width))) / (dt / 1000);
      lastX = e.clientX;
      lastY = e.clientY;
      lastT = now;
      touch();
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (performance.now() - lastT > 80) ctl.velocity = 0;
      ctl.emit();
    };
    const leave = () => { ctl.pointer = [0, 0]; };
    const wheel = (e: WheelEvent) => {
      if (!zoom || !e.ctrlKey) return;
      e.preventDefault();
      ctl.goal = clampOrbit({ ...ctl.goal, zoom: ctl.goal.zoom * Math.exp(-e.deltaY * 0.01) });
      touch();
    };
    const key = (e: KeyboardEvent) => {
      const step = e.shiftKey ? 0.6 : 0.26;
      const g = ctl.goal;
      const next =
        e.key === 'ArrowLeft' ? { ...g, yaw: g.yaw + step } :
        e.key === 'ArrowRight' ? { ...g, yaw: g.yaw - step } :
        e.key === 'ArrowUp' && tilt ? { ...g, pitch: g.pitch + step * 0.6 } :
        e.key === 'ArrowDown' && tilt ? { ...g, pitch: g.pitch - step * 0.6 } :
        (e.key === '+' || e.key === '=') && zoom ? { ...g, zoom: g.zoom * 1.2 } :
        e.key === '-' && zoom ? { ...g, zoom: g.zoom / 1.2 } :
        e.key === '0' || e.key === 'Home' ? { ...POSTER_ANGLE, zoom: 1 } : null;
      if (!next) return;
      e.preventDefault();
      ctl.velocity = 0;
      ctl.goal = clampOrbit(next);
      touch();
      ctl.emit();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', moveP);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('keydown', key);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', moveP);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('keydown', key);
    };
  }, [ref, ctl, tilt, zoom, onTouch]);
}
