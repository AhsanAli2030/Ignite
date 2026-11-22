'use client';

/**
 * Pointing (docs/superpowers/specs/2026-11-15-pointing-design.md): the person points at a piece of Studio's own screen and what they say next is about it, or points into the
 * running app and writes a note right there. All of it is here: the pointing arrow, the outlines, the keys, the picks, the notes and the targets. The character is only told where
 * to go (`cinder.point`, else `work`); with Cinder as the body there is no drop, and the pointing arrow works the same.
 *
 * Studio's own pieces (a map page, section, record or note, a brief sentence, a mention, a failed run's card): the piece under the pointer is outlined at once (never a travel
 * between pieces) and its own clicks and hovers do not fire. The outline is one fixed, click-through element under the character's layer; a frame loop keeps it on the piece
 * through scroll, resize and pan while there is a piece to keep it on. A pick is the composer's chip. A piece is found again by its key, so a map that was drawn again keeps
 * the target; one that is not there any more makes the target `gone`, and the request goes without it.
 *
 * The running app (the App view's framed preview, which `attach`es itself) works like the comment mode of a design canvas: anything under the pointer lights up (a paragraph,
 * a cell, a number, a plain container), a click selects it, and a popover (note-popover.tsx) opens beside it to write the note; Add note leaves a numbered pin and aiming goes
 * on, and the notes go together as one request. Up and down pick the parent element and back; a drag draws a box, which selects the outermost elements wholly inside it; Gather
 * dropped on the app selects exactly what is under it. The app's pixels are not Studio's, so over it Studio does not look: it asks the app (workspace/bridge.ts) what is
 * under the pointer, and the app draws every outline, pin and box itself; Studio draws the name tag, the popover, and the outline of the device for "this page".
 * What is picked there has no element in Studio's page, so the character is sent to an invisible one (the ghost) that Studio keeps over the part from the part's box as the app
 * reports it. The character never covers text or a control, in the app either: the app says how much clear room there is above the part (`clear`), and the character is
 * told it through `cinder.clearance`, so it stands there only where it fits and points from home where it does not. An app that cannot be pointed into (built before this,
 * or silent for 400 ms) is the page: a click is "This page", a drag an area by its box alone.
 * Over a phone's finger the app does not take the touch while aiming: a tap picks, a drag is passed to the app as a scroll (and, let go moving, a fling), and a long press then drag draws a box.
 */
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { NOTES_MAX, NOTE_TEXT_CAP, TARGET_TEXT_CAP, type Note as RequestNote, type Target } from 'studio-shared';
import { LIVE_HIT, type CinderApi } from '@/hooks/use-cinder';
import { readCharacter } from '@/lib/studio/character';
import type { Tab } from '../frame/phone-tabs';
import { ANSWER_MS, type FromAppMsg, type Hit, type Rect } from './bridge';
import { throwEmber } from './ember';
import { holdWork } from './follow-work';
import { makeLine, setLine, type Edge } from './work-line';
import { clip, crumbsOf, targetOf, toFrame, toStudio, wordsFor, type AppSurface, type Crumb, type ShownPage } from './point-app';
import '@/components/studio/thread/fling.css';
import './pointing.css';

/** The pieces with an identity: map pieces and the failed run's card (`data-key`), brief sentences, mentions. */
const PIECE = '[data-key], .k-briefpiece[data-line][data-bind], .k-mention[data-ref]';
/** What stays the page's own while aiming: the character in hand (to drop it on a piece), the phone's tabs, the composer (its chips, Send and the Point button), the note being written, what ends aiming (the finger's Cancel), and the line that says a part is out of view (its Show). */
const OURS = `${LIVE_HIT}, .s-tabs, .k-composer, .s-point-note, .s-point-hint, .s-line`;
const LAYERS = '.k-creature-layer, .k-cinder-layer';
const HINT = 'Pointing. Move over a piece, or Tab to step through them. Enter picks, Esc leaves.';
const HINT_APP = ' In the app, click anything or drag a box. The up and down arrows pick a larger or a smaller element.';
const REBUILD = 'Built before pointing at parts, so I can only point at the page. Rebuild it to point at a button.';
/** Events the pieces would answer: while aiming they are not delivered (capture phase, before anything else hears them). */
const QUIET = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'auxclick', 'contextmenu', 'dragstart', 'selectstart', 'pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'mouseover', 'mouseout', 'mouseenter', 'mouseleave'];
/** A press that moves this far draws a box; a finger that holds this long without moving then draws one. */
const DRAG_PX = 4, HOLD_MS = 350, HOLD_PX = 10;
/** The character nods when the person stops for this long after writing this many characters (once for each such pause: not on a key). */
const NOD_AFTER = 1100, NOD_CHARS = 10;
/** A part the app is asked to show is brought this far under the frame's top, in the app's px: room above it for the character. */
const APP_ROOM = 84;

