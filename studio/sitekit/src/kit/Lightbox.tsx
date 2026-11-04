'use client';

import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { cn } from './cn';
import { EASE, useReducedMotion } from './internal/motion';
import { useOverlay } from './internal/overlay';
import { Photo } from './Photo';

export interface LightboxProps {
  photos: { src: string; alt: string }[];
  /** Columns from `md` up. Phones always show two. */
  columns?: number;
  /** Shape of the grid's pictures. */
  aspect?: string;
  className?: string;
}

/** A grid of pictures that open full screen: arrows or swipe to move through them, Esc to close. */
export function Lightbox({ photos, columns = 3, aspect = '1/1', className }: LightboxProps) {
  const [index, setIndex] = useState<number | null>(null);
  const close = useCallback(() => setIndex(null), []);

  return (
    <>
      <ul className={cn('kit-lightbox-grid', className)} style={{ '--lightbox-columns': columns } as CSSProperties}>
        {photos.map((photo, i) => (
          <li key={i} className="min-w-0">
            <button
              type="button"
              aria-label={photo.alt ? `Open photo: ${photo.alt}` : `Open photo ${i + 1}`}
              onClick={() => setIndex(i)}
              className="group block w-full cursor-zoom-in overflow-hidden rounded-site"
            >
              <Photo
                src={photo.src}
                alt=""
                aspect={aspect}
                sizes={`(min-width: 768px) ${Math.ceil(100 / Math.max(columns, 1))}vw, 50vw`}
                imgClassName="transition-[scale] duration-700 ease-[cubic-bezier(0.2,0.7,0.2,1)] group-hover:scale-[1.03]"
              />
            </button>
          </li>
        ))}
      </ul>
      <Viewer photos={photos} index={index} setIndex={setIndex} close={close} />
    </>
  );
}

interface ViewerProps {
  photos: LightboxProps['photos'];
  index: number | null;
  setIndex: (next: number) => void;
  close: () => void;
}

function Viewer({ photos, index, setIndex, close }: ViewerProps) {
  const panel = useRef<HTMLDivElement>(null);
  const swipeFrom = useRef<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const reduced = useReducedMotion();
  const open = index !== null;
  const count = photos.length;

  useEffect(() => setMounted(true), []);
  useOverlay(open, close, panel);

  const move = useCallback(
    (by: number) => {
      if (index !== null && count) setIndex((index + by + count) % count);
    },
    [index, count, setIndex],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') move(1);
      else if (e.key === 'ArrowLeft') move(-1);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, move]);

  if (!mounted) return null;
  const caption = index === null ? undefined : photos[index]?.alt;
  const fade = reduced ? { duration: 0 } : { duration: 0.35, ease: EASE };

  // On the body, because a header or section with a transform or backdrop filter would otherwise trap a fixed layer inside it.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-label="Photo viewer"
          tabIndex={-1}
          data-lenis-prevent=""
          className="fixed inset-0 z-[70] flex flex-col bg-canvas text-ink"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fade}
          onPointerDown={(e) => {
            swipeFrom.current = e.pointerType === 'touch' ? e.clientX : null;
          }}
          onPointerUp={(e) => {
            if (swipeFrom.current === null) return;
            const travelled = e.clientX - swipeFrom.current;
            if (Math.abs(travelled) > 48) move(travelled < 0 ? 1 : -1);
            swipeFrom.current = null;
          }}
        >
          <div className="flex items-center justify-between gap-4 px-4 py-3 md:px-6">
            <p aria-live="polite" className="text-sm text-muted tabular-nums">
              {(index ?? 0) + 1} of {count}
            </p>
            <button type="button" aria-label="Close" data-autofocus="" onClick={close} className="kit-round-button">
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>

          {/* The neighbours are mounted too, unseen, so the arrows show a picture that has already loaded. */}
          <div className="relative min-h-0 flex-1">
            {index !== null &&
              photos.map((item, i) => {
                const near = i === index || i === (index + 1) % count || i === (index - 1 + count) % count;
                return near ? (
                  <div
                    key={i}
                    aria-hidden={i === index ? undefined : true}
                    className={cn('absolute inset-x-4 inset-y-0 transition-opacity duration-300 ease-out md:inset-x-20', i === index ? 'opacity-100' : 'pointer-events-none opacity-0')}
                  >
                    <Photo src={item.src} alt={item.alt} fill sizes="100vw" priority className="bg-transparent" imgClassName="object-contain" />
                  </div>
                ) : null;
              })}
          </div>

          <div className="flex items-center justify-between gap-4 px-4 py-3 md:px-6">
            <button type="button" aria-label="Previous photo" onClick={() => move(-1)} className="kit-round-button">
              <ArrowLeft aria-hidden="true" className="size-5" />
            </button>
            <p className="min-w-0 text-center text-sm text-muted">{caption}</p>
            <button type="button" aria-label="Next photo" onClick={() => move(1)} className="kit-round-button">
              <ArrowRight aria-hidden="true" className="size-5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
