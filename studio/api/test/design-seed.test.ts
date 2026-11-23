import { describe, expect, test } from 'bun:test';
import { lookIssues } from '../../builder/src/distinct';
import { displaced, drawSeed, historyWithLook, personOf, seedPrompt } from '../../builder/src/design-seed';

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

const none = { words: '', colours: false, fonts: false };
const MOOD = 'Warm and cosy, like a flour-dusted bakery';
const HEADER = 'A slim header with just the logo and a sign-in button, and a footer with the opening hours';
const ids = (text: string, keys: readonly string[]) => keys.filter((k) => text.includes(seed[k as keyof typeof seed]));

describe('what the person gave', () => {
  test('personOf: words count only for a described look; colours and fonts come from the palette and the typefaces', () => {
    const design = { direction: WORDS, fromPerson: true, palette: { canvas: '', ink: '  ', accent: '' }, typeface: { heading: '', body: '' } };
    expect(personOf(design)).toEqual({ words: WORDS, colours: false, fonts: false });
    expect(personOf({ ...design, fromPerson: false }).words).toBe('');
    expect(personOf({ ...design, direction: '  ' }).words).toBe('');
    expect(personOf({ ...design, palette: { canvas: '', ink: '', accent: '#C2410C' } }).colours).toBe(true);
    expect(personOf({ ...design, typeface: { heading: '', body: 'Inter' } }).fonts).toBe(true);
    expect(personOf(undefined)).toEqual(none);
  });
});

describe('seedPrompt', () => {
  test('named colours: the draw’s colour strategy and hue are not offered, the rest of the seed is', () => {
    const text = seedPrompt(seed, { words: WORDS, colours: true, fonts: false });
    expect(text).toContain(`"${WORDS}"`);
    expect(text).toContain('Their words lead on the look itself');
    expect(text).toContain('design.palette');
    expect(ids(text, ['colour', 'hue'])).toEqual([]);
    expect(ids(text, ['character', 'type', 'shape', ...STRUCTURE])).toEqual(['character', 'type', 'shape', ...STRUCTURE]);
    expect(text).toContain('(feel and structure only: the colours are the person’s)');
    expect(text).toContain('choose fonts, spacing, arrangement and imagery yourself');
    expect(text).not.toContain('the actual colours');
  });

  test('named fonts: the draw’s type is not offered, its colour, hue, character and shape are', () => {
    const text = seedPrompt(seed, { words: '', colours: false, fonts: true });
    expect(text).toContain('design.typeface');
    expect(ids(text, ['type'])).toEqual([]);
    expect(ids(text, ['character', 'colour', 'hue', 'shape', ...STRUCTURE])).toEqual(['character', 'colour', 'hue', 'shape', ...STRUCTURE]);
    expect(text).toContain('choose the actual colours, spacing, arrangement and imagery yourself');
    expect(text).not.toContain('(feel and structure only');
  });

  test('named colours and fonts: only the structure, character and shape stay', () => {
    const text = seedPrompt(seed, { words: WORDS, colours: true, fonts: true });
    expect(ids(text, ['colour', 'hue', 'type'])).toEqual([]);
    expect(ids(text, ['character', 'shape', ...STRUCTURE])).toEqual(['character', 'shape', ...STRUCTURE]);
  });

  test.each([['a mood alone', MOOD], ['a remark about the header and footer alone', HEADER]])('%s: the whole seed stays, and their words lead where they speak', (_, words) => {
    const text = seedPrompt(seed, { words, colours: false, fonts: false });
    expect(text).toContain(`"${words}"`);
    expect(text).toContain('Their words lead on the look itself wherever they speak');
    expect(text).toContain('the seed below fills only what they left open');
    for (const k of [...LOOK_AXES, ...STRUCTURE]) expect(text).toContain(seed[k]);
    expect(text).toContain('Shape: softly rounded corners; density: comfortable');
    expect(text).toContain('choose the actual colours, fonts, spacing, arrangement and imagery yourself');
    expect(text).not.toContain('They named');
    expect(text).not.toContain('Nobody described a look');
  });

  test('nothing given: the seed stays as it was, every axis, and the agent chooses the colours itself', () => {
    const text = seedPrompt(seed, none);
    expect(text).toContain('Nobody described a look');
    for (const k of [...LOOK_AXES, ...STRUCTURE]) expect(text).toContain(seed[k]);
    expect(text).toContain('Shape: softly rounded corners; density: comfortable');
    expect(text).toContain('choose the actual colours, fonts, spacing, arrangement and imagery yourself');
    expect(text).toContain('Never reuse a palette, font pair, frame, header');
    expect(text).not.toContain('Their words lead');
  });

  test('displaced: colour and hue for named colours, type for named fonts, nothing for words alone', () => {
    expect(displaced({ words: WORDS, colours: false, fonts: false })).toEqual([]);
    expect(displaced({ words: '', colours: true, fonts: false })).toEqual(['colour', 'hue']);
    expect(displaced({ words: '', colours: false, fonts: true })).toEqual(['type']);
    expect(displaced({ words: '', colours: true, fonts: true })).toEqual(['colour', 'hue', 'type']);
  });
});

