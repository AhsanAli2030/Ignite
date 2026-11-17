'use client';

/**
 * The words Studio has understood, marked in the composer (spec 2026-11-17-studio-home-alive-design.md §3). The composer stays a plain textarea; its words are set again,
 * in the same box and the same type, on a layer behind it, with the understood ones in a <mark> that draws no box of its own, so each lies exactly under the word it
 * names at every width, with every wrap and every scroll. A word is marked hot the moment it is understood and cools; the marks are worked out from the words as they
 * are now (`carry`), so a mark is never left on a word the text under it has changed.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { carry, useFirstRead } from './first-read';
import './forming.css';

const drawn = new Map<string, HTMLElement>();
/** Where the word a part was read from is drawn now, for the part to leave from; none when its mark is not on screen (the words changed, or it has scrolled away). */
export const markOf = (key: string) => { const el = drawn.get(key); return el?.isConnected ? el : undefined; };

export function Marks({ text, field }: { text: string; field: RefObject<HTMLTextAreaElement | null> }) {
  const { parts, text: read, hot } = useFirstRead();
  const layer = useRef<HTMLDivElement>(null);
  const marks = useMemo(() => {
    const at = carry(read, text, parts.map((p) => p.span));
    const out: { a: number; b: number; keys: string[] }[] = [];
    parts.forEach((p, i) => {
      const s = at[i];
      if (!s) return;
      const same = out.find((m) => m.a === s[0] && m.b === s[1]);
      if (same) same.keys.push(p.key); else out.push({ a: s[0], b: s[1], keys: [p.key] });
    });
    out.sort((x, y) => x.a - y.a);
    // words that overlap: the first keeps it (against the last mark kept, not the last one seen: one inside a mark that was itself dropped would be drawn over the kept one, and its words set twice)
    let end = 0;
    return out.filter((m) => m.a >= end && ((end = m.b), true));
  }, [parts, read, text]);

  // the layer scrolls with the textarea, and keeps the room its scrollbar takes (the textarea's words are as wide as its client box); the textarea is drawn after the layer, so this waits for it
  useEffect(() => {
    const ta = field.current, el = layer.current;
    if (!ta || !el) return;
    const place = () => { el.scrollTop = ta.scrollTop; el.style.setProperty('--s-fr-sb', `${ta.offsetWidth - ta.clientWidth}px`); };
    place();
    ta.addEventListener('scroll', place);
    const ro = new ResizeObserver(place);
    ro.observe(ta);
    return () => { ta.removeEventListener('scroll', place); ro.disconnect(); };
  }, [field]);
  useLayoutEffect(() => { if (layer.current && field.current) layer.current.scrollTop = field.current.scrollTop; }, [field, text]);

  const out: ReactNode[] = [];
  let i = 0;
  for (const m of marks) {
    if (m.a > i) out.push(text.slice(i, m.a));
    out.push(
      <mark
        key={m.keys.join('|')}
        data-hot={m.keys.some((k) => hot.has(k)) ? '' : undefined}
        ref={(el) => { for (const k of m.keys) { if (el) drawn.set(k, el); else drawn.delete(k); } }}
      >{text.slice(m.a, m.b)}</mark>,
    );
    i = m.b;
  }
  out.push(text.slice(i), '​');   // the zero-width space keeps a last, empty line the height the textarea gives it
  return <div ref={layer} className="s-fr-marks" aria-hidden="true">{out}</div>;
}
