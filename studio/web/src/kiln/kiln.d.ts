/** `window.Kiln`, from public/kiln/bundle.js (loaded before hydration by <KilnScript/>). Reference: studio/design/kiln/project/README.md. */

type CinderMood = 'idle' | 'listening' | 'working' | 'done' | 'help' | 'asleep';

interface KilnCinderLive {
  /** Hop onto el's top edge and work there; resolves when it lands (false if a newer trip replaced it). */
  work(el: Element, opts?: { mood?: CinderMood }): Promise<boolean>;
  /** Go back home and stop following. */
  home(): Promise<boolean>;
  /** Already sitting on el, no hop. */
  sit(el: Element): void;
  /** Keep perching on the current match; follow(null) stops. */
  follow(target: string | Element | (() => Element | null) | null, opts?: { mood?: CinderMood }): void;
  mood(mood: CinderMood): void;
  /** Resolves when the reaction is finished. */
  react(kind: 'nod' | 'delight' | 'startle' | 'done'): Promise<boolean>;
  attend(el: Element, ms?: number): void;
  dozeAfter: number;
  /** Where it is drawn (x, y: the middle of its bottom edge), what it is doing, and where its eyes point (-1, 0 or 1 on each axis). */
  state(): { x: number; y: number; mode: string; mood: CinderMood; pose: string; look: [number, number]; pressed: boolean; perch: Element | null; work: Element | null; shown: boolean; busy: boolean; hover: boolean; /** The creature's: where it is on the ladder of being left alone. */ rest?: import('@/creature/body').Rest };
  /**
   * Cinder says a few words, in a small tag beside it, about the screen. `ms`: how long (long enough to read by default). `once`: a hint, said one time ever in this browser
   * under that name, and counted when it is shown. A line that comes while another is said waits (the latest waiting line wins); `asked` (a click on Cinder) is said at once.
   * Nothing is said over the person's typing, and the tag is out while Cinder is in the air or in a hand.
   */
  say(text: string, opts?: { ms?: number; once?: string; asked?: boolean }): void;
  /** Cinder stops talking (the page it was talking about is gone). */
  hush(): void;
  /** Where home is. A later page's `Kiln.cinder.live({ home })` replaces it. */
  homeSelector: string;
  /** Its fixed layer: the one `.k-cinder-layer` of the page. */
  el: HTMLElement;
  /** The creature's (src/creature), not Cinder's: goes to the nearest `data-cinder-perch` around `el` (else `el` itself) as `work` does, but only if it can show itself standing there (else it points from home); then holds a pointing pose toward `el` until a later `work`, `home` or `follow`. */
  point?(el: Element): Promise<boolean>;
  /** The creature's: asked when it is let go, with where the pointer is. The element it answers is a piece pointed at: it lands on the nearest `data-cinder-perch` around it if it can show itself standing there, else where it would land by itself, and points at the piece from there; null: where it would land by itself. */
  onDrop?: (x: number, y: number) => Element | null;
  /** The creature's: the clear room above `el`'s edge at x, as the page knows it (what is over a part of a framed app); `undefined` where it knows nothing; null takes it back. */
  clearance?(el: Element, give: ((x: number) => number | undefined) | null): void;
  /** The creature's: whether it can show itself standing on `el` (its eyes show over the edge at its smallest size). */
  stands?(el: Element): boolean;
  /** The creature's: `true` raises its two hands to juggle and answers where they are on the page (viewport px, left then right), or null when it cannot say; `false` lets them go. Cinder has no hands. */
  juggle?(on: boolean): [[number, number], [number, number]] | null;
  /** The creature's: a cue from the page as it plays (creature/body.ts `Cues`), with a number the kind gives a meaning to (a side, a strength, seconds). */
  cue?(kind: import('@/creature/body').CueKind, v?: number): void;
  /** The creature's: where the top of its head is on the page now (viewport px), or null. */
  top?(): [number, number] | null;
  /** The creature's: where its mouth is on the page now (viewport px), or null. */
  mouth?(): [number, number] | null;
  /** The creature's: where a point of its body (world units from its middle) is on the page now (viewport px), or null. */
  at?(p: import('@/creature/body').Vec3): [number, number] | null;
  /** The creature's: one hand (0 left, 1 right) to a point on the page, asked every frame (null: back to its pose); answers where that hand is now (viewport px), or null. */
  reach?(side: 0 | 1, to: (() => [number, number] | null) | null, z?: number): [number, number] | null;
  /** The creature's: plays one of its emotes now, whatever the ladder says (null: none). For the playground and the specs. */
  emote?(id: string | null, o?: { dir?: 1 | -1; size?: number; speed?: number; kind?: number }): void;
}

/** A spring on one axis. Units: px, seconds, px/s. */
interface KilnSpring {
  value: number;
  velocity: number;
  target: number;
  /** A fraction of critical: 1 never overshoots (the default); about 0.8 after a flick or a throw. */
  damping: number;
  /** Seconds to cover most of the way: 0.3 to 0.4. */
  response: number;
  /** Re-target from where it is: the live value and velocity carry through. `p` may change damping and response. */
  to(target: number, p?: { damping?: number; response?: number }): KilnSpring;
  /** Jump to `value`, stopped (the thumb grabbed it). */
  set(value: number): KilnSpring;
  /** Add velocity (px/s). */
  push(v: number): KilnSpring;
  /** Advance `dt` seconds (exact: any frame rate gives the same path). True while still moving. */
  step(dt: number): boolean;
  /** Within `eps` (0.05) px of the target and slower than `eps` px/s. */
  settled(eps?: number): boolean;
}

