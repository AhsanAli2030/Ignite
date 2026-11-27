'use client';

/**
 * The piece (spec 2026-11-17-studio-home-alive-design.md §3): the rough sketch that forms from the words in the composer. People as chips along the
 * top, pages as small pictures drawn by shape with their names under them, records as chips along the bottom, in DOM, on a plate of glass (glass.ts) that
 * warms while the piece is made and blooms where a part lands. Until something is understood there is no piece: nothing is drawn, and Home gives it no room
 * (home.css, since.css). It reads `useFirstRead()` and nothing else: any column of Home can hold one (`<Piece />`, no required props).
 *
 * The sheet is measured and scaled to fit its column (0.7 to 1.4) and centred, and fitted again whenever its parts or the column change. A name is never set
 * under 11px: when it would be, the grid takes fewer columns, and then the sheet scrolls. It leans a few degrees toward a fine pointer.
 * Parts travel from their word on a spring to their place and land hot: an ember edge on the part, a bloom in the glass under it and a small rock of the plate, all of
 * which cool; a part leaves when its word goes. While a read is out there is no spinner: the character listens (home-start.tsx) and the glass, if there is one, warms.
 */
import { useIsMutating } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { FIRST_READ, type PageShape } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { cinderNow } from '@/hooks/use-cinder';
import { createProjectKey } from '@/lib/studio/api';
import { cn } from '@/lib/utils';
import { STAGGER, useFirstRead, type Group, type Part } from './first-read';
import { glass, type Glass } from './glass';
import { markOf } from './marks';
import './forming.css';
import { reducedMotion } from '@/lib/reduced-motion';

/* a page's picture is 112 by 84 and its name 13px (forming.css): the fit below counts in the same numbers */
const PIC_W = 112, GAP = 10, FRAME = 2 * (16 + 1.5), MIN_INNER = 150, ROW_MAX = 280, NAME_PX = 13;   // (the sheet is as wide as its pages, or as a row of its chips up to ROW_MAX, where they wrap)
const SIDES = 40;   // px of its column the sheet leaves free, both sides together: the glass's shadow falls there
const SCALE = { min: 0.7, max: 1.4 };
/** The smallest the sheet is drawn: no name goes under 11px. */
const FLOOR = Math.max(SCALE.min, 11 / NAME_PX);
const LEAVE_MS = 200, HOT_HOLD = 450;
const LEAN = 4;   // degrees
const ROCK = 26;   // degrees a second, for a part landing at the sheet's edge
const HEAT = { made: 0.24, reading: 0.6 };   // the glass's warmth: with a piece on it, and while Studio reads
const GROW_SHARE = 0.44, GROW_MAX = 440;   // a growing stage is at most this share of the screen (and this many px) before it scrolls
const FADE = 32;   // px: how far a scrolling stage fades at the edge where it is cut
const NOTE = 'A rough first read of your words. The interview asks about the rest.';
export const FAILED = 'Couldn’t read that just now. You can start: the interview asks about everything.';
const DRAWN = { page: FIRST_READ.drawn.pages, person: FIRST_READ.drawn.people, record: FIRST_READ.drawn.records } as const;
const GROUP_WORDS: Record<Group, string> = { page: 'Pages', person: 'People', record: 'Records' };
const reduced = () => reducedMotion();

type Item = Part & { out?: boolean };

/* ---------------- one part: a chip, or a page drawn by its shape with its name ---------------- */
const BARS = (n: number) => Array.from({ length: n }, (_, i) => <i key={i} />);
const PICTURES: Record<PageShape, ReactNode> = {
  list: <><b />{BARS(5)}</>,
  calendar: <><b />{BARS(15)}</>,
  form: <><b /><i /><i /><i /><i /><u /></>,
  detail: <><b /><s />{BARS(5)}</>,
  board: <><b /><span><i /><i /><i /></span><span><i /><i /></span><span><i /></span></>,
  dashboard: <><b /><u /><u /><u /><span>{[14, 22, 10, 26, 18, 24].map((h, i) => <i key={i} style={{ height: h }} />)}</span></>,
  page: <><b /><s />{BARS(2)}</>,
};

