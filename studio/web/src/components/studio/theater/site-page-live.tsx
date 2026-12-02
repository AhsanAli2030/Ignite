'use client';

/**
 * A website's page card while its site runs (the Build page's board): the page itself, as a small window onto the running site, with every section in
 * its place. A section that is written shows as it renders; one being written shows its code typing in, in its own place on the page; one not begun
 * shows the site's own placeholder (its heading over a skeleton). The window glides to the section at work; once the page is whole it goes back to the
 * top, and the wheel scrolls it.
 *
 * One frame per card, at a desktop's size (1280 × the card's height, scaled down). The kit's bridge (studio-bridge.tsx `watchCard`, asked with
 * `{ type: 'card' }`) says where each section is on the page and where the page is scrolled to; Studio scrolls it (`{ type: 'scroll', y }`) and draws
 * the code over the sections in work.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type WheelEvent } from 'react';
import type { CardPart, PageCardTile } from './page-card';
import './site-page-live.css';

const SITE_W = 1280;
/** Lines of code shown in a section being written. */
const CODE_LINES = 12;
/** How long a section just written is ringed (ms). */
const LANDED_MS = 2200;
/** Room above the section the window glides to (page px). */
const LEAD = 48;

type Geo = { sections: { id: string; top: number; height: number }[]; scrollY: number; docH: number; viewH: number };
const WORK = new Set<CardPart['state']>(['writing', 'checking', 'fixing']);

/** A section's code typing in: what came since the last update arrives over a moment. */
function Typing({ code }: { code: string }) {
  const [len, setLen] = useState(() => Math.max(0, code.length - 120));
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
  return <pre aria-hidden="true">{lines.map((l, i) => <span key={i}>{l || ' '}{i === lines.length - 1 && <i className="s-spl-code__caret" />}{'\n'}</span>)}</pre>;
}

export function SitePageLive({ x, base, accent, under }: { x: PageCardTile; base: string; accent?: string; under: ReactNode }) {
  const parts = useMemo(() => x.parts ?? [], [x.parts]);
  const src = `${base}${x.path || '/'}?studio-card=1`;
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = size.w ? size.w / SITE_W : 0.2;

  /* ---- the frame: loaded once; asked to say where its sections are ---- */
  const [loaded, setLoaded] = useState(false);
  const [geo, setGeo] = useState<Geo | null>(null);
  // asked where its sections are after every load (the dev server reloads the page as files land); what it said last stays shown meanwhile
  const [asking, setAsking] = useState(0);
  const origin = useMemo(() => { try { return new URL(base).origin; } catch { return '*'; } }, [base]);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== origin) return;
      const m = e.data as { source?: string; type?: string } & Partial<Geo>;
      if (m?.source === 'studio-app' && m.type === 'sections' && Array.isArray(m.sections)) { setAsking(0); setGeo({ sections: m.sections, scrollY: m.scrollY ?? 0, docH: m.docH ?? 0, viewH: m.viewH ?? 800 }); }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [origin]);
  const post = (msg: Record<string, unknown>) => { try { frame.current?.contentWindow?.postMessage({ source: 'studio', ...msg }, origin); } catch { /* gone */ } };
  // (asked again until it answers: the bridge listens once the page has come to life; and after the dev server reloads the page)
  useEffect(() => {
    if (!loaded || !asking) return;
    post({ type: 'card' });
    const id = window.setInterval(() => post({ type: 'card' }), 700);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, asking]);

  /* ---- where the window goes: the first section at work, else the one just written, else the top ---- */
  const at = (id: string) => geo?.sections.find((s) => s.id === id) ?? null;
  const work = parts.filter((p) => WORK.has(p.state));
  const newest = [...parts].filter((p) => p.state === 'ready' && p.readyAt !== undefined).sort((a, b) => (b.readyAt ?? 0) - (a.readyAt ?? 0))[0];
  const whole = parts.length > 0 && parts.every((p) => p.state === 'ready');
  const focus = whole ? null : (work.find((p) => at(p.id)) ?? (newest && at(newest.id) ? newest : null));
  const goal = focus ? Math.max(0, at(focus.id)!.top - LEAD) : 0;
  const [touched, setTouched] = useState(false);
  const sent = useRef<number | null>(null);
  useEffect(() => {
    if (!geo || (whole && touched)) return;
    if (sent.current !== null && Math.abs(sent.current - goal) < 8) return;
    sent.current = goal;
    post({ type: 'scroll', y: goal, smooth: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal, !!geo, whole, touched]);
  const onWheel = (e: WheelEvent) => {
    if (!whole || !geo) return;
    setTouched(true);
    post({ type: 'scroll', y: geo.scrollY + e.deltaY / Math.max(scale, 0.1) });
  };

  /* ---- what is drawn over it: the code of each section at work, in its own place; a ring round one just written ---- */
  const [now, setNow] = useState(() => Date.now());
  const landedAt = useRef(new Map<string, number>());
  for (const p of parts) if (p.state === 'ready' && !landedAt.current.has(p.id)) landedAt.current.set(p.id, Date.now());
  useEffect(() => {
    const fresh = [...landedAt.current.values()].some((t) => Date.now() - t < LANDED_MS);
    if (!fresh) return;
    const id = window.setTimeout(() => setNow(Date.now()), 400);
    return () => clearTimeout(id);
  });
  const y0 = geo?.scrollY ?? 0;
  const place = (id: string) => {
    const g = at(id);
    if (!g) return null;
    const top = (g.top - y0) * scale, height = Math.max(g.height * scale, 64);
    return top > size.h || top + height < 0 ? null : { top, height };
  };
  const ready = loaded && !!geo;
  return (
    <div className="s-spl" ref={box} data-ready={ready || undefined} onWheel={onWheel} style={accent ? ({ '--spl-accent': accent } as CSSProperties) : undefined}>
      <div className="s-spl__under" aria-hidden={ready || undefined}>{under}</div>
      <div className="s-spl__frame">
        <iframe
          ref={frame} src={src} title={`${x.title}, live`} tabIndex={-1} onLoad={() => { setLoaded(true); setAsking((n) => n + 1); sent.current = null; }}
          style={{ width: SITE_W, height: Math.round((size.h || 200) / scale), transform: `scale(${scale})` }}
        />
      </div>
      {ready && work.map((p) => {
        const r = place(p.id);
        if (!r) return null;
        return (
          <div key={p.id} className="s-spl-code" data-state={p.state} style={{ top: r.top, height: r.height }}>
            <span className="s-spl-code__tag">{p.title}<em>{p.state === 'writing' ? 'Writing' : p.state === 'checking' ? 'Checking' : 'Fixing'}</em></span>
            {p.code ? <Typing code={p.code} /> : <span className="s-spl-code__wait">Its writer is starting…</span>}
          </div>
        );
      })}
      {ready && parts.filter((p) => p.state === 'ready' && now - (landedAt.current.get(p.id) ?? 0) < LANDED_MS).map((p) => {
        const r = place(p.id);
        return r ? <span key={`landed:${p.id}`} className="s-spl-landed" style={{ top: r.top, height: Math.min(r.height, size.h - Math.max(0, r.top)) }} /> : null;
      })}
    </div>
  );
}
