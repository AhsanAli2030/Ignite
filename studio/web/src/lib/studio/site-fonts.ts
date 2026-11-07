'use client';

/** A website's typefaces, loaded from Google Fonts for Studio's own specimens (the site itself uses next/font). */
import { useEffect } from 'react';
import { familyOf } from 'studio-shared';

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
