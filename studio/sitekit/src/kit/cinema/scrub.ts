'use client';

import { useMotionValueEvent, type MotionValue } from 'motion/react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { SiteVideo } from '../types';

/** Whether this browser should draw stills rather than seek a video: phones (lighter) and Firefox (seeks poorly). */
export function useDrawFrames(clip: SiteVideo | null, phone: boolean): boolean {
  const [firefox, setFirefox] = useState(false);
  useEffect(() => setFirefox(/firefox/i.test(navigator.userAgent)), []);
  return Boolean(clip?.frames && (phone || firefox || !clip.scrub));
}

/**
 * Plays a clip by the scroll, smoothly: the time it should show follows `progress`, and the shown time eases after it
 * (so a jumpy wheel still reads as film). On a desktop it seeks the all-keyframe file, never while a seek is under way
 * and never by less than half a frame; on a phone (and in Firefox) it draws the clip's stills on a canvas instead,
 * every eighth first so it is usable at once. Nothing loads until the piece is within a screen of view.
 */
export function useScrub(progress: MotionValue<number>, clip: SiteVideo | null, opts: { frames: boolean; box: RefObject<HTMLElement | null>; video: RefObject<HTMLVideoElement | null>; canvas: RefObject<HTMLCanvasElement | null>; onTime?: (t: number) => void }) {
  const target = useRef(0);
  const shown = useRef(0);
  const raf = useRef(0);
  const [near, setNear] = useState(false);
  const images = useRef<HTMLImageElement[]>([]);
  const drawn = useRef(-1);
  const kick = useRef(() => {});

  useEffect(() => {
    const el = opts.box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true); }, { rootMargin: '100% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [opts.box]);

  // the stills, every eighth first, then the rest
  useEffect(() => {
    if (!near || !opts.frames || !clip?.frames) return;
    const { base, count } = clip.frames;
    const order = [...Array.from({ length: count }, (_, i) => i).filter((i) => i % 8 === 0), ...Array.from({ length: count }, (_, i) => i).filter((i) => i % 8 !== 0)];
    images.current = [];
    order.forEach((i, n) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => { drawn.current = -1; kick.current(); };
      window.setTimeout(() => { img.src = `${base}${i}.webp`; }, n < 10 ? 0 : n * 15);
      images.current[i] = img;
    });
  }, [near, opts.frames, clip]);

  const frame = () => {
    raf.current = 0;
    const duration = clip?.duration ?? 0;
    shown.current += (target.current - shown.current) * 0.16;
    if (Math.abs(target.current - shown.current) < 0.002) shown.current = target.current;
    const t = shown.current * duration;
    opts.onTime?.(t);
    if (opts.frames && clip?.frames) {
      const c = opts.canvas.current;
      const count = clip.frames.count;
      const want = Math.min(count - 1, Math.max(0, Math.round(shown.current * (count - 1))));
      // the nearest still that has arrived
      let k = -1;
      for (let d = 0; d < count && k < 0; d++) for (const j of [want - d, want + d]) if (j >= 0 && j < count && images.current[j]?.complete && images.current[j].naturalWidth) { k = j; break; }
      if (c && k >= 0 && k !== drawn.current) {
        const img = images.current[k];
        if (c.width !== img.naturalWidth) { c.width = img.naturalWidth; c.height = img.naturalHeight; }
        c.getContext('2d')?.drawImage(img, 0, 0);
        drawn.current = k;
      }
    } else {
      const v = opts.video.current;
      if (v && Number.isFinite(v.duration) && v.duration > 0 && !v.seeking) {
        const want = Math.min(v.duration - 0.05, shown.current * v.duration);
        if (Math.abs(v.currentTime - want) > 1 / 48) v.currentTime = want;
      }
    }
    if (shown.current !== target.current) raf.current = requestAnimationFrame(frame);
  };

  kick.current = () => { if (!raf.current) raf.current = requestAnimationFrame(frame); };

  useMotionValueEvent(progress, 'change', (p) => {
    target.current = Math.min(1, Math.max(0, p));
    if (!raf.current) raf.current = requestAnimationFrame(frame);
  });
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return { near, kick: () => kick.current() };
}

/** HH:MM:SS:FF at 24 frames a second, like a film's timecode. */
export function timecode(t: number): string {
  const f = Math.floor((t % 1) * 24);
  const s = Math.floor(t);
  return `00:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
}
