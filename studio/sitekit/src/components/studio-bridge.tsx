'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { studioPoint } from './studio-point';

/**
 * The app's side of STUDIO's preview: when it runs inside Studio's frame, it says which page is open (so Studio's
 * page list follows clicks made inside the app) and goes to a page, or refreshes, when Studio asks (so the preview
 * follows the agent while it edits). Only paths cross, and only with a Studio on this machine (or the one
 * NEXT_PUBLIC_STUDIO_ORIGIN names); outside a frame it does nothing.
 *
 *   app → Studio  { source: 'studio-app', type: 'ready' | 'route', path, who }   (`ready` also says `v: 4`)
 *                 { source: 'studio-app', type: 'who', who }   (the person signed in changed, on the same page)
 *                 { source: 'studio-app', type: 'signedIn' | 'signedOut', n?, ok, path?, error? }
 *   Studio → app  { source: 'studio', type: 'hello' | 'navigate' | 'refresh', path? }
 *                 { source: 'studio', type: 'signIn', email, password, to?, n? } | { source: 'studio', type: 'signOut', to?, n? }
 *
 * `paints: true` (on `ready`) says it also tells when a page is really on screen: { type: 'painted', path }, once for each page it opens and again after every
 * hello (`whenPainted`). A page's address changes, and the bridge mounts, before the page is drawn; Studio's live window shows a page only after this.
 *
 * `hold` (Studio → app): Studio is about to sign its other frame in as someone else and keeps this one on screen as it is until that one is drawn. This one
 * stops hearing the other (the app's own tabs follow a sign-in through `storage` events) until it is loaded anew.
 *
 * `v: 3` says the app can be pointed into: every other message Studio sends goes to `studioPoint` (./studio-point.ts, which has the list), and what it says back
 * is posted here, to the Studio that said hello and no other.
 *
 * `v: 4` says it can be signed in as one of its demo people, and says who is (`who`: their email, '' when nobody is). `signIn` signs in through the app's own
 * sign-in (an app with accounts hands them to the bridge as `account`; a website has none, and answers that it has no sign-in), answers `signedIn` (with the `n`
 * it was asked with; `path`: where it goes now), then loads that page afresh: `to`, else the person's own first page. `signOut` the same, to `to` or the app's
 * home. The password comes only from the Studio that said hello, goes only to the app's own sign-in, and is never told back, kept or put in an address.
 */

/** What an answer to `signIn` or `signOut` is: the page to open now, or why it could not be done. */
export type StudioAnswer = { ok: true; to: string } | { ok: false; error: string };

/** The app's own accounts, as the bridge uses them (a generated app with sign-in passes them; a website has none). */
export type StudioAccount = {
  /** The email of the person signed in now, '' when nobody is. */
  who: () => string;
  /** Calls `changed` whenever the person signed in may have changed; returns what stops it. */
  watch: (changed: () => void) => () => void;
  /** Signs in with the app's own sign-in; ok: the page to open next (`to`, else the person's own first page). */
  signIn: (email: string, password: string, to?: string) => Promise<StudioAnswer>;
  /** Signs out; ok: the page to open next (`to`, else the app's home). */
  signOut: (to?: string) => Promise<StudioAnswer>;
};

const ALLOWED = process.env.NEXT_PUBLIC_STUDIO_ORIGIN;

