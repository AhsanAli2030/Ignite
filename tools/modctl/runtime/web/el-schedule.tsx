'use client';

/**
 * Kit element `schedule`: a full-page calendar of bookings and of who is free to take more. Rows are the people or things that
 * can be booked (drivers, rooms, chairs); the day view lays each one's bookings along the working hours, the week view gives each
 * a bar per day, the month view counts bookings and free people per day. Free time is what is left of the working hours once the
 * bookings and any time away are taken out, so it is worked out from the data and never typed in. Bookings that overlap are
 * stacked and flagged, and bookings with nobody assigned yet have a row of their own.
 */
import * as React from 'react';
import Link from 'next/link';
import { CalendarOffIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { addDays, dayDate, formatDay, part, today, weekStart, type Day, type ElBase } from './el-kit';
import { recordLabel, stateLabel, TONE_CLASS } from './format';
import { entity } from './spec';
import { t, tn } from './text';
import { locale, useViewList, type ViewQuery, type ViewRow } from './view-hooks';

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
}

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
}) {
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

  const blocks: Block[] = React.useMemo(() => {
    const raw = events.rows
      .filter((r) => !skip.includes(String(r.state ?? '')))
      .map((r) => {
        const s = new Date(String(r[startField])).getTime();
        let e = endField && r[endField] ? new Date(String(r[endField])).getTime() : s + defaultMinutes * MIN;
        if (!(e > s)) e = s + defaultMinutes * MIN;
        return { id: String(r.id), row: r, lane: laneSource ? asLane(r, laneKey) : '', start: s, end: e, stack: 0, clash: false };
      })
      .filter((b) => Number.isFinite(b.start));
    const byLane = new Map<string, Block[]>();
    for (const b of raw) byLane.set(b.lane, [...(byLane.get(b.lane) ?? []), b]);
    return [...byLane.values()].flatMap((list) => stacked(list));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events.rows, startField, endField, defaultMinutes, laneKey, laneSource, skip.join(',')]);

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
              <div {...part('schedule', 'track', parts, 'relative border-b border-border')} style={{ height: depth * 30 + 12 }}>
                {list.map((d, i) => (
                  <span key={d} aria-hidden className={cn('absolute inset-y-0 border-s border-border/70', d === todayDay && 'bg-primary/5')} style={{ left: `${(i / list.length) * 100}%`, width: `${100 / list.length}%` }} />
                ))}
                {mine.map((b) => {
                  const href = to?.(b.row);
                  const style = { left: `${x(b.start)}%`, width: `max(1.75rem, ${x(b.end) - x(b.start)}%)`, top: b.stack * 30 + 6, height: 26 };
                  const cls = cn('absolute flex items-center overflow-hidden rounded-md border px-1.5 text-[11px] font-medium leading-none', TONE_CLASS[toneOf(b)] ?? TONE_CLASS.neutral, b.clash && 'ring-2 ring-danger');
                  const aria = `${label(b)}, ${formatDay(dayOf(b.start), { weekday: 'short', day: 'numeric' })} ${clock(b.start)}–${clock(b.end)}`;
                  return href ? (
                    <Link key={b.id} href={href} aria-label={aria} {...part('schedule', 'event', parts, cn(cls, 'outline-none focus-visible:ring-2 focus-visible:ring-ring'), toneOf(b))} style={style}>
                      <span title={label(b)} className="truncate">{label(b)}</span>
                    </Link>
                  ) : (
                    <span key={b.id} role="img" aria-label={aria} {...part('schedule', 'event', parts, cls, toneOf(b))} style={style}>
                      <span title={label(b)} className="truncate">{label(b)}</span>
                    </span>
                  );
                })}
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
      {...part('schedule', 'root', parts, cn('flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-3 text-card-foreground sm:p-4', className))}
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
                      const cls = cn('absolute flex min-w-0 flex-col justify-center overflow-hidden rounded-md border px-2 text-xs leading-tight', TONE_CLASS[toneOf(blk)] ?? TONE_CLASS.neutral, blk.clash && 'ring-2 ring-danger');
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
                        <Link key={blk.id} href={href} aria-label={aria} {...part('schedule', 'event', parts, cn(cls, 'outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring'), toneOf(blk))} style={style}>
                          {text}
                        </Link>
                      ) : (
                        <span key={blk.id} role="img" aria-label={aria} {...part('schedule', 'event', parts, cls, toneOf(blk))} style={style}>
                          {text}
                        </span>
                      );
                    })}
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
      </div>
    </section>
  );
}
