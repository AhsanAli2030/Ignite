/**
 * The design seed: a direction drawn at random for each build, so no two Studio apps start from the
 * same place. It is not a template — no colours, fonts or layouts are given — only the axes a designer
 * would choose along. The Builder interprets it for this business; a look the person described in the
 * interview (brief.design, fromPerson) wins over it.
 */
import { randomInt } from 'node:crypto';

const AXES = {
  character: [
    'editorial — generous type, a magazine rhythm, strong headings and quiet chrome',
    'operations console — dense and data-first, compact rows, precise alignment',
    'soft consumer — friendly, airy cards, rounded forms, gentle depth',
    'bold blocks — big type, confident colour fields, high-contrast panels',
    'swiss minimal — a strict grid, lots of white space, colour used sparingly',
    'warm craft — organic tones, serif accents, a handmade warmth',
    'dark technical — dark-first surfaces, luminous accents, monospace details',
    'playful — saturated colour and lively shapes, still tidy and readable',
    'quiet luxury — fine lines, refined serif type, restraint everywhere',
    'civic and trustworthy — clear, sturdy, accessible, plain-spoken',
  ],
  navigation: [
    'a console with a grouped side menu for staff, and a top header for everyone else',
    'a top header written as your own chrome view (FORMAT §4.1 "Chrome"), with section links in it',
    'a storefront-style header with a category bar for public pages, a console for staff',
    'a top header with a second row of section tabs (your own chrome view)',
  ],
  colour: [
    'monochrome with one vivid accent',
    'duotone — two strong hues that carry the brand',
    'earthy naturals — clay, moss, sand, stone',
    'high-contrast black and white with a single neon signal colour',
    'soft pastels on a light canvas',
    'jewel tones on a dark canvas',
    'warm neutrals with one deep, saturated accent',
    'cool slate with a bright signal colour',
  ],
  type: [
    'a display serif for headings with a clean sans for text',
    'one geometric sans throughout, with confident weight contrast',
    'a grotesk for text with monospace details for numbers and labels',
    'a condensed display face for headings with a neutral text face',
    'a humanist sans throughout, warm and very readable',
    'a rounded sans throughout',
    'a slab serif for headings with a plain sans for text',
  ],
  shape: ['square corners and hairline borders', 'softly rounded corners', 'pill-shaped controls with rounded cards'],
  density: ['compact', 'comfortable', 'spacious'],
  signIn: [
    'split screen: a bold brand panel (colour, pattern or very large type — no stock photo) beside the form',
    'a full-bleed photograph of the business with the form on a floating card',
    'a centred card on a background pattern or gradient drawn with CSS',
    'typographic: one large statement headline, the form beneath it, no image',
    'a collage of the business’s own icons and shapes on one side, the form on the other',
    'minimal single column: the logo, one line about the business, the form — nothing else',
  ],
} as const;

export type DesignSeed = { [K in keyof typeof AXES]: string };

export function drawDesignSeed(): DesignSeed {
  return Object.fromEntries(Object.entries(AXES).map(([k, xs]) => [k, xs[randomInt(xs.length)]])) as DesignSeed;
}

/** One line for the Build page ("Editorial · duotone · display serif …"). */
export function seedSummary(s: DesignSeed): string {
  const short = (x: string) => x.split(/ — |: |, /)[0];
  return [short(s.character), short(s.colour), short(s.type), short(s.shape), `${short(s.signIn)} sign-in`].join(' · ');
}

/** The direction as the Builder reads it, inside the build prompt. */
export function seedPrompt(s: DesignSeed, fromPerson: boolean, direction: string): string {
  const lead = fromPerson && direction.trim()
    ? `The person described the look they want: "${direction.trim()}". That comes first. Use the seed below only where they left things open.`
    : 'Nobody described a look: design one yourself, from this business and the seed below.';
  return [
    '## Design direction (drawn for this build)',
    lead,
    `- Character: ${s.character}`,
    `- Navigation: ${s.navigation}`,
    `- Colour strategy: ${s.colour}`,
    `- Type: ${s.type}`,
    `- Shape: ${s.shape}; density: ${s.density}`,
    `- Sign-in page: ${s.signIn}`,
    'Interpret it for this business: choose the actual colours, fonts, spacing and imagery yourself. Do not reuse a palette, font pair or layout from any example in the reference — this app must not look like any other app Studio has made.',
  ].join('\n');
}
