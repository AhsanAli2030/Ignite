'use client';

import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { MotionConfig } from 'motion/react';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { site } from '@/site/config';
import { getSmoothScroll, setSmoothScroll } from './internal/overlay';

/** Everything the root layout needs on the client: the motion settings, and smooth scroll when the site wants it. */
export function Providers({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  // From here on the entrance pieces are in charge, so globals.css can retire its safety net (see kit-failsafe).
  useEffect(() => {
    document.documentElement.setAttribute('data-hydrated', '');
  }, []);

  useEffect(() => {
    if (!site.motion?.smoothScroll) return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    let lenis: Lenis | null = null;
    const stop = () => {
      lenis?.destroy();
      lenis = null;
      setSmoothScroll(null);
    };
    const sync = () => {
      if (query.matches) stop();
      else if (!lenis) {
        // Touch keeps its native scrolling (Lenis's default). A glide must stop when a link leaves the page, or it would
        // carry on down the next one. Nested scrollers (a textarea, an overflow-auto box) scroll themselves.
        lenis = new Lenis({ autoRaf: true, stopInertiaOnNavigate: true, allowNestedScroll: true });
        setSmoothScroll(lenis);
      }
    };
    sync();
    query.addEventListener('change', sync);

    // In-page links glide. Handled here, ahead of next/link: left to the router they jump to the target first, and
    // the glide then drags the page back to start from where it was.
    const onClick = (e: MouseEvent) => {
      if (!lenis || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download') || !link.hash) return;
      const here = window.location;
      if (link.origin !== here.origin || link.pathname !== here.pathname || link.search !== here.search) return;
      const target = document.getElementById(decodeURIComponent(link.hash.slice(1)));
      if (!target) return;
      e.preventDefault();
      if (link.hash !== here.hash) window.history.pushState(null, '', link.hash);
      // On the next tick, so a menu closing because of this same click has released the page.
      setTimeout(() => {
        lenis?.scrollTo(target);
        // A normal in-page jump moves the keyboard's place to the target. Keep that.
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      }, 0);
    };
    document.addEventListener('click', onClick, { capture: true });

    return () => {
      document.removeEventListener('click', onClick, { capture: true });
      query.removeEventListener('change', sync);
      stop();
    };
  }, []);

  // A new page is a new length.
  useEffect(() => {
    getSmoothScroll()?.resize();
  }, [pathname]);

  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
