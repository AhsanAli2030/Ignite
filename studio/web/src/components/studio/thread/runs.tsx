'use client';

/**
 * What the conversation's job hosts share (thread/plan.tsx, thread/build.tsx): the set of a project's runs with their
 * subscriptions, how long a replay's burst lasts, and Studio's line written in word by word.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { StudioLine, type Think } from '@/components/kiln/msg';
import type { Job } from '@/lib/mock/studio/schemas';

/** A replay arrives in one burst: the first events, each within this long of the one before, were already there. */
export const BURST = 300;
/** An event this young happened just now (by its own timestamp), whatever burst it came in. */
export const FRESH_MS = 5000;
export const fresh = (e: { at: string }) => Date.now() - Date.parse(e.at) < FRESH_MS;

type Ticking = { subscribe: (f: () => void) => () => void; snapshot: () => number };
const noSub = () => () => {};
const zero = () => 0;
/** Re-renders on each tick of a run (anything with `subscribe` and `snapshot`); with no run, never. */
export const useTicks = (run: Ticking | null | undefined) => useSyncExternalStore(run?.subscribe ?? noSub, run?.snapshot ?? zero, run?.snapshot ?? zero);

/**
 * The project's runs of one kind (Plan, Build), one per job, each with its subscription. React reads the set through
 * `subscribe`, which says only what the frame needs (a run added, an outcome, a stop); each run's own ticks go to who shows them.
 */
export class Runs<R> {
  private all = new Map<string, { run: R; off: () => void }>();
  private subs = new Set<() => void>();
  private version = 0;
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.version;
  changed = () => { this.version++; this.subs.forEach((f) => f()); };
  get = (id: string) => this.all.get(id)?.run;
  /** Runs for the jobs that have none yet, in order: each starts from where the one before it left the map. */
  sync(jobs: Job[], make: (job: Job, prev: R | null, changed: () => void) => { run: R; off: () => void }) {
    let prev: R | null = null;
    for (const j of jobs) {
      const have = this.all.get(j.id);
      if (!have) { const x = make(j, prev, this.changed); this.all.set(j.id, x); prev = x.run; this.changed(); } else prev = have.run;
    }
  }
  close() { for (const x of this.all.values()) x.off(); this.all.clear(); }
}

/**
 * A line of Studio's, written in word by word the first time it is said. `whole`: the words there when it mounts show as they
 * are, and only words added later are written in (a turn whose sentence arrives while you watch). `think`: its "Thought for".
 */
export function Streamed({ text, think, whole }: { text: string; think?: Think; whole?: boolean }) {
  const words = text ? text.split(' ') : [];
  const [n, setN] = useState(() => (whole || matchMedia('(prefers-reduced-motion: reduce)').matches ? words.length : 0));
  useEffect(() => {
    if (n >= words.length) return;
    const t = window.setTimeout(() => setN(n + 1), 32);
    return () => clearTimeout(t);
  }, [n, words.length]);
  return <StudioLine text={words.slice(0, n).join(' ')} streaming={n < words.length} think={think} />;
}
