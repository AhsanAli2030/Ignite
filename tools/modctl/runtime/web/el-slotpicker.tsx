'use client';

/**
 * Kit element `slotPicker`: the free times someone can book, to click and take. Free time is worked out, never typed in:
 * the opening hours (`hours`, per weekday with `week`, or availability rows from `open`) minus the bookings already made
 * (`bookings`, asked for only over the days shown), each booking widened by `buffer`. A slot is `length` minutes long (or
 * the chosen service's, `lengthFrom`) and slots start every `step` minutes; past slots and slots inside `minNotice` are
 * left out. With `resource` (the field on a booking naming who or what it holds) slots are for one person (`who`) or, with
 * `resources`, for anyone free — chosen with chips, or as columns per person in the grid.
 *
 * Picking a slot fills an enclosing form's datetime input (`input`), runs an action with the slot as its input (`run`,
 * after a confirm bar), or opens a page with the slot in its query (`to`). Opening hours are the business's clock
 * (`app.timezone`); times are shown in the viewer's own zone, which is named when the two differ.
 *
 * Three looks (`variant`): `list` (day tabs over a column of slot rows with their time and length), `grid` (a week as a
 * table: a column per day, a row per start time), `chips` (a scrolling strip of dates over wrapping time chips grouped
 * by part of day: compact, phone-first). The slots are an APG grid: the arrow keys move, Enter or Space picks; the days
 * are tabs.
 */
import * as React from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertCircleIcon, CalendarCheckIcon, CalendarX2Icon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon, GlobeIcon, Loader2Icon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { addDays, dayDate, formatDay, part, type Day, type ElBase, type ElForm } from './el-kit';
import { errorMessage } from './api';
import { entity, SPEC } from './spec';
import { t, tn } from './text';
import { locale, useRun, useViewList, type RunSpec, type ViewQuery, type ViewRow } from './view-hooks';

export type SlotPickerLook = 'list' | 'grid' | 'chips';
const MIN = 60_000;
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
type WeekKey = (typeof DAY_KEYS)[number];

interface RunRef {
  spec: RunSpec;
  record: ViewRow | null;
}

interface Range {
  start: number;
  end: number;
}

/** A free time: when it starts and ends, the viewer's day it falls on, and who is free then ('' when nobody is named). */
export interface Slot extends Range {
  day: Day;
  free: string[];
}

// ── time ────────────────────────────────────────────────────────────────────────────────────────────

/** "09:30" → 570 minutes; undefined when it isn't a time. */
function minutesOf(hm: string): number | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!m) return undefined;
  const n = Number(m[1]) * 60 + Number(m[2]);
  return n >= 0 && n <= 24 * 60 ? n : undefined;
}

/** How far a zone's clock is ahead of UTC at a moment, in minutes. */
function zoneOffset(zone: string, ms: number): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms));
    const get = (k: string) => Number(parts.find((p) => p.type === k)?.value ?? 0);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
    return Math.round((asUtc - ms) / MIN);
  } catch {
    return -new Date(ms).getTimezoneOffset();
  }
}

/** The moment a wall-clock time on a calendar day is, in the business's zone (or the viewer's when it has none). */
function wallTime(day: Day, minutes: number, zone: string | undefined): number {
  const [y, m, d] = day.split('-').map(Number);
  if (!zone) return new Date(y, m - 1, d, 0, minutes).getTime();
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  const first = guess - zoneOffset(zone, guess) * MIN;
  const second = guess - zoneOffset(zone, first) * MIN;
  return second;
}

/**
 * Times are read on the business's clock (`app.timezone`): a salon in London opens 10:00–18:00 for everyone, wherever
 * they look from; the zone is named when the viewer's own differs. Without one, the viewer's clock.
 */
const ZONE: string | undefined = SPEC.app.timezone || undefined;
/** A moment as the business's wall clock, read with the UTC getters. */
const wall = (ms: number) => new Date(ZONE ? ms + zoneOffset(ZONE, ms) * MIN : ms - new Date(ms).getTimezoneOffset() * MIN);
/** The business's calendar day of a moment. */
const dayOf = (ms: number): Day => wall(ms).toISOString().slice(0, 10) as Day;
const clock = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit', ...(ZONE ? { timeZone: ZONE } : {}) });
const minuteOfDay = (ms: number) => {
  const d = wall(ms);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
const viewerZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
};

/** Minutes as words: "1 h 30 min". */
function lengthText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h && m) return t('el.slotPicker.hoursMinutes', { h, m });
  if (h) return t('el.slotPicker.hours', { h });
  return t('el.slotPicker.minutes', { m });
}

/** "Thu 14 Nov, 14:30" on the business's clock. */
const whenText = (ms: number) => `${new Date(ms).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', ...(ZONE ? { timeZone: ZONE } : {}) })}, ${clock(ms)}`;