function trusted(origin: string): boolean {
  if (ALLOWED) return origin === ALLOWED;
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

/** Studio's origin as the frame knows it on load (Studio also introduces itself with 'hello'). */
function parentOrigin(): string | null {
  const ancestors = (window.location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
  const fromAncestors = ancestors?.length ? ancestors[0] : null;
  if (fromAncestors && trusted(fromAncestors)) return fromAncestors;
  try {
    const ref = document.referrer ? new URL(document.referrer).origin : null;
    if (ref && ref !== window.location.origin && trusted(ref)) return ref;
  } catch {
    /* no usable referrer */
  }
  return null;
}

const here = () => `${window.location.pathname}${window.location.search}`;

/** A page of this app the frame may be sent to (its path, query and hash on this origin), or undefined for anything else. */
function pageOf(to: unknown): string | undefined {
  if (typeof to !== 'string' || !to.startsWith('/') || to.startsWith('//') || to.length > 2048) return undefined;
  try {
    const u = new URL(to, window.location.origin);
    return u.origin === window.location.origin ? `${u.pathname}${u.search}${u.hash}` : undefined;
  } catch {
    return undefined;
  }
}

/**
 * One part of the real site, alone, for Studio's Build page (a page card shows the section just written, the strip above the board the real
 * header): `?studio-part=header|footer|chrome|<section id>` hides everything else of the page with a style, so what shows is the site's own
 * render, in its own styles. Only in a frame Studio opened (never on the site itself, whatever its address says).
 */
const PART_STYLE_ID = 'studio-part-style';
function applyPart(inStudio: boolean, asked?: string | null) {
  document.getElementById(PART_STYLE_ID)?.remove();
  if (!inStudio) return;
  // (the address's on load; then what Studio asks for by message: a card keeps one frame of its page and moves between its parts in it)
  const part = asked !== undefined ? asked : new URLSearchParams(window.location.search).get('studio-part');
  // a card's frame (it was opened at a part, or is told one): the dev server's own badge is not part of the site
  const card = asked !== undefined || new URLSearchParams(window.location.search).has('studio-part');
  const quiet = card ? 'nextjs-portal{display:none!important}' : '';
  if (!part || !/^[a-z0-9-]{1,64}$/.test(part)) {
    if (quiet) { const q = document.createElement('style'); q.id = PART_STYLE_ID; q.textContent = quiet; document.head.appendChild(q); }
    return;
  }
  // what comes before the page's own content (the header, the skip link) and after it (the footer)
  const before = ':has(~ #main)', after = '#main ~ *';
  const hide = (sel: string) => `${sel}{display:none!important}`;
  const css = part === 'header' ? hide(`#main, ${after}`)
    : part === 'footer' ? hide(`${before}, #main`)
    : part === 'chrome' ? hide('#main')
    : `${hide(`${before}, ${after}`)}${hide(`[data-section]:not([data-section="${part}"])`)}`;
  const el = document.createElement('style');
  el.id = PART_STYLE_ID;
  el.textContent = `${css}${quiet}html{scroll-behavior:auto!important}`;
  document.head.appendChild(el);
  window.scrollTo(0, 0);
}

/**
 * A page card's frame (`?studio-card=1`): Studio draws each section's state over the page (the code of one being written in its own place), so the frame
 * says where every section is (its top and height on the page, the page's height and where it is scrolled to) whenever that changes, and scrolls where
 * Studio asks (`{ type: 'scroll', y }`). Sections are the page's `[data-section]` wrappers (display: contents: their children's box); each says whether it is
 * still its placeholder (`stub`).
 */
let cardWatch: (() => void) | null = null;
function watchCard(origin: string) {
  cardWatch?.();
  let queued = 0;
  const report = () => {
    queued = 0;
    const sections = [...document.querySelectorAll<HTMLElement>('[data-section]')].map((el) => {
      const kids = [...el.children] as HTMLElement[];
      const boxes = (kids.length ? kids : [el]).map((k) => k.getBoundingClientRect()).filter((r) => r.height > 0);
      if (!boxes.length) return null;
      const top = Math.min(...boxes.map((r) => r.top)) + window.scrollY, bottom = Math.max(...boxes.map((r) => r.bottom)) + window.scrollY;
      // `stub`: still the placeholder its writer's file replaces (Studio uncovers a section once its real one is on the page)
      return { id: el.getAttribute('data-section') ?? '', top: Math.round(top), height: Math.round(bottom - top), stub: !!el.querySelector('[data-studio-stub]') };
    }).filter(Boolean);
    window.parent.postMessage({ source: 'studio-app', type: 'sections', sections, scrollY: Math.round(window.scrollY), docH: document.documentElement.scrollHeight, viewH: window.innerHeight }, origin);
  };
  const soon = () => { if (!queued) queued = window.setTimeout(report, 150); };
  const ro = new ResizeObserver(soon);
  ro.observe(document.body);
  const mo = new MutationObserver(soon);
  mo.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('scroll', soon, { passive: true });
  // (the dev server's own badge is not part of the site)
  if (!document.getElementById('studio-card-style')) { const st = document.createElement('style'); st.id = 'studio-card-style'; st.textContent = 'nextjs-portal{display:none!important}'; document.head.appendChild(st); }
  report();
  cardWatch = () => { ro.disconnect(); mo.disconnect(); window.removeEventListener('scroll', soon); clearTimeout(queued); cardWatch = null; };
}

/** What a page shows while it is still on its way: skeletons, spinners, anything marked busy. */
const LOADING = '[aria-busy="true"], .animate-pulse, .animate-spin';
/** A mark smaller than this (px²) is decoration (a live dot), not a page loading. */
const SMALL = 200;
const PAINT_EVERY_MS = 200;
/** This many looks alike, one after another, and the page has settled. */
const PAINT_STILL = 3;
/** A page with its words on it that still shows something loading after this long is shown as it is: that part is its own. */
const PAINT_PATIENCE_MS = 12_000;
/** After this long nothing more is looked for: a page that is still blank is never said to be painted. */
const PAINT_GIVE_UP_MS = 90_000;

/** On screen: it has a size, it is within the window, and it is not hidden. */
function seen(el: Element, least = 1): boolean {
  const r = el.getBoundingClientRect();
  if (r.width * r.height < least || r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) return false;
  const css = window.getComputedStyle(el);
  return css.visibility !== 'hidden' && css.display !== 'none';
}

/** The page as it looks now, in a few figures (alike twice: nothing moved); null while it is still on its way. `patient`: stop minding what still loads. */
function drawn(patient: boolean): string | null {
  const root = document.querySelector('main') ?? document.body;
  const words = root.innerText.trim().length;
  const shapes = root.querySelectorAll('img, svg, canvas, input, button').length;
  if (words < 20 && !shapes) return null;
  if (!patient) {
    if (Array.from(document.querySelectorAll(LOADING)).some((el) => seen(el, SMALL))) return null;
    if (Array.from(document.images).some((i) => !i.complete && seen(i))) return null;
    if (document.fonts && document.fonts.status !== 'loaded') return null;
  }
  return `${words}:${shapes}:${document.body.scrollHeight}`;
}

/** Calls `done` once the page on screen is drawn and has settled; returns what stops waiting. */
function whenPainted(done: () => void): () => void {
  const from = Date.now();
  let before: string | null = null;
  let alike = 0;
  const timer = window.setInterval(() => {
    const waited = Date.now() - from;
    const now = drawn(waited >= PAINT_PATIENCE_MS);
    alike = now && now === before ? alike + 1 : 0;
    before = now;
    if (alike + 1 >= PAINT_STILL && now) {
      window.clearInterval(timer);
      done();
    } else if (waited >= PAINT_GIVE_UP_MS) window.clearInterval(timer);
  }, PAINT_EVERY_MS);
  return () => window.clearInterval(timer);
}

const NO_SIGN_IN: StudioAnswer = { ok: false, error: 'There is no sign-in here' };

export function StudioBridge({ account }: { account?: StudioAccount } = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const parent = React.useRef<string | null>(null);
  /** Who is signed in, as the bridge last read the accounts (for the route effect, which runs on its own). */
  const whoNow = React.useRef<() => string>(() => '');
  const painting = React.useRef<() => void>(() => {});
  /** Says `painted` for the page open now, once it is drawn (a wait for an earlier page is dropped). */
  const paint = React.useCallback(() => {
    painting.current();
    painting.current = whenPainted(() => {
      if (parent.current) window.parent.postMessage({ source: 'studio-app', type: 'painted', path: here() }, parent.current);
    });
  }, []);

  React.useEffect(() => {
    if (window.parent === window) return;
    let held = false;
    // (at the window itself a capturing listener runs before the others, so the app's own never hear it)
    const quiet = (e: Event) => { if (held) e.stopImmediatePropagation(); };
    window.addEventListener('storage', quiet, true);
    const who = () => {
      try {
        return account?.who() ?? '';
      } catch {
        return '';
      }
    };
    whoNow.current = who;
    const say = (msg: Record<string, unknown>) => {
      if (parent.current) window.parent.postMessage({ source: 'studio-app', ...msg }, parent.current);
    };
    const tell = (type: 'ready' | 'route') => say({ type, path: here(), who: who(), ...(type === 'ready' ? { v: 4, paints: true } : {}) });
    // Next's router takes actions only once it has mounted, which an effect above this one does after it (React runs a child's effects first), and
    // Studio answers this page's first `ready` with a navigate at once: that one could come too early ("Router action dispatched before
    // initialization", 168 times in the preview logs, 2026-11-26). An action that comes too early waits a moment and is tried again.
    const act = (run: () => void, tries = 20): void => {
      try {
        run();
      } catch (err) {
        if (tries > 0 && /before initialization/.test(String((err as { message?: unknown } | null)?.message ?? ''))) window.setTimeout(() => act(run, tries - 1), 50);
        else throw err;
      }
    };
    const point = studioPoint((type, fields) => say({ type, ...fields }));
    // signing in or out: the answer goes to the Studio that asked, then the page loads afresh (it asks the API who is signed in, and keeps nothing of the person before)
    let busy = false;
    const settle = async (type: 'signedIn' | 'signedOut', n: unknown, run: () => Promise<StudioAnswer>) => {
      const asked = typeof n === 'number' && Number.isFinite(n) ? { n } : {};
      if (busy) return say({ type, ...asked, ok: false, error: 'Still signing in' });
      busy = true;
      let r: StudioAnswer;
      try {
        r = await run();
      } catch (err) {
        r = { ok: false, error: String((err as { message?: unknown } | null)?.message ?? '') || 'It did not work' };
      }
      busy = false;
      const to = r.ok ? pageOf(r.to) ?? '/' : undefined;
      say({ type, ...asked, ...(to ? { ok: true, path: to } : { ok: false, error: String((r as { error?: unknown }).error ?? '').slice(0, 300) || 'It did not work' }) });
      if (to) window.location.replace(to);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent || !trusted(e.origin)) return;
      const m = e.data as { source?: unknown; type?: unknown; path?: unknown; email?: unknown; password?: unknown; to?: unknown; n?: unknown } | null;
      if (!m || m.source !== 'studio') return;
      // a page card's frame: where its sections are, and scrolled where Studio asks (watchCard)
      if (m.type === 'card') { watchCard(e.origin); return; }
      if (m.type === 'scroll') { const y = Number((m as { y?: unknown }).y); if (Number.isFinite(y)) window.scrollTo({ top: Math.max(0, y), behavior: (m as { smooth?: unknown }).smooth ? 'smooth' : 'auto' }); return; }
      // one part of the page alone, or (null) the whole page again: from a card's frame, which never says hello
      if (m.type === 'part') { applyPart(true, typeof (m as { part?: unknown }).part === 'string' ? (m as { part: string }).part : null); return; }
      if (m.type === 'hello') {
        parent.current = e.origin;
        tell('ready');
        paint();
      } else if (e.origin !== parent.current) {
        return;
      } else if (m.type === 'navigate' && typeof m.path === 'string' && m.path.startsWith('/') && !m.path.startsWith('//')) {
        const to = m.path;
        if (to !== here()) act(() => router.push(to));
      } else if (m.type === 'hold') {
        held = true;
      } else if (m.type === 'refresh') {
        act(() => router.refresh());
      } else if (m.type === 'signIn') {
        const { email, password, to } = m;
        void settle('signedIn', m.n, async () =>
          !account ? NO_SIGN_IN
          : typeof email !== 'string' || !email || typeof password !== 'string' || !password ? { ok: false, error: 'An email and a password are needed' }
          : account.signIn(email, password, pageOf(to)),
        );
      } else if (m.type === 'signOut') {
        void settle('signedOut', m.n, async () => (account ? account.signOut(pageOf(m.to)) : NO_SIGN_IN));
      } else {
        point.handle(m);
      }
    };
    window.addEventListener('message', onMessage);
    parent.current = parentOrigin();
    tell('ready');
    paint();
    // the person signed in changed on this page (the app's own sign-in form, a session that ran out): Studio hears who it is now
    let was = who();
    const unwatch = account?.watch(() => {
      const now = who();
      if (now === was) return;
      was = now;
      say({ type: 'who', who: now });
    });
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('storage', quiet, true);
      point.stop();
      unwatch?.();
      painting.current();
    };
  }, [router, account, paint]);

  React.useEffect(() => {
    if (window.parent !== window && parent.current) {
      window.parent.postMessage({ source: 'studio-app', type: 'route', path: here(), who: whoNow.current() }, parent.current);
      paint();
    }
  }, [pathname, paint]);

  // (one part of the page alone, when Studio's Build page asks for it: applyPart)
  React.useEffect(() => { applyPart(window.parent !== window && !!parentOrigin()); }, [pathname]);

  return null;
}
