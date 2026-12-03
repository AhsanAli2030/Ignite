'use client';

/**
 * A website's page card while its site runs (the Build page's wall): the page itself, a small window onto the running site, every section in its place,
 * each section filling in on its own, the moment it is done, while the others go on:
 *
 *   planned, queued   the site's own placeholder for it (the stub's heading over a skeleton), a chip saying Queued
 *   writing           the placeholder, a light running over it, a chip saying Writing, until its code starts to come
 *   with code         its code typing in a panel in its own place (Writing, Checking, Fixing in amber)
 *   ready             its landing, played once: the window glides to it, the code finishes and says Written, the panel wipes away upward over the real
 *                     section (once the site shows it: the bridge says the stub is gone), and a ring of the site's accent goes round it
 *
 * Every section that is done lands at once, each on its own clock (no section waits for another's landing: "no queue, all at once", 2026-12-04); a
 * section stays under its code until its own real section is on the page. The window goes to a section landing, else the first with its code showing, else the
 * first being written; back to the top once the page is whole, and then the wheel scrolls it. Reduced motion: a section is simply there once it is done.
 *
 * One frame per card, at a desktop's size (1280 × the card's height, scaled down). The kit's bridge (studio-bridge.tsx `watchCard`, asked with
 * `{ type: 'card' }`) says where each section is on the page, whether it is still its placeholder, and where the page is scrolled to; Studio scrolls it
 * (`{ type: 'scroll', y }`) and draws over it.
 *
 * A replay (`replay`) has no site being written: the frame is the finished site, so what the replay has not reached is covered (a quiet placeholder of
 * its own size), and each landing uncovers the real section.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type WheelEvent } from 'react';
import type { CardPart, PageCardTile } from './page-card';
import './site-page-live.css';

const SITE_W = 1280;
/** Lines of code kept for a section being written (its box shows the last of them that fit: a small card a few, a wide one more). */
const CODE_LINES = 20;
/** How long a section just landed is ringed (ms). */
const RING_MS = 1800;
/** Room above the section the window glides to (page px). */
const LEAD = 48;
/** A landing: its code finishing, then (once the real section is there) the wipe. Halved when more than two wait. */
const FINISH_MS = 900, WIPE_MS = 650;
/** With no word from the site about its placeholder (a site made before the bridge said so), the wipe waits this long; at most this long in any case. */
const STUB_GUESS_MS = 1200, STUB_GIVE_UP_MS = 8000;

type Geo = { sections: { id: string; top: number; height: number; stub?: boolean }[]; scrollY: number; docH: number; viewH: number };
const WORK = new Set<CardPart['state']>(['writing', 'checking', 'fixing']);
const WORD: Record<CardPart['state'], string> = { planned: 'Planned', queued: 'Queued', writing: 'Writing', checking: 'Checking', fixing: 'Fixing', ready: 'Written', failed: 'Needs work' };

/** A section's landing under way: when it began, whether it is a quick one, and when its wipe began. */
type Landing = { at: number; wipeAt: number | null };

