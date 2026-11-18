'use client';

/**
 * Home's first read (spec 2026-11-17-studio-home-alive-design.md §2): what Studio understands of the words in the composer while they are
 * still being written, the one place that asks for it and the one place every part of Home reads it from (the composer's marks, the piece,
 * the returning column's cross-fade): `useFirstRead()` takes no arguments, and `firstRead.feed(text)` is all the composer does.
 *
 * A read is asked for when typing has paused (900 ms on the subscription, 500 with a key: the route says which), the words are at least 8
 * characters and not the ones last read, and never while an input method is composing. Only the first 600 characters go. A new call cancels
 * the one in flight, and an answer for older words is dropped. The answer is applied as a difference, keyed by name: what was understood
 * stays put, what is no longer there leaves, what is new lands, one after another. It never blocks anything: when it fails, times out, is
 * refused or is not a read, the last good read stays and `failed` says so. A Studio whose server has no first read at all (404, 501) is not a
 * failure to tell anyone about: no more calls are made on this page, nothing is said, and Home is the composer it always was (a starter idea's
 * stored read still forms).
 */
import { useSyncExternalStore } from 'react';
import { FIRST_READ, type FirstRead, type FirstReadKind, type PageShape } from 'studio-shared';
import { fetchFirstRead, StudioError } from '@/lib/studio/api';

export type Group = 'page' | 'person' | 'record';
/** One thing understood: where it sits in the words it came from (`span`, into `FirstReadView.text`), and when and in what order it was understood. */
export type Part = { key: string; group: Group; name: string; shape?: PageShape; span: [number, number]; at: number; order: number };

export type FirstReadView = {
  /** Everything understood so far, in the order it was understood (a part keeps its place between reads). */
  parts: Part[];
  /** The words `parts` were read from: their spans point into it. */
  text: string;
  /** What the last read says this is, until there is one. */
  kind: FirstReadKind | null;
  /** `waiting`: typing has paused and a call is about to go; `reading`: a call is out. Both: Studio is listening. */
  phase: 'idle' | 'waiting' | 'reading';
  /** The parts understood within the last `HOT_MS`: their words are marked hot, then cool. */
  hot: ReadonlySet<string>;
  /** The parts understood within the last `FRESH_MS`: they are still to travel from their words, or on their way (a part older than that is simply there). */
  fresh: ReadonlySet<string>;
  /** The last call gave no read (it failed, timed out, was refused, or answered with something that is not one): `parts` are the last good read. */
  failed: boolean;
};

