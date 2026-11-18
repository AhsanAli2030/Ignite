/**
 * A character's body in its own manner, as the creature takes one (`live({ creature })`, `creature()`): a function that makes it. In a file of
 * its own because the bodies bring three.js with them: whoever needs this loads it when the creature is loaded, not before.
 */
import type { BodyFactory, CreatureName } from '@/creature/body';
import { BODIES } from '@/creature/bodies';
import { MANNERS, withManner } from './manner';

export const bodyOf = (name: CreatureName): BodyFactory => () => (name === 'gather' ? BODIES.gather() : withManner(BODIES[name](), MANNERS[name]));
