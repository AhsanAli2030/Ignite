'use client';

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';

/**
 * How SpecDoc's own list (`k-specdoc__pick`: a button and a `k-specdoc__menu` listbox) behaves: Enter or Space on the button opens it
 * on the chosen option, Up, Down, Home and End move, Enter picks, Esc closes and gives focus back, a click or Tab elsewhere closes. A
 * list opened or closed from the keyboard shows no motion (`data-instant`); with the pointer it grows from its corner. `scope` is the
 * class on the wrapper, for the click outside.
 */
export function useListbox(scope: string) {
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const options = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];

  const close = (kbd: boolean, back = true) => {
    setInstant(kbd);
    setOpen(false);
    if (back) btn.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    (menu.current?.querySelector<HTMLElement>('[aria-selected="true"]') ?? options()[0])?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => { if (!(e.target as Element).closest?.(`.${scope}`)) { setInstant(false); setOpen(false); } };   // the pointer closes it with its motion
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open, scope]);

  return {
    open, instant, btn, menu, close,
    /** The button's click: a keyboard click (`detail` 0) opens with no motion. */
    toggle: (e: { detail: number }) => { setInstant(e.detail === 0); setOpen((o) => !o); },
    /** For the wrapper. */
    wrapper: {
      onKeyDown: (e: KeyboardEvent) => {
        if (!open) return;
        const all = options(), i = all.indexOf(document.activeElement as HTMLElement);
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); all[Math.min(i + 1, all.length - 1)]?.focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); all[Math.max(i - 1, 0)]?.focus(); }
        else if (e.key === 'Home') { e.preventDefault(); all[0]?.focus(); }
        else if (e.key === 'End') { e.preventDefault(); all.at(-1)?.focus(); }
      },
      onBlur: (e: FocusEvent) => { if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) close(true, false); },
    },
    /** For the menu. */
    menuProps: { 'data-open': open ? '' : undefined, 'data-instant': instant ? '' : undefined },
  };
}
