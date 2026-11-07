'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from '@/components/kiln/toast';

/**
 * A setting that applies as it changes: the control moves at once, writes go one at a time, and a flip made while one is on
 * its way is what gets written next, so the last one wins. Done, one toast for where it ended. A write that fails puts the
 * control back to what the server has, with one sentence (unless the person has flipped again: that is the answer).
 */
export function useAtOnce<T>(saved: T | undefined, write: (v: T) => Promise<unknown>, words: { done: (v: T) => string; failed: (e: unknown, still: T) => string }) {
  const [asked, setAsked] = useState<{ v: T } | null>(null);
  const latest = useRef<{ v: T } | null>(null);
  const running = useRef(false);
  const known = useRef(saved);
  useEffect(() => { known.current = saved; });

  const pump = async () => {
    running.current = true;
    let confirmed: { v: T } | null = { v: known.current as T };   // what the server has; null once a write failed (it may have landed)
    try {
      while (latest.current) {
        const sent = latest.current;
        if (!confirmed || !Object.is(confirmed.v, sent.v)) {
          try {
            await write(sent.v);
            confirmed = { v: sent.v };
          } catch (e) {
            const back = confirmed;
            confirmed = null;
            if (latest.current === sent) {
              latest.current = null;
              setAsked(null);
              toast.error(words.failed(e, (back ?? { v: known.current as T }).v));
            }
            continue;
          }
        }
        if (latest.current === sent) {
          latest.current = null;
          setAsked(null);
          toast.success(words.done(sent.v));
        }
      }
    } finally {
      running.current = false;
    }
  };
  const set = (v: T) => {
    latest.current = { v };
    setAsked({ v });
    if (!running.current) void pump();
  };
  return [asked ? asked.v : saved, set] as const;
}
