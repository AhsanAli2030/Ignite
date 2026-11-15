'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from 'react';
import { cn } from '../cn';
import { observeViewport, useMediaQuery, useReducedMotion } from '../internal/motion';
import type { SiteVideo } from '../types';
import { MotionToggle, useMotionToggle } from './MotionToggle';
import { motionStore, usePaused } from './motion';

/** Whether the visitor asked to save data: listened to, so turning it on mid-visit stops the clips. */
export function useSaveData(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const c = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    if (!c) return;
    const read = () => setOn(Boolean(c.saveData));
    read();
    c.addEventListener?.('change', read);
    return () => c.removeEventListener?.('change', read);
  }, []);
  return on;
}

/** Whether clips may play here at all: running, motion allowed, data not being saved. */
export function useClipsAllowed(): { allowed: boolean; phone: boolean } {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const reduced = useReducedMotion();
  const saving = useSaveData();
  const phone = useMediaQuery('(max-width: 47.99rem)');
  return { allowed: mounted && !reduced && !saving, phone };
}

/** The files to offer, best first: AV1 where it plays, then H.264; the phone's own framing on a phone. */
export function sourcesOf(clip: SiteVideo, phone: boolean): { src: string; type: string }[] {
  const out: { src: string; type: string }[] = [];
  const av1 = phone ? clip.mobileAv1 ?? clip.av1 : clip.av1;
  const h264 = phone ? clip.mobile ?? clip.mp4 : clip.mp4;
  if (av1) out.push({ src: av1, type: 'video/mp4; codecs="av01.0.05M.08"' });
  out.push({ src: h264, type: 'video/mp4' });
  return out;
}

export interface ClipVideoHandle { video: HTMLVideoElement | null }

export interface ClipVideoProps {
  clip: SiteVideo;
  /** Play when in view (default); `false`: the piece drives it (a scrub, a hover). */
  autoplay?: boolean;
  loop?: boolean;
  /** CSS object-position: by default the clip's own subject. */
  position?: string;
  className?: string;
  style?: CSSProperties;
  /** How far out of view it starts to load and play. */
  margin?: string;
  onReady?: (v: HTMLVideoElement) => void;
}

/**
 * One clip as a muted, inline `<video>`: AV1 first, the phone's framing on phones, playing only while in view and the
 * tab is visible, paused with the page's switch, fading in on its first real frame. When the browser refuses to play
 * it (iOS in Low Power Mode, a policy) the poster under it simply stays: the piece still reads.
 */
export const ClipVideo = forwardRef<ClipVideoHandle, ClipVideoProps>(function ClipVideo({ clip, autoplay = true, loop = true, position, className, style, margin = '200px', onReady }, handle) {
  const ref = useRef<HTMLVideoElement>(null);
  const phone = useMediaQuery('(max-width: 47.99rem)');
  const paused = usePaused();
  const [shown, setShown] = useState(false);
  const [inView, setInView] = useState(false);
  const toggle = useMotionToggle(autoplay);
  useImperativeHandle(handle, () => ({ get video() { return ref.current; } }), []);
  const sources = sourcesOf(clip, phone);
  const key = sources.map((s) => s.src).join('|');

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true;
    const io = observeViewport(([e]) => setInView(e.isIntersecting), { rootMargin: margin });
    io.observe(v);
    return () => io.disconnect();
  }, [key, margin]);

  // the page's switch shows while a clip that plays on its own is on or near the screen
  useEffect(() => (autoplay && inView ? motionStore.arrive() : undefined), [autoplay, inView]);

  useEffect(() => {
    const v = ref.current;
    if (!v || !autoplay) return;
    const want = inView && !paused && document.visibilityState === 'visible';
    if (want) v.play().catch(() => undefined);
    else v.pause();
    const vis = () => (document.visibilityState === 'visible' && inView && !paused ? v.play().catch(() => undefined) : v.pause());
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, [inView, paused, autoplay, key]);

  // shown on its first painted frame, not merely "playing" (which can come before a frame is on screen)
  const onPlaying = () => {
    const v = ref.current as (HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }) | null;
    if (v?.requestVideoFrameCallback) v.requestVideoFrameCallback(() => setShown(true));
    else setShown(true);
  };

  return (
    <>
      <video
        key={key}
        ref={ref}
        muted
        loop={loop}
        playsInline
        preload={autoplay ? 'auto' : 'metadata'}
        aria-hidden="true"
        tabIndex={-1}
        onPlaying={onPlaying}
        onLoadedData={() => { if (!autoplay) setShown(true); if (ref.current) onReady?.(ref.current); }}
        className={cn('absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-out', shown ? 'opacity-100' : 'opacity-0', className)}
        style={{ objectPosition: position ?? (clip.focal ? `${Math.round(clip.focal[0] * 100)}% ${Math.round(clip.focal[1] * 100)}%` : undefined), ...style }}
      >
        {sources.map((s) => <source key={s.src} src={s.src} type={s.type} />)}
      </video>
      {toggle && <MotionToggle />}
    </>
  );
});

/** The clip's poster and its blurred placeholder, for under a ClipVideo (and alone without JavaScript). */
export function ClipPoster({ clip, position, priority, className }: { clip: SiteVideo; position?: string; priority?: boolean; className?: string }) {
  const pos = position ?? (clip.focal ? `${Math.round(clip.focal[0] * 100)}% ${Math.round(clip.focal[1] * 100)}%` : undefined);
  return (
    <span aria-hidden="true" className={cn('absolute inset-0 overflow-hidden', className)} style={clip.lqip ? { backgroundImage: `url(${clip.lqip})`, backgroundSize: 'cover', backgroundPosition: pos } : undefined}>
      <picture>
        {clip.posterMobile && <source media="(max-width: 47.99rem)" srcSet={clip.posterMobile} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={clip.poster} alt="" fetchPriority={priority ? 'high' : undefined} loading={priority ? 'eager' : 'lazy'} decoding="async" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: pos }} />
      </picture>
    </span>
  );
}

/** Whether clips may play (running, motion allowed, no data saving), and whether this is a phone. */
export { useReducedMotion };
