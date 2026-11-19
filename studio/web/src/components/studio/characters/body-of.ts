/**
 * A character's body in its own manner, as the creature takes one (`live({ creature })`, `creature()`): a function that makes it. In a file of
 * its own because the bodies bring three.js with them: whoever needs this loads it when the creature is loaded, not before.
 */
import type { BodyFactory, CreatureName } from '@/creature/body';
import { BODIES } from '@/creature/bodies';
import { HEAT } from '@/lib/studio/heat';
import { PALETTE_OF } from '@/lib/studio/palette';
import { MANNERS, withManner } from './manner';

/** Every body is made here, in its character's heat (its palette's canvas colours), so the lineup and the live creature glow alike. */
export const bodyOf = (name: CreatureName): BodyFactory => () => {
  const heat = HEAT[PALETTE_OF[name]];
  return name === 'gather' ? BODIES.gather(heat) : withManner(BODIES[name](heat), MANNERS[name]);
};
