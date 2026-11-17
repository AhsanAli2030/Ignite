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
 *
 * The running app is a piece too (the App view's framed preview, which `attach`es itself). Its pixels are not Studio's, so over it Studio does not look: it asks
 * the app (workspace/bridge.ts) what is under the pointer, and the app draws the outline itself; Studio draws the name tag, and the outline of the device for "this
 * page". What is picked there has no element in Studio's page, so the character is sent to an invisible one (the ghost) that Studio keeps over the part from the
 * part's box as the app reports it, as it scrolls and resizes. A part scrolled out of the frame leaves the ghost at the frame's edge nearest it, and a line there says so.
 * An app that cannot be pointed into (built before marks, or silent for 400 ms) is the page: "This page".
 * The character never covers text or a control, in the app either: the app says how much clear room there is above the part (`clear`), and the character is told it through
 * `cinder.clearance`, so it stands there only where it fits and points from home where it does not. A change that is under way keeps its part outlined (`working`) until it ends.
 * Over a phone's finger the app does not take the touch while aiming: a tap picks, a drag is passed to the app as a scroll (and, let go moving, a fling).
 */
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { Target } from 'studio-shared';
import { LIVE_HIT, type CinderApi } from '@/hooks/use-cinder';
import type { Tab } from '../frame/phone-tabs';
import { ANSWER_MS, type FromAppMsg, type Hit, type Rect } from './bridge';
import { clip, targetOf, toFrame, toStudio, wordsFor, type AppSurface } from './point-app';
import './pointing.css';

/** The pieces with an identity: map pieces and the failed run's card (`data-key`), brief sentences, mentions. */
const PIECE = '[data-key], .k-briefpiece[data-line][data-bind], .k-mention[data-ref]';
/** What stays the page's own while aiming: the character in hand (to drop it on a piece), the phone's tabs, and what ends it (the Point button, the finger's Cancel). */
const OURS = `${LIVE_HIT}, .s-tabs, .k-composer__point, .s-point-hint, .s-point-off`;
const LAYERS = '.k-creature-layer, .k-cinder-layer';
const HINT = 'Pointing. Move over a piece, or Tab to step through them. Enter picks, Esc leaves.';
const HINT_APP = ' The up and down arrows pick a larger or a smaller part of the app.';
const REBUILD = 'Built before pointing at parts, so I can only point at the page. Rebuild it to point at a button.';
/** Events the pieces would answer: while aiming they are not delivered (capture phase, before anything else hears them). */
const QUIET = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'auxclick', 'contextmenu', 'dragstart', 'selectstart', 'pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'mouseover', 'mouseout', 'mouseenter', 'mouseleave'];

const narrow = () => matchMedia('(max-width: 760px)').matches;   // frame.css: the conversation and the panel are tabs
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
/** What of an element can be seen: its box cut down by the panes that clip it and by the window. */
const visible = (el: Element) => {
  let l = 0, t = 0, r = innerWidth, b = innerHeight;
  for (const e of [el, ...clipping(el)]) { const q = e.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); r = Math.min(r, q.right); b = Math.min(b, q.bottom); }
  return { l, t, r, b };
};
const between = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
/** A dialog or the command menu is open (one that is closed stays in the page, inert). */
const modalOpen = () => [...document.querySelectorAll('[aria-modal="true"]')].some((m) => m.checkVisibility() && !m.closest('[inert]'));
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
/** The composer with nothing typed in it: its up and down arrows have no use there, so they are free for the app's wider and smaller parts. */
const emptyComposer = (t: EventTarget | null) => t instanceof HTMLTextAreaElement && t.classList.contains('k-composer__input') && !t.value;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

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
  /** The project: what is said once about it (an app that cannot be pointed into) is said once for each, and another project starts clean. */
  slug: string;
};
type Ui = { aiming: (v: boolean) => void; target: (t: Target | null) => void; gone: (v: boolean) => void };

