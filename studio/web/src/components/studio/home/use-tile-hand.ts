'use client';

/**
 * A tile's hand (and an Archived row's): what the pointer, a finger and the arrow keys do to it. Kiln's fluid rules, on Kiln.motion:
 * - the press answers at once (the picture presses in); the hovered tile alone leans toward the pointer (fine pointers only);
 * - moving the pointer across the picture steps through the project's pages; leaving goes back to the cover; ← and → do the same, without animating;
 * - 6px of travel (a finger: held still for 350ms first, so the page still scrolls under one that moves) picks it up. It is carried 1:1,
 *   keeping the grab offset, and swings a little with its speed, as one card (the picture, its name and its status, on a surface of their own: tile.css). A tile wider than `MAX_W`
 *   (less on a phone) shrinks toward the point it was taken by, so that it does not hide the tray and Gather, and grows back as it goes home. The page scrolls under it near its top and bottom edge;
 * - let go over Gather or the archive tray, or flung so that it would end there or fly through it (`project`), it is dropped there; anywhere else it springs
 *   home with the speed it was let go with. Every phase can be taken again in the middle: a press on a tile in flight goes on from where it is drawn;
 * - a press that was held and not moved opens the tile's menu (the touch path to everything a drag does).
 * While the tile is in the air the list holds still (`carry`); where it lands is where the list now says it belongs (`land`).
 * Reduced motion: no lean, swing or travel: it follows the hand, and fades home.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { cinderNow } from '@/hooks/use-cinder';
import { carry, land, takeLanding, targetAt, targetOnWay, trayBox, type Landing } from './carry';
import { reducedMotion } from '@/lib/reduced-motion';

const SLOP = 6;           // px of travel before a pointer picks the tile up
const HOLD = 350;         // ms a finger holds still before it picks the tile up
const HOLD_SLOP = 10;     // px a finger may move while it holds: further is a scroll
const FLICK = 300;        // px/s: a release slower than this is a placing, not a throw
const WALK_SLOP = 8;      // px of travel in a tile before it steps through its pages (a pointer that only arrives does not change the cover)
const PRESS = 0.975;
const LIFT = 1.04;
const MAX_W = 320;        // px: the widest a carried tile is (a phone: no more than this share of the window)
const PHONE = 0.62;
const EDGE = 80;          // px from the top or bottom of the window where a carried tile scrolls the page
const SCROLL = 900;       // px/s the page scrolls at the very edge
const SPRING = { damping: 0.8, response: 0.42 };   // home: after a throw, it overshoots a little
const reduced = () => reducedMotion();
const fine = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const within = (r: DOMRect, x: number, y: number) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

/** Where it was dropped. `out`: an Archived row let go outside its list. */
export type Drop = 'tray' | 'gather' | 'out';
export type HandOptions = {
  slug: string;
  name: string;
  /** A row of the Archived list: it is carried out of `keep` (the list), not onto the tray. */
  archived?: boolean;
  keep?: RefObject<HTMLElement | null>;
  /** What leans, presses in and swings: the picture's frame (a row has none: it presses in itself). */
  frame?: RefObject<HTMLElement | null>;
  /** Degrees of lean at the edge of the picture (none: it does not lean), how far it presses in on a press and how far it lifts when it is held. */
  lean?: number;
  press?: number;
  lift?: number;
  /** The pages: the area whose width they share, how many there are, which one is shown (null: the cover), and how to show another. */
  walk?: { pic: RefObject<HTMLElement | null>; n: number; at: number | null; cover: number; step: (i: number | null, key: boolean) => void };
  /** A drop: `tray` and `out` resolve true once it is done (the tile is gone then), false when it was refused (the tile comes back) and `gone` when its project is not there any more (the tile goes). */
  drop: (where: Drop) => Promise<boolean | 'gone'> | void;
  /** A held press that did not move: open the menu. */
  menu: () => void;
  hover?: (on: boolean) => void;
};

