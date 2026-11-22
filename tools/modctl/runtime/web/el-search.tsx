'use client';

/**
 * Kit element `searchBar`: where, when and who in one bar, writing the search page's query.
 *  - pill: the segmented bar — each segment opens its panel (suggestions, a range calendar, the guest counters);
 *  - compact: a one-line summary that opens the full bar (a page header);
 *  - stacked: the fields one under the other (a hero card or a side panel).
 * On a phone every variant opens a full-screen sheet with the three steps.
 */
import * as React from 'react';
import { SearchIcon } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { ElCalendar, storeForm } from './el-calendar';
import { ComboField, useSuggestions } from './el-combobox';
import { CounterRows, partySummary, type CountStore } from './el-counter';
import { formatDay, numOf, part, toDay, useIsMobile, type ElBase } from './el-kit';
import { pathFor } from './spec';
import { t } from './text';
import type { ViewQuery } from './view-hooks';

interface Where {
  param: string;
  label?: string;
  placeholder?: string;
  source?: ViewQuery;
  field?: string;
  hint?: string;
}
interface Dates {
  from: string;
  to: string;
  label?: string;
}
interface Guests {
  param: string;
  label?: string;
  rows: { param: string; label: string; hint?: string; min?: number; max?: number; counts?: boolean }[];
}

type Seg = 'where' | 'from' | 'to' | 'who';

