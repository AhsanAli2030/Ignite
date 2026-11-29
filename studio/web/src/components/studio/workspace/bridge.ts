'use client';

/**
 * Studio's side of the preview link (the app's side: tools/modctl/runtime/web/studio-bridge.tsx). Once the framed
 * app answers Studio's hello, it reports every page it opens and goes where it is asked without reloading. An app
 * generated before the link never answers: `ready` stays false and the caller reloads the frame instead.
 *
 * Version 3 (docs/superpowers/specs/2026-11-15-pointing-design.md, "The bridge"): the app's `ready` says `v: 3`, and it can then be pointed
 * into at any element, not only the parts it marks. Studio asks, the app draws the outlines itself (the one under the pointer, the pick, a dragged
 * area and what it caught, the pin of each note) and answers with what is there:
 *
 *   Studio → app  aim { x?, y? } | pick { x?, y? } | box { x, y, w, h } | step { dir, fresh? } | widen { dir } or { to } | track { marks, path, off? } | notes { list (a note with `hold: true` is not drawn: its pin's place is told, `noted.held`), work? } | scroll { x, y, dx, dy, fling? } | reveal { pad? } | clear { keep? }      (each answered one with `n`, which the answer repeats)
 *   app → Studio  over { n, marks, element, path?, chain?, level?, inside?, rev, clear?, wrapped?, outside? } | picked { n, marks, element, path?, chain?, level?, area?, inside?, count?, rev, view, clear? } | rect { rect, aimed, gone, clear? } | noted { gone, work?, held? } | key { key, at? }
 *
 * Each message that makes the app draw a mark also carries `ring { mark, on, edge }`: the colours of the person's marks in Studio's room (ink and its hairline; the app draws its outlines and
 * pins in them). Kiln's room has no hairline, and its blue follows the app's own theme, so it sends none and the app draws its own.
 *
 * Everything the app says is data: it is read here into a `Hit` with every string capped, and anything else is dropped. A part's `rect` is in the
 * frame's own pixels. A Hit with no `element` is the page itself (nothing under the pointer is an element).
 *
 * Version 4: the app's `ready` says `v: 4` and who is signed in (`who`: their email, '' when nobody is; `route` says it too, and `who` alone when it changes
 * on the same page), and the frame can be signed in as one of the app's demo people through the app's own sign-in, or out:
 *
 *   Studio → app  signIn { email, password, to?, n } | signOut { to?, n }
 *   app → Studio  signedIn { n, ok, path?, error? } | signedOut { n, ok, path?, error? } | who { who }
 *
 * An app whose `ready` also says `paints: true` says when a page is really drawn (`painted { path }`): its address changes, and `ready` comes, before that.
 *
 * An answer that is ok is followed at once by the page loading afresh at `path` (then `ready` again, with the new `who`). The password is posted only to
 * the app's own origin, never to '*'. An app built before version 4 answers neither: `signIn` then says so without asking.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

type FromApp = { source?: unknown; type?: unknown; path?: unknown; v?: unknown; n?: unknown; who?: unknown; paints?: unknown };

/** What signing the frame in or out came to: ok (`path`: where the app goes now, before it loads afresh), or why not (`error`, in a few words). */
export type AccountAnswer = { ok: boolean; error?: string; path?: string };
/** How long Studio waits for the app to sign in or out before it takes it as not answering (a dev server's first sign-in can take seconds). */
export const SIGN_IN_MS = 15_000;

