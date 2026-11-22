'use client';

/**
 * Kit element `availabilityGrid`: when2meet-style times people are free. Each row of `source` is a stretch of time one
 * person is free (`start`, `end`, and `person`, a link to who). People paint the cells of a days × hours grid: a drag
 * paints (or clears) a rectangle, a click or Space flips one cell, Shift and the arrow keys stretch a block. What is
 * painted shows at once and is saved a moment later as whole stretches: painted cells next to each other become one
 * row, and the rows already kept are changed, made or removed to match (`api.update` / `api.create` / `api.remove`),
 * leaving any part of a row outside the grid as it was. A refused save goes back to what the server keeps and says why.
 *
 * `mode: group` lays everyone's times over each other as a heat map (darker: more people free), names who is free on
 * the cell under the pointer or the focus, and lists the best times. Looks: `paint` (a big grid, days as columns),
 * `heat` (a tighter grid with the best times — or your own — listed beside it), `compact` (days as rows, the hours a
 * strip that scrolls across: phone first).
 */
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarClockIcon, ChevronLeftIcon, ChevronRightIcon, Loader2Icon, UsersIcon } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { addDays, daysBetween, formatDay, part, toDay, today, type Day, type ElBase } from './el-kit';
import { entity as entitySpec, hasAny } from './spec';
import { t, tn } from './text';
import { locale, useViewList, whereDefaults, type ViewQuery, type ViewRow } from './view-hooks';

export type AvailabilityLook = 'paint' | 'heat' | 'compact';

const EL = 'availabilityGrid';
const MIN = 60_000;
const SAVE_MS = 600;

interface Span {
  start: number;
  end: number;
}

interface Kept extends Span {
  id: string;
  pid: string;
  row: ViewRow;
}

/** A local calendar day's moment, `min` minutes after its midnight. */
const atMin = (day: Day, min: number): number => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 0, min).getTime();
};
const clockOf = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
const hourOf = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: 'numeric' });
function minutesOf(hhmm: string | undefined, fallback: number): number {
  const m = /^(\d{1,2}):?(\d{2})?$/.exec(String(hhmm ?? '').trim());
  if (!m) return fallback;
  return Math.min(24 * 60, Number(m[1]) * 60 + Number(m[2] ?? 0));
}

/** Spans joined where they touch or overlap, in order. */
function merge(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else out.push({ ...s });
  }
  return out;
}

/** What is left of a span once these windows are taken out of it. */
function minus(span: Span, windows: Span[]): Span[] {
  let parts: Span[] = [{ ...span }];
  for (const w of windows) {
    parts = parts.flatMap((p) => {
      if (w.end <= p.start || w.start >= p.end) return [p];
      const out: Span[] = [];
      if (w.start > p.start) out.push({ start: p.start, end: w.start });
      if (w.end < p.end) out.push({ start: w.end, end: p.end });
      return out;
    });
  }
  return parts.filter((p) => p.end > p.start);
}

/** The rows to change so that the kept rows cover exactly the wanted spans. */
function plan(rows: Kept[], wanted: Span[]): { create: Span[]; update: { id: string; span: Span }[]; remove: string[] } {
  const left = [...rows];
  const todo: Span[] = [];
  for (const w of wanted) {
    const i = left.findIndex((r) => r.start === w.start && r.end === w.end);
    if (i >= 0) left.splice(i, 1);
    else todo.push(w);
  }
  const create: Span[] = [];
  const update: { id: string; span: Span }[] = [];
  for (const w of todo) {
    let best = -1;
    let most = 0;
    for (const [i, r] of left.entries()) {
      const o = Math.min(r.end, w.end) - Math.max(r.start, w.start);
      if (o > most) {
        most = o;
        best = i;
      }
    }
    if (best >= 0) update.push({ id: left.splice(best, 1)[0].id, span: w });
    else create.push(w);
  }
  return { create, update, remove: left.map((r) => r.id) };
}

/** A person's name from a row: the `name` template, or the linked record's own name. */
function personName(row: ViewRow, person: string | undefined): string {
  const p = person ? row[person] : undefined;
  if (p && typeof p === 'object') {
    const o = p as ViewRow;
    return String(o.fullName ?? o.name ?? ([o.firstName, o.lastName].filter(Boolean).join(' ') || o.email || ''));
  }
  return '';
}