/** Overlapping ranges joined, in order. */
function merge(rs: Range[]): Range[] {
  const out: Range[] = [];
  for (const r of [...rs].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

/** The parts of `a` that are inside one of `b`. */
function intersect(a: Range[], b: Range[]): Range[] {
  const out: Range[] = [];
  for (const x of a) for (const y of b) {
    const s = Math.max(x.start, y.start);
    const e = Math.min(x.end, y.end);
    if (e > s) out.push({ start: s, end: e });
  }
  return merge(out);
}

const idOf = (v: unknown): string => (v && typeof v === 'object' ? String((v as ViewRow).id ?? '') : v === null || v === undefined ? '' : String(v));

/** A part of the day a time falls in (the chips are grouped by it). */
const partOfDay = (ms: number): 'morning' | 'afternoon' | 'evening' => {
  const h = wall(ms).getUTCHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
};

/** Moving between the slots with the arrow keys, by where they sit on screen (a column, a wrapping row or a table). */
function nextByArrow(all: HTMLElement[], from: HTMLElement, key: string): HTMLElement | undefined {
  if (key === 'Home') return all[0];
  if (key === 'End') return all[all.length - 1];
  const r = from.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  let best: HTMLElement | undefined;
  let score = Infinity;
  for (const el of all) {
    if (el === from) continue;
    const b = el.getBoundingClientRect();
    const x = b.left + b.width / 2;
    const y = b.top + b.height / 2;
    const dx = x - cx;
    const dy = y - cy;
    const ok = key === 'ArrowRight' ? dx > 2 : key === 'ArrowLeft' ? dx < -2 : key === 'ArrowDown' ? dy > 2 : dy < -2;
    if (!ok) continue;
    const s = key === 'ArrowRight' || key === 'ArrowLeft' ? Math.abs(dx) + Math.abs(dy) * 6 : Math.abs(dy) + Math.abs(dx) * 6;
    if (s < score) {
      score = s;
      best = el;
    }
  }
  // a single column: right and left go on to the next and the previous slot
  if (!best && (key === 'ArrowRight' || key === 'ArrowLeft')) return all[all.indexOf(from) + (key === 'ArrowRight' ? 1 : -1)];
  return best;
}

type Hours = string[];

export function ElSlotPicker({
  v,
  form,
  bookings,
  start: startField,
  end: endField,
  resource,
  who,
  resources,
  resourceTitle = 'name',
  open,
  openStart,
  openEnd,
  openResource,
  hours,
  week,
  closed = [],
  length = 30,
  lengthFrom,
  step,
  buffer = 0,
  days: daysAhead = 14,
  minNotice = 0,
  skip = [],
  input: inputName,
  endInput,
  run: runRef,
  inputName: runInput = 'start',
  endName,
  resourceName,
  to,
  param = 'start',
  label,
  title,
  disabled,
  live,
  variant,
  studio,
  parts,
  className,
}: Omit<ElBase, 'variant'> &
  ElForm & {
    bookings?: ViewQuery;
    start?: string;
    end?: string;
    resource?: string;
    who?: unknown;
    resources?: ViewQuery;
    resourceTitle?: string;
    open?: ViewQuery;
    openStart?: string;
    openEnd?: string;
    openResource?: string;
    hours?: Hours;
    week?: Partial<Record<WeekKey, Hours>>;
    closed?: string[];
    length?: number;
    lengthFrom?: unknown;
    step?: number;
    buffer?: number;
    days?: number;
    minNotice?: number;
    skip?: string[];
    input?: string;
    endInput?: string;
    run?: RunRef;
    inputName?: string;
    endName?: string;
    resourceName?: string;
    to?: string;
    param?: string;
    label?: string;
    title?: string;
    disabled?: boolean;
    live?: number;
    variant?: SlotPickerLook;
  }) {
  const look: SlotPickerLook = variant === 'grid' || variant === 'chips' ? variant : 'list';
  const qc = useQueryClient();
  const zone = SPEC.app.timezone || undefined;
  const here = viewerZone();
  const lengthMin = Math.max(5, Math.round(Number(lengthFrom) > 0 ? Number(lengthFrom) : length));
  const stepMin = Math.max(5, Math.round(step ?? lengthMin));
  const span = Math.max(1, Math.min(90, Math.round(daysAhead)));
  const first = dayOf(Date.now());
  const fromIso = React.useMemo(() => new Date(wallTime(first, 0, zone)).toISOString(), [first, zone]);

  // ── data: the bookings over the days shown, availability rows, the people ──
  const startKey = startField ?? 'startsAt';
  const bookingQ: ViewQuery | null = bookings ? { ...bookings, range: { from: fromIso, days: span + 1, by: startKey, ...(endField ? { end: endField } : {}) }, limit: 1000, ...(live ? { live } : {}) } : null;
  const booked = useViewList(bookingQ);
  const openQ: ViewQuery | null = open && openStart ? { ...open, range: { from: fromIso, days: span + 1, by: openStart, ...(openEnd ? { end: openEnd } : {}) }, limit: 1000, ...(live ? { live } : {}) } : null;
  const avail = useViewList(openQ);
  const people = useViewList(resources ? { ...resources, limit: 100 } : null);

  const fk = (entityName: string | undefined, field: string | undefined) => (entityName && field ? ((entity(entityName).fields[field] as { fk?: string } | undefined)?.fk ?? field) : '');
  const laneOf = (row: ViewRow, field: string | undefined, key: string) => (field ? idOf(row[key] ?? row[field]) : '');
  const bookingKey = fk(bookings?.entity, resource);
  const openKey = fk(open?.entity, openResource);
  const whoId = idOf(who);

  /** The people slots are for: a chosen one, every one of `resources`, or nobody in particular. */
  const pool: { id: string; title: string }[] = React.useMemo(() => {
    if (whoId) {
      const row = people.rows.find((r) => String(r.id) === whoId);
      return [{ id: whoId, title: row ? String(row[resourceTitle] ?? row.id) : '' }];
    }
    if (resources) return people.rows.map((r) => ({ id: String(r.id), title: String(r[resourceTitle] ?? r.id) }));
    return [{ id: '', title: '' }];
  }, [whoId, resources, people.rows, resourceTitle]);
  const many = pool.length > 1 || (!!resources && !whoId);

  // the clock, so slots that pass while the page is open go away
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const slots: Slot[] = React.useMemo(() => {
    const earliest = now + Math.max(0, minNotice) * 3_600_000;
    const pad = Math.max(0, buffer) * MIN;
    const taken = booked.rows
      .filter((r) => !skip.includes(String(r.state ?? '')))
      .map((r) => {
        const s = new Date(String(r[startKey])).getTime();
        let e = endField && r[endField] ? new Date(String(r[endField])).getTime() : s + lengthMin * MIN;
        if (!(e > s)) e = s + lengthMin * MIN;
        return { start: s - pad, end: e + pad, lane: laneOf(r, resource, bookingKey) };
      })
      .filter((r) => Number.isFinite(r.start));
    const offered = avail.rows
      .map((r) => ({ start: new Date(String(r[openStart ?? ''])).getTime(), end: new Date(String(r[openEnd ?? ''])).getTime(), lane: laneOf(r, openResource, openKey) }))
      .filter((r) => Number.isFinite(r.start) && Number.isFinite(r.end) && r.end > r.start);
    const closedDays = new Set(closed.map((c) => c.slice(0, 3).toLowerCase()));
    /** the opening hours of a business day, as moments */
    const hoursOf = (day: Day): Range[] | null => {
      const key = DAY_KEYS[dayDate(day).getUTCDay()];
      let list: Hours | undefined;
      if (week) list = week[key];
      else if (hours?.length) list = hours;
      else if (!open) list = ['09:00', '17:00'];
      else return null; // only availability rows say when it is open
      if (!week && closedDays.has(key)) return [];
      const out: Range[] = [];
      for (let i = 0; list && i + 1 < list.length; i += 2) {
        const a = minutesOf(list[i]);
        const b = minutesOf(list[i + 1]);
        if (a !== undefined && b !== undefined && b > a) out.push({ start: wallTime(day, a, zone), end: wallTime(day, b, zone) });
      }
      return out;
    };
    const byStart = new Map<number, Slot>();
    // business days from the day before (a zone ahead of the viewer's) to the day after the last shown
    for (let i = -1; i <= span; i++) {
      const day = addDays(first, i);
      const base = hoursOf(day);
      for (const p of pool) {
        let windows: Range[];
        if (open && openStart) {
          const mine = merge(offered.filter((o) => !openResource || !p.id || o.lane === p.id));
          const dayStart = wallTime(day, 0, zone);
          const dayEnd = wallTime(addDays(day, 1), 0, zone);
          const onDay = intersect(mine, [{ start: dayStart, end: dayEnd }]);
          windows = base ? intersect(onDay, base) : onDay;
        } else windows = base ?? [];
        const busy = merge(taken.filter((x) => !resource || !p.id || x.lane === p.id));
        for (const w of windows) {
          // slot starts line up with the opening time, every `step` minutes
          for (let s = w.start; s + lengthMin * MIN <= w.end; s += stepMin * MIN) {
            const e = s + lengthMin * MIN;
            if (s < earliest) continue;
            if (busy.some((b) => b.start < e && s < b.end)) continue;
            const had = byStart.get(s);
            if (had) {
              if (!had.free.includes(p.id)) had.free.push(p.id);
            } else byStart.set(s, { start: s, end: e, day: dayOf(s), free: [p.id] });
          }
        }
      }
    }
    const last = addDays(first, span);
    return [...byStart.values()].filter((x) => x.day >= first && x.day < last).sort((a, b) => a.start - b.start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booked.rows, avail.rows, pool, now, minNotice, buffer, lengthMin, stepMin, span, first, zone, JSON.stringify(hours), JSON.stringify(week), closed.join(','), skip.join(','), startKey, endField, resource, bookingKey, openStart, openEnd, openResource, openKey, open]);

  // ── who (anyone, or one person) and which day ──
  const [person, setPerson] = React.useState('');
  const shownSlots = React.useMemo(() => (person ? slots.filter((s) => s.free.includes(person)) : slots), [slots, person]);
  const dayList = React.useMemo(() => Array.from({ length: span }, (_, i) => addDays(first, i)), [first, span]);
  const byDay = React.useMemo(() => {
    const m = new Map<Day, Slot[]>();
    for (const s of shownSlots) m.set(s.day, [...(m.get(s.day) ?? []), s]);
    return m;
  }, [shownSlots]);
  const firstFree = shownSlots[0]?.day;
  const [day, setDay] = React.useState<Day | null>(null);
  const current: Day = day ?? firstFree ?? first;
  const [weekAt, setWeekAt] = React.useState(0);

  // ── what is chosen: the form's input, or our own ──
  const [mine, setMine] = React.useState<{ start: number; who: string } | null>(null);
  const formValue = inputName && form ? form.values[inputName] : undefined;
  const chosenStart = inputName && form ? (formValue ? new Date(String(formValue)).getTime() : null) : (mine?.start ?? null);
  const chosenWho = mine?.who ?? '';
  const run = useRun(runRef?.spec ?? null);
  const [done, setDone] = React.useState<{ start: number } | null>(null);
  const [say, setSay] = React.useState('');
  const rootRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();

  const loading = booked.loading || avail.loading || people.loading;
  const error = booked.error || avail.error || people.error;
  const peopleName = (id: string) => pool.find((p) => p.id === id)?.title ?? '';

  const hrefFor = (s: Slot, whoFor: string) => {
    if (!to) return undefined;
    const q = new URLSearchParams({ [param]: new Date(s.start).toISOString(), ...(resourceName && whoFor ? { [resourceName]: whoFor } : {}) });
    return `${to}${to.includes('?') ? '&' : '?'}${q.toString()}`;
  };

  const choose = (s: Slot, whoFor: string) => {
    if (disabled) return;
    const holder = whoFor || (person ? person : s.free[0] ?? '');
    if (inputName && form) {
      form.set(inputName, new Date(s.start).toISOString());
      if (endInput) form.set(endInput, new Date(new Date(s.start).getTime() + lengthMin * MIN).toISOString());
      if (resourceName && holder) form.set(resourceName, holder);
    }
    setMine({ start: s.start, who: holder });
    setDone(null);
    const name = holder ? peopleName(holder) : '';
    setSay(name ? t('el.slotPicker.pickedWith', { when: whenText(s.start), who: name }) : t('el.slotPicker.picked', { when: whenText(s.start) }));
  };

  const book = async () => {
    if (!runRef || chosenStart === null) return;
    const input: Record<string, unknown> = { [runInput]: new Date(chosenStart).toISOString() };
    if (endName) input[endName] = new Date(chosenStart + lengthMin * MIN).toISOString();
    if (resourceName && chosenWho) input[resourceName] = chosenWho;
    // the action needs more than a time (a meeting's title, who it is for): its own dialog asks for the rest
    if (run.missing(Object.keys(input)).length) {
      run.ask(runRef.record, input);
      return;
    }
    try {
      await run.run(runRef.record, input);
      setDone({ start: chosenStart });
      setMine(null);
      setSay(t('el.slotPicker.booked', { when: whenText(chosenStart) }));
      if (!run.wording(undefined)) toast.success(t('el.slotPicker.booked', { when: whenText(chosenStart) }));
    } catch (err) {
      const why = errorMessage(err);
      toast.error(why);
      setSay(why);
      // the slot may have gone meanwhile: look again
      if (bookings) void qc.invalidateQueries({ queryKey: ['view', bookings.entity] });
    }
  };

  const retry = () => {
    for (const q of [bookings, open, resources]) if (q) void qc.invalidateQueries({ queryKey: ['view', q.entity] });
  };

  // ── keyboard: the days are tabs, the slots a grid ──
  const [focusKey, setFocusKey] = React.useState<string | null>(null);
  const keyOf = (s: Slot, whoFor = '') => `${s.start}:${whoFor}`;
  const onSlotKeys = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const box = e.currentTarget;
    const all = [...box.querySelectorAll<HTMLElement>('[data-slot]')];
    const from = (e.target as HTMLElement).closest<HTMLElement>('[data-slot]');
    if (!from) return;
    const next = nextByArrow(all, from, e.key);
    e.preventDefault();
    if (next) {
      setFocusKey(next.dataset.slot ?? null);
      next.focus();
    }
  };
  const onDayKeys = (e: React.KeyboardEvent<HTMLElement>, list: Day[]) => {
    const i = list.indexOf(current);
    let n = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = Math.min(list.length - 1, i + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = Math.max(0, i - 1);
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = list.length - 1;
    if (n < 0) return;
    e.preventDefault();
    pickDay(list[n], true);
  };
  const pickDay = (d: Day, focusTab = false) => {
    setDay(d);
    setFocusKey(null);
    if (look === 'grid' && !perPerson) setWeekAt(Math.max(0, Math.floor(dayList.indexOf(d) / 7)));
    if (focusTab) requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>(`[data-tab-day="${d}"]`)?.focus());
  };
  const jump = (d: Day) => {
    pickDay(d);
    requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>('[data-slot][tabindex="0"]')?.focus());
  };

  // the grid with people: columns per person for one day; otherwise the grid is the week
  const perPerson = look === 'grid' && many && !person;

  // ── pieces ──
  const slotButton = (s: Slot, whoFor: string, opts: { roving: boolean; cls: string; body: React.ReactNode; extraLabel?: string }) => {
    const k = keyOf(s, whoFor);
    const on = chosenStart === s.start && (!whoFor || chosenWho === whoFor);
    const name = whoFor ? peopleName(whoFor) : '';
    const aria = [whenText(s.start), lengthText(lengthMin), name ? t('el.slotPicker.with', { who: name }) : '', opts.extraLabel ?? ''].filter(Boolean).join(', ');
    const common = {
      'data-slot': k,
      tabIndex: opts.roving ? 0 : -1,
      onFocus: () => setFocusKey(k),
      'aria-label': aria,
      ...part('slotPicker', 'slot', parts, cn('outline-none transition focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none', opts.cls, on ? 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))] border-transparent' : 'bg-card text-foreground hover:border-foreground/40 hover:bg-muted', disabled && 'pointer-events-none opacity-60'), on ? 'selected' : 'free'),
    };
    const href = hrefFor(s, whoFor || (person ? person : ''));
    if (href && !disabled) {
      return (
        <Link key={k} href={href} {...common} aria-current={on ? 'true' : undefined}>
          {opts.body}
        </Link>
      );
    }
    return (
      <button key={k} type="button" aria-pressed={on} aria-disabled={disabled || undefined} onClick={() => choose(s, whoFor)} {...common}>
        {opts.body}
      </button>
    );
  };

  /** Which slot holds the roving tab stop: the focused one, the chosen one, else the first. */
  const rovingIn = (list: { s: Slot; who: string }[]) => {
    const keys = list.map((x) => keyOf(x.s, x.who));
    if (focusKey && keys.includes(focusKey)) return focusKey;
    const picked = list.find((x) => x.s.start === chosenStart);
    return picked ? keyOf(picked.s, picked.who) : keys[0];
  };

  const nextAfter = (d: Day) => shownSlots.find((s) => s.day > d);
  const emptyDay = (d: Day, week = false) => {
    const n = nextAfter(d);
    return (
      <div {...part('slotPicker', 'empty', parts, 'flex flex-col items-start gap-2 rounded-lg border border-dashed border-border p-[var(--ds-pad,1rem)] text-sm text-muted-foreground')}>
        <span className="inline-flex items-center gap-2">
          <CalendarX2Icon aria-hidden className="size-4 shrink-0" />
          {n ? t(week ? 'el.slotPicker.noneWeekNext' : 'el.slotPicker.noneNext', { when: whenText(n.start) }) : t('el.slotPicker.noneAfter')}
        </span>
        {n ? (
          <button type="button" onClick={() => jump(n.day)} {...part('slotPicker', 'next', parts, 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring')}>
            {t('el.slotPicker.jump', { day: formatDay(n.day, { weekday: 'short', day: 'numeric', month: 'short' }) })}
            <ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" />
          </button>
        ) : null}
      </div>
    );
  };

  /** The days as tabs: a row of 7 with arrows (list), or a scrolling strip of every day (chips, grid by person). */
  const dayTabs = (mode: 'row' | 'strip') => {
    const pageSize = 7;
    const page = Math.max(0, Math.floor(Math.max(0, dayList.indexOf(current)) / pageSize));
    const list = mode === 'row' ? dayList.slice(page * pageSize, page * pageSize + pageSize) : dayList;
    const tabs = (
      <div
        role="tablist"
        aria-label={t('el.slotPicker.days')}
        onKeyDown={(e) => onDayKeys(e, dayList)}
        {...part('slotPicker', 'days', parts, cn(mode === 'row' ? 'grid min-w-0 flex-1 grid-cols-7 gap-1' : 'flex min-w-0 snap-x gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]'))}
      >
        {list.map((d) => {
          const n = byDay.get(d)?.length ?? 0;
          const on = d === current;
          return (
            <button
              key={d}
              type="button"
              role="tab"
              data-tab-day={d}
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              aria-label={`${formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${n ? tn('el.slotPicker.freeCount', n) : t('el.slotPicker.noneShort')}`}
              onClick={() => pickDay(d)}
              {...part(
                'slotPicker',
                'day',
                parts,
                cn(
                  'flex shrink-0 snap-start flex-col items-center justify-center rounded-lg border outline-none transition focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
                  mode === 'row' ? 'min-h-14 px-0.5 py-1.5' : 'min-h-16 w-14 py-2',
                  on ? 'border-transparent bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'border-border bg-background hover:bg-muted',
                  !n && !on && 'text-muted-foreground',
                ),
                on ? 'selected' : n ? 'open' : 'full',
              )}
            >
              <span className="text-[11px] font-medium uppercase ds-label">{formatDay(d, { weekday: 'short' })}</span>
              <span className="text-base font-semibold tabular-nums leading-tight">{Number(d.slice(8))}</span>
              <span aria-hidden {...part('slotPicker', 'count', parts, cn('mt-0.5 size-1.5 rounded-full', n ? (on ? 'bg-current' : 'bg-primary') : 'bg-transparent'))} />
            </button>
          );
        })}
      </div>
    );
    if (mode === 'strip') return tabs;
    const lastPage = Math.floor((dayList.length - 1) / pageSize);
    const goPage = (p: number) => pickDay(dayList[Math.max(0, Math.min(dayList.length - 1, p * pageSize))]);
    return (
      <div {...part('slotPicker', 'nav', parts, 'flex items-center gap-1')}>
        <button type="button" disabled={page === 0} onClick={() => goPage(page - 1)} aria-label={t('el.slotPicker.earlier')} {...part('slotPicker', 'step', parts, 'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40')}>
          <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
        </button>
        {tabs}
        <button type="button" disabled={page >= lastPage} onClick={() => goPage(page + 1)} aria-label={t('el.slotPicker.later')} {...part('slotPicker', 'step', parts, 'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40')}>
          <ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" />
        </button>
      </div>
    );
  };

  /** Anyone, or one person (list and chips with `resources`). */
  const peoplePicker =
    many && !(look === 'grid') ? (
      <div role="radiogroup" aria-label={t('el.slotPicker.whom')} {...part('slotPicker', 'people', parts, 'flex flex-wrap gap-1.5')}>
        {[{ id: '', title: t('el.slotPicker.anyone') }, ...pool].map((p) => {
          const on = person === p.id;
          return (
            <button
              key={p.id || '~any'}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => setPerson(p.id)}
              onKeyDown={(e) => {
                const list = [{ id: '' }, ...pool];
                const i = list.findIndex((x) => x.id === person);
                const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
                if (!d) return;
                e.preventDefault();
                const n = list[(i + d + list.length) % list.length];
                setPerson(n.id);
                requestAnimationFrame(() => (e.currentTarget.parentElement?.querySelector<HTMLElement>('[aria-checked="true"]') ?? null)?.focus());
              }}
              {...part('slotPicker', 'person', parts, cn('inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-ring ds-pill motion-reduce:transition-none', on ? 'border-transparent bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'border-border bg-background text-foreground hover:bg-muted'), on ? 'selected' : undefined)}
            >
              {p.title}
            </button>
          );
        })}
      </div>
    ) : null;

  // ── the looks ──
  let body: React.ReactNode;
  const todays = byDay.get(current) ?? [];
  if (look === 'list') {
    const list = todays.map((s) => ({ s, who: '' }));
    const roving = rovingIn(list);
    body = (
      <>
        {dayTabs('row')}
        <h3 {...part('slotPicker', 'heading', parts, 'text-sm font-semibold text-foreground')}>{formatDay(current, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
        {todays.length ? (
          <div role="grid" aria-label={t('el.slotPicker.slotsOn', { day: formatDay(current, { weekday: 'long', day: 'numeric', month: 'long' }) })} onKeyDown={onSlotKeys} {...part('slotPicker', 'slots', parts, 'grid gap-1.5')}>
            {todays.map((s) => (
              <div key={s.start} role="row" className="contents">
                <div role="gridcell" className="contents">
                  {slotButton(s, '', {
                    roving: keyOf(s) === roving,
                    cls: 'flex min-h-[var(--ds-row,3rem)] w-full items-center gap-3 rounded-lg border border-border px-[var(--ds-pad,1rem)] text-start',
                    extraLabel: many && !person ? tn('el.slotPicker.peopleFree', s.free.length) : undefined,
                    body: (
                      <>
                        <ClockIcon aria-hidden className="size-4 shrink-0 opacity-70" />
                        <span {...part('slotPicker', 'time', parts, 'text-sm font-semibold tabular-nums')}>{t('el.slotPicker.range', { from: clock(s.start), to: clock(s.end) })}</span>
                        <span {...part('slotPicker', 'length', parts, 'ms-auto text-xs opacity-75')}>{many && !person ? tn('el.slotPicker.peopleFree', s.free.length) : lengthText(lengthMin)}</span>
                      </>
                    ),
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          emptyDay(current)
        )}
      </>
    );
  } else if (look === 'chips') {
    const groups = (['morning', 'afternoon', 'evening'] as const).map((g) => ({ g, list: todays.filter((s) => partOfDay(s.start) === g) })).filter((x) => x.list.length);
    const roving = rovingIn(todays.map((s) => ({ s, who: '' })));
    body = (
      <>
        {dayTabs('strip')}
        {todays.length ? (
          <div role="grid" aria-label={t('el.slotPicker.slotsOn', { day: formatDay(current, { weekday: 'long', day: 'numeric', month: 'long' }) })} onKeyDown={onSlotKeys} {...part('slotPicker', 'slots', parts, 'grid gap-3')}>
            {groups.map(({ g, list }) => (
              <div key={g} role="row" {...part('slotPicker', 'group', parts, 'grid gap-1.5')}>
                <span role="rowheader" {...part('slotPicker', 'groupLabel', parts, 'text-xs font-medium text-muted-foreground ds-label')}>
                  {g === 'morning' ? t('el.slotPicker.morning') : g === 'afternoon' ? t('el.slotPicker.afternoon') : t('el.slotPicker.evening')}
                </span>
                <div className="flex flex-wrap gap-2">
                  {list.map((s) => (
                    <span key={s.start} role="gridcell" className="contents">
                      {slotButton(s, '', {
                        roving: keyOf(s) === roving,
                        cls: 'inline-flex h-10 min-w-[4.75rem] items-center justify-center rounded-full border border-border px-3 text-sm font-semibold tabular-nums ds-pill',
                        body: clock(s.start),
                      })}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          emptyDay(current)
        )}
      </>
    );
  } else {
    // a table: a column per day of the week (or per person on one day), a row per start time
    const cols: { key: string; label: string; sub?: string; day: Day; who: string; list: Slot[] }[] = perPerson
      ? pool.map((p) => ({ key: p.id, label: p.title, day: current, who: p.id, list: todays.filter((s) => s.free.includes(p.id)) }))
      : dayList.slice(weekAt * 7, weekAt * 7 + 7).map((d) => ({ key: d, label: formatDay(d, { weekday: 'short' }), sub: formatDay(d, { day: 'numeric', month: 'short' }), day: d, who: '', list: byDay.get(d) ?? [] }));
    const times = [...new Set(cols.flatMap((c) => c.list.map((s) => minuteOfDay(s.start))))].sort((a, b) => a - b);
    const flat = cols.flatMap((c) => c.list.map((s) => ({ s, who: c.who })));
    const roving = rovingIn(flat);
    const pages = Math.ceil(dayList.length / 7);
    const anything = flat.length > 0;
    body = (
      <>
        {perPerson ? (
          dayTabs('strip')
        ) : (
          <div {...part('slotPicker', 'nav', parts, 'flex items-center gap-2')}>
            <button type="button" disabled={weekAt === 0} onClick={() => setWeekAt((w) => Math.max(0, w - 1))} aria-label={t('el.slotPicker.earlier')} {...part('slotPicker', 'step', parts, 'inline-flex size-9 items-center justify-center rounded-lg border border-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40')}>
              <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
            </button>
            <span aria-live="polite" className="min-w-0 flex-1 text-center text-sm font-medium">
              {t('el.slotPicker.range', { from: formatDay(cols[0]?.day), to: formatDay(cols[cols.length - 1]?.day, { day: 'numeric', month: 'short', year: 'numeric' }) })}
            </span>
            <button type="button" disabled={weekAt >= pages - 1} onClick={() => setWeekAt((w) => Math.min(pages - 1, w + 1))} aria-label={t('el.slotPicker.later')} {...part('slotPicker', 'step', parts, 'inline-flex size-9 items-center justify-center rounded-lg border border-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40')}>
              <ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" />
            </button>
          </div>
        )}
        {anything ? (
          <div className="min-w-0 overflow-x-auto">
            <table role="grid" aria-label={perPerson ? t('el.slotPicker.slotsOn', { day: formatDay(current, { weekday: 'long', day: 'numeric', month: 'long' }) }) : t('el.slotPicker.week')} onKeyDown={onSlotKeys} {...part('slotPicker', 'table', parts, 'w-full min-w-[34rem] border-separate border-spacing-1 text-sm')}>
              <thead>
                <tr role="row">
                  {cols.map((c) => (
                    <th key={c.key} role="columnheader" scope="col" {...part('slotPicker', 'column', parts, cn('px-1 pb-1 text-center font-medium', c.day === dayOf(Date.now()) && !perPerson ? 'text-primary' : 'text-muted-foreground'))}>
                      <span className="block text-xs ds-label">{c.label}</span>
                      {c.sub ? <span className="block text-sm font-semibold tabular-nums text-foreground">{c.sub}</span> : null}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {times.map((m) => (
                  <tr key={m} role="row">
                    {cols.map((c) => {
                      const s = c.list.find((x) => minuteOfDay(x.start) === m);
                      return (
                        <td key={c.key} role="gridcell" {...part('slotPicker', 'cell', parts, 'p-0 text-center align-middle')}>
                          {s ? (
                            slotButton(s, c.who, {
                              roving: keyOf(s, c.who) === roving,
                              cls: 'flex h-9 w-full items-center justify-center rounded-md border border-border px-1 text-xs font-semibold tabular-nums',
                              body: clock(s.start),
                            })
                          ) : (
                            <span aria-hidden className="block h-9 rounded-md bg-muted/40" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          emptyDay(perPerson ? current : (cols[cols.length - 1]?.day ?? current), !perPerson)
        )}
      </>
    );
  }

  const chosenText = chosenStart !== null ? (chosenWho && many ? t('el.slotPicker.pickedWith', { when: whenText(chosenStart), who: peopleName(chosenWho) }) : t('el.slotPicker.picked', { when: whenText(chosenStart) })) : '';
  const mayBook = runRef ? run.allowed(runRef.record) : false;

  return (
    <div
      ref={rootRef}
      role="group"
      aria-labelledby={titleId}
      aria-busy={loading || undefined}
      data-variant={look}
      {...part('slotPicker', 'root', parts, cn('flex min-w-0 flex-col gap-3 text-card-foreground', className), disabled ? 'disabled' : loading ? 'loading' : error ? 'error' : undefined)} data-studio={studio}
    >
      <div {...part('slotPicker', 'header', parts, 'flex flex-wrap items-center justify-between gap-x-3 gap-y-1')}>
        <h2 id={titleId} {...part('slotPicker', 'title', parts, 'text-base font-semibold text-foreground')}>
          {title ?? label ?? t('el.slotPicker.label')}
        </h2>
        <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <ClockIcon aria-hidden className="size-3.5" />
            {lengthText(lengthMin)}
          </span>
          {zone && here && zone !== here ? (
            <span {...part('slotPicker', 'zone', parts, 'inline-flex items-center gap-1')}>
              <GlobeIcon aria-hidden className="size-3.5" />
              {t('el.slotPicker.zone', { zone })}
            </span>
          ) : null}
        </span>
      </div>
      {peoplePicker}
      {error ? (
        <div role="alert" {...part('slotPicker', 'error', parts, 'flex flex-wrap items-center gap-2 rounded-lg border border-danger/40 bg-danger-soft p-3 text-sm text-danger')}>
          <AlertCircleIcon aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">{errorMessage(error, t('el.slotPicker.failed'))}</span>
          <button type="button" onClick={retry} className="h-8 rounded-md border border-current px-3 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {t('el.slotPicker.retry')}
          </button>
        </div>
      ) : loading ? (
        <div {...part('slotPicker', 'loading', parts, 'grid gap-2')}>
          <span className="sr-only">{t('el.slotPicker.loading')}</span>
          <div aria-hidden className="h-14 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
          {Array.from({ length: look === 'list' ? 4 : 2 }, (_, i) => (
            <div key={i} aria-hidden className={cn('animate-pulse rounded-lg bg-muted motion-reduce:animate-none', look === 'list' ? 'h-12' : 'h-24')} />
          ))}
        </div>
      ) : !shownSlots.length ? (
        <div {...part('slotPicker', 'empty', parts, 'flex items-center gap-2 rounded-lg border border-dashed border-border p-[var(--ds-pad,1rem)] text-sm text-muted-foreground')}>
          <CalendarX2Icon aria-hidden className="size-4 shrink-0" />
          {tn('el.slotPicker.noneAtAll', span)}
        </div>
      ) : (
        body
      )}

      {runRef && (chosenStart !== null || done) ? (
        done ? (
          <div role="status" {...part('slotPicker', 'done', parts, 'flex flex-wrap items-center gap-3 rounded-lg bg-success-soft p-3 text-sm text-success')}>
            <CalendarCheckIcon aria-hidden className="size-5 shrink-0" />
            <span className="min-w-0 flex-1 font-medium">{t('el.slotPicker.booked', { when: whenText(done.start) })}</span>
            <button type="button" onClick={() => setDone(null)} className="h-8 rounded-md border border-current px-3 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {t('el.slotPicker.another')}
            </button>
          </div>
        ) : (
          <div {...part('slotPicker', 'confirm', parts, 'sticky bottom-2 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-sm')}>
            <CheckIcon aria-hidden className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 text-sm font-medium text-foreground">
              {chosenText}
              <span className="block text-xs font-normal text-muted-foreground">{lengthText(lengthMin)}</span>
            </span>
            <button
              type="button"
              onClick={book}
              disabled={run.pending || disabled || !mayBook}
              {...part('slotPicker', 'book', parts, 'inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50')}
            >
              {run.pending ? <Loader2Icon aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> : null}
              {run.pending ? t('el.slotPicker.booking') : t('el.slotPicker.book')}
            </button>
            {!v.user ? <span className="basis-full text-xs text-muted-foreground">{t('el.slotPicker.signIn')}</span> : null}
          </div>
        )
      ) : inputName && form && chosenStart !== null ? (
        <p {...part('slotPicker', 'confirm', parts, 'inline-flex items-center gap-2 text-sm font-medium text-foreground')}>
          <CheckIcon aria-hidden className="size-4 text-primary" />
          {chosenText}
        </p>
      ) : null}
      <p aria-live="polite" {...part('slotPicker', 'live', parts, 'sr-only')}>
        {say}
      </p>
      {run.dialog}
    </div>
  );
}
