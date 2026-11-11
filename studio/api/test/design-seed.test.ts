import { describe, expect, test } from 'bun:test';
import { lookIssues } from '../../builder/src/distinct';
import { seedPrompt } from '../../builder/src/design-seed';

/**
 * The look agent's seed: a direction drawn for each app. The real run drew "dark technical", "duotone" and "cobalt / ultramarine" for a
 * brief that said "cream and wheat tones", and the look agent followed the seed. When the person described the look, their words lead on the
 * look itself: the prompt does not offer the draw's character, colours, hue, type or shape beside them.
 */
const seed = {
  character: 'dark technical — dark-first surfaces, luminous accents, monospace details',
  colour: 'duotone — two strong hues that carry the brand',
  hue: 'cobalt / ultramarine — never the default UI blue',
  type: 'a rounded sans throughout',
  shape: 'softly rounded corners',
  density: 'comfortable',
  navigation: 'a top header written as your own chrome view, with section links in it',
  signIn: 'a full-bleed photograph of the business with the form on a floating card',
  header: 'Slim top + phone tab bar: a slim bar with only the brand and account control',
  account: 'a rounded-square face with initials and the role beside it on desktop, side sheet',
  footer: 'an inverted slab in the dark palette or brand colour, tall, two columns',
  home: 'a short heading, then a horizontally scrolling rail of real records at once; no hero block',
  rhythm: 'whitespace only, very large gaps',
};
const WORDS = 'Warm and cosy, like a flour-dusted bakery: cream and wheat tones';
const LOOK_AXES = ['character', 'colour', 'hue', 'type', 'shape'] as const;
const STRUCTURE = ['navigation', 'signIn', 'header', 'account', 'footer', 'home', 'rhythm'] as const;

describe('seedPrompt', () => {
  test('a described look: their words lead, and the draw’s character, colour, hue, type and shape are not offered against them', () => {
    const text = seedPrompt(seed, true, WORDS);
    expect(text).toContain(`"${WORDS}"`);
    expect(text).toContain('Their words lead on the look itself');
    expect(text).toContain('design.palette');
    for (const k of LOOK_AXES) expect(text).not.toContain(seed[k]);
    expect(text).not.toContain('density: comfortable');
    for (const k of ['Character', 'Colour strategy', 'Signal hue family', 'Type:', 'Shape:']) expect(text).not.toContain(k);
    expect(text).not.toContain('choose the actual colours, fonts');
  });

  test('a described look still gets the structure the draw gave, for what they left open', () => {
    const text = seedPrompt(seed, true, WORDS);
    for (const k of STRUCTURE) expect(text).toContain(seed[k]);
  });

  test('no described look: the seed stays as it was, every axis, and the agent chooses the colours itself', () => {
    for (const text of [seedPrompt(seed, false, ''), seedPrompt(seed, false, WORDS), seedPrompt(seed, true, '  ')]) {
      expect(text).toContain('Nobody described a look');
      for (const k of [...LOOK_AXES, ...STRUCTURE]) expect(text).toContain(seed[k]);
      expect(text).toContain('Shape: softly rounded corners; density: comfortable');
      expect(text).toContain('choose the actual colours, fonts');
      expect(text).not.toContain('Their words lead');
    }
  });
});

/**
 * The checker holds a look to the hue the draw gave (L4). The look agent is no longer offered that hue when the person described the look, so
 * the spec stage passes the checker the structure ids without it: a wheat accent is not sent back for being outside "cobalt".
 */
describe('the hue the checker holds a look to', () => {
  const wheat = { theme: {}, brand: {}, design: { colors: { primary: '#8A5A2B', background: '#FFF8E7', accent: '#D9B26F' }, styles: {}, elements: {} } };
  const none = '/nonexistent-studio-root';
  const l4 = (ids: Record<string, string>) => lookIssues(none, 'doughdone', wheat, { ids }).filter((i) => i.rule === 'L4');

  test('a drawn hue family sends a wheat look back; with no hue drawn, nothing does', () => {
    expect(l4({ hue: 'blue' })).toHaveLength(1);
    expect(l4({ account: 'rounded-sheet' })).toEqual([]);
  });
});
