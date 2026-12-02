'use client';

/**
 * What a website's page card shows while its site is made (the Build page's board, views/site-stage.tsx): never a picture, the real thing.
 *   - a section being written: its code as its writer types it (the last lines, typed in), over the card's screen;
 *   - a section just written: that section of the running site, alone, for a moment each, one after another in the order they were written
 *     (several finishing together are queued, never shown at once);
 *   - the whole page once every section is in: the page itself, live, drawn at the site's width and scaled to the card.
 * One frame per card, of its page: it loads once, and the kit's bridge moves it between the page's parts on a message (`part`), so moving from one
 * section to the next costs no page load. A section's moment starts once the frame shows it. The header and footer card does the same with
 * `header`, `footer`, then both (`chrome`). The three layers (what the card drew before, the frame, the code) crossfade.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { CardPart, PageCardTile } from './page-card';
import './site-live-card.css';

/** How long a section just written is shown on its own before the next (ms, from when the frame shows it). */
const PART_DWELL_MS = 3200;
/** The width the site is drawn at in a card (it is scaled down to the card). */
const SITE_W = 1280;
/** Lines of code shown while a section is typed. */
const CODE_LINES = 15;

const byReady = (a: CardPart, b: CardPart) => (a.readyAt ?? 0) - (b.readyAt ?? 0);

/** Whether a card has anything of its own to show this way: the site runs, or a section of it is being typed. */
// (only once the site runs: before that the card lists its sections, never a whole card of code — 2026-12-02, "the code writing animations I did not like")
export const siteLiveWanted = (x: PageCardTile, base: string | null) => !!x.parts?.length && !!base;

/** A section's code as it is typed: the new characters come in over a moment, not all at once; the last lines, with a caret. */
function Code({ title, code, accent }: { title: string; code: string; accent?: string }) {
  const [len, setLen] = useState(() => Math.max(0, code.length - 160));
  const target = code.length;
  const raf = useRef(0);
  useEffect(() => {
    const start = performance.now(), from = Math.min(len, target);
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 1300);
      setLen(Math.round(from + (target - from) * k));
      if (k < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- from where it was typed to, whenever more comes
  }, [target]);
  const lines = code.slice(0, len).split('\n').slice(-CODE_LINES);
  return (
    <div className="s-slc-code" style={accent ? ({ '--slc-accent': accent } as CSSProperties) : undefined} aria-label={`${title}: being written`}>
      <span className="s-slc-code__tag">{title}</span>
      <pre aria-hidden="true">{lines.map((l, i) => <span key={i}>{l || ' '}{i === lines.length - 1 && <i className="s-slc-code__caret" />}{'\n'}</span>)}</pre>
    </div>
  );
}

export function SiteLiveCard({ x, base, accent, under }: { x: PageCardTile; base: string | null; accent?: string; under: ReactNode }) {
  const parts = useMemo(() => x.parts ?? [], [x.parts]);
  const ready = useMemo(() => parts.filter((p) => p.state === 'ready').sort(byReady).map((p) => p.id), [parts]);
  const all = parts.length > 0 && parts.every((p) => p.state === 'ready');
  const typing = parts.filter((p) => p.code && p.state !== 'ready').sort((a, b) => (b.code?.length ?? 0) - (a.code?.length ?? 0))[0] ?? null;

  /* ---- the frame: one per card, of its page, from the first section that is written ---- */
  const path = x.chrome ? '/' : x.path || '/';
  const want = !!base && (ready.length > 0 || all);
  const [src, setSrc] = useState<string | null>(null);
  const first = ready[0] ?? (x.chrome ? 'chrome' : null);
  if (want && (!src || !src.startsWith(`${base}${path}?`))) setSrc(`${base}${path}?studio-part=${encodeURIComponent(first ?? 'chrome')}`);
  if (!want && src) setSrc(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const shows = !!src && loaded === src;

  /* ---- what the frame shows: each section just written for its moment, in order, then the whole ---- */
  const [q, setQ] = useState<{ seen: string[]; cur: string | null; at: number }>({ seen: [], cur: null, at: 0 });
  const [now, setNow] = useState(() => Date.now());
  const next = ready.find((id) => !q.seen.includes(id)) ?? null;
  const dwelling = q.cur !== null && now - q.at < PART_DWELL_MS;
  useEffect(() => {
    if (!shows || !next || dwelling) return;
    setQ((s) => ({ seen: [...s.seen, next], cur: next, at: Date.now() }));
  }, [shows, next, dwelling]);
  useEffect(() => {
    if (!q.cur) return;
    const id = window.setTimeout(() => setNow(Date.now()), Math.max(50, PART_DWELL_MS - (Date.now() - q.at) + 20));
    return () => clearTimeout(id);
  }, [q]);
  const whole = all && !next && !dwelling;
  const part = whole ? (x.chrome ? 'chrome' : null) : q.cur;
  // (told to the frame whenever it changes, and again a moment after it loads: the bridge listens once the page has come to life)
  const told = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const w = frame.current?.contentWindow;
    if (!shows || !w || !base) return;
    const say = () => { try { w.postMessage({ source: 'studio', type: 'part', part }, new URL(base).origin); } catch { /* gone */ } };
    if (told.current !== part) { told.current = part; say(); }
    const a = window.setTimeout(say, 700), b = window.setTimeout(say, 1800);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [shows, part, base]);

  /* ---- the layers: the code over the frame over what the card drew ---- */
  // a section just written is shown for its moment; otherwise one being typed; otherwise the frame as it stands
  // a section's code shows in its own place on a page card (site-page-live.tsx), never over a whole card
  const codeOn = false && !!typing && !(shows && dwelling);
  const frameOn = shows && !codeOn;
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.2);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.max(0.05, el.clientWidth / SITE_W)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="s-slc" ref={box} data-part={part ?? 'page'}>
      <div className="s-slc__layer" data-on={!codeOn && !frameOn ? '' : undefined}>{under}</div>
      {src && (
        <div className="s-slc__layer s-slc-frame" data-on={frameOn ? '' : undefined}>
          <iframe
            ref={frame} src={src} title={`${x.title}, live`} tabIndex={-1} onLoad={() => setLoaded(src)}
            style={{ width: SITE_W, height: Math.round((box.current?.clientHeight ?? 200) / scale), transform: `scale(${scale})` }}
          />
        </div>
      )}
      {codeOn && typing?.code && (
        <div className="s-slc__layer" data-on="">
          <Code key={typing.id} title={typing.title} code={typing.code} accent={accent} />
        </div>
      )}
    </div>
  );
}
