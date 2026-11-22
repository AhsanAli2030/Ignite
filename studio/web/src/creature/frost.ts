/**
 * What Gather draws on the page beside its canvas, the same way in both places that draw a body (the stage, stage.ts, and the line of characters,
 * components/studio/characters/lineup.ts): its frosted backdrop (contract-gather §3.4), one element with a backdrop blur under the glass, placed on the
 * outline the body drew (`CreatureBody.frost`); and the bits an emote has in the air outside the body (`CreatureBody.bits`: Gather's spark to itself).
 *
 * Not built yet: both leave their element as it is (hidden).
 */
/* eslint-disable @typescript-eslint/no-unused-vars -- the stubs take the arguments of the real calls */
import type { CreatureBody } from './body';

/** Places `el` on `frost` (world units, as drawn) for a body whose middle is at (cx, cy) in `el`'s parent's px, drawn at `unit` px per world unit. */
export function placeFrost(el: HTMLElement, frost: NonNullable<CreatureBody['frost']>, unit: number, cx: number, cy: number): void {}

/** Draws `bits` (world units, as drawn) in `el`, a layer of its own over the body, for a body whose middle is at (cx, cy) in `el`'s px, drawn at `unit` px per world unit. No bits: `el` shows nothing. */
export function placeBits(el: HTMLElement, bits: NonNullable<CreatureBody['bits']>, unit: number, cx: number, cy: number): void {}
