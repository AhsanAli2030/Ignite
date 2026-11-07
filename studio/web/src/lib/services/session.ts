/**
 * The session's one refresh, shared by Studio's data hooks and the kit apiClient. Refreshing rotates the
 * refresh token, so two refreshes at once would let one win and sign the other out: here every refresh
 * waits its turn (a Web Lock, across tabs too), and a request that went out before the session was last
 * renewed — in this tab or another — is simply sent again.
 */
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3201';
const RENEWED = 'studio-session-renewed';

/** `renewed`: send the request again. `signed-out`: the server has no session for you. `unreachable`: try later. */
export type Renewal = 'renewed' | 'signed-out' | 'unreachable';

let inFlight: Promise<Renewal> | null = null;

const renewedAt = () => Number(localStorage.getItem(RENEWED) ?? 0);

function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  return navigator.locks ? (navigator.locks.request('studio-session', fn) as Promise<T>) : fn();
}

async function refresh(): Promise<Renewal> {
  try {
    const r = await fetch(`${API}/apis/v1/auth/refresh`, { method: 'POST', credentials: 'include' });
    if (r.ok) return 'renewed';
    // only the server saying no ends the session; a restarting or unreachable API is not a sign-out
    return r.status === 401 || r.status === 403 ? 'signed-out' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

/** After a 401 to a request sent at `sentAt` (ms): renew the session if it still needs it. */
export function renewSession(sentAt: number): Promise<Renewal> {
  if (typeof window === 'undefined') return Promise.resolve('signed-out');
  if (renewedAt() > sentAt) return Promise.resolve('renewed');
  inFlight ??= inTurn(async () => {
    if (renewedAt() > sentAt) return 'renewed' as const;
    const out = await refresh();
    if (out === 'renewed') localStorage.setItem(RENEWED, String(Date.now()));
    return out;
  }).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/**
 * Where to go once signed in again: the `?next=` of a sign-in link, only when it is a path inside Studio (never another site,
 * never the sign-in page itself).
 */
export function returnPath(raw: string | null | undefined): string | null {
  if (!raw || raw[0] !== '/' || raw[1] === '/' || /[\u0000-\u001f\\]/.test(raw) || /^\/login(?:[/?#]|$)/.test(raw)) return null;
  return raw;
}

/** The sign-in address that brings the person back to `from` (the page they are on) afterwards. Home needs no return path. */
export function signInHref(from: string = `${location.pathname}${location.search}`): string {
  const back = returnPath(from);
  return back && back !== '/' ? `/login?next=${encodeURIComponent(back)}` : '/login';
}
