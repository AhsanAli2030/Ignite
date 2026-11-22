/**
 * The bodies drawn in code, by name: Bisque (fired clay, dipped in glaze, `bisque.ts`) and Gather (molten glass, `gather.ts`). Each is a
 * `CreatureBody` made with `floatingBody`.
 */
import type { BodyFrame, CreatureBody, CreatureName, Heat } from './body';
import { bisque } from './bisque';
import { gather } from './gather';

export const BODIES: Record<CreatureName, (heat?: Heat) => CreatureBody> = { bisque, gather };
export type { BodyFrame };
