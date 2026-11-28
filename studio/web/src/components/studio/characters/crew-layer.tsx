'use client';

/**
 * The crew on the board (plan "a full-screen Build stage" §4): over its box, a character for every agent at work (lib/studio/theater/crew.ts
 * `crewOf`), standing on the top edge of what it works on — its page's tile, found by `anchorOf` every frame, so it rides a scroll or a new layout
 * — with its words in a small pill over it ("Writer 3 · Writing Invoices"). Two on one tile stand apart. All of them on one canvas (crew.ts), in
 * the person's own character; where 3D can't be drawn, or is lost, or the person's character is Cinder, each is Kiln's Cinder in pixels. At most
 * `max` are drawn (the ones shown first keep their place), the rest counted in a "+N" chip. A member that leaves the crew goes as `exitOf` says
 * (lib/studio/theater/crew.ts `crewExit`): it cheers and shrinks away, looks concerned and fades, or just fades. Nothing here takes the pointer or is
 * read out: the list of who is at work, for a reader, is the page's own.
 * The burst (2026-11-26 film plan §A.3): the ones that come in while `from` is given fly out of it as a wave, after a wind-up (the first wave's longer),
 * the nearest first, 110 ms apart and a little sooner each (flight.ts `launches`), one stagger for the drawing and the page (`onFly`, so the person's
 * character winds up, throws each one and is delighted after the last); each one's words come in as it lands (60 ms apart at least, rising 4 px), and
 * the page is told (`onLand`: the page it stands on gives under it, and says what it is now). Where 3D can't be drawn, Kiln's Cinder flies the same
 * curve (flight.ts), a soft trail behind it, a ring at its feet as it lands.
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
import { LAST_GAP, flightAt, flightPeak, flightTime, landingSpeed, launches } from './flight';
import './crew.css';
import { reducedMotion } from '@/lib/reduced-motion';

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
  /**
   * A wave sets off from `from`: when its wind-up began (`performance.now()` ms; null for ones that join a wave already setting off), when each one sets off,
   * in order, and whether it is the first wave this layer has seen (the burst). The page's own character winds up, throws each one, and is delighted after.
   */
  onFly?: (wave: { wind: number | null; offs: number[]; first: boolean }) => void;
  /** A member is in its place: landed from its flight or its hop, or come in where it is not seen fly. */
  onLand?: (member: CrewMember) => void;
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
  /** Where it flies in from (layer px), when it came in with a wave; when it sets off (performance ms: one after another). */
  from?: { x: number; y: number }; off?: number;
  /** The place it is in (null: on its way to its first), and from when its words may come in (performance ms). */
  landedOn: string | null; tagAt: number;
};
type Tag = { id: string; kind: CrewMember['kind']; label: string; leaving: CrewExit | null; more: number };
/**
 * A Cinder where 3D can't be drawn: where it is, the place it stands on, its flight or hop (flight.ts's curve: from where, when it sets off, how long, how high,
 * whether it grows from a spark), the mood it shows, and where it was while it flew (its trail).
 */
type Flat = {
  x: number; y: number; place: string; mood: string;
  hop: { fx: number; fy: number; t0: number; dur: number; peak: number; grow: boolean } | null;
  trail: { x: number; y: number; t: number }[];
};

/** How long a member shows the mood it arrives in (a fixer's concern) before its own. */
const ARRIVING_MS = 1600;
/** The words' height and the gap under them, px; a Cinder's size where 3D can't be drawn (Kiln's portrait at scale 2). */
const TAG_H = 22, TAG_GAP = 6, FLAT_W = 48, FLAT_H = 38;
/**
 * A wave: the wind-up before its first sets off (ms: the first wave's, the burst, and a later one's), a newcomer this soon after a launch joins that wave,
 * the longest flight (ms: the layer is not clipped to the board while one is in the air), and the words of members that land together, this far apart.
 */
const WIND_FIRST = 460, WIND_NEXT = 260, WAVE_GAP = 700, FLY_MS = 1300, TAG_STEP = 60;
/** Where 3D can't be drawn: how long a Cinder shows its going before it fades (ms), and the fade; its trail's lights and how long each lasts (ms). */
const FLAT_WAIT: Record<CrewExit, number> = { done: 700, failed: 1100, gone: 0 }, FLAT_FADE = 420, FLAT_TRAIL = 3, FLAT_TRAIL_MS = 240;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const hashOf = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; };
const reduced = () => reducedMotion();
/** A member's words once it is going: done, or not. */
const goneWords = (s: Shown) => (s.leaving === 'done' ? `${s.m.name} · Done` : s.leaving === 'failed' ? `${s.m.name} · Didn’t finish` : s.m.label);
const sigOf = (crew: readonly CrewMember[]) => crew.map((m) => `${m.id}|${m.on}|${m.label}|${m.mood}|${m.arriving ?? ''}|${m.helpers ?? 0}`).join('\n');

