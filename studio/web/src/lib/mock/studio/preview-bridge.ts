import { studioPoint } from './studio-point';

/**
 * The app's side of Studio's preview link in the prototype's two mock previews (the Harbour app, the mock website): what a real app's
 * `studio-bridge.tsx` does, version 4 (workspace/bridge.ts is Studio's side, and has the message list). It answers Studio's hello with its page,
 * `v: 4` and who is signed in (`who`), goes where it is asked, reloads when told, signs in and out when asked (an app: it keeps the email for the tab, as a
 * session, and checks no password but an empty one; the website has no sign-in and says so), and hands the rest (aiming, picking, outlines, pins,
 * scrolling) to `studioPoint`, the file a real app runs too.
 *
 * `bridgeMain` is written as a function so it is checked like any code, and sent to the page as its own source, after `studioPoint`'s: it uses nothing outside itself.
 * `studioPoint` is its second argument, not an import it names (a bundler rewrites the name of an import, and the page has no such name).
 */
function bridgeMain(base: string, start: typeof studioPoint, accounts: boolean) {
  const TRUST = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  const WHO = 'studio-mock-preview-who';
  const ancestors = (location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
  let parentOrigin: string | null = null;
  for (const o of [ancestors && ancestors[0], document.referrer && new URL(document.referrer).origin]) if (o && TRUST.test(o)) { parentOrigin = o; break; }
  const at = () => (location.pathname.slice(base.length) || '/') + location.search;
  const who = () => { try { return (accounts && sessionStorage.getItem(WHO)) || ''; } catch { return ''; } };
  const tell = (type: string, extra?: Record<string, unknown>) => { if (parent !== window && parentOrigin) parent.postMessage({ source: 'studio-app', type, ...extra }, parentOrigin); };
  const point = start(tell);
  addEventListener('message', (e) => {
    const m = e.data;
    if (e.source !== parent || !TRUST.test(e.origin) || !m || m.source !== 'studio') return;
    if (m.type === 'hello') { parentOrigin = e.origin; tell('ready', { path: at(), v: 4, who: who() }); return; }
    if (e.origin !== parentOrigin) return;
    if (m.type === 'navigate') { if (typeof m.path === 'string' && m.path[0] === '/' && m.path[1] !== '/') location.href = base + m.path; }
    else if (m.type === 'refresh') location.reload();
    else if (m.type === 'signIn' || m.type === 'signOut') {
      const answer = m.type === 'signIn' ? 'signedIn' : 'signedOut', n = typeof m.n === 'number' ? { n: m.n } : {};
      const to = typeof m.to === 'string' && m.to[0] === '/' && m.to[1] !== '/' && m.to.indexOf('\\') < 0 && m.to.length <= 2048 ? m.to : '/';
      if (!accounts) { tell(answer, { ...n, ok: false, error: 'There is no sign-in here' }); return; }
      if (m.type === 'signIn' && !(typeof m.email === 'string' && m.email && typeof m.password === 'string' && m.password)) { tell(answer, { ...n, ok: false, error: 'An email and a password are needed' }); return; }
      try { if (m.type === 'signIn') sessionStorage.setItem(WHO, String(m.email).slice(0, 320)); else sessionStorage.removeItem(WHO); } catch { /* storage is off: the prototype forgets who it was */ }
      tell(answer, { ...n, ok: true, path: to });
      location.replace(base + to);
    }
    else point.handle(m);
  });
  addEventListener('DOMContentLoaded', () => tell('ready', { path: at(), v: 4, who: who() }));
}

/**
 * The script a mock preview page carries: `studioPoint`'s source, then `bridgeMain` run with it. `base`: where the preview's pages are served from (its paths
 * are told to Studio without it); `accounts`: it is an app people sign in to (the website is not).
 */
export const previewBridge = (base: string, opts: { accounts?: boolean } = {}) =>
  `<script>(()=>{const point=${studioPoint.toString()};(${bridgeMain.toString()})(${JSON.stringify(base)},point,${opts.accounts ? 'true' : 'false'})})()</script>`;

/** A short stand-in for a manifest's revision: the same text gives the same hash. */
export const revOf = (text: string) => { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0; return h.toString(36); };
