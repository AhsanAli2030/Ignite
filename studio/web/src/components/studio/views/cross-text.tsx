'use client';

/**
 * Words that change in place crossfade (the Build head's caption, build-header.tsx; the website's design title, site-stage.tsx): the new words fade in
 * where they stand, the old ones fade out over them where they stood (out of the flow, at their own place: the layout is the new words' at once, and the
 * element itself is never remounted, so its own entrance is played once). `k` says when the words are new (by default
 * the words themselves): a change that keeps it, a count going up in the same sentence, is written in place, with nothing played. Opacity only, so it is
 * the same under reduced motion. Drawn by build-view.css (`.s-xt`).
 */
import { createElement, useEffect, useState, type CSSProperties } from 'react';
import { cn } from '@/lib/utils';

/** How long the old words take to go, and the new ones to come after them (ms; build-view.css). */
const OUT_MS = 370;

export function CrossText({ text, k = text, className, style, as = 'span' }: { text: string; k?: string; className?: string; style?: CSSProperties; as?: 'span' | 'h2' | 'p' }) {
  const [cur, setCur] = useState({ k, text });
  const [out, setOut] = useState<{ k: string; text: string } | null>(null);
  if (cur.k !== k) { setOut(cur); setCur({ k, text }); }
  else if (cur.text !== text) setCur({ k, text });
  useEffect(() => {
    if (!out) return;
    const t = window.setTimeout(() => setOut(null), OUT_MS + 40);
    return () => clearTimeout(t);
  }, [out]);
  // (the first words come in as the element they are in does: only a change crossfades)
  return createElement(as, { className: cn('s-xt', className), style },
    out && <span key={`out:${out.k}`} className="s-xt__out" aria-hidden="true">{out.text}</span>,
    <span key={`in:${k}`} className="s-xt__in" data-fresh={out ? '' : undefined}>{text}</span>,
  );
}
