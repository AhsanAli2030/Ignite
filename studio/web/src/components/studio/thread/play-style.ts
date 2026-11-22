/**
 * One play, a style per character (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.4, §4.5). The shell (play.ts `createPlay`) keeps
 * the API, the schedule of tricks, the slot and the strays, home and the roof, and the trip; a style is what the character does with its sparks:
 * today's juggle (Cinder exactly as today, Gather enhanced: play-juggle.ts `juggleStyle`) or Bisque's orbits (play-bisque.ts `bisqueStyle`).
 * Types only.
 */
import type { CinderApi } from '@/hooks/use-cinder';
import type { Character } from '@/lib/studio/character';
import type { Light } from '@/lib/studio/touch';

/** A point on the page, viewport px. */
export type Pt = [number, number];

/** What the shell knows on a frame, handed to the style. */
export interface PlayCtx {
  /** The page's character now. */
  c: CinderApi;
  who: Character;
  /** Seconds since the wait began. */
  t: number;
  /** Just over its head, and how far to each side a body with no hands tosses. */
  h: { x: number; y: number; reach: number };
  /** Its two hands (left, right; where the body drew them) while they are up, or null: no hands, they are down, or it cannot say. */
  palms: [Pt, Pt] | null;
  /** The top of its head (`CinderApi.top`), or null. */
  top: Pt | null;
  /** Studio has started the next question: it is at home, or going there, and plays low. */
  homed: boolean;
  /** At home: the highest a held spark's middle may be (under where the rail's words end); -Infinity otherwise. */
  roof: number;
  /** It is in the air (a trip, or a hand): its sparks trail it. */
  fly: boolean;
  /** The rail's box, and the element (what a batted spark bounces in, and what it hits). */
  rail: DOMRect | undefined;
  railEl: Element | null;
  /** Where a falling spark bounces (the composer's top, px), and the element. */
  floor: number;
  floorEl: Element | null;
  /** The earlier answers, oldest first: what a skip touches. */
  chips(): Element[];
  /** A nod, at most one in .9 s. */
  nod(): void;
}

export interface PlayStyle {
  /** One more in the air: the answer, or a thought. */
  add(x: PlayCtx): void;
  /** The tricks the schedule asks for (the trip is the shell's). */
  skip(x: PlayCtx): void;
  high(x: PlayCtx): void;
  tower(x: PlayCtx): void;
  /** A trick is under way: the schedule waits. */
  readonly busy: boolean;
  /**
   * It has something in its hands or coming to them: the shell raises a body's hands while this is true and it is not in the air
   * (`c.juggle(!fly && style.hands)`, read before `frame`), and hands the style the palms that answers. A style never calls `juggle` itself.
   */
  readonly hands: boolean;
  frame(x: PlayCtx, dt: number): void;
  /** The pointer moved: a spark near it is batted. */
  bat(x: PlayCtx, e: PointerEvent): void;
  /** One leaves to be thrown at a piece: where it is now, or null when it has none (the shell then throws from its hands). */
  take(x: PlayCtx): Pt | null;
  /**
   * The light of what `take` just gave up, or null: asked by the shell right after a `take` that answered a point. It is the throw's now: the style
   * stops moving it and never turns it off (the throw moves it, recolours it and turns it off).
   */
  light?(): Light | null;
  /** The writing is done: what is under way ends, and its sparks come back to it. */
  home(x: PlayCtx): void;
  /** The wait is over: it pockets what it has. `glad`: a long one ends gladly. Says whether it did. */
  end(x: PlayCtx, glad: boolean): boolean;
  dispose(): void;
}

/** A style, made by the shell for the character that plays. */
export type MakeStyle = () => PlayStyle;
