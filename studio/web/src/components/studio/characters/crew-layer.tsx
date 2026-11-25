'use client';

/**
 * The crew on the board (plan "a full-screen Build stage" §4): over its box, a character for every agent at work (lib/studio/theater/crew.ts
 * `crewOf`), standing on the top edge of what it works on — its page's tile, found by `anchorOf` every frame, so it rides a scroll or a new layout
 * — with its words in a small pill over it ("Writer 3 · Writing Invoices"). Two on one tile stand apart. All of them on one canvas (crew.ts), in
 * the person's own character; where 3D can't be drawn, or is lost, or the person's character is Cinder, each is Kiln's Cinder in pixels. At most
 * `max` are drawn (the ones shown first keep their place), the rest counted in a "+N" chip. A member that leaves the crew goes as `exitOf` says
 * (lib/studio/theater/crew.ts `crewExit`): it cheers and shrinks away, looks concerned and fades, or just fades. Nothing here takes the pointer or is
 * read out: the list of who is at work, for a reader, is the page's own.
 *
 * Its box is what is seen, not what scrolls: put it in a positioned box that holds the board's scroller (it covers that box), so the canvas is as large
 * as what is seen and never as long as the board. It may cover more than the board (the whole Pages Studio, so the crew can fly out of the person's
 * character on the live window: `from`): `clip` then says the board's box, and nothing of the crew is drawn outside it but while one flies in.
 * Leave room above each tile (about 1.9 × `size`: the character, then its words) so neither covers the tile above.
 */
import { useTheme } from 'next-themes';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CreatureName } from '@/creature/body';
import { useCharacter } from '@/lib/studio/character';
import type { CrewMember, CrewMood } from '@/lib/studio/theater/crew';
import { cn } from '@/lib/utils';
import type { Crew, CrewExit, CrewPlace, CrewTarget } from './crew';
import './crew.css';

export type CrewLayerProps = {
  /** Who is at work now, in the order to draw them (the first `max` are drawn). */
  crew: readonly CrewMember[];
  /** Where a member stands: the box of what it works on (`getBoundingClientRect()` of its tile; viewport px), or null when it is not on the board. */
  anchorOf: (member: CrewMember) => DOMRect | null;
  /** How many are drawn at most (12). */
  max?: number;
  /** How tall a character is drawn, px (52). */
  size?: number;
  /** How a member that left the crew goes (asked as it leaves; `done` when not given). */
  exitOf?: (member: CrewMember) => CrewExit;
  /** Kiln's Cinder for everyone, whatever the browser can draw. */
  flat?: boolean;
  /**
   * The burst: while given, a member that comes in flies out of this point (viewport px: the person's character) to its place instead of dropping onto it,
   * one after another. Asked as each comes in.
   */
  from?: (() => { x: number; y: number } | null) | null;
  /** Which of the ones coming in fly out of `from` (all of them when not given). */
  flies?: (member: CrewMember) => boolean;
  /** The board's box (viewport px) where the layer covers more than the board: the crew is drawn only inside it (but while one flies in). */
  clip?: () => DOMRect | null;
  className?: string;
};

type Drawn = 'loading' | '3d' | 'flat';
/**
 * A member on the board: its words, since when it is on it (its arriving mood), its mood now, how it is going (null: at work), where it stood last
 * frame, how much higher its words are (the second of two on one tile), and the timer of its going where 3D can't be drawn.
 */
type Shown = {
  m: CrewMember; since: number; mood: CrewMood; leaving: CrewExit | null; at: { x: number; y: number } | null; lift: number; timer?: ReturnType<typeof setTimeout>;
  /** Where it flies in from (layer px), when it came in with the burst; when it sets off (performance ms: one after another). */
  from?: { x: number; y: number }; off?: number;
};
type Tag = { id: string; kind: CrewMember['kind']; label: string; leaving: CrewExit | null };
/** A Cinder where 3D can't be drawn: where it is, the place it stands on, its hop to another place, the mood it shows. */
type Flat = { x: number; y: number; place: string; hop: { fx: number; fy: number; t0: number; dur: number; peak: number } | null; mood: string };

