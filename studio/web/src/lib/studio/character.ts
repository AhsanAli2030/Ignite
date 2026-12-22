'use client';

/**
 * Which character is the person's (docs/superpowers/specs/2026-11-18-studio-characters-design.md §4): kept in this browser, read by the page's
 * character (hooks/use-cinder.ts) and chosen on /characters. `ponytail`: per browser, not per account; a column on the user is the upgrade if
 * people expect it to follow them to another device.
 */
import { useSyncExternalStore } from 'react';
import { applyPalette, BODY_KEY, CHARACTER_KEY, CHARACTERS, CHOOSABLE, DEFAULT_CHARACTER, PALETTE_OF, type Character, type Choosable } from './palette';

// the list, the keys and the default are palette.ts's (the page's head script reads them too); importers of this module keep these names
export { CHARACTERS, CHARACTER_KEY, CHOOSABLE, type Character, type Choosable };

export const isChoosable = (v: unknown): v is Choosable => (CHOOSABLE as readonly unknown[]).includes(v);

/**
 * The person's character: the one chosen (only Gather and Bisque can be: a stored `clinker` or `cinder` is not a choice), else Cinder where the older
 * switch says so, else the default (Flare). Storage that cannot be read: the default. The same rule, in the same order, as `PALETTE_INIT` (palette.ts).
 */
export function readCharacter(): Character {
  try {
    const v = localStorage.getItem(CHARACTER_KEY);
    if (isChoosable(v)) return v;
    return localStorage.getItem(BODY_KEY) === 'cinder' ? 'cinder' : DEFAULT_CHARACTER;
  } catch { return DEFAULT_CHARACTER; }
}

const subs = new Set<() => void>();
/** Told when the choice changes, here or in another tab. Returns how to stop being told. */
export function onCharacter(f: () => void): () => void {
  const other = (e: StorageEvent) => { if (e.key === CHARACTER_KEY || e.key === BODY_KEY || e.key === null) f(); };
  subs.add(f);
  window.addEventListener('storage', other);
  return () => { subs.delete(f); window.removeEventListener('storage', other); };
}

/** Makes `name` the person's character, everywhere this browser has Studio open. False when the browser would not keep it. */
export function chooseCharacter(name: Choosable): boolean {
  try {
    localStorage.setItem(CHARACTER_KEY, name);
    localStorage.removeItem(BODY_KEY);   // the choice is the one place it is said now
  } catch { return false; }
  applyPalette(PALETTE_OF[name], true);   // before the subscribers: the page's own listener then finds the room already asked for, so the cross-fade's first picture is the old room
  subs.forEach((f) => f());
  return true;
}

export const useCharacter = (): Character => useSyncExternalStore(onCharacter, readCharacter, () => DEFAULT_CHARACTER);
