/**
 * The view follows the work (docs/superpowers/specs/2026-11-15-live-creature-design.md, "The view follows the work"). Every run calls `followWork` where it sends
 * the character to the piece it is making; this decides what the person sees:
 *   - the piece is in view: nothing to do (the character goes to it);
 *   - it is not, and following is on: its scroller glides (a spring on the scroll position, interruptible, a jump under reduced motion) until the piece is just in view with
 *     room above it for the character, and the character's parked trip lands by itself;
 *   - it is not, and following is off (the Follow switch in the pane's head) or paused (the person's hand: a wheel, a touch drag, a drag of the scrollbar or a scrolling key on that
 *     scroller): a line sits at the edge of the pane nearest the piece (work-line.ts: "Planning Invoices ↓ · Show"), the character stands on it, working, and looks toward the
 *     piece. What finished out of view meanwhile is counted on it until it is seen ("2 pages built").
 * Following is the person's to switch: a pause stays until they press Show or the switch (it does not end when the work is scrolled back into view, or when another run starts), and
 * the switch is remembered per browser. Nothing glides while the person is pointing, has a note open, is carrying the character or has the cursor in a field in that pane. On a phone
 * the tab that is not showing has a dot, and the same line above the tab bar; Show opens it. One polite status region says each piece, at most once a second.
 *
 * Everything runs from one tick over the pieces that are being made (120 ms, only while there are any): the glide, the line and the count are what the tick finds, so a piece
 * that is in view for a moment never shows a line, and pieces made faster than a glide takes go to the latest.
 */
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { cinderNow } from '@/hooks/use-cinder';
import { BODY_PX, TEXT_FIELD, clipOf, scrollersOf } from '@/creature/place';
import { clamp, reduced } from '@/creature/math';
import type { Tab } from '../frame/phone-tabs';
import { makeLine, setLine, type Edge } from './work-line';

/** A glide brings a piece this far under the top of its scroller: room for the whole character above it. */
const ROOM = BODY_PX + 8;
/** A piece whose top is this far under the top is in view (the character's eyes show over it). */
const SEEN = 36;
/** The air at the other sides, and between the line and its pane's edge. */
const PAD = 12;
const TICK = 120;
/** How long a piece is out of view before its line comes, and how long it is in view before the line goes. */
const APPEAR = 350, VANISH = 600;
/** The name of the piece that was made stays on the line this long when none is named yet; and the line's words change once a second at most. */
const HOLD = 600, DWELL = 1000;
const FOLLOW_KEY = 'studio.workspace.follow-work';
/** A focus this soon after a Tab or Shift+Tab is the person's hand; one a script moves after any other key (Esc closing a page zoomed into, a dialog giving the focus back) is not. */
const TAB_MS = 200;
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ']);
const narrow = () => matchMedia('(max-width: 760px)').matches;   // frame.css: the conversation and the panel are tabs

/** A scroller that keeps its own place (the thread sticks to its end): it says only whether the person has left the end (`paused`: they are reading above it), which is what following waits for; it never glides. */
export type Own = { paused: () => boolean };
export type WorkOpts = {
  /** The run (its job's id): its lines, its counts and what is said are its own; a pause is not (it stays through the next run). */
  run: string;
  /** The piece in the run: begun and finished by it. */
  key: string;
  /** What is being made, as the line says it ("Planning Invoices"). */
  say: string;
  /** How many more are in hand beside it ("and 2 more"), asked when the line is drawn. */
  more?: () => number;
  /** The scroller the piece is in, when it is not the nearest one that scrolls. */
  scroller?: HTMLElement;
  own?: Own;
  /** The piece is only told (its line, its count, what is said): the character is the run's own, and goes where it sends it. */
  quiet?: boolean;
};
type Piece = WorkOpts & { el: Element; at: number };
const idOf = (p: Pick<WorkOpts, 'run' | 'key'>) => `${p.run}:${p.key}`;
type Gone = { el: Element; noun: string; verb: string };
type Lane = {
  /** The scroller; none for a phone's tab. */
  sc: HTMLElement | null;
  tab?: Tab;
  run: string;
  /** The run is over: the lane goes once nothing is left to count. */
  over: boolean;
  own?: Own;
  built: Gone[];
  /** A glide under way, and the piece it goes toward (a glide that is not toward the latest piece is bent to it). `asked`: Show started it (or bent it): it runs to its end, whatever the person is doing, and only their hand stops it. */
  glide: { pt: KilnPoint; goal: [number, number]; el: Element | null; asked: boolean; stop: () => void } | null;
  line: HTMLButtonElement;
  /** The work is out of view (the tab's dot, the line). */
  visible: boolean;
  /** The line is drawn: not for a phone's tab that has only the conversation's "Studio is working" (the work is on the tab that shows: that tab only has a dot). */
  shown: boolean;
  /** The words on the line, when they were put there, and the piece's words last named (held while none is). */
  text: string;
  textAt: number;
  said: { text: string; at: number } | null;
  out: boolean;
  since: number;
  /** The person's hand is on it (the same as a wheel): used by what scrolls it for them (`holdWork`). */
  hold: () => void;
  /** Where a glide of ours last put the scroller: a `scroll` there is ours, not the person's. */
  put: [number, number] | null;
  /** When a Tab or Shift+Tab was last pressed. */
  tabAt: number;
  /** The run whose line was last said in the status region (once for each run). */
  told: string;
  /** The character's trip that `followWork` sent it on (what the tick decided), to hand back to the caller. */
  trip: Promise<boolean> | null;
  /** When it last had a piece. */
  idle: number;
  sent: Element | null;
  /** Whether the character can show itself on the line (asked of it every half second, not every tick), and when it was asked. */
  stands: boolean;
  askedAt: number;
  off: () => void;
};
/** What `sent` is while the character is at home, working, looking toward the piece the line speaks for. */
const HOME = {} as Element;