/** How long a member shows the mood it arrives in (a fixer's concern) before its own. */
const ARRIVING_MS = 1600;
/** The words' height and the gap under them, px; a Cinder's size where 3D can't be drawn (Kiln's portrait at scale 2). */
const TAG_H = 22, TAG_GAP = 6, FLAT_W = 48, FLAT_H = 38;
/** Where 3D can't be drawn: a Cinder's hop to another place (ms), how long it shows its going before it fades (ms), and the fade. */
const FLAT_HOP = 360, FLAT_FLY = 820, FLY_STAGGER = 60, FLY_MS = 1500, FLY_TAG_MS = 1050, FLAT_WAIT: Record<CrewExit, number> = { done: 700, failed: 1100, gone: 0 }, FLAT_FADE = 420;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const hashOf = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; };
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A member's words once it is going: done, or not. */
const goneWords = (s: Shown) => (s.leaving === 'done' ? `${s.m.name} · Done` : s.leaving === 'failed' ? `${s.m.name} · Didn’t finish` : s.m.label);
const sigOf = (crew: readonly CrewMember[]) => crew.map((m) => `${m.id}|${m.on}|${m.label}|${m.mood}|${m.arriving ?? ''}`).join('\n');

/**
 * An `anchorOf` that finds what a member stands on by its key (`page:<id>`, `area:<surface>`) in an attribute of the board's own elements, under
 * `root()`: `<article data-crew-anchor="page:invoices">`. Null when none is there.
 */
export const crewAnchor = (root: () => ParentNode | null, attr = 'data-crew-anchor') => (m: CrewMember): DOMRect | null =>
  root()?.querySelector(`[${attr}="${CSS.escape(m.on)}"]`)?.getBoundingClientRect() ?? null;

