'use client';

import { Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motionStore, useClipCount, useClipsNear, usePaused } from './motion';

/**
 * The page's one "pause the video" switch: fixed in a corner while any clip is playing on the page, by keyboard as by
 * pointer (bottom left on a wide screen, bottom right on a phone, clear of an opening's actions). It steps out of the
 * way while no clip is on or near the screen. Mounted by the clips themselves (into the body, once), so a writer never places it.
 */
export function MotionToggle() {
  const count = useClipCount();
  const near = useClipsNear();
  const paused = usePaused();
  const [focused, setFocused] = useState(false);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);
  if (!host || !count) return null;
  // out of the way while no clip is on screen (a calm section, the footer), but never while it has the keyboard
  const away = !near && !focused;
  return createPortal(
    <button
      type="button"
      data-tone="cinema"
      data-motion-toggle=""
      onClick={() => motionStore.setPaused(!paused)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      aria-pressed={paused}
      aria-hidden={away || undefined}
      tabIndex={away ? -1 : undefined}
      data-away={away ? '' : undefined}
      // on a phone, the right-hand corner: the actions of an opening sit at the left, on the bottom of the screen
      className="kit-motion-toggle fixed bottom-4 right-4 z-40 transition-[opacity,translate] duration-300 data-[away]:pointer-events-none data-[away]:translate-y-2 data-[away]:opacity-0 md:left-4 md:right-auto inline-flex items-center gap-2 rounded-full border border-rule bg-canvas/80 px-3 py-1.5 text-xs font-medium text-ink backdrop-blur-md"
    >
      {paused ? <Play className="size-3.5" aria-hidden="true" /> : <Pause className="size-3.5" aria-hidden="true" />}
      {paused ? 'Play video' : 'Pause video'}
    </button>,
    host,
  );
}

/** Only one switch on the page, however many clips ask for it. */
let mounted = false;
export function useMotionToggle(on: boolean) {
  const [mine, setMine] = useState(false);
  useEffect(() => {
    if (!on) return;
    const off = motionStore.register();
    if (!mounted) { mounted = true; setMine(true); }
    return () => { off(); };
  }, [on]);
  useEffect(() => () => { if (mine) mounted = false; }, [mine]);
  return mine;
}