/**
 * An `anchorOf` that finds what a member stands on by its key (`page:<id>`, `area:<surface>`) in an attribute of the board's own elements, under
 * `root()`: `<article data-crew-anchor="page:invoices">`. Null when none is there.
 */
export const crewAnchor = (root: () => ParentNode | null, attr = 'data-crew-anchor') => (m: CrewMember): DOMRect | null =>
  root()?.querySelector(`[${attr}="${CSS.escape(m.on)}"]`)?.getBoundingClientRect() ?? null;

export function CrewLayer({ crew, anchorOf, max = 12, size = 52, exitOf, flat = false, from = null, flies, onFly, onLand, clip, className }: CrewLayerProps) {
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
  const trailEls = useRef(new Map<string, HTMLElement>());
  // what a frame reads: the props as they are now, and how the crew is drawn
  const props = useRef({ crew, anchorOf, max, size, exitOf, from, flies, clip, onFly, onLand });
  const mode = useRef<Drawn>(drawn);
  useLayoutEffect(() => { props.current = { crew, anchorOf, max, size, exitOf, from, flies, clip, onFly, onLand }; mode.current = drawn; });
  /** Until when one flies in (performance ms): the layer is not clipped to the board until then. */
  const flying = useRef(0);
  /** A wave: whether one has set off yet (the first is the burst), and when its last one sets off (performance ms); when the last words came in. */
  const waved = useRef(false), lastOff = useRef(Number.NEGATIVE_INFINITY), lastTag = useRef(0);
  const sync = useRef<() => void>(() => {});

  /** A member is in its place (its first: its words may come in, a moment after the one before; another: it hopped there), and the page is told. */
  const land = useCallback((s: Shown) => {
    if (s.landedOn === s.m.on) return;
    if (s.landedOn === null) s.tagAt = lastTag.current = Math.max(performance.now(), lastTag.current + TAG_STEP);
    s.landedOn = s.m.on;
    props.current.onLand?.(s.m);
  }, []);

  /** The words drawn (React's): only when who is on the board, or what one says, changed. */
  const publish = useCallback(() => {
    const next: Tag[] = [...shown.current.values()].map((s) => ({ id: s.m.id, kind: s.m.kind, label: s.leaving ? goneWords(s) : s.m.label, leaving: s.leaving, more: s.leaving ? 0 : s.m.helpers ?? 0 }));
    setTags((was) => (was.length === next.length && was.every((x, i) => x.id === next[i].id && x.label === next[i].label && x.leaving === next[i].leaving && x.more === next[i].more) ? was : next));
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
        out.push({ id: s.m.id, x, y: top, size: px, mood: s.mood, place: on, dir: n === 1 ? (hashOf(s.m.id) & 1 ? 1 : -1) : f < .5 ? 1 : -1, ...(s.from ? { from: s.from, off: s.off } : {}) });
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
      if (mode.current === 'loading') land(s);   // (to another place where nothing is drawn moving yet: it is there at once)
      if (s.leaving) {   // back before it was gone: it stays
        s.leaving = null;
        if (s.timer) clearTimeout(s.timer);
        const el = flatEls.current.get(m.id);
        el?.removeAttribute('data-gone');
        const f = flatAt.current.get(m.id); if (f) f.mood = '';
      }
    }
    let room = cap - [...shown.current.values()].filter((s) => !s.leaving).length;
    const fresh = all.filter((m) => !shown.current.has(m.id));
    if (fresh.length) {
      const L = layer.current?.getBoundingClientRect();
      const C = props.current.clip?.() ?? L;
      const seen = (m: CrewMember) => { const r = C ? at(m) : null; return !!r && !!C && r.right > C.left && r.left < C.right && r.bottom > C.top && r.top < C.bottom; };
      // the ones coming in now fly out of the person's character (`from`), as a wave; where nothing can be drawn moving yet, they are simply there
      const p = props.current.from?.() ?? null;
      const moving = !reduced() && mode.current !== 'loading';
      const flyers: Shown[] = [];
      for (const m of [...fresh.filter(seen), ...fresh.filter((m) => !seen(m))]) {
        if (room-- <= 0) { props.current.onLand?.(m); continue; }   // (not drawn: in at once)
        const s: Shown = { m, since: t, mood: m.arriving ?? m.mood, leaving: null, at: null, lift: 0, landedOn: null, tagAt: Number.POSITIVE_INFINITY };
        shown.current.set(m.id, s);
        if (p && L && moving && (props.current.flies?.(m) ?? true)) { s.from = { x: p.x - L.left, y: p.y - L.top }; flyers.push(s); }
        else if (!moving) land(s);
      }
      // the wave: the nearest first, one after another after its wind-up (the burst's the longer); one coming in as a wave sets off joins it, after its last
      if (flyers.length && p) {
        const d = (s: Shown) => { const r = at(s.m); return r ? Math.hypot(r.left + r.width / 2 - p.x, r.top - p.y) : Number.POSITIVE_INFINITY; };
        flyers.sort((a, b) => d(a) - d(b));
        const joining = t < lastOff.current + WAVE_GAP, first = !waved.current;
        waved.current = true;
        const offs = launches(joining ? Math.max(t, lastOff.current + LAST_GAP) : t + (first ? WIND_FIRST : WIND_NEXT), flyers.length);
        flyers.forEach((s, i) => { s.off = offs[i]; });
        lastOff.current = offs[offs.length - 1];
        flying.current = Math.max(flying.current, lastOff.current + FLY_MS);
        props.current.onFly?.({ wind: joining ? null : t, offs, first });
      }
    }
    if (mode.current === '3d') renderer.current?.setTargets(targets());
    publish();
  }, [publish, goFlat, targets, land]);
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
      // (not drawn, or not landed yet: its words come once it has, rising a little as they fade in)
      if (!p || !p.drawn || s.landedOn === null || now < s.tagAt) { if (el.style.opacity !== '0') el.style.opacity = '0'; if (s.landedOn === null) delete el.dataset.in; continue; }
      el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${(p.top - TAG_GAP - s.lift).toFixed(1)}px, 0) translate(-50%, -100%)`;
      el.style.opacity = p.alpha.toFixed(3);
      if (el.dataset.in === undefined) el.dataset.in = '';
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
          // (landed where it stands now: one that moved on since lands again there)
          landed: (id, at) => { const s = shown.current.get(id); if (s && !s.leaving && (at ?? '') === s.m.on) land(s); },
        });
      } catch { setGl('lost'); return; }
      (host as HTMLElement & { crew?: Crew }).crew = made;   // what each one is doing, for a test to ask (the layer says nothing else of it)
      renderer.current = made;
      made.setTargets(targets());
      setGl('3d');
    }, () => { if (!off) setGl('lost'); });
    const host = layer.current;
    return () => { off = true; made?.dispose(); made = null; renderer.current = null; if (host) delete (host as HTMLElement & { crew?: Crew }).crew; };
  }, [want3d, character, targets, place, land]);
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
        const el = flatEls.current.get(g.id);
        if (!f) {
          // a wave: out of the person's character along the crew's curve when its turn to set off comes (flight.ts), else it drops onto its place
          const fly = !!g.from && !rm && s?.off !== undefined && !g.hidden;
          const d = fly ? Math.hypot(g.x - g.from!.x, g.y - g.from!.y) : 0;
          flatAt.current.set(g.id, f = { x: fly ? g.from!.x : g.x, y: fly ? g.from!.y : g.y, place: g.place ?? '', mood: '', trail: [],
            hop: fly ? { fx: g.from!.x, fy: g.from!.y, t0: s!.off!, dur: flightTime(d) * 1000, peak: flightPeak(d, Math.min(g.from!.y, g.y) - FLAT_H - 6), grow: true } : null });
          if (fly) el?.setAttribute('data-fly', '');
          else if (s) land(s);
        }
        if ((g.place ?? '') !== f.place) {
          // another place: it hops there on the same curve (reduced motion, or out of sight: it is simply there)
          if (!g.hidden && !rm && !f.hop) { const d = Math.hypot(g.x - f.x, g.y - f.y); f.hop = { fx: f.x, fy: f.y, t0: t, dur: flightTime(d, true) * 1000, peak: flightPeak(d, Math.min(f.y, g.y) - FLAT_H - 6, true), grow: false }; }
          else if (!f.hop && s) { f.place = g.place ?? ''; land(s); }
        }
        if (!f.hop) f.place = g.place ?? '';
        let x = g.x, y = g.y, grow = 1, lean = 0, waiting = false;
        if (f.hop) {   // its flight, or a hop to another place, from where it was (the place itself followed as it moves)
          const h = f.hop, u = clamp((t - h.t0) / h.dur, 0, 1), F = flightAt(u, h.peak, h.grow);
          waiting = t < h.t0;
          x = h.fx + (g.x - h.fx) * F.k; y = h.fy + (g.y - h.fy) * F.k - F.air; grow = F.grow;
          lean = clamp(((g.x - h.fx) * F.dk) / (h.dur / 1000) / 70, -14, 14);
          if (!waiting && (!f.trail.length || t - f.trail[f.trail.length - 1].t >= 24)) f.trail.push({ x, y: y - FLAT_H * .5 * grow, t });
          if (u >= 1) {
            f.hop = null; f.place = g.place ?? '';
            // it lands: its mark squashes as hard as it came down, a ring opens at its feet
            if (el) { el.style.setProperty('--land', clamp(landingSpeed(h.peak, h.dur / 1000) / 900, .25, 1).toFixed(2)); el.removeAttribute('data-land'); void el.offsetWidth; el.setAttribute('data-land', ''); }
            if (s) land(s);
          }
        }
        while (f.trail.length && t - f.trail[0].t > FLAT_TRAIL_MS) f.trail.shift();
        f.x = x; f.y = y;
        const mark = el?.firstElementChild?.firstElementChild as HTMLElement | undefined;
        if (el) {
          el.style.transform = `translate3d(${(x - FLAT_W / 2).toFixed(1)}px, ${(y - FLAT_H + 2).toFixed(1)}px, 0) rotate(${lean.toFixed(1)}deg) scale(${grow.toFixed(3)})`;
          el.style.visibility = g.hidden || waiting ? 'hidden' : '';
        }
        // its trail: a few soft lights where it was, fading as they age
        const tr = trailEls.current.get(g.id);
        if (tr) for (let i = 0; i < FLAT_TRAIL; i++) {
          const dot = tr.children[i] as HTMLElement | undefined, q = f.trail[f.trail.length - 2 - i * 2];
          if (!dot) continue;
          if (!q || g.hidden) { if (dot.style.opacity !== '0') dot.style.opacity = '0'; continue; }
          dot.style.transform = `translate3d(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
          dot.style.opacity = ((1 - (t - q.t) / FLAT_TRAIL_MS) * (.55 - i * .12)).toFixed(3);
        }
        if (mark && f.mood !== g.mood) { f.mood = g.mood; mark.dataset.mood = g.mood; }   // (Kiln's moods are the crew's)
        at.set(g.id, { x, y, top: y - FLAT_H * grow, alpha: 1, leaving: null, drawn: !g.hidden && !waiting });
      }
      // the ones going stay where they were until they are taken off
      for (const [id, s] of shown.current) { const f = flatAt.current.get(id); if (s.leaving && f) at.set(id, { x: f.x, y: f.y, top: f.y - FLAT_H, alpha: 1, leaving: s.leaving, drawn: true }); }
      place(at);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [drawn, targets, place, land]);

  return (
    <div ref={layer} className={cn('s-crew', className)} data-crew={drawn} aria-hidden="true">
      {drawn === 'flat' && tags.map((x) => (
        <span key={`${x.id}:trail`} ref={(el) => { if (el) trailEls.current.set(x.id, el); else trailEls.current.delete(x.id); }} className="s-crew__trail">
          {Array.from({ length: FLAT_TRAIL }, (_, i) => <i key={i} />)}
        </span>
      ))}
      {drawn === 'flat' && tags.map((x) => (
        <span key={x.id} ref={(el) => { if (el) flatEls.current.set(x.id, el); else flatEls.current.delete(x.id); }} className="s-crew__flat" data-crew-id={x.id}>
          <span className="s-crew__mark">
            <span ref={(el) => { if (el && !el.dataset.mood) { el.dataset.mood = 'working'; window.Kiln?.cinder.mount(el); } }} className="k-cinder" data-cinder="portrait" data-scale="2" />
          </span>
          <span className="s-crew__dust" />
        </span>
      ))}
      {drawn !== 'loading' && tags.map((x) => {
        const [name, ...rest] = x.label.split(' · ');
        return (
          <span key={x.id} ref={(el) => { if (el) tagEls.current.set(x.id, el); else tagEls.current.delete(x.id); }} className="s-crew__tag" data-crew-id={x.id} data-kind={x.kind} data-leaving={x.leaving ?? undefined}>
            <span className="s-crew__pill">
              <span className="s-crew__dot" />
              <span className="s-crew__tag-text">{rest.length ? <><span className="s-crew__tag-name">{name}</span> · {rest.join(' · ')}</> : x.label}</span>
              {/* (the rest of its team: a website's card has one figure for all who work on it) */}
              {x.more > 0 && <span key={x.more} className="s-crew__plus">+{x.more}</span>}
            </span>
          </span>
        );
      })}
      <span ref={chip} className="s-crew__more" data-crew-more hidden />
    </div>
  );
}
