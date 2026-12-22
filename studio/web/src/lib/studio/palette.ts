import { reducedMotion } from '@/lib/reduced-motion';
/**
 * Which room Studio is in (docs/superpowers/specs/2026-11-18-character-palettes-design.md §2): each character brings a palette, set on
 * `<html data-palette>`; Kiln's own (Cinder's) is no attribute. No `'use client'` and no imports: the server layout needs the values, and
 * `character.ts` (a client module) would hand it client references.
 */
export const CHARACTERS = ['gather', 'bisque', 'flare', 'cinder'] as const;
export type Character = (typeof CHARACTERS)[number];
/** What the picker offers and what a stored `studio-character` may name (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.1). Cinder is a character the page can be in (the older switch, or no 3D), not a choice. */
export const CHOOSABLE = ['gather', 'bisque', 'flare'] as const;
export type Choosable = (typeof CHOOSABLE)[number];
export const CHARACTER_KEY = 'studio-character';
/** The older switch: `'cinder'` there keeps the creature off every page, and still does until a character is chosen. */
export const BODY_KEY = 'studio-body';
export const DEFAULT_CHARACTER: Character = 'flare';

export type Palette = 'kiln' | 'gather' | 'bisque' | 'flare';
export const PALETTE_OF: Record<Character, Palette> = { gather: 'gather', bisque: 'bisque', flare: 'flare', cinder: 'kiln' };

/**
 * `readCharacter` (character.ts) as a script for the page's head, built from the same constants so the two cannot drift: the room is set before the first paint.
 * The order is the rule: a stored choosable value, else Cinder where the older switch says so, else the default (Flare). A stored `clinker` or `cinder` (or anything else) is not a choice.
 */
export const PALETTE_INIT = `try{var c=localStorage.getItem(${JSON.stringify(CHARACTER_KEY)});if(${JSON.stringify(CHOOSABLE)}.indexOf(c)<0)c=localStorage.getItem(${JSON.stringify(BODY_KEY)})==='cinder'?'cinder':${JSON.stringify(DEFAULT_CHARACTER)}}catch(e){c=${JSON.stringify(DEFAULT_CHARACTER)}}var p=${JSON.stringify(PALETTE_OF)}[c];if(p!=='kiln')document.documentElement.dataset.palette=p`;

/** The last palette asked for (before the page asks: what <html> carries). Recorded when asked, not when drawn: a cross-fade draws a moment later. */
let asked: Palette | undefined;

/**
 * Puts the page in `p`'s room. With `fade`, the change is a cross-fade (`document.startViewTransition`, timed in globals.css) where the browser can and the person
 * has not asked for less motion; otherwise it is at once. Asking for the room the page is already in does nothing: that is what lets the page that chose say so
 * (with `fade`) before its listener hears the same choice, and what keeps a quick run of choices ending on the last.
 */
export function applyPalette(p: Palette, fade = false): void {
  const root = document.documentElement;
  if (p === (asked ??= (root.dataset.palette as Palette | undefined) ?? 'kiln')) return;
  asked = p;
  const set = () => { if (p === 'kiln') delete root.dataset.palette; else root.dataset.palette = p; };
  if (fade && document.startViewTransition && !reducedMotion()) document.startViewTransition(set);
  else set();
}
