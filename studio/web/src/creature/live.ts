/**
 * Studio's live creature: `live()` returns an object with the same members and promise results as Kiln's `Cinder.live()`
 * (`KilnCinderLive`), and a few more (`speak`, `quiet`, `creature`). It decides where the creature is, what it looks at, what it says,
 * and being picked up; what it is drawn as is a `CreatureBody` it never looks inside. three.js is in its own chunk (`./stage`),
 * loaded by the dynamic import below, so none of it is in the first load.
 */
import { newFrame, type BodyFactory, type BodyFrame, type CreatureBody, type CreatureName, type CueKind, type EmoteDef, type EmoteNow, type Rest, type Vec3 } from './body';
import * as touch from '@/lib/studio/touch';
import { createDriver, type DriveInput, type DriveMood } from './drive';
import { ladder, picker } from './emote';
import { clamp, damp, reduced } from './math';
import { BOX, CONTROL, TEXT_FIELD, clipOf, roomAt, scrollersOf, seatFor, seen, setClearance, type Box, type Foot } from './place';
import { createSays } from './says';
import type { Stage } from './stage';

/** Loudness of the mouth, 0 to 1, `t` seconds into a line. A later voice replaces it with the audio's own loudness. */
export type MouthSource = (t: number) => number;
/** A made-up speech rhythm: syllables at about five a second, with a pause between phrases. */
export const madeUpRhythm: MouthSource = (t) => (Math.sin(t * .9) + Math.sin(t * .37 + 1.3) > -1.1 ? 1 : 0) * Math.pow(Math.abs(Math.sin(t * 16.5)) * .6 + Math.abs(Math.sin(t * 10.3 + .7)) * .4, 1.4);
/** How long a line takes to say: about 2.7 words a second, with a beat at the end of a phrase. */
export const speechMs = (text: string) => 250 + text.split(/\s+/).filter(Boolean).reduce((ms, w) => ms + 70 + w.length * 48 + (/[.,;:!?]$/.test(w) ? 260 : 0), 0);

export type Unavailable = 'kiln' | 'chunk' | 'webgl' | 'lost' | 'body';
/** The creature cannot be drawn here: the caller falls back to Cinder. */
export class CreatureUnavailable extends Error {
  constructor(readonly reason: Unavailable, readonly cause?: unknown) { super(`The creature is unavailable: ${reason}`); this.name = 'CreatureUnavailable'; }
}

export interface LiveOptions {
  /** Where home is: a selector (default: the composer). */
  home?: string;
  /** Ms with no activity before it is asleep (default 2 min); the rest of the ladder is fractions of it (emote.ts `ladder`). */
  dozeAfter?: number;
  /** Its body: a registered name or a function that makes one (default: Gather). */
  creature?: CreatureName | BodyFactory;
  mouthSource?: MouthSource;
  /** The same as `CreatureLive.onUnavailable`. */
  onUnavailable?: (why: CreatureUnavailable) => void;
}

export interface CreatureLive extends KilnCinderLive {
  /** Says `text` out loud: the mouth moves for as long as it takes, the words appear in the tag as they are said. Resolves true when done, false if cut off. */
  speak(text: string): Promise<boolean>;
  /** Stops speaking at once. */
  quiet(): void;
  /** Goes to the nearest `data-cinder-perch` around `el` (else `el` itself) as `work` does, but only if it can show itself standing there (else it points from home); then holds the pointing pose toward `el` (a hand along the edge it stands on, never down into it) until a later `work`, `home` or `follow`. Resolves when it has arrived (false if a newer trip replaced it). */
  point(el: Element): Promise<boolean>;
  /** Asked when it is let go (x, y: where the pointer is): the element pointed at, or null. It lands on the nearest `data-cinder-perch` around that element if it can show itself standing there; otherwise (and for null) where it would land by itself, and points at the element from there. */
  onDrop?: (x: number, y: number) => Element | null;
  /** Whether it can show itself standing on `el`: its eyes show over its edge at its smallest size (else it only peeks, and the page keeps it at home). */
  stands(el: Element): boolean;
  /**
   * `true`: its two hands go up into the juggling pose (unless it is carried or pointing), and it answers where they are on the page now (viewport px, left hand then
   * right; where the body drew them, its `palms`, when it says), so what the page draws between them leaves from a hand and lands in one. `false`: they go back to what its mood does with them. Null when it has no place to
   * say (off, hidden, not yet drawn).
   */
  juggle(on: boolean): [[number, number], [number, number]] | null;
  /** The clear room above `el`'s edge, at x, when the page knows what is over it and the character cannot (a part of a framed app): `undefined` at an x it knows nothing about; null takes it back. */
  clearance(el: Element, give: ((x: number) => number | undefined) | null): void;
  /** Already sitting on `el`, no hop: on the spot of its edge nearest `nearX` (viewport px; where it came from) where all of it fits, else the one with the most room (it sits lower by what it lacks, behind the edge, and never over text or a control). */
  sit(el: Element, nearX?: number): void;
  /** Swaps its body in place (same position, mood and attention). Resolves false if a newer swap replaced this one. */
  creature(which: CreatureName | BodyFactory): Promise<boolean>;
  /**
   * A cue from the page as it plays (`Cues` in body.ts says what each is): counted into every frame it draws, with `v`, a number the kind gives a meaning
   * to (a recoil's or a wind-up's side, -1 or 1; a blink's strength; seconds of joy or of wide eyes; 0 when none). A body that has no answer to it shows nothing.
   */
  cue(kind: CueKind, v?: number): void;
  /** Where the top of its head is on the page now (viewport px; the body's `top`), or null: its body has none, or it has no place to say. */
  top(): [number, number] | null;
  /** Where its mouth is on the page now (viewport px; the body's `mouth`), or null: its body has none, or it has no place to say. */
  mouth(): [number, number] | null;
  /** Where a point of the body is on the page now (viewport px; `p` in world units from its middle, as the hands are placed), or null when it has no place to say (off, hidden, not yet drawn). It does not turn `p` with the body. */
  at(p: Vec3): [number, number] | null;
  /**
   * One hand (0 left, 1 right) to a point on the page, asked again every frame it draws (viewport px; null from `to` lets it be for that frame), `z` world units
   * toward the viewer from its middle (default: where that hand is now); `to` null: back to where its pose puts it. The driver eases the hand there as it
   * would to a pose, and a manner does not scale it. What the body adds as it draws a hand (the turn, the side step, and the rise: its lift and .6 of its bob) is undone, so the hand is drawn on the point. Answers where
   * that hand is drawn now (viewport px; the body's `palms`, else where the driver put it), or null when it has no place to say.
   */
  reach(side: 0 | 1, to: (() => [number, number] | null) | null, z?: number): [number, number] | null;
  /** Plays emote `id` of its body now, whatever the ladder says (null, or an id its body does not have: none plays); `o` picks the variant (default: a side at random, size and speed 1, and kind -1: the body's ways pick one). Nothing under reduced motion. For the playground and the specs. */
  emote(id: string | null, o?: { dir?: 1 | -1; size?: number; speed?: number; kind?: number }): void;
  /** The emotes its body has (none: it has no emotes). */
  emotes(): readonly EmoteDef[];
  /** Holds it at `r` on the ladder, whatever the time says (null: lets go). For the playground and the specs. */
  rest(r: Rest | null): void;
  /** Called once if the context is lost a second time: it has taken itself off the page, and the caller falls back to Cinder. Set it on the creature, any time. */
  onUnavailable?: (why: CreatureUnavailable) => void;
  /** Takes it off the page. */
  destroy(): void;
}

let current: CreatureLive | null = null;
let loading: Promise<CreatureLive> | null = null;

/** The page's one creature, at home on `home`. Calling it again returns the same one. Rejects with `CreatureUnavailable` when it cannot be drawn (no WebGL, its code did not load). */
export function live(o: LiveOptions = {}): Promise<CreatureLive> {
  if (current) { if (o.home) current.homeSelector = o.home; return Promise.resolve(current); }
  return (loading ??= start(o).finally(() => { loading = null; }));
}

async function start(o: LiveOptions): Promise<CreatureLive> {
  if (typeof window === 'undefined' || !window.Kiln?.motion) throw new CreatureUnavailable('kiln');
  let mod: typeof import('./stage');
  try { mod = await import('./stage'); } catch (e) { throw new CreatureUnavailable('chunk', e); }
  let body;
  try { body = typeof o.creature === 'function' ? await o.creature() : mod.named(o.creature ?? 'gather'); } catch (e) { throw new CreatureUnavailable('body', e); }
  const hooks = { lost: () => {}, restored: () => {} };   // the controller is made after the stage: it fills these in
  let stage: Stage;
  try { stage = mod.createStage(body, { lost: () => hooks.lost(), restored: () => hooks.restored() }); } catch (e) { body.dispose(); throw new CreatureUnavailable('webgl', e); }
  return (current = build(o, mod, stage, hooks));
}

