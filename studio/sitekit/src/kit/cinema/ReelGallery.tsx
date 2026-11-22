'use client';

import { Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '../cn';
import { useMediaQuery } from '../internal/motion';
import { resolveVideo } from '../internal/video';
import { ClipPoster, ClipVideo, useClipsAllowed } from './clip';
import { ReelPlayer } from './ReelPlayer';

export interface ReelItem {
  /** `video:<key>`. */
  media: string;
  title: string;
  /** A small line: a place, a year, a role. */
  text?: string;
}

export interface ReelGalleryProps {
  /** Four to nine clips. */
  items: ReelItem[];
  heading?: string;
  /** Columns on a wide screen. */
  columns?: 2 | 3;
  tone?: 'canvas' | 'surface' | 'ink' | 'cinema';
  className?: string;
}

function Tile({ item, index, live, hover, centre, onOpen }: { item: ReelItem; index: number; live: boolean; hover: boolean; centre: boolean; onOpen: () => void }) {
  const clip = resolveVideo(item.media);
  const [x, setX] = useState<number | null>(null);
  if (!clip) return null;
  // a pointer scrubs through the clip's strip of frames; on touch, the tile in the middle of the screen plays
  const frame = x === null ? null : Math.min(11, Math.max(0, Math.floor(x * 12)));
  return (
    <li data-i={index} className="group relative">
      <button
        type="button"
        onClick={onOpen}
        onPointerMove={hover && clip.sprite ? (e) => { const r = e.currentTarget.getBoundingClientRect(); setX((e.clientX - r.left) / r.width); } : undefined}
        onPointerLeave={() => setX(null)}
        aria-label={`Play ${item.title}`}
        className="relative block aspect-video w-full overflow-hidden rounded-site bg-surface text-left"
      >
        <ClipPoster clip={clip} />
        {live && centre && !hover && <ClipVideo clip={clip} />}
        {frame !== null && clip.sprite && <span aria-hidden="true" className="absolute inset-0 bg-no-repeat" style={{ backgroundImage: `url(${clip.sprite})`, backgroundSize: '1200% 100%', backgroundPosition: `${(frame / 11) * 100}% 0` }} />}
        {frame !== null && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" style={{ width: `${((frame + 1) / 12) * 100}%` }} />}
        <span aria-hidden="true" data-tone="cinema" className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-canvas/70 text-ink opacity-80 transition-opacity group-hover:opacity-100"><Play className="size-4" /></span>
      </button>
      <h3 className="mt-3 font-heading text-lg leading-snug">{item.title}</h3>
      {item.text && <p className="text-sm text-muted">{item.text}</p>}
    </li>
  );
}

/**
 * A wall of films: posters that a pointer scrubs through (moving across a card runs through its frames), the card in
 * the middle of the screen playing on a phone, and any of them opened into the player with real controls. Without
 * JavaScript: the posters and their titles.
 */
export function ReelGallery({ items, heading, columns = 3, tone = 'ink', className }: ReelGalleryProps) {
  const list = items.slice(0, 9);
  const { allowed } = useClipsAllowed();
  const hover = useMediaQuery('(hover: hover) and (pointer: fine)');
  const [open, setOpen] = useState<number | null>(null);
  const [centre, setCentre] = useState(-1);
  const grid = useRef<HTMLUListElement>(null);
  // on touch, whichever card is nearest the middle of the screen plays (one at a time)
  useEffect(() => {
    if (hover || !allowed || !grid.current) return;
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setCentre(Number((e.target as HTMLElement).dataset.i)); }, { rootMargin: '-45% 0px -45% 0px' });
    grid.current.querySelectorAll('[data-i]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [hover, allowed]);
  const current = open === null ? null : resolveVideo(list[open]?.media);
  return (
    <section data-tone={tone} data-cinema="" className={cn('relative py-[clamp(4rem,10vh,7rem)]', className)}>
      <div className="mx-auto max-w-[84rem] px-[var(--gutter)]">
        {heading && <h2 className="mb-10 font-heading text-title">{heading}</h2>}
        <ul ref={grid} className={cn('grid gap-x-6 gap-y-10 sm:grid-cols-2', columns === 3 && 'lg:grid-cols-3')}>
          {list.map((it, i) => <Tile key={i} index={i} item={it} live={allowed} hover={hover} centre={i === centre} onOpen={() => setOpen(i)} />)}
        </ul>
      </div>
      {current && open !== null && <ReelPlayer clip={current} title={list[open].title} open onClose={() => setOpen(null)} />}
    </section>
  );
}