interface KilnSpringInit {
  value?: number;
  target?: number;
  velocity?: number;
  damping?: number;
  response?: number;
}

/** A spring for each axis: x and y are springs of their own, so they can differ. */
interface KilnPoint {
  x: KilnSpring;
  y: KilnSpring;
  to(x: number, y: number, p?: { damping?: number; response?: number }): KilnPoint;
  set(x: number, y: number): KilnPoint;
  step(dt: number): boolean;
  settled(eps?: number): boolean;
  velocity(): [number, number];
}

/** `window.Kiln.motion`: the one spring and projection helper that Cinder and every moving element share (design/kiln/tools/motion-runtime.js). */
interface KilnMotion {
  spring(init?: KilnSpringInit): KilnSpring;
  point(init?: { x?: number; y?: number; tx?: number; ty?: number; vx?: number; vy?: number; damping?: number; response?: number }): KilnPoint;
  /** Where a thing moving at `v` px/s ends if it slides to a stop: (v / 1000) · d / (1 − d), in px. `d` defaults to 0.998. */
  project(v: number, d?: number): number;
  /** The target nearest the projected endpoint of `value` moving at `v` px/s. */
  snap(value: number, v: number, targets: number[], d?: number): number;
  /** How far past an edge a thing drawn out by `over` px shows: 0 at the edge, never more than `dimension`, with the pull's sign. `c` defaults to 0.55. */
  rubberband(over: number, dimension: number, c?: number): number;
  /** `value` held between `lo` and `hi`, rubber-banding past them. */
  band(value: number, lo: number, hi: number, dimension: number, c?: number): number;
  /** Release velocity: push (t ms, x, y) on every pointer move, then velocity(now ms) in px/s (zero when it has been still for 60 ms). */
  tracker(windowMs?: number): { push(t: number, x: number, y: number): void; velocity(now: number): [number, number]; reset(): void };
  /** Calls fn(dt seconds, at most 0.05) each frame until it returns false. Returns cancel. */
  run(fn: (dt: number) => boolean | void): () => void;
}

interface KilnThing {
  ref: string;
  name: string;
  kind: 'person' | 'page' | 'record';
  icon?: string;
  tech?: string;
  /** Lower-case words that name it. */
  words: string[];
}

interface KilnWriteOptions {
  things: KilnThing[];
  /** Markup for a new, empty sentence piece in a section's list. */
  make(lines: HTMLElement): string;
  /** A changed sentence was left (was: its markup before, '' when new; linked: the mentions Studio just made). */
  leave?(piece: HTMLElement, was: string, linked: HTMLElement[]): void;
  removed?(lines: HTMLElement): void;
  name?(text: string): void;
  picked?(ref: string): void;
}

interface KilnWrite {
  (doc: HTMLElement, options: KilnWriteOptions): { link: (...args: unknown[]) => unknown; render: (text: string) => string; plain: (text: string) => string; things: KilnThing[] };
  /** '[[shown words|ref]]' becomes a mention. Needs no mount. */
  render(text: string): string;
  plain(text: string): string;
}

interface KilnRuntime {
  version: 3;
  icons: string[];
  /** Markup of an icon, for strings built in script. */
  icon(name: string, className?: string): string;
  sprite(): void;
  /** In-place state swap on a button (Approve to Approved). */
  swap(button: Element, html: string): void;
  /** Light copy of a specimen's dark pane. */
  spec(): void;
  /** Binds the [data-tip] tooltips; the runtime already did at boot. */
  tooltips(): void;
  /** The group's pill (`.k-seg__thumb`): placed on the selected item now, and moved when `aria-pressed` / `aria-selected` changes (a slide; none from a key). Idempotent. */
  seg(group: Element): void;
  /**
   * Makes `change` at the trough of a dip: the page's `[data-k-fade]` regions blur (2px) and fade to .4, then come back (Simple to Technical).
   * The change is made at the start of the first frame 56 ms into the dip (it is about 90% to 96% down: the tail of its curve is not waited for), and the regions rise in the frame after the one that draws it, all in the same frame (Web Animations with one start time), each from where it is drawn: a region made in the swap is not a frame late, and a dip asked for in a rise goes on from the value drawn. Every change asked for is made, in order (one asked before the trough lands with it; one asked
   * while they are at the trough, after the change and before the rise, lands on the next frame). `instant`: just make it, after any that are waiting. `regions`: elements that take part in this change alone (the sides swapping under reduced motion).
   */
  crossfade(change: () => void, options?: { instant?: boolean; regions?: Element[] }): void;
  /** The last thing the person did was a key: what it changes does not animate. A pointer press puts it back. */
  byKey(): boolean;
  write: KilnWrite;
  motion: KilnMotion;
  cinder: {
    mount(el: Element): unknown;
    all(root?: Element): void;
    settle(el: Element): void;
    live(options?: { home?: string; scale?: 2 | 3; dozeAfter?: number }): KilnCinderLive;
  };
}

interface Window {
  Kiln: KilnRuntime;
}
