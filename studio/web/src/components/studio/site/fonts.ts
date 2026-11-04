'use client';

/** A website's typefaces, loaded from Google Fonts for Studio's own specimens (the site itself uses next/font). */
import { useEffect } from 'react';

const FAMILY: Record<string, string> = {
  fraunces: 'Fraunces', manrope: 'Manrope', bricolage: 'Bricolage Grotesque', figtree: 'Figtree', cormorant: 'Cormorant Garamond', jost: 'Jost',
  newsreader: 'Newsreader', inter: 'Inter', playfair: 'Playfair Display', syne: 'Syne', gloock: 'Gloock', geist: 'Geist', lora: 'Lora',
  literata: 'Literata', sora: 'Sora', outfit: 'Outfit', archivo: 'Archivo', urbanist: 'Urbanist', epilogue: 'Epilogue', bodoni: 'Bodoni Moda', prata: 'Prata', marcellus: 'Marcellus',
};

/** A catalog key ("bricolage") as the family name CSS and Google know ("Bricolage Grotesque"). */
export const familyOf = (key: string) => FAMILY[key] ?? key.replace(/(^|[-_])(.)/g, (_, s: string, c: string) => `${s ? ' ' : ''}${c.toUpperCase()}`);

export function useSiteFonts(keys: (string | undefined | null)[]) {
  const families = [...new Set(keys.filter(Boolean) as string[])].map(familyOf);
  const href = families.length ? `https://fonts.googleapis.com/css2?${families.map((f) => `family=${encodeURIComponent(f)}:wght@400;500;600;700`).join('&')}&display=swap` : '';
  useEffect(() => {
    if (!href || document.querySelector(`link[data-site-fonts="${href}"]`)) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = href; l.dataset.siteFonts = href;
    document.head.appendChild(l);
  }, [href]);
}
