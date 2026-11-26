/**
 * A run's Builds as one picture, as they stood at a moment: the newest Build that had started (its stage, agents, look,
 * end) over the pages of every Build before it — so a build that was continued keeps the pages its first Build wrote
 * until the new one takes each of them up, and a replay during the first Build shows the first Build's pages.
 * And the look as the run has it (`withLook`): the Spec's own, else the one the job that prepares the look made after Approve.
 */
import type { StoredJobEvent } from 'studio-shared';
import { foldBuild, type BuildPage, type BuildState } from '@/components/studio/build/build-state';
import type { SpecState } from '@/lib/studio/spec-state';
import { atOf, visibleCount } from './timeline';
import type { JobEvents } from './types';

type Ev<T extends StoredJobEvent['type']> = Extract<StoredJobEvent, { type: T }>;

/**
 * The Spec with the look the job that prepares it made at or after the Approve and by `abs` (ms since epoch), where the Spec has none yet (2026-11-26 film
 * plan §A.1): a Brief approved while its look was still being made gets that look first on that job (its `spec.look`, its `spec.direction`), seconds before
 * the job ends and writes it into the Brief, and before the Spec tells it as its own. Drawn from then, so the Look plays on its real colours and type.
 */
export function withLook(spec: SpecState, look: JobEvents | null, t0: number, abs: number): SpecState {
  if (!look || (spec.look && spec.direction)) return spec;
  let design: Ev<'spec.look'> | null = null, direction: Ev<'spec.direction'> | null = null;
  for (const e of look.events) {
    const at = atOf(e);
    if (at > abs) break;
    if (at < t0) continue;
    if (e.type === 'spec.look') design = e as Ev<'spec.look'>;
    else if (e.type === 'spec.direction') direction = e as Ev<'spec.direction'>;
  }
  if (!design && !direction) return spec;
  return {
    ...spec,
    look: spec.look ?? (design ? { design: design.design, direction: design.direction, art: design.art } : null),
    direction: spec.direction ?? (direction ? { summary: direction.summary, fromPerson: direction.fromPerson, facets: direction.facets, source: direction.source } : null),
  };
}

/** How many of the look job's events (at or after the Approve) had happened at `abs`: what `withLook` reads, in a word. */
export const lookSeen = (look: JobEvents | null, abs: number) => (look ? visibleCount(look.events, abs) : 0);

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