const S = {
  /** Until when the line's place is looked at each frame: a scroll, a resize or a pane sliding moves it; the tick looks at it otherwise. */
  until: 0,
  ro: null as ResizeObserver | null,
  pieces: new Map<string, Piece>(),
  lanes: new Map<Element | string, Lane>(),
  /** The piece the character is working on: the one a run last sent it to (the key of `pieces`). */
  lead: '',
  host: null as { tab: () => Tab; open: (t: Tab) => void } | null,
  region: null as HTMLElement | null,
  said: { text: '', at: 0, timer: 0 as ReturnType<typeof setTimeout> | 0 },
  timer: 0 as ReturnType<typeof setInterval> | 0,
  raf: 0,
  tabs: '',
  subs: new Set<() => void>(),
  /** The Follow switch (null: not read yet), and the scrollers the person's hand has paused: they stay paused, from run to run, until Show or the switch. */
  on: null as boolean | null,
  held: new Set<HTMLElement>(),
};
const emit = () => S.subs.forEach((f) => f());
const switchedOn = () => (S.on ??= (() => { try { return localStorage.getItem(FOLLOW_KEY) !== '0'; } catch { return true; } })());
/** The view follows the work in this lane: the switch is on, and the person's hand has not paused its scroller. */
const follows = (l: Lane) => switchedOn() && !(l.sc && S.held.has(l.sc));

/* ---------------- where a piece is ---------------- */
const canScroll = (e: Element) => {
  const s = getComputedStyle(e);
  return (/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) || (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1);
};
/** The nearest ancestor that scrolls right now (a map that fits does not). */
function scrollerOf(el: Element): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (canScroll(p)) return p;
  return null;
}
/** How far to move `[lo, hi]` to bring it inside `[a, b]` with `lead` of room in front; a piece too long for it only has its front brought in. */
const axis = (lo: number, hi: number, a: number, b: number, lead: number) => {
  if (hi - lo > b - a - lead) return lo < a + lead || lo > b - SEEN ? lo - (a + lead) : 0;
  return lo < a + lead ? lo - (a + lead) : hi > b ? hi - b : 0;
};
/** How far the scroller must move ([x, y], px) for `el` to be in view with `lead` of room above it and `pad` at its other sides. */
function need(el: Element, lead: number, pad = 0): [number, number] {
  const r = el.getBoundingClientRect(), v = clipOf(scrollersOf(el));
  return [axis(r.left, r.right, v.l, v.r - pad, pad), axis(r.top, r.bottom, v.t, v.b - pad, lead)];
}
const comfy = (el: Element) => { const [x, y] = need(el, SEEN); return Math.abs(x) < 4 && Math.abs(y) < 4; };
/** The person can see it, and the character can stand on it: its top edge is in view (place.ts `seen`: 30 px under the top) with a line's height of it showing. What they are told about when it is not; a glide wants more (`comfy`). */
function shows(el: Element) {
  const r = el.getBoundingClientRect(), v = clipOf(scrollersOf(el)), h = Math.min(r.height, 24), w = Math.min(r.width, 24);
  return el.getClientRects().length > 0 && r.top >= v.t + 30 && r.top <= v.b - h && r.right > v.l + w && r.left < v.r - w;
}
const edgeOf = (el: Element): Edge => { const [x, y] = need(el, SEEN); return Math.abs(y) >= Math.abs(x) ? (y < 0 ? 'above' : 'below') : x < 0 ? 'left' : 'right'; };
const tabOf = (el: Element): Tab | null => (el.closest('.s-convo') ? 'chat' : el.closest('.s-panel') ? 'panel' : null);
/** Nothing is being asked of the view: the person is pointing, writing a note, carrying the character, or typing in a field in this pane. */
function blocked(l: Lane) {
  const c = cinderNow(), a = document.activeElement, pane = l.sc?.closest('.s-panel, .s-convo');
  return document.documentElement.hasAttribute('data-aiming') || !!document.querySelector('.s-point-note[data-open]') || (!!c && (c.state().mode === 'drag' || c.state().pressed))
    || (!!a?.matches?.(TEXT_FIELD) && !!pane?.contains(a));
}