export type Rect = [number, number, number, number];
/** What the app says a part is. `tag`, `role`, `name` and `text` come from the app: capped, never HTML. */
export type Part = { tag: string; role?: string; name?: string; text?: string; rect: Rect };
/** An ancestor on the way down: what it is and holds, and (`top`) that it is a direct child of the body. */
export type Lite = Pick<Part, 'tag' | 'role' | 'name'> & { top?: boolean };
export type Hit = {
  /** The marks of the marked parts it is in, from the element outward (opaque: never read). None for an element outside every mark. */
  marks: string[];
  /** The element; none: the page. For an area: the element it is measured from. */
  element: Part | null;
  /** The child index at each step from its nearest marked part (else the body) down to the element. */
  path?: number[];
  /** Its real ancestors as far as the page, the element first (each with a box bigger than its child's), and which of them is the element now (the length of the chain: the page). */
  chain?: Lite[];
  level?: number;
  /** A dragged box (in the frame's pixels), and how many elements that is. */
  area?: Rect;
  /** The marks of what lies wholly inside a box, or of the marked parts an element with no mark of its own holds. */
  inside?: string[];
  count?: number;
  rev?: string;
  /** How far up there is clear room (nothing with text of its own, no control), as `[x, px]` at points along the top edge of `element`: where the character may stand. */
  clear?: [number, number][];
  /** An `aim` that gave no point, and the pointer is not in the app: nothing is under it. */
  outside?: boolean;
  /** A `step` that went past the last (or first) part and came round to the other end. */
  wrapped?: boolean;
  view?: { w: number; h: number; scroll: [number, number]; theme: 'light' | 'dark' };
};
export type FromAppMsg =
  | { type: 'over' | 'picked'; n: number; hit: Hit }
  | { type: 'rect'; rect: Rect | null; aimed: boolean; gone: boolean; clear?: [number, number][] }
  | { type: 'noted'; gone: number[]; work?: { id: number; rect: Rect; clear?: [number, number][] }; held?: { id: number; at: [number, number] } }
  | { type: 'key'; key: string; at: [number, number] | null };

const str = (v: unknown, max: number) => (typeof v === 'string' && v ? v.slice(0, max) : undefined);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** An address of a page of the app, as the app can be asked to go to it (the same test studio-bridge.tsx applies); anything else is not one. */
const pathOf = (v: unknown) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && v.length <= 2048 ? v : undefined);
/** Who the app says is signed in: an email ('' for nobody), capped; undefined when it did not say (an app built before version 4). */
const whoOf = (v: unknown) => (typeof v === 'string' ? v.slice(0, 320) : undefined);
/** The messages that make the app draw a mark (the list is `handle`'s in studio-point.ts). */
const POINTS = /^(aim|step|widen|pick|box|track|notes|clear|scroll|reveal)$/;
/**
 * The person's marks as this room has them, read when a message is sent (a palette or theme change reaches the app with the next one): ink and its hairline, which the app
 * draws its outlines and pins in (docs/superpowers/specs/2026-11-18-character-palettes-design.md §1). Kiln's room has no hairline, and its blue follows the app's own
 * theme (the app is light or dark, Studio is the other): it sends none, and the app draws its own.
 */
const ringNow = (): { ring?: { mark: string; on: string; edge: string } } => {
  const c = getComputedStyle(document.documentElement), [mark, on, edge] = ['--focus', '--on-focus', '--focus-edge'].map((n) => c.getPropertyValue(n).trim());
  return mark && on && edge && edge !== 'transparent' ? { ring: { mark, on, edge } } : {};
};
const rectOf = (v: unknown): Rect | null => (Array.isArray(v) && v.length === 4 && v.every(num) ? (v.slice(0, 4) as Rect) : null);
const partOf = (v: unknown): Part | null => {
  const p = v as Record<string, unknown> | null, rect = p && rectOf(p.rect), tag = p && str(p.tag, 24);
  return p && rect && tag ? { tag, role: str(p.role, 24), name: str(p.name, 80), text: str(p.text, 200), rect } : null;
};
const clearOf = (v: unknown): [number, number][] | undefined =>
  Array.isArray(v) ? v.slice(0, 64).flatMap((q) => (Array.isArray(q) && num(q[0]) && num(q[1]) ? [[q[0], q[1]] as [number, number]] : [])) : undefined;
