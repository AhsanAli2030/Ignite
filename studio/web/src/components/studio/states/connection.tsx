'use client';

import { useSyncExternalStore } from 'react';
import { Notice, NoticeSlot } from '@/components/kiln/notice';
import './states.css';

const subscribe = (f: () => void) => {
  window.addEventListener('online', f);
  window.addEventListener('offline', f);
  return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
};

/** Whether the browser says it is online. */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);

export const OFFLINE_SENTENCE = 'You’re offline. Studio carries on when you’re back.';

/**
 * The browser is offline: one sentence in the flow of the screen's own notices (it pushes what is under it down, and covers nothing), in a live region that is
 * always there so that it is announced when it arrives. The screen keeps working (what is typed stays, and what is sent says it didn’t go), and the
 * sentences about data that may be out of date give way to this one, which is the cause. It goes when the connection is back, and the screens read again by
 * themselves (`refetchOnReconnect`).
 */
export function ConnectionNote() {
  const online = useOnline();
  return (
    <div className="s-note" aria-live="polite">
      <NoticeSlot open={!online}><Notice kind="warning" className="s-note__item">{OFFLINE_SENTENCE}</Notice></NoticeSlot>
    </div>
  );
}
