import type { QueryClient } from '@tanstack/react-query';

/** Who was last signed in on this tab (session storage: it goes with the tab). */
const WHO = 'studio.person';

/**
 * Everything the last person left in this tab, gone before the next one sees a frame: what was read for them (the query cache, which would
 * show their projects to the next person until its first poll), their words and drafts (`studio.words.*`, `studio.queued.*`, `studio.unsent.*`,
 * the Settings draft: session storage) and the "seen" marks of their inboxes (local storage). What belongs to the browser (theme, panes, detail) stays.
 */
export function forgetPerson(qc: QueryClient) {
  void qc.cancelQueries();   // a read on its way would put its answer back after the clear
  qc.clear();
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith('studio.')) sessionStorage.removeItem(k);
    for (const k of Object.keys(localStorage)) if (k.startsWith('studio.inbox.seen.')) localStorage.removeItem(k);
  } catch { /* storage is off: there is nothing kept */ }
}

/**
 * A sign-in. When it is not the person who was last here (their session ended, or they left without signing out), what that person left goes
 * too; the same person's words outlive a session that expired, which is the point of keeping them.
 */
export function arrived(qc: QueryClient, id: string) {
  try {
    const was = sessionStorage.getItem(WHO);
    if (was && was !== id) forgetPerson(qc);
    sessionStorage.setItem(WHO, id);
  } catch { /* storage is off */ }
}
