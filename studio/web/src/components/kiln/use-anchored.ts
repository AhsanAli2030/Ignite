'use client';

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type FocusEvent } from 'react';

/**
 * How Kiln's popover (VersionsPopover; `.k-versions-anchor` with its trigger and panel) opens and closes. Opened with the pointer it
 * grows from the trigger; from the keyboard it opens at once on its first button. Esc closes and gives focus back, tabbing out or a
 * click outside closes.
 */
export function useAnchored() {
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
  const close = (kbd: boolean, back = kbd) => {
    setInstant(kbd);
    setOpen(false);
    if (back) trig.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    if (instant) panel.current?.querySelector('button')?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => { if (!anchor.current?.contains(e.target as Node)) { setInstant(false); setOpen(false); } };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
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
