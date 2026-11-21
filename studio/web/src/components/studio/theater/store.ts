'use client';

/**
 * What changes many times a second on the Build theater's canvas: the clock, when each thing is revealed, the app's
 * look once it is set, what each page writer has written. The canvas's nodes are laid out once; each one reads its own
 * phase from here (hidden → entering → settled), so a tick re-renders only what changes state.
 */
import { create } from 'zustand';
import type { DesignTokens } from 'studio-shared';
import type { BuildPage } from '@/components/studio/build/build-state';
import type { PageDraft } from '@/lib/studio/theater/types';

export type Phase = 'hidden' | 'enter' | 'settled';

export type StageState = {
  /** ms since the Approve */
  t: number;
  /** when each thing appears (ms since the Approve), by its key (table:Order, state:orderFlow:PAID, page:home, …) */
  reveal: Record<string, number>;
  reduced: boolean;
  /** the app's look: drawn in once the look scene has washed it on */
  design: DesignTokens | null;
  accent: boolean;
  /** the page cards have grown into browser frames */
  grown: boolean;
  mapPhase: 'waiting' | 'drafting' | 'frame' | 'mapping' | 'mapped';
  pages: Record<string, BuildPage>;
  drafts: Record<string, PageDraft>;
  /** page id → when its sections were mapped (ms since the Approve) */
  mapped: Record<string, number>;
  /** machine key → the states along its happy path, for the token */
  paths: Record<string, string[]>;
  focus: string | null;
  /** what the look agent is weighing right now (live only) */
  thinking: string | null;
  /** page id → the mapper mapping it now ("Mapper 3") */
  mappers: Record<string, string>;
};

export const useStage = create<StageState>(() => ({
  t: 0, reveal: {}, reduced: false, design: null, accent: false, grown: false, mapPhase: 'waiting', pages: {}, drafts: {}, mapped: {}, paths: {}, focus: null, thinking: null, mappers: {},
}));

/** How long a thing counts as "just arrived" (its entrance plays), in ms. */
export const ENTER_MS = 1400;

export function phaseOf(s: Pick<StageState, 't' | 'reveal'>, key: string): Phase {
  const at = s.reveal[key];
  if (at === undefined || !Number.isFinite(at) || s.t < at) return 'hidden';
  return s.t - at < ENTER_MS ? 'enter' : 'settled';
}

/** A node's phase, re-rendering only when it changes. */
export const usePhase = (key: string) => useStage((s) => phaseOf(s, key));

/** Whether `key` was revealed within the last `ms` (a highlight that fades on its own). */
export const useFresh = (key: string, ms = 1800) => useStage((s) => {
  const at = s.reveal[key];
  return at !== undefined && s.t >= at && s.t - at < ms;
});
