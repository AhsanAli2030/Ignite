// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
'use client';

import { ChevronsLeftRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from './cn';
import { aspectRatio } from './internal/aspect';
import { Photo } from './Photo';

export interface ImageCompareProps {
  before: { src: string; alt: string };
  after: { src: string; alt: string };
  beforeLabel?: string;
  afterLabel?: string;
  /** Shape of the frame, like `3/2`. */
  aspect?: string;
  /** Where the divide starts, 0 to 100. */
  start?: number;
  sizes?: string;
  className?: string;
}

const inRange = (n: number) => Math.min(100, Math.max(0, n));

/**
 * Two pictures of the same thing and a divide to drag between them: a before and an after. By pointer, by touch, or by the arrow
 * keys, and a page can still scroll vertically over it. With no JavaScript both show, side by side at the divide.
 */
export function ImageCompare({ before, after, beforeLabel = 'Before', afterLabel = 'After', aspect = '3/2', start = 50, sizes, className }: ImageCompareProps) {
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [at, setAt] = useState(inRange(start));
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);

  const follow = (x: number) => {
    const r = box.current?.getBoundingClientRect();
    if (r && r.width) setAt(inRange(((x - r.left) / r.width) * 100));
  };
  const label = 'pointer-events-none absolute top-3 rounded-[var(--radius-button-value)] bg-background px-2.5 py-1 text-xs text-foreground transition-opacity';

  return (
    <div
      ref={box}
      className={cn('relative isolate w-full touch-pan-y select-none overflow-hidden rounded-[var(--radius-site-value)]', live && 'cursor-ew-resize', className)}
      style={{ aspectRatio: aspectRatio(aspect) }}
      onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); follow(e.clientX); }}
      onPointerMove={(e) => { if (dragging.current) follow(e.clientX); }}
      onPointerUp={() => { dragging.current = false; }}
      onPointerCancel={() => { dragging.current = false; }}
      onDragStart={(e) => e.preventDefault()}
    >
      <Photo fill src={after.src} alt={after.alt} sizes={sizes} />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}>
        <Photo fill src={before.src} alt={before.alt} sizes={sizes} />
      </div>
      <span className={cn(label, 'left-3')} style={{ opacity: at < 16 ? 0 : 1 }}>{beforeLabel}</span>
      <span className={cn(label, 'right-3')} style={{ opacity: at > 84 ? 0 : 1 }}>{afterLabel}</span>
      {live && (
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(at)}
          onChange={(e) => setAt(inRange(Number(e.target.value)))}
          aria-label={`${beforeLabel} and ${afterLabel}: how much of each to show`}
          aria-valuetext={`${Math.round(at)}% ${beforeLabel}, ${100 - Math.round(at)}% ${afterLabel}`}
          className="peer pointer-events-none absolute inset-0 size-full opacity-0"
        />
      )}
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-background peer-focus-visible:[&>span]:outline-2 peer-focus-visible:[&>span]:outline-offset-2 peer-focus-visible:[&>span]:outline-primary" style={{ left: `${at}%` }}>
        {live && (
          <span className="absolute top-1/2 left-1/2 flex size-10 -translate-1/2 items-center justify-center rounded-full border border-border bg-background text-foreground">
            <ChevronsLeftRight className="size-5" />
          </span>
        )}
      </div>
    </div>
  );
}
