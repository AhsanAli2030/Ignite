'use client';

import { Play } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '../cn';
import { resolveVideo } from '../internal/video';
import { ClipPoster, ClipVideo, useClipsAllowed } from './clip';
import { Film } from './Film';
import { ReelPlayer } from './ReelPlayer';

export interface ShowreelProps {
  /** `video:<key>`: a reel (several clips joined) or one clip, looping behind the words. */
  src: string;
  /** What the play button says. */
  watch?: string;
  /** The film over it. */
  film?: boolean;
  /** The words: a heading, a line, an action, beside "Watch the film". */
  children?: ReactNode;
  priority?: boolean;
  className?: string;
}

/**
 * A showreel opening a page: the reel loops silently behind the words, and "Watch the film" opens it in the player
 * with its own controls. The cinema tone. Without JavaScript and under reduced motion: the poster, the words and the
 * button (which still opens the player).
 */
export function Showreel({ src, watch = 'Watch the film', film = true, children, priority, className }: ShowreelProps) {
  const clip = resolveVideo(src);
  const { allowed } = useClipsAllowed();
  const [open, setOpen] = useState(false);
  return (
    <section data-tone="cinema" data-cinema="" className={cn('relative isolate flex min-h-[calc(100svh-var(--header-flow,0px))] flex-col justify-end overflow-hidden', className)}>
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {clip && <ClipPoster clip={clip} priority={priority} />}
        {clip && allowed && <ClipVideo clip={clip} />}
        <span className="kit-video-scrim" data-strength="bottom" />
      </div>
      {film && <Film className="-z-10" />}
      <div className="kit-subject-foot relative w-full"><div className="mx-auto flex w-full max-w-[84rem] flex-col gap-8 px-[var(--gutter)] pb-[clamp(3rem,9vh,6rem)] pt-32 md:flex-row md:items-end md:justify-between">
        <div className="max-w-3xl">{children}</div>
        {clip && (
          <button type="button" onClick={() => setOpen(true)} className="kit-watch inline-flex shrink-0 items-center gap-3 self-start rounded-[var(--radius-button)] border border-rule bg-canvas/60 py-2 pl-2 pr-5 font-medium backdrop-blur md:self-end">
            <span className="grid size-10 place-items-center rounded-full bg-accent text-accent-ink"><Play className="size-4" aria-hidden="true" /></span>
            {watch}
          </button>
        )}
      </div></div>
      {clip && open && <ReelPlayer clip={clip} title={clip.alt || watch} open onClose={() => setOpen(false)} />}
    </section>
  );
}