type Seat = { el: Element; /** Its middle, as an offset from the edge's left. */ px: number; /** The clear height above the edge there (place.ts `roomAt`), and the size it is drawn at there (`sizeAt`). */ room: number; size: number; /** What the last look at it saw (its box, size and room): the search for a better spot runs when this changes. */ key: string; chain: Element[]; /** How far the window and its scrollers are scrolled, as a sum: a change is a scroll, and the perch is followed 1:1. */ sig: number };
const scrollSig = (chain: Element[]) => chain.reduce((a, e) => a + e.scrollTop + e.scrollLeft, scrollX + scrollY);
type Trip = { el: Element; res: (ok: boolean) => void; viaHome: boolean };
const noop = () => {};
const BEAT = 150, JUMP = 40;
/** A pointer this near (px from its middle), moved this recently (ms), makes its pointer-aware emote win (§11.5, today's `NEAR`; contract-bisque §9). */
const NEAR = 260, MOVING = 1200;
/** Drowsy or asleep, with nothing to attend to, it looks down at nothing (contract-gather §7). */
const SLEEPY: [number, number] = [0, -.25];
/** A trip's head goes first toward a point this many world units over the spot it goes to (contract-bisque §8: 70 px at 50 px a unit). */
const LOOK_UP = 1.4;
/**
 * Arriving after a trip, it presses its perch softly, the cushion of its hover (§4.6, §4.7): a body's own `trip.press` (Bisque's, contract-bisque §7), else
 * Gather's (contract-gather §5.3): mass 2.5, at its x and 4 px under the perch's top, a quarter of its speed across and .175 of the glide's peak speed down.
 */
const CUSHION = { mass: 2.5, dy: 4, vx: .25, vy: .175, base: 0 };
/** Where an emote that needs a bar (`EmoteDef.needs`) finds one: an answer's bar in the thread. */
const BAR = '.k-trail__chip';
/** A light's power stepping by more than this in one draw (a flash, a blink of the knob) is drawn at the full rate next; a light that only moves is not. */
const LAMP_STEP = .05;
const quant = (v: number) => (Math.abs(v) < .33 ? 0 : Math.sign(v));
const div = (cls: string) => { const d = document.createElement('div'); d.className = cls; return d; };

