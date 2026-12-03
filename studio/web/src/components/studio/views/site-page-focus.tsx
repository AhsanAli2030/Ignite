'use client';

/**
 * A website's page, expanded in place on the Build page's wall (site-stage.tsx): a press on a live card grows it into one large window over the wall (the
 * wall dims and blurs under it, the strip above stays). The window is the site's live window (site-live-window.tsx): the running site at that page, at a
 * desktop's or a phone's size, to scroll and click through, with the pages before and after it (← →), Open in a new tab, and Close (Esc, or a press on the
 * wall). It grows out of its card and goes back into it (transform and opacity only); reduced motion: a fade.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PageCardTile } from '@/components/studio/theater/page-card';
import { SiteLiveWindow } from './site-live-window';
import './site-page-focus.css';

const GROW_MS = 460, SHRINK_MS = 320;
const EASE = 'cubic-bezier(.2, .8, .2, 1)';

/** The transform that puts `to` (a box) where `from` is: what the window plays from as it grows out of its card, and to as it goes back. */
function fromBox(from: DOMRect, to: DOMRect): string {
  const sx = from.width / to.width, sy = from.height / to.height;
  return `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${sx}, ${sy})`;
}

export function SitePageFocus({ pages, id, onPick, onClose, cardOf, url, name, over, replay, reduced }: {
  /** The pages that are live, in the wall's order, and the one expanded. */
  pages: readonly PageCardTile[]; id: string;
  onPick: (id: string) => void; onClose: () => void;
  /** Its card on the wall (where it grows from and goes back to). */
  cardOf: (x: PageCardTile) => HTMLElement | null;
  url: string | null; name: string; over: 'running' | 'ready' | 'stopped' | 'failed'; replay: boolean; reduced: boolean;
}) {
  const at = Math.max(0, pages.findIndex((x) => x.id === id));
  const x = pages[at];
  const prev = at > 0 ? pages[at - 1] : null, next = at < pages.length - 1 ? pages[at + 1] : null;
  const win = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const opener = useRef<HTMLElement | null>(null);

  // it grows out of its card (the card it was opened from: moving to another page swaps the page in place)
  useLayoutEffect(() => {
    const el = win.current, card = x ? cardOf(x) : null;
    opener.current = card;
    veil.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? 180 : GROW_MS, easing: 'ease-out' });
    if (!el) return;
    if (reduced || !card) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' }); return; }
    el.animate([{ transform: fromBox(card.getBoundingClientRect(), el.getBoundingClientRect()), opacity: .6, borderRadius: '18px' }, { transform: 'none', opacity: 1, borderRadius: '18px' }], { duration: GROW_MS, easing: EASE });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);

  // it goes back into the card of the page shown now, then is gone; the keyboard's focus goes back to that card
  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    const el = win.current, card = x ? cardOf(x) : opener.current;
    const done = () => { onClose(); (card ?? opener.current)?.focus({ preventScroll: true }); };
    veil.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? 160 : SHRINK_MS, easing: 'ease-in', fill: 'forwards' });
    if (!el) return done();
    const a = reduced || !card
      ? el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' })
      : el.animate([{ transform: 'none', opacity: 1 }, { transform: fromBox(card.getBoundingClientRect(), el.getBoundingClientRect()), opacity: 0 }], { duration: SHRINK_MS, easing: 'cubic-bezier(.4, 0, .8, .4)', fill: 'forwards' });
    a.onfinish = done;
  }, [closing, x, cardOf, onClose, reduced]);

  // the keys: Esc closes, ← → go to the page before and after (not while typing in the page: its own frame has the keys then)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowLeft' && prev) { e.preventDefault(); onPick(prev.id); }
      else if (e.key === 'ArrowRight' && next) { e.preventDefault(); onPick(next.id); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, prev, next, onPick]);

  // (the keyboard's focus comes into the window as it opens: Esc and the arrows are its own)
  useEffect(() => { win.current?.focus({ preventScroll: true }); }, []);

  // the page is no longer live (a replay gone back before it): nothing to show
  useEffect(() => { if (!x) onClose(); }, [x, onClose]);
  if (!x) return null;
  return (
    <div className="s-spf" data-closing={closing || undefined}>
      <div ref={veil} className="s-spf__veil" onClick={close} aria-hidden="true" />
      <div ref={win} className="s-spf__win" role="dialog" aria-modal="false" aria-label={`${x.title}, live`} tabIndex={-1}>
        <SiteLiveWindow
          url={url} path={x.path || '/'} title={x.title} name={name} ready={pages.length} over={over} replay={replay} className="s-spf__lw"
          onPrev={prev ? () => onPick(prev.id) : undefined} onNext={next ? () => onPick(next.id) : undefined}
          nav={pages.length > 1 ? `${at + 1} of ${pages.length}` : undefined} onClose={close}
        />
      </div>
    </div>
  );
}