/* ---------------- lanes: a scroller (or a phone's tab) and what the person did to it ---------------- */
function laneFor(p: Piece): Lane | null {
  const el = p.el;
  if (!el.getClientRects().length) {   // not drawn: on a phone, the tab that is not showing
    const tab = tabOf(el);
    return S.host && tab && narrow() && S.host.tab() !== tab ? lane(`tab:${tab}`, null, tab, p) : null;
  }
  const sc = p.scroller ?? scrollerOf(el);
  return sc ? lane(sc, sc, undefined, p) : null;
}
function lane(key: Element | string, sc: HTMLElement | null, tab: Tab | undefined, p: Piece): Lane {
  let l = S.lanes.get(key);
  if (l) { if (p.own) l.own = p.own; return l; }
  const line = makeLine();
  line.setAttribute('data-cinder-top', '12');   // the character on it keeps 12 px from the window's top (place.ts `roomAt`)
  document.body.appendChild(line);
  l = { sc, tab, run: p.run, over: false, own: p.own, built: [], glide: null, line, visible: false, shown: false, text: '', textAt: 0, said: null, out: false, since: 0, hold: () => {}, put: null, tabAt: 0, told: '', trip: null, idle: performance.now(), sent: null, stands: true, askedAt: 0, off: () => {} };
  const me = l;
  line.addEventListener('click', () => show(me));
  if (sc) {
    const hand = () => { me.glide?.stop(); me.glide = null; if (!me.over && !S.held.has(sc)) { S.held.add(sc); emit(); } };   // the person's hand: it stops at once and stays stopped, until they say so
    me.hold = hand;
    // a press on the scroller itself (its blank, its scrollbar) only arms a pause: a click in the margin moves nothing. It is a hand when the scroller scrolls while the button is still down (a drag of the scrollbar, an overlay one too), unless a glide of ours did it,
    // or when a scrolling key comes before the next press with the focus on nothing (the browser sends PageDown and Space to the scroller last pressed: `armed`)
    let down = false, armed = false;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Tab') me.tabAt = performance.now();
      const t = e.target as Element | null, loose = t === document.body || t === document.documentElement;
      if (SCROLL_KEYS.has(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey && t && ((armed && loose) || sc.contains(t)) && !t.closest?.(`${TEXT_FIELD}, select, [role="slider"], [role="listbox"], [role="menu"], [role="tablist"]`) && !(e.key === ' ' && t.closest?.('button, a, [role="button"]'))) hand();
    };
    const press = (e: Event) => { armed = down = e.target === sc; };
    const release = () => { down = false; };
    const scrolled = () => { if (down && !(me.put && Math.abs(sc.scrollLeft - me.put[0]) < 1.5 && Math.abs(sc.scrollTop - me.put[1]) < 1.5)) hand(); };
    const focus = (e: FocusEvent) => { const t = e.target as Element; if (performance.now() - me.tabAt < TAB_MS && t.matches?.(':focus-visible') && !t.matches?.(TEXT_FIELD)) hand(); };   // Tab to a piece out of view: the browser scrolls to it, and that is the person's (a field they type in is `blocked`, not a hand; nor is a focus a script moves after another key)
    sc.addEventListener('wheel', hand, { passive: true });
    sc.addEventListener('touchmove', hand, { passive: true });
    sc.addEventListener('scroll', scrolled, { passive: true });
    for (const t of ['pointerdown', 'mousedown']) document.addEventListener(t, press, true);
    for (const t of ['pointerup', 'pointercancel', 'mouseup']) document.addEventListener(t, release, true);
    sc.addEventListener('focusin', focus);
    document.addEventListener('keydown', key);
    S.ro?.observe(sc);   // a pane that is resized (a split dragged) moves its line
    l.off = () => {
      sc.removeEventListener('wheel', hand); sc.removeEventListener('touchmove', hand); sc.removeEventListener('scroll', scrolled);
      for (const t of ['pointerdown', 'mousedown']) document.removeEventListener(t, press, true);
      for (const t of ['pointerup', 'pointercancel', 'mouseup']) document.removeEventListener(t, release, true);
      sc.removeEventListener('focusin', focus); document.removeEventListener('keydown', key); S.ro?.unobserve(sc);
    };
  }
  S.lanes.set(key, l);
  return l;
}
function retire(key: Element | string, l: Lane) {
  l.glide?.stop(); l.off(); l.line.remove(); S.lanes.delete(key);
}

