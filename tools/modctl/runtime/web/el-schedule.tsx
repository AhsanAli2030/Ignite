'use client';

/**
 * Kit element `schedule`: a full-page calendar of bookings and of who is free to take more. Rows are the people or things that
 * can be booked (drivers, rooms, chairs); the day view lays each one's bookings along the working hours, the week view gives each
 * a bar per day, the month view counts bookings and free people per day. Free time is what is left of the working hours once the
 * bookings and any time away are taken out, so it is worked out from the data and never typed in. Bookings that overlap are
 * stacked and flagged, and bookings with nobody assigned yet have a row of their own.
 *
 * With `move` (or `moveRun`), whoever may change the bookings drags one to another time or another person's row, or its end
 * edge to change how long it lasts, in the grid look's day view and in the timeline; the keyboard does the same. A drop snaps
 * to `snap` minutes, is refused here when it falls outside the working hours or on another booking or time away of that
 * row, shows where it lands at once, and goes back with the server's reason when the server refuses it.
 */
import * as React from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarOffIcon, ChevronLeftIcon, ChevronRightIcon, MoveIcon } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { addDays, dayDate, formatDay, part, today, weekStart, type Day, type ElBase } from './el-kit';
import { recordLabel, stateLabel, TONE_CLASS } from './format';
import { entity, hasAny, SPEC } from './spec';
import { t, tn } from './text';
import type { InputSpec } from './types';
import { locale, useRun, useViewList, type RunSpec, type ViewQuery, type ViewRow } from './view-hooks';

type View = 'day' | 'week' | 'month';
/**
 * The schedule's looks: grid (people by days, a day's timeline, the month), agenda (a list grouped by day), timeline (a row
 * per person with time running across the whole period) and cards (a column per day of booking cards).
 */
export type ScheduleLook = 'grid' | 'agenda' | 'timeline' | 'cards';
const VIEWS: View[] = ['day', 'week', 'month'];
const MIN = 60_000;

interface Block {
  id: string;
  row: ViewRow;
  lane: string;
  start: number;
  end: number;
  /** the stacking row inside a lane's day, when bookings overlap */
  stack: number;
  clash: boolean;
  /** moved here and waiting for the server */
  saving?: boolean;
}

/** Where a booking being moved would land, and why it can't (null: it can). */
interface Held {
  id: string;
  mode: 'pointer' | 'keyboard';
  start: number;
  end: number;
  lane: string;
  why: string | null;
}

/** A pointer pressed on a booking: it becomes a move once it travels (a mouse) or after a long press (a finger). */
interface Press {
  block: Block;
  pointer: number;
  x0: number;
  y0: number;
  /** how far into the booking it was grabbed, in minutes along the axis */
  grab: number;
  kind: 'move' | 'resize';
  track: HTMLElement;
  touch: boolean;
  started: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

const START_PX = 4;
const PRESS_MS = 250;

interface Lane {
  id: string;
  title: string;
  note?: string;
}

/** A local calendar day's moment at an hour. */
const at = (day: Day, hour: number): number => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, Math.floor(hour), Math.round((hour % 1) * 60)).getTime();
};
const dayOf = (ms: number): Day => {
  const n = new Date(ms);
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};
const clock = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
/** An hour of the working day as the locale writes it ("9:00 AM", "09:00"). */
const hourLabel = (h: number) => new Date(2000, 0, 1, Math.floor(h), Math.round((h % 1) * 60)).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
/** A moment snapped to the nearest `step` minutes of its own local day (so a zone's odd offset never shifts the grid). */
const snapTo = (ms: number, step: number): number => {
  const mid = at(dayOf(ms), 0);
  const unit = step * MIN;
  return mid + Math.round((ms - mid) / unit) * unit;
};
const monthFirst = (d: Day): Day => `${d.slice(0, 7)}-01`;

/** Minutes as words: "2 h 30 min". */
function span(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return [h ? t('el.schedule.hours', { n: h }) : '', m || !h ? t('el.schedule.minutes', { n: m }) : ''].filter(Boolean).join(' ');
}

interface Range {
  start: number;
  end: number;
}

