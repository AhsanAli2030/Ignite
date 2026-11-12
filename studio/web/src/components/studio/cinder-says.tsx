'use client';

/**
 * What Cinder says: a few words in a tag beside it, about the screen (what just changed, what the person can do, where things stand). Studio's own words are in
 * the conversation; Cinder's are never a sentence of the interview. One line at a time, a newer one replaces it, and it goes by itself.
 * Prototype (spec 2026-11-12-interview-turn-design, Part 3): the tag follows Cinder from outside Kiln's runtime; it becomes `cinder.say` there when approved.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { cinderNow } from '@/hooks/use-cinder';

type Line = { text: string; id: number; until: number };
let line: Line | null = null, seq = 0, timer = 0;
/** The line that waits for the one being said to end: one at most, the latest. */
let next: { text: string; ms?: number; once?: string } | null = null;
/** The quiet between two lines. */
const BREATH = 500;
const subs = new Set<() => void>();
const set = (l: Line | null) => { line = l; subs.forEach((f) => f()); };

const ONCE = 'studio-cinder-said';
const said = (): string[] => { try { return JSON.parse(localStorage.getItem(ONCE) ?? '[]') as string[]; } catch { return []; } };

/**
 * Cinder says `text` for `ms`. `once`: a hint, said one time ever on this browser (by this name). Nothing is said over the person's own typing, and a line
 * with nothing to say it to (no Cinder on the page) is dropped. It does not talk over itself: a line that comes while another is being said waits for it
 * to end (the latest of those that wait is the one said), unless it was `asked` for (a click on Cinder), which is said at once.
 */
export function say(text: string, opts: { ms?: number; once?: string; asked?: boolean } = {}) {
  const typing = document.activeElement instanceof HTMLTextAreaElement && !!document.activeElement.value;
  if (!cinderNow() || typing) return;
  if (opts.once && said().includes(opts.once)) return;
  if (line && !opts.asked) { next = { text, ms: opts.ms, once: opts.once }; return; }
  if (opts.asked) next = null;
  // a hint counts as said when it is shown, not while it waits (a line that came after it may take its place)
  if (opts.once) try { localStorage.setItem(ONCE, JSON.stringify([...said(), opts.once])); } catch { /* said again next time: no harm */ }
  const ms = opts.ms ?? Math.max(2600, 1400 + text.length * 70);   // long enough to read: about 14 characters a second, after a beat to find it
  clearTimeout(timer);
  set({ text, id: ++seq, until: Date.now() + ms });
  timer = window.setTimeout(() => {
    set(null);
    const waiting = next;
    next = null;
    if (waiting) timer = window.setTimeout(() => say(waiting.text, { ms: waiting.ms, once: waiting.once }), BREATH);
  }, ms);
}
/** Cinder stops talking (the page it was talking about is gone). */
export const hush = () => { clearTimeout(timer); next = null; set(null); };

const GAP = 6;   // between Cinder's body and the tag
const HALF = 22, MID = 19;   // Cinder at scale 2: half its width, and the middle of its height above the edge it sits on

/** The tag itself, once per page: it sits beside Cinder, on the side with room inside the pane Cinder is in, and steps out while Cinder is in the air or in a hand. */
export function CinderSays() {
  const now = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => line, () => null);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => hush, []);
  useEffect(() => {
    const tag = el.current;
    if (!now || !tag) return;
    let frame = 0;
    const place = () => {
      frame = requestAnimationFrame(place);
      const s = cinderNow()?.state();
      const still = !!s && s.shown && s.mode === 'rest';
      tag.dataset.shown = still ? '' : 'no';
      if (!still) return;
      const pane = (s.perch?.closest('.s-convo, .s-brief-map, .s-panel') ?? document.documentElement).getBoundingClientRect();
      const w = tag.offsetWidth, h = tag.offsetHeight;
      const right = s.x + HALF + GAP + w <= pane.right - 8;   // to its right when it fits in the pane, else to its left
      tag.dataset.side = right ? 'right' : 'left';
      tag.style.transform = `translate3d(${Math.round(right ? s.x + HALF + GAP : s.x - HALF - GAP - w)}px, ${Math.round(s.y - MID - h / 2)}px, 0)`;
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [now]);
  // a region that is always there, so a line that arrives is announced; the tag inside it is the line
  return <div className="s-says-region" role="status">{now && <div key={now.id} ref={el} className="s-says" data-shown="no">{now.text}</div>}</div>;
}