const liteOf = (v: unknown): Lite | null => { const p = v as Record<string, unknown> | null, tag = p && str(p.tag, 24); return p && tag ? { tag, role: str(p.role, 24), name: str(p.name, 80), top: p.top === true } : null; };
const hitOf = (m: Record<string, unknown>): Hit => {
  const v = m.view as Record<string, unknown> | undefined, sc = v && Array.isArray(v.scroll) ? v.scroll : [];
  const marks = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string').slice(0, 48).map((y) => y.slice(0, 200)) : []);
  return {
    marks: marks(m.marks).slice(0, 24),
    element: partOf(m.element),
    path: Array.isArray(m.path) && m.path.length <= 32 && m.path.every((i) => num(i) && Number.isInteger(i) && i >= 0) ? (m.path as number[]) : undefined,
    chain: Array.isArray(m.chain) ? m.chain.slice(0, 20).flatMap((x) => liteOf(x) ?? []) : undefined,
    level: num(m.level) && m.level >= 0 ? Math.floor(m.level) : undefined,
    area: rectOf(m.area) ?? undefined,
    inside: m.area || Array.isArray(m.inside) ? marks(m.inside) : undefined,
    count: num(m.count) && m.count >= 0 ? Math.min(Math.floor(m.count), 999) : undefined,   // (the app catches at most 200: a bigger number is not true, and is only drawn in words)
    rev: str(m.rev, 64),
    wrapped: m.wrapped === true,
    outside: m.outside === true,
    clear: clearOf(m.clear),
    view: v && num(v.w) && num(v.h) && num(sc[0]) && num(sc[1]) ? { w: v.w, h: v.h, scroll: [sc[0], sc[1]], theme: v.theme === 'dark' ? 'dark' : 'light' } : undefined,
  };
};

export type Bridge = ReturnType<typeof useBridge>;

/**
 * Is the app answering? A refused connection never fires a useful iframe error, so a no-cors fetch decides (null while it asks). `probe` asks again
 * when it changes. With no `url` nothing is asked, and what it last answered stands: the page of an app that fell asleep stays, dimmed, behind its card.
 * `keep`: while it asks again, the last answer for the same address stands (a window that asks every few seconds never blinks); else it is null until
 * the new answer.
 */
export function useAnswering(url: string, probe: string, keep = false): boolean | null {
  const key = `${url}|${probe}`;
  const [result, setResult] = useState<{ key: string; up: boolean } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 8000);
    fetch(url, { mode: 'no-cors', signal: ctrl.signal, cache: 'no-store' })
      .then(() => { if (live) setResult({ key, up: true }); }, () => { if (live) setResult({ key, up: false }); })
      .finally(() => clearTimeout(timer));
    return () => { live = false; clearTimeout(timer); ctrl.abort(); };
  }, [url, key]);
  if (!url) return result?.up ?? null;
  if (result?.key === key) return result.up;
  return keep && result?.key.startsWith(`${url}|`) ? result.up : null;
}

/** How long Studio waits for an answer to `aim` or `pick`: after it the app is taken as one that cannot be pointed into, and the page is the target. */
export const ANSWER_MS = 400;

