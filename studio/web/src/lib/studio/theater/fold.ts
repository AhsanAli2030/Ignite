/**
 * A run's Builds as one picture, as they stood at a moment: the newest Build that had started (its stage, agents, look,
 * end) over the pages of every Build before it — so a build that was continued keeps the pages its first Build wrote
 * until the new one takes each of them up, and a replay during the first Build shows the first Build's pages.
 */
import { foldBuild, type BuildPage, type BuildState } from '@/components/studio/build/build-state';
import { atOf, visibleCount } from './timeline';
import type { JobEvents } from './types';

export function foldBuilds(builds: JobEvents[], abs: number): BuildState | null {
  const started = builds.filter((b) => b.events.length && atOf(b.events[0]) <= abs);
  if (!started.length) return null;
  const states = started.map((b) => foldBuild(b.events.slice(0, visibleCount(b.events, abs))));
  const last = states[states.length - 1];
  if (states.length === 1) return last;
  const pages = new Map<string, BuildPage>();
  for (const s of states) {
    for (const p of s.pages) {
      const prev = pages.get(p.id);
      // a newer Build lists every page as planned first: the older one's state stands until it takes the page up
      if (prev && prev.state && (!p.state || p.state === 'planned')) continue;
      // a page the newer Build restored as it was keeps its picture; one being written again shows what is written
      pages.set(p.id, p.state === 'ready' && !p.shot && prev?.shot ? { ...p, shot: prev.shot, shotPath: prev.shotPath } : p);
    }
  }
  return { ...last, pages: [...pages.values()] };
}

/** How many events of all the run's Builds had happened at `abs`: what the picture above is made of. */
export const buildsSeen = (builds: JobEvents[], abs: number) => builds.reduce((n, b) => n + visibleCount(b.events, abs), 0);