/** Overlapping ranges joined into separate ones, in order. */
function merge(rs: Range[]): Range[] {
  const out: Range[] = [];
  for (const r of [...rs].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

/** What is left of the working window once these are taken out. */
function free(window: Range, taken: Range[]): { minutes: number; gaps: Range[] } {
  const gaps: Range[] = [];
  let from = window.start;
  for (const r of merge(taken.map((x) => ({ start: Math.max(x.start, window.start), end: Math.min(x.end, window.end) })).filter((x) => x.end > x.start))) {
    if (r.start > from) gaps.push({ start: from, end: r.start });
    from = Math.max(from, r.end);
  }
  if (from < window.end) gaps.push({ start: from, end: window.end });
  return { minutes: gaps.reduce((n, g) => n + (g.end - g.start) / MIN, 0), gaps };
}

/** Bookings of one lane, each given the row it is drawn in so that overlapping ones sit above each other. */
function stacked(blocks: Block[]): Block[] {
  const ends: number[] = [];
  return [...blocks]
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .map((b) => {
      let row = ends.findIndex((e) => e <= b.start);
      if (row < 0) row = ends.length;
      ends[row] = b.end;
      return { ...b, stack: row };
    })
    .map((b, _i, all) => ({ ...b, clash: all.some((o) => o.id !== b.id && o.start < b.end && b.start < o.end) }));
}

function windowOf(view: View, cursor: Day): { from: Day; days: number } {
  if (view === 'day') return { from: cursor, days: 1 };
  if (view === 'week') {
    const back = (dayDate(cursor).getUTCDay() - weekStart() + 7) % 7;
    return { from: addDays(cursor, -back), days: 7 };
  }
  const first = monthFirst(cursor);
  const back = (dayDate(first).getUTCDay() - weekStart() + 7) % 7;
  const last = addDays(`${addMonthsOf(first, 1)}`, -1);
  const through = (6 - ((dayDate(last).getUTCDay() - weekStart() + 7) % 7)) % 7;
  const from = addDays(first, -back);
  return { from, days: (new Date(`${last}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000 + 1 + through };
}

function addMonthsOf(d: Day, n: number): Day {
  const [y, m] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
}

function titleOf(view: View, cursor: Day): string {
  if (view === 'month') return dayDate(cursor).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
  if (view === 'day') return formatDay(cursor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const w = windowOf('week', cursor);
  return `${formatDay(w.from)} – ${formatDay(addDays(w.from, 6), { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

/** Moving by a period: a day, a week or a month. */
function step(view: View, cursor: Day, dir: 1 | -1): Day {
  return view === 'day' ? addDays(cursor, dir) : view === 'week' ? addDays(cursor, 7 * dir) : addMonthsOf(monthFirst(cursor), dir);
}

export function ElSchedule({
  source,
  start: startField,
  end: endField,
  minutes: defaultMinutes = 60,
  resource,
  laneSource,
  laneTitle = 'name',
  laneNote,
  away,
  awayStart,
  awayEnd,
  awayLane,
  open = 7,
  close = 21,
  skip = [],
  title,
  subtitle,
  to,
  workflow,
  live,
  height,
  variant,
  view: viewProp,
  move,
  moveRun,
  snap: snapProp = 15,
  v,
  studio,
  parts,
  className,
}: Omit<ElBase, 'variant'> & {
  source: ViewQuery;
  start: string;
  end?: string;
  minutes?: number;
  resource?: string;
  laneSource?: ViewQuery;
  laneTitle?: string;
  laneNote?: string;
  away?: ViewQuery;
  awayStart?: string;
  awayEnd?: string;
  awayLane?: string;
  open?: number;
  close?: number;
  skip?: string[];
  title?: (r: ViewRow) => string;
  subtitle?: (r: ViewRow) => string;
  to?: (r: ViewRow) => string;
  workflow?: string;
  live?: number;
  height?: string;
  /** the look; week / day / month are the old names of `view` */
  variant?: ScheduleLook | View;
  /** the period it opens on */
  view?: View;
  /** bookings can be dragged to another time or row, and their end changed */
  move?: boolean;
  /** a procedure or transition that moves a booking (start, end, resource inputs) instead of a plain update; implies move */
  moveRun?: { spec: RunSpec; record: ViewRow | null };
  /** minutes a move snaps to (default 15) */
  snap?: number;
}) {
  const snap = Math.max(1, Math.round(snapProp) || 15);
  const look: ScheduleLook = !variant || (VIEWS as string[]).includes(variant) ? 'grid' : (variant as ScheduleLook);
  const views: View[] = look === 'timeline' || look === 'cards' ? ['day', 'week'] : VIEWS;
  const asked = viewProp ?? ((VIEWS as string[]).includes(variant ?? '') ? (variant as View) : 'week');
  const initial: View = views.includes(asked) ? asked : 'week';
  const [view, setView] = React.useState<View>(initial);
  const [cursor, setCursor] = React.useState<Day>(today());
  const [only, setOnly] = React.useState('');
  const [focus, setFocus] = React.useState<string>(today());
  const win = windowOf(view, cursor);
  const from = new Date(`${win.from}T00:00:00Z`);
  const fromLocal = new Date(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()).toISOString();
  const query = (q: ViewQuery, by: string): ViewQuery => ({ ...q, range: { from: fromLocal, days: win.days, by }, limit: 500, ...(live ? { live } : {}) });
  const events = useViewList(query(source, startField));
  const lanesList = useViewList(laneSource ? { ...laneSource, limit: 200, ...(live ? { live } : {}) } : null);
  const aways = useViewList(away ? query(away, awayStart ?? '') : null);

  const fk = (entityName: string, field: string | undefined) => (field ? ((entity(entityName).fields[field] as { fk?: string } | undefined)?.fk ?? field) : '');
  const laneKey = fk(source.entity, resource);
  const awayKey = away && awayLane ? fk(away.entity, awayLane) : '';
  const asLane = (row: ViewRow, key: string): string => String(row[key] ?? (row[key.replace(/Id$/, '')] as ViewRow | undefined)?.id ?? '');

  const lanes: Lane[] = React.useMemo(() => {
    if (!laneSource) return [{ id: '', title: t('el.schedule.everyone') }];
    return lanesList.rows.map((r) => ({ id: String(r.id), title: String(r[laneTitle] ?? r.id), note: laneNote ? String(r[laneNote] ?? '') : undefined }));
  }, [laneSource, lanesList.rows, laneTitle, laneNote]);

  // a booking just moved sits where it was put while the server answers (and goes back if it refuses)
  const [pending, setPending] = React.useState<Record<string, { start: number; end: number; lane: string }>>({});
  const blocks: Block[] = React.useMemo(() => {
    const raw = events.rows
      .filter((r) => !skip.includes(String(r.state ?? '')))
      .map((r): Block => {
        const s = new Date(String(r[startField])).getTime();
        let e = endField && r[endField] ? new Date(String(r[endField])).getTime() : s + defaultMinutes * MIN;
        if (!(e > s)) e = s + defaultMinutes * MIN;
        const moved = pending[String(r.id)];
        if (moved) return { id: String(r.id), row: r, lane: laneSource ? moved.lane : '', start: moved.start, end: moved.end, stack: 0, clash: false, saving: true };
        return { id: String(r.id), row: r, lane: laneSource ? asLane(r, laneKey) : '', start: s, end: e, stack: 0, clash: false };
      })
      .filter((b) => Number.isFinite(b.start));
    const byLane = new Map<string, Block[]>();
    for (const b of raw) byLane.set(b.lane, [...(byLane.get(b.lane) ?? []), b]);
    return [...byLane.values()].flatMap((list) => stacked(list));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events.rows, startField, endField, defaultMinutes, laneKey, laneSource, skip.join(','), pending]);

  const offs: (Range & { lane: string })[] = React.useMemo(
    () =>
      aways.rows
        .map((r) => ({ start: new Date(String(r[awayStart ?? ''])).getTime(), end: new Date(String(r[awayEnd ?? ''])).getTime(), lane: awayKey ? asLane(r, awayKey) : '' }))
        .filter((r) => Number.isFinite(r.start) && Number.isFinite(r.end) && r.end > r.start),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aways.rows, awayStart, awayEnd, awayKey],
  );

  const unassigned = laneSource ? blocks.filter((b) => !lanes.some((l) => l.id === b.lane)) : [];
  const shown = lanes.filter((l) => !only || l.id === only);
  const days = Array.from({ length: win.days }, (_, i) => addDays(win.from, i));
  const todayDay = today();
  // the day's timeline reaches every booking of the day, whatever the working hours are
  const [lo, hi] = React.useMemo(() => {
    const first = at(cursor, 0);
    const mine = blocks.filter((b) => b.end > first && b.start < first + 86_400_000);
    const early = Math.min(open, ...mine.map((b) => Math.max(0, Math.floor((b.start - first) / 3_600_000))));
    const late = Math.max(close, ...mine.map((b) => Math.min(24, Math.ceil((b.end - first) / 3_600_000))));
    return [Math.max(0, Math.floor(early)), Math.min(24, Math.ceil(late))];
  }, [blocks, cursor, open, close]);

  /** One lane on one day: its bookings, and what is free. */
  const dayOfLane = (lane: string, day: Day) => {
    const a = at(day, open);
    const b = at(day, close);
    const mine = blocks.filter((x) => x.lane === lane && x.start < at(addDays(day, 1), 0) && x.end > at(day, 0));
    const gone = offs.filter((x) => (!awayKey || x.lane === lane) && x.start < b && x.end > a);
    const taken = [...mine.map((x) => ({ start: x.start, end: x.end })), ...gone];
    const f = free({ start: a, end: b }, taken);
    const allDayAway = gone.length > 0 && f.minutes === 0 && !mine.some((x) => x.start < b && x.end > a);
    return { mine, gone, ...f, window: { start: a, end: b }, away: allDayAway };
  };

  // a keyboard user keeps their place when the days under them are replaced: back to the same row of the new period, or the day button
  const keep = React.useRef<{ lane: string } | 'view' | null>(null);
  const go = (dir: 1 | -1) => {
    const here = document.activeElement as HTMLElement | null;
    if (here?.dataset?.day) keep.current = { lane: here.dataset.lane ?? '' };
    setCursor((c) => step(view, c, dir));
    setFocus((c) => step(view, c, dir));
  };
  const pick = (day: Day) => {
    keep.current = 'view';
    setCursor(day);
    setFocus(day);
    setView('day');
  };
  const toneOf = (b: Block) => stateLabel(workflow, String(b.row.state ?? ''), 'staff').tone ?? 'neutral';
  const label = (b: Block) => title?.(b.row) || recordLabel(b.row, entity(source.entity).labelFields) || String(b.row.id);
  const loading = events.loading || lanesList.loading;
  const caption = titleOf(view, cursor);
  const grid = React.useRef<HTMLDivElement>(null);
  const rootRef = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const k = keep.current;
    if (!k) return;
    keep.current = null;
    if (k === 'view') {
      rootRef.current?.querySelector<HTMLElement>('[data-part="view"][aria-pressed="true"]')?.focus();
      return;
    }
    const cells = [...(grid.current?.querySelectorAll<HTMLElement>(`[data-day="${focus}"]`) ?? [])];
    (cells.find((c) => c.dataset.lane === k.lane) ?? cells[0])?.focus();
  }, [cursor, focus, view, blocks]);

  // ── moving bookings (move / moveRun): the grid's day view and the timeline ─────────────────────────
  const qc = useQueryClient();
  const runner = useRun(moveRun?.spec ?? null);
  const hintId = React.useId();
  const ent = entity(source.entity);
  const mayUpdate = ent.access.update.length > 0 && hasAny(v?.roles ?? [], ent.access.update);
  const surface: 'day' | 'timeline' | null = !(move || moveRun) || !v?.user ? null : look === 'grid' && view === 'day' ? 'day' : look === 'timeline' ? 'timeline' : null;
  const canMove = (b: Block) => surface !== null && !b.saving && (moveRun ? runner.allowed(b.row) : mayUpdate);
  const tlList = view === 'day' ? [cursor] : days.slice(0, 7);
  const tlHours = Math.max(1, close - open);
  /** The time axis the bookings are dragged along, in minutes from its start (the timeline leaves out closed hours). */
  const axis = {
    length: surface === 'timeline' ? tlList.length * tlHours * 60 : (hi - lo) * 60,
    toU: (ms: number): number => {
      if (surface !== 'timeline') return (ms - at(cursor, lo)) / MIN;
      const i = tlList.indexOf(dayOf(ms));
      if (i < 0) return ms < at(tlList[0], 0) ? 0 : tlList.length * tlHours * 60;
      return i * tlHours * 60 + Math.min(tlHours * 60, Math.max(0, (ms - at(tlList[i], open)) / MIN));
    },
    fromU: (u: number): number => {
      if (surface !== 'timeline') return at(cursor, lo) + u * MIN;
      const i = Math.min(tlList.length - 1, Math.max(0, Math.floor(u / (tlHours * 60))));
      return at(tlList[i], open) + (u - i * tlHours * 60) * MIN;
    },
  };
  const laneOrder = [...(laneSource && unassigned.length ? [''] : []), ...shown.filter((l) => l.id !== '' || !laneSource).map((l) => l.id)];
  const laneTitleOf = (id: string) => (!laneSource ? undefined : id === '' ? t('el.schedule.unassigned') : lanes.find((l) => l.id === id)?.title);
  const whenText = (start: number, end: number) => `${formatDay(dayOf(start), { weekday: 'short', day: 'numeric', month: 'short' })} ${clock(start)}–${clock(end)}`;
  const whereText = (b: Block, h: { start: number; end: number; lane: string }) => {
    const lane = laneTitleOf(h.lane);
    return lane ? t('el.schedule.moveAtLane', { booking: label(b), time: whenText(h.start, h.end), lane }) : t('el.schedule.moveAt', { booking: label(b), time: whenText(h.start, h.end) });
  };
  /** Why a booking can't go there (null: it can): outside the working day, on another booking of the row, or on time away. */
  const refuse = (b: Block, start: number, end: number, lane: string): string | null => {
    const day = dayOf(start);
    if (start < at(day, open) || end > at(day, close) || dayOf(end - 1) !== day) return t('el.schedule.closed', { open: hourLabel(open), close: hourLabel(close) });
    // a booking that must have someone (a required resource) can't be left on the Unassigned row
    if (laneSource && lane === '' && resource && ent.fields[resource] && !ent.fields[resource].optional) return t('el.schedule.needsLane', { lane: ent.fields[resource].label.toLowerCase() });
    if (laneSource && lane !== '') {
      const other = blocks.find((o) => o.id !== b.id && o.lane === lane && o.start < end && start < o.end);
      if (other) return t('el.schedule.clash', { name: label(other) });
    }
    if (offs.some((o) => (!awayKey || o.lane === lane) && o.start < end && start < o.end)) return t('el.schedule.awayThen');
    return null;
  };
  const [held, setHeldState] = React.useState<Held | null>(null);
  const heldRef = React.useRef<Held | null>(null);
  const setHeld = (h: Held | null) => {
    heldRef.current = h;
    setHeldState(h);
  };
  const [say, setSay] = React.useState('');
  const press = React.useRef<Press | null>(null);
  const swallowClick = React.useRef(false);
  const refocus = React.useRef<string | null>(null);
  const heldBlock = held ? blocks.find((b) => b.id === held.id) : undefined;

  /** Inputs for the move action: those it declares of start, end, resource, and the booking for a collection procedure. */
  const runInput = (b: Block, h: { start: number; end: number; lane: string }): Record<string, unknown> => {
    const s = moveRun!.spec;
    let declared: InputSpec[] = [];
    let collection = false;
    if ('procedure' in s) {
      const p = SPEC.procedures[s.procedure];
      declared = p?.input ?? [];
      collection = !!p && !p.entity;
    } else {
      const [wf, name] = s.transition.split('.');
      declared = SPEC.workflows[wf]?.transitions.find((x) => x.action === name)?.input ?? [];
    }
    const takes = (n: string) => !declared.length || declared.some((i) => i.name === n);
    const input: Record<string, unknown> = {};
    if (takes('start')) input.start = new Date(h.start).toISOString();
    if (endField && takes('end')) input.end = new Date(h.end).toISOString();
    if (resource && laneSource && takes('resource')) input.resource = h.lane || null;
    if (collection) {
      const ref = declared.find((i) => i.type === 'ref' && i.entity === source.entity) ?? declared.find((i) => i.name === 'id' || i.name === 'booking');
      input[ref?.name ?? 'id'] = b.id;
    }
    return input;
  };

  const commit = async (b: Block, h: Held) => {
    const to = { start: h.start, end: h.end, lane: h.lane };
    setPending((p) => ({ ...p, [b.id]: to }));
    setSay(t('el.schedule.saving'));
    let ok = false;
    try {
      if (moveRun) await runner.run(b.row, runInput(b, to));
      else {
        const body: Record<string, unknown> = { [startField]: new Date(to.start).toISOString() };
        if (endField) body[endField] = new Date(to.end).toISOString();
        if (resource && laneSource && to.lane !== b.lane) body[laneKey] = to.lane || null;
        await api.update(source.entity, b.id, body);
      }
      ok = true;
      const lane = laneTitleOf(to.lane);
      setSay(lane && to.lane !== b.lane ? t('el.schedule.movedLane', { booking: label(b), time: whenText(to.start, to.end), lane }) : t('el.schedule.moved', { booking: label(b), time: whenText(to.start, to.end) }));
    } catch (err) {
      const why = errorMessage(err);
      // back where it was at once, with the server's reason
      setPending((p) => {
        const x = { ...p };
        delete x[b.id];
        return x;
      });
      toast.error(why);
      setSay(t('el.schedule.refused', { booking: label(b), reason: why }));
    } finally {
      await qc.invalidateQueries({ queryKey: ['view', source.entity] });
      if (ok)
        setPending((p) => {
          const x = { ...p };
          delete x[b.id];
          return x;
        });
    }
  };

  /** Let go: a drop that can't be made says why; one that changes nothing puts it back. */
  const drop = () => {
    const h = heldRef.current;
    setHeld(null);
    const b = h ? blocks.find((x) => x.id === h.id) : undefined;
    if (!h || !b) return;
    if (h.mode === 'keyboard') refocus.current = b.id;
    if (h.start === b.start && h.end === b.end && h.lane === b.lane) return void setSay(t('el.schedule.putBack', { booking: label(b) }));
    if (h.why) {
      toast.error(h.why);
      return void setSay(t('el.schedule.refused', { booking: label(b), reason: h.why }));
    }
    void commit(b, h);
  };
  const cancel = (keepFocus = true) => {
    const h = heldRef.current;
    const p = press.current;
    if (p?.timer) clearTimeout(p.timer);
    press.current = null;
    document.body.style.removeProperty('user-select');
    if (!h) return;
    setHeld(null);
    const b = blocks.find((x) => x.id === h.id);
    if (h.mode === 'keyboard' && keepFocus) refocus.current = h.id;
    if (b) setSay(t('el.schedule.putBack', { booking: label(b) }));
  };


  const lift = (p: Press) => {
    p.started = true;
    document.body.style.userSelect = 'none';
    if (p.touch) navigator.vibrate?.(10);
    const b = p.block;
    setHeld({ id: b.id, mode: 'pointer', start: b.start, end: b.end, lane: b.lane, why: null });
    setSay(t('el.schedule.lifted', { booking: label(b), time: whenText(b.start, b.end) }));
  };
  // what the window listeners need from this render
  const latest = React.useRef({ axis, refuse, drop, cancel, lift, snap, root: rootRef });
  latest.current = { axis, refuse, drop, cancel, lift, snap, root: rootRef };

  React.useEffect(() => {
    const at_ = (p: Press, x: number, y: number) => {
      const { axis: ax, refuse: no, snap: step, root } = latest.current;
      const r = p.track.getBoundingClientRect();
      const u = ((x - r.left) / Math.max(1, r.width)) * ax.length;
      const b = p.block;
      let start = b.start;
      let end = b.end;
      if (p.kind === 'resize') end = Math.max(b.start + step * MIN, snapTo(ax.fromU(u), step));
      else {
        start = snapTo(ax.fromU(u - p.grab), step);
        end = start + (b.end - b.start);
      }
      const hit = document.elementsFromPoint(x, y).find((el) => el instanceof HTMLElement && el.dataset.moveLane !== undefined && root.current?.contains(el)) as HTMLElement | undefined;
      const lane = p.kind === 'resize' ? b.lane : (hit?.dataset.moveLane ?? heldRef.current?.lane ?? b.lane);
      const prev = heldRef.current;
      if (prev && prev.start === start && prev.end === end && prev.lane === lane) return;
      const next: Held = { id: b.id, mode: 'pointer', start, end, lane, why: no(b, start, end, lane) };
      heldRef.current = next;
      setHeldState(next);
    };
    const moveAt = (e: PointerEvent) => {
      const p = press.current;
      if (!p || e.pointerId !== p.pointer) return;
      if (!p.started) {
        const far = Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > START_PX;
        // a finger that moves before the long press is scrolling the page, not moving a booking
        if (p.touch) {
          if (far) {
            clearTimeout(p.timer);
            press.current = null;
          }
          return;
        }
        if (!far) return;
        latest.current.lift(p);
      }
      e.preventDefault();
      at_(p, e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => {
      const p = press.current;
      if (!p || e.pointerId !== p.pointer) return;
      clearTimeout(p.timer);
      press.current = null;
      document.body.style.removeProperty('user-select');
      if (!p.started) return;
      // the click that follows a drag must not open the booking
      swallowClick.current = true;
      setTimeout(() => (swallowClick.current = false), 0);
      latest.current.drop();
    };
    const lost = (e: PointerEvent) => press.current && e.pointerId === press.current.pointer && latest.current.cancel(false);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && press.current?.started) latest.current.cancel(false);
    };
    // once a finger holds a booking the page must not scroll under it
    const touch = (e: TouchEvent) => {
      if (press.current?.started) e.preventDefault();
    };
    window.addEventListener('pointermove', moveAt, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', lost);
    window.addEventListener('keydown', key);
    window.addEventListener('touchmove', touch, { passive: false });
    return () => {
      window.removeEventListener('pointermove', moveAt);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', lost);
      window.removeEventListener('keydown', key);
      window.removeEventListener('touchmove', touch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a booking put down with the keyboard keeps the focus, wherever it is drawn now
  React.useEffect(() => {
    const id = refocus.current;
    if (!id) return;
    refocus.current = null;
    rootRef.current?.querySelector<HTMLElement>(`[data-move-id="${CSS.escape(id)}"]`)?.focus();
  });

  const pointerDown = (b: Block, e: React.PointerEvent<HTMLElement>) => {
    if (!canMove(b) || e.button !== 0 || press.current || heldRef.current) return;
    const track = e.currentTarget.closest<HTMLElement>('[data-move-lane]');
    if (!track) return;
    const r = track.getBoundingClientRect();
    const u = ((e.clientX - r.left) / Math.max(1, r.width)) * axis.length;
    const kind = (e.target as HTMLElement).closest('[data-part="handle"]') ? 'resize' : 'move';
    const p: Press = { block: b, pointer: e.pointerId, x0: e.clientX, y0: e.clientY, grab: u - axis.toU(b.start), kind, track, touch: e.pointerType === 'touch', started: false };
    press.current = p;
    if (p.touch) p.timer = setTimeout(() => press.current === p && !p.started && lift(p), PRESS_MS);
  };

  /** The keyboard: Space (or Enter, on a booking that opens nothing) picks it up; arrows move it; Enter puts it down. */
  const blockKeys = (b: Block, e: React.KeyboardEvent<HTMLElement>, opens: boolean) => {
    const h = heldRef.current;
    if (!h) {
      if (e.key !== ' ' && !(e.key === 'Enter' && !opens)) return;
      e.preventDefault();
      e.stopPropagation();
      setHeld({ id: b.id, mode: 'keyboard', start: b.start, end: b.end, lane: b.lane, why: null });
      setSay(t('el.schedule.lifted', { booking: label(b), time: whenText(b.start, b.end) }));
      return;
    }
    if (h.id !== b.id || h.mode !== 'keyboard') return;
    // leaving the booking puts it back, and the focus goes on where Tab takes it
    if (e.key === 'Tab') return cancel(false);
    e.stopPropagation();
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      return drop();
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      return cancel();
    }
    const step = snap * MIN;
    let { start, end, lane } = h;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      if (e.shiftKey) end = Math.max(start + step, end + dir * step);
      else if (e.altKey && surface === 'timeline') {
        // a day on, at the same time of day
        const length = end - start;
        const from = new Date(start);
        const day = addDays(dayOf(start), dir);
        // only to the days the timeline shows
        if (!tlList.includes(day)) return void e.preventDefault();
        start = at(day, from.getHours() + from.getMinutes() / 60);
        end = start + length;
      } else {
        start += dir * step;
        end += dir * step;
      }
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const next = laneOrder[laneOrder.indexOf(lane) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next === undefined) return void e.preventDefault();
      lane = next;
    } else return;
    e.preventDefault();
    const why = refuse(b, start, end, lane);
    setHeld({ ...h, start, end, lane, why });
    const where = whereText(b, { start, end, lane });
    setSay(why ? `${where}. ${t('el.schedule.cantGo', { reason: why })}` : where);
  };

  /** What a movable booking carries: its handlers, and the words that say it can be moved. */
  const movable = (b: Block, opens: boolean) =>
    canMove(b)
      ? {
          'data-move-id': b.id,
          'data-drag': held?.id === b.id ? 'held' : undefined,
          tabIndex: 0,
          draggable: false,
          'aria-roledescription': t('el.schedule.moveRole'),
          'aria-describedby': hintId,
          onDragStart: (e: React.DragEvent) => e.preventDefault(),
          onPointerDown: (e: React.PointerEvent<HTMLElement>) => pointerDown(b, e),
          onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => blockKeys(b, e, opens),
          onClick: (e: React.MouseEvent) => {
            if (swallowClick.current || heldRef.current) e.preventDefault();
          },
        }
      : b.saving
        ? { 'data-move-id': b.id, 'data-drag': 'saving', 'aria-busy': true, tabIndex: -1 }
        : {};
  const movableCls = (b: Block) => (canMove(b) ? cn('cursor-grab touch-manipulation select-none [-webkit-touch-callout:none] active:cursor-grabbing', held?.id === b.id && 'opacity-40') : b.saving ? 'animate-pulse motion-reduce:animate-none' : '');
  /** The end edge a pointer drags to change how long a booking lasts (the keyboard uses Shift + arrows). */
  const handle = (b: Block) => (canMove(b) ? <span aria-hidden {...part('schedule', 'handle', parts, 'absolute inset-y-0 right-0 w-2 cursor-ew-resize touch-none rounded-e-md hover:bg-foreground/15')} /> : null);
  /** Where the held booking would land, drawn in its row (red with the reason when it can't go there). */
  const ghost = (lane: string, x: (ms: number) => string, top: number, height: number) => {
    if (!held || !heldBlock || held.lane !== lane) return null;
    return (
      <span
        aria-hidden
        {...part('schedule', 'ghost', parts, cn('pointer-events-none absolute z-20 flex min-w-0 flex-col justify-center overflow-hidden rounded-md border-2 border-dashed px-2 text-xs leading-tight shadow-lg', held.why ? 'border-danger bg-danger-soft text-danger' : 'border-primary bg-background/90 text-foreground'), held.why ? 'refused' : 'ok')}
        style={{ left: x(held.start), width: `max(2.5rem, calc(${x(held.end)} - ${x(held.start)}))`, top, height }}
      >
        <span className="line-clamp-1 font-semibold tabular-nums">
          {clock(held.start)}–{clock(held.end)}
        </span>
        {held.why ? <span className="line-clamp-1">{held.why}</span> : <span className="line-clamp-1">{label(heldBlock)}</span>}
      </span>
    );
  };

  /** Moving between day cells with the arrow keys; Page Up and Down change the period. */
  const onKeys = (e: React.KeyboardEvent) => {
    if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault();
      go(e.key === 'PageDown' ? 1 : -1);
      return;
    }
    const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-day]');
    if (!cell || (view === 'day' && look === 'grid')) return;
    const now = cell.dataset.day as Day;
    const lane = cell.dataset.lane ?? '';
    // a list of days goes up and down; columns of days and a timeline go across
    const delta: Record<string, number> =
      look === 'agenda'
        ? { ArrowLeft: 0, ArrowRight: 0, ArrowUp: -1, ArrowDown: 1 }
        : look !== 'grid'
          ? { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 0, ArrowDown: 0 }
          : { ArrowLeft: -1, ArrowRight: 1, ArrowUp: view === 'month' ? -7 : 0, ArrowDown: view === 'month' ? 7 : 0 };
    let next: HTMLElement | null | undefined;
    if (e.key in delta && delta[e.key]) {
      const target = addDays(now, delta[e.key]);
      next = grid.current?.querySelector<HTMLElement>(`[data-day="${target}"][data-lane="${lane}"]`);
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && view === 'week' && look === 'grid') {
      const rows = [...(grid.current?.querySelectorAll<HTMLElement>(`[data-day="${now}"]`) ?? [])];
      next = rows[rows.indexOf(cell) + (e.key === 'ArrowDown' ? 1 : -1)];
    } else if (e.key === 'Home' || e.key === 'End') {
      const row = [...(grid.current?.querySelectorAll<HTMLElement>(`[data-lane="${lane}"][data-day]`) ?? [])];
      next = e.key === 'Home' ? row[0] : row[row.length - 1];
    }
    if (next) {
      e.preventDefault();
      setFocus(next.dataset.day as Day);
      next.focus();
    }
  };

  const chip = (b: Block, stack = false) => {
    const inner = (
      <>
        <span className="tabular-nums font-semibold">{clock(b.start)}</span>
        <span className="min-w-0 break-words [overflow-wrap:anywhere]">{label(b)}</span>
      </>
    );
    const cls = cn('flex min-w-0 rounded-md border px-1.5 py-0.5 text-xs', stack ? 'flex-col' : 'items-center gap-1.5', TONE_CLASS[toneOf(b)] ?? TONE_CLASS.neutral, b.clash && 'ring-2 ring-danger');
    const href = to?.(b.row);
    return href ? (
      <Link key={b.id} href={href} {...part('schedule', 'event', parts, cn(cls, 'outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring'), toneOf(b))}>
        {inner}
      </Link>
    ) : (
      <span key={b.id} {...part('schedule', 'event', parts, cls, toneOf(b))}>
        {inner}
      </span>
    );
  };

  const roll = (lane: string, day: Day) => {
    const d = dayOfLane(lane, day);
    return d.away ? t('el.schedule.away') : d.minutes === 0 ? t('el.schedule.fullyBooked') : t('el.schedule.freeFor', { time: span(d.minutes) });
  };

  const empty = !loading && !blocks.length;
  const laneName = (b: Block) => (laneSource ? lanes.find((l) => l.id === b.lane)?.title : undefined);
  const visibleBlocks = blocks.filter((b) => !only || b.lane === only);
  const onDay = (d: Day) => visibleBlocks.filter((b) => dayOf(b.start) === d).sort((x, y) => x.start - y.start);
  /** A day's head in the agenda and the cards: a button that opens the day (and takes the arrow keys). */
  const dayHead = (d: Day, extra: string, children: React.ReactNode) => (
    <button
      key={d}
      type="button"
      data-day={d}
      data-lane=""
      tabIndex={d === focus ? 0 : -1}
      onClick={() => pick(d)}
      onFocus={() => setFocus(d)}
      aria-label={`${formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${tn('el.schedule.bookings', onDay(d).length)}`}
      {...part('schedule', 'cell', parts, cn('outline-none focus-visible:ring-2 focus-visible:ring-ring', extra), d === todayDay ? 'today' : undefined)}
    >
      {children}
    </button>
  );
  /** One booking as a row (agenda) or a card (cards): its time, name, line, who has it and its state. */
  const entry = (b: Block, card: boolean) => {
    const href = to?.(b.row);
    const who = laneName(b);
    const tone = toneOf(b);
    const inner = (
      <>
        <span aria-hidden className={cn('shrink-0 rounded-full', card ? 'h-1 w-8' : 'w-1 self-stretch')} style={{ backgroundColor: `var(--${tone === 'neutral' ? 'border-strong' : tone === 'warning' || tone === 'success' || tone === 'danger' || tone === 'info' ? tone : 'primary'})` }} />
        <span className={cn('tabular-nums text-xs font-semibold text-foreground', card ? '' : 'w-24 shrink-0')}>
          {clock(b.start)}–{clock(b.end)}
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span title={label(b)} className="truncate text-sm font-medium text-foreground">{label(b)}</span>
          {subtitle || who ? <span className="truncate text-xs text-muted-foreground">{[subtitle?.(b.row), who].filter(Boolean).join(' · ')}</span> : null}
        </span>
        {b.clash && !card ? <span className="shrink-0 whitespace-nowrap rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger">{t('el.schedule.overlap')}</span> : null}
      </>
    );
    const cls = cn(card ? 'flex flex-col gap-1.5 rounded-xl border border-border bg-background p-3 shadow-sm' : 'flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/60', b.clash && 'ring-2 ring-danger');
    return href ? (
      <Link key={b.id} href={href} {...part('schedule', 'event', parts, cn(cls, 'outline-none focus-visible:ring-2 focus-visible:ring-ring'), tone)}>
        {inner}
      </Link>
    ) : (
      <div key={b.id} {...part('schedule', 'event', parts, cls, tone)}>
        {inner}
      </div>
    );
  };
  const freeLine = (d: Day) => {
    if (!laneSource) return null;
    const people = lanes.filter((l) => l.id !== '' && !(only && l.id !== only));
    const n = people.filter((l) => dayOfLane(l.id, d).minutes > 0).length;
    return <span className={cn('text-[11px]', n === 0 ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{tn('el.schedule.freePeople', n, { total: people.length })}</span>;
  };

  let other: React.ReactNode = null;
  if (look === 'agenda') {
    const list = view === 'day' ? [cursor] : days.filter((d) => view !== 'month' || d.slice(0, 7) === cursor.slice(0, 7));
    other = (
      <ol role="list" {...part('schedule', 'agenda', parts, 'grid gap-4')}>
        {list
          .filter((d) => view !== 'month' || onDay(d).length || d === todayDay)
          .map((d) => {
            const mine = onDay(d);
            return (
              <li key={d} {...part('schedule', 'day', parts, 'grid gap-1 sm:grid-cols-[9rem_1fr] sm:gap-4')}>
                {dayHead(
                  d,
                  'flex items-baseline gap-2 self-start rounded-lg px-2 py-1 text-start sm:flex-col sm:items-start sm:gap-0',
                  <>
                    <span className={cn('text-xs font-medium ds-label', d === todayDay ? 'text-primary' : 'text-foreground/75')}>{formatDay(d, { weekday: 'long' })}</span>
                    <span className="text-2xl font-semibold tabular-nums leading-tight text-foreground ds-display">{formatDay(d, { day: 'numeric', month: 'short' })}</span>
                    {freeLine(d)}
                  </>,
                )}
                <div className="grid min-w-0 gap-0.5 border-s border-border ps-3">{mine.length ? mine.map((b) => entry(b, false)) : <p className="px-2 py-2 text-sm text-muted-foreground">{t('el.schedule.nothing')}</p>}</div>
              </li>
            );
          })}
      </ol>
    );
  } else if (look === 'cards') {
    const list = view === 'day' ? [cursor] : days.slice(0, 7);
    other = (
      <div {...part('schedule', 'columns', parts, cn('grid gap-3', view === 'day' ? 'grid-cols-1' : 'min-w-[840px] grid-cols-7'))}>
        {list.map((d) => (
          <div key={d} {...part('schedule', 'column', parts, cn('flex min-w-0 flex-col gap-2 rounded-2xl bg-muted/50 p-2', d === todayDay && 'bg-primary/10'))}>
            {dayHead(
              d,
              'flex flex-col items-start gap-0 rounded-lg px-1.5 py-1 text-start',
              <>
                <span className={cn('text-xs font-medium ds-label', d === todayDay ? 'text-primary' : 'text-foreground/75')}>{formatDay(d, { weekday: 'short' })}</span>
                <span className="text-xl font-semibold tabular-nums text-foreground ds-display">{Number(d.slice(8))}</span>
                {freeLine(d)}
              </>,
            )}
            {onDay(d).map((b) => entry(b, true))}
            {!onDay(d).length ? <p className="px-1.5 text-xs text-muted-foreground">{t('el.schedule.nothing')}</p> : null}
          </div>
        ))}
      </div>
    );
  } else if (look === 'timeline') {
    // one row a person, time running across the whole period: each day's working hours side by side
    const list = view === 'day' ? [cursor] : days.slice(0, 7);
    const hrs = Math.max(1, close - open);
    const total = list.length * hrs;
    const x = (ms: number) => {
      const d = dayOf(ms);
      const i = list.indexOf(d);
      if (i < 0) return ms < at(list[0], 0) ? 0 : 100;
      const h = Math.min(hrs, Math.max(0, (ms - at(d, open)) / 3_600_000));
      return ((i * hrs + h) / total) * 100;
    };
    const rows = [...(unassigned.length ? [{ id: '~unassigned', title: t('el.schedule.unassigned') } as Lane] : []), ...shown];
    other = (
      <div {...part('schedule', 'timeline', parts, cn('grid', view === 'day' ? 'min-w-[720px]' : 'min-w-[1680px]'))} style={{ gridTemplateColumns: '9rem 1fr' }}>
        <span aria-hidden />
        <div className="grid border-b border-border" style={{ gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` }}>
          {list.map((d) =>
            dayHead(
              d,
              cn('border-s border-border px-2 py-1.5 text-start text-xs font-semibold', d === todayDay ? 'text-primary' : 'text-muted-foreground'),
              <>{formatDay(d, { weekday: 'short', day: 'numeric' })}</>,
            ),
          )}
        </div>
        {rows.map((lane) => {
          const mine = lane.id === '~unassigned' ? unassigned : visibleBlocks.filter((b) => b.lane === lane.id && list.includes(dayOf(b.start)));
          const depth = Math.max(1, ...mine.map((b) => b.stack + 1));
          return (
            <React.Fragment key={lane.id || 'all'}>
              <div {...part('schedule', 'laneHead', parts, 'sticky start-0 z-10 flex flex-col justify-center border-b border-border bg-card py-2 pe-3')}>
                <span className="truncate text-sm font-medium">{lane.title}</span>
                {lane.note ? <span className="truncate text-xs text-muted-foreground">{lane.note}</span> : null}
              </div>
              <div {...part('schedule', 'track', parts, 'relative border-b border-border')} style={{ height: depth * 30 + 12 }} {...(surface === 'timeline' ? { 'data-move-lane': lane.id === '~unassigned' ? '' : lane.id } : {})}>
                {list.map((d, i) => (
                  <span key={d} aria-hidden className={cn('absolute inset-y-0 border-s border-border/70', d === todayDay && 'bg-primary/5')} style={{ left: `${(i / list.length) * 100}%`, width: `${100 / list.length}%` }} />
                ))}
                {mine.map((b) => {
                  const href = to?.(b.row);
                  const style = { left: `${x(b.start)}%`, width: `max(1.75rem, ${x(b.end) - x(b.start)}%)`, top: b.stack * 30 + 6, height: 26 };
                  const cls = cn('absolute flex items-center overflow-hidden rounded-md border px-1.5 text-[11px] font-medium leading-none', TONE_CLASS[toneOf(b)] ?? TONE_CLASS.neutral, b.clash && 'ring-2 ring-danger', movableCls(b));
                  const aria = `${label(b)}, ${formatDay(dayOf(b.start), { weekday: 'short', day: 'numeric' })} ${clock(b.start)}–${clock(b.end)}`;
                  return href ? (
                    <Link key={b.id} href={href} aria-label={aria} {...movable(b, true)} {...part('schedule', 'event', parts, cn(cls, 'outline-none focus-visible:ring-2 focus-visible:ring-ring'), toneOf(b))} style={style}>
                      <span title={label(b)} className="truncate">{label(b)}</span>
                      {handle(b)}
                    </Link>
                  ) : (
                    <span key={b.id} role={canMove(b) ? 'button' : 'img'} aria-label={aria} {...movable(b, false)} {...part('schedule', 'event', parts, cn(cls, canMove(b) && 'outline-none focus-visible:ring-2 focus-visible:ring-ring'), toneOf(b))} style={style}>
                      <span title={label(b)} className="truncate">{label(b)}</span>
                      {handle(b)}
                    </span>
                  );
                })}
                {surface === 'timeline' ? ghost(lane.id === '~unassigned' ? '' : lane.id, (ms) => `${x(ms)}%`, 6, 26) : null}
                {list.includes(todayDay) && Date.now() >= at(todayDay, open) && Date.now() <= at(todayDay, close) ? (
                  <span aria-hidden {...part('schedule', 'now', parts, 'absolute inset-y-0 w-0.5 bg-danger')} style={{ left: `${x(Date.now())}%` }} />
                ) : null}
              </div>
            </React.Fragment>
          );
        })}
      </div>
    );
  }

  return (
    <section
      ref={rootRef}
      aria-label={t('el.schedule.label')}
      onKeyDown={onKeys}
      data-variant={look}
      {...part('schedule', 'root', parts, cn('flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-3 text-card-foreground sm:p-4', className))} data-studio={studio}
      style={height ? { minHeight: height } : undefined}
    >
      <div {...part('schedule', 'toolbar', parts, 'flex flex-wrap items-center gap-2')}>
        <div {...part('schedule', 'nav', parts, 'flex items-center gap-1')}>
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label={t('el.schedule.previous')}
            {...part('schedule', 'step', parts, 'inline-flex size-9 items-center justify-center rounded-lg border border-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring')}
          >
            <ChevronLeftIcon aria-hidden className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCursor(todayDay);
              setFocus(todayDay);
            }}
            {...part('schedule', 'today', parts, 'inline-flex h-9 items-center rounded-lg border border-border px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring')}
          >
            {t('el.schedule.today')}
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            aria-label={t('el.schedule.next')}
            {...part('schedule', 'step', parts, 'inline-flex size-9 items-center justify-center rounded-lg border border-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring')}
          >
            <ChevronRightIcon aria-hidden className="size-4" />
          </button>
        </div>
        <h2 aria-live="polite" {...part('schedule', 'title', parts, 'min-w-0 flex-1 text-base font-semibold sm:text-lg')}>
          {caption}
        </h2>
        {laneSource && lanes.length > 1 ? (
          <select
            value={only}
            onChange={(e) => setOnly(e.target.value)}
            aria-label={t('el.schedule.whom')}
            {...part('schedule', 'filter', parts, 'h-9 rounded-lg border border-border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring')}
          >
            <option value="">{t('el.schedule.everyone')}</option>
            {lanes.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        ) : null}
        <div role="group" aria-label={t('el.schedule.views')} {...part('schedule', 'views', parts, 'inline-flex rounded-lg border border-border p-0.5')}>
          {views.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              {...part('schedule', 'view', parts, cn('h-8 rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring', view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'), view === v ? 'active' : undefined)}
            >
              {v === 'day' ? t('el.schedule.day') : v === 'week' ? t('el.schedule.week') : t('el.schedule.month')}
            </button>
          ))}
        </div>
      </div>

      <div ref={grid} aria-busy={loading} {...part('schedule', 'body', parts, 'min-w-0 overflow-x-auto')}>
        {look !== 'grid' ? (
          other
        ) : view === 'day' ? (
          <div className="min-w-[720px]">
            <div {...part('schedule', 'hours', parts, 'relative ms-28 h-6 sm:ms-40 text-xs text-muted-foreground')}>
              {Array.from({ length: hi - lo + 1 }, (_, i) => (
                <span key={i} className={cn('absolute tabular-nums', i === 0 ? '' : i === hi - lo ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: `${(i / (hi - lo)) * 100}%` }}>
                  {new Date(2000, 0, 1, lo + i).toLocaleTimeString(locale(), { hour: 'numeric' })}
                </span>
              ))}
            </div>
            {[...(unassigned.length ? [{ id: '', title: t('el.schedule.unassigned'), note: undefined } as Lane] : []), ...shown.filter((l) => l.id !== '' || !laneSource)].map((lane) => {
              const unassignedRow = lane.id === '' && laneSource;
              const d = unassignedRow ? undefined : dayOfLane(lane.id, cursor);
              const mine = unassignedRow ? unassigned.filter((b) => !lanes.some((l) => l.id === b.lane)) : (d?.mine ?? []);
              const rows = Math.max(1, ...mine.map((b) => b.stack + 1));
              const a = at(cursor, lo);
              const b = at(cursor, hi);
              const x = (ms: number) => `${Math.min(100, Math.max(0, ((ms - a) / (b - a)) * 100))}%`;
              return (
                <div key={lane.id || 'unassigned'} {...part('schedule', 'lane', parts, 'flex items-stretch border-t border-border')}>
                  <div {...part('schedule', 'laneHead', parts, 'sticky start-0 z-10 flex w-28 shrink-0 flex-col justify-center gap-0.5 bg-card py-2 pe-3 sm:w-40')}>
                    <span className="text-sm font-medium break-words [overflow-wrap:anywhere]">{lane.title}</span>
                    <span className="text-xs text-muted-foreground break-words [overflow-wrap:anywhere]">{[lane.note, d ? roll(lane.id, cursor) : ''].filter(Boolean).join(' · ')}</span>
                  </div>
                  <div
                    {...part('schedule', 'track', parts, cn('relative my-1.5 flex-1 overflow-hidden rounded-lg bg-muted/50'))}
                    style={{ height: rows * 38 + 4 }}
                    {...(surface === 'day' ? { 'data-move-lane': unassignedRow ? '' : lane.id } : {})}
                  >
                    {unassignedRow ? null : <span aria-hidden className="absolute inset-y-0 bg-success/15" style={{ left: x(at(cursor, open)), width: `calc(${x(at(cursor, close))} - ${x(at(cursor, open))})` }} />}
                    {Array.from({ length: hi - lo + 1 }, (_, i) => (
                      <span key={i} aria-hidden className="absolute inset-y-0 border-s border-border/60" style={{ left: `${(i / (hi - lo)) * 100}%` }} />
                    ))}
                    {d?.gone.map((g, i) => (
                      <span
                        key={i}
                        {...part('schedule', 'away', parts, 'absolute inset-y-0 bg-[repeating-linear-gradient(45deg,transparent_0_6px,var(--border)_6px_8px)] bg-muted/70')}
                        style={{ left: x(g.start), width: `calc(${x(g.end)} - ${x(g.start)})` }}
                        title={t('el.schedule.away')}
                      />
                    ))}
                    {mine.map((blk) => {
                      const href = to?.(blk.row);
                      const style = { left: x(blk.start), width: `max(2.5rem, calc(${x(blk.end)} - ${x(blk.start)}))`, top: blk.stack * 38 + 2, height: 34 };
                      const cls = cn('absolute flex min-w-0 flex-col justify-center overflow-hidden rounded-md border px-2 text-xs leading-tight', TONE_CLASS[toneOf(blk)] ?? TONE_CLASS.neutral, blk.clash && 'ring-2 ring-danger', movableCls(blk));
                      const text = (
                        <>
                          <span className="line-clamp-1 font-semibold break-words [overflow-wrap:anywhere]">{label(blk)}</span>
                          <span className="line-clamp-1 tabular-nums break-words [overflow-wrap:anywhere]">
                            {clock(blk.start)}–{clock(blk.end)}
                            {subtitle ? ` · ${subtitle(blk.row)}` : ''}
                          </span>
                        </>
                      );
                      const aria = `${label(blk)}, ${clock(blk.start)}–${clock(blk.end)}${blk.clash ? `, ${t('el.schedule.overlap')}` : ''}`;
                      return href ? (
                        <Link key={blk.id} href={href} aria-label={aria} {...movable(blk, true)} {...part('schedule', 'event', parts, cn(cls, 'outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring'), toneOf(blk))} style={style}>
                          {text}
                          {handle(blk)}
                        </Link>
                      ) : (
                        <span key={blk.id} role={canMove(blk) ? 'button' : 'img'} aria-label={aria} {...movable(blk, false)} {...part('schedule', 'event', parts, cn(cls, canMove(blk) && 'outline-none focus-visible:ring-2 focus-visible:ring-ring'), toneOf(blk))} style={style}>
                          {text}
                          {handle(blk)}
                        </span>
                      );
                    })}
                    {surface === 'day' ? ghost(unassignedRow ? '' : lane.id, x, 2, 34) : null}
                    {cursor === todayDay && Date.now() >= a && Date.now() <= b ? <span aria-hidden {...part('schedule', 'now', parts, 'absolute inset-y-0 w-0.5 bg-danger')} style={{ left: x(Date.now()) }} /> : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : view === 'week' ? (
          <div role="grid" aria-label={caption} className="min-w-[760px] [--lane:7rem] sm:[--lane:10rem]">
            <div role="row" className="grid" style={{ gridTemplateColumns: 'var(--lane) repeat(7, minmax(0, 1fr))' }}>
              <span role="columnheader" className="sr-only">
                {t('el.schedule.whom')}
              </span>
              <span aria-hidden />
              {days.map((d) => (
                <span
                  key={d}
                  role="columnheader"
                  {...part('schedule', 'weekday', parts, cn('px-2 pb-2 text-center text-xs font-medium text-muted-foreground', d === todayDay && 'font-semibold text-foreground'), d === todayDay ? 'today' : undefined)}
                >
                  {formatDay(d, { weekday: 'short', day: 'numeric' })}
                </span>
              ))}
            </div>
            {[...(unassigned.length ? [{ id: '~unassigned', title: t('el.schedule.unassigned') } as Lane] : []), ...shown].map((lane) => (
              <div key={lane.id || 'all'} role="row" className="grid border-t border-border" style={{ gridTemplateColumns: 'var(--lane) repeat(7, minmax(0, 1fr))' }}>
                <div role="rowheader" {...part('schedule', 'laneHead', parts, 'sticky start-0 z-10 flex flex-col justify-center gap-0.5 bg-card py-2 pe-3')}>
                  <span className="text-sm font-medium break-words [overflow-wrap:anywhere]">{lane.title}</span>
                  {lane.note ? <span className="text-xs text-muted-foreground break-words [overflow-wrap:anywhere]">{lane.note}</span> : null}
                </div>
                {days.map((d) => {
                  const un = lane.id === '~unassigned';
                  const info = un ? undefined : dayOfLane(lane.id, d);
                  const mine = un ? unassigned.filter((b) => dayOf(b.start) === d) : (info?.mine ?? []);
                  const a = info?.window.start ?? 0;
                  const span_ = info ? info.window.end - info.window.start : 1;
                  const names = `${lane.title}, ${formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${tn('el.schedule.bookings', mine.length)}${info ? `, ${roll(lane.id, d)}` : ''}`;
                  return (
                    <div key={d} role="gridcell" className="p-1">
                      <button
                        type="button"
                        data-day={d}
                        data-lane={lane.id}
                        tabIndex={d === focus ? 0 : -1}
                        onClick={() => pick(d)}
                        onFocus={() => setFocus(d)}
                        aria-label={names}
                        {...part(
                          'schedule',
                          'cell',
                          parts,
                          cn('flex min-h-[4.5rem] w-full flex-col gap-1 rounded-lg border border-transparent p-1.5 text-start outline-none hover:border-border hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring', d === todayDay && 'bg-primary/5'),
                          info?.away ? 'away' : info && info.minutes === 0 ? 'full' : 'free',
                        )}
                      >
                        {info ? (
                          <>
                            <span aria-hidden className="relative block h-1.5 w-full overflow-hidden rounded-full bg-success/30">
                              {info.gaps.length < 1 || info.minutes === 0 ? <span className="absolute inset-0 bg-foreground/30" /> : null}
                              {[...info.mine.map((x) => ({ start: x.start, end: x.end, kind: 'busy' })), ...info.gone.map((x) => ({ start: x.start, end: x.end, kind: 'away' }))].map((x, i) => (
                                <span
                                  key={i}
                                  className={cn('absolute inset-y-0', x.kind === 'busy' ? 'bg-primary' : 'bg-muted-foreground/60')}
                                  style={{ left: `${Math.max(0, ((x.start - a) / span_) * 100)}%`, width: `${Math.max(2, ((Math.min(x.end, a + span_) - Math.max(x.start, a)) / span_) * 100)}%` }}
                                />
                              ))}
                            </span>
                            <span aria-hidden className={cn('text-xs', !info.away && info.minutes === 0 ? 'font-semibold text-foreground' : 'text-foreground/75')}>
                              {roll(lane.id, d)}
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden className="flex min-w-0 flex-col gap-1">
                          {mine.slice(0, 2).map((b) => chip(b, true))}
                          {mine.length > 2 ? <span className="text-xs font-medium text-foreground">{t('el.schedule.more', { n: mine.length - 2 })}</span> : null}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          <div role="grid" aria-label={caption} className="min-w-[640px]">
            <div role="row" className="grid grid-cols-7">
              {days.slice(0, 7).map((d) => (
                <span key={d} role="columnheader" {...part('schedule', 'weekday', parts, 'px-2 pb-2 text-center text-xs font-medium text-muted-foreground')}>
                  {formatDay(d, { weekday: 'short' })}
                </span>
              ))}
            </div>
            {Array.from({ length: days.length / 7 }, (_, w) => (
              <div key={w} role="row" className="grid grid-cols-7">
                {days.slice(w * 7, w * 7 + 7).map((d) => {
                  const inMonth = d.slice(0, 7) === cursor.slice(0, 7);
                  const mine = blocks.filter((b) => dayOf(b.start) === d);
                  const people = lanes.filter((l) => l.id !== '' && !(only && l.id !== only));
                  const freeCount = laneSource ? people.filter((l) => dayOfLane(l.id, d).minutes > 0).length : 0;
                  return (
                    <div key={d} role="gridcell" className="p-0.5">
                      <button
                        type="button"
                        data-day={d}
                        data-lane=""
                        tabIndex={d === focus ? 0 : -1}
                        onClick={() => pick(d)}
                        onFocus={() => setFocus(d)}
                        aria-label={`${formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${tn('el.schedule.bookings', mine.length)}${laneSource ? `, ${tn('el.schedule.freePeople', freeCount, { total: people.length })}` : ''}`}
                        {...part('schedule', 'cell', parts, cn('flex min-h-28 w-full flex-col gap-1 rounded-lg border border-border/60 p-1.5 text-start outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring', d === todayDay && 'border-primary bg-primary/5'), d === todayDay ? 'today' : undefined)}
                      >
                        <span aria-hidden className={cn('inline-flex w-fit text-xs font-semibold tabular-nums', !inMonth && d !== todayDay && 'font-normal text-muted-foreground', d === todayDay && 'rounded-full bg-primary px-1.5 py-0.5 text-primary-foreground')}>
                          {Number(d.slice(8))}
                        </span>
                        {laneSource ? (
                          <span aria-hidden className={cn('text-[11px]', freeCount === 0 ? 'font-semibold text-foreground' : 'text-foreground/75')}>
                            {tn('el.schedule.freePeople', freeCount, { total: people.length })}
                          </span>
                        ) : null}
                        <span aria-hidden className="flex min-w-0 flex-col gap-1">
                          {mine.slice(0, 2).map((b) => chip(b))}
                          {mine.length > 2 ? <span className="text-xs font-medium text-foreground">{t('el.schedule.more', { n: mine.length - 2 })}</span> : null}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {empty ? (
        <p {...part('schedule', 'empty', parts, 'flex items-center gap-2 text-sm text-muted-foreground')}>
          <CalendarOffIcon aria-hidden className="size-4" />
          {t('el.schedule.empty')}
        </p>
      ) : null}

      {held && heldBlock ? (
        <p aria-hidden {...part('schedule', 'live', parts, cn('flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border px-3 py-2 text-sm', held.why ? 'border-danger bg-danger-soft text-danger' : 'border-border bg-muted/60 text-foreground'), held.why ? 'refused' : 'ok')}>
          <MoveIcon aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 font-medium tabular-nums">{whereText(heldBlock, held)}</span>
          {held.why ? <span className="min-w-0">{t('el.schedule.cantGo', { reason: held.why })}</span> : null}
        </p>
      ) : null}

      <div {...part('schedule', 'legend', parts, 'flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground')}>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-sm bg-success/30" />
          {t('el.schedule.legendFree')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-sm bg-primary" />
          {t('el.schedule.legendBooked')}
        </span>
        {away ? (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-3 rounded-sm bg-muted-foreground/60" />
            {t('el.schedule.away')}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-sm ring-2 ring-danger" />
          {t('el.schedule.overlap')}
        </span>
        {surface && blocks.some(canMove) ? (
          <span className="inline-flex items-center gap-1.5">
            <MoveIcon aria-hidden className="size-3" />
            {t('el.schedule.moveTip')}
          </span>
        ) : null}
      </div>
      {surface ? (
        <>
          <p id={hintId} className="sr-only">
            {t('el.schedule.moveKeys', { n: snap })}
            {surface === 'timeline' ? ` ${t('el.schedule.moveKeysDay')}` : ''}
          </p>
          <p role="status" aria-live="assertive" className="sr-only">
            {say}
          </p>
        </>
      ) : null}
    </section>
  );
}