export function CrewLayer({ crew, anchorOf, max = 12, size = 52, exitOf, flat = false, from = null, flies, clip, className }: CrewLayerProps) {
  const character = useCharacter();
  const { resolvedTheme } = useTheme();
  const want3d = !flat && character !== 'cinder';
  // the 3D crew: still loading, drawn, or not to be had here (lost, or no WebGL)
  const [gl, setGl] = useState<'loading' | '3d' | 'lost'>('loading');
  const drawn: Drawn = !want3d || gl === 'lost' ? 'flat' : gl;
  const [tags, setTags] = useState<Tag[]>([]);
  const layer = useRef<HTMLDivElement>(null), chip = useRef<HTMLSpanElement>(null);
  const renderer = useRef<Crew | null>(null);
  const shown = useRef(new Map<string, Shown>());
  const tagEls = useRef(new Map<string, HTMLElement>()), flatEls = useRef(new Map<string, HTMLElement>()), flatAt = useRef(new Map<string, Flat>());
  // what a frame reads: the props as they are now, and how the crew is drawn
  const props = useRef({ crew, anchorOf, max, size, exitOf, from, flies, clip });
  const mode = useRef<Drawn>(drawn);
  useLayoutEffect(() => { props.current = { crew, anchorOf, max, size, exitOf, from, flies, clip }; mode.current = drawn; });
  /** Until when one flies in (performance ms): the layer is not clipped to the board until then. */
  const flying = useRef(0);
  const sync = useRef<() => void>(() => {});

  /** The words drawn (React's): only when who is on the board, or what one says, changed. */
  const publish = useCallback(() => {
    const next: Tag[] = [...shown.current.values()].map((s) => ({ id: s.m.id, kind: s.m.kind, label: s.leaving ? goneWords(s) : s.m.label, leaving: s.leaving }));
    setTags((was) => (was.length === next.length && was.every((x, i) => x.id === next[i].id && x.label === next[i].label && x.leaving === next[i].leaving) ? was : next));
  }, []);

  /** A member's going, where 3D can't be drawn: its mood (Kiln's done, or help), then a fade, then it is taken off. */
  const goFlat = useCallback((s: Shown) => {
    const id = s.m.id, mark = flatEls.current.get(id)?.firstElementChild?.firstElementChild as HTMLElement | undefined;   // (Kiln's, in its wrapper)
    if (mark && s.leaving !== 'gone') mark.dataset.mood = s.leaving === 'done' ? 'done' : 'help';
    if (s.timer) clearTimeout(s.timer);
    s.timer = setTimeout(() => {
      flatEls.current.get(id)?.setAttribute('data-gone', '');
      s.timer = setTimeout(() => { shown.current.delete(id); flatAt.current.delete(id); sync.current(); }, FLAT_FADE);
    }, reduced() && s.leaving === 'done' ? 0 : FLAT_WAIT[s.leaving ?? 'gone']);
  }, []);

  /** This frame's places: each member on the top edge of its anchor (two on one, apart), in the layer's px; and the "+N" chip. */
  const targets = useCallback((): CrewTarget[] => {
    const el = layer.current;
    if (!el) return [];
    const { anchorOf: at, size: px, crew: all, clip: box } = props.current;
    const L = el.getBoundingClientRect(), t = performance.now();
    // drawn only over the board (but while one flies in from outside it), its "+N" in the board's corner
    const C = box?.() ?? null;
    const inset = !C || t < flying.current ? 'none'
      : `inset(${Math.max(0, C.top - L.top).toFixed(0)}px ${Math.max(0, L.right - C.right).toFixed(0)}px ${Math.max(0, L.bottom - C.bottom).toFixed(0)}px ${Math.max(0, C.left - L.left).toFixed(0)}px)`;
    if (el.style.clipPath !== inset) el.style.clipPath = inset;
    const groups = new Map<string, Shown[]>();
    for (const s of shown.current.values()) if (s.off !== undefined && t > s.off + FLY_MS + 600) { delete s.from; delete s.off; }   // (flown in: done with)
    for (const s of shown.current.values()) if (!s.leaving) { const g = groups.get(s.m.on); if (g) g.push(s); else groups.set(s.m.on, [s]); }
    const out: CrewTarget[] = [];
    let onBoard = 0;
    for (const [on, g] of groups) {
      const r = at(g[0].m);
      g.forEach((s, i) => {
        s.mood = s.m.arriving && t - s.since < ARRIVING_MS ? s.m.arriving : s.m.mood;
        if (!r) { out.push({ id: s.m.id, x: s.at?.x ?? -999, y: s.at?.y ?? -999, size: px, mood: s.mood, place: on, hidden: true }); return; }
        onBoard++;
        const n = g.length, f = n === 1 ? .5 : (i + 1) / (n + 1), left = r.left - L.left, top = r.top - L.top;
        const x = clamp(left + r.width * f, left + px * .45, left + Math.max(px * .45, r.width - px * .45));
        s.at = { x, y: top };
        s.lift = n > 1 && i % 2 === 1 ? TAG_H + 4 : 0;   // two on one tile: the second's words a line higher, so they never cover each other
        out.push({ id: s.m.id, x, y: top, size: px, mood: s.mood, place: on, dir: n === 1 ? (hashOf(s.m.id) & 1 ? 1 : -1) : f < .5 ? 1 : -1, ...(s.from ? { from: s.from } : {}) });
      });
    }
    const left = all.length - onBoard, c = chip.current;
    if (c) {
      const text = left > 0 ? `+${left} more` : ''; if (c.textContent !== text) c.textContent = text; c.hidden = left <= 0;
      const pos = C ? `translate(${(C.right - L.right).toFixed(0)}px, ${(C.bottom - L.bottom).toFixed(0)}px)` : '';
      if (c.style.transform !== pos) c.style.transform = pos;
    }
    return out;
  }, []);

  /**
   * Who is on the board, from the crew as it is now: the ones who left begin to go, the ones still here take their new words, and newcomers fill the room
   * there is (the ones whose tile can be seen first); the drawing is told at once (asleep with no one to draw, it would not ask). When the crew changes,
   * and when one that went is gone (its place is free).
   */
  const resync = useCallback(() => {
    const { crew: all, anchorOf: at, max: cap, exitOf: how } = props.current;
    const ids = new Set(all.map((m) => m.id)), t = performance.now();
    for (const s of [...shown.current.values()]) {
      if (ids.has(s.m.id) || s.leaving) continue;
      s.leaving = how?.(s.m) ?? 'done';
      if (mode.current === 'flat') goFlat(s);
      else if (renderer.current?.state(s.m.id)) renderer.current.leave(s.m.id, s.leaving);
      else shown.current.delete(s.m.id);   // never drawn (the 3D crew still loading, or it had not come in yet): nothing to see go
    }
    for (const m of all) {
      const s = shown.current.get(m.id);
      if (!s) continue;
      s.m = m;
      if (s.leaving) {   // back before it was gone: it stays
        s.leaving = null;
        if (s.timer) clearTimeout(s.timer);
        const el = flatEls.current.get(m.id);
        el?.removeAttribute('data-gone');
        const f = flatAt.current.get(m.id); if (f) f.mood = '';
      }
    }
    let room = cap - [...shown.current.values()].filter((s) => !s.leaving).length;
    if (room > 0) {
      const L = layer.current?.getBoundingClientRect();
      const C = props.current.clip?.() ?? L;
      const seen = (m: CrewMember) => { const r = C ? at(m) : null; return !!r && !!C && r.right > C.left && r.left < C.right && r.bottom > C.top && r.top < C.bottom; };
      const fresh = all.filter((m) => !shown.current.has(m.id));
      // the burst: the ones coming in now fly out of the person's character, one after another
      const p = props.current.from?.() ?? null;
      let k = 0;
      for (const m of [...fresh.filter(seen), ...fresh.filter((m) => !seen(m))]) {
        if (room-- <= 0) break;
        const fly = p && L && !reduced() && (props.current.flies?.(m) ?? true) ? { from: { x: p.x - L.left, y: p.y - L.top }, off: t + k++ * FLY_STAGGER } : {};
        shown.current.set(m.id, { m, since: t, mood: m.arriving ?? m.mood, leaving: null, at: null, lift: 0, ...fly });
      }
      if (k) flying.current = Math.max(flying.current, t + k * FLY_STAGGER + FLY_MS);
    }
    if (mode.current === '3d') renderer.current?.setTargets(targets());
    publish();
  }, [publish, goFlat, targets]);
  const sig = sigOf(crew);
  useLayoutEffect(() => { sync.current = resync; resync(); }, [sig, max, resync]);

  /** The words over each, where it is drawn this frame (`drawn: false`: off the board, or not in yet); the ones whose going is over are taken off. */
  const place = useCallback((at: ReadonlyMap<string, CrewPlace>) => {
    let over = false;
    const now = performance.now();
    for (const [id, s] of shown.current) {
      const p = at.get(id), el = tagEls.current.get(id);
      if (s.leaving && !p) { shown.current.delete(id); over = true; continue; }
      if (!el) continue;
      if (!s.leaving && el.dataset.mood !== s.mood) el.dataset.mood = s.mood;
      // (not drawn, or still flying in: its words come once it has landed)
      if (!p || !p.drawn || (s.off !== undefined && now < s.off + FLY_TAG_MS)) { if (el.style.opacity !== '0') el.style.opacity = '0'; continue; }
      el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${(p.top - TAG_GAP - s.lift).toFixed(1)}px, 0) translate(-50%, -100%)`;
      el.style.opacity = p.alpha.toFixed(3);
    }
    if (over) sync.current();
  }, []);

  // the 3D crew: loaded apart (three.js comes with it), in the person's character; Cinder where it can't be drawn or is lost
  useEffect(() => {
    if (!want3d) return;
    let off = false, made: Crew | null = null;
    import('./crew').then(({ createCrew }) => {
      const host = layer.current;
      if (off || !host) return;
      try {
        made = createCrew(host, {
          character: character as CreatureName,
          lost: () => { made?.dispose(); made = null; renderer.current = null; setGl('lost'); },
          frame: () => made?.setTargets(targets()),
          drawn: place,
        });
      } catch { setGl('lost'); return; }
      (host as HTMLElement & { crew?: Crew }).crew = made;   // what each one is doing, for a test to ask (the layer says nothing else of it)
      renderer.current = made;
      made.setTargets(targets());
      setGl('3d');
    }, () => { if (!off) setGl('lost'); });
    const host = layer.current;
    return () => { off = true; made?.dispose(); made = null; renderer.current = null; if (host) delete (host as HTMLElement & { crew?: Crew }).crew; };
  }, [want3d, character, targets, place]);
  useEffect(() => { renderer.current?.setLight(resolvedTheme === 'light'); }, [resolvedTheme, drawn]);
  // drawn as Cinder from now on (3D lost): the ones that were going go as Cinder
  useEffect(() => { if (drawn === 'flat') for (const s of shown.current.values()) if (s.leaving) goFlat(s); }, [drawn, goFlat]);

  // where 3D can't be drawn: each Cinder is placed by this page, every frame (Kiln draws it, at its own pace)
  useEffect(() => {
    if (drawn !== 'flat') return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      const list = targets(), t = performance.now(), rm = reduced(), at = new Map<string, CrewPlace>();
      for (const g of list) {
        let f = flatAt.current.get(g.id);
        const s = shown.current.get(g.id);
        if (!f) {
          // the burst: out of the person's character along a high arc (when its turn to set off comes), else it drops onto its place
          const fly = g.from && !rm && s?.off !== undefined;
          flatAt.current.set(g.id, f = { x: fly ? g.from!.x : g.x, y: fly ? g.from!.y : g.y, place: g.place ?? '', mood: '',
            hop: fly ? { fx: g.from!.x, fy: g.from!.y, t0: s!.off!, dur: FLAT_FLY, peak: clamp(Math.min(70 + Math.hypot(g.x - g.from!.x, g.y - g.from!.y) * .24, Math.min(g.from!.y, g.y) - FLAT_H - 6), 14, 240) } : null });
          if (fly) { const el = flatEls.current.get(g.id); el?.setAttribute('data-fly', ''); }
        }
        if ((g.place ?? '') !== f.place && !g.hidden && !rm) { const d = Math.hypot(g.x - f.x, g.y - f.y); f.hop = { fx: f.x, fy: f.y, t0: t, dur: FLAT_HOP, peak: Math.min(70, 22 + d * .14) }; }
        f.place = g.place ?? '';
        let x = g.x, y = g.y;
        if (f.hop) {   // a hop to another place, from where it was (the place itself followed as it moves)
          const u = clamp((t - f.hop.t0) / f.hop.dur, 0, 1), e = u * u * (3 - 2 * u);
          x = f.hop.fx + (g.x - f.hop.fx) * e; y = f.hop.fy + (g.y - f.hop.fy) * e - Math.sin(Math.PI * u) * f.hop.peak;
          if (u >= 1) f.hop = null;
        }
        f.x = x; f.y = y;
        const el = flatEls.current.get(g.id), mark = el?.firstElementChild?.firstElementChild as HTMLElement | undefined;
        if (el) { el.style.transform = `translate3d(${(x - FLAT_W / 2).toFixed(1)}px, ${(y - FLAT_H + 2).toFixed(1)}px, 0)`; el.style.visibility = g.hidden ? 'hidden' : ''; }
        if (mark && f.mood !== g.mood) { f.mood = g.mood; mark.dataset.mood = g.mood; }   // (Kiln's moods are the crew's)
        at.set(g.id, { x, y, top: y - FLAT_H, alpha: 1, leaving: null, drawn: !g.hidden });
      }
      // the ones going stay where they were until they are taken off
      for (const [id, s] of shown.current) { const f = flatAt.current.get(id); if (s.leaving && f) at.set(id, { x: f.x, y: f.y, top: f.y - FLAT_H, alpha: 1, leaving: s.leaving, drawn: true }); }
      place(at);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [drawn, targets, place]);

  return (
    <div ref={layer} className={cn('s-crew', className)} data-crew={drawn} aria-hidden="true">
      {drawn === 'flat' && tags.map((x) => (
        <span key={x.id} ref={(el) => { if (el) flatEls.current.set(x.id, el); else flatEls.current.delete(x.id); }} className="s-crew__flat" data-crew-id={x.id}>
          <span className="s-crew__mark">
            <span ref={(el) => { if (el && !el.dataset.mood) { el.dataset.mood = 'working'; window.Kiln?.cinder.mount(el); } }} className="k-cinder" data-cinder="portrait" data-scale="2" />
          </span>
        </span>
      ))}
      {drawn !== 'loading' && tags.map((x) => {
        const [name, ...rest] = x.label.split(' · ');
        return (
          <span key={x.id} ref={(el) => { if (el) tagEls.current.set(x.id, el); else tagEls.current.delete(x.id); }} className="s-crew__tag" data-crew-id={x.id} data-kind={x.kind} data-leaving={x.leaving ?? undefined}>
            <span className="s-crew__dot" />
            <span className="s-crew__tag-text">{rest.length ? <><span className="s-crew__tag-name">{name}</span> · {rest.join(' · ')}</> : x.label}</span>
          </span>
        );
      })}
      <span ref={chip} className="s-crew__more" data-crew-more hidden />
    </div>
  );
}
