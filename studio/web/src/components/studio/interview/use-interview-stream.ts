'use client';

import { useEffect, useRef, useState } from 'react';
import type { BriefPatch, InterviewEvent, InterviewQuestion } from 'studio-shared';
import { followInterview } from '@/lib/studio/api';

/** What a running interview has shown so far: Studio's read-back, the things it noted, the questions written. */
export type LiveInterview = {
  say: string;
  noted: string[];
  questions: InterviewQuestion[];
  patches: BriefPatch[];
  /** The round's form or the end of the interview is in (the page then reads the saved messages). */
  ended: boolean;
  error: string | null;
};

const EMPTY: LiveInterview = { say: '', noted: [], questions: [], patches: [], ended: false, error: null };

function apply(s: LiveInterview, e: InterviewEvent): LiveInterview {
  switch (e.type) {
    case 'say': return { ...s, say: s.say + e.text };
    case 'noted': return s.noted.includes(e.text) ? s : { ...s, noted: [...s.noted, e.text] };
    case 'question': {
      const qs = [...s.questions];
      qs[e.index] = e.question;
      return { ...s, questions: qs.filter(Boolean) };
    }
    case 'retract': return { ...s, questions: [] };
    case 'brief.patch': return { ...s, patches: [...s.patches, { path: e.path, value: e.value }] };
    case 'questions': return { ...s, questions: e.questions, ended: true };
    case 'interview.done': return { ...s, ended: true };
    case 'error': return { ...s, error: e.message, ended: true };
    default: return s;
  }
}

/**
 * Follows a project's interview while Studio works on it (`active`), replaying what the run has shown so far, so a
 * reload mid-run picks up where it was. Events are applied once per animation frame. `onEnd` runs when the round's
 * form or the end of the interview arrives.
 */
export function useInterviewStream(slug: string, active: boolean, onEnd?: () => void): LiveInterview {
  const [live, setLive] = useState<LiveInterview>(EMPTY);
  const ended = useRef(onEnd);
  ended.current = onEnd;

  useEffect(() => {
    if (!active) return;
    const ctrl = new AbortController();
    let state = EMPTY;
    let frame = 0;
    const flush = () => { frame = 0; setLive(state); };
    setLive(EMPTY);
    (async () => {
      // a run may still be starting when the page asks: follow again until it is in, or the page stops looking
      for (let tries = 0; tries < 40 && !ctrl.signal.aborted && !state.ended; tries++) {
        // each follow replays the run from its start: rebuild from it rather than add to what was shown
        state = EMPTY;
        try {
          for await (const e of followInterview(slug, ctrl.signal)) {
            state = apply(state, e);
            if (!frame) frame = requestAnimationFrame(flush);
          }
        } catch {
          if (ctrl.signal.aborted) return;
        }
        if (state.ended) break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (frame) cancelAnimationFrame(frame);
      flush();
      if (state.ended && !ctrl.signal.aborted) ended.current?.();
    })();
    return () => { ctrl.abort(); if (frame) cancelAnimationFrame(frame); };
  }, [slug, active]);

  return active ? live : EMPTY;
}
