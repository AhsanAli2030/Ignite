'use client';

/**
 * What the conversation's job hosts share (thread/plan.tsx, thread/build.tsx): the set of a project's runs with their
 * subscriptions, how long a replay's burst lasts, and Studio's line written in word by word.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { LiveEvent, StoredJobEvent, Target } from 'studio-shared';
import { StudioLine, type Think } from '@/components/kiln/msg';
import type { Job } from '@/lib/mock/studio/schemas';
import { subscribeJob } from '@/lib/studio/api';
import { readList, writeList } from '@/lib/use-kept-words';

/** A replay arrives in one burst: the first events, each within this long of the one before, were already there. */
export const BURST = 300;
/** An event this young happened just now (by its own timestamp), whatever burst it came in. */
export const FRESH_MS = 5000;
export const fresh = (e: { at: string }) => Date.now() - Date.parse(e.at) < FRESH_MS;

/**
 * The one subscription a job gets (the host's, made once): `onEvent` hears every event with `burst`, true while the events
 * are still the ones that were already there when the stream opened (a reload, a reconnect's replay). Returns what ends it.
 */
export function followJob(id: string, onEvent: (e: StoredJobEvent, burst: boolean) => void, onLive?: (e: LiveEvent) => void): () => void {
  let burst = true, timer = 0;
  const stop = subscribeJob(id, (e) => {
    if (burst) { clearTimeout(timer); timer = window.setTimeout(() => { burst = false; }, BURST); }
    onEvent(e, burst);
  }, onLive);
  return () => { clearTimeout(timer); stop(); };
}

/**
 * Words sent while Studio works: shown in the thread at once, sent when the stage they wait for is ready (`sent`), handed back
 * to the composer (`giveBack`, with what they pointed at) when it fails or is stopped. Several go as one. `latest` is what the effects that send read. `store`: where the words
 * that wait are kept (use-kept-words.ts `queuedKey`).
 */
export function useQueuedWords(giveBack: (text: string, target?: Target) => void, store?: string) {
  const [pending, setPending] = useState<{ texts: string[]; sent: boolean; /** What they pointed at: the last that did, when several go as one. */ target?: Target } | null>(null);
  // the words still waiting are kept in session storage (`store`), so a reload or a session that ends does not drop what the thread said it had taken
  useEffect(() => { if (store) writeList(store, pending && !pending.sent ? pending.texts : []); }, [pending, store]);
  const latest = useRef({ pending, giveBack });
  useLayoutEffect(() => { latest.current = { pending, giveBack }; });
  /** The stage failed or was stopped: words waiting for it go back to the composer. */
  const returnQueued = useCallback(() => {
    const q = latest.current.pending;
    if (!q || q.sent) return;
    setPending(null);
    latest.current.giveBack(q.texts.join('\n'), q.target);   // what they pointed at comes back with them
  }, []);
  const queue = useCallback((text: string, target?: Target) => {
    if (store) writeList(store, [...readList(store), text]);   // at once: not in the next effect
    setPending((q) => (q && !q.sent ? { texts: [...q.texts, text], sent: false, target: target ?? q.target } : { texts: [text], sent: false, target }));
  }, [store]);
  return { pending, setPending, latest, returnQueued, queue };
}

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
  each = (f: (run: R) => void) => { for (const x of this.all.values()) f(x.run); };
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

/** A line of Studio's: written in word by word when it arrives while you watch, as it is when it was already there. */
export function Line({ text, stream }: { text: string; stream: boolean }) {
  const [streams] = useState(stream);   // what a line was when it came is what it stays: it never starts again
  return streams ? <Streamed text={text} /> : <StudioLine text={text} />;
}

/**
 * A line of Studio's, written in word by word the first time it is said. `whole`: the words there when it mounts show as they
 * are, and only words added later are written in (a turn whose sentence arrives while you watch). `think`: its "Thought for".
 */
export function Streamed({ text, think, whole, tight }: { text: string; think?: Think; whole?: boolean; tight?: boolean }) {
  const words = text ? text.split(' ') : [];
  const [n, setN] = useState(() => (whole || matchMedia('(prefers-reduced-motion: reduce)').matches ? words.length : 0));
  useEffect(() => {
    if (n >= words.length) return;
    const t = window.setTimeout(() => setN(n + 1), 32);
    return () => clearTimeout(t);
  }, [n, words.length]);
  return <StudioLine text={words.slice(0, n).join(' ')} streaming={n < words.length} think={think} tight={tight} />;
}