/* ---------------- the glide ---------------- */
function glide(l: Lane, el: Element | null, asked = false) {
  const sc = l.sc;
  if (!sc) return;
  const [dx, dy] = el ? need(el, ROOM, PAD) : [0, Infinity];   // no piece: to the end
  const goal: [number, number] = [clamp(sc.scrollLeft + dx, 0, sc.scrollWidth - sc.clientWidth), clamp(sc.scrollTop + dy, 0, sc.scrollHeight - sc.clientHeight)];
  const dist = Math.hypot(goal[0] - sc.scrollLeft, goal[1] - sc.scrollTop);
  if (dist < 4) { l.glide?.stop(); l.glide = null; return; }   // a few px is not worth a move, and a glide under way toward somewhere else has nothing left to do: it does not carry on to what is no longer the goal
  if (l.glide && Math.hypot(l.glide.goal[0] - goal[0], l.glide.goal[1] - goal[1]) < 4) { l.glide.el = el; l.glide.asked ||= asked; return; }
  if (reduced() || !window.Kiln?.motion) { sc.scrollTo({ left: goal[0], top: goal[1], behavior: 'instant' }); l.put = [sc.scrollLeft, sc.scrollTop]; return; }
  const response = clamp(.3 + dist / 2400, .3, .6);   // a longer way takes longer: .3 s for a short one, .6 s from 720 px on
  if (l.glide) { l.glide.pt.to(goal[0], goal[1], { response }); l.glide.goal = goal; l.glide.el = el; l.glide.asked ||= asked; return; }   // another piece: the same move, bent toward the latest
  const pt = window.Kiln.motion.point({ x: sc.scrollLeft, y: sc.scrollTop });
  pt.to(goal[0], goal[1], { response, damping: 1 });
  const g = l.glide = { pt, goal, el, asked, stop: window.Kiln.motion.run((dt) => {
    pt.step(dt);
    sc.scrollTo({ left: pt.x.value, top: pt.y.value, behavior: 'instant' });
    l.put = [sc.scrollLeft, sc.scrollTop];
    if (!pt.settled(.5)) return true;
    if (l.glide === g) l.glide = null;
    return false;
  }) };
}

/** Show: the person's pause is let go and the work is brought into view (with the switch off, that is one look: it does not turn it on). On a phone it opens the tab. */
function show(l: Lane) {
  const kept = document.activeElement === l.line;   // pressed from the keyboard: the line goes inert, and the focus must be somewhere else by then
  if (l.tab) {
    S.host?.open(l.tab);
    if (kept) requestAnimationFrame(() => focusIn(document.querySelector<HTMLElement>(l.tab === 'panel' ? '.s-panel' : '.s-convo')));   // (once the tab is drawn)
    return;
  }
  const ps = piecesOf(l), at = l.own ? null : ps[ps.length - 1]?.el ?? l.built[0]?.el;   // a scroller that keeps its end (the conversation) is taken to its end, and keeps it again from there
  if (kept) focusIn(at instanceof HTMLElement && at.matches('a[href], button, [tabindex]') ? at : l.sc);   // (before the pause is let go: a focus moved right after a Tab is read as a hand)
  let freed = false;   // every scroller of the pane is let go, not only this one: the switch reports the whole pane (a map beside the brief that the wheel paused too)
  for (const sc of [l.sc, ...heldIn(l.sc?.closest('.k-briefpanel'))]) if (sc && S.held.delete(sc)) freed = true;
  if (freed) emit();
  l.visible = l.shown = false; setLine(l.line, null);
  if (at || l.own) glide(l, at ?? null, true);   // asked for: it is not cut short by the pointing or the note that may be on (the line's Show works while aiming)
}

