/**
 * The web fonts a manifest may name (`theme.font`, `design.typography.heading|body`): the
 * `next/font/google` export the generated root layout loads, the weights for fonts that aren't
 * variable, and the generic family to fall back on.
 */
export interface FontDef {
  google: string;
  weight?: string[];
  generic: 'sans-serif' | 'serif';
}

export const FONTS = {
  // sans-serif
  inter: { google: 'Inter', generic: 'sans-serif' },
  'plus-jakarta': { google: 'Plus_Jakarta_Sans', generic: 'sans-serif' },
  manrope: { google: 'Manrope', generic: 'sans-serif' },
  'modern-sans': { google: 'Manrope', generic: 'sans-serif' },
  roboto: { google: 'Roboto', weight: ['300', '400', '500', '700'], generic: 'sans-serif' },
  geist: { google: 'Geist', generic: 'sans-serif' },
  'dm-sans': { google: 'DM_Sans', generic: 'sans-serif' },
  jost: { google: 'Jost', generic: 'sans-serif' },
  'work-sans': { google: 'Work_Sans', generic: 'sans-serif' },
  'space-grotesk': { google: 'Space_Grotesk', generic: 'sans-serif' },
  outfit: { google: 'Outfit', generic: 'sans-serif' },
  // serif
  'serif-display': { google: 'Fraunces', generic: 'serif' },
  fraunces: { google: 'Fraunces', generic: 'serif' },
  cormorant: { google: 'Cormorant_Garamond', weight: ['300', '400', '500', '600', '700'], generic: 'serif' },
  playfair: { google: 'Playfair_Display', generic: 'serif' },
  'eb-garamond': { google: 'EB_Garamond', generic: 'serif' },
  'dm-serif': { google: 'DM_Serif_Display', weight: ['400'], generic: 'serif' },
  'libre-baskerville': { google: 'Libre_Baskerville', weight: ['400', '700'], generic: 'serif' },
  bodoni: { google: 'Bodoni_Moda', generic: 'serif' },
} satisfies Record<string, FontDef>;

export type FontKey = keyof typeof FONTS;
export const FONT_KEYS = Object.keys(FONTS) as [FontKey, ...FontKey[]];
