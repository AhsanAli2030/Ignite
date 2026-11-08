'use client';

import { useSyncExternalStore } from 'react';
import { Notice } from '@/components/kiln/notice';
import './states.css';

const subscribe = (f: () => void) => {
  window.addEventListener('online', f);
  window.addEventListener('offline', f);
  return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
};

/**
 * The browser is offline: one sentence over the top of whatever screen is open, which keeps working (what is typed stays, and what is sent
 * says it didn’t go). It goes when the connection is back, and the screens read again by themselves (react-query's reconnect).
 */
export function Connection() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  return (
    <div className="s-offline">
      {!online && <Notice kind="warning">You’re offline. Studio carries on when you’re back.</Notice>}
    </div>
  );
}
