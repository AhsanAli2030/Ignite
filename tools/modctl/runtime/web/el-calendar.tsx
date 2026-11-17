'use client';

/**
 * Kit element `calendar`, three modes:
 *  - picker: one date;
 *  - range: a stay — availability and nightly prices from the stay capability, nights you can't book, check-out-only
 *    days, the minimum stay, presets and a nights summary;
 *  - host: the owner's months — booked and blocked nights, custom prices — where a selected run of nights is blocked,
 *    opened or priced through the app's own procedures.
 * The day grid follows the APG date-picker pattern (roving focus, arrows by day / week, Page up / down by month).
 */
import * as React from 'react';
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, LockIcon, LockOpenIcon, TagIcon } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { addDays, addMonths, dayDate, daysBetween, formatDay, money, monthStart, part, shiftMonths, today as localToday, toDay, useIsMobile, weekStart, type Day, type ElBase, type ElForm } from './el-kit';
import { api, errorMessage, type StayBooking, type StayDay, type StayDays } from './api';
import { imageUrl } from './image';
import { pathFor, SPEC } from './spec';
import { t, tn } from './text';
import { locale, useRun, type RunSpec, type ViewRow } from './view-hooks';

interface RunRef {
  spec: RunSpec;
  record: ViewRow | null;
}

