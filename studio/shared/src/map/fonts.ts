/** A website's typefaces by catalog key, as the family names CSS and Google know them. */
const FAMILY: Record<string, string> = {
  fraunces: 'Fraunces', manrope: 'Manrope', bricolage: 'Bricolage Grotesque', figtree: 'Figtree', cormorant: 'Cormorant Garamond', jost: 'Jost',
  newsreader: 'Newsreader', inter: 'Inter', playfair: 'Playfair Display', syne: 'Syne', gloock: 'Gloock', geist: 'Geist', lora: 'Lora',
  literata: 'Literata', sora: 'Sora', outfit: 'Outfit', archivo: 'Archivo', urbanist: 'Urbanist', epilogue: 'Epilogue', bodoni: 'Bodoni Moda', prata: 'Prata', marcellus: 'Marcellus',
  // the catalog keys (tools/modctl/src/app/fonts.ts) whose family is not their words title-cased: an acronym, a number, a longer name. Title-casing gave
  // "Eb Garamond" and "Dm Sans", which no stylesheet names, so the film fell back to Studio's face (2026-11-27)
  'plus-jakarta': 'Plus Jakarta Sans', 'modern-sans': 'Manrope', 'dm-sans': 'DM Sans', 'ibm-plex-sans': 'IBM Plex Sans', baloo: 'Baloo 2', bebas: 'Bebas Neue',
  'serif-display': 'Fraunces', 'eb-garamond': 'EB Garamond', 'dm-serif': 'DM Serif Display', 'source-serif': 'Source Serif 4', 'ibm-plex-serif': 'IBM Plex Serif',
  'alfa-slab': 'Alfa Slab One', 'jetbrains-mono': 'JetBrains Mono', 'ibm-plex-mono': 'IBM Plex Mono', 'dm-mono': 'DM Mono',
};

/** A catalog key ("bricolage") as the family name CSS and Google know ("Bricolage Grotesque"). */
export const familyOf = (key: string) => FAMILY[key] ?? key.replace(/(^|[-_])(.)/g, (_, s: string, c: string) => `${s ? ' ' : ''}${c.toUpperCase()}`);
