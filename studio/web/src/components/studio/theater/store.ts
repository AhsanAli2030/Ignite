'use client';

/**
 * What changes many times a second on the canvas: the clock, when each thing arrives, changes and leaves, the app's look
 * once it is set, what each page writer has written. The canvas's nodes are laid out once; each one reads its own phase
 * from here (hidden → entering → settled, or changing, or leaving), so a tick re-renders only what changes state. One canvas
 * on a page at a time: the store is the page's (the Brief view and the Build view never show two).
 */
import { create } from 'zustand';
import type { DesignTokens } from 'studio-shared';
import type { BuildPage } from '@/components/studio/build/build-state';
import type { Detail } from '@/lib/studio/detail';
import type { RoleBook } from '@/lib/studio/theater/roles';
import type { DbFrame, PageDraft } from '@/lib/studio/theater/types';

export type Phase = 'hidden' | 'enter' | 'change' | 'leave' | 'settled';

export type StageState = {
  /** the clock the times below are on (ms) */
  t: number;
  /** when each thing appears, by its key (table:Order, state:orderFlow:PAID, page:home, …); a key not here is shown */
  reveal: Record<string, number>;
  /** when each thing last changed (its roles, its columns, its name): it plays its change once */
  changed: Record<string, number>;
  /** when each thing that is no longer in the world started to leave: it fades (its line undraws), then the canvas drops it */
  leaving: Record<string, number>;
  reduced: boolean;
  detail: Detail;
  /** every role of the project, its colour's number and its name in words */
  roles: RoleBook;
  /** the app's look: drawn in once the look scene has washed it on */
  design: DesignTokens | null;
  accent: boolean;
  /** the page cards have grown into browser frames */
  grown: boolean;
  mapPhase: 'waiting' | 'drafting' | 'frame' | 'mapping' | 'mapped';
  pages: Record<string, BuildPage>;
  drafts: Record<string, PageDraft>;
  /** page id → when its sections were mapped */
  mapped: Record<string, number>;
  /** machine key → the states along its happy path, for the token */
  paths: Record<string, string[]>;
  focus: string | null;
  /** what the look agent is weighing right now (live only) */
  thinking: string | null;
  /** page id → the mapper mapping it now ("Mapper 3") */
  mappers: Record<string, string>;
  /** the app's database as the Build makes it (its card's steps, build-nodes.tsx): null where no run tells it (shown made) */
  db: DbFrame | null;
  /** What the person is looking at (the canvas's own, not the run's): the piece under the pointer, and the piece whose facts are open (pressed) */
  hover: string | null;
  open: string | null;
  /**
   * workflow key → the roles pressed on its card (who can do what), and the role the pointer is on (`peek`, until it is pressed or left): on a card's role,
   * or (`machine: '*'`) on a role named outside the canvas (the thread's role chips: the `studio:role-focus` event), shown on every workflow it acts in
   */
  roleFocus: Record<string, string[]>;
  peek: { machine: string; role: string } | null;
  /** Each workflow's moves (key, words, roles) and each state's roles (the roles of the moves in and out of it), from the world */
  roleMoves: Record<string, { key: string; label: string; roles: string[] }[]>;
  stateRoles: Record<string, string[]>;
};

export const useStage = create<StageState>(() => ({
  t: 0, reveal: {}, changed: {}, leaving: {}, reduced: false, detail: 'simple', roles: {}, design: null, accent: false, grown: false, mapPhase: 'waiting',
  pages: {}, drafts: {}, mapped: {}, paths: {}, focus: null, thinking: null, mappers: {}, db: null,
  hover: null, open: null, roleFocus: {}, peek: null, roleMoves: {}, stateRoles: {},
}));

/** The roles shown on a workflow's card: those pressed, and the one the pointer is on. None: the workflow is drawn as it is. */
export function activeRoles(s: Pick<StageState, 'roleFocus' | 'peek' | 'roleMoves'>, machine: string): string[] {
  const on = s.roleFocus[machine] ?? [], p = s.peek;
  // (a role named outside the canvas, by the workflow's own name for it: `FRONT_DESK` is its `FRONT_DESK`, `@owner` its `OWNER`)
  const same = (r: string) => p && r.replace(/^@/, '').toUpperCase() === p.role.replace(/^@/, '').toUpperCase();
  const role = !p ? null : p.machine === machine ? p.role : p.machine === '*' ? s.roleMoves[machine]?.flatMap((m) => m.roles).find(same) ?? null : null;
  return role && !on.includes(role) ? [...on, role] : on;
}
/** The roles a workflow shows, as one string (a selector's result that only changes when they do). */
export const useActiveRoles = (machine: string) => useStage((s) => activeRoles(s, machine).join('|'));

/** How long a thing counts as "just arrived" or "just changed" (its entrance or its change plays), in ms. */
export const ENTER_MS = 1400;
/** How long a thing takes to leave before the canvas drops it, in ms. */
export const LEAVE_MS = 700;

export function phaseOf(s: Pick<StageState, 't' | 'reveal' | 'changed' | 'leaving'>, key: string): Phase {
  const gone = s.leaving[key];
  if (gone !== undefined && s.t >= gone) return 'leave';
  const at = s.reveal[key];
  if (at !== undefined && (!Number.isFinite(at) || s.t < at)) return 'hidden';
  if (at !== undefined && s.t - at < ENTER_MS) return 'enter';
  const ch = s.changed[key];
  if (ch !== undefined && s.t >= ch && s.t - ch < ENTER_MS) return 'change';
  return 'settled';
}

/** A node's phase, re-rendering only when it changes. */
export const usePhase = (key: string) => useStage((s) => phaseOf(s, key));

/** Whether `key` arrived or changed within the last `ms` (a highlight that fades on its own). */
export const useFresh = (key: string, ms = 1800) => useStage((s) => {
  const at = Math.max(s.reveal[key] ?? -Infinity, s.changed[key] ?? -Infinity);
  return Number.isFinite(at) && s.t >= at && s.t - at < ms;
});

/** The classes a piece plays in a phase: its arrival (`enter`), its change, its leaving. */
export const phaseClass = (ph: Phase, enter: string) => (ph === 'enter' ? enter : ph === 'change' ? 'world-change' : ph === 'leave' ? 'world-leave' : undefined);
