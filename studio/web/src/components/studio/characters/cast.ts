import type { Character } from '@/lib/studio/character';

/** What can be measured of a manner, each from 1 to 6: how high it hops, how soon it turns to something, how hot it gets, how heavy it lands. */
export const METERS = ['Bounce', 'Pace', 'Heat', 'Weight'] as const;
export const METER_MAX = 6;

/** Who each character is, in words and in measures (docs/superpowers/specs/2026-11-18-studio-characters-design.md §1, §3). The measures say what manner.ts does. */
export const CAST: Record<Character, { name: string; made: string; line: string; meters: [number, number, number, number] }> = {
  gather: { name: 'Gather', made: 'Molten glass', line: 'Soft, quick and curious. It glows when something goes well.', meters: [6, 6, 5, 2] },
  bisque: { name: 'Bisque', made: 'Glazed clay', line: 'Calm, neat and a little proud. It keeps upright and likes to be looked at.', meters: [3, 4, 2, 4] },
  flare: { name: 'Flare', made: 'Living flame', line: 'Bold, warm and never still. It burns taller the harder it works, and banks down to coals when it sleeps.', meters: [4, 5, 6, 1] },
  cinder: { name: 'Cinder', made: 'A spark', line: 'Small and plain, drawn flat. It works in every browser.', meters: [2, 3, 3, 1] },
};
