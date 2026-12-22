/**
 * The bodies drawn in code, by name: Bisque (fired clay, dipped in glaze, `bisque.ts`), Gather (molten glass, `gather.ts`) and Flare (living flame, `flare.ts`). Each is a
 * `CreatureBody` made with `floatingBody`.
 */
import type { BodyFrame, CreatureBody, CreatureName, Heat } from './body';
import { bisque } from './bisque';
import { flare } from './flare';
import { gather } from './gather';

export const BODIES: Record<CreatureName, (heat?: Heat) => CreatureBody> = { bisque, gather, flare };
export type { BodyFrame };