/** A section's code typing in: what came since it was last shown arrives over `ms`. */
function Typing({ code, ms = 1300 }: { code: string; ms?: number }) {
  const [len, setLen] = useState(() => Math.max(0, code.length - 120));
  const target = code.length;
  const raf = useRef(0);
  useEffect(() => {
    const start = performance.now(), from = Math.min(len, target);
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      setLen(Math.round(from + (target - from) * k));
      if (k < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- from where it was typed to, whenever more comes
  }, [target, ms]);
  const lines = code.slice(0, len).split('\n').slice(-CODE_LINES);
  return <pre aria-hidden="true">{lines.map((l, i) => <span key={i}>{l || ' '}{i === lines.length - 1 && len < target && <i className="s-spl-code__caret" />}{'\n'}</span>)}</pre>;
}

export function SitePageLive({ x, base, accent, under, replay = false, reduced = false }: { x: PageCardTile; base: string; accent?: string; under: ReactNode; replay?: boolean; reduced?: boolean }) {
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
  const at = (id: string) => geo?.sections.find((s) => s.id === id) ?? null;

  /* ---- the card's clock: a tenth of a second while anything is to be played (a landing, a ring); the landings below run on it ---- */
  const [now, setNow] = useState(0);
  const [rings, setRings] = useState<Record<string, number>>({});
  const [lands, setLands] = useState<Record<string, Landing>>({});

  /* ---- each section's code, kept past its landing (the run keeps none once a section is ready) ---- */
  const [codes, setCodes] = useState<Record<string, string>>({});
  const fresh = parts.filter((p) => p.code && codes[p.id] !== p.code);
  if (fresh.length) setCodes({ ...codes, ...Object.fromEntries(fresh.map((p) => [p.id, p.code!])) });

  /* ---- the landings: a section done is uncovered by its own, one at a time ---- */
  // (what was done before the card was first drawn is simply there)
  const [landed, setLanded] = useState<ReadonlySet<string>>(() => new Set(parts.filter((p) => p.state === 'ready').map((p) => p.id)));
  // a section taken back after it landed (sent back to be fixed): it lands again once it is done again
  const back = [...landed].filter((id) => { const p = parts.find((q) => q.id === id); return !!p && p.state !== 'ready'; });
  if (back.length) setLanded(new Set([...landed].filter((id) => !back.includes(id))));
  const waiting = parts.filter((p) => p.state === 'ready' && !landed.has(p.id)).sort((a, b) => (a.readyAt ?? 0) - (b.readyAt ?? 0));
  const finishMs = FINISH_MS, wipeMs = WIPE_MS;
  const elapsedOf = (id: string) => (lands[id] ? now - lands[id].at : 0);
  const stubGone = (id: string) => { const g = at(id), e = elapsedOf(id); return g?.stub === false || (g?.stub === undefined && e >= STUB_GUESS_MS) || e >= STUB_GIVE_UP_MS; };
  // every section done starts its landing now; each wipes once its own real section is on the page, and is landed when its wipe has played
  if (now > 0 && !fresh.length) {
    let nextLands: Record<string, Landing> | null = null, nextLanded: Set<string> | null = null, nextRings: Record<string, number> | null = null;
    for (const p of waiting) {
      const l = lands[p.id];
      if (!l) {
        // nothing to play (reduced motion, no code was ever seen of it, the frame not ready yet): it is simply there, ringed
        if (reduced || !codes[p.id] || !loaded || !geo) {
          (nextLanded ??= new Set(landed)).add(p.id);
          if (!reduced) (nextRings ??= { ...rings })[p.id] = now;
        } else (nextLands ??= { ...lands })[p.id] = { at: now, wipeAt: null };
      } else if (l.wipeAt === null && elapsedOf(p.id) >= finishMs + 250 && stubGone(p.id)) (nextLands ??= { ...lands })[p.id] = { ...l, wipeAt: now };
      else if (l.wipeAt !== null && now - l.wipeAt >= wipeMs) {
        (nextLanded ??= new Set(landed)).add(p.id);
        (nextRings ??= { ...rings })[p.id] = now;
        delete (nextLands ??= { ...lands })[p.id];
      }
    }
    if (nextLands) setLands(nextLands);
    if (nextLanded) setLanded(nextLanded);
    if (nextRings) setRings(nextRings);
  }
  const landingNow = Object.keys(lands);
  // (it ticks while a section is still to come, waits to land, lands, or glows; a card whose page is whole and still costs nothing)
  const pending = parts.some((p) => p.state !== 'ready') || waiting.length > 0 || landingNow.length > 0 || Object.values(rings).some((t) => now - t < RING_MS);
  useEffect(() => {
    if (!pending) return;
    const first = requestAnimationFrame(() => setNow(performance.now()));
    const id = window.setInterval(() => setNow(performance.now()), 100);
    return () => { cancelAnimationFrame(first); clearInterval(id); };
  }, [pending]);

  /* ---- where the window goes: the section landing, else the first with its code showing, else the first being written, else the top ---- */
  const covered = (p: CardPart) => !landed.has(p.id) && (WORK.has(p.state) || p.state === 'ready') && !!codes[p.id];
  const whole = parts.length > 0 && parts.every((p) => p.state === 'ready' && landed.has(p.id)) && !landingNow.length;
  const focus = whole ? null
    : parts.find((p) => lands[p.id] && at(p.id))?.id ?? parts.find((p) => covered(p) && at(p.id))?.id ?? parts.find((p) => p.state === 'writing' && at(p.id))?.id ?? null;
  const goal = focus ? Math.max(0, at(focus)!.top - LEAD) : 0;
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

  /* ---- what is drawn over it ---- */
  const y0 = geo?.scrollY ?? 0;
  /** A section's place in the card (px), or null while it is out of view. `exact`: its own height; else room for its code to be read. */
  const place = (id: string, exact = false) => {
    const g = at(id);
    if (!g) return null;
    const top = (g.top - y0) * scale, height = exact ? g.height * scale : Math.max(g.height * scale, size.w > 420 ? 120 : 64);
    return top > size.h || top + height < 0 ? null : { top, height };
  };
  const ready = loaded && !!geo;
  // (a panel of code is given room to be read, but stops where the next section's panel starts: two neighbours never overlap)
  const tops = parts.filter((p) => !landed.has(p.id) && codes[p.id] && (WORK.has(p.state) || p.state === 'ready')).map((p) => at(p.id)?.top).filter((t): t is number => t !== undefined).sort((a, b) => a - b);
  const room = (id: string, h: number) => {
    const g = at(id), next = g ? tops.find((t) => t > g.top) : undefined;
    return g && next !== undefined ? Math.max(48, Math.min(h, (next - g.top) * scale - 3)) : h;
  };
  const fx = !ready ? null : parts.map((p) => {
    if (landed.has(p.id)) return null;
    const land = lands[p.id], landing = !!land, elapsed = elapsedOf(p.id);
    const code = codes[p.id];
    // its code: while it is written, checked or fixed, and once done until its landing has wiped it away
    if (code && (WORK.has(p.state) || p.state === 'ready')) {
      const r = place(p.id);
      if (!r) return null;
      const done = p.state === 'ready';
      const said = done ? (landing && elapsed >= finishMs ? 'Written ✓' : 'Checking') : WORD[p.state];
      return (
        <div key={p.id} className="s-spl-code" data-state={done ? (landing && elapsed >= finishMs ? 'written' : 'checking') : p.state}
          data-wipe={land && land.wipeAt !== null ? '' : undefined} style={{ top: r.top, height: room(p.id, r.height), '--wipe': `${WIPE_MS}ms` } as CSSProperties}>
          {/* (its name stays in view on a section taller than the card, its top scrolled above it) */}
          <span className="s-spl-code__tag" style={r.top < 0 ? { transform: `translateY(${-r.top}px)` } : undefined}>{p.title}<em>{said}</em></span>
          <Typing code={code} ms={landing ? finishMs : 1300} />
        </div>
      );
    }
    // not begun, or begun with no code yet: on the running site its placeholder is there already (a chip says where it is); a replay's finished page is covered
    if (p.state === 'planned' || p.state === 'queued' || p.state === 'writing' || (replay && p.state !== 'failed')) {
      const r = place(p.id, true);
      if (!r) return null;
      const word = p.state === 'writing' ? 'Writing' : WORD[p.state];
      return replay ? (
        <div key={p.id} className="s-spl-wait" data-state={p.state} style={{ top: r.top, height: r.height }}>
          <span className="s-spl-code__tag">{p.title}<em>{word}</em></span>
          <span className="s-spl-wait__lines" aria-hidden="true"><i /><i /><i /></span>
        </div>
      ) : (
        <div key={p.id} className="s-spl-stub" data-state={p.state} style={{ top: r.top, height: r.height }}>
          <span className="s-spl-chip" data-state={p.state}><i aria-hidden="true" />{word}</span>
        </div>
      );
    }
    return null;
  });
  return (
    <div className="s-spl" ref={box} data-ready={ready || undefined} data-replay={replay || undefined} onWheel={onWheel} style={accent ? ({ '--spl-accent': accent } as CSSProperties) : undefined}>
      <div className="s-spl__under" aria-hidden={ready || undefined}>{under}</div>
      <div className="s-spl__frame">
        <iframe
          ref={frame} src={src} title={`${x.title}, live`} tabIndex={-1} onLoad={() => { setLoaded(true); setAsking((n) => n + 1); sent.current = null; }}
          style={{ width: SITE_W, height: Math.round((size.h || 200) / scale), transform: `scale(${scale})` }}
        />
      </div>
      {fx}
      {ready && Object.entries(rings).filter(([, t]) => now - t < RING_MS).map(([id]) => {
        const r = place(id, true);
        return r ? <span key={`ring:${id}`} className="s-spl-landed" style={{ top: r.top, height: Math.min(r.height, size.h - Math.max(0, r.top)) }} /> : null;
      })}
    </div>
  );
}
