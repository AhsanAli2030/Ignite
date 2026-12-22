/**
 * What the page's character does while Studio thinks (prototype, 2026-11-20: studio/design/screens/interview-v3.html is the approved-in-spirit mockup).
 * It plays with what it was given: the answer first, then a spark for each thought (three at most). They are what it throws at the pieces when Studio starts
 * writing, so nothing here claims progress: it says "thinking", and it has as many sparks as Studio has had thoughts.
 *
 * It leaves the composer for the stage as soon as it has the answer, and the longer the wait, the bigger the play, each in turn and then round again:
 *   skip    a spark skips across the earlier answers, and each lights as it is touched (Studio reads them all again, every turn)
 *   high    one thrown high, watched, caught with a nod
 *   tower   the sparks stacked over its head and balanced, swaying more and more
 *   trip    it leaves the rail: over to the piece the question is about, a look, and back
 * Whenever it is in the air (a trip, or in the person's hand) its sparks trail it. The person can play too: a spark near the pointer is batted away (a tower
 * topples), falls, bounces off the rail's edges and the composer, and is pulled back; the character nods as it catches it.
 * A body with hands juggles with them: it is asked to raise them (`juggle`) and says where they are, so a spark leaves from a hand and lands in one. A body
 * with none (Cinder) tosses from just over its head.
 * Once Studio starts the next question it goes home and plays low: no trick takes a spark away from it, and a toss stays in the air it has under the rail's
 * words, because the question's answers are about to be drawn just above. When the question arrives it pockets what it still has (each spark goes into it and
 * is gone), so nothing is left over the answers that have just come; a long wait then ends gladly, with a low ring of sparks off the top of its head.
 *
 * One play, a style per character (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.4, §4.5; play-style.ts). This is the shell: the API, the
 * schedule of tricks, the slot it stands on and going back to it, home and the roof, and the trip. What the character does with its sparks is its style's:
 * the juggle for Cinder and Gather (play-juggle.ts), Bisque's orbits, scan and still stack (play-bisque.ts). Every character plays in its own manner (sparks.ts `MANNER`: how heavy its sparks are, how high and how
 * fast it throws, how much a tower sways, and their shape).
 * The sparks are the page's own, drawn over everything like workspace/ember.ts's: no body's code knows of them. Their colour is the room's heat (the palette).
 * Transform and opacity only. Under reduced motion there is none of this: the character's mood says it.
 */
import type { CinderApi } from '@/hooks/use-cinder';
import type { Character } from '@/lib/studio/character';
import { rectOf, type Light } from '@/lib/studio/touch';
import { fling } from './fling';
import { bisqueStyle } from './play-bisque';
import { juggleStyle } from './play-juggle';
import type { MakeStyle, PlayCtx, Pt } from './play-style';
import { MANNER } from './sparks';
import { reducedMotion } from '@/lib/reduced-motion';

const reduced = () => reducedMotion();
const mid = (el: Element): Pt => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

/**
 * The light of the spark the play's last `take` gave up (Gather's: a juggled spark is a light), for the throw that follows it. The call sites throw what
 * they take at once (`throwSpark(p.take(), …)`), so the two run back to back; a light still kept at the next `take`, or at `end`, is put out there.
 */
let handed: Light | null = null;

/**
 * A spark thrown at a piece Studio writes: from `from` to where `to()` is now (asked every frame: the page may scroll under it; null when the piece has
 * gone), landing on `target`. `landed` runs as it touches; under reduced motion nothing is thrown and it runs at once. The throw is thread/fling.ts's,
 * and it takes over the light of the spark it is (`handed`).
 */
export function throwSpark(from: Pt, to: () => Pt | null, landed: () => void, who: Character, target?: Element | null): void {
  fling(who, { kind: 'spark', from, to, target, landed, light: handed });
  handed = null;
}

/** Each character's style: Cinder, Gather and Flare juggle (play-juggle.ts); Bisque thinks like a little robot (play-bisque.ts). */
const STYLE: Record<Character, MakeStyle> = { cinder: juggleStyle, gather: juggleStyle, flare: juggleStyle, bisque: bisqueStyle };
type Trick = 'skip' | 'high' | 'tower' | 'trip';

export interface PlayDeps {
  /** The page's character right now (it may change body mid-wait), or none yet. */
  cinder(): CinderApi | null;
  who(): Character;
  /** The rail a batted spark stays inside, and the composer it bounces off. */
  rail(): Element | null;
  floor(): Element | null;
  /** The earlier answers, oldest first: what a skip touches. */
  chips(): Element[];
}