export function ElSearchBar({ v, page, where, dates, guests, button, variant = 'pill', studio, parts, className }: ElBase & { page: string; where?: Where; dates?: Dates; guests?: Guests; button?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const mobile = useIsMobile();
  const target = pathFor(page);
  // the bar starts from the URL's values (on the search page itself, and anywhere else the params are present)
  const initial = React.useCallback(() => {
    const out: Record<string, unknown> = {};
    if (where) out[where.param] = search.get(where.param) ?? '';
    if (dates) {
      out[dates.from] = toDay(search.get(dates.from));
      out[dates.to] = toDay(search.get(dates.to));
    }
    for (const r of guests?.rows ?? []) out[r.param] = search.get(r.param) === null ? undefined : numOf(search.get(r.param), r.min ?? 0);
    return out;
  }, [search, where, dates, guests]);
  // the bar's values start from the URL, and start again when the URL changes (a new search)
  const urlKey = search.toString();
  const [state, setState] = React.useState<{ key: string; values: Record<string, unknown> }>(() => ({ key: urlKey, values: initial() }));
  if (state.key !== urlKey) setState({ key: urlKey, values: initial() });
  const values = state.values;
  const setValues = (next: Record<string, unknown>) => setState((st) => ({ ...st, values: next }));
  const set = (name: string, value: unknown) => setState((st) => ({ ...st, values: { ...st.values, [name]: value } }));
  const [open, setOpen] = React.useState<Seg | null>(null);
  const [expanded, setExpanded] = React.useState(variant !== 'compact');
  const [sheet, setSheet] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const segRefs = React.useRef<Partial<Record<Seg, HTMLButtonElement | null>>>({});
  const suggestions = useSuggestions({ source: where?.source, field: where?.field, hint: where?.hint });
  const rows = (guests?.rows ?? []).map((r) => ({ name: r.param, label: r.label, hint: r.hint, min: r.min, max: r.max, counts: r.counts }));
  const store: CountStore = { get: (n) => numOf(values[n], rows.find((r) => r.name === n)?.min ?? 0), set: (n, x) => set(n, x) };
  const calendarForm = storeForm(values, set);

  React.useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(null);
    // Esc closes the panel (an open suggestion list takes the first one) and gives focus back to its segment
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const inside = !!root.current?.contains(document.activeElement);
      setOpen(null);
      if (inside) segRefs.current[open]?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => (document.removeEventListener('pointerdown', away), document.removeEventListener('keydown', esc));
  }, [open]);
  // an opened panel takes focus: its field, the calendar's day or the first count
  React.useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      const box = panelRef.current;
      if (box && !box.contains(document.activeElement)) box.querySelector<HTMLElement>('input, [data-day][tabindex="0"], [role="spinbutton"]')?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  const submit = () => {
    const q = new URLSearchParams(target === pathname ? search.toString() : '');
    q.delete('page');
    const put = (k: string, val: unknown) => {
      q.delete(k);
      if (val !== undefined && val !== null && val !== '' && val !== 0) q.set(k, String(val));
    };
    if (where) put(where.param, String(values[where.param] ?? '').trim());
    if (dates) {
      const a = toDay(values[dates.from]);
      const b = toDay(values[dates.to]);
      put(dates.from, a && b ? a : undefined);
      put(dates.to, a && b ? b : undefined);
    }
    if (guests) {
      const total = rows.filter((r) => r.counts !== false).reduce((s, r) => s + store.get(r.name), 0);
      put(guests.param, total || undefined);
      for (const r of rows) put(r.name, store.get(r.name) || undefined);
    }
    setOpen(null);
    setSheet(false);
    router.push(q.toString() ? `${target}?${q}` : target);
  };

  const whereText = String(values[where?.param ?? ''] ?? '');
  const a = dates ? toDay(values[dates.from]) : undefined;
  const b = dates ? toDay(values[dates.to]) : undefined;
  // until a count is chosen (in the URL or here) the field invites, rather than showing the minimums
  const chosen = rows.some((r) => values[r.name] !== undefined && values[r.name] !== null);
  const who = guests ? (chosen ? partySummary(rows, store, t('el.search.addGuests')) : t('el.search.addGuests')) : '';

  const panel = (seg: Seg) => {
    if (seg === 'where' && where) {
      return (
        <div className="grid gap-3">
          <ComboField
            autoFocus={variant === 'pill' && !mobile}
            value={whereText}
            onChange={(x) => set(where.param, x)}
            options={suggestions}
            placeholder={where.placeholder ?? t('el.search.wherePlaceholder')}
            label={where.label ?? t('el.search.where')}
            recent
            onPick={() => setOpen(dates ? 'from' : guests ? 'who' : null)}
          />
        </div>
      );
    }
    if ((seg === 'from' || seg === 'to') && dates) {
      return <ElCalendar v={v} form={calendarForm} mode="range" from={dates.from} to={dates.to} months={2} presets />;
    }
    if (seg === 'who' && guests) return <CounterRows rows={rows} store={store} />;
    return null;
  };

  const segBtn = (seg: Seg, label: string, value: string, empty: boolean, extra = '') => (
    <button
      ref={(el) => {
        segRefs.current[seg] = el;
      }}
      type="button"
      aria-expanded={open === seg}
      onClick={() => setOpen(open === seg ? null : seg)}
      {...part(
        'search',
        'segment',
        parts,
        cn(
          'relative flex min-w-0 flex-1 flex-col items-start rounded-full ds-shape px-6 py-3 text-start outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
          open === seg ? 'bg-card shadow-lg' : open ? 'hover:bg-muted' : 'hover:bg-muted',
          extra,
        ),
        open === seg ? 'open' : undefined,
      )}
    >
      <span {...part('search', 'label', parts, 'text-xs font-semibold text-foreground')}>{label}</span>
      <span {...part('search', 'value', parts, cn('w-full truncate text-sm', empty ? 'text-muted-foreground' : 'text-foreground'))}>{value}</span>
    </button>
  );
  const go = (labelled: boolean) => (
    <button
      type="button"
      onClick={submit}
      aria-label={button ?? t('el.search.button')}
      {...part(
        'search',
        'button',
        parts,
        cn('inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-primary font-semibold text-primary-foreground outline-none transition-[padding] focus-visible:ring-2 focus-visible:ring-ring', labelled ? 'ds-shape h-12 px-5' : 'size-12'),
      )}
    >
      <SearchIcon aria-hidden className="size-4.5" />
      {labelled ? <span>{button ?? t('el.search.button')}</span> : null}
    </button>
  );

  // phone: one pill opening a full-screen sheet with the steps stacked
  if (mobile) {
    const line = [whereText || t('el.search.anywhere'), a && b ? `${formatDay(a)} – ${formatDay(b)}` : t('el.search.anyWeek'), guests ? who : ''].filter(Boolean);
    return (
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetTrigger data-variant={variant} {...part('search', 'root', parts, cn('flex w-full items-center gap-3 rounded-full ds-shape border border-border bg-card px-4 py-3 text-start shadow-md outline-none focus-visible:ring-2 focus-visible:ring-ring', className))} data-studio={studio}>
          <SearchIcon aria-hidden className="size-5 shrink-0 text-foreground" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-foreground">{line[0]}</span>
            <span className="block truncate text-xs text-muted-foreground">{line.slice(1).join(' · ')}</span>
          </span>
        </SheetTrigger>
        <SheetContent side="bottom" {...part('search', 'sheet', parts, 'flex h-[96svh] flex-col gap-0 rounded-t-3xl bg-muted p-0 [&>button.absolute]:hidden')}>
          <SheetTitle className="px-6 pb-2 pt-6 text-lg font-semibold text-foreground">{t('el.search.title')}</SheetTitle>
          <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-4 pb-4">
            {where ? <section className="rounded-3xl bg-card p-5 shadow-sm"><h3 className="mb-3 text-xl font-semibold text-foreground">{where.label ?? t('el.search.where')}</h3>{panel('where')}</section> : null}
            {dates ? <section className="rounded-3xl bg-card p-5 shadow-sm"><h3 className="mb-3 text-xl font-semibold text-foreground">{dates.label ?? t('el.search.when')}</h3>{panel('from')}</section> : null}
            {guests ? <section className="rounded-3xl bg-card p-5 shadow-sm"><h3 className="mb-1 text-xl font-semibold text-foreground">{guests.label ?? t('el.search.who')}</h3>{panel('who')}</section> : null}
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-border bg-card px-6 py-4">
            <button type="button" onClick={() => setValues({})} className="text-sm font-semibold text-foreground underline underline-offset-4">
              {t('el.search.clearAll')}
            </button>
            {go(true)}
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  if (variant === 'stacked') {
    return (
      <div role="search" ref={root} data-variant={variant} {...part('search', 'root', parts, cn('grid gap-3 rounded-3xl border border-border bg-card p-4 shadow-sm', className))} data-studio={studio}>
        {where ? (
          <div className="grid gap-1.5">
            <span className="text-xs font-semibold text-foreground">{where.label ?? t('el.search.where')}</span>
            {panel('where')}
          </div>
        ) : null}
        {dates ? (
          <div className="grid gap-1.5">
            <span className="text-xs font-semibold text-foreground">{dates.label ?? t('el.search.when')}</span>
            <ElCalendar v={v} form={calendarForm} mode="range" from={dates.from} to={dates.to} months={2} presets place="popover" />
          </div>
        ) : null}
        {guests ? (
          <div className="grid gap-1.5">
            <span className="text-xs font-semibold text-foreground">{guests.label ?? t('el.search.who')}</span>
            <div className="rounded-xl border border-border px-4">
              <CounterRows rows={rows} store={store} dense />
            </div>
          </div>
        ) : null}
        <div className="flex justify-end">{go(true)}</div>
      </div>
    );
  }

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => {
          setExpanded(true);
          setOpen(where ? 'where' : dates ? 'from' : 'who');
        }}
        data-variant={variant} {...part('search', 'root', parts, cn('inline-flex items-center gap-1 rounded-full ds-shape border border-border bg-card py-1.5 pe-1.5 ps-5 text-sm shadow-sm outline-none transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring', className))} data-studio={studio}
      >
        <span className="font-semibold text-foreground">{whereText || t('el.search.anywhere')}</span>
        <span aria-hidden className="mx-3 h-5 w-px bg-border" />
        <span className="font-semibold text-foreground">{a && b ? `${formatDay(a)} – ${formatDay(b)}` : t('el.search.anyWeek')}</span>
        {guests ? (
          <>
            <span aria-hidden className="mx-3 h-5 w-px bg-border" />
            <span className="text-muted-foreground">{who}</span>
          </>
        ) : null}
        <span className="ms-3 inline-flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <SearchIcon aria-hidden className="size-3.5" />
        </span>
      </button>
    );
  }

  // pill: the segmented bar, its panels below
  return (
    <div
      role="search"
      ref={root}
      // focus moving on past the bar closes its panel
      onBlur={(e) => open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(null)}
      data-variant={variant} {...part('search', 'root', parts, cn('relative', className))} data-studio={studio}
    >
      <div className={cn('flex items-center rounded-full ds-shape border border-border p-1.5 shadow-md transition-colors', open ? 'bg-muted' : 'bg-card')}>
        {where ? segBtn('where', where.label ?? t('el.search.where'), whereText || (where.placeholder ?? t('el.search.wherePlaceholder')), !whereText, 'flex-[1.4]') : null}
        {where && dates ? <span aria-hidden {...part('search', 'divider', parts, 'h-8 w-px shrink-0 bg-border')} /> : null}
        {dates ? segBtn('from', t('el.search.checkIn'), a ? formatDay(a) : t('el.search.addDates'), !a) : null}
        {dates ? <span aria-hidden {...part('search', 'divider', parts, 'h-8 w-px shrink-0 bg-border')} /> : null}
        {dates ? segBtn('to', t('el.search.checkOut'), b ? formatDay(b) : t('el.search.addDates'), !b) : null}
        {guests ? <span aria-hidden {...part('search', 'divider', parts, 'h-8 w-px shrink-0 bg-border')} /> : null}
        {guests ? segBtn('who', guests.label ?? t('el.search.who'), who, who === t('el.search.addGuests'), 'pe-2') : null}
        <span className="ps-1">{go(!!open)}</span>
      </div>
      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={open === 'where' ? where?.label ?? t('el.search.where') : open === 'who' ? guests?.label ?? t('el.search.who') : t('el.search.when')}
          {...part(
            'search',
            'panel',
            parts,
            cn('absolute top-full z-50 mt-3 rounded-[2rem] border border-border bg-popover p-6 shadow-xl', open === 'from' || open === 'to' ? 'inset-x-0 mx-auto max-w-3xl' : open === 'who' ? 'end-0 w-96' : 'start-0 w-[28rem]'),
          )}
        >
          {panel(open)}
        </div>
      ) : null}
    </div>
  );
}
