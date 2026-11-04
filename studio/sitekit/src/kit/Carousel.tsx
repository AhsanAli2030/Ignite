'use client';

import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Children, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { cn } from './cn';
import { useReducedMotion } from './internal/motion';

export interface CarouselProps {
  /** Names it for screen readers. */
  label?: string;
  /** Slide widths. Default: most of the width on phones, about three slides on desktop. */
  itemClassName?: string;
  /** Run edge to edge with the first slide on the page gutter. Use it directly in a Section, not in a Container. */
  bleed?: boolean;
  className?: string;
  children?: ReactNode;
}

interface Drag {
  pointer: number;
  x: number;
  left: number;
  moved: boolean;
  lastX: number;
  lastTime: number;
  velocity: number;
}

/**
 * A row of slides: each direct child is one. It is a native scroll-snap container, so swipe and trackpad work with no
 * JavaScript at all; on top of that a mouse can drag it, buttons step it, and when focused the arrow keys do.
 */
export function Carousel({ label = 'Carousel', itemClassName, bleed = false, className, children }: CarouselProps) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const reduced = useReducedMotion();
  const [edges, setEdges] = useState({ atStart: true, atEnd: false, fits: false });
  const slides = Children.toArray(children);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const max = el.scrollWidth - el.clientWidth;
      const next = { atStart: el.scrollLeft <= 2, atEnd: el.scrollLeft >= max - 2, fits: max <= 2 };
      setEdges((prev) => (prev.atStart === next.atStart && prev.atEnd === next.atEnd && prev.fits === next.fits ? prev : next));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    el.addEventListener('scroll', schedule, { passive: true });
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', schedule);
      observer.disconnect();
    };
  }, [slides.length]);

  const stops = (el: HTMLElement) => {
    const items = Array.from(el.children) as HTMLElement[];
    const origin = items[0]?.offsetLeft ?? 0;
    const max = el.scrollWidth - el.clientWidth;
    return items.map((item) => Math.min(item.offsetLeft - origin, max));
  };

  const scrollTo = (left: number) => track.current?.scrollTo({ left, behavior: reduced ? 'auto' : 'smooth' });

  const step = (direction: -1 | 1) => {
    const el = track.current;
    if (!el) return;
    const all = stops(el);
    const here = el.scrollLeft;
    const target = direction > 0 ? all.find((s) => s > here + 4) : all.filter((s) => s < here - 4).at(-1);
    scrollTo(target ?? (direction > 0 ? el.scrollWidth : 0));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'Home') scrollTo(0);
    else if (e.key === 'End') scrollTo(e.currentTarget.scrollWidth);
    else return;
    e.preventDefault();
  };

  // Mouse only: touch and trackpads already scroll this natively.
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag.current = { pointer: e.pointerId, x: e.clientX, left: e.currentTarget.scrollLeft, moved: false, lastX: e.clientX, lastTime: e.timeStamp, velocity: 0 };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const el = e.currentTarget;
    const moved = e.clientX - d.x;
    if (!d.moved) {
      if (Math.abs(moved) < 6) return;
      d.moved = true;
      // Captured only now, or a plain click on a link inside would land on the track instead.
      el.setPointerCapture(d.pointer);
      el.dataset.dragging = '';
    }
    const elapsed = e.timeStamp - d.lastTime;
    if (elapsed > 0) d.velocity = (e.clientX - d.lastX) / elapsed;
    d.lastX = e.clientX;
    d.lastTime = e.timeStamp;
    el.scrollLeft = d.left - moved;
  };

  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    const el = e.currentTarget;
    // The click that ends a drag must not open whatever link the pointer happens to be over.
    const swallow = (click: MouseEvent) => {
      click.preventDefault();
      click.stopPropagation();
    };
    el.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 60);

    // Land on the slide the throw is heading for, with snapping off until it arrives so the two don't fight.
    const aim = el.scrollLeft - d.velocity * 220;
    const target = stops(el).reduce((best, s) => (Math.abs(s - aim) < Math.abs(best - aim) ? s : best), 0);
    const release = () => {
      delete el.dataset.dragging;
      el.removeEventListener('scrollend', release);
    };
    el.addEventListener('scrollend', release);
    setTimeout(release, 700);
    scrollTo(target);
  };

  return (
    <div role="group" aria-roledescription="carousel" aria-label={label} className={cn('kit-contained', className)}>
      <div
        ref={track}
        tabIndex={0}
        role="group"
        aria-label={`${label}: slides`}
        data-carousel-track=""
        data-lenis-prevent-horizontal=""
        data-bleed={bleed ? '' : undefined}
        className="kit-carousel-track"
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onDragStart={(e) => e.preventDefault()}
      >
        {slides.map((slide, i) => (
          <div
            key={i}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${slides.length}`}
            className={cn('w-[84%] shrink-0 snap-start sm:w-[56%] lg:w-[36%]', itemClassName)}
          >
            {slide}
          </div>
        ))}
      </div>
      {/* Kept in the layout even when everything fits, so the page doesn't shift once the slides are measured. */}
      <div data-carousel-buttons="" className={cn('mt-5 flex justify-end gap-2', bleed && 'px-[var(--gutter)]', edges.fits && 'invisible')}>
        <button type="button" aria-label="Previous" disabled={edges.atStart} onClick={() => step(-1)} className="kit-round-button">
          <ArrowLeft aria-hidden="true" className="size-5" />
        </button>
        <button type="button" aria-label="Next" disabled={edges.atEnd} onClick={() => step(1)} className="kit-round-button">
          <ArrowRight aria-hidden="true" className="size-5" />
        </button>
      </div>
    </div>
  );
}
