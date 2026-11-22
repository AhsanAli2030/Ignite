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
 * hero. It publishes its height as --header-height, which anchors and StickySteps use to clear it. A clear header
 * with dark words floating over a dark section (a film, a cinema-tone hero) takes that section's tone while it is
 * clear, so its words turn light and never vanish into the dark.
 */
export function ScrollHeader({ hideOnScroll = false, threshold = 16, className, scrolledClassName, children }: ScrollHeaderProps) {
  const ref = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [under, setUnder] = useState<string | null>(null);
  const floats = useRef(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const read = () => {
      frame = 0;
      const y = Math.max(window.scrollY, 0);
      setScrolled(y > threshold);
      const el = ref.current;
      // what is under a clear header: the tone of the section it floats over
      if (el && floats.current) {
        const h = el.getBoundingClientRect();
        const below = document.elementsFromPoint(window.innerWidth / 2, Math.max(1, h.top + h.height / 2)).find((n) => !el.contains(n));
        const tone = below?.closest('[data-tone]')?.getAttribute('data-tone') ?? null;
        setUnder(tone === 'cinema' || tone === 'ink' ? tone : null);
      }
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

  // whether it is clear before scrolling (it floats over what is under it)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const bg = getComputedStyle(el).backgroundColor;
    const alpha = bg === 'transparent' ? 0 : Number(/rgba?\([^)]*,\s*([\d.]+)\)/.exec(bg)?.[1] ?? (bg.startsWith('rgba') ? 0 : 1));
    // only a clear header whose own words are dark needs a dark section's tone: one already set light is left alone
    const ink = (/rgba?\(([^)]*)\)/.exec(getComputedStyle(el).color)?.[1] ?? '0,0,0').split(',').map(Number);
    const dark = ink[0] * 0.3 + ink[1] * 0.59 + ink[2] * 0.11 < 140;
    floats.current = alpha < 0.3 && getComputedStyle(el).position !== 'static' && dark;
    window.dispatchEvent(new Event('scroll'));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    // --header-flow: the room it takes above the page's first section (none when it floats over it), which a
    // full-screen opening leaves so its words and actions stay on the first screen
    const publish = () => {
      root.style.setProperty('--header-height', `${el.offsetHeight}px`);
      const floats = ['fixed', 'absolute'].includes(getComputedStyle(el).position);
      root.style.setProperty('--header-flow', floats ? '0px' : `${el.offsetHeight}px`);
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--header-height');
      root.style.removeProperty('--header-flow');
    };
  }, []);

  return (
    <header
      ref={ref}
      data-scrolled={scrolled ? '' : undefined}
      data-tone={!scrolled && under ? under : undefined}
      className={cn(
        'sticky top-0 z-40 transition-[translate,background-color,border-color,box-shadow,color] duration-300 ease-out',
        hidden && '-translate-y-full',
        className,
        !scrolled && under && 'bg-transparent',
        scrolled && scrolledClassName,
      )}
    >
      {children}
    </header>
  );
}
