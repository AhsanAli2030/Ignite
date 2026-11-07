/** A website's typefaces by catalog key, as the family names CSS and Google know them. */
const FAMILY: Record<string, string> = {
  fraunces: 'Fraunces', manrope: 'Manrope', bricolage: 'Bricolage Grotesque', figtree: 'Figtree', cormorant: 'Cormorant Garamond', jost: 'Jost',
  newsreader: 'Newsreader', inter: 'Inter', playfair: 'Playfair Display', syne: 'Syne', gloock: 'Gloock', geist: 'Geist', lora: 'Lora',
  literata: 'Literata', sora: 'Sora', outfit: 'Outfit', archivo: 'Archivo', urbanist: 'Urbanist', epilogue: 'Epilogue', bodoni: 'Bodoni Moda', prata: 'Prata', marcellus: 'Marcellus',
};

/** A catalog key ("bricolage") as the family name CSS and Google know ("Bricolage Grotesque"). */
export const familyOf = (key: string) => FAMILY[key] ?? key.replace(/(^|[-_])(.)/g, (_, s: string, c: string) => `${s ? ' ' : ''}${c.toUpperCase()}`);
