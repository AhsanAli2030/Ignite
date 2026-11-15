'use client';

import { useSyncExternalStore } from 'react';

/**
 * One switch for every clip on the page: a visitor who pauses the motion pauses all of it (WCAG 2.2.2 asks for a way to
 * stop anything that moves on its own for more than five seconds). The clips that are mounted are counted, so the
 * switch is only on a page with something to pause; the ones on (or near) the screen are counted too, so it shows only
 * while one is there, and stays out of the way over calm sections and the footer.
 */
let paused = false;
let clips = 0;
let near = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const motionStore = {
  subscribe(l: () => void) { listeners.add(l); return () => listeners.delete(l); },
  paused: () => paused,
  clips: () => clips,
  near: () => near,
  setPaused(p: boolean) { paused = p; emit(); },
  /** A clip came onto the page; the return removes it again. */
  register() { clips++; emit(); return () => { clips = Math.max(0, clips - 1); emit(); }; },
  /** A clip came on or near the screen; the return says it left. */
  arrive() { near++; emit(); return () => { near = Math.max(0, near - 1); emit(); }; },
};

export const usePaused = () => useSyncExternalStore(motionStore.subscribe, motionStore.paused, () => false);
export const useClipCount = () => useSyncExternalStore(motionStore.subscribe, motionStore.clips, () => 0);
export const useClipsNear = () => useSyncExternalStore(motionStore.subscribe, motionStore.near, () => 0);