function PartBody({ part }: { part: Part }) {
  if (part.group === 'page') return <><span className="s-fr-pic" data-shape={part.shape ?? 'page'}>{PICTURES[part.shape ?? 'page']}</span><span className="s-fr-name" data-trunc>{part.name}</span></>;
  return <span className="s-fr-chip" data-group={part.group}><Icon name={part.group === 'person' ? 'user' : 'database'} className="s-fr-chip__i" /><span data-trunc>{part.name}</span></span>;
}

/** A part travelling from its word to its place: the same part, in a layer of its own so no column cuts it, on a spring; it lands when the spring has come to rest. */
function Flier({ part, place: placeOf, onLand }: { part: Part; place: () => HTMLElement | null; onLand: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  // the page draws again while a part is on its way (another lands, the heat goes): what the flight needs is kept, and it is not started over
  const latest = useRef({ part, placeOf, onLand });
  useEffect(() => { latest.current = { part, placeOf, onLand }; });
  const key = part.key;
  useLayoutEffect(() => {
    const { part, placeOf } = latest.current, land = { current: () => latest.current.onLand() };
    const node = box.current, mark = markOf(part.key), target = placeOf();
    if (!node || !mark || !target) { land.current(); return; }
    const w = target.offsetWidth, h = target.offsetHeight;
    const word = mark.getBoundingClientRect(), field = mark.closest('.s-fr-field')?.getBoundingClientRect();
    // from the middle of its word (held inside the composer: a word scrolled out of sight leaves from its edge), small, to its place at its size
    const cx = word.left + word.width / 2, cy = Math.min(Math.max(word.top + word.height / 2, field?.top ?? -Infinity), field?.bottom ?? Infinity);
    const k0 = Math.min(1, Math.max(0.15, (word.height / h) * (part.group === 'page' ? 1.7 : 1)));
    const sx = cx - (w * k0) / 2, sy = cy - (h * k0) / 2;
    const to = target.getBoundingClientRect();
    const lift = Math.min(160, Math.hypot(to.left - sx, to.top - sy) * 0.3);
    const spring = window.Kiln.motion.spring({ value: 0, target: 100, damping: 0.85, response: 0.38 });
    const place = () => {
      const t = target.getBoundingClientRect(), q = spring.value / 100, k = k0 + (t.width / w - k0) * q;
      node.style.opacity = String(Math.min(1, q * 10));
      node.style.transform = `translate3d(${sx + (t.left - sx) * q}px,${sy + (t.top - sy) * q - lift * 4 * q * (1 - q)}px,0) scale(${k})`;
    };
    place();
    return window.Kiln.motion.run((dt) => {
      const moving = spring.step(dt);
      place();
      // it lands when it has all but arrived (under half a percent of the way left, and slow): the last pixel of a spring's tail is not worth waiting for
      if (!moving || (100 - spring.value < 0.4 && Math.abs(spring.velocity) < 10)) { land.current(); return false; }
    });
  }, [key]);
  return createPortal(<div ref={box} className="s-fr-flier"><div className={cn('s-fr-part', part.group === 'page' && 's-fr-page')} data-hot=""><PartBody part={part} /></div></div>, document.body);
}

/* ---------------- fitted, centred, refitted ---------------- */
/**
 * Sets the sheet's columns and scale so it fills its column as far as `SCALE` and the names allow. Measured, not computed: the browser lays each choice out.
 * A stage with a height of its own is fitted to it. A stage that grows (`--s-grow: 1`, set where the piece has no column of its own: under the composer, beside it) is given the
 * height its sheet needs, up to a share of the screen (`--s-stage-h`, which the stage's CSS follows), the sheet at the largest scale that does not widen it; past that the stage scrolls.
 */
function fitSheet(st: HTMLElement, sh: HTMLElement) {
  const css = getComputedStyle(st), grow = css.getPropertyValue('--s-grow').trim() === '1', empty = sh.hasAttribute('data-empty');
  const rest = parseFloat(css.getPropertyValue('--s-rest-h')) || 0;   // a growing stage with nothing in it: the height of the empty sheet it rests at
  if (grow && !st.hasAttribute('data-grow')) {   // the first time: it begins at its resting height, at once, and gets to the one its sheet needs on its transition
    st.setAttribute('data-grow', '');
    st.style.transition = 'none';
    st.style.setProperty('--s-stage-h', `${rest}px`);
    void st.offsetHeight;
    st.style.transition = '';
  } else if (!grow) st.removeAttribute('data-grow');
  if (grow && empty) st.style.setProperty('--s-stage-h', `${rest}px`);
  const W = st.clientWidth - SIDES, H = (grow ? (empty ? rest : Infinity) : st.clientHeight) - 8, pages = Number(sh.dataset.pages) || 0;
  if (W <= 0 || H <= 0) return;
  const floor = empty ? 0 : FLOOR;   // the empty sheet has no names to read: it is fitted, whatever its size
  // the plate keeps close to what is on it: how wide its longest row of chips would be on one line (measured with room to be so)
  sh.style.width = '2000px';
  const row = Math.max(0, ...[...sh.querySelectorAll<HTMLElement>('.s-fr-row')].map((r) => [...r.children].reduce((a, li) => a + (li as HTMLElement).offsetWidth + 8, -8)));
  const least = Math.max(MIN_INNER, Math.min(ROW_MAX, Math.ceil(row)));
  const tries = Array.from({ length: Math.max(1, Math.min(pages, 6)) }, (_, i) => i + 1).map((c) => {
    sh.style.setProperty('--cols', String(c));
    sh.style.width = `${FRAME + Math.max(least, c * PIC_W + (c - 1) * GAP)}px`;
    const w = sh.offsetWidth, h = sh.offsetHeight, wide = Math.min(W / w, grow ? 1 : SCALE.max);
    return { c, w, h, wide, s: Math.min(wide, H / h) };
  });
  // the largest that fits both ways, and between equals the most compact; where none is big enough to read, the widest the names allow, and the sheet scrolls.
  // A growing stage takes the shortest sheet whose names can be read (the sheet's height is the stage's)
  // (one that rests at a height keeps it while a readable sheet fits there, the largest that does: it grows only when none would)
  const largest = (ts: typeof tries) => ts.reduce((a, b) => (b.s > a.s + 0.002 || (b.s > a.s - 0.002 && b.w * b.h < a.w * a.h) ? b : a));
  const atRest = tries.map((t) => ({ ...t, s: Math.min(t.wide, (rest - 8) / t.h) })).filter((t) => t.s >= floor);
  let pick = grow && !empty
    ? atRest.length ? largest(atRest) : tries.filter((t) => t.s >= floor).sort((a, b) => a.h * a.s - b.h * b.s)[0] ?? tries.reduce((a, b) => (b.s > a.s ? b : a))
    : largest(tries);
  let scroll = pick.s < floor;
  if (grow && !empty) {
    const want = pick.h * pick.s + 8, cap = Math.max(rest, Math.min(innerHeight * GROW_SHARE, GROW_MAX));
    scroll = want > cap;
    st.style.setProperty('--s-stage-h', `${Math.max(rest, Math.min(want, cap))}px`);
  } else if (scroll) pick = [...tries].reverse().find((t) => t.wide >= FLOOR) ?? tries[0];
  sh.style.setProperty('--cols', String(pick.c));
  sh.style.width = `${pick.w}px`;
  sh.style.setProperty('--s', (scroll && !grow ? Math.max(FLOOR, pick.wide) : pick.s).toFixed(4));   // (a growing stage scrolls at the scale it chose)
  st.toggleAttribute('data-scroll', scroll);
  // the line under the sheet stays under it: a stage taller than its sheet (a column with a height of its own) has that much left over, half of it below
  const drawn = sh.offsetHeight * parseFloat(sh.style.getPropertyValue('--s'));
  st.parentElement?.style.setProperty('--s-slack', `${grow || scroll ? 0 : Math.max(0, (st.clientHeight - drawn) / 2 - 4)}px`);
  fade(st);
}

/** Where a scrolling stage is cut, its edge fades out (as far as there is more to scroll to), so that no row is ever cut off hard. */
function fade(st: HTMLElement) {
  const room = st.hasAttribute('data-scroll') ? [st.scrollTop, st.scrollHeight - st.clientHeight - st.scrollTop] : [0, 0];
  st.style.setProperty('--fade-t', `${Math.min(FADE, Math.max(0, room[0]))}px`);
  st.style.setProperty('--fade-b', `${Math.min(FADE, Math.max(0, room[1]))}px`);
}

/**
 * Where the sheet and each of its parts lie in its own layout (not drawn: no transform is in it), each part from the sheet's anchor (its middle, or its top when it scrolls),
 * so a change of the sheet's size does not read as every part having moved.
 */
type Seen = { w: number; h: number; parts: Map<string, [number, number]> };
const anchor = (sh: HTMLElement, el: HTMLElement, top: boolean): [number, number] => [el.offsetLeft - sh.offsetWidth / 2, el.offsetTop - (top ? 0 : sh.offsetHeight / 2)];
const seen = (sh: HTMLElement, top: boolean): Seen => ({ w: sh.offsetWidth, h: sh.offsetHeight, parts: new Map([...sh.querySelectorAll<HTMLElement>('[data-fr-key]')].map((el) => [el.dataset.frKey!, anchor(sh, el, top)])) });

/**
 * The layout has changed (a part came or went, a column came or went): each part that was drawn slides to its new place from where it was drawn (a slide cut short goes on from
 * where it is), and the sheet's edge grows or shrinks from the size it had. Both are transforms, from the old place to the new one, then released to ease out.
 */
function slide(sh: HTMLElement, was: Seen, top: boolean) {
  const els = [...sh.querySelectorAll<HTMLElement>('[data-fr-key]')], drawn = new Map<HTMLElement, DOMMatrix>();
  for (const el of els) { drawn.set(el, new DOMMatrix(getComputedStyle(el).transform)); el.style.transition = 'none'; el.style.transform = ''; }
  const moved = els.filter((el) => {
    const from = was.parts.get(el.dataset.frKey!);
    if (!from || el.dataset.state !== 'in') return false;
    const at = anchor(sh, el, top), m = drawn.get(el)!, dx = from[0] - at[0] + m.m41, dy = from[1] - at[1] + m.m42;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return false;
    el.style.transform = `translate(${dx}px, ${dy}px)`;
    return true;
  });
  const grown = Math.abs(was.w - sh.offsetWidth) > 1 || Math.abs(was.h - sh.offsetHeight) > 1;
  sh.setAttribute('data-flip', '');
  sh.style.setProperty('--edge', grown ? `translateY(${top ? (was.h - sh.offsetHeight) / 2 : 0}px) scale(${was.w / sh.offsetWidth}, ${was.h / sh.offsetHeight})` : 'none');
  void sh.offsetWidth;   // the old places are drawn
  sh.removeAttribute('data-flip');
  sh.style.setProperty('--edge', 'none');
  for (const el of els) {
    if (!moved.includes(el)) { el.style.transition = ''; continue; }
    el.style.transition = 'transform var(--dur-enter) var(--ease-out)';
    el.style.transform = '';
    el.addEventListener('transitionend', () => { el.style.transition = ''; }, { once: true });
  }
}

/**
 * Fits the sheet when its parts change (`sig`) and whenever its column is resized (then without a transition: the sheet follows the column, it does not chase it), and slides what
 * moved when it was the parts that changed.
 */
function useSheet(stage: RefObject<HTMLDivElement | null>, sheet: RefObject<HTMLDivElement | null>, sig: string, plate: RefObject<Glass | null>) {
  const was = useRef<Seen | null>(null);
  /** The glass is as large as the sheet, and drawn as sharp as the sheet is scaled. */
  const glaze = (sh: HTMLElement, jump: boolean) => (sh.hasAttribute('data-empty') ? plate.current?.clear() : plate.current?.fit(sh.offsetWidth, sh.offsetHeight, parseFloat(sh.style.getPropertyValue('--s')) || 1, jump || reduced()));
  useLayoutEffect(() => {
    const st = stage.current, sh = sheet.current;
    if (!st || !sh) return;
    const first = !was.current;
    if (first) st.setAttribute('data-still', '');   // the first fit is not seen arriving: the sheet is there as it is fitted
    fitSheet(st, sh);
    glaze(sh, first);
    if (first) { void sh.offsetWidth; st.removeAttribute('data-still'); }
    const top = st.hasAttribute('data-scroll');
    if (was.current && !reduced()) slide(sh, was.current, top);
    was.current = seen(sh, top);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- (glaze reads refs only)
  }, [stage, sheet, sig]);
  useLayoutEffect(() => {
    const st = stage.current, sh = sheet.current;
    if (!st || !sh) return;
    let still: ReturnType<typeof setTimeout> | undefined, width = st.clientWidth;
    const refit = () => { st.setAttribute('data-still', ''); fitSheet(st, sh); glaze(sh, true); was.current = seen(sh, st.hasAttribute('data-scroll')); clearTimeout(still); still = setTimeout(() => st.removeAttribute('data-still'), 120); };
    // a growing stage is resized by its own fit: only a new width (or a new screen height, below) is a reason to fit again; its height on the way only moves where it is cut
    const ro = new ResizeObserver(() => { if (st.hasAttribute('data-grow') && st.clientWidth === width) { fade(st); return; } width = st.clientWidth; refit(); });
    const edge = () => fade(st);
    ro.observe(st);
    st.addEventListener('scroll', edge, { passive: true });
    sh.addEventListener('transitionend', edge);   // the sheet has come to its size: a stage with a height of its own is cut where it is now, not where it was when the fit began
    addEventListener('resize', refit);
    return () => { ro.disconnect(); st.removeEventListener('scroll', edge); sh.removeEventListener('transitionend', edge); removeEventListener('resize', refit); clearTimeout(still); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- (glaze reads refs only)
  }, [stage, sheet]);
}

/**
 * The sheet leans toward a fine pointer over its column, on a spring, and rocks a little when a part lands on it (`rock`, answered: toward where it landed);
 * never with reduced motion or a sheet that scrolls, and it follows no touch. The glass is told the lean: its light moves with it.
 */
function useLean(stage: RefObject<HTMLDivElement | null>, lean: RefObject<HTMLDivElement | null>, plate: RefObject<Glass | null>) {
  const rock = useRef<(x: number, y: number) => void>(() => {});
  useEffect(() => {
    const st = stage.current, el = lean.current;
    if (!st || !el || reduced()) return;
    const p = window.Kiln.motion.point({ damping: 0.8, response: 0.6 });
    let stop: (() => void) | null = null;
    const go = () => {
      stop ??= window.Kiln.motion.run((dt) => {
        const moving = p.step(dt);
        el.style.transform = p.settled() && !p.x.value && !p.y.value ? '' : `rotateX(${(-p.y.value).toFixed(3)}deg) rotateY(${p.x.value.toFixed(3)}deg)`;
        plate.current?.tilt(-p.y.value, p.x.value);
        if (!moving) { stop = null; return false; }
      });
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || st.hasAttribute('data-scroll')) return;
      const r = st.getBoundingClientRect();
      p.to(((e.clientX - r.left) / r.width - 0.5) * 2 * LEAN, ((e.clientY - r.top) / r.height - 0.5) * 2 * LEAN);
      go();
    };
    const leave = () => { p.to(0, 0); go(); };
    rock.current = (x, y) => { if (st.hasAttribute('data-scroll')) return; p.x.push(x * ROCK); p.y.push(y * ROCK); go(); };
    st.addEventListener('pointermove', move);
    st.addEventListener('pointerleave', leave);
    return () => { rock.current = () => {}; st.removeEventListener('pointermove', move); st.removeEventListener('pointerleave', leave); stop?.(); el.style.transform = ''; };
  }, [stage, lean, plate]);
  return rock;
}

/** The parts that were there a moment ago and are not now, kept (and drawn leaving) for as long as leaving takes. */
function useLeaving(parts: Part[]): Item[] {
  const was = useRef<Part[]>([]);
  const [gone, setGone] = useState<{ part: Part; at: number }[]>([]);
  useEffect(() => {
    const before = was.current;
    was.current = parts;
    // only what was drawn leaves drawn: a part past the limit of its group was never there
    const left = before.flatMap((part, i) => (parts.some((q) => q.key === part.key) || before.filter((q, j) => j < i && q.group === part.group).length >= DRAWN[part.group] ? [] : [{ part, at: i }]));
    if (!left.length) return;
    setGone((g) => [...g, ...left]);
    setTimeout(() => setGone((g) => g.filter((x) => !left.includes(x))), LEAVE_MS);
  }, [parts]);
  const list: Item[] = [...parts];
  for (const g of gone) if (!parts.some((q) => q.key === g.part.key)) list.splice(Math.min(g.at, list.length), 0, { ...g.part, out: true });
  return list;
}

export function Piece({ className }: { className?: string }) {
  const { parts, fresh, phase, failed } = useFirstRead();
  const starting = useIsMutating({ mutationKey: createProjectKey }) > 0;
  const stage = useRef<HTMLDivElement>(null), lean = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null), pane = useRef<HTMLDivElement>(null);
  const plate = useRef<Glass | null>(null);
  const [flat, setFlat] = useState(false);   // no glass can be drawn here: the sheet draws a flat plate of its own
  // where each new part is on its way: still to leave its word (no entry), travelling, or there; and which have just landed (hot)
  const [way, setWay] = useState<Record<string, 'fly' | 'in'>>({});
  const [warm, setWarm] = useState<string[]>([]);
  const scheduled = useRef(new Set<string>());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const latest = useRef(parts);
  useEffect(() => { latest.current = parts; });

  const list = useLeaving(parts);
  const shown = (g: Group) => {
    const own = list.filter((p) => p.group === g);
    let live = 0;
    return { items: own.filter((p) => p.out || live++ < DRAWN[g]), more: own.filter((p) => !p.out).length - DRAWN[g] };
  };
  const people = shown('person'), pages = shown('page'), records = shown('record');
  const sig = [people, pages, records].map((g) => `${g.items.map((p) => p.key + (p.out ? '!' : '')).join(',')}+${Math.max(0, g.more)}`).join('|');

  // the glass is made before the sheet is first fitted (effects run in order), and given up with the piece
  useLayoutEffect(() => {
    const g = pane.current && glass(pane.current, () => { plate.current = null; setFlat(true); });
    plate.current = g;
    setFlat(!g);
    return () => { g?.dispose(); plate.current = null; };
  }, []);
  useSheet(stage, sheet, sig, plate);
  const rock = useLean(stage, lean, plate);
  const reading = phase !== 'idle';
  useEffect(() => { plate.current?.heat(starting ? 0 : reading ? HEAT.reading : HEAT.made); }, [reading, starting, flat]);

  const place = (key: string) => () => sheet.current?.querySelector<HTMLElement>(`[data-fr-key="${CSS.escape(key)}"]`) ?? null;
  // a part lands: it is there, hot, and the character looks at it; the heat goes a moment later and the edge cools
  const land = (key: string) => {
    setWay((w) => ({ ...w, [key]: 'in' }));
    setWarm((w) => [...w, key]);
    const el = place(key)(), sh = sheet.current;
    if (el) cinderNow()?.attend(el, 900);
    if (el && sh) {
      // where it is, from the sheet's middle, in the sheet's own px (as drawn: a part that slides to a new place takes its bloom with it): the glass blooms there, and the plate rocks toward it
      const at = (): [number, number] | null => {
        const now = place(key)();
        if (!now) return null;
        const e = now.getBoundingClientRect(), r = sh.getBoundingClientRect(), k = r.width / sh.offsetWidth || 1;
        return [(e.left + e.width / 2 - r.left - r.width / 2) / k, (e.top + Math.min(e.height, 84 * k) / 2 - r.top - r.height / 2) / k];
      };
      plate.current?.spot(at, reduced() ? 0.4 : 1);   // (with reduced motion the parts all come at once: so would their blooms)
      const [x, y] = at() ?? [0, 0];
      rock.current((2 * x) / sh.offsetWidth, (2 * y) / sh.offsetHeight);
    }
    timers.current.push(setTimeout(() => setWarm((w) => w.filter((k) => k !== key)), HOT_HOLD));
  };
  const go = (key: string) => {
    if (!latest.current.some((p) => p.key === key) || !place(key)()) return;
    if (reduced() || !markOf(key)) { land(key); return; }   // no travel: with reduced motion, or when its word is not on screen, it comes where it belongs
    setWay((w) => ({ ...w, [key]: 'fly' }));
  };
  // new parts leave their words one after another; those that were there when this piece was drawn are simply there
  useEffect(() => {
    for (const p of parts) {
      if (!fresh.has(p.key) || scheduled.current.has(p.key)) continue;
      scheduled.current.add(p.key);
      timers.current.push(setTimeout(() => go(p.key), Math.max(0, p.at + p.order * STAGGER - Date.now())));
    }
  });
  // a part that is gone is forgotten: the same name typed again is a new part, and travels again
  useEffect(() => {
    const gone = [...scheduled.current].filter((k) => !parts.some((p) => p.key === k));
    if (!gone.length) return;
    for (const k of gone) scheduled.current.delete(k);
    setWay((w) => Object.fromEntries(Object.entries(w).filter(([k]) => !gone.includes(k))));
  }, [parts]);
  useEffect(() => () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    scheduled.current.clear();
  }, []);

  const stateOf = (p: Item) => (p.out ? 'out' : way[p.key] ?? (fresh.has(p.key) ? 'wait' : 'in'));
  const part = (p: Item, cls?: string) => (
    <li key={p.key} className={cn('s-fr-part', cls)} data-fr-key={p.key} data-state={stateOf(p)} data-hot={warm.includes(p.key) ? '' : undefined}><PartBody part={p} /></li>
  );
  const more = (n: number, cls?: string) => n > 0 && <li key="more" className={cn('s-fr-part', cls)} data-state="in"><span className="s-fr-chip s-fr-more"><span>+{n} more</span></span></li>;

  const flying = list.filter((p) => !p.out && way[p.key] === 'fly');
  const saying = (g: Group, s: ReturnType<typeof shown>) => {
    const own = parts.filter((p) => p.group === g);
    return own.length ? `${GROUP_WORDS[g]}: ${own.slice(0, DRAWN[g]).map((p) => p.name).join(', ')}${s.more > 0 ? `, and ${s.more} more` : ''}` : null;
  };
  const said = [saying('page', pages), saying('person', people), saying('record', records)].filter(Boolean) as string[];

  return (
    <div className={cn('s-fr-piece', className)} data-starting={starting || undefined}>
      <div ref={stage} className="s-fr-stage">
        <div ref={lean} className="s-fr-lean">
          <div ref={sheet} className="s-fr-sheet" aria-hidden="true" data-empty={list.length ? undefined : ''} data-reading={reading ? '' : undefined} data-flat={flat ? '' : undefined} data-pages={pages.items.length}>
            <div ref={pane} className="s-fr-glass" />
            {(people.items.length > 0 || people.more > 0) && (
              <ul className="s-fr-row">{people.items.map((p) => part(p))}{more(people.more)}</ul>
            )}
            {pages.items.length > 0 && <ul className="s-fr-pages">{pages.items.map((p) => part(p, 's-fr-page'))}{more(pages.more, 's-fr-pagemore')}</ul>}
            {(records.items.length > 0 || records.more > 0) && (
              <ul className="s-fr-row">{records.items.map((p) => part(p))}{more(records.more)}</ul>
            )}
          </div>
        </div>
      </div>
      <p className="s-fr-note">{failed ? FAILED : NOTE}</p>
      {/* for a screen reader: the same parts as a list, said politely when it changes */}
      <div className="k-sr" role="status" aria-live="polite" aria-atomic="true">
        {said.length > 0 && <ul aria-label="What Studio has understood so far">{said.map((t) => <li key={t}>{t}</li>)}</ul>}
        {failed && FAILED}
      </div>
      {flying.map((p) => <Flier key={p.key} part={p} place={place(p.key)} onLand={() => land(p.key)} />)}
    </div>
  );
}