/**
 * The checker holds a look to the hue the draw gave (L4). The look agent is offered that hue unless the person named colours, so the checker
 * holds the look to it unless they did: a wheat accent they named is not sent back for being outside "cobalt", and a look for a brief that
 * only had a mood is.
 */
describe('the hue the checker holds a look to', () => {
  const wheat = { theme: {}, brand: {}, design: { colors: { primary: '#8A5A2B', background: '#FFF8E7', accent: '#D9B26F' }, styles: {}, elements: {} } };
  const root = '/nonexistent-studio-root';
  const l4 = (ids: Record<string, string>, person = { colours: false, fonts: false }) => lookIssues(root, 'doughdone', wheat, { ids, person }).filter((i) => i.rule === 'L4');

  test('a drawn hue family sends a wheat look back; with no hue drawn, nothing does', () => {
    expect(l4({ hue: 'blue' })).toHaveLength(1);
    expect(l4({ account: 'rounded-sheet' })).toEqual([]);
  });

  test('the same drawn hue does not, once the person named colours', () => {
    expect(l4({ hue: 'blue' }, { colours: true, fonts: false })).toEqual([]);
    expect(l4({ hue: 'blue' }, personOf({ direction: MOOD, fromPerson: true, palette: { accent: '#D9B26F' } }))).toEqual([]);
    expect(l4({ hue: 'blue' }, personOf({ direction: MOOD, fromPerson: true }))).toHaveLength(1);   // a mood alone names no colour
  });
});

describe('another look before Approve', () => {
  /** A repeatable stream of "random" numbers (a small linear congruential generator). */
  const stream = (seed: number) => { let x = seed; return (n: number) => { x = (x * 1664525 + 1013904223) % 4294967296; return x % n; }; };

  test('a draw away from the look the Brief has repeats neither its character, its colour nor its hue', () => {
    for (let i = 1; i <= 100; i++) {
      const rand = stream(i);
      const had = drawSeed([], {}, {}, rand).ids;
      const now = drawSeed(historyWithLook([], 'harbour', had), {}, {}, rand).ids;
      for (const axis of ['character', 'colour', 'hue'] as const) expect(now[axis], `${axis} in draw ${i}`).not.toBe(had[axis]);
    }
  });

  test('the look the Brief has is the newest draw, and the app\'s own earlier entry is not counted beside it', () => {
    const h = historyWithLook([{ slug: 'harbour', drawnAt: 1, ids: { hue: 'teal' } }, { slug: 'other', drawnAt: 2, ids: { hue: 'red' } }], 'harbour', { hue: 'blue' });
    expect(h.map((x) => [x.slug, x.ids.hue])).toEqual([['harbour', 'blue'], ['other', 'red']]);
  });
});
