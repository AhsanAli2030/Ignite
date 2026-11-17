'use client';

/**
 * What is carried on Home: one tile or row at a time, the two places it can be dropped (Gather, the archive tray) and where a
 * released one lands. A tile's own hand (use-tile-hand.ts) writes it; the list reads it, to hold still while something is in the air.
 */
import { useSyncExternalStore } from 'react';
import { LIVE_HIT } from '@/hooks/use-cinder';
import type { Project } from '@/lib/mock/studio/schemas';

export type Over = 'gather' | 'tray' | null;
/** `archived`: it is a row of the Archived list (it can be dragged out, not onto the tray). `over`: the target it is over now. */
export type Carried = { slug: string; archived: boolean; over: Over };

let carried: Carried | null = null;
const subs = new Set<() => void>();
const publish = (c: Carried | null) => { carried = c; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useCarried = () => useSyncExternalStore(subscribe, () => carried, () => null);

export const carry = {
  begin: (slug: string, archived: boolean) => publish({ slug, archived, over: null }),
  over: (over: Over) => { if (carried && carried.over !== over) publish({ ...carried, over }); },
  end: () => { if (carried) publish(null); },
  now: () => carried,
};

/**
 * The tile under the pointer, as it was when the pointer came: while the pointer is on it the list says nothing new about it (a build that ends under
 * the pointer neither changes its picture nor takes it to another group). `latest`: what the list holds now, so that the pointer going knows whether
 * something waits to be shown (`released` changes then, and the list draws again).
 */
let pinned: Project | null = null;
let latest: Project[] = [];
let released = 0;
const hubs = new Set<() => void>();
export const hoverTile = (p: Project | null) => {
  const was = pinned;
  pinned = p;
  if (!p && was && latest.find((x) => x.slug === was.slug) !== was) { released++; hubs.forEach((f) => f()); }
};
export const pinnedProject = () => pinned;
export const knowList = (list: Project[]) => { latest = list; };
export const useReleased = () => useSyncExternalStore((f) => { hubs.add(f); return () => { hubs.delete(f); }; }, () => released, () => 0);

/**
 * Where a tile was drawn when it was let go, and how fast it was going, for the tile that is home now (the same one, or the one the
 * list made again because the project moved to another group while it was in the air): it springs from there. Taken once.
 */
export type Landing = {
  slug: string; name: string;
  /** Where the corner of the tile's box was carried to (screen px), and how fast it was going. */
  left: number; top: number; vx: number; vy: number;
  /** How the tile was held: shrunk by `k`, swung by `rot` degrees, about `origin` (the point it was taken by, in its own box). */
  k: number; rot: number; origin: [number, number] | null;
};
let landing: Landing | null = null;
export const land = (l: Landing | null) => { landing = l; };
export const landingOf = (slug: string) => (landing?.slug === slug ? landing : null);
export const takeLanding = (slug: string) => { const l = landingOf(slug); if (l) landing = null; return l; };
export const pendingLanding = () => landing;

const GATHER_MIN = 112;   // px: the least the place a tile is dropped on the character measures each way (the part of it that shows, where it peeks, can be a few px tall)
/** Where a tile is dropped on the character, on screen: the box of its hit area (the creature's layer or Cinder's, whichever is shown), made at least GATHER_MIN each way. */
export function gatherBox(): { left: number; top: number; right: number; bottom: number } | null {
  for (const el of document.querySelectorAll<HTMLElement>(LIVE_HIT)) {
    const layer = el.closest<HTMLElement>('.k-cinder-layer, .k-creature-layer');
    const r = el.getBoundingClientRect();
    if (!layer || layer.hidden || r.width <= 0 || r.height <= 0) continue;
    const mx = Math.max(0, (GATHER_MIN - r.width) / 2), my = Math.max(0, (GATHER_MIN - r.height) / 2);
    return { left: r.left - mx - 8, top: r.top - my - 8, right: r.right + mx + 8, bottom: r.bottom + my + 8 };
  }
  return null;
}

type Box = { left: number; top: number; right: number; bottom: number };
const inside = (r: Box, x: number, y: number, m: number) => x > r.left - m && x < r.right + m && y > r.top - m && y < r.bottom + m;
export const trayBox = () => document.querySelector('.s-tray')?.getBoundingClientRect() ?? null;

/** The target at a point of the screen: Gather, the tray (a row of the Archived list is already there), or none. */
export function targetAt(x: number, y: number, archived: boolean): Over {
  const g = gatherBox();
  if (g && inside(g, x, y, 0)) return 'gather';
  const t = !archived && trayBox();
  return t && inside(t, x, y, 8) ? 'tray' : null;
}

/** The first target a throw reaches: from where it was let go toward where it would stop (the target at the end of its flight, or one it flies through). */
export function targetOnWay(x0: number, y0: number, x1: number, y1: number, archived: boolean): Over {
  for (let i = 1; i <= 32; i++) {
    const hit = targetAt(x0 + ((x1 - x0) * i) / 32, y0 + ((y1 - y0) * i) / 32, archived);
    if (hit) return hit;
  }
  return null;
}
