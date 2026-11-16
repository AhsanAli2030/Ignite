'use client';

/**
 * Pointing at Studio's own screen (docs/superpowers/specs/2026-11-15-pointing-design.md, "The flow"): the person points at a piece (a map page,
 * section, record or note, a brief sentence, a mention, a failed run's card) and what they say next is about it. All of it is here: the crosshair,
 * the one outline, the keys, the pick and the target. The character is only told where to go (`cinder.point`, else `work`); with Cinder as the
 * body there is no drop, and the crosshair works the same.
 *
 * Aiming: the piece under the pointer is outlined at once (never a travel between pieces) and its own clicks and hovers do not fire. The outline is
 * one fixed, click-through element under the character's layer; a frame loop keeps it on the piece through scroll, resize and pan while there is
 * a piece to keep it on. A piece is found again by its key, so a map that was drawn again keeps the target; one that is not there any more makes the
 * target `gone`, and the request goes without it.
 */
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { Target } from 'studio-shared';
import { LIVE_HIT, type CinderApi } from '@/hooks/use-cinder';
import type { Tab } from '../frame/phone-tabs';
import './pointing.css';

/** The pieces with an identity: map pieces and the failed run's card (`data-key`), brief sentences, mentions. */
const PIECE = '[data-key], .k-briefpiece[data-line][data-bind], .k-mention[data-ref]';
/** What stays the page's own while aiming: the character in hand (to drop it on a piece), the phone's tabs, and what ends it (the Point button, the finger's Cancel). */
const OURS = `${LIVE_HIT}, .s-tabs, .k-composer__point, .s-point-hint`;
const LAYERS = '.k-creature-layer, .k-cinder-layer';
const LABEL_MAX = 80;
const HINT = 'Pointing. Move over a piece, or Tab to step through them. Enter picks, Esc leaves.';
/** Events the pieces would answer: while aiming they are not delivered (capture phase, before anything else hears them). */
const QUIET = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'auxclick', 'contextmenu', 'dragstart', 'selectstart', 'pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'mouseover', 'mouseout', 'mouseenter', 'mouseleave'];

const narrow = () => matchMedia('(max-width: 760px)').matches;   // frame.css: the conversation and the panel are tabs
const clip = (s: string) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > LABEL_MAX ? `${t.slice(0, LABEL_MAX - 1).trimEnd()}…` : t; };
const labelOf = (el: HTMLElement) => clip(el.dataset.label ?? (el.matches('.k-briefpiece') ? el.querySelector('.k-briefpiece__text') : el)?.textContent ?? '');
const identity = (el: Element): { piece: string; bind?: string } =>
  el.matches('.k-mention') ? { piece: `ref:${el.getAttribute('data-ref')}` }
  : el.matches('.k-briefpiece') ? { piece: `line:${el.getAttribute('data-line')}`, bind: el.getAttribute('data-bind') ?? undefined }
  : { piece: el.getAttribute('data-key')! };
/** A piece by its key, or none: a sentence or mention is the first with that id or ref (a mention named twice is found where it is named first). */
const find = (piece: string): Element | null => {
  const [kind, ...rest] = piece.split(':'), id = CSS.escape(rest.join(':'));
  return document.querySelector(kind === 'ref' ? `.k-mention[data-ref="${id}"]` : kind === 'line' ? `.k-briefpiece[data-line="${id}"]` : `[data-key="${CSS.escape(piece)}"]`);
};
/** The piece at a point, looking through the character (it is carried under the pointer) and the outline. */
const pieceAt = (x: number, y: number) => document.elementsFromPoint(x, y).find((e) => !e.closest(LAYERS))?.closest<HTMLElement>(PIECE) ?? null;
/** A piece that can be stepped to: drawn, and not one the map has not drawn yet. */
const usable = (el: Element) => el.checkVisibility({ checkVisibilityCSS: true }) && !el.closest('[data-state="off"], [inert]');
/** The panes a piece scrolls in: they clip its outline. */
const clipping = (el: Element) => {
  const out: Element[] = [];
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflow)) out.push(p);
  return out;
};
/** A dialog or the command menu is open (one that is closed stays in the page, inert). */
const modalOpen = () => [...document.querySelectorAll('[aria-modal="true"]')].some((m) => m.checkVisibility() && !m.closest('[inert]'));
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

type Input = {
  /** Pointing is offered: the composer is on (not mode `none`). */
  on: boolean;
  cinder: CinderApi | null;
  /** The project's mood: a body that cannot point goes to the piece in it, not in a working one. */
  mood: CinderMood | null;
  /** The cursor goes to the composer. */
  focus: () => void;
  /** The phone's tab as it was asked for (null: the status's own): aiming shows the panel, a pick comes back to the conversation. */
  tab: Tab | null;
  setTab: (t: Tab | null) => void;
};
type Ui = { aiming: (v: boolean) => void; target: (t: Target | null) => void; gone: (v: boolean) => void };

