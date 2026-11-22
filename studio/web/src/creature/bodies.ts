/**
 * The bodies drawn in code, by name: Bisque (fired clay, dipped in glaze, `bisque.ts`) and Gather (molten glass, `gather.ts`). Each is a
 * `CreatureBody` made with `floatingBody`.
 */
import * as THREE from 'three';
import type { BodyFrame, CreatureBody, CreatureName, Heat } from './body';
import { bisque } from './bisque';
import { gather } from './gather';

/** The body's meshes go in `inner`, shifted so the middle of the body's height is the origin it squashes and turns about. */
export const centred = (dy: number) => { const body = new THREE.Group(), inner = new THREE.Group(); inner.position.y = -dy; body.add(inner); return { body, inner }; };

export const BODIES: Record<CreatureName, (heat?: Heat) => CreatureBody> = { bisque, gather };
export type { BodyFrame };