function build(o: LiveOptions, mod: typeof import('./stage'), stage: Stage, hooks: { lost(): void; restored(): void }): CreatureLive {
  const M = window.Kiln.motion, drv = createDriver(), mouthSource = o.mouthSource ?? madeUpRhythm;
  const layer = div('k-creature-layer'), group = div('k-creature'), hit = div('k-creature__hit'), mark = div('k-creature__mark');
  layer.setAttribute('aria-hidden', 'true'); hit.setAttribute('data-own-cursor', '');
  group.style.width = group.style.height = `${BOX}px`;
  group.append(stage.canvas, hit); layer.append(mark, group); document.body.appendChild(layer);
  layer.before(stage.backdrop); layer.after(stage.front);   // the stage's own layers, under the creature's and over it (the stage takes them off the page)
  const says = createSays({
    audience: () => !layer.hidden && !document.hidden,
    typing: () => { const a = document.activeElement as HTMLInputElement | null; return !!a?.matches?.(TEXT_FIELD) && !!a.value; },
  });
  const L = stage.layout, size = M.spring({ value: 1, response: .3 });   // size: how big it is drawn, 1 to .6 (`sizeAt`)
  /** The layout as the page sees it, at size `s`: the canvas's (at full size) scaled about the point it stands on. Everything outside the canvas reads the layout here; the hit box, in the canvas, reads `L`. */
  const lay = (s = size.value) => ({ w: L.bodyW * s, h: L.bodyH * s, unit: L.unit * s, rise: (L.ground - L.bodyY) * s, stand: (L.ground - L.bodyY + L.bodyH / 2) * s });
  /** What it takes up above an edge at size `s`. */
  const foot = (s?: number): Foot => { const b = lay(s); return { hw: b.w / 2 + 6, hh: b.stand + 6 }; };
  /** The hit box and the clear-spot check come from the body's own size. Its height is the part that shows (`frame`). */
  let hitH = 0;
  const fitBody = () => {
    hit.style.cssText = `left:${BOX / 2 - L.bodyW / 2 - 4}px;top:${L.bodyY - L.bodyH / 2 - 4}px;width:${L.bodyW + 8}px;height:${hitH = L.bodyH + 8}px`;
    group.style.transformOrigin = `${BOX / 2}px ${L.ground}px`;   // it is sized about the point it stands on
    group.setAttribute('data-peek', L.peek.toFixed(1));   // px from its top, at full size, through its eyes: what the e2e specs measure the part that shows against
  };
  fitBody();

  // ---- state
  const pos = M.point({ x: -300, y: -300 });
  let mode: 'rest' | 'glide' | 'drag' | 'fade' = 'rest';
  let seat: Seat | null = null, trip: { res: (ok: boolean) => void } | null = null, waiting: Trip | null = null, pending: Trip | null = null;
  let mood: CinderMood = 'idle', workEl: Element | null = null, pointEl: Element | null = null, attendEl: Element | null = null, attendUntil = 0;
  let follow: string | Element | (() => Element | null) | null = null, followHit = 0, followWent = false;
  let reaction: { res: (ok: boolean) => void; timer: ReturnType<typeof setTimeout> } | null = null, pendingReact: { kind: Parameters<KilnCinderLive['react']>[0]; res: (ok: boolean) => void } | null = null;
  let speech: { t0: number; dur: number; res: (ok: boolean) => void; voice: ReturnType<typeof says.voice>; timer: ReturnType<typeof setTimeout> } | null = null;
  let doneAt = -1e9, doneTimer: ReturnType<typeof setTimeout> | undefined, lastClick = 0;
  let typing = false, typingAt = 0, typingEl: Element | null = null, hover = false, pressed = false, ctl: Element | null = null;
  let ptr: { x: number; y: number; t: number } | null = null, down: { x: number; y: number } | null = null, grab = { x: 0, y: 0 };
  let lostAt = -1e9, scrollAt = 0, resizeAt = 0, still = 99, peak = 0, thrown = false, lost = 0, dead = false, swap = 0, warmed = false;
  let raf = 0, timer: ReturnType<typeof setTimeout> | undefined, last = performance.now(), lastDraw = 0, beatAt = 0, fadeTimer: ReturnType<typeof setTimeout> | undefined;
  let lookOut: [number, number] = [0, 0], poseOut = 'rest', clip = '', carryVel: [number, number] = [0, 0];
  const tracker = M.tracker(100), hang = M.spring({ value: 0, response: .25 }), sink = M.spring({ value: 0, response: .3 });   // sink: how far it sits lower than its perch's edge, behind it
  const inp: DriveInput = { mood: 'idle', look: null, dir: 1, speaking: false, env: 0, point: null, vx: 0, vy: 0, hover: false, pressed: false, carried: false, burst: 0, reach: [null, null] };
  /** The frame it was last drawn from: where its hands are (`juggle`). */
  let lastFrame: BodyFrame | null = null;
  /** The page's cues, counted (`cue`), handed to every frame it draws. */
  const cues = newFrame().cue;
  /** The emote playing (the ladder's pick, or `emote`) and the longest it may take; where it is on the ladder, since when (s), and what holds it there (`rest`). */
  let emoting: EmoteNow | null = null, emoteDur = 0, emoteNeeds: EmoteDef['needs'], restNow: Rest = 'awake', restT = 0, restNew = false, restHeld: Rest | null = null;
  /** What woke it last ('pointer': a pointer move; 'studio': explicit activity), and what the frame says on the one frame `rest` becomes 'waking' (`BodyFrame.woke`). */
  let wokeBy: 'pointer' | 'studio' = 'studio', woke: 'pointer' | 'studio' | null = null;
  /** Left alone (emote.ts): the ladder on its idle clock (real time: `ladAt` is when it last stepped), and its body's picker (a new body brings its own). */
  const lad = ladder(() => api.dozeAfter);
  let pick = picker(stage.body.emotes ?? []), ladAt = performance.now();
  /** The body has an emote that needs an answer's bar (`barNear` is asked only then: it reads the page). */
  const barOf = () => !!stage.body.emotes?.some((d) => d.needs === 'bar');
  let wantsBar = barOf();
  /**
   * A body with emotes has its own ways for drowsy, asleep and waking; one without dozes as today (the driver's `asleep` mood, a startle when woken). The
   * body says no more than that (`CreatureBody` has no member for it): a body that came with emotes but no sleep of its own would not look asleep.
   */
  const ownRest = () => !!stage.body.emotes?.length;
  /** A trip whose head goes first (`CreatureBody.trip.lead`): where it is going and the seconds of looking left, while it still stands where it was. */
  let looking: { el: Element; res: (ok: boolean) => void; left: number } | null = null;
  /** A body just put on has not drawn yet: its `palms` are not where its hands are. */
  let undrawn = false;
  /** Its own lights on its perch (`glow`): one `touch` light for each of the body's, their colours, where they were set, the key of that (`lampQ`), and the perch they light. */
  const lamps: touch.Light[] = [], lampColor: string[] = [], lampPower: number[] = [], lampAt: { x: number; y: number; z: number; power: number }[] = [], lampQ: number[] = [];
  let lampN = 0, lampEl: Element | null = null, lampMoved = false;
  /** `lampQ[j]` becomes `v`: 1 when it was something else, else 0. */
  const requant = (j: number, v: number) => (lampQ[j] === v ? 0 : ((lampQ[j] = v), 1));
  /** What the page asked of each hand (`reach`; one object a hand, made once and filled again: the page asks every frame), and where that is, in world units, this frame. */
  type Reacher = { to: () => [number, number] | null; z?: number };
  const reachers: [Reacher | null, Reacher | null] = [null, null], reacherOf: [Reacher, Reacher] = [{ to: () => null }, { to: () => null }];
  const reachAt: [Vec3, Vec3] = [[0, 0, 0], [0, 0, 0]];

  /** The first home that can be seen, else the first (as Kiln's Cinder does): a folded pane's composer is still in the page, laid out to nothing, and the rail's foot is home then. */
  const homeEl = () => { const all = [...document.querySelectorAll(api.homeSelector)]; return all.find((e) => seen(e)) ?? all[0] ?? null; };
  const onScreen = () => {
    const b = mode === 'drag' || !seat ? clipOf([]) : clipOf(seat.chain), hw = lay().w / 2 + 8;
    return pos.x.value + hw > b.l && pos.x.value - hw < b.r && pos.y.value > b.t && pos.y.value - lay().stand - 8 < b.b;
  };
  /**
   * Where the seat's spot on the edge is now, with the hit box inside the window across (a perch narrower than the body, or too near the window's edge, is stood on
   * a little off its spot; too near its top, it sits lower: `slack`). Nowhere for a perch that is not in the page or is laid out to nothing: a folded pane's composer stays in the page at 0 x 0, and is not
   * a place to go to. A spot that is outside the box that clips it (a perch scrolled out of its scroller) is not moved: the clamp would hold the body on screen,
   * and `onScreen` could no longer hide it.
   */
  const at = () => {
    if (!seat?.el.isConnected) return null;
    const r = touch.rectOf(seat.el);   // (a hit on the perch moves it a little: its own give is not where it is)
    if (!r.width && !r.height) return null;
    return { x: spotX(r, seat.px, size.value, clipOf(seat.chain)), y: r.top };
  };
  /** Its x on the edge of `r` for the spot `px` along it, at size `s`. */
  const spotX = (r: DOMRect, px: number, s: number, c: Box) => {
    const w = lay(s).w, m = w / 2 + 10, hx = w / 2 + 5;   // the hit box is 4 px wider than the body all round, and 1 px more for the device pixel it is placed on
    const x = r.left + (r.width > 2 * m ? clamp(px, m, r.width - m) : r.width / 2);
    return x > c.l && x < c.r ? clamp(x, hx, innerWidth - hx) : x;
  };
  /**
   * The room it has beyond a whole body, in px, where it stands: negative, and it sits lower by that much, behind the edge (nothing of it is drawn under the edge). In the air (carried, on a trip to another perch): none (it is whole; a press alone does not lift it). A shuffle along the same edge keeps it; so does a fade out (under reduced motion, a trip: `sit` sets it again where it comes in).
   */
  const slack = () => (!seat || mode === 'drag' || (mode === 'glide' && trip) ? Infinity : seat.room - foot().hh);
  /** How far it sits lower, and how big it is drawn, where it is now. */
  const sunk = () => Math.max(0, -slack());
  const sizeNow = () => (seat && (slack() !== Infinity || (mode === 'glide' && seat.el.hasAttribute('data-cinder-small'))) ? seat.size : 1);   // in the air it is whole, unless it is on its way to a spot the page marks small: it shrinks on the way, not after it lands
  const setMood = (m: CinderMood) => {
    if (m !== mood) drv.wobble();
    if (mood === 'asleep' && m !== 'asleep') wokeBy = 'studio';   // (Studio let go of its sleep: the ladder wakes it on its next step)
    mood = m; clearTimeout(doneTimer);
    if (m === 'done') { doneAt = performance.now(); drv.poke(1.2); drv.hop(4); doneTimer = setTimeout(() => { if (mood === 'done') mood = 'idle'; }, 3000); }
    stir(true);
  };
  /**
   * Explicit activity (§11.6: a press, a key, scroll or wheel, typing, a resize, and every Studio call): the ladder's idle clock starts over, and a drowsy
   * or sleeping character wakes in its own way. `cut`: Studio's own (and a hand on it), which also lets go of an emote playing (its ways ease it out).
   */
  function stir(cut = false) {
    if (lad.wake()) wokeBy = 'studio';
    if (cut) emoting = null;
    wake();
  }

  // ---- trips
  const cancelTrips = () => {
    for (const t of [trip, waiting, pending, looking]) t?.res(false);
    trip = waiting = pending = looking = null;
  };
  const SIZES = [1, .9, .8, .7, .6];
  /**
   * The size at a spot `px` along el's edge (the smallest, on a perch marked `data-cinder-small`): the largest of 1, .9, .8, .7 and .6 at which its eyes show (`room - 6 >= peek * size`, the room measured for that size's footprint,
   * standing where it would stand at that size), else .6; and the room there. A `kept` size, and only that, stays until the room passes its threshold by 3 px (a size picked
   * fresh needs the exact threshold); only that size and the next are measured: a bigger footprint never has more room than a smaller one.
   */
  function sizeAt(el: Element, px: number, chain: Element[], kept?: number) {
    const r = touch.rectOf(el), c = clipOf(chain), slop = kept === undefined ? 0 : 3;
    const at = (s: number) => roomAt(spotX(r, px, s, c), r.top, foot(s), c.t, el), need = (s: number) => L.peek * s + 6;
    if (el.hasAttribute('data-cinder-small')) return { size: SIZES[SIZES.length - 1], room: at(SIZES[SIZES.length - 1]) };   // a perch the page marks small (a spot the person put it on, over what they are writing about): the smallest size, whatever the room
    let i = kept === undefined ? 0 : SIZES.indexOf(kept), room = at(SIZES[i]);
    const start = i;
    if (room < need(SIZES[i]) - slop) while (i < SIZES.length - 1) { room = at(SIZES[++i]); if (room >= need(SIZES[i])) break; }
    while (i === start && i > 0 && room >= need(SIZES[i - 1]) + slop) { const up = at(SIZES[i - 1]); if (up < need(SIZES[i - 1]) + slop) break; room = up; i--; }
    return { size: SIZES[i], room };
  }
  /** The spot on el's edge nearest `from` with room for all of it, else the one with most (place.ts `seatFor`), and the size and the room there. */
  const fit = (el: Element, from: number, chain: Element[]) => { const s = seatFor(el, from, foot(1), chain); return { px: s.px, ...sizeAt(el, s.px, chain) }; };
  function sit(el: Element, nearX?: number) {
    clearTimeout(fadeTimer);   // a fade still on its way to another place must not end by putting it back there (that fade's own timer is the one calling this)
    const chain = scrollersOf(el), s = fit(el, nearX ?? (pos.x.value > 0 ? pos.x.value : touch.rectOf(el).left), chain);
    seat = { el, ...s, chain, sig: scrollSig(chain), key: '' };
    mode = 'rest'; size.set(sizeNow());   // simply there: sized and sunk already
    const t = at();   // none for a perch with no layout: the next look sends it home, from where it came
    if (t) pos.set(t.x, t.y); else if (nearX !== undefined) pos.x.set(nearX);
    still = 99; sink.set(sunk()); wake();
  }
  /**
   * A trip (§4.7) on the position spring, the further the slower, with the body's own damping (`CreatureBody.trip`: today's .86, and .78 when it was
   * thrown; Bisque's .72, one small overshoot). From rest, a body whose `trip` has a `lead` turns its head first (Bisque's .44 s): it looks for that
   * long where it stands (`looking`; the frame's `trip` is 'look'), then goes ('go'). `led`: its head has gone first. The way home has no lead: home is
   * not a place it chooses to go and look at, but where Studio sends it back to, and in the interview the next question's control is drawn by it a moment
   * later (nothing of the character may be over it then).
   */
  function glideTo(el: Element, res: (ok: boolean) => void, throwAt?: number, led = false) {
    const tr = stage.body.trip, thrownNow = throwAt !== undefined, lead = thrownNow || led || mode !== 'rest' || !seat || el === homeEl() ? 0 : tr?.lead ?? 0;
    if (lead > 0) { looking = { el, res, left: lead }; stir(true); return; }   // (a trip that replaces one in the air, or a throw, goes at once)
    const chain = scrollersOf(el), was = seat, s = fit(el, throwAt ?? pos.x.value, chain);
    seat = { el, ...s, chain, sig: scrollSig(chain), key: '' };
    const t = at();
    if (!t) { seat = was; if (mode === 'drag') mode = 'rest'; res(false); return; }   // a perch with no layout is no place to glide to (let go over one, it stays where it is)
    const dist = Math.hypot(t.x - pos.x.value, t.y - pos.y.value), response = clamp(.3 + dist / 2600, .3, .62);
    pos.to(t.x, t.y, { response, damping: thrownNow ? tr?.thrown ?? .78 : tr?.damping ?? .86 });
    trip = { res }; mode = 'glide'; peak = 0; last = performance.now(); stir(true);   // its time starts now, not at the last frame drawn at rest
  }
  const drawn = () => !layer.hidden && group.style.opacity === '1' && +getComputedStyle(group).opacity > .5;
  /**
   * Its own lights on its perch (§4.6: Gather's glass by its heat, Bisque's knob and eyes), from the body's `lights` as drawn (less the idle bob: body.ts),
   * its middle at (mx, my) and `u` px per world unit; `show` false puts them out. A light's height is page px (each contract's section 0), so it is read at
   * the body's size 1 (`L.unit`): a docked body (size under 1) makes no nearer, brighter pools. A frame where none changed by its key sets nothing, and
   * the perch is not painted again (map H12; final review, Important 1). The key: its middle to .5 px (the perch moved, and its patch must follow it); and
   * each light's place from its middle to 4 px, its height to 2 px and its power to .01, which a pool of its size cannot show, so a glance or a breath does
   * not paint the perch again. While an emote plays, each light is keyed as the touch layer keys a paint (.5 px, .005): an emote's light is a motion the
   * person approved (Gather's reflection shimmers by 1.9 px).
   */
  function glow(mx: number, my: number, u: number, show: boolean) {
    const ls = show && seat ? stage.body.lights : undefined, n = ls?.length ?? 0;
    lampMoved = false;
    for (let i = n; i < lampN; i++) lamps[i].off();
    if (n < lampN) { lampQ.length = 0; lampPower.length = n; }   // (a light that comes back starts from out)
    lampN = n;
    if (!ls || !n) return;
    const el = seat!.el, q = emoting ? 2 : .25, qz = emoting ? 2 : .5, qp = emoting ? 200 : 100;
    let changed = false, stepped = false, moved = requant(0, Math.round(mx * 2)) | requant(1, Math.round(my * 2));
    if (lampEl !== el) { lampEl = el; const on = [el]; for (const l of lamps) l.on(on); changed = true; }
    for (let i = 0; i < n; i++) {
      const l = ls[i], a = (lampAt[i] ??= { x: 0, y: 0, z: 0, power: 0 }), ox = l.at[0] * u, oy = -l.at[1] * u, j = 2 + 4 * i;
      a.x = mx + ox; a.y = my + oy; a.z = l.at[2] * L.unit; a.power = l.power * qp < .5 ? 0 : l.power;   // (under half a step it is out: one easing down is put out, not left at its last step)
      moved |= requant(j, Math.round(ox * q)) | requant(j + 1, Math.round(oy * q)) | requant(j + 2, Math.round(a.z * qz)) | requant(j + 3, Math.round(a.power * qp));
      if (!lamps[i]) { lamps[i] = touch.light(l.color, [el]); lampColor[i] = l.color; changed = true; }
      else if (lampColor[i] !== l.color) { lamps[i].color(l.color); lampColor[i] = l.color; changed = true; }
      if (Math.abs(l.power - (lampPower[i] ?? 0)) > LAMP_STEP) stepped = true;
      lampPower[i] = l.power;
    }
    lampAt.length = n;
    lampMoved = changed || stepped;   // (a light that only moves, with a glance, keeps the rate it has: the events that move one have their own)
    if (!moved && !changed) return;
    for (let i = 0; i < n; i++) lamps[i].set(lampAt[i].x, lampAt[i].y, lampAt[i].z, lampAt[i].power);
  }
  /** Under reduced motion it fades out where it is and in at the new place. */
  function fadeTo(el: Element, res: (ok: boolean) => void) {
    clearTimeout(fadeTimer); mode = 'fade'; trip = { res }; group.style.opacity = '0';
    fadeTimer = setTimeout(() => { sit(el); const r = trip; trip = null; r?.res(true); }, 180);
  }
  function startTrip(el: Element, res: (ok: boolean) => void, viaHome = false) {
    cancelTrips();
    if (pressed || mode === 'drag') { pending = { el, res, viaHome }; return; }   // under a hand, a trip waits
    if (!el.isConnected || !seen(el)) {   // out of sight: it works from home, and goes over when el comes into view
      waiting = { el, res, viaHome };
      const h = homeEl();
      if (viaHome && h && h !== el && seat?.el !== h && seen(h)) (reduced() ? fadeTo : glideTo)(h, noop);
      return;
    }
    if (!seat || !onScreen() || group.style.opacity === '0') { sit(el); res(true); return; }   // first there: it is simply there
    if (seat.el === el && mode === 'rest') { settle(); res(true); return; }
    if (reduced()) { fadeTo(el, res); return; }
    glideTo(el, res);
  }
  /** On the edge and let alone: its room and size are measured again, and, if what it stands on changed, it moves aside along the edge if a spot where it is bigger, or where all of it fits (and not here), is near. */
  function settle() {
    if (mode !== 'rest' || pressed || !seat) return;
    const shows = (room: number, s: number) => Math.min(lay(s).stand, room - 6), was = shows(seat.room, seat.size);
    Object.assign(seat, sizeAt(seat.el, seat.px, seat.chain, seat.size));
    if (reduced() && Math.abs(shows(seat.room, seat.size) - was) > JUMP && drawn()) { fadeTo(seat.el, noop); return; }   // a long change while it is drawn is a fade out, a put and a fade in
    const box = touch.rectOf(seat.el), key = [box.left, box.top, box.width, box.height, seat.room].map(Math.round).join() + `,${seat.size}`;
    if (key === seat.key) return;   // nothing it stands on has changed since the last look: the search below would find what it found
    seat.key = key;
    const whole = (room: number, s: number) => room >= foot(s).hh;
    if (seat.size === 1 && whole(seat.room, 1)) return;
    const s = fit(seat.el, pos.x.value, seat.chain);
    if ((s.size > seat.size || (s.size === seat.size && whole(s.room, s.size) && !whole(seat.room, seat.size))) && Math.abs(s.px - seat.px) > 10) { Object.assign(seat, s); ease(.35); }
  }
  /** Along to where the seat is now, on a spring from where it is (a perch that jumped, a shuffle): no trip. */
  function ease(response: number) {
    const t = at(); if (!t) return;
    if (reduced()) {   // no spring: a long move while it is drawn is a fade out, a put and a fade in, as a trip is; a short one, or one before it is drawn, is just put
      if (Math.hypot(t.x - pos.x.value, t.y - pos.y.value) > JUMP && drawn()) fadeTo(seat!.el, noop);
      else pos.set(t.x, t.y);
      return;
    }
    pos.to(t.x, t.y, { response, damping: 1 }); mode = 'glide'; peak = 0; last = performance.now(); wake();
  }
  function arrive() {
    mode = 'rest';
    const t = at(), vx = pos.x.velocity; if (t) pos.set(t.x, t.y);
    drv.land(peak);
    const r = trip; trip = null;
    if (r && t && seat) {   // the end of a trip, not of a shuffle along its edge
      const p: NonNullable<NonNullable<CreatureBody['trip']>['press']> = stage.body.trip?.press ?? CUSHION;
      touch.hit(seat.el, t.x, t.y + p.dy, vx * p.vx, Math.min(p.max ?? Infinity, p.base + p.vy * peak), p.mass);
    }
    r?.res(true);
    settle();
    if (thrown) { thrown = false; backToWork(); }
  }
  /** A moment after it was put down away from its work, it goes back. */
  const backToWork = () => setTimeout(() => { if (workEl && seat?.el !== workEl && mode === 'rest' && !pressed) startTrip(workEl, noop, true); }, 900);

  // ---- where the body is on the page
  /** The middle of the body on the page now (viewport px), px per world unit, and the lift it was drawn with: `middleNow` fills it in. */
  const middle = { x: 0, y: 0, u: 1, lift: 0 };
  /**
   * Measures `middle`; false when it has no place to say (off, hidden, not yet drawn). From the hit box, which is the body's own: its top is the body's
   * top at rest, so its middle is half a body under it (the box is cut short when it sits low).
   */
  const middleNow = () => {
    if (!lastFrame || !seat || layer.hidden) return false;
    const r = hit.getBoundingClientRect();
    if (r.width < 4) return false;
    middle.x = r.left + r.width / 2; middle.y = r.top + (4 + L.bodyH / 2) * size.value; middle.u = L.unit * size.value; middle.lift = lastFrame.lift;
    return true;
  };
  /** A point of the body (world units from its middle; body.ts `CreatureBody`) on the page (viewport px), as `middleNow` last measured it: as placed (the lift is added) or as drawn. It does not turn it with the body. */
  const onPage = (p: readonly number[], drawn = false): [number, number] => [middle.x + p[0] * middle.u, middle.y - (p[1] + (drawn ? 0 : middle.lift)) * middle.u];
  /**
   * Where hand `side` is on the page: where the body drew it (`palms`), else where the driver put it. One pair a hand, filled again on each call (`juggle`
   * and `reach` are asked every frame; their callers read it at once and keep nothing).
   */
  const handOut: [[number, number], [number, number]] = [[0, 0], [0, 0]], palmsOut: [[number, number], [number, number]] = [handOut[0], handOut[1]];
  const handOnPage = (side: number) => {
    const pl = undrawn ? undefined : stage.body.palms, p = pl ? pl[side] : lastFrame!.hands[side], o = handOut[side];
    o[0] = middle.x + p[0] * middle.u; o[1] = middle.y - (p[1] + (pl ? 0 : middle.lift)) * middle.u;   // (`onPage`, as drawn or as placed)
    return o;
  };
  /**
   * What the body adds to each hand's height as it draws it (world units: its lift as drawn and .6 of its bob, floating.ts): its drawn palm against the
   * hand the driver gave it, after each draw in which that hand has arrived where it was sent, eased a little. Null until the body has drawn; NaN for a
   * hand not yet sent anywhere (the frame's lift stands in).
   */
  let handRise: [number, number] | null = null;
  /**
   * A point on the page (viewport px) as the point of the body, as placed, where hand `side` must be sent to be drawn on it, into `out`; `z`: toward the
   * viewer (default: where that hand is now). It undoes what the body does to a hand as it draws it (contract-bisque §2.1): the turn and the side step of
   * its object, and its lift and bob (`handRise`; the frame's lift before the body has drawn). Null when it has no place to say.
   */
  const fromPage = (p: [number, number], z: number | undefined, side: number, out: Vec3): Vec3 | null => {
    if (!middleNow()) return null;
    const o = stage.body.object, s = Math.sin(o.rotation.y), c = Math.max(.2, Math.cos(o.rotation.y)), hz = z ?? lastFrame!.hands[side][2];
    out[0] = ((p[0] - middle.x) / middle.u - o.position.x - hz * s) / c; out[1] = (middle.y - p[1]) / middle.u - (handRise && !Number.isNaN(handRise[side]) ? handRise[side] : middle.lift); out[2] = hz;
    return out;
  };

  // ---- looking
  const aim = (px: number, py: number, fx: number, fy: number, scale = 240): [number, number] => [clamp((px - fx) / scale, -1, 1), clamp((fy - py) / scale, -1, 1)];
  const centre = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  /**
   * An answer's bar near enough for an emote that needs one (`EmoteDef.needs`, Bisque's tidy; contract-bisque §9): a `.k-trail__chip` within its hands'
   * reach of the body's middle at (fx, fy) (2.2 units each way: the box its hands are drawn in), and showing there: its nearest point is hit at that
   * point, so a chip scrolled out of its scroller, in a folded pane or not drawn at all is not one. Asked only when an emote is due.
   */
  const barNear = (fx: number, fy: number) => {
    const r0 = 2.2 * lay().unit;
    for (const el of document.querySelectorAll(BAR)) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.right < fx - r0 || r.left > fx + r0 || r.bottom < fy - r0 || r.top > fy + r0) continue;
      const x = clamp(fx, r.left + 1, r.right - 1), y = clamp(fy, r.top + 1, r.bottom - 1);
      if (document.elementsFromPoint(x, y).some((e) => e.closest(BAR) === el)) return true;
    }
    return false;
  };
  let measure: CanvasRenderingContext2D | null = null;
  /** Where the text ends in a field: the middle of its last line. */
  function textEnd(el: Element) {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el), lines = ((el as HTMLInputElement).value ?? el.textContent ?? '').split('\n');
    measure ??= document.createElement('canvas').getContext('2d');
    if (measure) measure.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const w = measure?.measureText(lines[lines.length - 1]).width ?? 0, lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4;
    return { x: r.left + parseFloat(cs.paddingLeft) + Math.min(w, r.width - 24), y: Math.min(r.bottom - 8, r.top + parseFloat(cs.paddingTop) + lh * (lines.length - .5)) };
  }
  /** What it points at is in the page and drawn (one on the phone's other tab is not: it stands at home, as when it works on one). */
  const pointing = () => !!pointEl?.isConnected && pointEl.getClientRects().length > 0;
  /** The attention order: carried or hovered, `attend`, someone typing, a hovered control nearby, its work, the pointer, idle life. */
  function attention(now: number, fx: number, fy: number) {
    inp.look = null; inp.point = null; inp.dir = 1;
    // a pointer that moved a moment ago is looked at; but while it wakes, only when the pointer woke it, and its ways say when in the wake (contract-gather
    // §8.3, contract-bisque §10.4): woken by Studio, it does not look at the pointer until it is awake
    const seenPtr = ptr && now - ptr.t < 5000 && (restNow !== 'waking' || wokeBy === 'pointer') ? ptr : null;
    if (workEl?.isConnected) inp.dir = centre(workEl).x >= fx ? 1 : -1;
    const to = looking?.el.isConnected ? touch.rectOf(looking.el) : null;
    if (mode === 'drag') inp.look = [0, -.9];
    else if (to) inp.look = aim(clamp(fx, to.left, to.right), to.top - LOOK_UP * lay().unit, fx, fy);   // a trip's head goes first: it looks over where it is going (contract-bisque §8)
    else if (hover && seenPtr) inp.look = aim(seenPtr.x, seenPtr.y, fx, fy);
    else if (pointing()) {   // what it points at: looked at, and the hand goes along the edge it stands on toward it (down into the piece it would cover its words)
      const c = centre(pointEl!), dx = c.x - fx;
      inp.look = aim(c.x, c.y, fx, fy, 200); inp.dir = dx >= 0 ? 1 : -1;
      inp.point = [dx >= 0 ? Math.max(dx, 40) : Math.min(dx, -40), Math.max(fy - c.y, -Math.max(Math.abs(dx), 40) * .5)];
    }
    else if (attendEl?.isConnected && now < attendUntil) {
      if (attendEl.matches(TEXT_FIELD)) { const c = textEnd(attendEl); inp.look = aim(c.x, c.y, fx, fy, 200); }   // a field: its eyes are on the cursor, at the end of the words (no hand toward it)
      else {
        const c = centre(attendEl); inp.look = aim(c.x, c.y, fx, fy, 200);
        if (Math.hypot(c.x - fx, c.y - fy) > 110 && !inp.juggle && !reachers[0] && !reachers[1]) { inp.point = [c.x - fx, fy - c.y]; inp.dir = c.x >= fx ? 1 : -1; }   // (hands the page holds, up to juggle or sent to a point, stay: only its eyes go)
      }
    } else if (typing && typingEl?.isConnected) { const c = textEnd(typingEl); inp.look = aim(c.x, c.y, fx, fy, 200); }
    else if (ctl?.isConnected && seenPtr && Math.hypot(centre(ctl).x - fx, centre(ctl).y - fy) < 320) { const c = centre(ctl); inp.look = aim(c.x, c.y, fx, fy); }
    else if (workEl?.isConnected && (mood === 'working' || follow)) { const c = centre(workEl); inp.look = aim(c.x, c.y, fx, fy, 140); }
    else if (restNow === 'drowsy' || restNow === 'asleep') inp.look = SLEEPY;
    else if (seenPtr) inp.look = aim(seenPtr.x, seenPtr.y, fx, fy, 260);
  }
  function driveMood(): DriveMood {
    if ((mood === 'asleep' || restNow === 'asleep') && !ownRest()) return 'asleep';   // (a body with its own sleep sleeps in its own way, from the frame's `rest`)
    if (pointing()) return 'pointing';
    if (mood === 'working' || mood === 'help') return mood;
    if (speech) return 'speaking';
    return mood === 'listening' || typing ? 'listening' : 'idle';
  }

  // ---- speech
  function endSpeech(ok: boolean) {
    const s = speech; if (!s) return;
    speech = null; clearTimeout(s.timer); s.voice?.end(!ok); s.res(ok);
  }

  // ---- the loop
  /**
   * Drawn at the full rate (else about 30 a second at rest; off screen, a look every 250 ms): while it moves, looks before a trip, is held or speaks; and,
   * only while it is seen (`on`), while it settles, reacts, attends, plays an emote, drowses (not under reduced motion: its drowsy is a still pose),
   * wakes, or one of its own lights changed in the last draw: lit, recoloured, moved to another perch, or stepped in power (map H8; asleep stays at 30 a
   * second; a light that only bobs keeps the idle rate).
   */
  const fullRate = (on: boolean) => mode !== 'rest' || !!looking || pressed || !!speech || (on && (drv.live || !!reaction || performance.now() - doneAt < 3000
    || (!!attendEl && performance.now() < attendUntil) || !!emoting || (restNow === 'drowsy' && !reduced()) || restNow === 'waking' || (lampMoved && restNow !== 'asleep')));
  const rendering = () => !!seat && !layer.hidden && !document.hidden && !stage.lost && onScreen();
  /** Nothing holds it, so the ladder's clock runs (today's doze rule): idle, and no work, follow, speech, reaction, hand, trip, play, reach or pointing. */
  const free = (now: number) => mood === 'idle' && !workEl && !follow && !speech && !reaction && !pressed && mode === 'rest' && !looking && !(attendEl && now < attendUntil) && !inp.juggle && !reachers[0] && !reachers[1] && !pointing();
  function wake() {
    if (dead || document.hidden || raf) return;
    clearTimeout(timer); timer = undefined;
    last = performance.now(); raf = requestAnimationFrame(frame);
  }
  function upkeep(now: number) {
    if (now - beatAt < BEAT) return;
    beatAt = now;
    if (seat && !at()) { seat = null; lostAt = now; trip?.res(false); trip = null; if (mode === 'glide') mode = 'rest'; }   // gone, or in the page and laid out to nothing (a folded pane's composer): it fades out where it stood (a glide toward it is over)
    if (!seat && mode === 'rest' && now - lostAt > 180) { const h = homeEl(); if (h && seen(h)) sit(h); }   // and in at home, once that has been seen (at the rail's foot, not at the composer that is not drawn)
    if (waiting && waiting.el.isConnected && seen(waiting.el)) { const w = waiting; waiting = null; startTrip(w.el, w.res, w.viaHome); }
    if (follow) {   // keeps to whichever element is current; two seconds with none sends it home
      const el = typeof follow === 'string' ? document.querySelector(follow) : typeof follow === 'function' ? follow() : follow;
      if (el) { followHit = now; followWent = false; if (el !== workEl) { workEl = el; startTrip(el, noop, true); } }
      else if (!followWent && now - followHit > 2000) { followWent = true; workEl = null; const h = homeEl(); if (h) startTrip(h, noop); }
    }
    if (now - scrollAt > 200 && now - resizeAt > 200) settle();
    if (typing && now - typingAt > 1200) typing = false;
    if (pointEl && !pointEl.isConnected) pointEl = null;   // what it pointed at has left the page: nothing is pointed at, and it may doze
    if (attendEl && now >= attendUntil) attendEl = null;
  }
  function integrate(dt: number, now: number) {
    if (mode === 'drag') {
      hang.step(dt);
      const ax = ptr!.x - grab.x, ay = ptr!.y - grab.y + hang.value;
      const b = lay();
      pos.set(M.band(ax, b.w / 2, innerWidth - b.w / 2, innerWidth), M.band(ay, b.rise + b.h, innerHeight - 4, innerHeight));
      tracker.push(now, pos.x.value, pos.y.value);
      carryVel = tracker.velocity(now);
      return;
    }
    carryVel = [0, 0];
    if (pressed || mode === 'fade') return;
    if (looking && mode === 'rest' && (looking.left -= dt) <= 0) { const l = looking; looking = null; glideTo(l.el, l.res, undefined, true); }   // its head went first: now it goes
    const t = at();
    if (!t) return;
    if (mode === 'rest') {
      const moved = Math.hypot(t.x - pos.x.value, t.y - pos.y.value), sig = scrollSig(seat!.chain), scrolled = sig !== seat!.sig;
      seat!.sig = sig;
      if (moved < .5) { still++; return; }
      // scrolled, dragged, animated or resized: 1:1. A perch that jumps on its own (a relayout) is eased along on a spring, never a snap.
      if (moved > JUMP && still >= 3 && !scrolled && now - scrollAt > 150 && now - resizeAt > 150) ease(.3); else pos.set(t.x, t.y);
      still = 0;
      return;
    }
    pos.to(t.x, t.y);
    pos.step(dt);
    const [vx, vy] = pos.velocity();
    peak = Math.max(peak, Math.hypot(vx, vy));
    if (pos.settled(1.2)) arrive();
  }
  function frame(now: number) {
    raf = 0;
    if (dead) return;
    const dt = clamp((now - last) / 1000, 0, .05); last = now;
    upkeep(now);
    integrate(dt, now);   // every frame: a perch that is scrolled is followed 1:1, whatever rate it is drawn at

    // sized, and sunk by what it lacks (the same under reduced motion, but set, not run); with no seat, or fading out, it keeps what it has
    if (seat && mode !== 'fade') {
      if (reduced()) { size.set(sizeNow()); sink.set(sunk()); } else { size.to(sizeNow()); size.step(dt); sink.to(sunk()); sink.step(dt); }
    }
    const b = lay(), room = slack();
    const fx = pos.x.value, fy = pos.y.value - b.rise + sink.value, on = rendering(), out = mode !== 'rest' || !on || pressed;
    // placed: a whole device pixel, in the frame that places the tag
    const dpr = window.devicePixelRatio || 1, px = (v: number) => Math.round(v * dpr) / dpr, ty = px(pos.y.value - L.ground + sink.value);
    group.style.transform = `translate3d(${px(fx - BOX / 2)}px,${ty}px,0) scale(${size.value})`;
    group.style.opacity = !seat || layer.hidden || !onScreen() || mode === 'fade' ? '0' : '1';
    if (group.hasAttribute('data-out') !== (group.style.opacity === '0')) group.toggleAttribute('data-out', group.style.opacity === '0');
    // the hit box is the part that shows: it ends 1 px above the edge it is behind
    const top = L.bodyY - L.bodyH / 2 - 4, h = Math.max(0, Math.min(L.bodyH + 8, L.ground + (pos.y.value - 1 - ty - L.ground) / size.value - top));
    if (h !== hitH) { hitH = h; hit.style.height = `${h}px`; }
    // and nothing is drawn under that edge (the shadow, the hands, the glow), nor outside the scroller the perch is in
    const chained = mode === 'rest' && !!seat?.chain.length, c = chained || sink.value > 0 ? clipOf(chained ? seat!.chain : []) : null;
    const cp = c ? `inset(${c.t}px ${innerWidth - c.r}px ${innerHeight - Math.min(c.b, sink.value > 0 ? px(pos.y.value) : c.b)}px ${c.l}px)` : '';
    if (cp !== clip) { clip = cp; layer.style.clipPath = cp; }
    stage.follow(group.style.transform, group.style.opacity, clip, layer.hidden);   // the stage's own layers (the frost under it) go where the body is drawn
    const pane = seat?.el.closest('[data-pane]') ?? seat?.chain[0];
    says.place({ x: fx, y: Math.min(fy, pos.y.value - (b.stand - sink.value) / 2), half: b.w / 2 + 16, lim: pane ? pane.getBoundingClientRect().right : innerWidth, out: out || !seat || !onScreen() });

    if (mode === 'drag') {   // where it will land, from where the body's speed would take it
      const end = { x: fx + M.project(carryVel[0]), y: pos.y.value + M.project(carryVel[1]) }, el = pickPerch(end.x, end.y);
      if (el) { const r = el.getBoundingClientRect(); mark.style.transform = `translate3d(${Math.round(clamp(end.x, r.left, r.right))}px,${Math.round(r.top)}px,0)`; mark.style.opacity = '.55'; }
    } else mark.style.opacity = '0';

    if (speech) speech.voice?.progress(clamp((now - speech.t0) / speech.dur, 0, 1));
    // left alone (§11.5): the ladder's clock is real time, drawn or not (a page in a hidden tab counts as left alone); an emote due is picked while it is seen
    const lr = lad.step((now - ladAt) / 1000, free(now), !!emoting, mood === 'asleep'); ladAt = now;
    // what it is seen doing: where it is on the ladder (a hold first), and an emote, which is let go when it is not seen (it would end unseen, and hold
    // the ladder back from drowsy)
    const rs = restHeld ?? lr.rest;
    if (rs !== restNow) { restNow = rs; restT = 0; restNew = true; woke = rs === 'waking' ? wokeBy : null; }
    if (emoting && !on) emoting = null;
    if (lr.emoteDue && !emoting && on && !restHeld && !reduced()) {
      const near = !!ptr && now - ptr.t < MOVING && Math.hypot(ptr.x - fx, ptr.y - fy) < NEAR, e = pick.next(lr.room, near, { perch: !!seat, bar: !!seat && wantsBar && barNear(fx, fy) }), def = e && stage.body.emotes?.find((d) => d.id === e.id);
      if (e && def) { if (near && def.pointer) e.dir = ptr!.x >= fx ? 1 : -1; emoting = e; emoteDur = def.dur; emoteNeeds = def.needs; }   // (the pointer-aware one turns to the pointer's side)
      lad.played(emoting ? emoteDur : 0);
    }
    // the middle of the body as it is drawn this frame, and px per world unit: its own lights and what it knocks are placed from it
    const mx = px(fx - BOX / 2) + BOX / 2, my = ty + L.ground - b.rise;
    if (!on && lampN) glow(mx, my, b.unit, false);
    // drawn at the full rate while it moves, speaks, is carried or reacts, and about 30 a second at rest
    if ((on || !warmed) && (fullRate(on) || now - lastDraw >= 30)) {   // the first frame is drawn while the layer is still hidden: that draw compiles the shaders, and a stall there would eat the fade-in
      const ddt = clamp((now - lastDraw) / 1000, 0, .05); lastDraw = now;
      const fresh = restNew;
      if (restNew) restNew = false; else restT += ddt;
      attention(now, fx, fy);
      inp.mood = driveMood();
      inp.speaking = !!speech;
      inp.env = speech ? mouthSource(clamp((now - speech.t0) / 1000, 0, 1e6)) : 0;
      const v = mode === 'glide' ? pos.velocity() : carryVel;
      inp.vx = v[0]; inp.vy = v[1];
      inp.hover = hover && mode !== 'drag'; inp.pressed = pressed && mode !== 'drag'; inp.carried = mode === 'drag';
      const since = now - doneAt;
      inp.burst = since < 3000 ? clamp(1 - (since - 900) / 1700, 0, 1) : 0;
      for (let i = 0; i < 2; i++) { const r = reachers[i], p = r?.to(); inp.reach![i] = p ? fromPage(p, r!.z, i, reachAt[i]) : null; }
      const f = drv.step(ddt, now / 1000, inp, stage.body.size, stage.body.drive);
      lastFrame = f;
      // what the page and the ladder ask, beside what the driver made
      f.cue = cues;
      if (emoting) { emoting.t += ddt * emoting.speed; if (emoting.t > emoteDur) emoting = null; }
      f.emote = emoting;
      f.rest = restNow; f.restT = restT; f.woke = fresh ? woke : null;
      f.trip = looking ? 'look' : mode === 'glide' && trip ? 'go' : null;
      f.lift = Math.min(f.lift, Math.max(0, room) / b.unit);   // a hop never lifts it above its room
      f.pitch -= Math.max(0, f.pitch) * clamp(sink.value / 12, 0, 1);   // sunk, the face does not tip down behind the edge (eased in over the first px of sinking)
      lookOut = [quant(f.look[0]), quant(-f.look[1])]; poseOut = f.pose;
      stage.draw(f, sink.value > 0); warmed = true; undrawn = false;
      const pl = stage.body.palms;
      if (!pl) handRise = null;
      else for (let i = 0; i < 2; i++) {
        // only off a hand it sends somewhere (a posed hand is the body's own: its ways may pose it elsewhere), once the driver's hand is there (on the way
        // a servo's hand goes straight to its target while the driver's eases after it, and that gap is not the body's)
        const h = f.hands[i], a = f.aim[i];
        if (!f.reach[i] || Math.abs(h[0] - a[0]) + Math.abs(h[1] - a[1]) + Math.abs(h[2] - a[2]) >= .02) continue;
        handRise ??= [NaN, NaN];
        const r = pl[i][1] - h[1];
        handRise[i] = Number.isNaN(handRise[i]) ? r : damp(handRise[i], r, 20, ddt);
      }
      glow(mx, my, b.unit, on && group.style.opacity === '1');
      const k = stage.body.knock;   // an emote touched what it stands on (only after the draw it happened in): the perch gives, or the bar it nudged
      if (k && seat && on) {
        const x = mx + k.at[0] * b.unit, y = my - k.at[1] * b.unit, bar = emoting && emoteNeeds === 'bar' ? document.elementsFromPoint(x, y).find((e) => e.closest(BAR))?.closest(BAR) : null;   // (its own layers may be over the bar)
        touch.hit(bar ?? seat.el, x, y, k.v[0], k.v[1], k.mass);
      }
    }

    if (document.hidden) return;
    if (!on && !fullRate(on)) timer = setTimeout(wake, 250);   // nothing is drawn off screen: a slow look at where the perch is
    else raf = requestAnimationFrame(frame);
  }

  // ---- perches
  const perches = () => {
    const all = new Set<Element>([...document.querySelectorAll('[data-cinder-perch]')]);
    const h = homeEl(); if (h) all.add(h);
    if (workEl) all.add(workEl);
    return [...all].filter((e) => e.isConnected && seen(e));
  };
  /** A perch it can show itself on: its top edge is in view, and there is room above it for its eyes at the smallest size (else it stands behind it, and nothing of it shows). */
  const standable = (el: Element) => { const c = scrollersOf(el); return seen(el, c) && fit(el, pos.x.value, c).room >= L.peek * SIZES[SIZES.length - 1] + 6; };
  /** Where it stands to point at `el`: the nearest perch the page has marked around it (a map's page for its section), else `el` itself. */
  const perchOf = (el: Element) => el.closest('[data-cinder-perch]') ?? el;
  /** The perch a thing let go at (x, y) lands on: the first perch below that point, else the nearest, else home. */
  function pickPerch(x: number, y: number): Element | null {
    let below: Element | null = null, near: Element | null = null, by = Infinity, nd = Infinity;
    for (const el of perches()) {
      const r = el.getBoundingClientRect();
      if (x >= r.left - 20 && x <= r.right + 20 && r.top >= y - 8 && r.top < by) { below = el; by = r.top; }
      const d = Math.hypot(x - clamp(x, r.left, r.right), y - r.top);
      if (d < nd) { near = el; nd = d; }
    }
    return below ?? near ?? homeEl();
  }

  // ---- reactions
  const REACT = { nod: 380, delight: 1300, startle: 800, done: 3000 };
  function runReact(kind: keyof typeof REACT, res: (ok: boolean) => void) {
    if (reaction) { clearTimeout(reaction.timer); reaction.res(false); reaction = null; }
    if (kind === 'nod') { if (reduced()) drv.flashHeat(); else drv.hop(3.2); }
    else if (kind === 'delight') { drv.poke(1.2); drv.hop(4.6); }
    else if (kind === 'startle') {
      drv.startle(.7); drv.hop(3.4);
      if (!reduced() && mode === 'rest') {   // it jumps back, away from what startled it
        const from = attendEl ? centre(attendEl).x : ptr?.x ?? pos.x.value + 1;
        pos.x.push(-Math.sign(from - pos.x.value || 1) * 520); ease(.45);
      }
    } else setMood('done');
    reaction = { res, timer: setTimeout(() => { reaction = null; if (kind === 'startle') setMood('help'); res(true); }, REACT[kind]) };
    wake();
  }

  // ---- the hand
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    hit.setPointerCapture(e.pointerId);
    down = { x: e.clientX, y: e.clientY }; pressed = true; hit.setAttribute('data-pressed', '');
    ptr = { x: e.clientX, y: e.clientY, t: performance.now() }; stir(true);
    pos.x.set(pos.x.value); pos.y.set(pos.y.value);   // caught where it is, even in the air
    grab = { x: e.clientX - pos.x.value, y: e.clientY - pos.y.value };
    drv.brace(); wake(); e.preventDefault();
  };
  const onMove = (e: PointerEvent) => {
    const now = performance.now();
    ptr = { x: e.clientX, y: e.clientY, t: now };
    ctl = (e.target as Element | null)?.closest?.(CONTROL) ?? null;
    if (lad.pointer()) { wokeBy = 'pointer'; if (!ownRest() && !reduced()) drv.startle(.45); }   // a pointer move is presence (§11.6): it wakes a sleeper (one with no wake-up of its own, with a little shake) and keeps it from dozing
    if (down && mode !== 'drag' && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 4) {
      cancelTrips(); clearTimeout(fadeTimer); mode = 'drag'; tracker.reset(); hang.set(0); hang.to(6); thrown = false;
    }
    wake();
  };
  const onUp = () => {
    if (!pressed) return;
    const wasDrag = mode === 'drag', now = performance.now();
    pressed = false; down = null; hit.removeAttribute('data-pressed');
    if (wasDrag) {   // the body's speed is handed over: it lands on the perch nearest where that speed would carry it
      const [vx, vy] = tracker.velocity(now).map((v) => clamp(v, -4000, 4000));
      const x = pos.x.value, y = pos.y.value, pointed = ptr && api.onDrop?.(ptr.x, ptr.y), land = pointed && perchOf(pointed), el = (land && standable(land) ? land : null) ?? pickPerch(x + M.project(vx), y + M.project(vy));   // a piece the page pointed at (when it can stand on it and show itself: else it points from where it lands), else the perch its speed carries it to
      mark.style.opacity = '0';
      if (el) {
        if (reduced()) fadeTo(el, (ok) => ok && backToWork());   // no throw: a fade out where it was let go and in on the perch
        else { thrown = true; glideTo(el, noop, x + M.project(vx)); pos.x.velocity = vx; pos.y.velocity = vy; }
      } else mode = 'rest';
    } else if (now - lastClick > 1000) { lastClick = now; drv.poke(.9); drv.hop(3.2); }   // a click: a happy hop, at most once a second
    if (pendingReact) { const r = pendingReact; pendingReact = null; runReact(r.kind, r.res); }
    if (pending) { const p = pending; pending = null; startTrip(p.el, p.res, p.viaHome); }
    wake();
  };
  hit.addEventListener('pointerdown', onDown);
  hit.addEventListener('pointerup', onUp);
  hit.addEventListener('pointercancel', onUp);
  hit.addEventListener('pointerenter', () => { hover = true; wake(); });
  hit.addEventListener('pointerleave', () => { hover = false; });

  // ---- the page
  const light = () => {
    const m = /(\d+)[, ]+(\d+)[, ]+(\d+)(?:[,/ ]+([\d.]+))?/.exec(getComputedStyle(document.body).backgroundColor);
    return m && (m[4] === undefined || +m[4] > 0) ? +m[1] * .3 + +m[2] * .59 + +m[3] * .11 > 128 : matchMedia('(prefers-color-scheme: light)').matches;
  };
  const relight = () => { stage.setLight(light()); wake(); };
  const listen: [EventTarget, string, EventListener, AddEventListenerOptions?][] = [
    [document, 'pointermove', onMove as EventListener, { passive: true, capture: true }],
    [document, 'pointerdown', () => stir(), { passive: true, capture: true }],
    [document, 'keydown', () => stir(), { capture: true }],
    [document, 'wheel', () => stir(), { passive: true, capture: true }],
    [document, 'input', ((e: Event) => {   // someone typing: it listens, and a line it is speaking is cut off at once
      const t = e.target as Element | null;
      if (!t?.matches?.(TEXT_FIELD)) return;
      typing = true; typingAt = performance.now(); typingEl = t;
      endSpeech(false); stir();
    }) as EventListener, { capture: true }],
    [window, 'scroll', () => { scrollAt = performance.now(); stir(); }, { passive: true, capture: true }],
    [window, 'resize', () => { resizeAt = performance.now(); stir(); }],
    [document, 'visibilitychange', () => { if (!document.hidden) wake(); }],
    [matchMedia('(prefers-color-scheme: light)'), 'change', relight],
  ];
  listen.forEach(([t, n, f, opt]) => t.addEventListener(n, f, opt));
  const theme = new MutationObserver(relight);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
  theme.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
  const shown = new MutationObserver(wake);   // its layer unhidden: drawn in the next frame, not at the next slow look
  shown.observe(layer, { attributes: true, attributeFilter: ['hidden'] });

  hooks.lost = () => {
    if (++lost < 2) return;   // a context lost once comes back; twice, and the caller is told to fall back
    const why = new CreatureUnavailable('lost');
    destroy(); api.onUnavailable?.(why);
  };
  hooks.restored = wake;

  function destroy() {
    if (dead) return;
    dead = true; cancelAnimationFrame(raf); clearTimeout(timer); clearTimeout(fadeTimer); clearTimeout(doneTimer);
    cancelTrips(); endSpeech(false); if (reaction) { clearTimeout(reaction.timer); reaction.res(false); reaction = null; } pendingReact?.res(false); pendingReact = null;
    listen.forEach(([t, n, f, opt]) => t.removeEventListener(n, f, opt));
    for (const l of lamps) l.off();
    theme.disconnect(); shown.disconnect(); says.dispose(); stage.dispose(); layer.remove();
    if (current === api) current = null;
  }

  const api: CreatureLive = {
    homeSelector: o.home ?? '.k-composer',
    dozeAfter: o.dozeAfter ?? 120_000,
    onUnavailable: o.onUnavailable,
    el: layer,
    work(el, opts) {
      follow = null; workEl = el; pointEl = null; setMood(opts?.mood ?? 'working');
      return new Promise((res) => startTrip(el, res, true));
    },
    point(el) {
      const perch = perchOf(el), h = homeEl(), on = standable(perch) || !h;   // one it cannot show itself on is pointed at from home
      follow = null; workEl = on ? perch : null; pointEl = el; stir(true);   // its mood is the project's: pointing is only the pose, and the way back is the next `work`
      return new Promise((res) => startTrip(on ? perch : h!, res, true));
    },
    home() {
      follow = null; workEl = pointEl = null; stir(true);
      const h = homeEl();
      return h ? new Promise((res) => startTrip(h, res)) : Promise.resolve(false);
    },
    sit(el, nearX) { cancelTrips(); sit(el, nearX); },
    clearance: setClearance,
    stands: standable,
    follow(target, opts) {
      follow = target; pointEl = null; followHit = performance.now(); followWent = false;
      if (target === null) { stir(true); return; }
      setMood(opts?.mood ?? 'working');
    },
    mood: setMood,
    react(kind) {
      stir(true);
      return new Promise((res) => {
        if (pendingReact) pendingReact.res(false);
        if (pressed || mode === 'drag') pendingReact = { kind, res };   // under a hand, a reaction waits for the click that lets go
        else runReact(kind, res);
      });
    },
    attend(el, ms = 2400) { attendEl = el; attendUntil = performance.now() + ms; stir(true); },
    juggle(on) {   // (asked every frame while the play runs: a wait is never idle)
      inp.juggle = on; stir(true);
      if (!on || !middleNow()) return null;
      handOnPage(0); handOnPage(1);
      return palmsOut;
    },
    cue(kind, v) {
      cues[kind]++; cues.v[kind] = v ?? 0;
      if (kind === 'recoil') cues.dir = v ?? 0;
      stir(true);
    },
    top() { const t = stage.body.top; return t && middleNow() ? onPage(t) : null; },
    mouth() { const t = stage.body.mouth; return t && middleNow() ? onPage(t) : null; },
    at(p) { return middleNow() ? onPage(p) : null; },
    reach(side, to, z) {
      if (to) { const r = reacherOf[side]; r.to = to; r.z = z; reachers[side] = r; } else reachers[side] = null;
      stir(true);
      return middleNow() ? handOnPage(side) : null;
    },
    emote(id, o) {
      const def = id === null || reduced() ? undefined : stage.body.emotes?.find((d) => d.id === id);
      emoting = def ? { id: def.id, t: 0, dir: o?.dir ?? (Math.random() < .5 ? -1 : 1), size: o?.size ?? 1, speed: o?.speed ?? 1, kind: o?.kind ?? -1 } : null;   // (no kind asked: -1, the body's ways pick one)
      emoteDur = def?.dur ?? 0; emoteNeeds = def?.needs; wake();
    },
    emotes: () => stage.body.emotes ?? [],
    rest(r) { restHeld = r; wake(); },
    say: (text, opts) => { says.say(text, opts); stir(true); },
    hush() { endSpeech(false); says.hush(); },
    state: () => ({
      x: Math.round(pos.x.value), y: Math.round(pos.y.value), mode: mode === 'fade' ? 'rest' : mode, mood, pose: pressed && poseOut === 'rest' ? 'crouch' : poseOut, look: [...lookOut],
      pressed, perch: seat?.el ?? null, work: workEl, shown: !!seat && !layer.hidden && onScreen(), busy: !!trip || !!looking || !!reaction || !!speech || mode !== 'rest', hover, rest: restNow,
    }),
    speak(text) {
      endSpeech(false);
      const t = text.trim();
      if (!t) return Promise.resolve(false);
      return new Promise((res) => {
        const dur = speechMs(t);
        speech = { t0: performance.now(), dur, res, voice: says.voice(t), timer: setTimeout(() => endSpeech(true), dur) };
        stir(true);
      });
    },
    quiet() { endSpeech(false); },
    creature(which) {
      const n = ++swap;
      return Promise.resolve().then(() => (typeof which === 'function' ? which() : mod.named(which))).then(
        (body) => {
          if (n !== swap || dead) { body.dispose(); return false; }
          stage.setBody(body); fitBody(); drv.wobble(.8); emoting = null; Object.assign(cues, newFrame().cue); pick = picker(stage.body.emotes ?? []); wantsBar = barOf(); undrawn = true; handRise = null; lampPower.length = 0; wake();   // (an emote, the cues counted, the picks, its hands' rise and its lights' powers are its old body's; its palms are not drawn yet)
          return true;
        },
        (e) => { console.error(e); return false; },
      );
    },
    destroy,
  };

  relight();
  const h = homeEl();
  if (h && seen(h)) sit(h);
  wake();
  return api;
}