export function ElAvailabilityGrid({
  v,
  source,
  start: startField,
  end: endField,
  person,
  name,
  me,
  days: daysProp,
  from,
  count = 7,
  hours = ['08:00', '20:00'],
  step: stepProp = 30,
  mode = 'mine',
  title,
  readOnly = false,
  live,
  variant = 'paint',
  studio,
  parts,
  className,
}: Omit<ElBase, 'variant'> & {
  source: ViewQuery;
  start: string;
  end: string;
  person?: string;
  name?: (r: ViewRow) => string;
  me?: unknown;
  days?: unknown[];
  from?: unknown;
  count?: number;
  hours?: string[];
  step?: number;
  mode?: 'mine' | 'group';
  title?: string;
  readOnly?: boolean;
  live?: number;
  variant?: AvailabilityLook | string;
}) {
  const look: AvailabilityLook = variant === 'heat' || variant === 'compact' ? variant : 'paint';
  const group = mode === 'group';
  const qc = useQueryClient();
  const e = entitySpec(source.entity);
  const step = [15, 30, 60].includes(Number(stepProp)) ? Number(stepProp) : 30;
  const open = minutesOf(hours[0], 8 * 60);
  const close = Math.max(open + step, minutesOf(hours[1], 20 * 60));
  const S = Math.max(1, Math.floor((close - open) / step));
  const stepMs = step * MIN;

  // the days: the ones given, or `count` from `from` (today), moved a page at a time
  const fixed = React.useMemo(() => {
    if (!Array.isArray(daysProp)) return null;
    return [...new Set(daysProp.map((d) => toDay(d)).filter((d): d is Day => !!d))].sort();
  }, [daysProp]);
  const [page, setPage] = React.useState(0);
  const firstDay = toDay(from) ?? today();
  const n = Math.max(1, Math.min(31, Math.round(Number(count) || 7)));
  const dayList: Day[] = fixed ?? Array.from({ length: n }, (_, i) => addDays(firstDay, page * n + i));
  const D = dayList.length;
  const cellStart = (d: number, i: number) => atMin(dayList[d], open + i * step);
  const windows: Span[] = dayList.map((day) => ({ start: atMin(day, open), end: atMin(day, open + S * step) }));

  const first = dayList[0];
  const last = dayList[D - 1];
  const fromIso = first ? new Date(atMin(first, 0)).toISOString() : undefined;
  const list = useViewList(
    first
      ? { ...source, range: { from: fromIso, days: daysBetween(first, last) + 1, by: startField, end: endField }, limit: 1000, ...(live ? { live } : {}) }
      : null,
  );

  const fk = person ? ((e.fields[person] as { fk?: string } | undefined)?.fk ?? `${person}Id`) : '';
  const meId = me !== undefined && me !== null && me !== '' ? String(typeof me === 'object' ? (me as ViewRow).id : me) : v.user?.id ? String(v.user.id) : '';
  const pidOf = React.useCallback((row: ViewRow) => (person ? String(row[fk] ?? (row[person] as ViewRow | undefined)?.id ?? row[person] ?? '') : ''), [person, fk]);
  const kept: Kept[] = React.useMemo(
    () =>
      list.rows
        .map((r) => ({ id: String(r.id), row: r, pid: pidOf(r), start: new Date(String(r[startField])).getTime(), end: new Date(String(r[endField])).getTime() }))
        .filter((r) => Number.isFinite(r.start) && Number.isFinite(r.end) && r.end > r.start),
    [list.rows, startField, endField, pidOf],
  );
  const isMine = (r: Kept) => (person ? !!meId && r.pid === meId : !group);
  const mineRows = kept.filter(isMine);

  /** The cells a span covers (at least half of each). */
  const cellsOf = React.useCallback(
    (s: Span): number[] => {
      const out: number[] = [];
      dayList.forEach((_, d) => {
        const w = windows[d];
        if (s.end <= w.start || s.start >= w.end) return;
        const lo = Math.max(0, Math.floor((s.start - w.start) / stepMs));
        const hi = Math.min(S - 1, Math.floor((s.end - 1 - w.start) / stepMs));
        for (let i = lo; i <= hi; i++) {
          const cs = w.start + i * stepMs;
          const o = Math.min(s.end, cs + stepMs) - Math.max(s.start, cs);
          if (o * 2 >= stepMs) out.push(d * S + i);
        }
      });
      return out;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayList.join(','), S, stepMs, open],
  );

  const serverMine = React.useMemo(() => {
    const set = new Set<number>();
    for (const r of mineRows) for (const c of cellsOf(r)) set.add(c);
    return set;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept, meId, cellsOf, group, person]);

  // everyone else, per cell: who is free
  const others = React.useMemo(() => {
    const per: Set<string>[] = Array.from({ length: D * S }, () => new Set<string>());
    const names = new Map<string, string>();
    for (const r of kept) {
      if (person && isMine(r)) continue;
      const who = r.pid || `~${r.id}`;
      if (!names.has(who)) names.set(who, name?.(r.row) || personName(r.row, person) || t('el.availabilityGrid.someone'));
      for (const c of cellsOf(r)) per[c].add(who);
    }
    return { per, names };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept, meId, cellsOf, D, S, person]);

  const [paint, setPaint] = React.useState<Set<number> | null>(null);
  const mine = paint ?? serverMine;
  const canPaint = !readOnly && !!v.user && (!group || !!person) && hasAny(v.roles, e.access.create);
  const [status, setStatus] = React.useState<'idle' | 'pending' | 'saving' | 'saved' | 'error'>('idle');
  const [say, setSay] = React.useState('');

  // ── saving: debounced, whole stretches, one batch ──
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const gen = React.useRef(0);
  const busy = React.useRef(false);
  const dirtyDays = React.useRef(new Set<number>());
  const latest = React.useRef({ mine, mineRows, windows, dayList, cellStart, S });
  latest.current = { mine, mineRows, windows, dayList, cellStart, S };

  const flush = React.useCallback(async () => {
    if (busy.current) return;
    const g = gen.current;
    const dirty = [...dirtyDays.current];
    dirtyDays.current = new Set();
    if (!dirty.length) return;
    const L = latest.current;
    const wins = dirty.map((d) => L.windows[d]);
    // the painted stretches of the changed days, and what lies outside them of the rows that reach in
    const wanted: Span[] = [];
    for (const d of dirty) {
      let runStart = -1;
      for (let i = 0; i <= L.S; i++) {
        const on = i < L.S && L.mine.has(d * L.S + i);
        if (on && runStart < 0) runStart = i;
        if (!on && runStart >= 0) {
          wanted.push({ start: L.cellStart(d, runStart), end: L.cellStart(d, i - 1) + stepMs });
          runStart = -1;
        }
      }
    }
    const touched = L.mineRows.filter((r) => wins.some((w) => r.start < w.end && r.end > w.start));
    for (const r of touched) wanted.push(...minus(r, wins));
    const p = plan(touched, merge(wanted));
    if (!p.create.length && !p.update.length && !p.remove.length) {
      if (g === gen.current) setStatus('idle');
      return;
    }
    busy.current = true;
    setStatus('saving');
    const body = (s: Span): Record<string, unknown> => ({ [startField]: new Date(s.start).toISOString(), [endField]: new Date(s.end).toISOString() });
    // a person link the server doesn't fill itself (an owner, a "$actor" default) is sent
    const own = person && meId && !Object.values(e.owner ?? {}).includes(person) && !e.fields[person]?.system ? { [fk]: meId } : {};
    const results = await Promise.allSettled([
      ...p.create.map((s) => api.create(source.entity, { ...whereDefaults(source), ...body(s), ...own })),
      ...p.update.map((u) => api.update(source.entity, u.id, body(u.span))),
      ...p.remove.map((id) => api.remove(source.entity, id)),
    ]);
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    try {
      await qc.invalidateQueries({ queryKey: ['view', source.entity] });
    } catch {
      /* the next read shows it */
    }
    busy.current = false;
    if (failed) {
      const why = errorMessage(failed.reason);
      toast.error(t('el.availabilityGrid.failed', { reason: why }));
      setSay(t('el.availabilityGrid.failed', { reason: why }));
      setStatus('error');
      // back to what the server keeps
      if (g === gen.current) setPaint(null);
      return;
    }
    if (g === gen.current && !dirtyDays.current.size) {
      setPaint(null);
      setStatus('saved');
    } else {
      timer.current = setTimeout(() => void flush(), SAVE_MS);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, source.entity, startField, endField, person, meId, fk, stepMs]);

  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  // leaving the page with paint not yet saved: save it now
  React.useEffect(() => {
    const go = () => {
      if (dirtyDays.current.size) void flush();
    };
    window.addEventListener('pagehide', go);
    return () => window.removeEventListener('pagehide', go);
  }, [flush]);

  /** Set cells to a value (over a starting set), mark their days to save, and save a moment later. */
  const setCells = (cells: number[], on: boolean, base?: Set<number>) => {
    if (!canPaint || !cells.length) return;
    const next = new Set(base ?? latest.current.mine);
    for (const c of cells) {
      if (on) next.add(c);
      else next.delete(c);
      dirtyDays.current.add(Math.floor(c / S));
    }
    if (base) for (const c of latest.current.mine) if (!next.has(c) !== !latest.current.mine.has(c)) dirtyDays.current.add(Math.floor(c / S));
    setPaint(next);
    latest.current = { ...latest.current, mine: next };
    gen.current++;
    setStatus('pending');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_MS);
  };
  const rect = (a: number, b: number): number[] => {
    const [da, ia] = [Math.floor(a / S), a % S];
    const [db, ib] = [Math.floor(b / S), b % S];
    const out: number[] = [];
    for (let d = Math.min(da, db); d <= Math.max(da, db); d++) for (let i = Math.min(ia, ib); i <= Math.max(ia, ib); i++) out.push(d * S + i);
    return out;
  };

  // ── counts ──
  const everyone = new Set<string>(others.names.keys());
  const iAnswered = mine.size > 0;
  const total = everyone.size + (iAnswered && (group || person) ? 1 : 0);
  const countAt = (c: number) => (others.per[c]?.size ?? 0) + (mine.has(c) ? 1 : 0);
  const freeAt = (c: number): string[] => [...(mine.has(c) ? [t('el.availabilityGrid.you')] : []), ...[...(others.per[c] ?? [])].map((p) => others.names.get(p) ?? '')];
  const busyAt = (c: number): string[] => [...(iAnswered && !mine.has(c) ? [t('el.availabilityGrid.you')] : []), ...[...everyone].filter((p) => !others.per[c]?.has(p)).map((p) => others.names.get(p) ?? '')];
  const max = group ? Math.max(0, ...Array.from({ length: D * S }, (_, c) => countAt(c))) : 0;

  /** Stretches of a day where the same people are free (group), or where you are (mine). */
  const runs = React.useMemo(() => {
    const out: { d: number; a: number; b: number; n: number; key: string }[] = [];
    for (let d = 0; d < D; d++) {
      let cur: (typeof out)[number] | null = null;
      for (let i = 0; i <= S; i++) {
        const c = d * S + i;
        const n_ = i < S ? (group ? countAt(c) : mine.has(c) ? 1 : 0) : 0;
        const key = i < S && n_ ? (group ? [...(mine.has(c) ? ['~me'] : []), ...[...others.per[c]].sort()].join('|') : 'me') : '';
        if (cur && key === cur.key) cur.b = i;
        else {
          if (cur) out.push(cur);
          cur = key ? { d, a: i, b: i, n: n_, key } : null;
        }
      }
    }
    return group ? out.sort((x, y) => y.n - x.n || y.b - y.a - (x.b - x.a) || x.d - y.d || x.a - y.a).slice(0, 5) : out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine, others, D, S, group]);
  const best = new Set<number>();
  if (group && max > 0) for (const r of runs) if (r.n === max) for (let i = r.a; i <= r.b; i++) best.add(r.d * S + i);

  // ── the cursor and the keyboard ──
  const [cursor, setCursor] = React.useState(0);
  const [hot, setHot] = React.useState<number | null>(null);
  const brush = React.useRef(true);
  const anchor = React.useRef<{ cell: number; snapshot: Set<number> } | null>(null);
  const gridRef = React.useRef<HTMLDivElement>(null);
  const hintId = React.useId();
  const cur = Math.min(cursor, D * S - 1);
  const moveFocus = (c: number) => {
    setCursor(c);
    setHot(c);
    requestAnimationFrame(() => gridRef.current?.querySelector<HTMLElement>(`[data-cell="${c}"]`)?.focus());
  };
  const onKey = (ev: React.KeyboardEvent) => {
    const rtl = typeof document !== 'undefined' && document.dir === 'rtl';
    const across = look === 'compact' ? 'slot' : 'day';
    let d = Math.floor(cur / S);
    let i = cur % S;
    const k = ev.key;
    const horiz = k === 'ArrowLeft' || k === 'ArrowRight';
    const sign = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1;
    const dir = horiz && rtl ? -sign : sign;
    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
      const moveDay = horiz ? across === 'day' : across !== 'day';
      if (moveDay) d = Math.max(0, Math.min(D - 1, d + dir));
      else i = Math.max(0, Math.min(S - 1, i + dir));
    } else if (k === 'Home') {
      if (ev.ctrlKey) d = 0;
      i = 0;
    } else if (k === 'End') {
      if (ev.ctrlKey) d = D - 1;
      i = S - 1;
    } else if (k === 'PageUp' || k === 'PageDown') {
      d = k === 'PageUp' ? 0 : D - 1;
    } else if (k === ' ' || k === 'Enter') {
      ev.preventDefault();
      anchor.current = null;
      if (!canPaint) return;
      const on = !mine.has(cur);
      brush.current = on;
      setCells([cur], on);
      setSay(on ? t('el.availabilityGrid.markedFree', { time: cellName(cur) }) : t('el.availabilityGrid.markedBusy', { time: cellName(cur) }));
      return;
    } else if (k === 'Escape') {
      anchor.current = null;
      return;
    } else return;
    ev.preventDefault();
    const next = d * S + i;
    if (ev.shiftKey && canPaint && k.startsWith('Arrow')) {
      if (!anchor.current) anchor.current = { cell: cur, snapshot: new Set(mine) };
      const cells = rect(anchor.current.cell, next);
      setCells(cells, brush.current, anchor.current.snapshot);
      setSay(tn(brush.current ? 'el.availabilityGrid.blockFree' : 'el.availabilityGrid.blockBusy', cells.length));
    } else if (!ev.shiftKey) anchor.current = null;
    moveFocus(next);
  };

  // ── the pointer: a drag paints a rectangle (a finger on the strip taps instead, so the strip still scrolls) ──
  const held = React.useRef<{ from: number; on: boolean; snapshot: Set<number>; pointer: number; tapOnly: boolean; moved: boolean } | null>(null);
  const cellAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-cell]');
    if (!el || !gridRef.current?.contains(el)) return null;
    return Number(el.dataset.cell);
  };
  const onPointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!canPaint || ev.button !== 0) return;
    const c = cellAt(ev.clientX, ev.clientY);
    if (c === null) return;
    const tapOnly = look === 'compact' && ev.pointerType === 'touch';
    const on = !mine.has(c);
    held.current = { from: c, on, snapshot: new Set(mine), pointer: ev.pointerId, tapOnly, moved: false };
    setCursor(c);
    if (tapOnly) return;
    ev.preventDefault();
    gridRef.current?.setPointerCapture?.(ev.pointerId);
    brush.current = on;
    setCells([c], on, held.current.snapshot);
  };
  const onPointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (!h || h.pointer !== ev.pointerId) {
      if (ev.pointerType === 'mouse') {
        const c = cellAt(ev.clientX, ev.clientY);
        if (c !== null && c !== hot) setHot(c);
      }
      return;
    }
    if (h.tapOnly) {
      h.moved = true;
      return;
    }
    const c = cellAt(ev.clientX, ev.clientY);
    if (c === null) return;
    setHot(c);
    setCells(rect(h.from, c), h.on, h.snapshot);
  };
  const onPointerUp = (ev: React.PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (!h || h.pointer !== ev.pointerId) return;
    held.current = null;
    if (h.tapOnly && !h.moved) {
      const c = cellAt(ev.clientX, ev.clientY);
      if (c !== null) {
        brush.current = !mine.has(c);
        setCells([c], !mine.has(c));
      }
    }
  };

  // ── words ──
  const timeSpan = (d: number, a: number, b: number) => `${clockOf(cellStart(d, a))}–${clockOf(cellStart(d, b) + stepMs)}`;
  const dayName = (d: number, long = false) => formatDay(dayList[d], long ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' });
  function cellName(c: number) {
    const d = Math.floor(c / S);
    const i = c % S;
    return `${dayName(d, true)}, ${timeSpan(d, i, i)}`;
  }
  const cellLabel = (c: number) => (group ? `${cellName(c)}: ${tn('el.availabilityGrid.freeOf', countAt(c), { total })}` : cellName(c));
  const heat = (c: number) => {
    const k = countAt(c);
    if (!k || !total) return 'bg-muted/40';
    const r = k / Math.max(total, 1);
    return r >= 1 ? 'bg-primary text-primary-foreground' : r >= 0.75 ? 'bg-primary/75 text-primary-foreground' : r >= 0.5 ? 'bg-primary/50 text-foreground' : r >= 0.25 ? 'bg-primary/30 text-foreground' : 'bg-primary/15 text-foreground';
  };

  const loading = list.loading && !list.rows.length;
  const cellH = look === 'paint' ? 'h-7 sm:h-8' : look === 'heat' ? 'h-5' : 'h-11';
  const cell = (c: number) => {
    const on = mine.has(c);
    const n_ = group ? countAt(c) : 0;
    const isBest = best.has(c);
    const onHour = ((open + (c % S) * step) % 60) === 0;
    return (
      <div
        key={c}
        role="gridcell"
        data-cell={c}
        tabIndex={c === cur ? 0 : -1}
        aria-selected={on}
        aria-label={cellLabel(c)}
        onFocus={() => {
          setCursor(c);
          setHot(c);
        }}
        onClick={(ev) => {
          // a screen reader's click (no pointer came first)
          if (ev.detail === 0 && canPaint) {
            brush.current = !on;
            setCells([c], !on);
          }
        }}
        {...part(
          EL,
          'cell',
          parts,
          cn(
            'relative flex min-w-0 select-none items-center justify-center text-[10px] font-semibold tabular-nums outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring motion-safe:transition-colors',
            cellH,
            look === 'compact' ? cn('w-7 shrink-0 border-s', onHour ? 'border-border' : 'border-border/40') : cn('border-t', onHour ? 'border-border' : 'border-dashed border-border/50'),
            group ? heat(c) : on ? 'bg-primary' : 'bg-card hover:bg-muted',
            canPaint ? 'cursor-pointer' : 'cursor-default',
            isBest && 'ring-2 ring-inset ring-[var(--sel,var(--foreground))]',
            c === hot && 'brightness-95',
          ),
          group ? (isBest ? 'best' : n_ ? 'some' : 'none') : on ? 'free' : 'busy',
        )}
      >
        {group && look !== 'heat' && n_ ? <span aria-hidden>{n_}</span> : null}
        {group && on ? <span aria-hidden {...part(EL, 'mine', parts, 'absolute end-0.5 top-0.5 size-1.5 rounded-full bg-[var(--sel,var(--foreground))]')} /> : null}
      </div>
    );
  };

  const gridProps = {
    ref: gridRef,
    role: 'grid',
    'aria-label': title ?? t('el.availabilityGrid.label'),
    'aria-multiselectable': true,
    'aria-readonly': !canPaint || undefined,
    'aria-describedby': hintId,
    onKeyDown: onKey,
    onKeyUp: (ev: React.KeyboardEvent) => {
      if (ev.key === 'Shift') anchor.current = null;
    },
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: () => (held.current = null),
    onPointerLeave: () => !held.current && setHot(null),
  };

  let grid: React.ReactNode;
  if (look === 'compact') {
    // days as rows; the hours run across and scroll
    grid = (
      <div {...part(EL, 'scroller', parts, 'min-w-0 overflow-x-auto rounded-xl border border-border bg-card')}>
        <div {...gridProps} {...part(EL, 'grid', parts, 'inline-grid min-w-full')} style={{ gridTemplateColumns: `5.5rem repeat(${S}, 1.75rem)`, touchAction: 'pan-x pan-y' }}>
          <div role="row" className="contents">
            <span role="columnheader" {...part(EL, 'corner', parts, 'sticky start-0 z-20 bg-card')}>
              <span className="sr-only">{t('el.availabilityGrid.day')}</span>
            </span>
            {Array.from({ length: S }, (_, i) => {
              const ms = cellStart(0, i);
              const onHour = ((open + i * step) % 60) === 0;
              return (
                <span key={i} role="columnheader" aria-label={clockOf(ms)} {...part(EL, 'time', parts, 'relative h-6 border-s border-transparent text-[10px] text-muted-foreground')}>
                  {onHour ? <span className="absolute start-0 top-1 whitespace-nowrap ps-0.5 tabular-nums">{hourOf(ms)}</span> : null}
                </span>
              );
            })}
          </div>
          {dayList.map((day, d) => (
            <div key={day} role="row" className="contents">
              <span role="rowheader" {...part(EL, 'day', parts, cn('sticky start-0 z-10 flex flex-col justify-center border-t border-border bg-card px-2 text-xs', day === today() && 'text-primary'))}>
                <span className="font-semibold">{formatDay(day, { weekday: 'short' })}</span>
                <span className="text-muted-foreground">{formatDay(day, { day: 'numeric', month: 'short' })}</span>
              </span>
              {Array.from({ length: S }, (_, i) => cell(d * S + i))}
            </div>
          ))}
        </div>
      </div>
    );
  } else {
    grid = (
      <div {...part(EL, 'scroller', parts, cn('min-w-0 overflow-x-auto', look === 'paint' && 'rounded-xl border border-border bg-card p-2 sm:p-3'))}>
        <div
          {...gridProps}
          {...part(EL, 'grid', parts, cn('grid', look === 'heat' && 'overflow-hidden rounded-lg border border-border bg-card'))}
          style={{ gridTemplateColumns: `${look === 'paint' ? '4.25rem' : '3.25rem'} repeat(${D}, minmax(${look === 'paint' ? '2.75rem' : '2rem'}, 1fr))`, touchAction: 'none' }}
        >
          <div role="row" className="contents">
            <span role="columnheader" {...part(EL, 'corner', parts, 'sticky start-0 z-20 bg-card')}>
              <span className="sr-only">{t('el.availabilityGrid.time')}</span>
            </span>
            {dayList.map((day) => (
              <span key={day} role="columnheader" {...part(EL, 'day', parts, cn('flex flex-col items-center justify-end px-0.5 pb-1.5 text-center', look === 'paint' ? 'pt-1' : 'pt-1.5', day === today() && 'text-primary'))}>
                <span className="text-[11px] font-medium ds-label">{formatDay(day, { weekday: 'short' })}</span>
                <span className={cn('font-semibold tabular-nums leading-tight', look === 'paint' ? 'text-lg ds-display' : 'text-sm')}>{formatDay(day, { day: 'numeric' })}</span>
              </span>
            ))}
          </div>
          {Array.from({ length: S }, (_, i) => {
            const ms = cellStart(0, i);
            const onHour = ((open + i * step) % 60) === 0;
            return (
              <div key={i} role="row" className="contents">
                <span role="rowheader" {...part(EL, 'time', parts, 'sticky start-0 z-10 bg-card pe-2 text-end text-[11px] leading-none tabular-nums text-muted-foreground')}>
                  <span className={cn('relative -top-1.5', !onHour && 'sr-only')}>{clockOf(ms)}</span>
                </span>
                {dayList.map((_, d) => cell(d * S + i))}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // what the cell under the pointer or the focus holds
  const focusCell = hot ?? (gridRef.current?.contains(typeof document !== 'undefined' ? document.activeElement : null) ? cur : null);
  const detail =
    group && focusCell !== null && focusCell < D * S ? (
      <div {...part(EL, 'detail', parts, 'grid gap-1 rounded-lg border border-border bg-background p-3 text-sm')}>
        <p className="font-semibold text-foreground">{cellName(focusCell)}</p>
        <p className="text-muted-foreground">{tn('el.availabilityGrid.freeOf', countAt(focusCell), { total })}</p>
        {freeAt(focusCell).length ? <p className="text-foreground">{t('el.availabilityGrid.whoFree', { names: listOf(freeAt(focusCell)) })}</p> : <p className="text-muted-foreground">{t('el.availabilityGrid.nobody')}</p>}
        {busyAt(focusCell).length ? <p className="text-muted-foreground">{t('el.availabilityGrid.whoNot', { names: listOf(busyAt(focusCell)) })}</p> : null}
      </div>
    ) : null;

  const side = (
    <aside {...part(EL, 'side', parts, 'grid content-start gap-3')}>
      <h4 {...part(EL, 'sideTitle', parts, 'text-sm font-semibold text-foreground')}>{group ? t('el.availabilityGrid.best') : t('el.availabilityGrid.yours')}</h4>
      {runs.length ? (
        <ol {...part(EL, 'best', parts, 'grid gap-1.5')}>
          {runs.map((r) => (
            <li key={`${r.d}-${r.a}`}>
              <button
                type="button"
                onClick={() => moveFocus(r.d * S + r.a)}
                {...part(EL, 'slot', parts, cn('flex w-full items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 text-start outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring', group && r.n === max && 'border-[var(--sel,var(--foreground))]'), group && r.n === max ? 'best' : undefined)}
              >
                <span className="grid min-w-0 flex-1">
                  <span className="text-sm font-medium text-foreground">{dayName(r.d)}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{timeSpan(r.d, r.a, r.b)}</span>
                </span>
                {group ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-foreground">
                    <UsersIcon aria-hidden className="size-3" />
                    {tn('el.availabilityGrid.freeOf', r.n, { total })}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p {...part(EL, 'empty', parts, 'text-sm text-muted-foreground')}>{group ? t('el.availabilityGrid.noBest') : t('el.availabilityGrid.noneYours')}</p>
      )}
      {detail}
    </aside>
  );

  const legend = (
    <div {...part(EL, 'legend', parts, 'flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground')}>
      {group ? (
        <>
          <span className="inline-flex items-center gap-1.5">
            {t('el.availabilityGrid.fewer')}
            <span aria-hidden className="inline-flex overflow-hidden rounded-sm">
              {['bg-muted/40', 'bg-primary/15', 'bg-primary/30', 'bg-primary/50', 'bg-primary/75', 'bg-primary'].map((c) => (
                <span key={c} className={cn('size-3', c)} />
              ))}
            </span>
            {t('el.availabilityGrid.more')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-3 rounded-sm ring-2 ring-inset ring-[var(--sel,var(--foreground))]" />
            {t('el.availabilityGrid.bestLegend')}
          </span>
          {person ? (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-1.5 rounded-full bg-[var(--sel,var(--foreground))]" />
              {t('el.availabilityGrid.youLegend')}
            </span>
          ) : null}
        </>
      ) : (
        <>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-3 rounded-sm bg-primary" />
            {t('el.availabilityGrid.free')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-3 rounded-sm border border-border bg-card" />
            {t('el.availabilityGrid.busy')}
          </span>
        </>
      )}
    </div>
  );

  const statusText =
    status === 'saving' || status === 'pending' ? t('el.availabilityGrid.saving') : status === 'saved' ? t('el.availabilityGrid.saved') : status === 'error' ? t('el.availabilityGrid.notSaved') : group ? tn('el.availabilityGrid.people', total) : '';

  return (
    <section
      data-variant={look}
      aria-label={title ?? t('el.availabilityGrid.label')}
      aria-busy={loading || status === 'saving'}
      {...part(EL, 'root', parts, cn('grid min-w-0 gap-3', look !== 'paint' && 'rounded-2xl border border-border bg-card p-3 text-card-foreground sm:p-4', className))} data-studio={studio}
    >
      <div {...part(EL, 'toolbar', parts, 'flex flex-wrap items-center gap-2')}>
        <h3 {...part(EL, 'title', parts, 'min-w-0 flex-1 text-base font-semibold text-foreground')}>{title ?? t('el.availabilityGrid.label')}</h3>
        <span role="status" {...part(EL, 'status', parts, cn('inline-flex items-center gap-1.5 text-xs', status === 'error' ? 'text-danger' : 'text-muted-foreground'), status)}>
          {status === 'saving' ? <Loader2Icon aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" /> : null}
          {statusText}
        </span>
        {!fixed ? (
          <div {...part(EL, 'nav', parts, 'flex items-center gap-1')}>
            <button type="button" onClick={() => setPage((p) => p - 1)} aria-label={t('el.availabilityGrid.previous')} {...part(EL, 'step', parts, 'inline-flex size-9 items-center justify-center rounded-lg border border-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring')}>
              <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
            </button>
            <button type="button" onClick={() => setPage((p) => p + 1)} aria-label={t('el.availabilityGrid.next')} {...part(EL, 'step', parts, 'inline-flex size-9 items-center justify-center rounded-lg border border-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring')}>
              <ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" />
            </button>
          </div>
        ) : null}
      </div>
      <p id={hintId} {...part(EL, 'hint', parts, 'text-xs text-muted-foreground')}>
        {!v.user && !readOnly ? t('el.availabilityGrid.signIn') : canPaint ? (look === 'compact' ? t('el.availabilityGrid.tapHint') : t('el.availabilityGrid.dragHint')) : group ? t('el.availabilityGrid.groupHint') : t('el.availabilityGrid.readOnly')}
        <span className="sr-only"> {t('el.availabilityGrid.keys')}</span>
      </p>
      {list.error && !list.rows.length ? (
        <p role="alert" {...part(EL, 'error', parts, 'rounded-lg border border-danger/40 bg-danger-soft px-3 py-2 text-sm text-danger')}>
          {errorMessage(list.error, t('el.availabilityGrid.loadFailed'))}
        </p>
      ) : !D ? (
        <p {...part(EL, 'empty', parts, 'flex items-center gap-2 text-sm text-muted-foreground')}>
          <CalendarClockIcon aria-hidden className="size-4" />
          {t('el.availabilityGrid.noDays')}
        </p>
      ) : loading ? (
        <div aria-hidden {...part(EL, 'loading', parts, cn('animate-pulse rounded-xl bg-muted motion-reduce:animate-none', look === 'compact' ? 'h-56' : 'h-80'))} />
      ) : look === 'heat' ? (
        <div {...part(EL, 'body', parts, 'grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]')}>
          {grid}
          {side}
        </div>
      ) : (
        <div {...part(EL, 'body', parts, 'grid min-w-0 gap-3')}>
          {grid}
          {detail}
        </div>
      )}
      {D ? legend : null}
      <p className="sr-only" aria-live="polite">
        {say}
      </p>
    </section>
  );
}

function listOf(names: string[]): string {
  try {
    return new Intl.ListFormat(locale(), { type: 'conjunction', style: 'short' }).format(names);
  } catch {
    return names.join(', ');
  }
}
