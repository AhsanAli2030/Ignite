/**
 * Gather's frosted backdrop (contract-gather §3.4): one element with a backdrop blur, under the glass, placed on the outline the body drew
 * (`CreatureBody.frost`). Both places that draw a body call it: the stage (stage.ts) and the line of characters (components/studio/characters/lineup.ts).
 *
 * Not built yet: it leaves the element as it is (hidden).
 */
/* eslint-disable @typescript-eslint/no-unused-vars -- the stub takes the arguments of the real call */
import type { CreatureBody } from './body';

/** Places `el` on `frost` (world units) for a body whose middle is at (cx, cy) on the page (px) and drawn at `unit` px per world unit. */
export function placeFrost(el: HTMLElement, frost: NonNullable<CreatureBody['frost']>, unit: number, cx: number, cy: number): void {}