/** Everything that happens outside React's render: the state is `s`, what React draws is told through `ui`. Made once per page. */
function makePointer(ui: Ui) {
  const P = { current: null as unknown as Input };   // what the page last said (`put`): read by events, which come after it has
  const s = {
    aiming: false, lit: null as HTMLElement | null, target: null as Target | null, held: null as Element | null, gone: false, was: undefined as Tab | null | undefined,
    x: 0, y: 0, raf: 0, last: 0, at: null as Element | null, chain: [] as Element[], key: '', covered: false, coverAt: 0,
    outline: null as HTMLElement | null, status: null as HTMLElement | null, pop: null as KilnSpring | null,
  };

  const say = (text: string) => { if (s.status) s.status.textContent = text; };
  const wake = () => { if (!s.raf) { s.last = performance.now(); s.raf = requestAnimationFrame(frame); } };
  const setLit = (el: HTMLElement | null) => {
    if (el === s.lit) return;
    s.lit = el;
    say(el ? labelOf(el) : '');   // polite: each piece that lights is said
    wake();
  };
  const aimAt = (x: number, y: number) => { s.x = x; s.y = y; setLit(pieceAt(x, y)); };
  /** The character is in a hand and could be dropped on a piece (only the creature has a hand that points). */
  const carrying = () => !!P.current.on && !!P.current.cinder?.point && P.current.cinder.state().mode === 'drag';
  /** The target's element: the one it had, else the piece with its key (a map drawn again keeps it); none when it has left the document. */
  const mine = () => (s.target ? (s.held?.isConnected ? s.held : (s.held = find(s.target.piece!))) : null);

  /** The outline: on what is lit, else on the target; inflated by the focus ring's offset, with the piece's radius, clipped to the panes it scrolls in. */
  function draw(el: Element | null, dt: number, now: number) {
    const o = s.outline!, pop = s.pop;
    if (pop && !pop.settled()) pop.step(dt);
    const r = el?.getBoundingClientRect();
    if (!el || !r || !(r.width + r.height)) { o.removeAttribute('data-on'); return; }
    const fresh = el !== s.at;
    if (fresh) { s.at = el; s.chain = clipping(el); o.style.setProperty('--r', `${parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0}px`); }
    let pl = -Infinity, pt = -Infinity, pr = Infinity, pb = Infinity;
    for (const c of s.chain) { const q = c.getBoundingClientRect(); pl = Math.max(pl, q.left); pt = Math.max(pt, q.top); pr = Math.min(pr, q.right); pb = Math.min(pb, q.bottom); }
    // on when some of it is in view and nothing is over it: a zoom drawn over the map covers the piece it was pointed at, and its outline would float on that
    if (s.lit) s.covered = false;
    else if (fresh || now - s.coverAt > 120) {   // asked a few times a second, not every frame
      const cx = (Math.max(r.left, pl) + Math.min(r.right, pr)) / 2, cy = (Math.max(r.top, pt) + Math.min(r.bottom, pb)) / 2;
      s.coverAt = now; s.covered = !el.contains(document.elementsFromPoint(cx, cy).find((e) => !e.closest(LAYERS)) ?? null);
    }
    o.toggleAttribute('data-on', r.right > pl && r.left < pr && r.bottom > pt && r.top < pb && !s.covered);
    o.dataset.state = s.lit ? 'aim' : 'picked';
    const x = r.left - 4, y = r.top - 4, w = r.width + 8, h = r.height + 8, k = (pop?.value ?? 100) / 100;
    const key = [x, y, w, h, pl, pt, pr, pb, k].map((v) => v.toFixed(2)).join();
    if (key === s.key) return;
    s.key = key;
    o.style.width = `${w}px`; o.style.height = `${h}px`;
    o.style.transform = `translate3d(${x}px,${y}px,0) scale(${k})`;
    o.style.clipPath = `inset(${Math.max(0, pt - y)}px ${Math.max(0, x + w - pr)}px ${Math.max(0, y + h - pb)}px ${Math.max(0, pl - x)}px)`;
  }
  /** The character is still where pointing at `el` left it, or at home: no run's driver has taken it somewhere else. `was`: the element it had (it may have left the document). */
  const keeps = (el: Element, was?: Element | null) => { const w = P.current.cinder?.state().work; return !w || w === was || w.contains(el); };
  /** The character goes to a piece and points (the creature), or works on it in the project's own mood (Cinder). */
  const go = (el: Element) => {
    const c = P.current.cinder;
    if (c) void (c.point ? c.point(el) : c.work(el, { mood: P.current.mood ?? 'idle' }));
  };
  function frame(now: number) {
    s.raf = 0;
    if (!s.outline) return;   // the page is gone
    const dt = Math.min((now - s.last) / 1000, .05);
    s.last = now;
    const was = s.held, el = mine();
    if (was && el && el !== was && keeps(el, was)) go(el);   // the piece was drawn again (a map lit by the pointer): the character points at the new one, not home
    if (s.target && !el !== s.gone) { s.gone = !el; ui.gone(s.gone); }   // none: its piece is not in the document, and the target is gone
    draw(s.lit ?? el, dt, now);
    if (s.lit || s.target || (s.pop && !s.pop.settled())) s.raf = requestAnimationFrame(frame);
  }

  /** Aiming ends: the character is back in the project's mood. `restore`: nothing was picked (Esc, Cancel), so the tab is as it was and it points at the old target again. */
  const end = (restore: boolean) => {
    if (!s.aiming) return;
    s.aiming = false; ui.aiming(false);
    document.documentElement.removeAttribute('data-aiming');
    setLit(null); say('');
    const { cinder, mood, setTab } = P.current;
    cinder?.mood(mood ?? 'idle');
    if (restore) { if (s.was !== undefined) setTab(s.was); const el = mine(); if (el) go(el); }
    s.was = undefined;
  };
  const start = () => {
    const p = P.current;
    if (!p.on || s.aiming) return;
    // what the pointer is over lets go of it first (a map piece it lit, a tooltip): the real leaves are held back from here on
    for (const el of document.querySelectorAll(':hover')) for (const t of ['pointerleave', 'mouseleave']) el.dispatchEvent(new PointerEvent(t, { pointerType: 'mouse' }));
    s.aiming = true; ui.aiming(true);
    document.documentElement.setAttribute('data-aiming', '');
    if (narrow()) { s.was = p.tab; p.setTab('panel'); }
    if (typing(document.activeElement)) (document.activeElement as HTMLElement).blur();   // nothing is typed while aiming
    if (p.cinder) { p.cinder.mood('listening'); if (s.target) void p.cinder.home(); }   // the character attends to the hunt, eyes on the pointer (an old target is pointed at again if nothing is picked)
    say(HINT);
    wake();
  };
  const drop = () => { s.target = s.held = null; s.gone = false; ui.target(null); ui.gone(false); wake(); };
  /** A pick: the target is the piece, the character goes to it and points, the composer takes the cursor. */
  const pick = (el: HTMLElement) => {
    const p = P.current;
    s.target = { surface: 'studio', ...identity(el), label: labelOf(el) };
    s.held = el; s.gone = false;
    ui.target(s.target); ui.gone(false);
    end(false);
    if (narrow()) p.setTab('chat');
    if (s.pop && !matchMedia('(prefers-reduced-motion: reduce)').matches) { s.pop.set(103.5); s.pop.to(100); }   // the outline settles onto it
    wake();
    go(el);
    requestAnimationFrame(() => p.focus());   // after the tab has changed: the composer is drawn
  };
  /** The words that go with it are sent: it goes with them, and the character works on its piece until the run's own drivers move it. `ran`: a request that makes no run (a brief edit) ends the work. */
  const sent = (ran?: Promise<unknown>) => {
    if (!s.target) return;
    const el = mine(), { cinder } = P.current;
    drop();
    if (!cinder) return;
    if (!el) { void cinder.home(); return; }
    const at = cinder.state().work;   // where it stands to point (a section's page); none: there was no room to show itself, it points from home
    if (at) void cinder.work(at); else { void cinder.home(); cinder.mood('working'); }
    void ran?.then(() => {
      if (s.target || !keeps(el, at)) return;   // a target is back (the edit did not go) or another is picked: it points, it does not go home
      cinder.mood(P.current.mood ?? 'idle');
      void cinder.react('nod').then(() => cinder.home());
    });
  };
  /** What goes with a request: the target, unless its piece has left the document (the chip says so, and the request goes without). */
  const take = () => (mine() ? s.target ?? undefined : undefined);
  /** The chip is removed: the character goes home, unless it has gone to work on something else. */
  const clear = () => {
    const el = s.held, { cinder } = P.current;
    drop();
    if (el && cinder && keeps(el)) void cinder.home();
  };
  /** The request that carried it did not go: it is back, as it was picked (the chip, the outline, the character pointing), unless another has been picked since. Its piece may have left meanwhile: it is `gone`, and says so. */
  const restore = (t: Target) => {
    if (s.target || !P.current.on) return;
    s.target = t; s.held = find(t.piece!); s.gone = !s.held;
    ui.target(t); ui.gone(s.gone);
    if (s.held) go(s.held);
    wake();
  };
  const reset = () => { end(false); if (s.target) drop(); };

  /** The outline, the live region and the listeners: while the page is there. */
  const mount = () => {
    s.pop = window.Kiln?.motion ? window.Kiln.motion.spring({ value: 100, response: .3 }) : null;   // in percent: a spring is settled within .05 of its unit, which is 5 % of a scale
    const o = s.outline = document.createElement('div'), st = s.status = document.createElement('div');
    o.className = 's-point'; o.setAttribute('aria-hidden', 'true');
    st.className = 'k-sr'; st.setAttribute('role', 'status'); st.setAttribute('aria-live', 'polite');
    document.body.append(o, st);

    const ours = (e: Event) => !!(e.target as Element | null)?.closest?.(OURS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '.' && P.current.on && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(e.target) && !modalOpen()) {
        e.preventDefault(); e.stopPropagation();
        if (s.aiming) end(true); else start();
        return;
      }
      if (!s.aiming) return;
      if (e.metaKey || e.ctrlKey || e.altKey) { end(true); return; }   // a shortcut (⌘K, ⌘\) is for the page: aiming ends and it goes on
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(true); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (s.lit) pick(s.lit); }
      else if (e.key === 'Tab') {   // the pieces in document order
        e.preventDefault(); e.stopPropagation();
        const all = [...document.querySelectorAll<HTMLElement>(PIECE)].filter(usable), at = s.lit ? all.indexOf(s.lit) : -1, d = e.shiftKey ? -1 : 1;
        const next = all[at < 0 ? (d > 0 ? 0 : all.length - 1) : (at + d + all.length) % all.length];
        if (next) { next.scrollIntoView({ block: 'nearest', inline: 'nearest' }); setLit(next); }
      }
    };
    const onMove = (e: PointerEvent) => {
      if (s.aiming || carrying()) aimAt(e.clientX, e.clientY);
      else if (s.lit) setLit(null);   // the character is let go
    };
    const onScroll = () => { if (s.lit) aimAt(s.x, s.y); };   // what is under a pointer that has not moved changes as the page scrolls
    const quiet = (e: Event) => {
      if (!s.aiming || ours(e)) return;
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      if (e.type === 'pointerdown' && (e as PointerEvent).pointerType === 'touch') aimAt((e as PointerEvent).clientX, (e as PointerEvent).clientY);   // a finger has no hover: lit under it as it lands
    };
    const onClick = (e: MouseEvent) => {
      if (!s.aiming || ours(e)) return;
      e.stopPropagation(); e.preventDefault();
      const el = e.detail ? pieceAt(e.clientX, e.clientY) : null;   // a click made by a key (Enter on a button) is not a pick: Enter is
      if (el) pick(el);
    };
    const onUp = () => { if (!s.aiming && s.lit) setLit(null); };
    addEventListener('keydown', onKey, true);
    document.addEventListener('pointermove', onMove as EventListener, { capture: true, passive: true });
    addEventListener('pointerup', onUp, true);
    addEventListener('scroll', onScroll, { capture: true, passive: true });
    for (const t of QUIET) addEventListener(t, quiet, true);
    addEventListener('click', onClick as EventListener, true);
    return () => {
      removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointermove', onMove as EventListener, true);
      removeEventListener('pointerup', onUp, true);
      removeEventListener('scroll', onScroll, true);
      for (const t of QUIET) removeEventListener(t, quiet, true);
      removeEventListener('click', onClick as EventListener, true);
      cancelAnimationFrame(s.raf); s.raf = 0;
      document.documentElement.removeAttribute('data-aiming');
      o.remove(); st.remove(); s.outline = s.status = null;
    };
  };
  /** Dropped on a piece: a pick, and the character lands on it (the creature asks when it is let go; Cinder never does). */
  const drive = (cinder: CinderApi | null, on: boolean) => {
    if (!cinder || !on) return;
    cinder.onDrop = (x, y) => { const el = pieceAt(x, y); if (el) pick(el); return el; };
    return () => { cinder.onDrop = undefined; };
  };
  return { start, stop: () => end(true), clear, take, sent, restore, reset, mount, drive, put: (i: Input) => { P.current = i; } };
}

export type Pointing = ReturnType<typeof usePointing>;

export function usePointing(input: Input & { /** Another project starts clean. */ slug: string }) {
  const [aiming, setAiming] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [gone, setGone] = useState(false);
  const [pointer] = useState(() => makePointer({ aiming: setAiming, target: setTarget, gone: setGone }));
  useLayoutEffect(() => pointer.put(input));
  const { cinder, on, slug } = input;
  useEffect(() => pointer.mount(), [pointer]);
  useEffect(() => pointer.drive(cinder, on), [pointer, cinder, on]);
  useEffect(() => () => pointer.reset(), [pointer, on, slug]);   // no composer, or another project: nothing is pointed at
  const { start, stop, clear, take, sent, restore } = pointer;
  return useMemo(() => ({ aiming, target, gone, start, stop, clear, take, sent, restore }), [aiming, target, gone, start, stop, clear, take, sent, restore]);
}
