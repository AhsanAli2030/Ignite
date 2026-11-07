'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type FocusEvent } from 'react';

/**
 * How Kiln's popover (VersionsPopover; `.k-versions-anchor` with its trigger and panel) opens and closes. Opened with the pointer it
 * grows from the trigger; from the keyboard it opens at once on its first button. Esc closes and gives focus back, tabbing out or a
 * click outside (or in the preview's iframe) closes. `onClosed` hears every way it closes (the trigger, Esc, a click outside, tabbing out), as the latest closure.
 */
export function useAnchored(onClosed?: () => void) {
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const [origin, setOrigin] = useState('12px 0');
  const anchor = useRef<HTMLDivElement>(null);
  const trig = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const show = (kbd: boolean) => {
    const t = trig.current, p = panel.current;
    if (t && p) setOrigin(`${Math.max(12, t.offsetLeft + t.offsetWidth / 2 - p.offsetLeft)}px 0`);
    setInstant(kbd);
    setOpen(true);
  };
  const heard = useRef(onClosed);
  useLayoutEffect(() => { heard.current = onClosed; });
  const close = (kbd: boolean, back = kbd) => {
    setInstant(kbd);
    setOpen(false);
    if (back) trig.current?.focus();
    heard.current?.();
  };

  useEffect(() => {
    if (!open) return;
    // from the keyboard, focus goes to the panel's first button: when it has none yet (a list still loading), to the first that comes,
    // unless the person has gone somewhere else meanwhile
    let watch: MutationObserver | undefined;
    if (instant && panel.current) {
      const p = panel.current;
      const focusFirst = () => {
        const at = document.activeElement;
        if (p.contains(at) || (at && at !== trig.current && at !== document.body)) return true;
        const first = p.querySelector('button');
        first?.focus({ preventScroll: true });
        return !!first;
      };
      if (!focusFirst()) { watch = new MutationObserver(() => { if (focusFirst()) watch?.disconnect(); }); watch.observe(p, { childList: true, subtree: true }); }
    }
    const away = (e: PointerEvent) => { if (!anchor.current?.contains(e.target as Node)) close(false, false); };
    // a click inside an iframe (the preview under the bar) never reaches this document: the window loses focus to the frame instead
    const intoFrame = () => setTimeout(() => { if (document.activeElement instanceof HTMLIFrameElement) close(false, false); });
    document.addEventListener('pointerdown', away);
    window.addEventListener('blur', intoFrame);
    return () => { watch?.disconnect(); document.removeEventListener('pointerdown', away); window.removeEventListener('blur', intoFrame); };
  }, [open, instant]);

  return {
    open, close, anchor, trig, panel,
    /** The trigger's click: a keyboard click (`detail` 0) opens with no motion. */
    toggle: (e: { detail: number }) => (open ? close(e.detail === 0) : show(e.detail === 0)),
    /** Spread on the anchor. */
    anchorProps: {
      onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); close(true); } },
      onBlur: (e: FocusEvent) => { if (open && e.relatedTarget && !anchor.current?.contains(e.relatedTarget as Node)) close(true, false); },
    },
    /** Spread on the panel. */
    panelProps: { 'data-open': open ? '' : undefined, 'data-instant': instant ? '' : undefined, style: { '--k-origin': origin } as CSSProperties },
  };
}