export function createPlay(deps: PlayDeps) {
  let stop: (() => void) | null = null, t = 0, nodAt = 0, rg = 0, rx = 0, ry = 0;
  let about: () => Element | null = () => null, shelf: Element | null = null, steps: [number, Trick][] = [], step = 0;
  /** Studio has started the next question: it is at home, or going there, and does not leave again this wait. */
  let homed = false;
  /**
   * It is on a trip: the schedule waits, as it does for a trick of the style's (`busy`). Before the styles, one `trick` held both, so a bat on a skipping
   * spark could also end a trip under way, and a trip's end a trick begun meanwhile; now each ends only its own.
   */
  let tripping = false;
  /** How long it has stood somewhere that is not the slot (the person put it down there), in seconds. */
  let strayed = 0;
  /** The style that plays, chosen for the character when a wait begins (a body that changes mid-wait keeps it until the next). */
  let make = STYLE[deps.who()], style = make();
  const M = () => window.Kiln?.motion;
  /** Just over its head, and how far to each side a body with no hands tosses. The body's own box says how tall and wide it is, whichever body it is in. */
  const hands = (): { x: number; y: number; reach: number } => {
    const c = deps.cinder(), s = c?.state() ?? { x: 0, y: 0 };
    const box = document.querySelector<HTMLElement>(document.querySelector('.k-creature-layer:not([hidden])') ? '.k-creature__hit' : '.k-cinder-live__hit')?.getBoundingClientRect();   // the body on the page now
    return box && box.width > 4 ? { x: box.left + box.width / 2, y: box.top - 8, reach: Math.max(10, box.width * .24) } : { x: s.x, y: s.y - 44, reach: 10 };
  };
  /**
   * Where the rail's words end over its home: the next question's answers will reach down to here. The lowest edge of anything the rail draws: what it holds
   * only for assistive technology (`.k-sr`) or does not draw at all has no place in it, wherever it sits in the rail.
   */
  const ceiling = () => {
    let low = -Infinity;
    for (const el of deps.rail()?.children ?? []) {
      if (el.matches('.k-sr, [hidden]')) continue;
      const r = el.getBoundingClientRect();
      if (r.height > 2 && r.width > 2) low = Math.max(low, r.bottom);
    }
    return low;
  };
  /** At home: the highest a held spark's middle may be, so all of it is under where the rail's words end. (play-juggle.ts `ceiling` reads the ceiling back from it: change both.) */
  const roof = () => (homed ? ceiling() + MANNER[deps.who()].size / 2 + 2 : -Infinity);
  const nod = () => { if (t - nodAt > .9) { nodAt = t; void deps.cinder()?.react('nod'); } };

  /** What the style is told, one object for the play's life: made with the first character, brought up to date before each call (all of it each frame). */
  let made: PlayCtx | null = null;
  const ctx = (): PlayCtx | null => {
    const c = deps.cinder();
    if (c) made ??= {
      c, who: deps.who(), t, h: hands(), palms: null, get top() { return this.c.top?.() ?? null; }, homed, roof: -Infinity, fly: false,
      rail: undefined, railEl: null, floor: innerHeight - 5, floorEl: null, chips: () => deps.chips(), nod,
    };
    if (made) { if (c) made.c = c; made.who = deps.who(); made.t = t; made.homed = homed; }
    return made;
  };

  const trip = () => {
    const c = deps.cinder(), to = about(), g = ++rg;
    if (!c || !to?.isConnected || (c.stands && !c.stands(to))) return;   // a body that could not show itself standing there does not go
    tripping = true;
    void c.work(to, { mood: 'working' }).then(async () => {
      if (g !== rg) return;
      c.attend(to, 1600);
      await new Promise((r) => setTimeout(r, 2200));
      if (g === rg) await (shelf?.isConnected && !homed ? c.work(shelf, { mood: 'working' }) : c.home());   // and back: to the slot, or home when it has none
    }).then(() => { if (g === rg) tripping = false; });
  };

  function frame(dt: number) {
    t += dt;
    const c = deps.cinder();
    if (!c) return true;
    const x = ctx()!, s = c.state(), railEl = deps.rail(), floorEl = deps.floor();
    x.h = hands(); x.railEl = railEl; x.rail = railEl ? rectOf(railEl) : undefined; x.floorEl = floorEl; x.floor = (floorEl ? rectOf(floorEl).top : innerHeight) - 5;
    if (s.mode === 'rest') { rx = s.x; ry = s.y; }
    const fly = x.fly = s.mode !== 'rest' && Math.hypot(s.x - rx, s.y - ry) > 14;   // a trip, or a hand: not a nod where it stands
    x.roof = roof();
    // a body with hands raises them while it has something in them or coming to them, and says where they are
    x.palms = c.juggle ? c.juggle(!fly && style.hands) : null;
    if (!tripping && !style.busy && !fly && step < steps.length && t > steps[step][0]) {   // at home every trick is a toss in place
      const next = homed ? 'high' : steps[step][1];
      step++;
      if (next === 'trip') trip(); else style[next](x);
    }
    // the person put it down somewhere else: after a moment it goes back to the slot (unless it is on a trip, has gone home, or could not stand there)
    strayed = !fly && !tripping && !style.busy && !homed && shelf?.isConnected && s.perch !== shelf && (!c.stands || c.stands(shelf)) ? strayed + dt : 0;
    if (strayed > .9) { strayed = 0; void c.work(shelf!, { mood: 'working' }); }
    style.frame(x, dt);
    return true;
  }

  const bat = (e: PointerEvent) => {
    if (!stop) return;
    const x = ctx();
    if (x) style.bat(x, e);
  };
  document.addEventListener('pointermove', bat);

  const api = {
    /** A wait begins. `piece`: what the question was about (where a trip goes), or how to find it when the trip is due (a map is drawn again, a pane folds). */
    start(piece: Element | null | (() => Element | null)) {
      api.end(false);
      const m = M();
      if (!m || reduced()) return;
      if (STYLE[deps.who()] !== make) { style.dispose(); make = STYLE[deps.who()]; style = make(); }   // another character plays this wait
      about = typeof piece === 'function' ? piece : () => piece; shelf = null; t = 0; nodAt = 0; tripping = false; step = 0; homed = false; strayed = 0; ++rg;
      const pace = MANNER[deps.who()].pace;
      steps = [[2.6 / pace, 'skip'], [5 / pace, 'high'], [7.2 / pace, 'tower'], [10.4 / pace, 'trip']];
      for (let at = 16 / pace, n = 0; at < 95; at += 3.6 / pace, n++) steps.push([at, (['high', 'skip', 'tower', n % 8 === 7 ? 'trip' : 'high'] as const)[n % 4]]);
      stop = m.run(frame);
    },
    /** It leaves the composer for the stage: `el` is what it stands on while Studio thinks (if it can show itself standing there). */
    shelf(el: Element) { shelf = el; const c = deps.cinder(); if (stop && c && (!c.stands || c.stands(el))) void c.work(el, { mood: 'working' }); },
    /** One more in the air: the answer, or a thought. */
    add() {
      if (!stop) return;
      const x = ctx();
      if (!x) return;
      x.h = hands();
      style.add(x);
    },
    /** One leaves to be thrown at a piece: where it is now. With none (or under reduced motion), where its hands are. */
    take(): Pt {
      const x = ctx(), at = x && style.take(x);
      if (at) { handed?.off(); handed = style.light?.() ?? null; return at; }
      const h = hands();
      return [h.x, h.y + 20];
    },
    /** The writing is done: it goes back to the composer, where the next question will be. */
    home() {
      ++rg; homed = true; tripping = false;
      const x = ctx();
      if (x) style.home(x);   // a trick under way ends: its sparks come back to its hands
      void deps.cinder()?.home();
    },
    /** The wait is over: it pockets what it still has. `glad`: a long one then ends gladly. Says whether it did. */
    end(glad: boolean): boolean {
      ++rg; tripping = false;
      handed?.off(); handed = null;   // (a light taken and never thrown)
      stop?.(); stop = null;
      deps.cinder()?.juggle?.(false);
      const x = ctx();
      if (!x) return false;   // (it never had a character, so it never had a spark)
      x.palms = null; x.h = hands(); x.roof = roof();
      return style.end(x, glad);
    },
    /** The page is leaving: what it had goes, and it is not left standing on a slot or a piece that is going with the page. */
    dispose() { const playing = !!stop; api.end(false); if (playing) void deps.cinder()?.home(); document.removeEventListener('pointermove', bat); style.dispose(); },
  };
  return api;
}
export type Play = ReturnType<typeof createPlay>;
export { mid as midOf };