export function useBridge(appUrl: string) {
  const origin = (() => {
    try {
      return new URL(appUrl).origin;
    } catch {
      return '';
    }
  })();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  const [version, setVersion] = useState(0);
  const [path, setPath] = useState<string | null>(null);
  const [who, setWho] = useState<string | null>(null);
  /** Whether the app says when its pages are drawn, and the page it last said that of (a new document has painted nothing yet). */
  const [paints, setPaints] = useState(false);
  const [painted, setPainted] = useState<string | null>(null);
  const retries = useRef<ReturnType<typeof setTimeout>[]>([]);
  const heard = useRef(new Set<(m: FromAppMsg | { type: 'ready' }) => void>());
  const loaded = useRef(0);
  const seq = useRef(0);
  /** The version the app last said, for the calls below (state is for rendering): -1 before it said anything. */
  const said = useRef(-1);
  /** Who is waiting for an answer to signIn or signOut, by its `n`. */
  const waiting = useRef(new Map<number, (a: AccountAnswer) => void>());

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!origin || e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as (FromApp & Record<string, unknown>) | null;
      if (!m || m.source !== 'studio-app' || typeof m.type !== 'string') return;
      if (m.type === 'ready' || m.type === 'route') {
        setReady(true);
        setPainted(null);   // (a page opening: its `painted` comes after)
        const at = pathOf(m.path);
        if (at) setPath(at);
        const w = whoOf(m.who);
        if (w !== undefined) setWho(w);
        if (m.type === 'ready') {
          setPaints(m.paints === true);
          const v = num(m.v) && m.v >= 3 ? Math.min(Math.floor(m.v), 99) : 0;   // 3: it can be pointed into; 4: signed in, too; a later one does all of that
          said.current = v;
          setVersion(v);
          heard.current.forEach((f) => f({ type: 'ready' }));
        } else if (said.current < 0) said.current = 0;
      } else if (m.type === 'painted') {
        const at = pathOf(m.path);
        if (at) setPainted(at);
      } else if (m.type === 'who') {
        const w = whoOf(m.who);
        if (w !== undefined) setWho(w);
      } else if (m.type === 'signedIn' || m.type === 'signedOut') {
        if (num(m.n)) waiting.current.get(m.n)?.(m.ok === true ? { ok: true, path: pathOf(m.path) } : { ok: false, error: str(m.error, 300) ?? 'It did not work' });
      } else if (m.type === 'over' || m.type === 'picked') {
        if (num(m.n)) heard.current.forEach((f) => f({ type: m.type as 'over' | 'picked', n: m.n as number, hit: hitOf(m) }));
      } else if (m.type === 'rect') heard.current.forEach((f) => f({ type: 'rect', rect: rectOf(m.rect), aimed: m.aimed === true, gone: m.gone === true, clear: clearOf(m.clear) }));
      else if (m.type === 'noted') {
        const w = m.work as Record<string, unknown> | undefined, rect = w && rectOf(w.rect), h = m.held as Record<string, unknown> | undefined;
        heard.current.forEach((f) => f({ type: 'noted', gone: Array.isArray(m.gone) ? m.gone.filter(num).slice(0, 64) : [], work: w && rect && num(w.id) ? { id: w.id, rect, clear: clearOf(w.clear) } : undefined, held: h && num(h.id) && Array.isArray(h.at) && num(h.at[0]) && num(h.at[1]) ? { id: h.id, at: [h.at[0], h.at[1]] } : undefined }));
      }
      else if (m.type === 'key' && typeof m.key === 'string') heard.current.forEach((f) => f({ type: 'key', key: (m.key as string).slice(0, 8), at: Array.isArray(m.at) && num(m.at[0]) && num(m.at[1]) ? [m.at[0], m.at[1]] : null }));
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [origin]);

  useEffect(() => () => {
    retries.current.forEach(clearTimeout);
    waiting.current.forEach((done) => done({ ok: false, error: 'The preview closed' }));
  }, []);

  const post = useCallback((msg: Record<string, unknown>) => {
    frame.current?.contentWindow?.postMessage({ source: 'studio', ...msg, ...(POINTS.test(String(msg.type)) ? ringNow() : {}) }, origin || '*');
  }, [origin]);

  /** What the document in the frame said is no longer so: the frame is about to hold another. (Called as the new one is asked for, so that nothing reads the old one's words as the new one's.) */
  const forget = useCallback(() => { setReady(false); setVersion(0); setWho(null); setPaints(false); setPainted(null); said.current = -1; loaded.current = 0; }, []);

  /** The frame (re)loaded: introduce Studio, a few times, as the app may hydrate after its load event. */
  const onLoad = useCallback(() => {
    loaded.current = Date.now();
    retries.current.forEach(clearTimeout);
    setPainted(null);   // (a document loaded anew: it says so again after the hello below)
    retries.current = [0, 400, 1200, 3000].map((ms) => setTimeout(() => post({ type: 'hello' }), ms));
  }, [post]);

  /** A new frame (another device, a reload): it has to answer again before it can be steered. */
  const setFrame = useCallback((el: HTMLIFrameElement | null) => {
    if (frame.current !== el) { setReady(false); setVersion(0); setWho(null); setPaints(false); setPainted(null); said.current = -1; loaded.current = 0; }
    frame.current = el;
  }, []);

  /** What the app says (not its routes: those are `path`): `over`, `picked`, `rect`, a `key` of its own, and `ready` again when it was loaded anew. Returns what stops listening. */
  const listen = useCallback((f: (m: FromAppMsg | { type: 'ready' }) => void) => { heard.current.add(f); return () => { heard.current.delete(f); }; }, []);
  /** Asks the app something that is answered (`over` or `picked`, with the `n` it was given): the answer, or null when none came in `ANSWER_MS`. */
  const ask = useCallback((msg: Record<string, unknown>, answer: 'over' | 'picked') => new Promise<Hit | null>((resolve) => {
    const n = ++seq.current;
    const stop = listen((m) => { if (m.type === answer && m.n === n) { done(m.hit); } });
    const timer = setTimeout(() => done(null), ANSWER_MS);
    function done(hit: Hit | null) { clearTimeout(timer); stop(); resolve(hit); }
    post({ ...msg, n });
  }), [listen, post]);

  /**
   * Signs the frame in or out (version 4) and resolves with the app's answer; ok: the page then loads afresh at `path`. Never sent to an app that has not
   * said it can (it is answered at once), nor anywhere but the app's own origin (the password is in it).
   */
  const account = useCallback((msg: { type: 'signIn' | 'signOut' } & Record<string, unknown>) => new Promise<AccountAnswer>((resolve) => {
    const win = frame.current?.contentWindow;
    if (!origin || !win || said.current < 0) return resolve({ ok: false, error: 'The app has not answered yet' });
    if (said.current < 4) return resolve({ ok: false, error: 'This app was built before Studio could sign it in: build it again to sign in from here' });
    const n = ++seq.current;
    const timer = setTimeout(() => done({ ok: false, error: 'The app did not answer' }), SIGN_IN_MS);
    function done(a: AccountAnswer) { clearTimeout(timer); waiting.current.delete(n); resolve(a); }
    waiting.current.set(n, done);
    win.postMessage({ source: 'studio', ...msg, n }, origin);
  }), [origin]);

  return {
    setFrame,
    forget,
    onLoad,
    ready,
    paints,
    painted,
    /**
     * 3 once the app said it can be pointed into at any element, 4 once it can also be signed in from here (`signIn`); 0 before, and for an app built
     * before that (the page is all it can be pointed at).
     */
    version,
    /** When the frame last finished loading (ms), 0 until it has. */
    loadedAt: () => loaded.current,
    /** Where the app is now, as it said (path and query), or null before it said. */
    path,
    /** Who is signed in in the frame, as the app said: their email, '' for nobody; null before it said, and for an app built before version 4. */
    who,
    navigate: useCallback((to: string) => post({ type: 'navigate', path: to }), [post]),
    refresh: useCallback(() => post({ type: 'refresh' }), [post]),
    /**
     * Signs the frame in as this person through the app's own sign-in, then the app loads `to` afresh (else the person's own first page). Resolves with
     * the app's answer: `{ ok: false, error }` for a wrong password, an app built before version 4 or one that did not answer.
     */
    signIn: useCallback((email: string, password: string, to?: string) => account({ type: 'signIn', email, password, ...(to ? { to } : {}) }), [account]),
    /** Signs the frame out, then the app loads `to` afresh (else its home). */
    signOut: useCallback((to?: string) => account({ type: 'signOut', ...(to ? { to } : {}) }), [account]),
    post,
    listen,
    ask,
    /** The next `n` for a message that is answered by a later push (`aim`, `step`, `widen`), whose answers `listen` hears. */
    next: useCallback(() => ++seq.current, []),
  };
}
