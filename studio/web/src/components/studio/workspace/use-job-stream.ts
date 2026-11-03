'use client';

/**
 * A job's events, replayed and then live, batched to one render a frame. A finished job's events are kept for the
 * session, so reopening a turn's details doesn't fetch them again. `thinking`: the agent's reasoning summaries
 * (live only, never stored), one per turn of its own.
 */
import { useEffect, useRef, useState } from 'react';
import type { LiveEvent, StoredJobEvent } from 'studio-shared';
import { subscribeJob } from '@/lib/studio/api';

const finished = new Map<string, StoredJobEvent[]>();

export type JobStream = { events: StoredJobEvent[]; thinking: string[]; loaded: boolean };
const EMPTY: JobStream = { events: [], thinking: [], loaded: false };

/** `onEvent`: each stored event as it arrives (replayed ones too), with every event so far. */
export function useJobStream(id: string | null, onEvent?: (e: StoredJobEvent, all: StoredJobEvent[]) => void): JobStream {
  const [state, setState] = useState<{ id: string | null } & JobStream>({ id: null, ...EMPTY });
  const handler = useRef(onEvent);
  useEffect(() => {
    handler.current = onEvent;
  });

  useEffect(() => {
    if (!id) return;
    const kept = finished.get(id);
    if (kept) {
      const t = setTimeout(() => setState({ id, events: kept, thinking: [], loaded: true }), 0);
      return () => clearTimeout(t);
    }
    const all: StoredJobEvent[] = [];
    const seen = new Set<number>();
    let thinking: string[] = [];
    let frame = 0;
    const flush = () => {
      frame = 0;
      setState({ id, events: [...all], thinking: [...thinking], loaded: true });
    };
    const later = () => {
      frame ||= requestAnimationFrame(flush);
    };
    const stop = subscribeJob(
      id,
      (e) => {
        if (seen.has(e.seq)) return;
        seen.add(e.seq);
        all.push(e);
        if (e.type === 'done') finished.set(id, [...all]);
        handler.current?.(e, all);
        later();
      },
      (e: LiveEvent) => {
        if (e.type !== 'change.thinking' || !e.text.trim()) return;
        // the summary of the current turn grows; a new turn starts a new one
        const last = thinking.at(-1);
        thinking = last && e.text.startsWith(last.slice(0, 40)) ? [...thinking.slice(0, -1), e.text] : [...thinking, e.text];
        later();
      },
    );
    return () => {
      stop();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [id]);

  return state.id === id ? state : EMPTY;
}