const narrow = () => matchMedia('(max-width: 760px)').matches;   // frame.css: the conversation and the panel are tabs
/** The words a piece shows (a brief sentence: its sentence, not the field's name beside it). */
const shown = (el: HTMLElement) => (el.matches('.k-briefpiece') ? el.querySelector('.k-briefpiece__text') : el)?.textContent ?? '';
/** What a piece is, in plain words: its name when it has no words and no label of its own (a target needs one). */
const KINDS: Record<string, string> = { node: 'Page', sec: 'Section', rec: 'Record', note: 'Note', line: 'Sentence', ref: 'Mention', job: 'Run' };
const labelOf = (el: HTMLElement) => clip(el.dataset.label ?? shown(el)) || KINDS[identity(el).piece.split(':')[0].split('/')[0]] || 'Piece';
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
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Which page a pin is on: the address without its query or hash. Not the page's id in the plan: that is not known until the plan model has loaded, and a key that changed then would leave every note "on another page". Not the route pattern: record 12 and record 13 are two pages. */
const pageKey = (p: ShownPage | null | undefined) => (p ? p.url.split(/[?#]/)[0] : undefined);
/** Where a target's element or box is in the app: what the app finds it again by (its marks and path, and its tag and words to know it is the one), and, for a box, where it is in that element's. */
const addrOf = (t: Target) => {
  const e = t.element, r = e?.rect;
  return { marks: t.marks ?? [], path: e?.path ?? [], ...(e ? { tag: e.tag, text: (e.text ?? '').slice(0, 60) } : {}), ...(t.area ? { off: r ? [t.area[0] - r[0], t.area[1] - r[1], t.area[2], t.area[3]] : t.area } : {}) };
};
/** The page itself, as the app could not say what is under a point (version 1 or none, or it did not answer in time). */
const WHOLE: Hit = { marks: [], element: null, chain: [], level: 0 };

type Input = {
  /** Pointing is offered: the composer is on (not mode `none`). */
  on: boolean;
  cinder: CinderApi | null;
  /** The project's mood: a body that cannot point goes to the piece in it, not in a working one. */
  mood: CinderMood | null;
  /** The cursor goes to the composer. */
  focus: () => void;
  /** The phone's tab as it was asked for (null: the status's own): aiming shows the panel, a pick of Studio's own comes back to the conversation. */
  tab: Tab | null;
  setTab: (t: Tab | null) => void;
  /** The project: what is said once about it (an app that cannot be pointed into) is said once for each, and another project starts clean. */
  slug: string;
  /** Sends the composer's own words with the notes, now (Add and send in the popover); none where nothing can be sent. */
  send?: () => void;
};
/** A note that was added: its words and where, and the page it was made on. `sent`: it went with a request that is still being made (its pin stays until the change ends). */
type Note = { id: number; text: string; target: Target; whole: string; page: ShownPage | null; sent: boolean };
/** The note being written (its popover is open): a pick not added yet, or an added note being edited. */
type Draft = { key: number; id?: number; hit: Hit; target: Target; label: string; whole: string; page: ShownPage | null; text: string; dropped: boolean; geo: boolean };
/** What a note's chip in the composer says (`label`, cut at a word; `whole`: its whole name, for the tip, with `text`, the words). `page`: the page it is on, when that is not the one on screen. */
export type NoteChip = { id: number; n: number; label: string; whole: string; text: string; page?: string; gone: boolean };
/** What the popover shows: the number the note has (or will have) and what it is about (`label`, and `whole`: its whole name), the way down (`crumbs`, and which level is picked), the words, whether the request is full (`capped`), and whether there is a character to give a seat. */
export type NoteView = { key: number; n: number; label: string; whole: string; crumbs: Crumb[]; current: number; deep: boolean; text: string; editing: boolean; capped: boolean; send: boolean; seat: boolean };
type Ui = { aiming: (v: boolean) => void; target: (t: Target | null) => void; gone: (v: boolean) => void; notes: (c: NoteChip[]) => void; draft: (v: NoteView | null) => void };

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
    n: 0, wn: 0, wait: 0, waitN: 0, waitTimer: undefined as ReturnType<typeof setTimeout> | undefined, aimQ: false, aimed: false, pt: null as [number, number] | null,
    clear: null as [number, number][] | null,   // how far up there is clear room over the part's top edge, at points along it (frame px), as the app said
    fit: false,   // the ghost's top is the part's own top edge (it is in view): the app's room is what is over it
    part: null as Rect | null,   // the box the ghost is over, in the frame's pixels: the selection (a note being written), else the part being worked on; none: no ghost
    drop: null as [number, number] | null,   // where the character was let go on the app: it stays there, small, until the note opens and it hops to its seat
    touch: null as { id: number; x: number; y: number; at: number; vx: number; vy: number; far: number; x0: number; y0: number; box: boolean; hold?: ReturnType<typeof setTimeout> } | null, dragged: false,
    press: null as { id: number; x: number; y: number; box: boolean } | null,   // a mouse or pen pressed over the app: past a few px it draws a box
    // the notes
    notes: [] as Note[], draft: null as Draft | null, nid: 0, dkey: 0, lostN: new Set<number>(), chips: '', posted: '', pageAt: undefined as string | undefined,
    note: null as HTMLElement | null, nside: '', ntail: '', reveal: false, sheetTop: 0, retrack: false,
    seat: null as HTMLElement | null,   // the ledge in the note, where the character stands while the note is written
    nodT: undefined as ReturnType<typeof setTimeout> | undefined, typed: 0,   // the pause after writing, and how many characters were written since the last nod
    hold: null as { id: number; at: [number, number] | null; est: [number, number] | null; t0: number; flying: boolean } | null,   // a note just added whose pin is held back until the ember lands: where the app says it goes, and where the part it is about is, as a guess
    ember: null as (() => void) | null, holdT: undefined as ReturnType<typeof setTimeout> | undefined, safeT: undefined as ReturnType<typeof setTimeout> | undefined,
    working: false, ran: false, workTimer: undefined as ReturnType<typeof setTimeout> | undefined,   // the request with notes went: their pins stay until the change ends
    pieces: null as HTMLElement[] | null, dir: 1,   // the pieces of Studio's page a step in the app may come round to
    ghost: null as HTMLElement | null, tag: null as HTMLElement | null, pill: null as HTMLButtonElement | null, band: null as HTMLElement | null, edge: '', told: false,
    pickSeq: 0,   // the last pick or box asked of the app: an answer to an older one, or one that comes after aiming ended, is dropped
    paused: false, out: 0, revealAt: -1e9, roomed: true,   // the part being worked on is out of view: since when; whether the person's hand has the app (following it waits); when the app was last asked to show it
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
  /** The target's element: the one it had, else the piece with its key (a map drawn again keeps it); none when it has left the document. */
  const mine = () => (s.target ? (s.held?.isConnected ? s.held : (s.held = find(s.target.piece!))) : null);

  // ---- the running app
  const frameBox = () => { const f = s.app?.frame(); if (!f) return null; const r = f.getBoundingClientRect(); return { f, r, k: f.offsetWidth ? r.width / f.offsetWidth : 1 }; };
  const pageName = () => s.app?.page()?.title ?? 'This page';
  /** The point is on the framed app itself (not on a card, or Compare, drawn over it). */
  const overApp = (x: number, y: number) => {
    const f = s.app?.frame(), top = document.elementsFromPoint(x, y).find((e) => !e.closest(LAYERS));
    return !!f && !!top && !!f.parentElement?.contains(top);
  };
  /** The app can be pointed into: it is up, it answered, and says it can be pointed into at any element (version 3). */
  const speaks = () => !!s.app && s.app.bridge().ready && s.app.bridge().version >= 3;
  const post = (msg: Record<string, unknown>) => s.app?.bridge().post(msg);
  const appClear = (keep = false) => { if (s.aimed || !keep) post({ type: 'clear', keep }); s.aimed = false; };
  /** The line over the frame: why pointing into the app is off, or that the part is out of view (a button that shows it). */
  const pill = (kind: 'off' | 'away' | null, text = '') => { if (s.pill) setLine(s.pill, kind, text, kind === 'away' ? (s.edge || undefined) as Edge | undefined : undefined); };
  /** The reason pointing into the app is off no longer holds, or the pointer is not over it: the line goes (not the one about a part out of view). */
  const unsay = () => { if (s.pill?.dataset.kind === 'off' && !s.app?.off()) pill(null); };
  /** Said once for each project: the app cannot be pointed into at parts. */
  const rebuild = () => { if (s.told) return; s.told = true; P.current.cinder?.say(REBUILD, { once: `point-rebuild:${P.current.slug}` }); say(REBUILD); };
  const lit = (hit: Hit | null) => {
    s.hit = hit;
    const tag = hit ? wordsFor(hit, pageName()).tag : '';
    say(tag);
    if (s.tag) s.tag.textContent = tag;
    wake();
  };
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
      if (!s.wait) { s.wait = performance.now(); s.waitN = s.n; s.waitTimer = setTimeout(() => { s.wait = 0; if (s.aiming || carrying()) lit(WHOLE); }, ANSWER_MS); }
    });
  };
  /** The pointer left the app (or aiming ended): its outline for the pointer goes, the one for the selection stays. */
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
  /** The device the app is in: what "this page" is drawn around (the app cannot draw it: it is not an element). */
  const pageEl = () => {
    const h = s.hit ?? (s.draft && !s.draft.hit.area ? s.draft.hit : null);
    return h && !h.element && !h.area ? s.app?.device() ?? null : null;
  };
  /** The name tag, over the outline the app draws: above it, else below it, else inside its top; always inside the frame. */
  function placeTag() {
    const t = s.tag!, b = frameBox(), hit = s.hit;
    if (!hit || !b || !(s.aiming || carrying())) { t.removeAttribute('data-on'); return; }
    const v = visible(b.f), R = hit.element ? toStudio(b.r, b.k, hit.element.rect) : [v.l, v.t, v.r - v.l, v.b - v.t], pad = hit.element ? 4 : 0;
    const tw = t.offsetWidth, th = t.offsetHeight;
    let y = R[1] - pad - 6 - th;
    if (y < v.t + 4) { const below = R[1] + R[3] + pad + 6; y = below + th <= v.b - 4 || R[3] <= th + 24 ? below : R[1] + 8; }   // no room above: under it, else inside its top (over its words, the last resort)
    t.style.transform = `translate3d(${Math.round(between(R[0] - pad, v.l + 4, v.r - tw - 4))}px,${Math.round(between(y, v.t + 4, v.b - th - 4))}px,0)`;
    t.setAttribute('data-on', '');
  }
  /** The kind of the part being worked on (its note's label up to the dot): what the line over the frame calls it. */
  const workWord = () => s.notes.find((n) => n.sent)?.target.label.split(' · ')[0] ?? 'The part';
  /** The person's hand is on the app (the pointer is over it, or it has the focus): what moves the part then is theirs. */
  const handOn = () => { const f = s.app?.frame(); return !!f && (f.matches(':hover') || document.activeElement === f); };
  /**
   * The part being worked on is out of view (follow-work.ts, for the running app): the app is asked to show it (`reveal`: a jump, or the app's own smooth scroll) unless the person has
   * the app (their hand moved it: a part that moves while the pointer is on the app and Studio has not asked is theirs) or is pointing, carrying the character or has a note open; then a
   * line at the frame's edge says so, with Show. It is left alone while it is in view for a moment: the line comes after the part has been out of view for a beat.
   */
  const follow = (skip: boolean) => {
    const now = performance.now(), out = !!s.edge && !skip && !s.draft;
    if (!out) {
      if (s.out && !s.edge && !skip) { s.paused = false; visit(); }   // the part is in view again (shown, or the person scrolled it back): following is back, and the character goes to it
      s.out = 0;
      if (s.pill?.dataset.kind === 'away') pill(null);
      return;
    }
    s.out ||= now;
    if (!s.paused && !s.aiming && !carrying() && now - s.revealAt > 700) { s.revealAt = now; s.roomed = false; post({ type: 'reveal', ...(s.working ? { note: s.notes.find((n) => n.sent)?.id } : {}) }); }
    if (now - s.out > (s.paused ? 350 : 900)) pill('away', `${workWord()} is ${s.edge === 'above' || s.edge === 'below' ? s.edge : 'out of view'}`);
  };
  /**
   * The ghost: an invisible box over the part, which the character stands on and follows, or, where the character was let go on the app, a small spot there (where the
   * person put it, drawn small, until the note opens and it hops to its seat). Out of view it is on the frame's edge nearest the part.
   */
  function placeGhost() {
    const g = s.ghost!, b = frameBox(), spot = !!s.drop, part = s.part && (s.draft || s.working) ? s.part : null;
    if (!b || s.app?.off() || !(spot || part)) { g.removeAttribute('data-on'); g.removeAttribute('data-cinder-small'); s.edge = ''; follow(true); return; }
    const v = visible(b.f), R = spot ? [s.drop![0] - 12, s.drop![1], 24, 2] : toStudio(b.r, b.k, part!);
    const l = between(R[0], v.l, v.r), r = between(R[0] + R[2], v.l, v.r), t = between(R[1], v.t, v.b), bt = between(R[1] + R[3], v.t, v.b);
    const w = Math.max(r - l, 2), h = Math.max(bt - t, 2);
    g.style.width = `${w}px`; g.style.height = `${h}px`;
    g.style.transform = `translate3d(${l}px,${Math.min(t, v.b - h)}px,0)`;
    g.setAttribute('data-on', ''); g.toggleAttribute('data-cinder-small', spot);
    s.fit = R[1] >= v.t && R[1] <= v.b;
    s.edge = R[1] + R[3] < v.t ? 'above' : R[1] > v.b ? 'below' : R[0] + R[2] < v.l ? 'left' : R[0] > v.r ? 'right' : '';
    follow(spot);
  }
  /** The line over the frame sits at its top, or at its bottom for a part that is below. */
  function placePill() {
    const p = s.pill!, el = s.app?.frame() ?? s.app?.device();   // the frame, or, while there is none (the preview is starting or does not answer), the device it will be shown in
    if (!el || !p.hasAttribute('data-on')) return;
    const v = visible(el);
    p.style.transform = `translate3d(${Math.round(v.l + (v.r - v.l - p.offsetWidth) / 2)}px,${Math.round(p.dataset.kind === 'away' && s.edge === 'below' ? v.b - 12 - p.offsetHeight : v.t + 12)}px,0)`;
  }
  /**
   * The popover, beside the selection and inside what can be seen of the frame, never over the selection: on its right, else its left, below, above (the side it had stays while it
   * fits, so it does not jump as the page scrolls); where none fits (the selection is the whole page, or out of view) in the frame's bottom right corner. On a phone it is a sheet at
   * the bottom (css), and the app is asked to bring the selection above it.
   */
  function placeNote() {
    const n = s.note, d = s.draft, b = frameBox();
    if (!n || !d || !b) return;
    const v = visible(b.f);
    if (narrow()) {
      n.style.transform = ''; s.ntail = '';
      for (const k of ['--tail', '--ax', '--ay']) n.style.removeProperty(k);
      const top = Math.round(n.getBoundingClientRect().top);
      if (s.reveal || Math.abs(top - s.sheetTop) > 6) { s.reveal = false; s.sheetTop = top; post({ type: 'reveal', pad: Math.max(0, (v.b - top) / b.k) }); }
      return;
    }
    const w = n.offsetWidth, h = n.offsetHeight, g = 12, m = 8, q = s.part ? toStudio(b.r, b.k, s.part) : null;
    const l = q ? Math.max(q[0], v.l) : 0, t = q ? Math.max(q[1], v.t) : 0, r = q ? Math.min(q[0] + q[2], v.r) : 0, bt = q ? Math.min(q[1] + q[3], v.b) : 0;
    const up = Math.min(t, (t + bt) / 2 - 28), lf = Math.min(l, (l + r) / 2 - 28);   // its top (or left) is the selection's, or higher where the selection is short: the tail then points at its middle
    const at: Record<string, [number, number]> = q && r > l && bt > t ? {
      right: [r + g, between(up, v.t + m, v.b - h - m)], left: [l - g - w, between(up, v.t + m, v.b - h - m)],
      below: [between(lf, v.l + m, v.r - w - m), bt + g], above: [between(lf, v.l + m, v.r - w - m), t - g - h],
    } : {};
    const fits = ([x, y]: [number, number]) => x >= v.l + m - 1 && y >= v.t + m - 1 && x + w <= v.r - m + 1 && y + h <= v.b - m + 1;
    const side = [s.nside, 'right', 'left', 'below', 'above'].find((k) => !!at[k] && fits(at[k])) ?? 'dock', [x, y] = at[side] ?? [v.r - w - 12, v.b - h - 12];
    s.nside = side; n.dataset.side = side;
    const X = Math.round(Math.max(x, 0)), Y = Math.round(Math.max(y, 0));
    n.style.transform = `translate3d(${X}px,${Y}px,0)`;
    // the tail: on the edge that faces the selection, opposite its middle (kept off the corners); the card grows out of its tip
    const across = side === 'right' || side === 'left', mid = q && r > l && bt > t ? (across ? (t + bt) / 2 - Y : (l + r) / 2 - X) : 0, tail = Math.round(between(mid, 24, (across ? h : w) - 24));
    const [ax, ay] = side === 'right' ? [-7, tail] : side === 'left' ? [w + 7, tail] : side === 'below' ? [tail, -7] : side === 'above' ? [tail, h + 7] : [w, h], key = `${tail},${ax},${ay}`;
    if (key !== s.ntail) { s.ntail = key; n.style.setProperty('--tail', `${tail}px`); n.style.setProperty('--ax', `${ax}px`); n.style.setProperty('--ay', `${ay}px`); }
  }
  /** Where the pick is relative to the page on screen: the pins on another page are not drawn there (the app is told which notes are on this one), and coming back they are again. */
  function appTick() {
    const a = s.app!, key = pageKey(a.page());
    if (key !== s.pageAt) {
      s.pageAt = key; s.posted = ''; s.lostN = new Set();
      if (s.draft && pageKey(s.draft.page) !== key) { if (s.draft.text.trim()) addNote(); closeDraft(); }   // the page changed under a note (Studio's own follow, a link in the app): the words written are added, on the page they were written for
      emitNotes();
    }
    if (s.retrack && a.bridge().ready && s.draft) { s.retrack = false; post({ type: 'track', ...addrOf(s.draft.target) }); }
    syncNotes();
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
  /** How much clear room there is over the part (what the app said, in Studio's px): the best of it, for a body that cannot be told where. */
  const roomed = () => {
    if (!s.clear || !s.part || !s.fit) return true;
    return Math.max(0, ...s.clear.map((q) => q[1])) * (frameBox()?.k ?? 1) >= 70;
  };
  /** The clear room at x (Studio's px) over the ghost's top edge, for the character: a spot it was put on has all it needs; a part, the app's; none where the ghost is on the frame's edge (Studio's own page is over it), and none before it is known. */
  const give = (cx: number): number | undefined => {
    const b = frameBox();
    if (!b || !s.ghost?.hasAttribute('data-on')) return undefined;
    if (s.ghost.hasAttribute('data-cinder-small')) return 1000;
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
    const was = s.held, el = mine();
    if (was && el && el !== was && keeps(el, was)) go(el);   // the piece was drawn again (a map lit by the pointer): the character points at the new one, not home
    if (s.target && !el !== s.gone) { s.gone = !el; ui.gone(s.gone); }   // none: its piece is not in the document, and the target is gone
    if (s.app) { appTick(); placeGhost(); placeTag(); placePill(); placeNote(); placeBand(); }
    draw(s.lit ?? pageEl() ?? el, dt, now);
    if (!s.raf && (s.lit || s.target || s.hit || s.drop || s.draft || s.notes.length || s.pill?.hasAttribute('data-on') || (s.pop && !s.pop.settled()))) s.raf = requestAnimationFrame(frame);   // one loop: a `wake` from inside it has already asked for the next frame
  }

  // ---- the notes
  const chipsOf = (): NoteChip[] => {
    const here = pageKey(s.app?.page());
    return s.notes.flatMap((n, i) => (n.sent ? [] : [{ id: n.id, n: i + 1, label: n.target.label, whole: n.whole, text: n.text, page: pageKey(n.page) === here ? undefined : n.page?.title, gone: pageKey(n.page) === here && s.lostN.has(n.id) }]));
  };
  /** The composer's chips are told when they change. */
  const emitNotes = () => {
    const c = chipsOf(), j = JSON.stringify(c);
    if (j !== s.chips) { s.chips = j; ui.notes(c); }
  };
  /**
   * The app is told which notes are on its page, to draw their pins (numbered as they are in the list), and which is being worked on. Told when something in it has changed, not looked
   * at each frame: every change to the notes, the page, the hold on a pin and the work sets `posted` to '' (and so does the app's saying it is ready: it has lost them).
   */
  const syncNotes = () => {
    const a = s.app;
    if (!a || !speaks() || a.off() || s.posted) return;
    const here = pageKey(a.page()), list = s.notes.flatMap((n, i) => (pageKey(n.page) === here ? [{ id: n.id, n: i + 1, ...addrOf(n.target), sent: n.sent, ...(n.id === s.hold?.id ? { hold: true } : {}) }] : []));
    s.posted = 'told';
    post({ type: 'notes', list, work: s.working ? list.find((e) => e.sent)?.id ?? 0 : 0 });
  };
  const viewOf = (): NoteView | null => {
    const d = s.draft;
    if (!d) return null;
    const c = crumbsOf(d.hit, d.page?.title ?? 'This page');
    const at = d.id === undefined ? -1 : s.notes.findIndex((x) => x.id === d.id);   // a pin is numbered by its place in the list
    return { key: d.key, n: at < 0 ? s.notes.length + 1 : at + 1, label: d.label, whole: d.whole, crumbs: c.crumbs, current: c.current, deep: !!d.hit.chain && !d.hit.area, text: d.text, editing: d.id !== undefined, capped: d.id === undefined && s.notes.filter((n) => !n.sent).length >= NOTES_MAX, send: !!P.current.send, seat: !!P.current.cinder };
  };
  const emitDraft = () => ui.draft(viewOf());
  /**
   * A pick in the app (a click, Enter, Gather dropped, a box drawn, a crumb): the note is written at it. Another pick while one is open moves it (its words stay). `hit`: what the app
   * says is there (none: it did not answer, so the page). `edit`: an added note being written again, at the element it has.
   */
  const openDraft = (hit: Hit | null, o: { dropped?: boolean; edit?: Note } = {}) => {
    const page = o.edit?.page ?? s.app?.page() ?? null, h = hit ?? WHOLE, had = s.draft, dropped = o.dropped ?? had?.dropped ?? false;
    if (!s.aiming) start(false);   // a note is written with aiming on, whatever opened it (the hand, a chip): the next one is a click away (what is under the pointer is what was picked: nothing lights until it moves)
    if (s.hit) lit(null);   // what the pointer had lit is not what was picked (a key picked it): its name tag would sit over the note
    const { tag: label, full } = wordsFor(h, page?.title ?? 'This page');
    s.draft = { key: had?.key ?? ++s.dkey, id: o.edit?.id ?? had?.id, hit: h, target: o.edit?.target ?? targetOf(h, page, label), label: o.edit?.target.label ?? label, whole: o.edit?.whole ?? full, page, text: o.edit?.text ?? had?.text ?? '', dropped, geo: !o.edit && !!h.area && h.count === undefined };
    s.part = h.area ?? h.element?.rect ?? null; s.clear = h.clear ?? null;
    if (!dropped) s.drop = null;   // a click or a crumb, not the hand: no spot where it was let go
    if (had && o.dropped) sit();   // the hand dropped it on another element while a note is open: it hops from where it landed to its seat (a note that opens now has the seat drawn first: note-popover.tsx asks)
    s.reveal = true; s.nside = had ? s.nside : '';
    say(`${s.draft.label}. Write what should change.`);
    emitDraft(); wake();
  };
  /** The character comes to the seat in the note, from wherever it is (the spot it was let go at, home), and listens: its eyes are on the cursor. */
  const sit = () => {
    const c = P.current.cinder, el = s.seat, f = s.note?.querySelector('textarea');
    if (!c || !el || !f || !s.draft) return;
    s.drop = null;   // the spot where it was let go gives way to the seat
    void c.work(el, { mood: 'listening' });
    c.attend?.(f, 600_000);
  };
  /** The note is over: the character's eyes are off the cursor and it leaves the seat (home, or back to the part being worked on), after `stay` ms if it is to be seen reacting; not if something has taken it since. */
  const rise = (stay: number) => {
    const c = P.current.cinder, el = s.seat, f = s.note?.querySelector('textarea');
    clearTimeout(s.nodT); s.typed = 0;
    if (!c) return;
    if (f) c.attend?.(f, 0);
    const go = () => { if (!s.draft && el && c.state().work === el) { if (s.working) visit(); else void c.home(); } };
    if (stay) setTimeout(go, stay); else go();
  };
  /** Keyboard focus is given back where the person was: to `to` (the chip of a note that was opened from it), else the composer's Point button (which does not end aiming, as the field does). Only when it was in the note or on nothing: a click elsewhere has put it where they want it. */
  const refocus = (to?: HTMLElement | null) => {
    const at = document.activeElement;
    if (at && at !== document.body && !s.note?.contains(at)) return;
    (to ?? document.querySelector<HTMLElement>('.k-composer__point'))?.focus({ preventScroll: true });
  };
  const closeDraft = (stay = 0) => {
    const d = s.draft;
    if (!d) return;
    s.draft = null; ui.draft(null);
    refocus(d.id !== undefined && s.notes.some((n) => n.id === d.id && !n.sent) ? document.querySelector<HTMLElement>(`.k-chip__open[data-note="${d.id}"]`) : null);
    s.part = null; s.clear = null;
    if (s.working) s.posted = '';   // the app says where the part being worked on is again
    appClear();
    if (s.drop) { s.drop = null; void P.current.cinder?.home(); }
    rise(stay);
    say(''); wake();
    if (s.aiming && s.px >= 0) requestAnimationFrame(() => { if (s.aiming && !s.draft) aimAt(s.px, s.py); });   // what the pointer is over lights again at once: the next note is a click away
  };
  /** The note is added (its words and where), the popover goes, a pin stays and aiming goes on. `go`: and the request is made now, with the composer's own words. */
  const addNote = (go = false) => {
    const d = s.draft, text = d?.text.trim().slice(0, NOTE_TEXT_CAP);
    if (!d || !text) return;
    const old = d.id === undefined ? undefined : s.notes.find((n) => n.id === d.id && !n.sent), c = P.current.cinder, part = s.part;
    let note = old;
    if (old) Object.assign(old, { text, target: d.target, whole: d.whole, page: d.page });
    else if (s.notes.filter((n) => !n.sent).length < NOTES_MAX) s.notes.push(note = { id: ++s.nid, text, target: d.target, whole: d.whole, page: d.page, sent: false });
    else return;
    // a new note's pin is thrown to its place from the character's hand: the app is asked to hold the pin back and to say where it goes, and it comes in as the ember lands
    const throws = !old && !go && !reducedMotion() && !!c?.state().shown && speaks() && !s.app?.off();
    if (throws) {
      unhold();
      s.hold = { id: note!.id, at: null, est: part ? [part[0] - 4, part[1] - 4] : null, t0: performance.now(), flying: false };
      s.holdT = setTimeout(flyPin, 200);   // the app did not say where in time: the corner of the part
      s.safeT = setTimeout(release, 2500);
    }
    closeDraft(go ? 450 : 0); s.posted = ''; emitNotes();
    say(old ? 'Note changed' : 'Note added');
    void c?.react(old ? 'nod' : 'delight');
    if (!old && !throws && !go) setTimeout(() => c?.say('Noted', { ms: 1800 }), 160);   // (after the field has lost the cursor: nothing is said over typing)
    if (go && P.current.send) { end(false); if (narrow()) P.current.setTab('chat'); P.current.send(); }
    wake();
  };
  /** The held pin is let go: the app draws it (and it pops in). */
  const release = () => {
    clearTimeout(s.holdT); clearTimeout(s.safeT);
    if (s.hold) { s.hold = null; s.posted = ''; wake(); }
  };
  /** Nothing is held back and no ember is in the air. */
  const unhold = () => { s.ember?.(); s.ember = null; release(); };
  /** The ember goes from the character's hand to where the held pin goes (what the app said, else the corner of the part), and the pin comes in as it lands. */
  const flyPin = () => {
    const h = s.hold, c = P.current.cinder;
    if (!h || h.flying) return;
    if (!c) { release(); return; }
    h.flying = true;
    const to = (): [number, number] | null => {   // null: the frame, or where the pin goes, is not known (any more)
      const b = frameBox(), at = h.at ?? h.est;
      if (!b || !at) return null;
      const v = visible(b.f), [x, y] = toStudio(b.r, b.k, [at[0], at[1], 0, 0]);
      return [between(x, v.l + 8, v.r - 8), between(y, v.t + 8, v.b - 8)];
    };
    const st = c.state(), tx = to()?.[0] ?? innerWidth / 2, app = frameBox()?.f;
    s.ember = throwEmber([st.x + (tx >= st.x ? 14 : -14), st.y - 22], to, () => { s.ember = null; release(); c.say('Noted', { ms: 1800 }); }, readCharacter(), app ? [app] : undefined);
  };
  const removeNote = (id: number) => {
    s.notes = s.notes.filter((n) => n.id !== id || n.sent);
    if (s.hold?.id === id) unhold();
    if (s.draft?.id === id) closeDraft();
    s.posted = ''; emitNotes(); say('Note removed'); wake();
  };
  /** A note's chip was pressed: the note is written again, with its element selected in the app. */
  const editNote = (id: number) => {
    const n = s.notes.find((x) => x.id === id && !x.sent), a = s.app;
    if (!n || !a || P.current.on === false) return;
    s.pickSeq++;   // what was asked of the app and is not answered yet is not wanted: this note is the one that opens
    if (s.draft?.text.trim()) addNote();   // another note's words are not thrown away by opening this one
    const t = n.target, e = t.element;
    openDraft({ marks: t.marks ?? [], element: e ? { tag: e.tag, role: e.role, name: e.name, text: e.text, rect: e.rect } : null, path: e?.path, area: t.area, inside: t.inside, rev: t.rev, view: t.view }, { edit: n });
    if (pageKey(n.page) === pageKey(a.page()) && speaks()) post({ type: 'track', ...addrOf(t) });
  };
  /** A crumb was pressed: the selection moves to that container (or back down), and the popover follows it. */
  const crumb = (level: number) => {
    const d = s.draft;
    if (!d?.hit.chain || d.hit.area) return;
    s.n = s.wn = s.app!.bridge().next();
    post({ type: 'widen', to: level, n: s.n });
  };
  const setText = (v: string) => {
    const d = s.draft;
    if (!d) return;
    s.typed += Math.abs(v.length - d.text.length);
    d.text = v.slice(0, NOTE_TEXT_CAP); emitDraft();
    clearTimeout(s.nodT);   // the character nods when the person stops for a moment after writing some words: once for a pause, and nothing on each key
    s.nodT = setTimeout(() => { if (s.draft && s.typed >= NOD_CHARS) { s.typed = 0; void P.current.cinder?.react('nod'); } }, NOD_AFTER);
  };

  /** The words that go with a request: the notes it carries (their pins stay where they are until the change ends). */
  const takeNotes = (): RequestNote[] => {
    if (s.draft?.text.trim()) addNote();   // words typed in an open note go with the rest
    const out = s.notes.filter((n) => !n.sent).slice(0, NOTES_MAX);   // a request takes this many: notes given back after others were written can be more, and the rest stay as chips for the next
    for (const n of out) n.sent = true;
    if (out.length) { unhold(); s.posted = ''; emitNotes(); }   // they go with the request: their pins are not held back
    return out.map((n) => ({ text: n.text, target: n.target }));
  };

  /** Asks the app what is at a point (the pointer's, or the element it has lit when there is none): the answer opens the note there. No answer in 400 ms: the page. */
  const pickApp = async (at?: [number, number], dropped = false) => {
    const a = s.app, b = frameBox();
    if (!a || !b) { s.drop = null; return; }
    const why = a.off();
    if (why) { s.drop = null; pill('off', why); say(why); wake(); return; }
    if (!speaks()) { rebuild(); openDraft(null, { dropped }); return; }
    const [x, y] = at ? toFrame(b.r, b.k, at[0], at[1]) : [undefined, undefined], t = ++s.pickSeq;
    const hit = await a.bridge().ask({ type: 'pick', x, y }, 'picked');
    if (t !== s.pickSeq || s.app !== a || (!dropped && !s.aiming)) return;   // Esc, the Point button or the App view's closing came first: the note does not open (a character let go on the app was not aiming)
    openDraft(hit, { dropped });
  };
  // ---- a box dragged over the app
  const bandOff = () => s.band?.removeAttribute('data-on');
  const bandAt = (l: number, t: number, w: number, h: number) => {
    const o = s.band!;
    o.style.width = `${w}px`; o.style.height = `${h}px`; o.style.transform = `translate3d(${l}px,${t}px,0)`;
    o.setAttribute('data-on', '');
  };
  /** The rubber band, in Studio's pixels (the pointer is Studio's while aiming, so it follows it with no wait for the app), kept inside what can be seen of the frame. */
  const band = (x0: number, y0: number, x1: number, y1: number) => {
    const b = frameBox();
    if (!b || !s.band) return;
    const v = visible(b.f), l = between(Math.min(x0, x1), v.l, v.r), t = between(Math.min(y0, y1), v.t, v.b), r = between(Math.max(x0, x1), v.l, v.r), bt = between(Math.max(y0, y1), v.t, v.b);
    bandAt(l, t, r - l, bt - t);
  };
  /** An area of an app that cannot say what it holds has no outline of the app's own: the box stays drawn, over the frame's pixels where it was drawn, while its note is written. */
  function placeBand() {
    if (!s.band || s.press?.box || s.touch?.box) return;
    const a = s.draft?.geo ? s.draft.hit.area : null, b = frameBox();
    if (a && b) { const [x, y, w, h] = toStudio(b.r, b.k, a); bandAt(x, y, w, h); } else if (!s.band.dataset.wait) s.band.removeAttribute('data-on');
  }
  /** The box is let go: the app says which elements it holds (and draws them); an app that does not answer gives the area by its box alone. The band stays until the app has drawn its own. */
  const finishBox = async (x0: number, y0: number, x1: number, y1: number) => {
    const b = frameBox();
    if (!b || s.app?.off()) { bandOff(); return; }
    const v = visible(b.f), l = between(Math.min(x0, x1), v.l, v.r), t = between(Math.min(y0, y1), v.t, v.b), r = between(Math.max(x0, x1), v.l, v.r), bt = between(Math.max(y0, y1), v.t, v.b);
    if (r - l < 6 && bt - t < 6) { bandOff(); void pickApp([x1, y1]); return; }   // hardly moved: a click
    const [fx, fy] = toFrame(b.r, b.k, l, t), area: Rect = [Math.round(fx), Math.round(fy), Math.round((r - l) / b.k), Math.round((bt - t) / b.k)];
    const bd = s.band!, a = s.app, seq = ++s.pickSeq;
    bd.dataset.wait = '';   // the box stays drawn until the app has drawn its own, or the note holds it
    const hit = speaks() ? await s.app!.bridge().ask({ type: 'box', x: area[0], y: area[1], w: area[2], h: area[3] }, 'picked') : null;
    if (seq === s.pickSeq && s.aiming && s.app === a) openDraft(hit?.area ? hit : { marks: [], element: null, area, inside: [] });   // (not after Esc, the Point button or the App view's closing)
    delete bd.dataset.wait; placeBand();
  };

  /** Aiming ends: the character is back in the project's mood. A note being written is added if it has words, else it goes. `restore`: nothing was picked of Studio's own (Esc, Cancel), so the tab is as it was and it points at the old target again. */
  function end(restore: boolean) {
    if (!s.aiming) return;
    s.pickSeq++;   // what was asked of the app and is not answered yet is not wanted
    if (s.draft?.text.trim()) addNote();
    closeDraft();   // (one that could not be added, the request being full, goes)
    if (s.drop) { s.drop = null; void P.current.cinder?.home(); }   // a character let go on the app, and its pick not answered: it goes home
    s.aiming = false; ui.aiming(false);
    document.documentElement.removeAttribute('data-aiming');
    setLit(null); say('');
    refocus();   // the keys were Studio's while aiming: the person goes on from the Point button, not from the top of the page
    if (s.pill?.dataset.kind === 'off') pill(null);
    leaveApp(); bandOff(); clearTimeout(s.touch?.hold); s.press = s.touch = null;
    const { cinder, mood, setTab } = P.current;
    cinder?.mood(mood ?? 'idle');
    if (restore) { if (s.was !== undefined) setTab(s.was); const el = mine(); if (el) go(el); }
    s.was = undefined;
  }
  const start = (aim = true) => {
    const p = P.current;
    if (!p.on || s.aiming) return;
    if (aim && speaks() && !s.app!.off()) { s.n = s.app!.bridge().next(); s.aimed = true; post({ type: 'aim', n: s.n }); }   // where the app's pointer last was, if it is still inside it: Studio cannot see a pointer over the app
    // what the pointer is over lets go of it first (a map piece it lit, a tooltip): the real leaves are held back from here on
    for (const el of document.querySelectorAll(':hover')) for (const t of ['pointerleave', 'mouseleave']) el.dispatchEvent(new PointerEvent(t, { pointerType: 'mouse' }));
    s.aiming = true; ui.aiming(true);
    document.documentElement.setAttribute('data-aiming', '');
    if (narrow()) { s.was = p.tab; p.setTab('panel'); }
    if (typing(document.activeElement)) (document.activeElement as HTMLElement).blur();   // nothing is typed while aiming (typing in the composer ends it)
    if (s.app && document.activeElement === s.app.frame()) (document.activeElement as HTMLElement).blur();   // the keys are Studio's again: the app had them
    if (p.cinder) { p.cinder.mood('listening'); if (s.target) void p.cinder.home(); }   // the character attends to the hunt, eyes on the pointer (an old target is pointed at again if nothing is picked)
    say(HINT + (s.app ? HINT_APP : ''));
    const why = s.app?.off();
    if (why) { pill('off', why); say(why); }
    if (aim && s.px >= 0) aimAt(s.px, s.py);   // what the pointer is already over lights at once, not at its next move
    wake();
  };
  const drop = () => {
    s.target = s.held = null; s.gone = false; ui.target(null); ui.gone(false); wake();
  };
  /** A pick of Studio's own piece: the target is the piece, the character goes to it and points, the composer takes the cursor. */
  const pick = (el: HTMLElement) => {
    const p = P.current;
    const words = shown(el).replace(/\s+/g, ' ').trim().slice(0, TARGET_TEXT_CAP);   // what it said when it was picked: the server believes a position only while the words there are these
    s.target = { surface: 'studio', ...identity(el), label: labelOf(el), ...(words ? { text: words } : {}) };
    s.held = el; s.gone = false;
    ui.target(s.target); ui.gone(false);
    end(false);
    if (narrow()) p.setTab('chat');
    if (s.pop && !reducedMotion()) { s.pop.set(103.5); s.pop.to(100); }   // the outline settles onto it
    wake();
    go(el);
    requestAnimationFrame(() => p.focus());   // after the tab has changed: the composer is drawn
  };
  /** What the app tells: what is under the pointer, how far the selection has moved, the notes it cannot find, its own key for pointing. */
  const onApp = (m: FromAppMsg | { type: 'ready' }) => {
    if (m.type === 'ready') { s.posted = ''; if (s.draft) s.retrack = true; wake(); return; }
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
      if (s.draft && m.rect) { s.part = m.rect; if (m.clear) s.clear = m.clear; wake(); }
      return;
    }
    if (m.type === 'noted') {
      const h = s.hold;
      if (h && m.held?.id === h.id && !h.at) { h.at = m.held.at; setTimeout(flyPin, Math.max(0, 70 - (performance.now() - h.t0))); }   // the pin's place is known: the ember goes, after the character has crouched to leave
      const g = new Set(m.gone);
      if (g.size !== s.lostN.size || [...g].some((i) => !s.lostN.has(i))) { s.lostN = g; emitNotes(); }
      if (s.working && !s.draft) {   // the part being worked on: the character goes to it where there is room
        const first = !s.part, was = s.part;
        s.part = m.work?.rect ?? null; s.clear = m.work?.clear ?? null;
        if (was && s.part && Math.abs(was[1] - s.part[1]) > 6 && performance.now() - s.revealAt > 900 && handOn()) s.paused = true;   // it moved and Studio did not ask: the person has the app, and following waits
        if (!s.roomed && s.part && s.part[1] + s.part[3] > 0) {   // shown by `reveal` (to the edge): moved down a little, so the character has room above it
          s.roomed = true;
          const lack = APP_ROOM - s.part[1];
          if (lack > 8) post({ type: 'scroll', x: s.part[0] + s.part[2] / 2, y: Math.max(s.part[1], 0) + 4, dx: 0, dy: -lack });
        }
        if (first && s.part) visit(); else if (!s.part && s.ghost && keeps(s.ghost)) void P.current.cinder?.home();
        wake();
      }
      return;
    }
    if (m.type !== 'over') return;
    if (m.n && m.n < s.n) {   // an answer to an older aim is not shown, but a slow app that answers is not a silent one: the wait for the answer that armed it is over (it is not "Page")
      if (m.n >= s.waitN) { clearTimeout(s.waitTimer); s.wait = 0; }
      return;
    }
    if (m.hit.outside || s.press?.box || s.touch?.box) return;   // the pointer is not in the app (nothing is under it), or draws a box (what it passed over is not lit)
    if (s.draft && !m.n && matchMedia('(pointer: coarse)').matches) return;   // a finger is not a pointer: what scrolls under where it tapped is not lit
    if (s.draft && m.n && m.n === s.wn) { openDraft(m.hit); return; }   // the answer to a crumb: the selection is another element (an answer with no `n` is the page scrolling under the pointer)
    clearTimeout(s.waitTimer); s.wait = 0;
    if (s.aiming || carrying()) {
      const h = m.hit;
      if (h.wrapped && s.pieces?.length) { leaveApp(); setLit(s.pieces[s.dir > 0 ? 0 : s.pieces.length - 1]); s.pieces = null; return; }
      s.pieces = null;
      const sel = s.draft?.hit.element?.rect, there = h.element?.rect;
      lit(sel && there && sel.every((v, i) => Math.abs(v - there[i]) < 1) ? null : h);   // what the note is already about needs no name tag over it
    }
  };
  /** Up and down: the element around the one lit, and back. */
  const widen = (dir: 1 | -1) => { s.n = s.wn = s.app!.bridge().next(); post({ type: 'widen', dir, n: s.n }); };
  /** The character works at the part being worked on, where there is room (else where it works now). */
  const visit = () => {
    const c = P.current.cinder;
    if (!c) return;
    if (s.ghost && s.part && roomed()) { c.clearance?.(s.ghost, give); void c.work(s.ghost); }
    else { void c.home(); c.mood('working'); }
  };
  /** The request with notes went: aiming is over, the pins stay and the character works at the first of them until the change ends (`settle`), or the notes come back. */
  const work = () => {
    end(false);
    s.working = true; s.ran = false; s.part = null; s.clear = null; s.paused = false; s.posted = '';   // a run begins: following is back, and the app is told which note is being worked on
    clearTimeout(s.workTimer);   // (`took` starts the wait once the request is known to have gone)
    visit(); wake();
  };
  /** The request that carries the notes was taken by the server: a change that is never seen to run within 20 s (a run that began and ended between two reads of the jobs) does not leave the pins on. A run that is seen ends them itself (`settle`). */
  const took = () => {
    clearTimeout(s.workTimer);
    if (s.working && !s.ran) s.workTimer = setTimeout(() => settle(false, true), 20_000);
  };
  /** The words that go with it are sent: Studio's own piece goes with them and the character works on it until the run's own drivers move it; notes keep their pins. `ran`: a request that makes no run (a brief edit) ends the work. */
  const sent = (ran?: Promise<unknown>) => {
    if (s.notes.some((n) => n.sent) && !s.working) work();
    if (!s.target) return;
    const el = mine(), { cinder } = P.current;
    drop();
    if (!cinder) return;
    if (!el) { void cinder.home(); return; }
    const at = cinder.state().work;   // where it stands to point (a section's page); none: there was no room to show itself, it points from home
    if (at) void cinder.work(at); else { void cinder.home(); cinder.mood('working'); }
    void ran?.then(() => {
      if (s.target || !el || !keeps(el, at)) return;   // a target is back (the edit did not go) or another is picked: it points, it does not go home
      cinder.mood(P.current.mood ?? 'idle');
      void cinder.react('nod').then(() => cinder.home());
    });
  };
  /** The change ended (done, failed or stopped): the pins go. `running`: one is under way now. `late`: the wait for one to be seen is over. */
  const settle = (running: boolean, late = false) => {
    if (running) { s.ran = true; clearTimeout(s.workTimer); return; }   // seen to run: the run's own end is what ends the pins, however long it lasts
    if (!s.working || (!s.ran && !late)) return;
    leave();
  };
  /** The notes that went are done with: their pins go, and the character goes home. */
  const leave = () => {
    const g = s.ghost, { cinder } = P.current;
    clearTimeout(s.workTimer); s.working = s.ran = false;
    s.notes = s.notes.filter((n) => !n.sent); s.part = null; s.clear = null; s.posted = '';
    emitNotes(); wake();
    if (g && cinder && keeps(g)) { void cinder.home(); cinder.mood(P.current.mood ?? 'idle'); }
  };
  /** What goes with a request: Studio's own piece, unless it has left the document (the chip says so, and the request goes without). */
  const take = () => (mine() ? s.target ?? undefined : undefined);
  /** The chip is removed: the character goes home, unless it has gone to work on something else. */
  const clear = () => {
    const el = s.held, { cinder } = P.current;
    drop();
    if (el && cinder && keeps(el)) void cinder.home();
  };
  /** The request that carried them did not go: they are back, as they were picked, unless another has been picked since. Its piece may have left meanwhile: it is `gone`, and says so. */
  const restore = (t?: Target, back?: RequestNote[]) => {
    if (back?.length) {
      for (const b of back) {
        const n = s.notes.find((x) => x.sent && x.target === b.target);
        if (n) n.sent = false; else if (s.notes.length < NOTES_MAX) s.notes.push({ id: ++s.nid, text: b.text, target: b.target, whole: b.target.label, page: b.target.page ? { ...b.target.page, title: b.target.page.path } : null, sent: false });
      }
      if (s.working && !s.notes.some((n) => n.sent)) {   // nothing went after all: the character stops working at the part and is as the project's mood has it
        clearTimeout(s.workTimer); s.working = s.ran = false; s.part = null; s.clear = null;
        const c = P.current.cinder;
        if (c && s.ghost && keeps(s.ghost)) { void c.home(); c.mood(P.current.mood ?? 'idle'); }
      }
      s.posted = ''; emitNotes(); wake();
    }
    if (!t || t.surface !== 'studio' || s.target || !P.current.on) return;   // another is picked since
    s.target = t; s.held = find(t.piece!); s.gone = !s.held;
    ui.target(t); ui.gone(s.gone);
    if (s.held) go(s.held);
    wake();
  };
  const reset = () => {
    unhold(); closeDraft(); end(false); if (s.target) drop();
    clearTimeout(s.workTimer); s.working = s.ran = false; s.notes = []; s.part = null; s.posted = ''; s.told = false; emitNotes();   // (another project starts clean: what is said once about it is said again)
  };
  /** The App view takes the app in (and out, when it closes: the notes written and not sent stay, as chips "on" their page; the pins of those that went are done with). */
  const attach = (a: AppSurface | null) => {
    s.unlisten?.(); s.unlisten = null;
    const left = !a && !!s.app;
    if (left) {
      end(false); unhold(); closeDraft();   // aiming ends, and a note being written is added if it has words
      s.drop = null; clearTimeout(s.workTimer); s.working = s.ran = false; s.notes = s.notes.filter((n) => !n.sent); s.part = null; s.posted = ''; s.pageAt = undefined; pill(null);
    }
    s.app = a;
    if (left) emitNotes();   // (with no app, every chip that is left is "on" its page)
    if (a) s.unlisten = a.bridge().listen(onApp);
  };

  /** The outline, the live region and the listeners: while the page is there. */
  const mount = () => {
    s.pop = window.Kiln?.motion ? window.Kiln.motion.spring({ value: 100, response: .3 }) : null;   // in percent: a spring is settled within .05 of its unit, which is 5 % of a scale
    const o = s.outline = document.createElement('div'), st = s.status = document.createElement('div');
    const g = s.ghost = document.createElement('div'), tg = s.tag = document.createElement('div'), pl = s.pill = makeLine(), bd = s.band = document.createElement('div');
    o.className = 's-point'; o.setAttribute('aria-hidden', 'true');
    g.className = 's-point-at'; g.setAttribute('aria-hidden', 'true');
    tg.className = 's-point-tag'; tg.setAttribute('aria-hidden', 'true');
    bd.className = 's-point-band'; bd.setAttribute('aria-hidden', 'true');
    pl.addEventListener('click', () => { s.paused = false; s.revealAt = performance.now(); post({ type: 'reveal', ...(s.working && !s.draft ? { note: s.notes.find((n) => n.sent)?.id } : {}) }); });
    st.className = 'k-sr'; st.setAttribute('role', 'status'); st.setAttribute('aria-live', 'polite');
    document.body.append(o, g, tg, bd, pl, st);
    const vv = window.visualViewport, keyboard = () => document.documentElement.style.setProperty('--kb', `${vv ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0}px`);   // how much of the window a phone's keyboard covers: the note's sheet sits above it
    vv?.addEventListener('resize', keyboard); vv?.addEventListener('scroll', keyboard); keyboard();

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
      if (next) {
        const was = next.getBoundingClientRect();
        next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const now = next.getBoundingClientRect();
        if (was.top !== now.top || was.left !== now.left) holdWork(next);   // the person asked for it (Tab) and it moved the pane: following does not take it back once aiming ends (a piece already in view moves nothing, and pauses nothing)
        setLit(next);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.closest?.('.s-point-note')) return;   // the note's own keys (note-popover.tsx)
      if (e.key === '.' && P.current.on && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(e.target) && !modalOpen()) {
        e.preventDefault(); e.stopPropagation();
        if (s.aiming) end(true); else start();
        return;
      }
      if (!s.aiming) return;
      if (e.metaKey || e.ctrlKey || e.altKey) { end(true); return; }   // a shortcut (⌘K, ⌘\) is for the page: aiming ends and it goes on
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (s.draft) closeDraft(); else end(true); }   // the first Esc closes the note, the next leaves
      else if (e.key === 'Enter') {
        e.preventDefault(); e.stopPropagation();
        if (s.lit) pick(s.lit);
        else if (s.hit) void pickApp();   // another element lit while a note is open: the note moves to it, with its words
        else if (s.draft) s.note?.querySelector('textarea')?.focus();
      }
      else if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); step(e.shiftKey ? -1 : 1); }
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && s.hit && s.app) { e.preventDefault(); e.stopPropagation(); widen(e.key === 'ArrowUp' ? 1 : -1); }
    };
    /** A finger dragging over the app while aiming scrolls it (the app does not get the touch): the page moves with the finger. Held a moment first, it draws a box. */
    const drag = (e: PointerEvent) => {
      const t = s.touch, b = frameBox(); if (!t || !b || e.pointerId !== t.id) return false;
      if (t.box) { band(t.x0, t.y0, e.clientX, e.clientY); return true; }
      const dx = e.clientX - t.x, dy = e.clientY - t.y, now = performance.now(), dt = Math.max(now - t.at, 1);
      t.far += Math.abs(dx) + Math.abs(dy);
      if (t.far > HOLD_PX) { s.dragged = true; clearTimeout(t.hold); }
      if (s.dragged && (dx || dy)) {
        const [fx, fy] = toFrame(b.r, b.k, e.clientX, e.clientY);
        post({ type: 'scroll', x: fx, y: fy, dx: -dx / b.k, dy: -dy / b.k });
        t.vx = .7 * t.vx + .3 * (-dx / b.k / dt); t.vy = .7 * t.vy + .3 * (-dy / b.k / dt);   // px/ms, the page's way
      }
      t.x = e.clientX; t.y = e.clientY; t.at = now;
      return s.dragged;
    };
    /** The finger lets go: after a hold it drew a box, and the box is let go; moving, the app goes on scrolling and slows (it holds the momentum); still, it was a tap. */
    const lift = (e: PointerEvent) => {
      const t = s.touch, b = frameBox(); if (!t || e.pointerId !== t.id) return;
      s.touch = null; clearTimeout(t.hold);
      if (t.box) { if (e.type === 'pointerup') void finishBox(t.x0, t.y0, e.clientX, e.clientY); else bandOff(); return; }
      if (s.dragged && b && performance.now() - t.at < 80 && Math.hypot(t.vx, t.vy) > .05) {
        const [fx, fy] = toFrame(b.r, b.k, t.x, t.y);
        post({ type: 'scroll', x: fx, y: fy, dx: 0, dy: 0, fling: [t.vx, t.vy] });
      }
    };
    const onMove = (e: PointerEvent) => {
      s.px = e.clientX; s.py = e.clientY;
      const pr = s.press;
      if (pr && e.pointerId === pr.id) {
        if (!pr.box && Math.hypot(e.clientX - pr.x, e.clientY - pr.y) >= DRAG_PX) { pr.box = true; s.dragged = true; leaveApp(); }   // the app is asked to let go of what the pointer lit, whether or not its answer is here yet
        if (pr.box) { band(pr.x, pr.y, e.clientX, e.clientY); return; }
      }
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
      if (e.type !== 'pointerdown') return;
      const d = e as PointerEvent;
      s.dragged = false;
      const inApp = !!s.app && !s.app.off() && overApp(d.clientX, d.clientY);
      if (d.pointerType === 'touch') {   // a finger has no hover: lit under it as it lands
        aimAt(d.clientX, d.clientY);
        if (inApp) {
          s.touch = { id: d.pointerId, x: d.clientX, y: d.clientY, at: performance.now(), vx: 0, vy: 0, far: 0, x0: d.clientX, y0: d.clientY, box: false };
          s.touch.hold = setTimeout(() => { if (s.touch && !s.dragged) { s.touch.box = true; s.dragged = true; leaveApp(); navigator.vibrate?.(8); band(s.touch.x0, s.touch.y0, s.touch.x0, s.touch.y0); } }, HOLD_MS);   // held still: the finger draws a box
          const b = frameBox(); if (b) { const [fx, fy] = toFrame(b.r, b.k, d.clientX, d.clientY); post({ type: 'scroll', x: fx, y: fy, dx: 0, dy: 0 }); }   // a page still gliding stops under the finger
        }
      } else if (inApp && d.button === 0) s.press = { id: d.pointerId, x: d.clientX, y: d.clientY, box: false };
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
    const onUp = (e: PointerEvent) => {
      const pr = s.press;
      if (pr && e.pointerId === pr.id) { s.press = null; if (pr.box && e.type === 'pointerup') void finishBox(pr.x, pr.y, e.clientX, e.clientY); else if (pr.box) bandOff(); }
      lift(e);
      if (!s.aiming) { if (s.lit) setLit(null); if (s.hit) leaveApp(); }
    };
    /** The cursor goes into the composer: aiming is over (what is typed is the message's own). */
    const onFocus = (e: FocusEvent) => { if (s.aiming && (e.target as Element | null)?.matches?.('.k-composer__input')) end(true); };
    addEventListener('keydown', onKey, true);
    document.addEventListener('pointermove', onMove as EventListener, { capture: true, passive: true });
    addEventListener('pointerup', onUp as EventListener, true);
    addEventListener('pointercancel', onUp as EventListener, true);
    addEventListener('scroll', onScroll, { capture: true, passive: true });
    addEventListener('wheel', onWheel, { capture: true, passive: false });
    addEventListener('focusin', onFocus as EventListener, true);
    for (const t of QUIET) addEventListener(t, quiet, true);
    addEventListener('click', onClick as EventListener, true);
    return () => {
      removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointermove', onMove as EventListener, true);
      removeEventListener('pointerup', onUp as EventListener, true);
      removeEventListener('pointercancel', onUp as EventListener, true);
      removeEventListener('scroll', onScroll, true);
      removeEventListener('wheel', onWheel, true);
      removeEventListener('focusin', onFocus as EventListener, true);
      for (const t of QUIET) removeEventListener(t, quiet, true);
      removeEventListener('click', onClick as EventListener, true);
      vv?.removeEventListener('resize', keyboard); vv?.removeEventListener('scroll', keyboard);
      cancelAnimationFrame(s.raf); s.raf = 0;
      clearTimeout(s.waitTimer);
      document.documentElement.removeAttribute('data-aiming');
      o.remove(); g.remove(); tg.remove(); bd.remove(); pl.remove(); st.remove(); s.outline = s.status = s.ghost = s.tag = s.pill = s.band = null;
    };
  };
  /** Dropped on a piece: a pick, and the character lands on it (the creature asks when it is let go; Cinder never does). Dropped on the app, it stays where it was let go (small, while the note is written) and the app is asked what is exactly there. */
  const drive = (cinder: CinderApi | null, on: boolean) => {
    if (!cinder || !on) return;
    if (s.ghost) cinder.clearance?.(s.ghost, give);   // from the first drop: the character asks the room over a part of the app through this, not the page's own look at the frame
    cinder.onDrop = (x, y) => {
      const el = pieceAt(x, y);
      if (el) { pick(el); return el; }
      if (!s.app || !overApp(x, y)) return null;
      const why = s.app.off();
      if (why) { pill('off', why); say(why); wake(); return null; }
      s.drop = [x, y]; placeGhost(); wake();   // the spot is placed now: the character lands on it as it is let go
      void pickApp([x, y], true);
      return s.ghost;
    };
    return () => { cinder.onDrop = undefined; };
  };
  const note = {
    /** The popover's element (the frame places it), and a look at where it goes (once it has drawn, before it is painted). */
    mount: (el: HTMLElement | null) => { s.note = el; },
    place: placeNote,
    /** The ledge in the card (the character's seat), and the character's coming to it as the note opens. */
    seat: (el: HTMLElement | null) => { s.seat = el; },
    sit,
    text: setText, add: addNote, cancel: () => closeDraft(), remove: (id: number) => removeNote(id), crumb, edit: editNote,
    delete: () => { const id = s.draft?.id; if (id !== undefined) removeNote(id); },
  };
  return { start, stop: () => end(true), clear, take, takeNotes, sent, took, settle, restore, reset, mount, drive, attach, note, put: (i: Input) => { P.current = i; } };
}

export type Pointing = ReturnType<typeof usePointing>;

export function usePointing(input: Input) {
  const [aiming, setAiming] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [gone, setGone] = useState(false);
  const [notes, setNotes] = useState<NoteChip[]>([]);
  const [draft, setDraft] = useState<NoteView | null>(null);
  const [pointer] = useState(() => makePointer({ aiming: setAiming, target: setTarget, gone: setGone, notes: setNotes, draft: setDraft }));
  useLayoutEffect(() => pointer.put(input));
  const { cinder, on, slug } = input;
  useEffect(() => pointer.mount(), [pointer]);
  useEffect(() => pointer.drive(cinder, on), [pointer, cinder, on]);
  useEffect(() => () => pointer.reset(), [pointer, on, slug]);   // no composer, or another project: nothing is pointed at
  const { start, stop, clear, take, takeNotes, sent, took, settle, restore, attach, note } = pointer;
  return useMemo(() => ({ aiming, target, gone, notes, draft, start, stop, clear, take, takeNotes, sent, took, settle, restore, attach, note }), [aiming, target, gone, notes, draft, start, stop, clear, take, takeNotes, sent, took, settle, restore, attach, note]);
}
