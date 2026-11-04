'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from './cn';
import { useReducedMotion } from './internal/motion';

export interface ScrollHeaderProps {
  /** Slide away while scrolling down, come back on scrolling up. */
  hideOnScroll?: boolean;
  /** Pixels scrolled before `scrolledClassName` applies. */
  threshold?: number;
  className?: string;
  /** Extra classes once the page has scrolled: a background, a hairline, a smaller height. */
  scrolledClassName?: string;
  children?: ReactNode;
}

/**
 * The site's <header>: sticky at the top, with extra classes once scrolled. Add `fixed inset-x-0` to float it over a
 * hero. It publishes its height as --header-height, which anchors and StickySteps use to clear it.
 */
export function ScrollHeader({ hideOnScroll = false, threshold = 16, className, scrolledClassName, children }: ScrollHeaderProps) {
  const ref = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const read = () => {
      frame = 0;
      const y = Math.max(window.scrollY, 0);
      setScrolled(y > threshold);
      const el = ref.current;
      if (!hideOnScroll || reduced || !el) {
        setHidden(false);
        return;
      }
      if (Math.abs(y - last) < 6) return;
      // Never hide while it's in the top of the page, or while keyboard focus is inside it.
      setHidden(y > last && y > el.offsetHeight * 2 && !el.contains(document.activeElement));
      last = y;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener('scroll', schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
    };
  }, [hideOnScroll, threshold, reduced]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty('--header-height', `${el.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--header-height');
    };
  }, []);

  return (
    <header
      ref={ref}
      data-scrolled={scrolled ? '' : undefined}
      className={cn(
        'sticky top-0 z-40 transition-[translate,background-color,border-color,box-shadow,color] duration-300 ease-out',
        hidden && '-translate-y-full',
        className,
        scrolled && scrolledClassName,
      )}
    >
      {children}
    </header>
  );
}
