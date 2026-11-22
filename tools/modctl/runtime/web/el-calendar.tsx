'use client';

/**
 * Kit element `calendar`, three modes:
 *  - picker: one date;
 *  - range: a stay — availability and nightly prices from the stay capability, nights you can't book, check-out-only
 *    days, the minimum stay, presets and a nights summary;
 *  - host: the owner's months — booked and blocked nights, custom prices — where a selected run of nights is blocked,
 *    opened or priced through the app's own procedures.
 * The day grid follows the APG date-picker pattern (roving focus, arrows by day / week, Page up / down by month).
 *
 * Five looks (`variant`), each its own arrangement, for any mode:
 *   grid    months of day cells (the classic picker);
 *   strip   the month as a scrolling row of day chips with big numerals;
 *   split   a side panel (what is chosen, quick choices, the legend, jump buttons) beside the months;
 *   agenda  one row per day with what it holds (price, events, why it can't be booked);
 *   year    twelve small months at once, shaded by how busy or how dear each day is.
 * `place`: inline, or behind a field that opens it (a popover; a sheet on a phone). With a `source` each day shows its rows
 * (dots and counts), `heat` shades days by count or price, `weeks` numbers the weeks, and a range can be dragged across.
 */
import * as React from 'react';
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, GlobeIcon, LockIcon, LockOpenIcon, SparklesIcon, TagIcon } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { addDays, addMonths, dayDate, daysBetween, formatDay, money, monthStart, part, shiftMonths, today as localToday, toDay, useIsMobile, weekStart, type Day, type ElBase, type ElForm } from './el-kit';
import { api, errorMessage, type StayBooking, type StayDay, type StayDays } from './api';
import { MINOR } from './format';
import { imageUrl } from './image';
import { pathFor, SPEC } from './spec';
import { t, tn } from './text';
import { locale, useRun, useViewList, type RunSpec, type ViewQuery, type ViewRow } from './view-hooks';

interface RunRef {
  spec: RunSpec;
  record: ViewRow | null;
}

type Mode = 'picker' | 'range' | 'host';
export type CalendarLook = 'grid' | 'strip' | 'split' | 'agenda' | 'year';

/** The ISO week number of a day. */
function isoWeek(d: Day): number {
  const x = dayDate(d);
  const wd = (x.getUTCDay() + 6) % 7;
  x.setUTCDate(x.getUTCDate() - wd + 3);
  const firstThu = new Date(Date.UTC(x.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((x.getTime() - firstThu.getTime()) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
}

/** Shading for a day: the brand colour, stronger the busier (or dearer) it is. */
const heatStyle = (h: number | undefined): React.CSSProperties | undefined =>
  h === undefined ? undefined : { backgroundColor: `color-mix(in oklab, var(--primary) ${Math.round(8 + h * 42)}%, transparent)` };

/** The availability (or the host's calendar) of a listing for the months on screen. */
function useDays(listing: string | undefined, from: Day, months: number, host: boolean) {
  const to = addMonths(from, months);
  const q = useQuery({
    queryKey: ['stay-days', host ? 'host' : 'public', listing, from, to],
    queryFn: () => (host ? api.stayCalendar({ listing: listing!, from, to }) : api.stayAvailability({ listing: listing!, from, to })),
    enabled: !!listing,
    staleTime: 30_000,
  });
  const byDay = React.useMemo(() => new Map<Day, StayDay>((q.data?.days ?? []).map((d) => [d.date, d])), [q.data]);
  return { data: q.data as StayDays | undefined, byDay, loading: q.isLoading && !!listing };
}

/** The weekday names, starting on the locale's first day. */
function weekdays(): { short: string; long: string }[] {
  const first = weekStart();
  // 2023-01-01 was a Sunday
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.UTC(2023, 0, 1 + ((first + i) % 7)));
    return { short: d.toLocaleDateString(locale(), { weekday: 'narrow', timeZone: 'UTC' }), long: d.toLocaleDateString(locale(), { weekday: 'long', timeZone: 'UTC' }) };
  });
}

/** The cells of a month: leading blanks, then its days. */
function cells(month: Day): (Day | null)[] {
  const first = dayDate(month);
  const lead = (first.getUTCDay() - weekStart() + 7) % 7;
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return [...Array.from({ length: lead }, () => null), ...Array.from({ length: count }, (_, i) => addDays(month, i))];
}

const shortMoney = (cents: number) => {
  const s = money(cents);
  return s.replace(/\.00(?=\D*$)/, '');
};

interface DayView {
  date: Day;
  disabled: boolean;
  /** before the first bookable day: muted, not struck through */
  past?: boolean;
  reason?: string;
  selected: 'start' | 'end' | 'middle' | 'single' | null;
  preview: boolean;
  price?: number;
  custom?: boolean;
  hold?: string | null;
  isToday: boolean;
  checkoutOnly: boolean;
  /** rows of the `source` on this day */
  count?: number;
  /** 0..1 shading (`heat`) */
  heat?: number;
}

/** A booked night in the owner's calendar: who booked it, and where it sits in the run. */
interface BookedNight {
  label: string;
  image: string | null;
  first: boolean;
  last: boolean;
  /** booked nights from this one to the end of the run */
  left: number;
  /** a click opens the booking (the calendar has a `bookingPage`) */
  opens: boolean;
}

