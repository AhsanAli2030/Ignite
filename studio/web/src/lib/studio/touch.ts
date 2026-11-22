/**
 * Light and touch (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.6, §11.3, §11.4): what a character throws lights what it nears,
 * and what it hits gives a little and springs back. DOM only, no React. Used by the play (thread/play.ts), the throws (thread/fling.ts), the ember
 * (workspace/ember.ts) and the creature's perch (creature/live.ts).
 *
 * Not built yet: every call here does nothing, and `rectOf` is the plain box. The export list is the contract the callers are written against.
 */
/* eslint-disable @typescript-eslint/no-unused-vars -- the stubs take the arguments of the real calls */

/** A glowing thing that lights the elements it is told can be lit: a point light `z` px in front of the page at viewport point (x, y). */
export interface Light {
  /** Where it is and how bright (viewport px, px in front of the page, power: 1 is full at z 45). */
  set(x: number, y: number, z: number, power: number): void;
  /** The elements it may light, from now on. */
  on(els: readonly Element[]): void;
  /** Its colour, from now on (a call, not a per-frame change). */
  color(c: string): void;
  /** It is out: what it lit is cleared. */
  off(): void;
}

const NO_LIGHT: Light = { set() {}, on() {}, color() {}, off() {} };

/** A light of colour `color`, lighting `on` (and whatever `Light.on` adds). */
export function light(color: string, on?: readonly Element[]): Light {
  return NO_LIGHT;
}

/** An impulse at viewport point (x, y) on `el` by something of `mass` (1: one spark) moving at (vx, vy) px/s, y down; `card`: the element that holds it, which takes 35 % of it. Nothing under reduced motion, and never on an element that is, or holds, a frame. */
export function hit(el: Element, x: number, y: number, vx: number, vy: number, mass: number, card?: Element | null): void {}

/** `el`'s box on the page (viewport px) with its own live give taken out: what perches, targets and lights measure, so a hit never moves what is measured. */
export function rectOf(el: Element): DOMRect {
  return el.getBoundingClientRect();
}

// The maths, exported for touch.test.ts.

/** The brightness at the middle of a light's pool: `min(1, power * (45 / z)^2)`. */
export const peak = (power: number, z: number): number => 0;
/** How much of a pool's brightness reaches `d` px along the face from its middle: `(1 + (d / z)^2)^-1.5`. */
export const falloff = (d: number, z: number): number => 0;
/** An element's mass from its layout box (px): `max(.6, sqrt(w * h) / 40)`. */
export const massOf = (w: number, h: number): number => 0;
/** A soft limit on a starting velocity, so the give it starts peaks at `amp`: `m * tanh(v / m)`, `m = amp * 2 pi / response`. */
export const cap = (v: number, amp: number, response: number): number => 0;
/** `el` is a frame, or holds one: a hit never moves it (the preview inside would skew). */
export const hostsFrame = (el: { readonly tagName: string; querySelector?(selectors: string): Element | null }): boolean => false;
/** An element's own stylesheet `translate` (px), `rotate` (deg) and `scale`, with a give added (`tx`, `ty` px, `rz` deg, `p` press: scale times `1 - p / 500`), as the CSS values to write. */
export const composeGive = (
  base: { translate: [number, number]; rotate: number; scale: number },
  give: { tx: number; ty: number; rz: number; p: number },
): { translate: string; rotate: string; scale: string } => ({ translate: '', rotate: '', scale: '' });
/** A key for a set of lights (viewport px, px in front, power): equal when none has moved by more than .5 px or changed by more than .005 power, so a paint can be skipped. */
export const paintKey = (lights: readonly { x: number; y: number; z: number; power: number }[]): string => '';