/** How long a word is hot after it is understood, in ms: about as long as its part takes to travel (after it has left, `STAGGER` ms after the one before); it then cools over Kiln's cooling time. */
export const HOT_MS = 800;
/** Parts leave their words one after another, this many ms apart. */
export const STAGGER = 90;
export const FRESH_MS = 2400;
const NONE: ReadonlySet<string> = new Set();
const EMPTY: FirstReadView = { parts: [], text: '', kind: null, hot: NONE, fresh: NONE, phase: 'idle', failed: false };
let state = EMPTY;
const subs = new Set<() => void>();
const set = (patch: Partial<FirstReadView>) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
const phaseTo = (phase: FirstReadView['phase']) => { if (state.phase !== phase) set({ phase }); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** What Studio has understood of the words in the composer, for any component on Home. */
export const useFirstRead = (): FirstReadView => useSyncExternalStore(subscribe, () => state, () => EMPTY);

/* ---------------- spans, moved with the words ---------------- */
const inWord = (c: string | undefined) => !!c && /[\p{L}\p{N}_'’-]/u.test(c);

/**
 * Where the words of `spans` (in `from`) are in `to`, the same words after an edit: a span the edit touched, or whose word now has more of itself
 * on either side, is `null`. A mark is never drawn on a word it was not read from.
 */
export function carry(from: string, to: string, spans: [number, number][]): ([number, number] | null)[] {
  if (from === to) return spans;
  const n = Math.min(from.length, to.length);
  let a = 0;
  while (a < n && from[a] === to[a]) a++;
  let b = 0;
  while (b < n - a && from[from.length - 1 - b] === to[to.length - 1 - b]) b++;
  const d = to.length - from.length;
  return spans.map(([s, e]) => {
    const at: [number, number] | null = e <= a ? [s, e] : s >= from.length - b ? [s + d, e + d] : null;
    return at && to.slice(at[0], at[1]) === from.slice(s, e) && !inWord(to[at[0] - 1]) && !inWord(to[at[1]]) ? at : null;
  });
}

/* ---------------- what a read adds, and takes away ---------------- */
type Raw = Omit<Part, 'at' | 'order'>;
const keyOf = (group: Group, name: string) => `${group}:${name.toLowerCase()}`;
const flatten = (r: FirstRead): Raw[] => [
  ...r.pages.map((x) => ({ key: keyOf('page', x.name), group: 'page' as const, name: x.name, shape: x.shape, span: x.span })),
  ...r.people.map((x) => ({ key: keyOf('person', x.name), group: 'person' as const, name: x.name, span: x.span })),
  ...r.records.map((x) => ({ key: keyOf('record', x.name), group: 'record' as const, name: x.name, span: x.span })),
].sort((a, b) => a.span[0] - b.span[0]);

/** Applies a read as a difference: what is still there keeps its place (its span and shape follow the words), what is gone leaves, what is new is added after, in the order of the words. */
function apply(raw: Raw[], text: string, kind: FirstReadKind, failed = false) {
  const now = Date.now();
  const same = (a: Raw, b: Raw) => a.name === b.name && a.shape === b.shape && a.span[0] === b.span[0] && a.span[1] === b.span[1];
  const kept = state.parts.flatMap((p) => { const r = raw.find((x) => x.key === p.key); return r ? [same(p, r) ? p : { ...p, name: r.name, shape: r.shape, span: r.span }] : []; });
  const fresh = raw.filter((r) => !state.parts.some((p) => p.key === r.key)).map((r, order) => ({ ...r, at: now, order }));
  const parts = [...kept, ...fresh];
  const unchanged = parts.length === state.parts.length && parts.every((p, i) => p === state.parts[i]);
  const born = fresh.map((p) => p.key);
  set({ parts: unchanged ? state.parts : parts, text, kind, failed, ...(born.length && { hot: new Set([...state.hot, ...born]), fresh: new Set([...state.fresh, ...born]) }) });
  const gone = (of: 'hot' | 'fresh', keys: string[]) => () => set({ [of]: new Set([...state[of]].filter((k) => !keys.includes(k))) });
  for (const p of fresh) setTimeout(gone('hot', [p.key]), HOT_MS + p.order * STAGGER);
  if (born.length) setTimeout(gone('fresh', born), FRESH_MS);
}

/* ---------------- the call ---------------- */
let timer: ReturnType<typeof setTimeout> | undefined;
let ctrl: AbortController | null = null;
let seq = 0;
let latest = '', want: FirstReadKind | undefined;
let attempted = '';   // the words last sent: the same words are not sent again
let pauseMs: number = FIRST_READ.pauseMs.subscription;
let held = false, composing = false, retryOnline = false;
let absent = false;   // this Studio's server has no first read: asked once, not again
let stored: { text: string; read: FirstRead } | null = null;

/** Nothing waits, and a call that is out is ended: its words were not read, so they are not counted as tried (typed back to, they are read). */
const cancel = () => { clearTimeout(timer); seq++; if (ctrl) { ctrl.abort(); ctrl = null; attempted = state.text; } };

function fire() {
  const line = latest.slice(0, FIRST_READ.maxChars);
  if (!navigator.onLine) { retryOnline = true; set({ phase: 'idle' }); return; }   // offline: no call, and the connection note says why
  retryOnline = false;
  attempted = line;
  const mine = ++seq, c = (ctrl = new AbortController());
  set({ phase: 'reading' });
  // (what is already understood goes with the words: the same thing keeps its name and its shape in the next read)
  const had = state.parts.map((p) => (p.group === 'page' ? `page: ${p.name} (${p.shape ?? 'page'})` : `${p.group}: ${p.name}`));
  fetchFirstRead({ line, kind: want, ...(had.length && { had }) }, AbortSignal.any([c.signal, AbortSignal.timeout(FIRST_READ.waitMs)])).then(
    ({ pauseMs: pause, ...read }) => {
      if (mine !== seq || latest.slice(0, FIRST_READ.maxChars) !== line) return;   // older words: dropped
      if (pause) pauseMs = pause;
      ctrl = null;
      // a span past the words it was read from is a read that is wrong, not one to draw
      apply(flatten(read).filter((r) => r.span[1] <= line.length), line, read.kind);
      set({ phase: 'idle' });
    },
    (e) => {
      if (mine !== seq) return;
      ctrl = null;
      if (e instanceof StudioError && (e.status === 404 || e.status === 501)) { absent = true; set({ phase: 'idle' }); return; }
      set({ phase: 'idle', failed: true });
    },
  );
}

/** A starter idea's stored read as far as `text` of it has been written: a part is understood once its word is whole. */
function showStored(text: string) {
  const s = stored!, whole = text.length === s.text.length;
  apply(flatten(s.read).filter((r) => r.span[1] < text.length || (whole && r.span[1] <= text.length)), text, s.read.kind);
  set({ phase: 'idle', failed: false });
}

export const firstRead = {
  /** The composer's words, as they are now. Calls are made, held back or dropped as the design says; this is all the composer tells it. */
  feed(text: string, kind?: FirstReadKind) {
    latest = text; want = kind;
    if (held) return;
    clearTimeout(timer);
    if (stored) {
      if (stored.text.startsWith(text)) { cancel(); showStored(text); return; }   // an idea being written, or all of it: its read is stored, no call
      stored = null;   // the words have gone their own way
    }
    if (!text.trim()) { cancel(); attempted = ''; if (state !== EMPTY) { state = EMPTY; subs.forEach((f) => f()); } return; }   // emptied: what was understood goes, and nothing waits
    const line = text.slice(0, FIRST_READ.maxChars);
    if (ctrl && line !== attempted) cancel();   // the words in flight are not the words now: their answer would be dropped
    if (absent || composing || text.trim().length < FIRST_READ.minChars || line === attempted) { phaseTo(ctrl ? 'reading' : 'idle'); return; }
    phaseTo('waiting');
    timer = setTimeout(fire, pauseMs);
  },
  /** An idea's words are about to be written: its read is stored and applied as they are written, with no call. */
  idea(text: string, read: FirstRead) {
    cancel(); stored = { text, read };
    set({ kind: read.kind, phase: 'idle', failed: false });
  },
  /** An input method starts or ends composing: nothing is read in the middle of a character. */
  compose(on: boolean) {
    composing = on;
    if (on) clearTimeout(timer); else firstRead.feed(latest, want);
  },
  /** A start is under way: what was understood stays as it is, whatever the composer does. */
  hold(on: boolean) { held = on; if (on) { cancel(); phaseTo('idle'); } },   // a read still out is not wanted now
  /** Home is left: nothing is waited for, and the next Home starts from its own words. */
  reset() { cancel(); held = false; composing = false; stored = null; attempted = ''; latest = ''; if (state !== EMPTY) { state = EMPTY; subs.forEach((f) => f()); } },
  /** The last read, for Start to carry as a hint; none when nothing was understood. */
  last(): FirstRead | undefined {
    const { parts, kind } = state;
    if (!parts.length || !kind) return undefined;
    const of = (g: Group) => parts.filter((p) => p.group === g);
    return {
      kind,
      pages: of('page').map((p) => ({ name: p.name, shape: p.shape ?? 'page', span: p.span })),
      people: of('person').map((p) => ({ name: p.name, span: p.span })),
      records: of('record').map((p) => ({ name: p.name, span: p.span })),
    };
  },
};

// back online: the words that were not read for want of a connection are read now
if (typeof window !== 'undefined') window.addEventListener('online', () => { if (retryOnline) { attempted = ''; firstRead.feed(latest, want); } });