function Month({
  month,
  view,
  focus,
  setFocus,
  onPick,
  onHover,
  onKey,
  prices,
  host,
  booking,
  parts,
  showTitle,
  mini = false,
  weeks = false,
  drag,
}: {
  month: Day;
  view: (d: Day) => DayView;
  focus: Day;
  setFocus(d: Day): void;
  onPick(d: Day): void;
  onHover(d: Day | null): void;
  onKey(e: React.KeyboardEvent, d: Day): void;
  prices: boolean;
  host: boolean;
  booking?: (d: Day) => BookedNight | undefined;
  parts?: Record<string, string>;
  showTitle: boolean;
  /** the year's small months: no prices, smaller cells */
  mini?: boolean;
  /** a column of ISO week numbers */
  weeks?: boolean;
  drag?: DragHandlers;
}) {
  const days = cells(month);
  const names = weekdays();
  const rows: (Day | null)[][] = [];
  for (let i = 0; i < days.length; i += 7) rows.push(days.slice(i, i + 7));
  const title = dayDate(month).toLocaleDateString(locale(), { month: 'long', year: mini ? undefined : 'numeric', timeZone: 'UTC' });
  const fullTitle = dayDate(month).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <div {...part('calendar', mini ? 'mini' : 'month', parts, 'min-w-0')}>
      {showTitle ? (
        <h3 {...part('calendar', 'header', parts, mini ? 'mb-1.5 ps-1 text-xs font-semibold text-foreground' : 'mb-3 text-center text-sm font-semibold text-foreground')}>{title}</h3>
      ) : null}
      <table role="grid" aria-label={fullTitle} {...part('calendar', 'grid', parts, 'w-full table-fixed border-collapse')}>
        <thead>
          <tr>
            {weeks ? <th scope="col" aria-label={t('el.calendar.weekNumber')} {...part('calendar', 'week', parts, 'w-7 pb-2 text-center text-[10px] font-medium text-muted-foreground/70 ds-label')} /> : null}
            {names.map((n, i) => (
              <th key={i} scope="col" abbr={n.long} {...part('calendar', 'weekday', parts, cn('text-center font-medium text-muted-foreground ds-label', mini ? 'pb-1 text-[10px]' : 'pb-2 text-[11px]'))}>
                {n.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody onMouseLeave={() => onHover(null)}>
          {rows.map((row, r) => (
            <tr key={r}>
              {weeks ? (
                <td {...part('calendar', 'week', parts, 'text-center text-[10px] tabular-nums text-muted-foreground/70')}>{row.find(Boolean) ? isoWeek(row.find(Boolean)!) : ''}</td>
              ) : null}
              {Array.from({ length: 7 }, (_, c) => {
                const d = row[c];
                if (!d) return <td key={c} />;
                const dv = view(d);
                const band = dv.selected === 'middle' || (dv.preview && !dv.selected);
                const edge = dv.selected === 'start' || dv.selected === 'end' || dv.selected === 'single';
                const night = host && dv.hold === 'NIGHT' ? booking?.(d) : undefined;
                const held = !host ? '' : night ? t('el.calendar.bookedBy', { name: night.label }) : dv.hold === 'NIGHT' ? t('el.calendar.booked') : dv.hold === 'BLOCKED' ? t('el.calendar.blocked') : '';
                const label = [
                  formatDay(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
                  held,
                  dv.reason,
                  dv.price !== undefined && prices && !dv.hold ? money(dv.price) : '',
                  dv.count ? tn('el.calendar.events', dv.count) : '',
                ]
                  .filter(Boolean)
                  .join(', ');
                return (
                  <td
                    key={c}
                    aria-selected={edge || dv.selected === 'middle'}
                    className={cn(
                      'relative p-0 text-center',
                      band && 'bg-muted',
                      dv.selected === 'start' && dv.selected !== null && 'bg-gradient-to-r from-transparent from-50% to-muted to-50% rtl:bg-gradient-to-l',
                      dv.selected === 'end' && 'bg-gradient-to-l from-transparent from-50% to-muted to-50% rtl:bg-gradient-to-r',
                    )}
                  >
                    <button
                      type="button"
                      tabIndex={d === focus ? 0 : -1}
                      data-day={d}
                      aria-label={label}
                      // a booked night opens its booking, even one already past
                      aria-disabled={(dv.disabled && !night?.opens) || undefined}
                      aria-current={dv.isToday ? 'date' : undefined}
                      onClick={() => (!dv.disabled || night?.opens) && onPick(d)}
                      onMouseEnter={() => onHover(d)}
                      onFocus={() => setFocus(d)}
                      onKeyDown={(e) => onKey(e, d)}
                      onPointerDown={(e) => drag?.down(e, d)}
                      onPointerEnter={() => drag?.over(d)}
                      onPointerUp={(e) => drag?.up(e, d)}
                      style={!edge && !band ? heatStyle(dv.heat) : undefined}
                      {...part(
                        'calendar',
                        'day',
                        parts,
                        cn(
                          'relative mx-auto flex w-full flex-col items-center justify-center rounded-full text-sm tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                          mini ? 'aspect-square max-w-8 text-xs' : 'aspect-square max-w-[var(--ds-cell,2.75rem)]',
                          host && !mini && 'aspect-auto h-16 max-w-none rounded-xl border border-border/60 items-start justify-between p-1.5 text-xs',
                          edge && !host && 'bg-[var(--sel,var(--foreground))] font-semibold text-[var(--sel-fg,var(--background))]',
                          edge && host && 'border-[var(--sel,var(--foreground))] bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]',
                          !edge && !dv.disabled && !host && 'hover:ring-1 hover:ring-foreground',
                          !edge && host && dv.selected === 'middle' && 'border-foreground/40 bg-muted',
                          dv.disabled && !host && (dv.past ? 'cursor-default text-muted-foreground/45' : 'cursor-not-allowed text-muted-foreground/45 line-through decoration-muted-foreground/45'),
                          // past nights: dimmed numbers, no tile (filled tiles meeting at rounded corners leave star-shaped gaps)
                          dv.disabled && host && 'cursor-default border-transparent text-muted-foreground/50',
                          dv.checkoutOnly && !edge && 'text-muted-foreground',
                          dv.isToday && !edge && 'font-semibold underline decoration-2 underline-offset-4',
                          host && dv.hold === 'NIGHT' && !edge && !night && 'bg-primary-soft text-foreground',
                          host && dv.hold === 'BLOCKED' && !edge && 'bg-[repeating-linear-gradient(135deg,transparent_0_6px,var(--color-border)_6px_7px)] text-muted-foreground',
                        ),
                        dv.disabled ? 'disabled' : edge ? 'selected' : dv.selected === 'middle' ? 'in-range' : dv.hold ? dv.hold.toLowerCase() : undefined,
                      )}
                    >
                      <span>{dayDate(d).getUTCDate()}</span>
                      {night && !mini ? (
                        // the run's bar: rounded at its first and last night, the guest on its first night in each week
                        <span
                          {...part(
                            'calendar',
                            'booking',
                            parts,
                            cn('absolute bottom-1.5 flex h-6 items-center bg-primary text-[11px] font-medium text-primary-foreground', night.first ? 'start-1.5 rounded-s-full' : '-start-px', night.last ? 'end-1.5 rounded-e-full' : '-end-px'),
                          )}
                        >
                          {night.first || c === 0 || d === month ? (
                            <span className="absolute inset-y-0 start-0 z-10 flex min-w-0 items-center gap-1.5 ps-1 pe-2" style={{ width: `calc(${Math.min(night.left, 7 - c) * 100}% - 0.5rem)` }}>
                              {night.image ? <img src={imageUrl(night.image, 64)} alt="" className="size-4.5 shrink-0 rounded-full object-cover" /> : null}
                              <span className="truncate">{night.label}</span>
                            </span>
                          ) : null}
                        </span>
                      ) : host && !mini ? (
                        <span className={cn('w-full truncate text-start text-[11px]', dv.custom ? 'font-semibold text-primary' : 'text-muted-foreground', edge && 'text-[var(--sel-fg,var(--background))]')}>
                          {dv.hold === 'NIGHT' ? t('el.calendar.booked') : dv.hold === 'BLOCKED' ? t('el.calendar.blocked') : dv.price !== undefined && !dv.disabled ? shortMoney(dv.price) : ''}
                        </span>
                      ) : prices && !mini && dv.price !== undefined && !dv.disabled ? (
                        <span {...part('calendar', 'price', parts, cn('text-[9px] leading-none', edge ? 'text-[var(--sel-fg,var(--background))] opacity-80' : 'text-muted-foreground'))}>{shortMoney(dv.price)}</span>
                      ) : null}
                      {dv.count && !host ? <Dots n={dv.count} on={edge} parts={parts} /> : null}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Up to three dots under a day for its rows (a fourth row and more make the last dot a plus). */
function Dots({ n, on, parts }: { n: number; on: boolean; parts?: Record<string, string> }) {
  return (
    <span aria-hidden {...part('calendar', 'dot', parts, 'pointer-events-none absolute bottom-1 start-1/2 flex -translate-x-1/2 gap-0.5 rtl:translate-x-1/2')}>
      {Array.from({ length: Math.min(3, n) }, (_, i) => (
        <span key={i} className={cn('size-1 rounded-full', on ? 'bg-[var(--sel-fg,var(--background))]' : 'bg-primary', i === 2 && n > 3 && 'w-2')} />
      ))}
    </span>
  );
}

interface DragHandlers {
  down(e: React.PointerEvent, d: Day): void;
  over(d: Day): void;
  up(e: React.PointerEvent, d: Day): void;
}

export function ElCalendar({
  form,
  mode = 'picker',
  name,
  from: fromName,
  to: toName,
  listing,
  months: monthsRaw,
  prices = false,
  presets = false,
  min,
  block,
  open,
  price,
  bookingPage,
  variant,
  place,
  source,
  date: dateField,
  heat,
  weeks = false,
  studio,
  parts,
  className,
}: Omit<ElBase, 'variant'> &
  ElForm & {
    mode?: Mode;
    name?: string;
    from?: string;
    to?: string;
    listing?: unknown;
    months?: number;
    prices?: boolean;
    presets?: boolean;
    min?: unknown;
    block?: RunRef;
    open?: RunRef;
    price?: RunRef;
    bookingPage?: string;
    /** the look; `inline` / `popover` are the old names of `place` */
    variant?: CalendarLook | 'inline' | 'popover';
    place?: 'inline' | 'popover';
    /** rows that fall on days (a dot per row, counts in the agenda) */
    source?: ViewQuery;
    /** each source row's date field (default the table's date field) */
    date?: string;
    /** shade days by how many rows they hold, or by price */
    heat?: 'count' | 'price';
    weeks?: boolean;
  }) {
  const look: CalendarLook = variant === 'inline' || variant === 'popover' || !variant ? 'grid' : variant;
  const where = place ?? (variant === 'popover' ? 'popover' : 'inline');
  const host = mode === 'host';
  // a popover (or, on a phone, a sheet) draws the months outside the page, so its trigger is the calendar's own element
  const popover = where === 'popover' && !host;
  const router = useRouter();
  const mobile = useIsMobile();
  const listingId = listing && typeof listing === 'object' ? String((listing as ViewRow).id ?? '') : listing ? String(listing) : undefined;
  const months = Math.max(1, Math.min(host ? 12 : 2, monthsRaw ?? (host ? 3 : mode === 'range' ? 2 : 1)));
  // how many months are on screen: the year shows twelve, a strip or an agenda one at a time
  const shown = look === 'year' ? 12 : look === 'strip' || look === 'agenda' ? 1 : mobile && !host ? 1 : look === 'split' ? Math.max(months, mode === 'picker' ? 1 : 2) : months;
  // the dates live in the form (picker / range in a form) or here (a read-only availability calendar, the host's selection)
  const [local, setLocal] = React.useState<{ a?: Day; b?: Day }>({});
  const get = (n?: string) => (n && form ? toDay(form.values[n]) : undefined);
  const a = host || !form ? local.a : get(mode === 'picker' ? name : fromName);
  const b = host || !form ? local.b : mode === 'range' ? get(toName) : undefined;
  const set = (na?: Day, nb?: Day) => {
    if (host || !form) return setLocal({ a: na, b: nb });
    if (mode === 'picker') form.set(name!, na);
    else {
      form.set(fromName!, na);
      form.set(toName!, nb);
    }
  };
  const anchor = (d: Day) => (look === 'year' ? `${d.slice(0, 4)}-01-01` : monthStart(d));
  const [view, setView] = React.useState<Day>(() => anchor(a ?? localToday()));
  const [focus, setFocus] = React.useState<Day>(() => a ?? localToday());
  const [hover, setHover] = React.useState<Day | null>(null);
  const days = useDays(listingId, view, Math.min(shown, 12), host);
  const today = days.data?.today ?? localToday();
  // the rows that fall on the days on screen
  const end = addMonths(view, shown);
  const rowsOn = useViewList(source ? { ...source, limit: 500, range: { from: view, days: daysBetween(view, end), ...(dateField ? { by: dateField } : {}) } } : null);
  const counts = React.useMemo(() => {
    const m = new Map<Day, number>();
    if (!source) return m;
    const field = dateField ?? (rowsOn.rows[0] ? Object.keys(rowsOn.rows[0]).find((k) => /(date|on|at)$/i.test(k) && toDay(rowsOn.rows[0][k])) : undefined);
    for (const r of rowsOn.rows) {
      const d = field ? toDay(r[field]) : undefined;
      if (d) m.set(d, (m.get(d) ?? 0) + 1);
    }
    return m;
  }, [rowsOn.rows, source, dateField]);
  const heatOf = React.useMemo(() => {
    if (heat === 'count') {
      const max = Math.max(0, ...counts.values());
      return (d: Day) => (max && counts.get(d) ? 0.15 + (0.85 * counts.get(d)!) / max : undefined);
    }
    if (heat === 'price') {
      const ps = [...days.byDay.values()].map((x) => x.priceCents).filter((x): x is number => typeof x === 'number');
      const lo = Math.min(...ps);
      const hi = Math.max(...ps);
      return (d: Day) => {
        const p = days.byDay.get(d)?.priceCents;
        return p === undefined || !ps.length ? undefined : hi === lo ? 0.3 : (p - lo) / (hi - lo);
      };
    }
    return () => undefined;
  }, [heat, counts, days.byDay]);
  // the owner's calendar: each booked night knows its booking's run (and the page that opens it)
  const runs = React.useMemo(() => new Map<string, StayBooking>((days.data?.bookings ?? []).map((r) => [r.id, r])), [days.data]);
  const runOf = (d: Day) => {
    const id = days.byDay.get(d)?.booking;
    return id ? runs.get(id) : undefined;
  };
  const bookedNight = (d: Day): BookedNight | undefined => {
    const r = runOf(d);
    return r ? { label: r.label ?? t('el.calendar.booked'), image: r.image, first: d === r.from, last: d === addDays(r.to, -1), left: daysBetween(d, r.to), opens: !!bookingPage } : undefined;
  };
  const bookingHref = (id: string) => {
    const param = bookingPage ? SPEC.pages[bookingPage]?.path.match(/\[([^\]]+)\]/)?.[1] : undefined;
    return bookingPage && param ? pathFor(bookingPage, { [param]: id }) : undefined;
  };
  const earliest = toDay(min) ?? today;
  const minNights = days.data?.minNights ?? 1;
  const maxNights = days.data?.maxNights ?? undefined;
  const nightFree = (d: Day) => {
    const x = days.byDay.get(d);
    return x ? x.available : true;
  };
  // with a check-in chosen, the stay can't run past the first night that isn't free
  const firstBlockedAfter = React.useMemo(() => {
    if (mode !== 'range' || !a || b) return undefined;
    for (let i = 0; i < 400; i++) {
      const d = addDays(a, i);
      if (days.byDay.size && !days.byDay.has(d) && d > (days.data?.to ?? d)) return undefined;
      if (!nightFree(d)) return d;
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, a, b, days.byDay]);
  const plain = (d: Day): DayView => {
    const info = days.byDay.get(d);
    const isToday = d === today;
    const base: DayView = { date: d, disabled: false, selected: null, preview: false, price: info?.priceCents, custom: info?.custom, hold: info?.hold ?? null, isToday, checkoutOnly: false };
    if (host) {
      const lo = a && b ? (a < b ? a : b) : a;
      const hi = a && b ? (a < b ? b : a) : a;
      if (lo && hi && d >= lo && d <= hi) base.selected = d === lo ? 'start' : d === hi ? 'end' : 'middle';
      if (lo && hi && lo === hi && d === lo) base.selected = 'single';
      base.disabled = d < today;
      return base;
    }
    if (d < earliest) return { ...base, disabled: true, past: true, reason: t('el.calendar.past') };
    if (mode === 'picker') {
      if (info && !info.available) return { ...base, disabled: true, reason: t('el.calendar.unavailable') };
      return { ...base, selected: a === d ? 'single' : null };
    }
    // range
    if (a && !b) {
      if (d === a) return { ...base, selected: 'start' };
      if (d > a) {
        const nights = daysBetween(a, d);
        if (firstBlockedAfter && d > firstBlockedAfter) return { ...base, disabled: true, reason: t('el.calendar.unavailable') };
        if (nights < minNights) return { ...base, disabled: true, reason: tn('el.calendar.minNights', minNights) };
        if (maxNights && nights > maxNights) return { ...base, disabled: true, reason: tn('el.calendar.maxNights', maxNights) };
        const preview = !!hover && d <= hover;
        return { ...base, preview, checkoutOnly: !!firstBlockedAfter && d === firstBlockedAfter, reason: firstBlockedAfter && d === firstBlockedAfter ? t('el.calendar.checkoutOnly') : undefined };
      }
    }
    if (a && b) {
      if (d === a) return { ...base, selected: 'start' };
      if (d === b) return { ...base, selected: 'end' };
      if (d > a && d < b) return { ...base, selected: 'middle' };
    }
    if (info && !info.available) {
      // a night you can't start on may still be a check-out day
      return { ...base, disabled: true, reason: t('el.calendar.unavailable') };
    }
    return base;
  };
  const dayView = (d: Day): DayView => ({ ...plain(d), count: counts.get(d), heat: heatOf(d) });
  const pick = (d: Day) => {
    if (host) {
      const run = bookingPage ? runOf(d) : undefined;
      const href = run ? bookingHref(run.id) : undefined;
      if (href) return router.push(href);
      if (!a || (a && b)) return set(d, undefined);
      return set(a, d);
    }
    if (mode === 'picker') return set(d);
    if (!a || b || d <= a) return set(d, undefined);
    set(a, d);
  };
  // this calendar's own days (a page may hold another calendar showing the same days)
  const rootRef = React.useRef<HTMLDivElement>(null);
  // a range dragged across the days: pressed on its first, let go on its last
  const dragFrom = React.useRef<Day | null>(null);
  const stayOk = (lo: Day, hi: Day) => {
    const n = daysBetween(lo, hi);
    if (n < minNights || (maxNights && n > maxNights) || lo < earliest) return false;
    for (let d = lo; d < hi; d = addDays(d, 1)) if (!nightFree(d)) return false;
    return true;
  };
  const drag: DragHandlers | undefined =
    mode === 'picker'
      ? undefined
      : {
          down: (e, d) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            dragFrom.current = d;
          },
          over: (d) => {
            if (dragFrom.current && d !== dragFrom.current) setHover(d);
          },
          up: (e, d) => {
            const from = dragFrom.current;
            dragFrom.current = null;
            if (!from || from === d) return;
            e.preventDefault();
            const lo = from < d ? from : d;
            const hi = from < d ? d : from;
            if (host || stayOk(lo, hi)) set(lo, hi);
            else set(lo, undefined);
          },
        };
  React.useEffect(() => {
    const clear = () => (dragFrom.current = null);
    window.addEventListener('pointerup', clear);
    return () => window.removeEventListener('pointerup', clear);
  }, []);
  const move = (d: Day) => {
    setFocus(d);
    if (d < view) setView(look === 'year' ? addMonths(view, -12) : monthStart(d));
    else if (d >= addMonths(view, shown)) setView(look === 'year' ? addMonths(view, 12) : addMonths(monthStart(d), -(shown - 1)));
    requestAnimationFrame(() => rootRef.current?.querySelector<HTMLButtonElement>(`[data-el="calendar"][data-day="${d}"]`)?.focus());
  };
  const onKey = (e: React.KeyboardEvent, d: Day) => {
    const rtl = document.dir === 'rtl';
    const k = e.key;
    // the agenda is a list: up and down are the day before and after; a strip is a row: left and right are
    const linear = look === 'agenda';
    let next: Day | undefined;
    if (k === 'ArrowRight') next = addDays(d, rtl ? -1 : 1);
    else if (k === 'ArrowLeft') next = addDays(d, rtl ? 1 : -1);
    else if (k === 'ArrowDown') next = addDays(d, linear ? 1 : 7);
    else if (k === 'ArrowUp') next = addDays(d, linear ? -1 : -7);
    else if (k === 'PageDown') next = shiftMonths(d, 1);
    else if (k === 'PageUp') next = shiftMonths(d, -1);
    else if (k === 'Home') next = addDays(d, -((dayDate(d).getUTCDay() - weekStart() + 7) % 7));
    else if (k === 'End') next = addDays(d, 6 - ((dayDate(d).getUTCDay() - weekStart() + 7) % 7));
    if (next) {
      e.preventDefault();
      move(next);
    }
  };
  const nights = a && b ? daysBetween(a, b) : 0;
  const canPrev = host ? view > monthStart(today) : view > (look === 'year' ? `${earliest.slice(0, 4)}-01-01` : monthStart(earliest));
  const step = look === 'year' ? 12 : 1;
  const goToday = () => {
    setView(anchor(today));
    setFocus(today);
  };
  // the first day from today that can be picked (or start a stay of the minimum length)
  const firstFree = (): Day | undefined => {
    for (let i = 0; i < 366; i++) {
      const d = addDays(earliest, i);
      if (days.byDay.size && d > (days.data?.to ?? d)) return undefined;
      const v = plain(d);
      if (!v.disabled && nightFree(d)) return d;
    }
    return undefined;
  };
  const jumpFree = () => {
    const d = firstFree();
    if (!d) return setView(addMonths(view, step));
    setView(anchor(d));
    setFocus(d);
    requestAnimationFrame(() => rootRef.current?.querySelector<HTMLButtonElement>(`[data-el="calendar"][data-day="${d}"]`)?.focus());
  };
  const zone = (SPEC as { app?: { timezone?: string } }).app?.timezone;
  const viewerZone = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
  const zoneNote = zone && viewerZone && zone !== viewerZone && zone !== 'UTC' ? zone.replace(/_/g, ' ') : undefined;

  // presets: the next weekend (Friday → Sunday), a week from next Monday, a month from the first of next month
  const presetList = React.useMemo(() => {
    const tday = dayDate(today).getUTCDay();
    const fri = addDays(today, (5 - tday + 7) % 7 || 7);
    const mon = addDays(today, (1 - tday + 7) % 7 || 7);
    const first = addMonths(monthStart(today), 1);
    return [
      { label: t('el.calendar.weekend'), a: fri, b: addDays(fri, 2) },
      { label: t('el.calendar.week'), a: mon, b: addDays(mon, 7) },
      { label: t('el.calendar.month'), a: first, b: addDays(first, 28) },
    ];
  }, [today]);
  const presetOk = (p: { a: Day; b: Day }) => {
    for (let d = p.a; d < p.b; d = addDays(d, 1)) if (!nightFree(d)) return false;
    return daysBetween(p.a, p.b) >= minNights && (!maxNights || daysBetween(p.a, p.b) <= maxNights);
  };

  const qc = useQueryClient();
  const runBlock = useRun(block?.spec ?? null);
  const runOpen = useRun(open?.spec ?? null);
  const runPrice = useRun(price?.spec ?? null);
  const [priceText, setPriceText] = React.useState('');
  const act = async (which: 'block' | 'open' | 'price') => {
    if (!a) return;
    const lo = b && b < a ? b : a;
    const hi = b && b > a ? b : a;
    const input: Record<string, unknown> = { from: lo, to: addDays(hi, 1) };
    try {
      if (which === 'price') {
        const cents = Math.round(Number(priceText.replace(/[^\d.]/g, '')) * MINOR);
        if (!Number.isFinite(cents) || cents <= 0) return toast.error(t('el.calendar.priceInvalid'));
        input.price = cents;
        await runPrice.run(price!.record, input);
      } else if (which === 'block') await runBlock.run(block!.record, input);
      else await runOpen.run(open!.record, input);
      await qc.invalidateQueries({ queryKey: ['stay-days'] });
      toast.success(which === 'block' ? t('el.calendar.didBlock') : which === 'open' ? t('el.calendar.didOpen') : t('el.calendar.didPrice'));
      set(undefined, undefined);
      setPriceText('');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const iconBtn = 'pointer-events-auto inline-flex size-8 items-center justify-center rounded-full text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30';
  const prevBtn = (
    <button type="button" disabled={!canPrev} onClick={() => setView(addMonths(view, -step))} aria-label={look === 'year' ? t('el.calendar.previousYear') : t('el.calendar.previous')} className={iconBtn}>
      <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
    </button>
  );
  const nextBtn = (
    <button type="button" onClick={() => setView(addMonths(view, step))} aria-label={look === 'year' ? t('el.calendar.nextYear') : t('el.calendar.next')} className={iconBtn}>
      <ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" />
    </button>
  );
  const chipBtn = 'inline-flex items-center gap-1.5 rounded-full ds-shape border border-border px-3 py-1.5 text-xs font-medium text-foreground outline-none transition-colors hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';
  const todayBtn = (
    <button type="button" onClick={goToday} {...part('calendar', 'today', parts, chipBtn)}>
      {t('el.calendar.today')}
    </button>
  );
  const freeBtn =
    listingId && !host ? (
      <button type="button" onClick={jumpFree} {...part('calendar', 'today', parts, chipBtn)}>
        <SparklesIcon aria-hidden className="size-3.5" />
        {t('el.calendar.nextFree')}
      </button>
    ) : null;
  const zoneTag = zoneNote ? (
    <span {...part('calendar', 'timezone', parts, 'inline-flex items-center gap-1.5 text-xs text-muted-foreground')}>
      <GlobeIcon aria-hidden className="size-3.5" />
      {t('el.calendar.timezone', { zone: zoneNote })}
    </span>
  ) : null;
  const titleOf = (m: Day, opts: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' }) => dayDate(m).toLocaleDateString(locale(), { ...opts, timeZone: 'UTC' });

  // a stay counts nights from a check-in; any other range (a leave, a report period) counts days from a start
  const stay = !!listing;
  const summary =
    mode === 'range' ? (
      <div aria-live="polite" className="min-w-0">
        <p className="text-base font-semibold text-foreground">
          {nights ? (stay ? tn('el.calendar.nights', nights) : tn('el.calendar.days', nights + 1)) : a ? t(stay ? 'el.calendar.pickCheckout' : 'el.calendar.pickEnd') : t(stay ? 'el.calendar.pickCheckin' : 'el.calendar.pickStart')}
        </p>
        <p className="text-sm text-muted-foreground">
          {a && b ? `${formatDay(a, { month: 'short', day: 'numeric', year: 'numeric' })} – ${formatDay(b, { month: 'short', day: 'numeric', year: 'numeric' })}` : minNights > 1 ? tn('el.calendar.minNights', minNights) : t(stay ? 'el.calendar.addDates' : 'el.calendar.addRange')}
        </p>
      </div>
    ) : mode === 'picker' && look === 'split' ? (
      <div aria-live="polite" className="min-w-0">
        <p className="text-base font-semibold text-foreground">{a ? formatDay(a, { weekday: 'long', day: 'numeric', month: 'long' }) : t('el.calendar.pickDate')}</p>
        {a ? <p className="text-sm text-muted-foreground">{dayDate(a).getUTCFullYear()}</p> : null}
      </div>
    ) : null;
  const presetRow =
    presets && mode === 'range' ? (
      <div {...part('calendar', 'presets', parts, cn('flex gap-2', look === 'split' ? 'flex-col items-stretch' : 'flex-wrap'))}>
        {presetList.map((p) => (
          <button
            key={p.label}
            type="button"
            disabled={!presetOk(p)}
            onClick={() => {
              set(p.a, p.b);
              setView(anchor(p.a));
            }}
            className={cn('rounded-full ds-shape border border-border px-3.5 py-1.5 text-sm text-foreground outline-none transition-colors hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40', look === 'split' && 'text-start')}
          >
            {p.label}
          </button>
        ))}
      </div>
    ) : null;
  const legend =
    (listingId && !host) || heat || source ? (
      <span {...part('calendar', 'legend', parts, 'inline-flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground')}>
        {listingId && !host ? (
          <span className="inline-flex items-center gap-2">
            <span aria-hidden className="line-through decoration-2">
              {dayDate(today).getUTCDate()}
            </span>
            {t('el.calendar.legend')}
          </span>
        ) : null}
        {source ? (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-1.5 rounded-full bg-primary" />
            {t('el.calendar.legendEvents')}
          </span>
        ) : null}
        {heat ? (
          <span {...part('calendar', 'heat', parts, 'inline-flex items-center gap-1.5')}>
            {heat === 'price' ? t('el.calendar.cheaper') : t('el.calendar.quieter')}
            <span aria-hidden className="flex">
              {[0, 0.33, 0.66, 1].map((h) => (
                <span key={h} className="size-3 first:rounded-s-full last:rounded-e-full" style={heatStyle(h)} />
              ))}
            </span>
            {heat === 'price' ? t('el.calendar.dearer') : t('el.calendar.busier')}
          </span>
        ) : null}
      </span>
    ) : null;
  const clearBtn = a ? (
    <button type="button" onClick={() => set(undefined, undefined)} className="text-sm font-semibold text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {t('el.calendar.clear')}
    </button>
  ) : null;
  const monthOf = (m: Day, extra?: { mini?: boolean; showTitle?: boolean }) => (
    <Month
      key={m}
      month={m}
      view={dayView}
      focus={focus}
      setFocus={setFocus}
      onPick={pick}
      onHover={setHover}
      onKey={onKey}
      prices={(prices || host) && !extra?.mini}
      host={host}
      booking={host ? bookedNight : undefined}
      parts={parts}
      showTitle={extra?.showTitle ?? true}
      mini={extra?.mini}
      weeks={weeks && !extra?.mini}
      drag={drag}
    />
  );

  // the strip opens on the chosen day (or today), scrolled within itself, never moving the page
  const stripRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const box = stripRef.current;
    const chip = box?.querySelector<HTMLElement>(`[data-day="${focus}"]`);
    if (!box || !chip) return;
    box.scrollLeft = chip.offsetLeft - box.clientWidth / 2 + chip.clientWidth / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, look]);

  /* ---- the five looks ---- */
  let body: React.ReactNode;
  if (look === 'strip') {
    // the month as one scrolling row of day chips
    const list = cells(view).filter((d): d is Day => !!d);
    body = (
      <div {...part('calendar', 'strip', parts, 'min-w-0')}>
        <div className="mb-3 flex items-center gap-2">
          <h3 {...part('calendar', 'header', parts, 'me-auto text-lg font-semibold text-foreground ds-display')}>{titleOf(view)}</h3>
          {todayBtn}
          {prevBtn}
          {nextBtn}
        </div>
        <div role="grid" aria-label={titleOf(view)} ref={stripRef} className="relative -mx-1 overflow-x-auto scroll-smooth px-1 pb-2 [scrollbar-width:thin] motion-reduce:scroll-auto">
          <div role="row" className="flex gap-2">
            {list.map((d) => {
              const dv = dayView(d);
              const edge = dv.selected === 'start' || dv.selected === 'end' || dv.selected === 'single';
              const band = dv.selected === 'middle' || (dv.preview && !dv.selected);
              const wd = dayDate(d).toLocaleDateString(locale(), { weekday: 'short', timeZone: 'UTC' });
              const label = [formatDay(d, { weekday: 'long', month: 'long', day: 'numeric' }), dv.reason, dv.count ? tn('el.calendar.events', dv.count) : ''].filter(Boolean).join(', ');
              const wkStart = (dayDate(d).getUTCDay() - weekStart() + 7) % 7 === 0;
              return (
                <div role="gridcell" key={d} aria-selected={edge || dv.selected === 'middle'} className={cn('shrink-0', wkStart && d !== list[0] && 'ms-3 border-s border-border ps-3')}>
                  <button
                    type="button"
                    data-day={d}
                    tabIndex={d === focus ? 0 : -1}
                    aria-label={label}
                    aria-disabled={dv.disabled || undefined}
                    aria-current={dv.isToday ? 'date' : undefined}
                    onClick={() => !dv.disabled && pick(d)}
                    onMouseEnter={() => setHover(d)}
                    onFocus={() => setFocus(d)}
                    onKeyDown={(e) => onKey(e, d)}
                    onPointerDown={(e) => drag?.down(e, d)}
                    onPointerEnter={() => drag?.over(d)}
                    onPointerUp={(e) => drag?.up(e, d)}
                    style={!edge && !band ? heatStyle(dv.heat) : undefined}
                    {...part(
                      'calendar',
                      'chip',
                      parts,
                      cn(
                        'relative flex w-16 flex-col items-center gap-1 rounded-2xl border border-border px-2 py-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                        edge ? 'border-[var(--sel,var(--foreground))] bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : band ? 'border-transparent bg-muted' : 'bg-card hover:border-foreground/50',
                        dv.disabled && 'cursor-not-allowed opacity-40',
                      ),
                      edge ? 'selected' : dv.disabled ? 'disabled' : undefined,
                    )}
                  >
                    <span className={cn('text-[11px] font-medium ds-label', edge ? 'opacity-80' : 'text-muted-foreground')}>{wd}</span>
                    <span className={cn('text-2xl font-semibold leading-none tabular-nums ds-display', dv.isToday && !edge && 'underline decoration-2 underline-offset-4')}>{dayDate(d).getUTCDate()}</span>
                    <span className={cn('min-h-3.5 text-[10px] tabular-nums', edge ? 'opacity-80' : 'text-muted-foreground')}>
                      {prices && dv.price !== undefined && !dv.disabled ? shortMoney(dv.price) : dv.count ? tn('el.calendar.events', dv.count) : ''}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  } else if (look === 'agenda') {
    // one row a day: what it holds, and why it can't be picked (from the first day that can be, in this month)
    const all = cells(view).filter((d): d is Day => !!d);
    const list = host ? all : all.filter((d) => d >= earliest).length ? all.filter((d) => d >= earliest) : all;
    body = (
      <div {...part('calendar', 'agenda', parts, 'min-w-0')}>
        <div className="mb-2 flex items-center gap-2">
          <h3 {...part('calendar', 'header', parts, 'me-auto text-base font-semibold text-foreground')}>{titleOf(view)}</h3>
          {todayBtn}
          {prevBtn}
          {nextBtn}
        </div>
        <ul role="listbox" aria-label={titleOf(view)} aria-multiselectable={mode !== 'picker' || undefined} className="max-h-[28rem] divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {list.map((d) => {
            const dv = dayView(d);
            const edge = dv.selected === 'start' || dv.selected === 'end' || dv.selected === 'single';
            const inRun = edge || dv.selected === 'middle';
            const night = host && dv.hold === 'NIGHT' ? bookedNight(d) : undefined;
            const what = night
              ? t('el.calendar.bookedBy', { name: night.label })
              : dv.hold === 'BLOCKED'
                ? t('el.calendar.blocked')
                : dv.reason ?? (dv.count ? tn('el.calendar.events', dv.count) : dv.price !== undefined && (prices || host) ? money(dv.price) : t('el.calendar.free'));
            return (
              <li key={d} role="option" aria-selected={inRun} aria-disabled={(dv.disabled && !night?.opens) || undefined}>
                <button
                  type="button"
                  data-day={d}
                  tabIndex={d === focus ? 0 : -1}
                  aria-label={[formatDay(d, { weekday: 'long', month: 'long', day: 'numeric' }), what].join(', ')}
                  aria-current={dv.isToday ? 'date' : undefined}
                  onClick={() => (!dv.disabled || night?.opens) && pick(d)}
                  onFocus={() => setFocus(d)}
                  onKeyDown={(e) => onKey(e, d)}
                  style={!inRun ? heatStyle(dv.heat) : undefined}
                  {...part(
                    'calendar',
                    'row',
                    parts,
                    cn(
                      'flex w-full min-h-[var(--ds-row,3rem)] items-center gap-4 px-4 py-2 text-start outline-none transition-colors focus-visible:bg-muted',
                      edge ? 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : dv.selected === 'middle' ? 'bg-muted' : 'hover:bg-muted/60',
                      dv.disabled && !night?.opens && 'cursor-not-allowed opacity-50',
                    ),
                    edge ? 'selected' : dv.disabled ? 'disabled' : undefined,
                  )}
                >
                  <span className="w-12 shrink-0 text-center">
                    <span className={cn('block text-[11px] font-medium ds-label', edge ? 'opacity-80' : 'text-muted-foreground')}>{dayDate(d).toLocaleDateString(locale(), { weekday: 'short', timeZone: 'UTC' })}</span>
                    <span className={cn('block text-xl font-semibold leading-tight tabular-nums ds-display', dv.isToday && !edge && 'text-primary')}>{dayDate(d).getUTCDate()}</span>
                  </span>
                  <span className={cn('min-w-0 flex-1 truncate text-sm', dv.disabled && !edge ? 'line-through' : '')}>{what}</span>
                  {dv.count && !host ? <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums', edge ? 'ring-1 ring-current' : 'bg-primary-soft text-primary')}>{dv.count}</span> : null}
                  {dv.isToday ? <span className={cn('text-[11px] font-semibold ds-label', edge ? '' : 'text-primary')}>{t('el.calendar.today')}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  } else if (look === 'year') {
    body = (
      <div {...part('calendar', 'year', parts, 'min-w-0')}>
        <div className="mb-4 flex items-center gap-2">
          <h3 {...part('calendar', 'header', parts, 'me-auto text-xl font-semibold tabular-nums text-foreground ds-display')}>{view.slice(0, 4)}</h3>
          {todayBtn}
          {prevBtn}
          {nextBtn}
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 @lg:grid-cols-3 @3xl:grid-cols-4">{Array.from({ length: 12 }, (_, i) => monthOf(addMonths(view, i), { mini: true }))}</div>
      </div>
    );
  } else {
    // grid and split share the months; split puts what matters in a panel beside them
    const monthsGrid = (
      <div className="relative">
        {host || look === 'split' ? null : (
          <div {...part('calendar', 'nav', parts, 'pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between')}>
            {prevBtn}
            {nextBtn}
          </div>
        )}
        <div className={cn('grid gap-8', !host && shown === 2 && '@xl:grid-cols-2', host && 'gap-10')}>{Array.from({ length: shown }, (_, i) => monthOf(addMonths(view, i)))}</div>
      </div>
    );
    body =
      look === 'split' ? (
        <div className="grid gap-6 @2xl:grid-cols-[minmax(13rem,16rem)_1fr]">
          <aside {...part('calendar', 'side', parts, 'flex min-w-0 flex-col gap-4 rounded-2xl bg-muted/60 p-5')}>
            {summary ?? <p className="text-base font-semibold text-foreground">{titleOf(view)}</p>}
            <div {...part('calendar', 'nav', parts, 'flex items-center gap-1')}>
              {prevBtn}
              <span className="flex-1 text-center text-sm font-medium text-foreground">{shown > 1 ? `${titleOf(view, { month: 'short' })} – ${titleOf(addMonths(view, shown - 1), { month: 'short', year: 'numeric' })}` : titleOf(view)}</span>
              {nextBtn}
            </div>
            <div className="flex flex-wrap gap-2">
              {todayBtn}
              {freeBtn}
            </div>
            {presetRow}
            {legend}
            {zoneTag}
            <div className="mt-auto">{clearBtn}</div>
          </aside>
          {monthsGrid}
        </div>
      ) : (
        <>
          {summary}
          {presetRow}
          {monthsGrid}
        </>
      );
  }

  const root = (
    <div ref={rootRef} {...part('calendar', 'root', parts, cn('@container grid gap-5', host && 'gap-8'), days.loading || rowsOn.loading ? 'loading' : undefined)} data-variant={look} data-studio={popover ? undefined : studio} aria-busy={days.loading || rowsOn.loading || undefined}>
      {look === 'strip' || look === 'agenda' || look === 'year' ? (
        <>
          {summary}
          {presetRow}
        </>
      ) : null}
      {body}
      {host ? (
        look === 'grid' ? (
          <div className="flex justify-center gap-3">
            {canPrev ? (
              <button type="button" onClick={() => setView(addMonths(view, -shown))} className="rounded-full ds-shape border border-border px-4 py-2 text-sm text-foreground hover:border-foreground">
                {t('el.calendar.earlier')}
              </button>
            ) : null}
            <button type="button" onClick={() => setView(addMonths(view, shown))} className="rounded-full ds-shape border border-border px-4 py-2 text-sm text-foreground hover:border-foreground">
              {t('el.calendar.later')}
            </button>
          </div>
        ) : null
      ) : look === 'split' ? null : (
        <div {...part('calendar', 'footer', parts, 'flex flex-wrap items-center justify-between gap-3')}>
          <span className="flex flex-wrap items-center gap-3">
            {legend ?? <span />}
            {zoneTag}
            {look === 'grid' ? freeBtn : null}
          </span>
          {clearBtn}
        </div>
      )}
      {host && a ? (
        <div
          role="toolbar"
          aria-label={t('el.calendar.actions')}
          {...part('calendar', 'actions', parts, 'sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-lg')}
        >
          <p className="me-auto text-sm font-medium text-foreground">
            {b ? `${formatDay(a < b ? a : b)} – ${formatDay(a < b ? b : a)}` : formatDay(a)} · {tn('el.calendar.nightsSelected', b ? Math.abs(daysBetween(a, b)) + 1 : 1)}
          </p>
          {block ? (
            <button type="button" onClick={() => void act('block')} className="inline-flex items-center gap-2 rounded-full ds-shape border border-border px-4 py-2 text-sm font-medium text-foreground hover:border-foreground">
              <LockIcon aria-hidden className="size-4" />
              {t('el.calendar.block')}
            </button>
          ) : null}
          {open ? (
            <button type="button" onClick={() => void act('open')} className="inline-flex items-center gap-2 rounded-full ds-shape border border-border px-4 py-2 text-sm font-medium text-foreground hover:border-foreground">
              <LockOpenIcon aria-hidden className="size-4" />
              {t('el.calendar.open')}
            </button>
          ) : null}
          {price ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act('price');
              }}
              className="flex items-center gap-2"
            >
              <label className="sr-only" htmlFor="el-calendar-price">
                {t('el.calendar.priceLabel')}
              </label>
              <input
                id="el-calendar-price"
                inputMode="decimal"
                value={priceText}
                onChange={(e) => setPriceText(e.target.value)}
                placeholder={t('el.calendar.pricePlaceholder')}
                className="h-10 w-28 rounded-full ds-shape border border-border bg-background px-4 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button type="submit" className="inline-flex items-center gap-2 rounded-full ds-shape bg-[var(--sel,var(--foreground))] px-4 py-2 text-sm font-medium text-[var(--sel-fg,var(--background))]">
                <TagIcon aria-hidden className="size-4" />
                {t('el.calendar.setPrice')}
              </button>
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  if (popover) {
    const label =
      mode === 'range'
        ? a && b
          ? `${formatDay(a)} – ${formatDay(b)}`
          : a
            ? `${formatDay(a)} – ${t(stay ? 'el.calendar.checkout' : 'el.calendar.end')}`
            : t(listing ? 'el.calendar.addDates' : 'el.calendar.addRange')
        : a
          ? formatDay(a, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
          : t('el.calendar.pickDate');
    const trigger = (
      <span className={cn('flex w-full items-center gap-3 text-start', className)}>
        <CalendarDaysIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className={cn('truncate text-sm', a ? 'text-foreground' : 'text-muted-foreground')}>{label}</span>
      </span>
    );
    const triggerClass = { ...part('calendar', 'trigger', parts, 'flex w-full items-center rounded-xl border border-border bg-card px-4 py-3 outline-none transition-colors hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring'), 'data-studio': studio };
    // opening puts focus on the selected day, or today (the WAI-ARIA date picker)
    const onDay = (e: Event) => {
      e.preventDefault();
      const box = e.currentTarget as HTMLElement;
      requestAnimationFrame(() => box.querySelector<HTMLElement>('[data-day][tabindex="0"]')?.focus());
    };
    if (mobile) {
      return (
        <Sheet>
          <SheetTrigger {...triggerClass}>{trigger}</SheetTrigger>
          <SheetContent side="bottom" onOpenAutoFocus={onDay} {...part('calendar', 'sheet', parts, 'max-h-[92svh] overflow-y-auto rounded-t-3xl p-6 [&>button.absolute]:hidden')}>
            <SheetTitle className="sr-only">{t('el.calendar.title')}</SheetTitle>
            {root}
          </SheetContent>
        </Sheet>
      );
    }
    const width = look === 'year' ? 'w-[min(56rem,calc(100vw-2rem))]' : look === 'split' || shown === 2 ? 'w-[min(46rem,calc(100vw-2rem))]' : look === 'strip' ? 'w-[min(36rem,calc(100vw-2rem))]' : 'w-[min(22rem,calc(100vw-2rem))]';
    return (
      <Popover>
        <PopoverTrigger {...triggerClass}>{trigger}</PopoverTrigger>
        <PopoverContent align="start" onOpenAutoFocus={onDay} {...part('calendar', 'popover', parts, cn('rounded-3xl p-6', width))}>
          {root}
        </PopoverContent>
      </Popover>
    );
  }
  return <div className={className}>{root}</div>;
}

/** A minimal form over plain state, so a composite (the search bar) can embed the calendar or the counters. */
export function storeForm(values: Record<string, unknown>, set: (name: string, value: unknown) => void): ElForm['form'] {
  return { values, set } as unknown as ElForm['form'];
}
