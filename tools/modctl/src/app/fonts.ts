/**
 * The web fonts a manifest may name (`theme.font`, `design.typography.heading|body`): the
 * `next/font/google` export the generated root layout loads, the weights for fonts that aren't
 * variable, and the generic family to fall back on.
 */
export interface FontDef {
  google: string;
  weight?: string[];
  generic: 'sans-serif' | 'serif' | 'monospace' | 'cursive';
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
  archivo: { google: 'Archivo', generic: 'sans-serif' },
  sora: { google: 'Sora', generic: 'sans-serif' },
  figtree: { google: 'Figtree', generic: 'sans-serif' },
  rubik: { google: 'Rubik', generic: 'sans-serif' },
  lexend: { google: 'Lexend', generic: 'sans-serif' },
  urbanist: { google: 'Urbanist', generic: 'sans-serif' },
  epilogue: { google: 'Epilogue', generic: 'sans-serif' },
  'public-sans': { google: 'Public_Sans', generic: 'sans-serif' },
  'albert-sans': { google: 'Albert_Sans', generic: 'sans-serif' },
  'hanken-grotesk': { google: 'Hanken_Grotesk', generic: 'sans-serif' },
  'schibsted-grotesk': { google: 'Schibsted_Grotesk', generic: 'sans-serif' },
  onest: { google: 'Onest', generic: 'sans-serif' },
  'instrument-sans': { google: 'Instrument_Sans', generic: 'sans-serif' },
  'red-hat-display': { google: 'Red_Hat_Display', generic: 'sans-serif' },
  'inter-tight': { google: 'Inter_Tight', generic: 'sans-serif' },
  chivo: { google: 'Chivo', generic: 'sans-serif' },
  'familjen-grotesk': { google: 'Familjen_Grotesk', generic: 'sans-serif' },
  'darker-grotesque': { google: 'Darker_Grotesque', generic: 'sans-serif' },
  mulish: { google: 'Mulish', generic: 'sans-serif' },
  karla: { google: 'Karla', generic: 'sans-serif' },
  raleway: { google: 'Raleway', generic: 'sans-serif' },
  montserrat: { google: 'Montserrat', generic: 'sans-serif' },
  'josefin-sans': { google: 'Josefin_Sans', generic: 'sans-serif' },
  poppins: { google: 'Poppins', weight: ['400', '500', '600', '700'], generic: 'sans-serif' },
  'ibm-plex-sans': { google: 'IBM_Plex_Sans', weight: ['400', '500', '600', '700'], generic: 'sans-serif' },
  'tenor-sans': { google: 'Tenor_Sans', weight: ['400'], generic: 'sans-serif' },
  // rounded
  fredoka: { google: 'Fredoka', generic: 'sans-serif' },
  nunito: { google: 'Nunito', generic: 'sans-serif' },
  baloo: { google: 'Baloo_2', generic: 'sans-serif' },
  quicksand: { google: 'Quicksand', generic: 'sans-serif' },
  comfortaa: { google: 'Comfortaa', generic: 'sans-serif' },
  // display
  syne: { google: 'Syne', generic: 'sans-serif' },
  unbounded: { google: 'Unbounded', generic: 'sans-serif' },
  bricolage: { google: 'Bricolage_Grotesque', generic: 'sans-serif' },
  righteous: { google: 'Righteous', weight: ['400'], generic: 'sans-serif' },
  'league-spartan': { google: 'League_Spartan', generic: 'sans-serif' },
  'archivo-black': { google: 'Archivo_Black', weight: ['400'], generic: 'sans-serif' },
  // condensed display
  anton: { google: 'Anton', weight: ['400'], generic: 'sans-serif' },
  bebas: { google: 'Bebas_Neue', weight: ['400'], generic: 'sans-serif' },
  oswald: { google: 'Oswald', generic: 'sans-serif' },
  'barlow-condensed': { google: 'Barlow_Condensed', weight: ['400', '500', '600', '700', '800'], generic: 'sans-serif' },
  'fjalla-one': { google: 'Fjalla_One', weight: ['400'], generic: 'sans-serif' },
  // serif
  'serif-display': { google: 'Fraunces', generic: 'serif' },
  fraunces: { google: 'Fraunces', generic: 'serif' },
  cormorant: { google: 'Cormorant_Garamond', weight: ['300', '400', '500', '600', '700'], generic: 'serif' },
  playfair: { google: 'Playfair_Display', generic: 'serif' },
  'eb-garamond': { google: 'EB_Garamond', generic: 'serif' },
  'dm-serif': { google: 'DM_Serif_Display', weight: ['400'], generic: 'serif' },
  'libre-baskerville': { google: 'Libre_Baskerville', weight: ['400', '700'], generic: 'serif' },
  bodoni: { google: 'Bodoni_Moda', generic: 'serif' },
  'instrument-serif': { google: 'Instrument_Serif', weight: ['400'], generic: 'serif' },
  'young-serif': { google: 'Young_Serif', weight: ['400'], generic: 'serif' },
  gloock: { google: 'Gloock', weight: ['400'], generic: 'serif' },
  shrikhand: { google: 'Shrikhand', weight: ['400'], generic: 'serif' },
  lora: { google: 'Lora', generic: 'serif' },
  newsreader: { google: 'Newsreader', generic: 'serif' },
  literata: { google: 'Literata', generic: 'serif' },
  'source-serif': { google: 'Source_Serif_4', generic: 'serif' },
  'crimson-pro': { google: 'Crimson_Pro', generic: 'serif' },
  bitter: { google: 'Bitter', generic: 'serif' },
  'roboto-slab': { google: 'Roboto_Slab', generic: 'serif' },
  'zilla-slab': { google: 'Zilla_Slab', weight: ['400', '500', '600', '700'], generic: 'serif' },
  'ibm-plex-serif': { google: 'IBM_Plex_Serif', weight: ['400', '500', '600', '700'], generic: 'serif' },
  cinzel: { google: 'Cinzel', generic: 'serif' },
  marcellus: { google: 'Marcellus', weight: ['400'], generic: 'serif' },
  prata: { google: 'Prata', weight: ['400'], generic: 'serif' },
  'abril-fatface': { google: 'Abril_Fatface', weight: ['400'], generic: 'serif' },
  'alfa-slab': { google: 'Alfa_Slab_One', weight: ['400'], generic: 'serif' },
  // monospace
  'jetbrains-mono': { google: 'JetBrains_Mono', generic: 'monospace' },
  'ibm-plex-mono': { google: 'IBM_Plex_Mono', weight: ['400', '500', '600', '700'], generic: 'monospace' },
  'space-mono': { google: 'Space_Mono', weight: ['400', '700'], generic: 'monospace' },
  'dm-mono': { google: 'DM_Mono', weight: ['300', '400', '500'], generic: 'monospace' },
  'fira-code': { google: 'Fira_Code', generic: 'monospace' },
  'martian-mono': { google: 'Martian_Mono', generic: 'monospace' },
  // script
  caveat: { google: 'Caveat', generic: 'cursive' },
  pacifico: { google: 'Pacifico', weight: ['400'], generic: 'cursive' },
  'dancing-script': { google: 'Dancing_Script', generic: 'cursive' },
} satisfies Record<string, FontDef>;

export type FontKey = keyof typeof FONTS;
export const FONT_KEYS = Object.keys(FONTS) as [FontKey, ...FontKey[]];
