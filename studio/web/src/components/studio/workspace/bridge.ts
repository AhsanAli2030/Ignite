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
 */
import { useCallback, useEffect, useRef, useState } from 'react';

type FromApp = { source?: unknown; type?: unknown; path?: unknown; v?: unknown; n?: unknown };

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
  const retries = useRef<ReturnType<typeof setTimeout>[]>([]);
  const heard = useRef(new Set<(m: FromAppMsg | { type: 'ready' }) => void>());
  const loaded = useRef(0);
  const seq = useRef(0);

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!origin || e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as (FromApp & Record<string, unknown>) | null;
      if (!m || m.source !== 'studio-app' || typeof m.type !== 'string') return;
      if (m.type === 'ready' || m.type === 'route') {
        setReady(true);
        if (typeof m.path === 'string' && m.path.startsWith('/') && !m.path.startsWith('//') && m.path.length <= 2048) setPath(m.path);   // an address of a page of the app, as the app can be asked to go to it (the same test studio-bridge.tsx applies); anything else is not one
        if (m.type === 'ready') { setVersion(m.v === 3 ? 3 : 0); heard.current.forEach((f) => f({ type: 'ready' })); }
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

  useEffect(() => () => retries.current.forEach(clearTimeout), []);

  const post = useCallback((msg: Record<string, unknown>) => {
    frame.current?.contentWindow?.postMessage({ source: 'studio', ...msg, ...(POINTS.test(String(msg.type)) ? ringNow() : {}) }, origin || '*');
  }, [origin]);

  /** The frame (re)loaded: introduce Studio, a few times, as the app may hydrate after its load event. */
  const onLoad = useCallback(() => {
    loaded.current = Date.now();
    retries.current.forEach(clearTimeout);
    retries.current = [0, 400, 1200, 3000].map((ms) => setTimeout(() => post({ type: 'hello' }), ms));
  }, [post]);

  /** A new frame (another device, a reload): it has to answer again before it can be steered. */
  const setFrame = useCallback((el: HTMLIFrameElement | null) => {
    if (frame.current !== el) { setReady(false); setVersion(0); loaded.current = 0; }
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

  return {
    setFrame,
    onLoad,
    ready,
    /** 3 once the app said it can be pointed into at any element; 0 before, and for an app built before that (the page is all it can be pointed at). */
    version,
    /** When the frame last finished loading (ms), 0 until it has. */
    loadedAt: () => loaded.current,
    /** Where the app is now, as it said (path and query), or null before it said. */
    path,
    navigate: useCallback((to: string) => post({ type: 'navigate', path: to }), [post]),
    refresh: useCallback(() => post({ type: 'refresh' }), [post]),
    post,
    listen,
    ask,
    /** The next `n` for a message that is answered by a later push (`aim`, `step`, `widen`), whose answers `listen` hears. */
    next: useCallback(() => ++seq.current, []),
  };
}
