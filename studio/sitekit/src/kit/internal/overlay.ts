'use client';

import type Lenis from 'lenis';
import { useEffect, useRef, type RefObject } from 'react';

// The running smooth scroll, for anything that has to hold the page still.
let lenis: Lenis | null = null;
export const setSmoothScroll = (instance: Lenis | null) => {
  lenis = instance;
};
export const getSmoothScroll = () => lenis;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * What every full-screen layer needs while it is open: the page behind holds still, keyboard focus moves in and stays
 * in, Esc closes it, and on closing focus returns to whatever opened it. Focus lands on `[data-autofocus]` if there is one.
 */
export function useOverlay(open: boolean, close: () => void, panel: RefObject<HTMLElement | null>) {
  const latestClose = useRef(close);
  useEffect(() => {
    latestClose.current = close;
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const html = document.documentElement;
    const body = document.body;
    const scrollbar = window.innerWidth - html.clientWidth;
    const before = { overflow: html.style.overflow, padding: body.style.paddingRight };

    html.style.overflow = 'hidden';
    // Taking the scrollbar away would otherwise widen the page behind by its width.
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    lenis?.stop();

    const focusable = () => Array.from(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed');
    (panel.current?.querySelector<HTMLElement>('[data-autofocus]') ?? focusable()[0] ?? panel.current)?.focus({ preventScroll: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        latestClose.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const here = document.activeElement;
      const inside = panel.current?.contains(here) ?? false;
      if (e.shiftKey && (here === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (here === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      html.style.overflow = before.overflow;
      body.style.paddingRight = before.padding;
      lenis?.start();
      opener?.focus?.({ preventScroll: true });
    };
  }, [open, panel]);
}