type Mode = 'picker' | 'range' | 'host';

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
}) {
  const days = cells(month);
  const names = weekdays();
  const rows: (Day | null)[][] = [];
  for (let i = 0; i < days.length; i += 7) rows.push(days.slice(i, i + 7));
  const title = dayDate(month).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <div {...part('calendar', 'month', parts, 'min-w-0')}>
      {showTitle ? <h3 {...part('calendar', 'header', parts, 'mb-3 text-center text-sm font-semibold text-foreground')}>{title}</h3> : null}
      <table role="grid" aria-label={title} {...part('calendar', 'grid', parts, 'w-full table-fixed border-collapse')}>
        <thead>
          <tr>
            {names.map((n, i) => (
              <th key={i} scope="col" abbr={n.long} {...part('calendar', 'weekday', parts, 'pb-2 text-center text-[11px] font-medium text-muted-foreground')}>
                {n.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody onMouseLeave={() => onHover(null)}>
          {rows.map((row, r) => (
            <tr key={r}>
              {Array.from({ length: 7 }, (_, c) => {
                const d = row[c];
                if (!d) return <td key={c} />;
                const dv = view(d);
                const band = dv.selected === 'middle' || (dv.preview && !dv.selected);
                const edge = dv.selected === 'start' || dv.selected === 'end' || dv.selected === 'single';
                const night = host && dv.hold === 'NIGHT' ? booking?.(d) : undefined;
                const held = !host ? '' : night ? t('el.calendar.bookedBy', { name: night.label }) : dv.hold === 'NIGHT' ? t('el.calendar.booked') : dv.hold === 'BLOCKED' ? t('el.calendar.blocked') : '';
                const label = [formatDay(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }), held, dv.reason, dv.price !== undefined && prices && !dv.hold ? money(dv.price) : '']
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
                      {...part(
                        'calendar',
                        'day',
                        parts,
                        cn(
                          'relative mx-auto flex aspect-square w-full max-w-11 flex-col items-center justify-center rounded-full text-sm tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                          host && 'aspect-auto h-16 max-w-none rounded-xl border border-border/60 items-start justify-between p-1.5 text-xs',
                          edge && !host && 'bg-foreground font-semibold text-background',
                          edge && host && 'border-foreground bg-foreground text-background',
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
                      {night ? (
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
                      ) : host ? (
                        <span className={cn('w-full truncate text-start text-[11px]', dv.custom ? 'font-semibold text-primary' : 'text-muted-foreground', edge && 'text-background')}>
                          {dv.hold === 'NIGHT' ? t('el.calendar.booked') : dv.hold === 'BLOCKED' ? t('el.calendar.blocked') : dv.price !== undefined && !dv.disabled ? shortMoney(dv.price) : ''}
                        </span>
                      ) : prices && dv.price !== undefined && !dv.disabled ? (
                        <span {...part('calendar', 'price', parts, cn('text-[9px] leading-none', edge ? 'text-background/80' : 'text-muted-foreground'))}>{shortMoney(dv.price)}</span>
                      ) : null}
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
  variant = 'inline',
  mark,
  parts,
  className,
}: ElBase &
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
  }) {
  const host = mode === 'host';
  // a popover (or, on a phone, a sheet) draws the months outside the page, so its trigger is the calendar's own element
  const popover = variant === 'popover' && !host;
  const router = useRouter();
  const mobile = useIsMobile();
  const listingId = listing && typeof listing === 'object' ? String((listing as ViewRow).id ?? '') : listing ? String(listing) : undefined;
  const months = Math.max(1, Math.min(host ? 12 : 2, monthsRaw ?? (host ? 3 : mode === 'range' ? 2 : 1)));
  const shown = mobile && !host ? 1 : months;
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
  const [view, setView] = React.useState<Day>(() => monthStart(a ?? localToday()));
  const [focus, setFocus] = React.useState<Day>(() => a ?? localToday());
  const [hover, setHover] = React.useState<Day | null>(null);
  const days = useDays(listingId, view, shown, host);
  const today = days.data?.today ?? localToday();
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
  const dayView = (d: Day): DayView => {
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
  const move = (d: Day) => {
    setFocus(d);
    if (d < view) setView(monthStart(d));
    else if (d >= addMonths(view, shown)) setView(addMonths(monthStart(d), -(shown - 1)));
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-el="calendar"][data-day="${d}"]`)?.focus());
  };
  const onKey = (e: React.KeyboardEvent, d: Day) => {
    const rtl = document.dir === 'rtl';
    const k = e.key;
    let next: Day | undefined;
    if (k === 'ArrowRight') next = addDays(d, rtl ? -1 : 1);
    else if (k === 'ArrowLeft') next = addDays(d, rtl ? 1 : -1);
    else if (k === 'ArrowDown') next = addDays(d, 7);
    else if (k === 'ArrowUp') next = addDays(d, -7);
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
  const canPrev = host ? view > monthStart(today) : view > monthStart(earliest);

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
        const cents = Math.round(Number(priceText.replace(/[^\d.]/g, '')) * 100);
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

  const nav = (
    <div {...part('calendar', 'nav', parts, 'pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between')}>
      <button
        type="button"
        disabled={!canPrev}
        onClick={() => setView(addMonths(view, -1))}
        aria-label={t('el.calendar.previous')}
        className="pointer-events-auto inline-flex size-8 items-center justify-center rounded-full text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30"
      >
        <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
      </button>
      <button
        type="button"
        onClick={() => setView(addMonths(view, 1))}
        aria-label={t('el.calendar.next')}
        className="pointer-events-auto inline-flex size-8 items-center justify-center rounded-full text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" />
      </button>
    </div>
  );

  const summary =
    mode === 'range' ? (
      <div aria-live="polite" className="min-w-0">
        <p className="text-base font-semibold text-foreground">
          {nights ? tn('el.calendar.nights', nights) : a ? t('el.calendar.pickCheckout') : t('el.calendar.pickCheckin')}
        </p>
        <p className="text-sm text-muted-foreground">
          {a && b ? `${formatDay(a, { month: 'short', day: 'numeric', year: 'numeric' })} – ${formatDay(b, { month: 'short', day: 'numeric', year: 'numeric' })}` : minNights > 1 ? tn('el.calendar.minNights', minNights) : t('el.calendar.addDates')}
        </p>
      </div>
    ) : null;

  const grid = (
    <div {...part('calendar', 'root', parts, cn('grid gap-5', host && 'gap-8'), days.loading ? 'loading' : undefined)} data-studio={popover ? undefined : mark}>
      {summary}
      {presets && mode === 'range' ? (
        <div {...part('calendar', 'presets', parts, 'flex flex-wrap gap-2')}>
          {presetList.map((p) => {
            const ok = presetOk(p);
            return (
              <button
                key={p.label}
                type="button"
                disabled={!ok}
                onClick={() => {
                  set(p.a, p.b);
                  setView(monthStart(p.a));
                }}
                className="rounded-full ds-shape border border-border px-3.5 py-1.5 text-sm text-foreground outline-none transition-colors hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
              >
                {p.label}
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="relative">
        {host ? null : nav}
        <div className={cn('grid gap-8', !host && shown === 2 && 'sm:grid-cols-2', host && 'gap-10')}>
          {Array.from({ length: shown }, (_, i) => (
            <Month
              key={i}
              month={addMonths(view, i)}
              view={dayView}
              focus={focus}
              setFocus={setFocus}
              onPick={pick}
              onHover={setHover}
              onKey={onKey}
              prices={prices || host}
              host={host}
              booking={host ? bookedNight : undefined}
              parts={parts}
              showTitle
            />
          ))}
        </div>
      </div>
      {host ? (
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
      ) : (
        <div {...part('calendar', 'footer', parts, 'flex items-center justify-between gap-3')}>
          {listingId && !host ? (
            <span {...part('calendar', 'legend', parts, 'inline-flex items-center gap-2 text-xs text-muted-foreground')}>
              <span aria-hidden className="line-through decoration-2">
                {dayDate(today).getUTCDate()}
              </span>
              {t('el.calendar.legend')}
            </span>
          ) : (
            <span />
          )}
          {a ? (
            <button type="button" onClick={() => set(undefined, undefined)} className="text-sm font-semibold text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {t('el.calendar.clear')}
            </button>
          ) : null}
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
              <button type="submit" className="inline-flex items-center gap-2 rounded-full ds-shape bg-foreground px-4 py-2 text-sm font-medium text-background">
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
            ? `${formatDay(a)} – ${t('el.calendar.checkout')}`
            : t('el.calendar.addDates')
        : a
          ? formatDay(a, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
          : t('el.calendar.pickDate');
    const trigger = (
      <span className={cn('flex w-full items-center gap-3 text-start', className)}>
        <CalendarDaysIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className={cn('truncate text-sm', a ? 'text-foreground' : 'text-muted-foreground')}>{label}</span>
      </span>
    );
    const triggerClass = { ...part('calendar', 'trigger', parts, 'flex w-full items-center rounded-xl border border-border bg-card px-4 py-3 outline-none transition-colors hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring'), 'data-studio': mark };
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
            {grid}
          </SheetContent>
        </Sheet>
      );
    }
    return (
      <Popover>
        <PopoverTrigger {...triggerClass}>{trigger}</PopoverTrigger>
        <PopoverContent align="start" onOpenAutoFocus={onDay} {...part('calendar', 'popover', parts, cn('rounded-3xl p-6', shown === 2 ? 'w-[min(44rem,calc(100vw-2rem))]' : 'w-[min(22rem,calc(100vw-2rem))]'))}>
          {grid}
        </PopoverContent>
      </Popover>
    );
  }
  return <div className={className}>{grid}</div>;
}

/** A minimal form over plain state, so a composite (the search bar) can embed the calendar or the counters. */
export function storeForm(values: Record<string, unknown>, set: (name: string, value: unknown) => void): ElForm['form'] {
  return { values, set } as unknown as ElForm['form'];
}