/** Keyboard focus goes to `el` (a pane, which is made focusable by a script only), without scrolling. */
function focusIn(el: HTMLElement | null) {
  if (!el) return;
  if (!el.matches('a[href], button, input, textarea, select, [tabindex]')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

/** The person's hand is on the scroller of `el` while Studio scrolls it for them (a page named in a step, a screen clicked on the map, a Tab to a piece while pointing): it is paused as a wheel pauses it, until Show or the switch. */
export function holdWork(el: Element | null | undefined) {
  const sc = el && scrollerOf(el), l = sc && S.lanes.get(sc);
  if (l) l.hold();
}

/* ---------------- the Follow switch (follow-switch.tsx) ---------------- */
const subscribe = (f: () => void) => { S.subs.add(f); return () => { S.subs.delete(f); }; };
/** The scrollers of `pane` that the person's hand has paused (those left in a screen that is gone are forgotten). */
function heldIn(pane: Element | null | undefined) {
  const held: HTMLElement[] = [];
  for (const sc of S.held) if (!sc.isConnected) S.held.delete(sc); else if (pane?.contains(sc)) held.push(sc);
  return held;
}
type FollowState = 'on' | 'off' | 'paused';
/** What a pane's Follow switch reads: on, off, or paused (the switch is on and the person's hand has paused a scroller of this pane). */
const followState = (pane: Element | null | undefined): FollowState => (!switchedOn() ? 'off' : heldIn(pane).length ? 'paused' : 'on');
export const useFollowState = (pane: () => Element | null | undefined): FollowState => useSyncExternalStore(subscribe, () => followState(pane()), () => 'on' as const);
/** The switch pressed, as it read (`shown`): on, it goes off; off, or paused by the person's hand in this pane, following is on again (the tick glides to the work). It is remembered per browser. */
export function flipFollow(pane: Element | null | undefined, shown: FollowState) {
  if (shown === 'on') {
    S.on = false;
    for (const l of S.lanes.values()) if (l.glide && !l.glide.asked) { l.glide.stop(); l.glide = null; }   // (a glide Show asked for runs to its end)
  } else {
    S.on = true;
    for (const sc of heldIn(pane)) S.held.delete(sc);
  }
  try { localStorage.setItem(FOLLOW_KEY, S.on ? '1' : '0'); } catch { /* private mode: it holds for this visit */ }
  emit();
}

/* ---------------- the tick ---------------- */
const piecesOf = (l: Lane) => [...S.pieces.values()].filter((p) => p.el.isConnected && laneFor(p) === l).sort((a, b) => a.at - b.at);

function settle(l: Lane, ps: Piece[], now: number) {
  if (l.sc && !l.sc.getClientRects().length) { l.visible = l.shown = false; setLine(l.line, null); return; }   // its pane is folded or on a phone's other tab (the tab's own lane speaks for it): nothing here is placed, and no line stays at the window's corner
  const latest = ps[ps.length - 1];
  if (latest) l.idle = now;
  l.built = l.built.filter((g) => g.el.isConnected && !shows(g.el));   // counted until it is seen
  const target = latest?.el ?? l.built[0]?.el;
  if (!target) { l.visible = l.shown = false; l.text = ''; setLine(l.line, null); return; }
  const out = l.tab ? true : !shows(target);   // for the line; a glide is asked for what is not `comfy`
  if (out !== l.out) { l.out = out; l.since = now; }
  const paused = l.tab || (l.own ? l.own.paused() : !follows(l));   // off, or the person's hand: only Show or the switch brings it back (not the work in view again, not another run)
  if (!paused) {
    if (blocked(l)) { if (l.glide && !l.glide.asked) { l.glide.stop(); l.glide = null; } }   // pointing, a note, the character in a hand, a field typed in: a glide that following started stops where it is; one that Show asked for runs to its end
    else if (!l.own && (l.glide ? l.glide.el !== target : !comfy(target))) glide(l, target);   // the latest piece: a glide under way is bent toward it, and one toward another piece is not left to carry on
    l.visible = false;
  } else if (!l.glide) {
    if (!l.visible && out && now - l.since >= APPEAR) l.visible = true;
    else if (l.visible && !out && now - l.since >= VANISH) l.visible = false;
  }
  // the words: the piece being made, held a moment after it is made until the next is named, and what was finished out of view; changed once a second at most
  const tally = new Map<string, number>();
  for (const g of l.built) tally.set(`${g.noun} ${g.verb}`, (tally.get(`${g.noun} ${g.verb}`) ?? 0) + 1);
  const more = latest?.more?.() ?? 0, count = [...tally].map(([k, n]) => { const [noun, verb] = k.split(' '); return `${n} ${noun}${n === 1 ? '' : 's'} ${verb}`; }).join(', ');   // two pages and a record: "2 pages planned, 1 record planned"
  if (latest) l.said = { text: `${latest.say}${more ? ` and ${more} more` : ''}`, at: now };
  const name = [latest || (l.said && now - l.said.at < HOLD) ? l.said?.text : '', count].filter(Boolean).join(' · ');
  const only = !!l.tab && ps.length > 0 && ps.every((p) => p.quiet), was = l.shown;
  l.shown = l.visible && !only;
  if (l.shown) {
    if (!was || (name !== l.text && now - l.textAt >= DWELL)) { l.text = name; l.textAt = now; }
    setLine(l.line, 'away', l.text, l.tab ? (l.tab === 'panel' ? 'right' : 'left') : edgeOf(target));
    place(l);
    if (!was && l.told !== l.run) { l.told = l.run; say(`${l.text}, out of view. Show brings it back.`); }   // the line is for the eyes: its words and its button are said once for a run
  } else setLine(l.line, null);
  // the character stands where the work can be seen from: on the piece, or on the line while the piece is out of view and following is off or paused; where it cannot show its eyes on
  // the line (no room over it, at its smallest size) it stays at home, working, looking toward the piece, and the line alone says where the work is
  const lead = ps.find((p) => idOf(p) === S.lead);
  if (lead) {
    const c = cinderNow(), on = l.shown && out;   // the line fades a moment after the piece is in view again: the character is on the piece by then
    if (!on) l.askedAt = 0;
    else if (now - l.askedAt > 500) { l.askedAt = now; l.stands = c?.stands?.(l.line) !== false; }
    const want = on ? (l.stands ? l.line : HOME) : lead.el;
    if (want !== l.sent) {
      l.sent = want;
      if (want === HOME) { l.trip = c?.home() ?? null; c?.mood('working'); } else l.trip = c?.work(want) ?? null;
    }
    if (l.shown) c?.attend(lead.el, 700);
  }
}

/**
 * Where a line toward a piece above goes when its pane has a head bar: the widest free stretch of the bar, with its words cut short (`--room`) if they are too long for it, as long as
 * some of them stay (else none: it is at the pane's top edge).
 */
function inHead(l: Lane, p: HTMLElement, h: number): [number, number] | null {
  const head = l.sc?.closest('.k-briefpanel')?.querySelector<HTMLElement>(':scope > .k-briefpanel__head');
  const r = head?.getBoundingClientRect(), text = p.firstElementChild as HTMLElement | null;
  if (!head || !r || !text || r.height < h) return null;
  const cs = getComputedStyle(head), range = document.createRange();
  const used = [...head.children].map((c) => { range.selectNodeContents(c); return range.getBoundingClientRect(); }).filter((b) => b.width > 2 && b.height > 2).sort((a, b) => a.left - b.left);
  const edges = [r.left + parseFloat(cs.paddingLeft), ...used.flatMap((b) => [b.left, b.right]), r.right - parseFloat(cs.paddingRight)];
  let gap: [number, number] | null = null;
  for (let i = 0; i < edges.length; i += 2) if (!gap || edges[i + 1] - edges[i] > gap[1] - gap[0]) gap = [edges[i], edges[i + 1]];
  const chrome = p.offsetWidth - text.offsetWidth, fit = gap ? gap[1] - gap[0] - 24 : 0;   // 12 px of air each side
  if (!gap || fit - chrome < 110) return null;   // less than 110 px for the words is too little to read: the line stays at the pane's top edge
  const cut = chrome + text.scrollWidth > fit ? `${Math.floor(fit - chrome)}px` : '';
  if (p.style.getPropertyValue('--room') !== cut) { if (cut) p.style.setProperty('--room', cut); else p.style.removeProperty('--room'); }
  return [(gap[0] + gap[1] - p.offsetWidth) / 2, r.top + (r.height - h) / 2];
}

function place(l: Lane) {
  const p = l.line, w = p.offsetWidth, h = p.offsetHeight;
  if (!l.shown || !w) return;
  let x: number, y: number;
  if (l.tab) {
    const bar = document.querySelector('.s-tabs')?.getBoundingClientRect(), composer = document.querySelector('.s-composer')?.getBoundingClientRect();   // above the tab bar; where the conversation shows, above its composer (its buttons are not covered)
    if (!bar) return;
    x = bar.left + (bar.width - w) / 2; y = (composer?.height ? composer.top : bar.top) - 8 - h;
  } else {
    const v = clipOf([l.sc!, ...scrollersOf(l.sc!)]), e = p.dataset.edge;
    x = e === 'left' ? v.l + PAD : e === 'right' ? v.r - PAD - w : v.l + (v.r - v.l - w) / 2;
    y = e === 'above' ? v.t + PAD : e === 'below' ? v.b - PAD - h : v.t + (v.b - v.t - h) / 2;   // a line toward a piece above is at the pane's top edge, or in its head bar (below)
  }
  const room = !l.tab && p.dataset.edge === 'above' ? inHead(l, p, h) : null;   // a piece above, and a head bar over the pane with room: the line is in it, where it covers nothing
  if (room) [x, y] = room; else if (p.style.getPropertyValue('--room')) p.style.removeProperty('--room');
  p.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
}
/** Something that can move a line (a scroll, a resize, a pane sliding) happened: it is placed each frame for a moment (the slide of a pane takes 360 ms), and otherwise by the tick, not every frame for as long as it shows. */
function nudge(ms = 500) {
  if (![...S.lanes.values()].some((l) => l.shown)) return;
  S.until = Math.max(S.until, performance.now() + ms);
  if (!S.raf) S.raf = requestAnimationFrame(frame);
}
function frame(now: number) {
  S.raf = 0;
  for (const l of S.lanes.values()) if (l.shown) place(l);
  if (now < S.until) S.raf = requestAnimationFrame(frame);
}

function tick() {
  const now = performance.now();
  for (const [k, p] of S.pieces) if (!p.el.isConnected) S.pieces.delete(k);
  const groups = new Map<Lane, Piece[]>();
  for (const p of S.pieces.values()) {
    const l = laneFor(p);
    if (l) (groups.get(l) ?? groups.set(l, []).get(l)!).push(p);
  }
  for (const l of S.lanes.values()) if (!groups.has(l)) groups.set(l, []);
  for (const [l, ps] of groups) {
    const key = l.tab ? `tab:${l.tab}` : l.sc!;
    if (l.sc && !l.sc.isConnected) { retire(key, l); continue; }
    settle(l, ps.sort((a, b) => a.at - b.at), now);
    if (!ps.length && !l.built.length && !l.glide && (l.over || now - l.idle > 20_000)) retire(key, l);   // (a glide under way finishes: the view does not stop short of the last piece. 20 s with nothing to do: a run that ended without saying so)
  }
  const tabs = [...new Set([...S.lanes.values()].filter((l) => l.tab && l.visible).map((l) => l.tab))].sort().join(' ');
  if (tabs !== S.tabs) { S.tabs = tabs; emit(); }
  if (!S.pieces.size && !S.lanes.size && S.timer) { clearInterval(S.timer); S.timer = 0; }
}
const wake = () => { if (!S.timer) S.timer = setInterval(tick, TICK); };

/* ---------------- said ---------------- */
/** The status region says `text`, at most once a second (the latest wins), and not the same twice. */
function say(text: string) {
  const s = S.said, r = S.region;
  if (!r || !text || (text === s.text && !s.timer)) return;
  const put = () => { s.timer = 0; s.at = performance.now(); s.text = text; r.textContent = text; };
  clearTimeout(s.timer || undefined);
  const wait = 1000 - (performance.now() - s.at);
  if (wait <= 0) put(); else s.timer = setTimeout(() => { if (text !== s.text) put(); else s.timer = 0; }, wait + 40);   // (a timer can fire a few ms early)
}

/* ---------------- what the runs call ---------------- */
/**
 * `el` is the piece being made now. The character goes to it, or to the line while it is out of view and following is off or paused; its scroller glides to it while following is on.
 * Resolves when the character lands (false if a newer trip replaced it).
 */
export function followWork(el: Element | null | undefined, o: WorkOpts): Promise<boolean> {
  const c = cinderNow();   // (the view follows, and the line is drawn, with no character too: it only has no trips to make)
  if (!el) return Promise.resolve(false);
  const had = S.pieces.get(idOf(o));
  const p: Piece = { ...o, el, at: had?.at ?? performance.now() };
  if (!el.getClientRects().length && !(S.host && tabOf(el) && narrow())) return Promise.resolve(false);   // not drawn and not on a phone's other tab: a folded pane
  S.pieces.set(idOf(o), p);
  const l = laneFor(p);
  if (!o.quiet || (![...S.pieces.values()].some((x) => !x.quiet) && performance.now() - S.said.at > 4000)) say(o.say);   // a piece that is only told is said when it is all there is, and nothing was said a moment ago (4 s: a run's own words are not talked over)
  wake();
  if (o.quiet) { if (l && l.run !== o.run) { l.run = o.run; l.built = []; l.over = false; l.said = null; } if (had?.el !== el) tick(); return Promise.resolve(false); }   // told again with the same piece: the tick sees it
  S.lead = idOf(o);
  if (!l) return c ? c.work(el) : Promise.resolve(false);
  if (l.run !== o.run) { l.run = o.run; l.built = []; l.over = false; l.said = null; }
  l.sent = l.trip = null;   // the tick says where the character goes (the piece, the line, or home looking toward it): one decision, and this returns its trip
  tick();
  return tripOf(l);
}
const tripOf = (l: Lane) => l.trip ?? Promise.resolve(false);
/** The piece is made. Out of view while following is off or paused, it is counted on the line until it is seen. */
export function workDone(run: string, key: string, noun: string, verb: string) {
  const k = idOf({ run, key }), p = S.pieces.get(k);
  if (!p) return;
  S.pieces.delete(k);
  const l = laneFor(p);
  if (l && !follows(l) && !shows(p.el) && !l.built.some((g) => g.el === p.el)) l.built.push({ el: p.el, noun, verb });   // (once: a page that is made again is the same page)
}
/** The run is over (it ended, failed or was stopped): nothing of it is being made. What it finished out of view stays counted until it is seen. */
export function workOver(run: string) {
  for (const [k, p] of S.pieces) if (p.run === run) S.pieces.delete(k);
  for (const l of S.lanes.values()) if (l.run === run) l.over = true;
}

/* ---------------- the workspace ---------------- */
/** The workspace has the follow: its status region, and what opens a phone's tab. */
export function useFollowWork(tab: Tab, open: (t: Tab) => void) {
  const host = useRef({ tab, open });
  useLayoutEffect(() => { host.current = { tab, open }; });
  useEffect(() => {
    const r = document.createElement('div');
    r.className = 'k-sr'; r.setAttribute('role', 'status'); r.setAttribute('aria-live', 'polite');
    document.body.appendChild(r);
    S.region = r; S.host = { tab: () => host.current.tab, open: (t) => host.current.open(t) };
    const near = () => nudge();
    const slides = (e: TransitionEvent) => { if ((e.target as Element).closest?.('.s-body, .s-panel, .s-convo')) nudge(600); };   // a pane sliding (⌘\ swaps the sides) moves the line with it
    S.ro = new ResizeObserver(near);
    document.addEventListener('scroll', near, { capture: true, passive: true });
    addEventListener('resize', near);
    document.addEventListener('transitionrun', slides as EventListener, true);
    return () => {
      document.removeEventListener('scroll', near, true); removeEventListener('resize', near); document.removeEventListener('transitionrun', slides as EventListener, true);
      S.ro?.disconnect(); S.ro = null;
      for (const [k, l] of [...S.lanes]) { l.glide?.stop(); l.glide = null; retire(k, l); }
      clearInterval(S.timer || undefined); S.timer = 0; cancelAnimationFrame(S.raf); S.raf = 0;
      clearTimeout(S.said.timer || undefined); S.said = { text: '', at: 0, timer: 0 };
      S.pieces.clear(); S.held.clear(); S.lead = ''; S.host = null; S.region = null; S.tabs = ''; r.remove();
    };
  }, []);
}
/** The phone's tabs that have work going on that is out of view: a dot on each. */
export function useWorkTabs(): Tab[] {
  const s = useSyncExternalStore(subscribe, () => S.tabs, () => '');
  return s ? (s.split(' ') as Tab[]) : [];
}
