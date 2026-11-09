// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from './cn';

export interface MarqueeProps {
  /** Pixels a second. */
  speed?: number;
  /** Run left to right. */
  reverse?: boolean;
  pauseOnHover?: boolean;
  /** Pixels between items. */
  gap?: number;
  className?: string;
  children?: ReactNode;
}

/**
 * An endless strip of its children, clipped to its width. The strip is two identical halves moving by exactly one half,
 * so the loop has no seam at any width; each half repeats the children until it fills the width. Clones are hidden from
 * screen readers and the keyboard. With reduced motion it is the children, once, wrapped and still.
 */
export function Marquee({ speed = 48, reverse = false, pauseOnHover = true, gap = 48, className, children }: MarqueeProps) {
  const root = useRef<HTMLDivElement>(null);
  const unit = useRef<HTMLDivElement>(null);
  const [repeats, setRepeats] = useState(2);

  useEffect(() => {
    const box = root.current;
    const first = unit.current;
    if (!box || !first) return;
    const measure = () => {
      const width = first.getBoundingClientRect().width;
      if (width <= 0) return;
      const count = Math.max(1, Math.ceil(box.clientWidth / width));
      setRepeats(count);
      box.style.setProperty('--marquee-duration', `${(count * width) / Math.max(speed, 1)}s`);
      box.style.setProperty('--marquee-state', 'running');
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(first);
    return () => observer.disconnect();
  }, [speed, gap]);

  const units = (clone: boolean) =>
    Array.from({ length: repeats }, (_, i) =>
      !clone && i === 0 ? (
        <div key={i} ref={unit} className="kit-marquee-unit">
          {children}
        </div>
      ) : (
        <div key={i} className="kit-marquee-unit" data-marquee-clone="" aria-hidden="true" inert>
          {children}
        </div>
      ),
    );

  return (
    <div
      ref={root}
      data-marquee=""
      data-reverse={reverse ? '' : undefined}
      data-pause-on-hover={pauseOnHover ? '' : undefined}
      className={cn('kit-marquee', className)}
      style={{ '--marquee-gap': `${gap}px` } as CSSProperties}
    >
      <div className="kit-marquee-track">
        <div className="kit-marquee-half">{units(false)}</div>
        <div className="kit-marquee-half" data-marquee-clone="" aria-hidden="true" inert>
          {units(true)}
        </div>
      </div>
    </div>
  );
}