/** Everything that happens outside React's render: the state is `s`, what React draws is told through `ui`. Made once per page. */
function makePointer(ui: Ui) {
  const P = { current: null as unknown as Input };   // what the page last said (`put`): read by events, which come after it has
  const s = {
    aiming: false, lit: null as HTMLElement | null, target: null as Target | null, held: null as Element | null, gone: false, was: undefined as Tab | null | undefined,
    x: 0, y: 0, px: -1, py: -1, raf: 0, last: 0, at: null as Element | null, chain: [] as Element[], key: '', covered: false, coverAt: 0,
    outline: null as HTMLElement | null, status: null as HTMLElement | null, pop: null as KilnSpring | null,
    // the running app
    app: null as AppSurface | null, unlisten: null as (() => void) | null,
    hit: null as Hit | null,   // what the app said is under the pointer (or stepped to): no element is the page
    n: 0, wn: 0, wait: 0, waitTimer: undefined as ReturnType<typeof setTimeout> | undefined, aimQ: false, aimed: false, pt: null as [number, number] | null,
    clear: null as [number, number][] | null,   // how far up there is clear room over the picked part's top edge, at points along it (frame px), as the app said
    fit: false,   // the ghost's top is the part's own top edge (it is in view): the app's room is what is over it
    working: false, ran: false, workTimer: undefined as ReturnType<typeof setTimeout> | undefined,   // the request went: the part stays outlined until the change ends
    touch: null as { id: number; x: number; y: number; at: number; vx: number; vy: number; far: number } | null, dragged: false,
    part: null as Rect | null,   // the picked part's box in the frame's pixels, as the app last said it; none: the whole page
    drop: null as [number, number] | null,   // where the character was let go, until the app has said what is there
    pageId: undefined as string | undefined,   // the page the pick was made on
    away: false, retrack: false, pieces: null as HTMLElement[] | null, dir: 1,   // the pieces of Studio's page a step in the app may come round to
    ghost: null as HTMLElement | null, tag: null as HTMLElement | null, pill: null as HTMLButtonElement | null, edge: '', told: false,
  };

  const say = (text: string) => { if (s.status) s.status.textContent = text; };
  const wake = () => { if (!s.raf) { s.last = performance.now(); s.raf = requestAnimationFrame(frame); } };
  const setLit = (el: HTMLElement | null) => {
    if (el === s.lit) return;
    s.lit = el;
    say(el ? labelOf(el) : '');   // polite: each piece that lights is said
    wake();
  };
  /** The character is in a hand and could be dropped on a piece (only the creature has a hand that points). */
  const carrying = () => !!P.current.on && !!P.current.cinder?.point && P.current.cinder.state().mode === 'drag';
  const isApp = () => s.target?.surface === 'app';
  /** The target's element: the one it had, else the piece with its key (a map drawn again keeps it); none when it has left the document. A part of the app has none: the app holds it. */
  const mine = () => (s.target && !isApp() ? (s.held?.isConnected ? s.held : (s.held = find(s.target.piece!))) : null);

  // ---- the running app
  const frameBox = () => { const f = s.app?.frame(); if (!f) return null; const r = f.getBoundingClientRect(); return { f, r, k: f.offsetWidth ? r.width / f.offsetWidth : 1 }; };
  const pageName = () => s.app?.page()?.title ?? 'This page';
  /** The point is on the framed app itself (not on a card, or Compare, drawn over it). */
  const overApp = (x: number, y: number) => {
    const f = s.app?.frame(), top = document.elementsFromPoint(x, y).find((e) => !e.closest(LAYERS));
    return !!f && !!top && !!f.parentElement?.contains(top);
  };
  /** The app can be pointed into: it is up, it answered, and says it has marks (version 2). */
  const speaks = () => !!s.app && s.app.bridge().ready && s.app.bridge().version >= 2;
  const post = (msg: Record<string, unknown>) => s.app?.bridge().post(msg);
  const appClear = (keep = false) => { if (s.aimed || !keep) post({ type: 'clear', keep }); s.aimed = false; };
  /** The line over the frame: why pointing into the app is off, or that the part is out of view (a button that shows it). */
  const pill = (kind: 'off' | 'away' | null, text = '') => {
    const p = s.pill; if (!p) return;
    if (!kind) { p.removeAttribute('data-on'); p.inert = true; return; }
    if (p.dataset.text !== text || p.dataset.kind !== kind) {
      p.dataset.text = text;
      const act = document.createElement('span');   // a line that shows the part: its words, and what pressing it does
      act.className = 's-point-off__act'; act.textContent = 'Show';
      p.replaceChildren(text, ...(kind === 'away' ? [act] : []));
      if (kind === 'away') p.setAttribute('aria-label', `${text}. Show it`); else p.removeAttribute('aria-label');
    }
    p.dataset.kind = kind; p.inert = kind === 'off'; p.setAttribute('data-on', '');
  };
  /** The reason pointing into the app is off no longer holds, or the pointer is not over it: the line goes (not the one about a part out of view). */
  const unsay = () => { if (s.pill?.dataset.kind === 'off' && !s.app?.off()) pill(null); };
  /** Said once for each project: the app cannot be pointed into at parts. */
  const rebuild = () => { if (s.told) return; s.told = true; P.current.cinder?.say(REBUILD, { once: `point-rebuild:${P.current.slug}` }); say(REBUILD); };
  const lit = (hit: Hit | null) => {
    s.hit = hit;
    say(hit ? wordsFor(hit, pageName()).tag : '');
    if (s.tag) s.tag.textContent = hit ? wordsFor(hit, pageName()).tag : '';
    wake();
  };
  /** The page itself, as the app could not say what is under a point (version 1 or none, or it did not answer in time). */
  const WHOLE: Hit = { marks: [], element: null };
  /** Over the app while aiming or carrying: asked once a frame at most (the app answers `over`; a silence of 400 ms makes it the page). */
  const aimApp = (x: number, y: number) => {
    const why = s.app!.off();
    if (why) { pill('off', why); wake(); return; }
    unsay();
    if (!speaks()) { rebuild(); lit(WHOLE); return; }
    s.pt = [x, y];
    if (s.aimQ) return;
    s.aimQ = true;
    requestAnimationFrame(() => {
      s.aimQ = false;
      const b = frameBox();
      if (!b || !s.pt || !(s.aiming || carrying())) return;
      s.n = s.app!.bridge().next(); s.aimed = true;
      const [ax, ay] = toFrame(b.r, b.k, s.pt[0], s.pt[1]);
      post({ type: 'aim', x: ax, y: ay, n: s.n });
      if (!s.wait) { s.wait = performance.now(); s.waitTimer = setTimeout(() => { s.wait = 0; if (s.aiming || carrying()) lit(WHOLE); }, ANSWER_MS); }
    });
  };
  /** The pointer left the app (or aiming ended): its outline for the pointer goes, the one for the pick stays. */
  const leaveApp = () => { if (s.hit) lit(null); clearTimeout(s.waitTimer); s.wait = 0; s.pt = null; appClear(true); };
  const aimAt = (x: number, y: number) => {
    s.x = x; s.y = y;
    if (s.app && overApp(x, y)) { if (s.lit) setLit(null); aimApp(x, y); return; }
    if (s.hit) leaveApp();
    unsay();
    setLit(pieceAt(x, y));
  };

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
    if (s.lit || s.hit) s.covered = false;
    else if (fresh || now - s.coverAt > 120) {   // asked a few times a second, not every frame
      const cx = (Math.max(r.left, pl) + Math.min(r.right, pr)) / 2, cy = (Math.max(r.top, pt) + Math.min(r.bottom, pb)) / 2;
      s.coverAt = now; s.covered = !el.contains(document.elementsFromPoint(cx, cy).find((e) => !e.closest(LAYERS)) ?? null);
    }
    o.toggleAttribute('data-on', r.right > pl && r.left < pr && r.bottom > pt && r.top < pb && !s.covered);
    o.dataset.state = s.lit || s.hit ? 'aim' : 'picked';
    const x = r.left - 4, y = r.top - 4, w = r.width + 8, h = r.height + 8, k = (pop?.value ?? 100) / 100;
    const key = [x, y, w, h, pl, pt, pr, pb, k].map((v) => v.toFixed(2)).join();
    if (key === s.key) return;
    s.key = key;
    o.style.width = `${w}px`; o.style.height = `${h}px`;
    o.style.transform = `translate3d(${x}px,${y}px,0) scale(${k})`;
    o.style.clipPath = `inset(${Math.max(0, pt - y)}px ${Math.max(0, x + w - pr)}px ${Math.max(0, y + h - pb)}px ${Math.max(0, pl - x)}px)`;
  }
  /** The device the app is in: what "this page" is drawn around (the app cannot draw it: it is not a part). */
  const pageEl = () => (s.hit ? (s.hit.element ? null : s.app?.device() ?? null) : isApp() && !s.target!.element && !s.away ? s.app?.device() ?? null : null);
  /** The name tag, over the outline the app draws: above it, else inside its top, else below it; always inside the frame. */
  function placeTag() {
    const t = s.tag!, b = frameBox(), hit = s.hit;
    if (!hit || !b || !(s.aiming || carrying())) { t.removeAttribute('data-on'); return; }
    const v = visible(b.f), R = hit.element ? toStudio(b.r, b.k, hit.element.rect) : [v.l, v.t, v.r - v.l, v.b - v.t], pad = hit.element ? 4 : 0;
    const tw = t.offsetWidth, th = t.offsetHeight;
    let y = R[1] - pad - 6 - th;
    if (y < v.t + 4) y = R[3] > th + 24 ? R[1] + 8 : R[1] + R[3] + pad + 6;
    t.style.transform = `translate3d(${Math.round(between(R[0] - pad, v.l + 4, v.r - tw - 4))}px,${Math.round(between(y, v.t + 4, v.b - th - 4))}px,0)`;
    t.setAttribute('data-on', '');
  }
  /** The ghost: an invisible box over the part, which the character stands on and follows. Out of view it is on the frame's edge nearest the part. */
  function placeGhost() {
    const g = s.ghost!, b = frameBox(), off = !!s.app?.off();
    if (!b || off || s.away || s.gone || !(isApp() || s.drop)) { g.removeAttribute('data-on'); s.edge = ''; if (s.pill?.dataset.kind === 'away') pill(null); return; }
    const v = visible(b.f), R = isApp() ? toStudio(b.r, b.k, s.part ?? [0, 0, b.f.offsetWidth, b.f.offsetHeight]) : [s.drop![0] - 12, s.drop![1] - 12, 24, 24];
    const l = between(R[0], v.l, v.r), r = between(R[0] + R[2], v.l, v.r), t = between(R[1], v.t, v.b), bt = between(R[1] + R[3], v.t, v.b);
    const w = Math.max(r - l, 2), h = Math.max(bt - t, 2);
    g.style.width = `${w}px`; g.style.height = `${h}px`;
    g.style.transform = `translate3d(${l}px,${Math.min(t, v.b - h)}px,0)`;
    g.setAttribute('data-on', '');
    s.fit = R[1] >= v.t && R[1] <= v.b;
    s.edge = R[1] + R[3] < v.t ? 'above' : R[1] > v.b ? 'below' : R[0] + R[2] < v.l ? 'left' : R[0] > v.r ? 'right' : '';
    if (s.edge && isApp()) {
      const pk = s.target!, word = wordsFor({ marks: pk.marks ?? [], element: pk.element ?? null }, pageName()).word;
      pill('away', `${word} is ${s.edge === 'above' || s.edge === 'below' ? s.edge : 'out of view'}`);
    } else if (s.pill?.dataset.kind === 'away') pill(null);
  }
  /** The line over the frame sits at its top, or at its bottom for a part that is below. */
  function placePill() {
    const p = s.pill!, b = frameBox();
    if (!b || !p.hasAttribute('data-on')) return;
    const v = visible(b.f);
    p.style.transform = `translate3d(${Math.round(v.l + (v.r - v.l - p.offsetWidth) / 2)}px,${Math.round(p.dataset.kind === 'away' && s.edge === 'below' ? v.b - 12 - p.offsetHeight : v.t + 12)}px,0)`;
  }
  /** Where the pick is relative to the page on screen: on another page the outline is not drawn and the character goes home; coming back, the app is asked for the part again. */
  function appTick() {
    if (!isApp() || !s.app) return;
    const page = s.app.page(), id = page ? page.id ?? page.path : undefined, away = !!page && id !== s.pageId;
    if (away !== s.away) {
      s.away = away;
      if (away) { if (s.gone) { s.gone = false; ui.gone(false); } if (s.ghost && keeps(s.ghost)) void P.current.cinder?.home(); } else s.retrack = true;
    }
    const br = s.app.bridge();
    if (s.retrack && !s.away && br.ready) {
      s.retrack = false;
      const t = s.target!, at = s.part && frameBox() ? [s.part[0] + s.part[2] / 2, s.part[1] + s.part[3] / 2] : undefined;
      if (br.version >= 2 && (t.element || t.marks?.length)) post({ type: 'track', marks: t.marks ?? [], at });
      if (s.ghost) go(s.ghost);
    }
  }
  /** The character is still where pointing at `el` left it, or at home: no run's driver has taken it somewhere else. `was`: the element it had (it may have left the document). */
  const keeps = (el: Element, was?: Element | null) => { const w = P.current.cinder?.state().work; return !w || w === was || w.contains(el); };
  /** The character goes to a piece and points (the creature), or works on it in the project's own mood (Cinder). */
  const go = (el: Element) => {
    const c = P.current.cinder;
    if (!c) return;
    if (el === s.ghost) {
      c.clearance?.(el, give);
      if (!c.point && !roomed()) { void c.home(); return; }   // Cinder cannot be told where the room is: it goes there only where there is plenty
    }
    void (c.point ? c.point(el) : c.work(el, { mood: P.current.mood ?? 'idle' }));
  };
  /** How much clear room there is over the picked part (what the app said, in Studio's px): the best of it, for a body that cannot be told where. */
  const roomed = () => {
    if (!s.clear || !s.part || !s.fit) return true;
    return Math.max(0, ...s.clear.map((q) => q[1])) * (frameBox()?.k ?? 1) >= 70;
  };
  /** The clear room at x (Studio's px) over the ghost's top edge, for the character: the app's, where it said; none where the ghost is on the frame's edge (Studio's own page is over it), and none before a drop is known. */
  const give = (cx: number): number | undefined => {
    const b = frameBox();
    if (!b || !s.ghost?.hasAttribute('data-on')) return undefined;
    if (!isApp()) return s.drop ? 0 : undefined;
    if (!s.fit || !s.clear?.length || !s.part) return undefined;
    const fx = (cx - b.r.left) / b.k, gap = s.clear.length > 1 ? Math.abs(s.clear[1][0] - s.clear[0][0]) || 24 : 24;
    let room = Infinity;
    for (const q of s.clear) if (Math.abs(q[0] - fx) <= gap) room = Math.min(room, q[1]);   // the points either side of it count too: the app looked at one in every `gap` px, and a hand reaches past the body
    if (room === Infinity) room = s.clear.reduce((a, q) => (Math.abs(q[0] - fx) < Math.abs(a[0] - fx) ? q : a))[1];
    return room * b.k;
  };
  function frame(now: number) {
    s.raf = 0;
    if (!s.outline) return;   // the page is gone
    const dt = Math.min((now - s.last) / 1000, .05);
    s.last = now;
    const app = isApp(), was = s.held, el = mine();
    if (!app) {
      if (was && el && el !== was && keeps(el, was)) go(el);   // the piece was drawn again (a map lit by the pointer): the character points at the new one, not home
      if (s.target && !el !== s.gone) { s.gone = !el; ui.gone(s.gone); }   // none: its piece is not in the document, and the target is gone
    }
    if (s.app) { appTick(); placeGhost(); placeTag(); placePill(); }
    draw(s.lit ?? pageEl() ?? el, dt, now);
    if (!s.raf && (s.lit || s.target || s.hit || s.drop || s.pill?.hasAttribute('data-on') || (s.pop && !s.pop.settled()))) s.raf = requestAnimationFrame(frame);   // one loop: a `wake` from inside it has already asked for the next frame
  }

  /** Aiming ends: the character is back in the project's mood. `restore`: nothing was picked (Esc, Cancel), so the tab is as it was and it points at the old target again. */
  const end = (restore: boolean) => {
    if (!s.aiming) return;
    s.aiming = false; ui.aiming(false);
    document.documentElement.removeAttribute('data-aiming');
    setLit(null); say('');
    if (s.pill?.dataset.kind === 'off') pill(null);
    leaveApp();
    const { cinder, mood, setTab } = P.current;
    cinder?.mood(mood ?? 'idle');
    if (restore) { if (s.was !== undefined) setTab(s.was); const el = isApp() ? s.ghost : mine(); if (el) go(el); }
    s.was = undefined;
  };
  const start = () => {
    const p = P.current;
    if (!p.on || s.aiming) return;
    if (speaks() && !s.app!.off()) { s.n = s.app!.bridge().next(); s.aimed = true; post({ type: 'aim', n: s.n }); }   // where the app's pointer last was, if it is still inside it: Studio cannot see a pointer over the app
    // what the pointer is over lets go of it first (a map piece it lit, a tooltip): the real leaves are held back from here on
    for (const el of document.querySelectorAll(':hover')) for (const t of ['pointerleave', 'mouseleave']) el.dispatchEvent(new PointerEvent(t, { pointerType: 'mouse' }));
    s.aiming = true; ui.aiming(true);
    document.documentElement.setAttribute('data-aiming', '');
    if (narrow()) { s.was = p.tab; p.setTab('panel'); }
    if (typing(document.activeElement)) (document.activeElement as HTMLElement).blur();   // nothing is typed while aiming
    if (s.app && document.activeElement === s.app.frame()) (document.activeElement as HTMLElement).blur();   // the keys are Studio's again: the app had them
    if (p.cinder) { p.cinder.mood('listening'); if (s.target) void p.cinder.home(); }   // the character attends to the hunt, eyes on the pointer (an old target is pointed at again if nothing is picked)
    say(HINT + (s.app ? HINT_APP : ''));
    const why = s.app?.off();
    if (why) { pill('off', why); say(why); }
    if (s.px >= 0) aimAt(s.px, s.py);   // what the pointer is already over lights at once, not at its next move
    wake();
  };
  const drop = () => {
    if (isApp()) { appClear(); if (s.pill?.dataset.kind === 'away') pill(null); }
    clearTimeout(s.workTimer); s.working = s.ran = false; s.clear = null;
    s.target = s.held = null; s.gone = false; s.part = null; s.away = false; s.retrack = false; s.pageId = undefined; ui.target(null); ui.gone(false); wake();
  };
  /** A pick: the target is the piece, the character goes to it and points, the composer takes the cursor. */
  const pick = (el: HTMLElement) => {
    const p = P.current;
    if (isApp()) drop();
    s.target = { surface: 'studio', ...identity(el), label: labelOf(el) };
    s.held = el; s.gone = false;
    ui.target(s.target); ui.gone(false);
    end(false);
    if (narrow()) p.setTab('chat');
    if (s.pop && !reducedMotion()) { s.pop.set(103.5); s.pop.to(100); }   // the outline settles onto it
    wake();
    go(el);
    requestAnimationFrame(() => p.focus());   // after the tab has changed: the composer is drawn
  };
  /** A pick in the app: what the app says is there (`hit`; none: it did not answer, so the page), on the page it is on. */
  const pickIn = (hit: Hit | null) => {
    const p = P.current, page = s.app?.page() ?? null, h = hit ?? WHOLE, words = wordsFor(h, page?.title ?? 'This page');
    s.target = targetOf(h, page, words.chip);
    s.part = h.element?.rect ?? null; s.clear = h.clear ?? null; s.pageId = page ? page.id ?? page.path : undefined; s.drop = null; s.gone = false; s.away = false; s.held = null;
    clearTimeout(s.workTimer); s.working = s.ran = false;
    ui.target(s.target); ui.gone(false);
    s.hit = null;
    say(`${words.chip}, picked`);
    end(false);
    if (narrow()) p.setTab('chat');
    if (s.pop && !reducedMotion()) { s.pop.set(103.5); s.pop.to(100); }
    wake();
    if (s.ghost) go(s.ghost);
    requestAnimationFrame(() => p.focus());
  };
  /** Asks the app what is at a point (the pointer's, or the part it has lit when there is none): the answer is the pick. No answer in 400 ms: the page. */
  const pickApp = async (at?: [number, number]) => {
    const a = s.app, b = frameBox();
    if (!a || !b) { s.drop = null; return; }
    const why = a.off();
    if (why) { s.drop = null; pill('off', why); say(why); wake(); return; }
    if (!speaks()) { rebuild(); pickIn(null); return; }
    const [x, y] = at ? toFrame(b.r, b.k, at[0], at[1]) : [undefined, undefined];
    pickIn(await a.bridge().ask({ type: 'pick', x, y }, 'picked'));
  };
  /** The part the pick is of changed (wider, smaller): the target and its chip follow. */
  const retarget = (hit: Hit) => {
    const t = s.target; if (!t || t.surface !== 'app') return;
    const words = wordsFor(hit, pageName()), n = targetOf(hit, null, words.chip);
    s.target = { ...t, marks: n.marks, element: n.element, rev: n.rev ?? t.rev, label: n.label };
    s.part = hit.element?.rect ?? null; s.clear = hit.clear ?? null;
    ui.target(s.target); say(words.chip); wake();
    if (s.ghost && keeps(s.ghost)) go(s.ghost);   // the part is another: it may have room, or not
  };
  /** What the app tells (version 2): what is under the pointer, how far the picked part has moved, its own key for pointing. */
  const onApp = (m: FromAppMsg | { type: 'ready' }) => {
    if (m.type === 'ready') { if (isApp()) { s.retrack = true; wake(); } return; }
    if (m.type === 'key') {
      if (m.key === '.' && P.current.on) {
        const b = frameBox();
        if (m.at && b) { s.px = b.r.left + m.at[0] * b.k; s.py = b.r.top + m.at[1] * b.k; }   // where the pointer is over the app, which only the app can see
        if (s.aiming) end(true); else start();
      }
      return;
    }
    if (m.type === 'rect') {
      if (m.aimed) { if (s.hit?.element && m.rect) { s.hit = { ...s.hit, element: { ...s.hit.element, rect: m.rect } }; wake(); } return; }
      if (!isApp() || s.away) return;
      if (m.rect) s.part = m.rect;
      if (m.clear) s.clear = m.clear;
      if (m.gone !== s.gone && (m.gone || m.rect)) {   // the part is not in the page (the character goes home: nothing to point at), or is again (it points)
        if (m.gone && s.ghost && keeps(s.ghost)) void P.current.cinder?.home();
        s.gone = m.gone; if (!s.working) ui.gone(m.gone);   // while the change is made there is no chip to say it
        if (!m.gone && s.ghost) go(s.ghost);
      }
      return;
    }
    if (m.type !== 'over' || (m.n && m.n < s.n)) return;
    if (m.hit.outside) return;   // the pointer is not in the app: nothing is under it
    clearTimeout(s.waitTimer); s.wait = 0;
    if (s.aiming || carrying()) {
      const h = m.hit;
      if (h.wrapped && s.pieces?.length) { leaveApp(); setLit(s.pieces[s.dir > 0 ? 0 : s.pieces.length - 1]); s.pieces = null; return; }
      s.pieces = null; lit(h);
    } else if (isApp() && m.n === s.wn) retarget(m.hit);   // only the answer to a widen: a late answer to an aim that ended is not a new pick
  };
  /** Up and down: the part around the one lit (or picked), and back. */
  const widen = (dir: 1 | -1) => { s.n = s.wn = s.app!.bridge().next(); post({ type: 'widen', dir, n: s.n }); };
  /** The words that go with it are sent: it goes with them, and the character works on its piece until the run's own drivers move it. `ran`: a request that makes no run (a brief edit) ends the work. */
  const sent = (ran?: Promise<unknown>) => {
    if (!s.target) return;
    const app = isApp(), el = mine(), { cinder } = P.current;
    if (app) { work(); return; }
    drop();
    if (!cinder) return;
    if (!el && !app) { void cinder.home(); return; }
    const at = app ? null : cinder.state().work;   // where it stands to point (a section's page); none: there was no room to show itself, it points from home (and in the app the run's own drivers take it to the preview)
    if (at) void cinder.work(at); else { void cinder.home(); cinder.mood('working'); }
    void ran?.then(() => {
      if (s.target || !el || !keeps(el, at)) return;   // a target is back (the edit did not go) or another is picked: it points, it does not go home
      cinder.mood(P.current.mood ?? 'idle');
      void cinder.react('nod').then(() => cinder.home());
    });
  };
  /**
   * The request about a part of the app went: the chip goes, and the part stays outlined in the app, with the character working at it where there is room (else where it works
   * now), until the change ends (`settle`), or a part is picked, or the words come back. Studio's own pieces are let go, as before.
   */
  const work = () => {
    const c = P.current.cinder;
    s.working = true; s.ran = false; ui.target(null); ui.gone(false);
    clearTimeout(s.workTimer); s.workTimer = setTimeout(() => settle(false, true), 20_000);   // a change that was never seen to run (it ended before it was read) does not leave the ring on
    if (c && s.ghost && !s.gone && !s.away && roomed()) { c.clearance?.(s.ghost, give); void c.work(s.ghost); }
    else if (c) { void c.home(); c.mood('working'); }
    wake();
  };
  /** The change ended (done, failed or stopped): the part is let go. `running`: one is under way now. `late`: the wait for one to be seen is over. */
  const settle = (running: boolean, late = false) => {
    if (running) { s.ran = true; return; }
    if (!s.working || (!s.ran && !late)) return;
    const g = s.ghost, { cinder } = P.current;
    drop();
    if (g && cinder && keeps(g)) void cinder.home();
  };
  /** What goes with a request: the target, unless its piece has left the document (the chip says so, and the request goes without). */
  const take = () => (s.working ? undefined : isApp() ? (s.gone ? undefined : s.target ?? undefined) : mine() ? s.target ?? undefined : undefined);
  /** The chip is removed: the character goes home, unless it has gone to work on something else. */
  const clear = () => {
    const el = isApp() ? s.ghost : s.held, { cinder } = P.current;
    drop();
    if (el && cinder && keeps(el)) void cinder.home();
  };
  /** The request that carried it did not go: it is back, as it was picked (the chip, the outline, the character pointing), unless another has been picked since. Its piece may have left meanwhile: it is `gone`, and says so. */
  const restore = (t: Target) => {
    if ((s.target && !s.working) || !P.current.on) return;   // another is picked since (one that is only being worked on is let go)
    if (s.working) drop();
    if (t.surface === 'app') {
      if (!s.app) return;   // the app is not on screen: what was pointed at there cannot be given back
      s.target = t; s.part = t.element?.rect ?? null; s.pageId = t.page ? t.page.id ?? t.page.path : undefined; s.gone = false; s.away = false; s.retrack = true;
      ui.target(t); ui.gone(false); wake();
      return;
    }
    s.target = t; s.held = find(t.piece!); s.gone = !s.held;
    ui.target(t); ui.gone(s.gone);
    if (s.held) go(s.held);
    wake();
  };
  const reset = () => { end(false); if (s.target) drop(); };
  /** The App view takes the app in (and out, when it closes: what was pointed at in it is not given back). */
  const attach = (a: AppSurface | null) => {
    s.unlisten?.(); s.unlisten = null;
    if (!a && s.app) { if (s.aiming) end(false); if (isApp()) drop(); pill(null); }
    s.app = a;
    if (a) s.unlisten = a.bridge().listen(onApp);
  };

  /** The outline, the live region and the listeners: while the page is there. */
  const mount = () => {
    s.pop = window.Kiln?.motion ? window.Kiln.motion.spring({ value: 100, response: .3 }) : null;   // in percent: a spring is settled within .05 of its unit, which is 5 % of a scale
    const o = s.outline = document.createElement('div'), st = s.status = document.createElement('div');
    const g = s.ghost = document.createElement('div'), tg = s.tag = document.createElement('div'), pl = s.pill = document.createElement('button');
    o.className = 's-point'; o.setAttribute('aria-hidden', 'true');
    g.className = 's-point-at'; g.setAttribute('aria-hidden', 'true');
    tg.className = 's-point-tag'; tg.setAttribute('aria-hidden', 'true');
    pl.type = 'button'; pl.className = 's-point-off'; pl.inert = true;
    pl.addEventListener('click', () => post({ type: 'reveal' }));
    st.className = 'k-sr'; st.setAttribute('role', 'status'); st.setAttribute('aria-live', 'polite');
    document.body.append(o, g, tg, pl, st);

    const ours = (e: Event) => !!(e.target as Element | null)?.closest?.(OURS);
    /** Tab and Shift+Tab: the pieces of Studio's page in document order, then the parts of the app in the app's (and round again). */
    const step = (d: 1 | -1) => {
      const all = [...document.querySelectorAll<HTMLElement>(PIECE)].filter(usable), app = !!s.app && !s.app.off() && speaks();
      if (s.hit && app) { s.dir = d; s.pieces = all; s.n = s.app!.bridge().next(); post({ type: 'step', dir: d, n: s.n }); return; }   // in the app: it steps, and says when it came round to the other end
      const at = s.lit ? all.indexOf(s.lit) : -1, to = at + d;
      if (app && (!all.length || (at >= 0 && (to < 0 || to >= all.length)))) {   // past Studio's last piece, or with none: into the app, from its first part (or its last)
        setLit(null); s.dir = d; s.pieces = all; s.n = s.app!.bridge().next(); s.aimed = true;
        post({ type: 'step', dir: d, fresh: true, n: s.n });
        return;
      }
      const next = all[at < 0 ? (d > 0 ? 0 : all.length - 1) : (to + all.length) % all.length];
      if (next) { next.scrollIntoView({ block: 'nearest', inline: 'nearest' }); setLit(next); }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '.' && P.current.on && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(e.target) && !modalOpen()) {
        e.preventDefault(); e.stopPropagation();
        if (s.aiming) end(true); else start();
        return;
      }
      if (!s.aiming) {   // with a part of the app picked, up and down make it a larger or a smaller one (where the arrows are not a text field's)
        if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && isApp() && !s.working && !s.away && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && (!typing(e.target) || emptyComposer(e.target)) && !modalOpen()) {
          e.preventDefault(); e.stopPropagation(); widen(e.key === 'ArrowUp' ? 1 : -1);
        }
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) { end(true); return; }   // a shortcut (⌘K, ⌘\) is for the page: aiming ends and it goes on
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(true); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (s.lit) pick(s.lit); else if (s.hit) void pickApp(); }
      else if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); step(e.shiftKey ? -1 : 1); }
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && s.hit && s.app) { e.preventDefault(); e.stopPropagation(); widen(e.key === 'ArrowUp' ? 1 : -1); }
    };
    /** A finger dragging over the app while aiming scrolls it (the app does not get the touch): the page moves with the finger. */
    const drag = (e: PointerEvent) => {
      const t = s.touch, b = frameBox(); if (!t || !b || e.pointerId !== t.id) return false;
      const dx = e.clientX - t.x, dy = e.clientY - t.y, now = performance.now(), dt = Math.max(now - t.at, 1);
      t.far += Math.abs(dx) + Math.abs(dy);
      if (t.far > 10) s.dragged = true;
      if (s.dragged && (dx || dy)) {
        const [fx, fy] = toFrame(b.r, b.k, e.clientX, e.clientY);
        post({ type: 'scroll', x: fx, y: fy, dx: -dx / b.k, dy: -dy / b.k });
        t.vx = .7 * t.vx + .3 * (-dx / b.k / dt); t.vy = .7 * t.vy + .3 * (-dy / b.k / dt);   // px/ms, the page's way
      }
      t.x = e.clientX; t.y = e.clientY; t.at = now;
      return s.dragged;
    };
    /** The finger lets go: moving, the app goes on scrolling and slows (it holds the momentum); still, it was a tap. */
    const lift = (e: PointerEvent) => {
      const t = s.touch, b = frameBox(); if (!t || e.pointerId !== t.id) return;
      s.touch = null;
      if (s.dragged && b && performance.now() - t.at < 80 && Math.hypot(t.vx, t.vy) > .05) {
        const [fx, fy] = toFrame(b.r, b.k, t.x, t.y);
        post({ type: 'scroll', x: fx, y: fy, dx: 0, dy: 0, fling: [t.vx, t.vy] });
      }
    };
    const onMove = (e: PointerEvent) => {
      s.px = e.clientX; s.py = e.clientY;
      if (s.aiming && s.touch && drag(e)) return;
      if (s.aiming || carrying()) aimAt(e.clientX, e.clientY);
      else { if (s.lit) setLit(null); if (s.hit) leaveApp(); }   // the character is let go
    };
    const onScroll = () => { if (s.lit) aimAt(s.x, s.y); };   // what is under a pointer that has not moved changes as the page scrolls
    /** The wheel over the app scrolls the app: Studio has the pointer, so it passes the wheel on. */
    const onWheel = (e: WheelEvent) => {
      if (!(s.aiming || carrying()) || !s.app || !speaks() || s.app.off() || !overApp(e.clientX, e.clientY)) return;
      const b = frameBox(); if (!b) return;
      const u = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? b.f.offsetHeight : 1, [x, y] = toFrame(b.r, b.k, e.clientX, e.clientY);
      e.preventDefault();
      post({ type: 'scroll', x, y, dx: e.deltaX * u / b.k, dy: e.deltaY * u / b.k });
    };
    const quiet = (e: Event) => {
      if (!s.aiming || ours(e)) return;
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      if (e.type === 'pointerdown' && (e as PointerEvent).pointerType === 'touch') {   // a finger has no hover: lit under it as it lands
        const d = e as PointerEvent;
        aimAt(d.clientX, d.clientY);
        s.dragged = false;
        if (s.app && speaks() && !s.app.off() && overApp(d.clientX, d.clientY)) {
          s.touch = { id: d.pointerId, x: d.clientX, y: d.clientY, at: performance.now(), vx: 0, vy: 0, far: 0 };
          const b = frameBox(); if (b) { const [fx, fy] = toFrame(b.r, b.k, d.clientX, d.clientY); post({ type: 'scroll', x: fx, y: fy, dx: 0, dy: 0 }); }   // a page still gliding stops under the finger
        }
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!s.aiming || ours(e)) return;
      e.stopPropagation(); e.preventDefault();
      if (s.dragged) { s.dragged = false; return; }   // the end of a drag, not a tap
      if (!e.detail) return;   // a click made by a key (Enter on a button) is not a pick: Enter is
      const el = pieceAt(e.clientX, e.clientY);
      if (el) pick(el);
      else if (s.app && overApp(e.clientX, e.clientY)) void pickApp([e.clientX, e.clientY]);
    };
    const onUp = (e: PointerEvent) => { lift(e); if (!s.aiming) { if (s.lit) setLit(null); if (s.hit) leaveApp(); } };
    addEventListener('keydown', onKey, true);
    document.addEventListener('pointermove', onMove as EventListener, { capture: true, passive: true });
    addEventListener('pointerup', onUp as EventListener, true);
    addEventListener('pointercancel', onUp as EventListener, true);
    addEventListener('scroll', onScroll, { capture: true, passive: true });
    addEventListener('wheel', onWheel, { capture: true, passive: false });
    for (const t of QUIET) addEventListener(t, quiet, true);
    addEventListener('click', onClick as EventListener, true);
    return () => {
      removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointermove', onMove as EventListener, true);
      removeEventListener('pointerup', onUp as EventListener, true);
      removeEventListener('pointercancel', onUp as EventListener, true);
      removeEventListener('scroll', onScroll, true);
      removeEventListener('wheel', onWheel, true);
      for (const t of QUIET) removeEventListener(t, quiet, true);
      removeEventListener('click', onClick as EventListener, true);
      cancelAnimationFrame(s.raf); s.raf = 0;
      clearTimeout(s.waitTimer);
      document.documentElement.removeAttribute('data-aiming');
      o.remove(); g.remove(); tg.remove(); pl.remove(); st.remove(); s.outline = s.status = s.ghost = s.tag = s.pill = null;
    };
  };
  /** Dropped on a piece: a pick, and the character lands on it (the creature asks when it is let go; Cinder never does). Dropped on the app, it lands where it was let go and the app is asked what is there. */
  const drive = (cinder: CinderApi | null, on: boolean) => {
    if (!cinder || !on) return;
    if (s.ghost) cinder.clearance?.(s.ghost, give);   // from the first drop: the character asks the room over a part of the app through this, not the page's own look at the frame
    cinder.onDrop = (x, y) => {
      const el = pieceAt(x, y);
      if (el) { pick(el); return el; }
      if (!s.app || !overApp(x, y)) return null;
      const why = s.app.off();
      if (why) { pill('off', why); say(why); wake(); return null; }
      s.drop = [x, y]; wake();
      void pickApp([x, y]);
      return s.ghost;
    };
    return () => { cinder.onDrop = undefined; };
  };
  return { start, stop: () => end(true), clear, take, sent, settle, restore, reset, mount, drive, attach, put: (i: Input) => { P.current = i; } };
}

export type Pointing = ReturnType<typeof usePointing>;

export function usePointing(input: Input) {
  const [aiming, setAiming] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [gone, setGone] = useState(false);
  const [pointer] = useState(() => makePointer({ aiming: setAiming, target: setTarget, gone: setGone }));
  useLayoutEffect(() => pointer.put(input));
  const { cinder, on, slug } = input;
  useEffect(() => pointer.mount(), [pointer]);
  useEffect(() => pointer.drive(cinder, on), [pointer, cinder, on]);
  useEffect(() => () => pointer.reset(), [pointer, on, slug]);   // no composer, or another project: nothing is pointed at
  const { start, stop, clear, take, sent, settle, restore, attach } = pointer;
  return useMemo(() => ({ aiming, target, gone, start, stop, clear, take, sent, settle, restore, attach }), [aiming, target, gone, start, stop, clear, take, sent, settle, restore, attach]);
}
