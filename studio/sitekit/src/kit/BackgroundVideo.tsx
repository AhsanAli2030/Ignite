'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from './cn';
import { observeViewport, useMediaQuery, useReducedMotion } from './internal/motion';
import { resolveVideo, type VideoOverlay } from './internal/video';
import { Photo } from './Photo';

export interface BackgroundVideoProps {
  /** `video:<key>`: a clip the plan chose. */
  src: string;
  /** The veil over it, so words on it read: soft (default), strong, bottom (dark towards the foot), none (no words on it). */
  overlay?: VideoOverlay;
  /** CSS object-position, e.g. 'center 30%'. */
  position?: string;
  /** The hero's clip: its poster loads first. */
  priority?: boolean;
  className?: string;
}

/**
 * A muted, looping clip that fills its nearest positioned parent, behind the words. Its poster is in the page's HTML, so
 * without JavaScript, under reduced motion or with data saving on, the still is what shows. The clip plays only
 * while on screen, a smaller file on phones, and fades in over its poster once it is really playing.
 */
export function BackgroundVideo({ src, overlay = 'soft', position, priority, className }: BackgroundVideoProps) {
  const clip = resolveVideo(src);
  const ref = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const phone = useMediaQuery('(max-width: 47.99rem)');
  const [mounted, setMounted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setMounted(true);
    const connection = (window.navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    setSaving(Boolean(connection?.saveData));
  }, []);

  const play = mounted && !reduced && !saving && Boolean(clip);
  const file = clip ? (phone && clip.mobile ? clip.mobile : clip.mp4) : '';

  useEffect(() => {
    const video = ref.current;
    const el = box.current;
    if (!play || !video || !el) return;
    const observer = observeViewport(([entry]) => {
      if (entry.isIntersecting) video.play().catch(() => undefined);
      else video.pause();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [play, file]);

  return (
    <div ref={box} data-video="" aria-hidden="true" className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}>
      {clip ? <Photo src={clip.poster} alt="" fill priority={priority} sizes="100vw" position={position} /> : <span className="absolute inset-0 bg-surface" />}
      {play && clip && (
        <video
          key={file}
          ref={ref}
          muted
          loop
          playsInline
          preload="auto"
          poster={clip.poster}
          onPlaying={() => setPlaying(true)}
          className={cn('absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-out', playing ? 'opacity-100' : 'opacity-0')}
          style={position ? { objectPosition: position } : undefined}
        >
          {!phone && clip.webm && <source src={clip.webm} type="video/webm" />}
          <source src={file} type="video/mp4" />
        </video>
      )}
      {overlay !== 'none' && <span className="kit-video-scrim" data-strength={overlay} />}
    </div>
  );
}
