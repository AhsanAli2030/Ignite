'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '../cn';
import { resolveVideo } from '../internal/video';
import { ClipPoster, ClipVideo, useClipsAllowed, type ClipVideoHandle } from './clip';

export interface VideoWordsProps {
  /** `video:<key>`. */
  src: string;
  /** Two to five short lines, said over the clip one after another as it plays. */
  lines: string[];
  /** The section's height: screen or band. */
  height?: 'screen' | 'band';
  as?: 'h2' | 'p';
  className?: string;
}

/**
 * Words spoken over the film: short lines arriving word by word in time with the clip (each takes its share of the
 * clip's length), set so they read on whatever the frame shows. All the lines are in the HTML; without JavaScript and
 * under reduced motion they stand together over the poster.
 */
export function VideoWords({ src, lines, height = 'screen', as: Tag = 'p', className }: VideoWordsProps) {
  const clip = resolveVideo(src);
  const { allowed } = useClipsAllowed();
  const player = useRef<ClipVideoHandle>(null);
  const [at, setAt] = useState({ line: 0, word: 0 });
  const list = lines.slice(0, 5);

  // the clip's own time decides which line and how many of its words are out
  useEffect(() => {
    if (!allowed || !clip) return;
    let raf = 0;
    const tick = () => {
      const v = player.current?.video;
      if (v && Number.isFinite(v.duration) && v.duration > 0) {
        const share = v.duration / list.length;
        const line = Math.min(list.length - 1, Math.floor(v.currentTime / share));
        const local = (v.currentTime - line * share) / share;
        const words = list[line].split(/\s+/).length;
        setAt((o) => { const n = { line, word: Math.min(words, Math.floor(local * words * 1.6) + 1) }; return o.line === n.line && o.word === n.word ? o : n; });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [allowed, clip, list]);

  return (
    <section data-tone="cinema" data-cinema="" className={cn('relative isolate flex flex-col items-center justify-center overflow-hidden px-[var(--gutter)] text-center', height === 'screen' ? 'min-h-[100svh]' : 'min-h-[60svh]', className)}>
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {clip && <ClipPoster clip={clip} />}
        {clip && allowed && <ClipVideo ref={player} clip={clip} />}
        <span className="kit-video-scrim" data-strength="soft" />
      </div>
      {allowed ? (
        <div className="grid">
          {list.map((l, i) => (
            <Tag key={i} aria-hidden={i !== at.line} data-fit-skip={i === at.line ? undefined : ''} className={cn('[grid-area:1/1] max-w-4xl font-heading text-[clamp(2rem,1rem+3.6vw,4.6rem)] leading-[1.02] transition-opacity duration-500', i === at.line ? 'opacity-100' : 'opacity-0')}>
              {/* the space between words outside each word's box: inside an inline-block it would be trimmed */}
              {l.split(/\s+/).flatMap((w, k, all) => [
                <span key={k} data-fit-skip={i === at.line && k < at.word ? undefined : ''} className={cn('kit-spoken inline-block transition-[opacity,filter,translate] duration-500', i === at.line && k < at.word ? 'opacity-100' : 'translate-y-2 opacity-0 blur-[6px]')}>{w}</span>,
                k < all.length - 1 ? ' ' : null,
              ])}
            </Tag>
          ))}
          <span className="sr-only">{list.join(' ')}</span>
        </div>
      ) : (
        <div className="flex flex-col gap-4">{list.map((l, i) => <Tag key={i} className="max-w-4xl font-heading text-[clamp(1.8rem,1rem+2.8vw,3.6rem)] leading-tight">{l}</Tag>)}</div>
      )}
    </section>
  );
}