export function useTileHand(root: RefObject<HTMLElement | null>, opts: HandOptions) {
  const o = useRef(opts);
  const arrive = useRef<(l: NonNullable<ReturnType<typeof takeLanding>>) => void>(() => {});
  useLayoutEffect(() => { o.current = opts; });

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const M = window.Kiln.motion;
    const pos = M.point({ x: 0, y: 0, ...SPRING });
    // an effect that runs again on the same element (Strict Mode, hot reload) finds it where it was drawn: it goes on from there
    const was = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(el.style.transform);
    if (was) pos.set(parseFloat(was[1]), parseFloat(was[2]));
    const rx = M.spring({ response: 0.3, damping: 0.7 }), ry = M.spring({ response: 0.3, damping: 0.7 });
    const sw = M.spring({ response: 0.3, damping: 0.6 }), sc = M.spring({ value: 1, response: 0.26, damping: 0.7 });
    const sk = M.spring({ value: 1, response: 0.3, damping: 0.85 });   // how much the tile is shrunk while it is carried
    const trk = M.tracker();
    type Down = { id: number; type: string; x: number; y: number; bx: number; by: number; sy: number; lx: number; ly: number };
    const s = { down: null as Down | null, dragging: false, picked: false, hover: false, walking: false, enter: [0, 0], lastStep: -1, hold: 0, stop: null as null | (() => void), suppress: false, pending: false, attendAt: 0, fade: 0, origin: null as [number, number] | null };
    const frame = () => o.current.frame?.current ?? null;
    // the whole tile is one card in the hand: moved, swung and shrunk about the point it was taken by (`s.origin`, in the tile's own box); its picture alone leans and lifts
    const draw = () => {
      el.style.transform = pos.x.value || pos.y.value || sw.value || sk.value !== 1
        ? `translate3d(${pos.x.value.toFixed(2)}px, ${pos.y.value.toFixed(2)}px, 0)${sw.value ? ` rotate(${sw.value.toFixed(3)}deg)` : ''}${sk.value !== 1 ? ` scale(${sk.value.toFixed(4)})` : ''}` : '';
      const f = frame();
      if (f) f.style.transform = rx.value || ry.value || sc.value !== 1
        ? `perspective(900px) rotateX(${rx.value.toFixed(3)}deg) rotateY(${ry.value.toFixed(3)}deg) scale(${sc.value.toFixed(4)})` : '';
    };
    /** The tile's box where the list has laid it out, whatever it is carrying (its transform is not part of that). */
    const layoutBox = () => {
      const t = el.style.transform;
      el.style.transform = 'none';
      const r = el.getBoundingClientRect();
      el.style.transform = t;
      return r;
    };
    /** The tile under the hand: the pointer's offset from where it was grabbed, the page's scroll since, and the page scrolled by a hand near its edge. */
    const place = (dt = 0) => {
      const d = s.down;
      if (!d || !s.dragging) return;
      if (dt) {
        const k = d.ly < EDGE ? -(EDGE - d.ly) / EDGE : d.ly > innerHeight - EDGE && carry.now()?.over !== 'tray' ? (d.ly - (innerHeight - EDGE)) / EDGE : 0;
        if (k) scrollBy(0, k * SCROLL * dt);
      }
      pos.x.value = pos.x.target = d.bx + (d.lx - d.x);
      pos.y.value = pos.y.target = d.by + (d.ly - d.y) + (scrollY - d.sy);
      if (dt) swing();   // a hand that has stopped lets the swing go: it settles (a tile held still is not left tilted by the last move)
    };
    /** The swing and the lean follow the speed of the hand (nothing with reduced motion). */
    const swing = () => {
      if (reduced()) return;
      const [vx, vy] = trk.velocity(performance.now());
      sw.to(clamp(vx / 80, -9, 9)); ry.to(clamp(vx / 90, -9, 9)); rx.to(clamp(-vy / 110, -8, 8));
    };
    const step = (dt: number) => {
      place(dt);
      if (!s.dragging) pos.step(dt);
      const more = [rx.step(dt), ry.step(dt), sw.step(dt), sc.step(dt), sk.step(dt)].some(Boolean) || !pos.settled();
      draw();
      if (!more && !s.dragging && !s.pending && sk.value === 1) {   // (one that is faded out shrunk, with reduced motion, is not home yet)
        el.removeAttribute('data-lift');
        el.style.transformOrigin = ''; s.origin = null;
        const f = frame();
        if (f) f.style.transformOrigin = '';
      }
      return more || s.dragging;
    };
    const kick = () => { s.stop ??= M.run((dt) => { const keep = step(dt); if (!keep) s.stop = null; return keep; }); };
    if (was) { pos.to(0, 0); kick(); }
    const rest = () => { rx.to(0); ry.to(0); sw.to(0); sc.to(1); kick(); };
    /** Where the tile is drawn and how it is held, for the tile that is home when the list has laid out (see `arrive`): its box's corner as it is carried, not the corner of what is drawn. */
    const landing = (vx: number, vy: number): Landing => {
      const r = layoutBox();
      return { slug: o.current.slug, name: o.current.name, left: r.left + pos.x.value, top: r.top + pos.y.value, vx, vy, k: sk.value, rot: sw.value, origin: s.origin };
    };
    const unfade = () => { clearTimeout(s.fade); el.style.transition = ''; el.style.opacity = ''; };

    /* ---------- the pages and the lean ---------- */
    const walkTo = (e: PointerEvent) => {
      const w = o.current.walk, r = w?.pic.current?.getBoundingClientRect();
      if (!w || !r || w.n < 2 || !within(r, e.clientX, e.clientY)) return;
      if (!s.walking && Math.hypot(e.clientX - s.enter[0], e.clientY - s.enter[1]) < WALK_SLOP) return;
      s.walking = true;
      const i = Math.floor(clamp((e.clientX - r.left) / r.width, 0, 0.9999) * w.n);
      if (i !== s.lastStep) { s.lastStep = i; w.step(i, false); el.setAttribute('data-walk', ''); }
    };
    const leanTo = (e: PointerEvent) => {
      const f = frame();
      if (!f || !o.current.lean || !fine() || reduced()) return;
      const r = f.getBoundingClientRect(), a = o.current.lean ?? 0;
      ry.to(clamp((e.clientX - r.left) / r.width - 0.5, -0.5, 0.5) * 2 * a);
      rx.to(-clamp((e.clientY - r.top) / r.height - 0.5, -0.5, 0.5) * 2 * a * 0.8);
      kick();
    };
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      s.hover = true; s.walking = false; s.lastStep = -1; s.enter = [e.clientX, e.clientY];
      o.current.hover?.(true);
    };
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      s.hover = false; s.walking = false; s.lastStep = -1;
      o.current.hover?.(false);
      if (s.down) return;   // held: it stays as it is until it is let go
      rx.to(0); ry.to(0); kick();
      o.current.walk?.step(null, false);
      el.removeAttribute('data-walk');
    };

    /* ---------- the hand ---------- */
    const hold = () => {
      s.picked = true;
      el.setAttribute('data-pick', ''); el.setAttribute('data-lift', '');
      if (!reduced()) { sc.to(o.current.lift ?? LIFT); kick(); }
    };
    const startDrag = (e: PointerEvent, d: Down) => {
      s.dragging = true; s.picked = false; s.suppress = true;
      clearTimeout(s.hold);
      o.current.hover?.(false);   // the list is held for the carry now: it is not held for the pointer as well
      unfade();
      // picked up in the middle of a spring: it goes on from where it is drawn
      pos.set(pos.x.value, pos.y.value);
      d.bx = pos.x.value; d.by = pos.y.value; d.x = e.clientX; d.y = e.clientY; d.sy = scrollY; d.lx = e.clientX; d.ly = e.clientY;
      // taken by this point of its own box (a tile caught in the air keeps the point it was taken by: it goes on from where it is drawn)
      const box = layoutBox();
      s.origin ??= [clamp(e.clientX - box.left - pos.x.value, 0, box.width), clamp(e.clientY - box.top - pos.y.value, 0, box.height)];
      el.style.transformOrigin = `${s.origin[0]}px ${s.origin[1]}px`;
      if (!o.current.archived) {   // a row of the Archived list is a row: it is not shrunk
        const to = Math.min(1, Math.min(MAX_W, innerWidth * PHONE) / box.width);
        if (reduced()) sk.set(to); else sk.to(to);
      }
      trk.reset();
      el.setAttribute('data-carry', ''); el.setAttribute('data-lift', ''); el.removeAttribute('data-pick'); el.removeAttribute('data-walk');
      o.current.walk?.step(null, false);
      const f = frame();
      if (f && !reduced()) {   // it hangs from where it was taken
        const r = f.getBoundingClientRect();
        f.style.transformOrigin = `${clamp(e.clientX - r.left, 0, r.width)}px ${clamp(e.clientY - r.top, 0, r.height)}px`;
        sc.to(o.current.lift ?? LIFT);
      }
      if (e.pointerType !== 'touch') { try { el.setPointerCapture(e.pointerId); } catch { /* it is gone already */ } }
      carry.begin(o.current.slug, !!o.current.archived);
      kick();
    };
    const onDown = (e: PointerEvent) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || s.down || s.pending) return;
      if ((e.target as Element).closest('.k-menu-anchor')) return;   // the menu's own button and panel
      if (carry.now() && carry.now()!.slug !== o.current.slug) return;   // another is in the air
      unfade();
      const t = e.pointerType === 'touch';
      s.down = { id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY, bx: pos.x.value, by: pos.y.value, sy: scrollY, lx: e.clientX, ly: e.clientY };
      s.picked = false;
      trk.reset(); trk.push(e.timeStamp, e.clientX, e.clientY);
      pos.set(pos.x.value, pos.y.value);   // a spring in flight is taken where it is drawn
      if (!reduced()) { sc.to(o.current.press ?? PRESS); kick(); }
      if (t) s.hold = window.setTimeout(hold, HOLD);
      if (pos.x.value || pos.y.value) el.setAttribute('data-lift', '');
      // the press is followed on the window: a pointer that leaves the tile before it has picked it up is still the hand that holds it
      addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onCancel);
    };
    const onHover = (e: PointerEvent) => { if (!s.down && e.pointerType !== 'touch') { leanTo(e); if (!(e.target as Element).closest('.k-menu-anchor')) walkTo(e); } };
    const onMove = (e: PointerEvent) => {
      const d = s.down;
      if (!d || e.pointerId !== d.id) return;
      d.lx = e.clientX; d.ly = e.clientY;
      trk.push(e.timeStamp, e.clientX, e.clientY);
      const far = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      if (!s.dragging) {
        if (d.type === 'touch' && !s.picked) { if (far > HOLD_SLOP) clearTimeout(s.hold); return; }   // a finger that moves before the hold is scrolling the page
        if (far > SLOP) startDrag(e, d); else return;
      }
      place();
      swing();
      draw();
      const over = targetAt(e.clientX, e.clientY, !!o.current.archived);
      carry.over(over);
      if (o.current.archived) { const k = o.current.keep?.current?.getBoundingClientRect(); el.toggleAttribute('data-out', !over && !!k && !within(k, e.clientX, e.clientY)); }   // a row taken out of its list says it would be restored
      const g = !over && e.timeStamp - s.attendAt > 200 && document.querySelector('.k-cinder-layer:not([hidden]), .k-creature-layer:not([hidden])');
      if (g) { s.attendAt = e.timeStamp; cinderNow()?.attend(el, 500); }   // it looks at the tile that is carried
    };

    /** Springs home from where it is drawn, with the speed it was let go at; the list may lay out again first (`land`). */
    const home = (vx: number, vy: number) => {
      land(landing(vx, vy));
      if (reduced()) { el.style.transition = 'opacity var(--dur-exit) ease'; el.style.opacity = '0'; }
      carry.end();
    };
    /** It goes into the tray (or, a restored row, out of its list): drawn there and faded, and asked to be done; if it is refused it comes back. */
    const into = async (where: 'tray' | 'out') => {
      s.pending = true;
      el.setAttribute('data-pending', '');
      const t = trayBox(), r = el.getBoundingClientRect();
      if (!reduced()) {
        if (where === 'tray' && t) { pos.to(pos.x.value + (t.left + t.width / 2 - (r.left + r.width / 2)), pos.y.value + (t.top + t.height / 2 - (r.top + r.height / 2))); }
        sc.to(0.5);
      }
      el.style.transition = 'opacity var(--dur-base) ease'; el.style.opacity = '0';
      kick();
      let done: boolean | 'gone' = false;
      try { done = (await o.current.drop(where)) ?? false; } catch { done = false; }
      // done: the list takes it away. Until it has, it stays as it is, faded and taking no pointer: one that could be come onto in that moment
      // would be the tile under the pointer, which the list holds as it was (carry.ts), and it would never leave
      if (done) { carry.end(); return; }
      s.pending = false;
      el.removeAttribute('data-pending');
      // refused: it comes back from where it is drawn
      land(landing(0, 0));
      el.style.opacity = '';   // (it fades back in over the transition it faded out on)
      s.fade = window.setTimeout(() => { el.style.transition = ''; }, 300);
      sc.to(1); kick();
      carry.end();
    };
    const onUp = (e: PointerEvent, cancelled = false) => {
      const d = s.down;
      if (!d || e.pointerId !== d.id) return;
      clearTimeout(s.hold);
      s.down = null;
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onCancel);
      if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
      if (!s.dragging) {   // a press that carried nothing
        el.removeAttribute('data-pick');
        const was = s.picked;
        s.picked = false;
        pos.to(0, 0);   // a tile caught on its way home goes on
        rest();
        if (was && !cancelled) { o.current.menu(); s.suppress = true; setTimeout(() => { s.suppress = false; }, 80); }   // held and not moved: the menu (its click first: the one after it is not a visit)
        if (!s.hover) { o.current.walk?.step(null, false); el.removeAttribute('data-walk'); }   // the pointer went off the tile while it was pressed
        return;
      }
      s.dragging = false;
      el.removeAttribute('data-carry'); el.removeAttribute('data-out');
      setTimeout(() => { s.suppress = false; }, 80);
      const [vx, vy] = cancelled ? [0, 0] : trk.velocity(performance.now());
      const throwing = Math.hypot(vx, vy) > FLICK;
      const ex = d.lx + (throwing ? M.project(vx) : 0), ey = d.ly + (throwing ? M.project(vy) : 0);
      let where: Drop | null = cancelled ? null : targetAt(d.lx, d.ly, !!o.current.archived) ?? (throwing ? targetOnWay(d.lx, d.ly, ex, ey, !!o.current.archived) : null);
      if (!where && !cancelled && o.current.archived) {   // a row let go, or flung, outside its list is restored
        const k = o.current.keep?.current?.getBoundingClientRect();
        if (k && !(within(k, d.lx, d.ly) && within(k, ex, ey))) where = 'out';
      }
      rx.to(0); ry.to(0); sw.to(0); sc.to(1);
      if (!reduced()) sk.to(1);   // (with reduced motion it grows when it is home, as it fades in)
      if (where === 'tray' || where === 'out') { void into(where); return; }
      if (where === 'gather') void o.current.drop('gather');
      if (!reduced()) { pos.x.velocity = vx; pos.y.velocity = vy; pos.to(0, 0, SPRING); }
      home(vx, vy);
      kick();
    };
    arrive.current = (l) => {
      el.setAttribute('data-lift', '');
      if (reduced()) {   // it fades out where it was let go, and in at home: nothing travels
        const fadeIn = () => {
          pos.set(0, 0); sw.set(0); sk.set(1); draw(); kick();
          el.style.transition = 'opacity var(--dur-enter) ease'; el.style.opacity = '1';
          s.fade = window.setTimeout(() => { el.style.transition = ''; el.style.opacity = ''; el.removeAttribute('data-lift'); }, 300);
        };
        if (el.style.opacity === '0') s.fade = window.setTimeout(fadeIn, 180);   // (`home` began the fade: --dur-exit)
        else { el.style.transition = 'none'; el.style.opacity = '0'; requestAnimationFrame(fadeIn); }   // the list made the tile again, elsewhere
        return;
      }
      const r = layoutBox();   // where the list has laid it out
      s.origin = l.origin;
      if (l.origin) el.style.transformOrigin = `${l.origin[0]}px ${l.origin[1]}px`;
      sk.set(l.k); sk.to(1); sw.set(l.rot); sw.to(0);   // held as it was let go (a tile the list made again begins so), and settling from there
      pos.x.value = l.left - r.left; pos.y.value = l.top - r.top;
      pos.x.velocity = l.vx; pos.y.velocity = l.vy;
      pos.to(0, 0, SPRING);
      draw();
      kick();
    };

    /* ---------- keys, clicks, the rest ---------- */
    const onKey = (e: KeyboardEvent) => {
      const w = o.current.walk;
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d || !w || w.n < 2 || e.altKey || e.metaKey || e.ctrlKey || (e.target as Element).closest('.k-menu-anchor')) return;
      e.preventDefault();
      el.setAttribute('data-walk', '');
      w.step(clamp((w.at ?? w.cover) + d, 0, w.n - 1), true);
    };
    const onBlur = (e: FocusEvent) => { if (!el.contains(e.relatedTarget as Node | null)) { el.removeAttribute('data-walk'); if (o.current.walk?.at != null && !s.hover) o.current.walk.step(null, false); } };
    const onClick = (e: MouseEvent) => { if (s.suppress) { e.preventDefault(); e.stopPropagation(); } };   // a click that ends a carry is not a visit
    const onCancel = (e: PointerEvent) => onUp(e, true);
    const noScroll = (e: TouchEvent) => { if (s.dragging || s.picked) e.preventDefault(); };   // the finger that carries a tile does not scroll the page
    const onMenu = (e: Event) => { if (s.down?.type === 'touch' || s.picked || s.dragging) e.preventDefault(); };
    const onNative = (e: Event) => e.preventDefault();   // a link and its picture are dragged by this hand, not by the browser's

    el.addEventListener('pointerenter', onEnter); el.addEventListener('pointerleave', onLeave);
    el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onHover);
    el.addEventListener('keydown', onKey); el.addEventListener('focusout', onBlur);
    el.addEventListener('click', onClick, true); el.addEventListener('contextmenu', onMenu); el.addEventListener('dragstart', onNative);
    el.addEventListener('touchmove', noScroll, { passive: false });
    return () => {
      el.removeEventListener('pointerenter', onEnter); el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onHover);
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onCancel);
      el.removeEventListener('keydown', onKey); el.removeEventListener('focusout', onBlur);
      el.removeEventListener('click', onClick, true); el.removeEventListener('contextmenu', onMenu); el.removeEventListener('dragstart', onNative);
      el.removeEventListener('touchmove', noScroll);
      clearTimeout(s.hold); clearTimeout(s.fade);
      s.stop?.();
      if (carry.now()?.slug === o.current.slug && !s.pending) carry.end();
    };
  }, [root]);

  // it was let go in the air and the list has laid out again: it springs home from where it was drawn (a tile the list made again, because its project moved to another group, does too)
  useLayoutEffect(() => {
    const l = takeLanding(opts.slug);
    if (l) arrive.current(l);
  });
}
