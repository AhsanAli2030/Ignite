'use client';

/**
 * Kit element `filters`: the filters of a list page, written to its query — a price range over a histogram,
 * segmented choices, counters, chips and switches — with a live result count ("Show 312 places"), the number of
 * filters on the trigger, and Clear all. Five looks: a dialog, a side sheet, inline on the page, a bar of pills each opening
 * its own section (bar), or a sidebar always open that applies each change as it is made (rail).
 */
import * as React from 'react';
import { ChevronDownIcon, SlidersHorizontalIcon, XIcon } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { CounterRows, type CountStore } from './el-counter';
import { number, numOf, part, type ElBase, type IconComp } from './el-kit';
import { RangeSlider, useHistogram } from './el-range';
import { enumLabel } from './format';
import { SPEC, entity, pathFor } from './spec';
import { t, tn } from './text';
import { useViewList, type ViewQuery } from './view-hooks';

interface Section {
  kind: 'range' | 'choice' | 'counters' | 'chips' | 'switches';
  title: string;
  hint?: string;
  min?: string;
  max?: string;
  bounds?: number[];
  step?: number;
  histogram?: ViewQuery;
  field?: string;
  param?: string;
  /** choice: the entity enum (filled in by the generator from the page's query) and whether several may be picked */
  of?: string;
  multiple?: boolean;
  params?: { param: string; label: string; icon?: IconComp }[];
}

type Values = Record<string, string | undefined>;

/** Every param a section writes. */
const paramsOf = (s: Section) => [s.min, s.max, s.param, ...(s.params ?? []).map((p) => p.param)].filter((x): x is string => !!x);

function RangeSection({ s, values, set, parts }: { s: Section; values: Values; set(k: string, v?: string): void; parts?: Record<string, string> }) {
  const [lo, hi] = [s.bounds?.[0] ?? 0, s.bounds?.[1] ?? 100];
  const hist = useHistogram(s.histogram, s.field, lo, hi);
  const money = !!s.field && entity(s.histogram?.entity ?? '')?.fields[s.field]?.type === 'money';
  return (
    <RangeSlider
      bounds={[lo, hi]}
      step={s.step}
      low={values[s.min!] ? numOf(values[s.min!]) : undefined}
      high={values[s.max!] ? numOf(values[s.max!]) : undefined}
      format={money ? 'money' : 'number'}
      histogram={s.histogram ? hist : undefined}
      parts={parts}
      label={s.title}
      onChange={(a, b) => {
        set(s.min!, a === undefined ? undefined : String(a));
        set(s.max!, b === undefined ? undefined : String(b));
      }}
    />
  );
}

function ChoiceSection({ s, values, set }: { s: Section; values: Values; set(k: string, v?: string): void }) {
  const [en, fn] = (s.of ?? '.').split('.');
  // a section with no enum behind it shows no options rather than stopping the page
  const options = (en ? SPEC.entities[en]?.fields[fn]?.values : undefined) ?? [];
  const cur = (values[s.param!] ?? '').split(',').filter(Boolean);
  const pick = (v: string | undefined) => {
    if (!v) return set(s.param!, undefined);
    if (!s.multiple) return set(s.param!, cur.includes(v) && cur.length === 1 ? undefined : v);
    const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
    set(s.param!, next.length ? next.join(',') : undefined);
  };
  const seg = 'flex-1 rounded-xl px-4 py-3 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <div role={s.multiple ? 'group' : 'radiogroup'} aria-label={s.title} className="flex flex-wrap gap-1 rounded-2xl border border-border p-1">
      {!s.multiple ? (
        <button type="button" role="radio" aria-checked={!cur.length} onClick={() => pick(undefined)} className={cn(seg, !cur.length ? 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'text-foreground hover:bg-muted')}>
          {t('el.filters.any')}
        </button>
      ) : null}
      {options.map((v) => {
        const on = cur.includes(v);
        return (
          <button
            key={v}
            type="button"
            role={s.multiple ? 'checkbox' : 'radio'}
            aria-checked={on}
            onClick={() => pick(v)}
            className={cn(seg, on ? 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'text-foreground hover:bg-muted')}
          >
            {enumLabel(en, fn, v).text}
          </button>
        );
      })}
    </div>
  );
}

function Body({ sections, values, set, parts }: { sections: Section[]; values: Values; set(k: string, v?: string): void; parts?: Record<string, string> }) {
  return (
    <div className="divide-y divide-border">
      {sections.map((s, i) => (
        <section key={i} aria-label={s.title} {...part('filters', 'section', parts, 'grid gap-4 py-7 first:pt-2')}>
          <div>
            <p {...part('filters', 'title', parts, 'ds-display text-lg font-semibold text-foreground')}>{s.title}</p>
            {s.hint ? <p className="mt-1 text-sm text-muted-foreground">{s.hint}</p> : null}
          </div>
          {s.kind === 'range' ? <RangeSection s={s} values={values} set={set} parts={parts} /> : null}
          {s.kind === 'choice' ? <ChoiceSection s={s} values={values} set={set} /> : null}
          {s.kind === 'counters' ? (
            <CounterRows
              rows={(s.params ?? []).map((p) => ({ name: p.param, label: p.label, min: 0 }))}
              store={{ get: (n) => numOf(values[n], 0), set: (n, x) => set(n, x ? String(x) : undefined) } satisfies CountStore}
              dense
            />
          ) : null}
          {s.kind === 'chips' ? (
            <div className="flex flex-wrap gap-2">
              {(s.params ?? []).map((p) => {
                const on = values[p.param] === 'true';
                const Icon = p.icon;
                return (
                  <button
                    key={p.param}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set(p.param, on ? undefined : 'true')}
                    {...part(
                      'filters',
                      'chip',
                      parts,
                      cn(
                        'inline-flex items-center gap-2 rounded-full ds-shape border px-4 py-2.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                        on ? 'border-foreground bg-muted font-medium text-foreground ring-1 ring-foreground' : 'border-border text-foreground hover:border-foreground',
                      ),
                      on ? 'on' : 'off',
                    )}
                  >
                    {Icon ? <Icon aria-hidden className="size-4" /> : null}
                    {p.label}
                  </button>
                );
              })}
            </div>
          ) : null}
          {s.kind === 'switches' ? (
            <div className="grid gap-5">
              {(s.params ?? []).map((p) => {
                const on = values[p.param] === 'true';
                const Icon = p.icon;
                return (
                  <label key={p.param} className="flex cursor-pointer items-center justify-between gap-4">
                    <span className="flex items-center gap-3 text-sm text-foreground">
                      {Icon ? <Icon aria-hidden className="size-5 text-muted-foreground" /> : null}
                      {p.label}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      onClick={() => set(p.param, on ? undefined : 'true')}
                      {...part(
                        'filters',
                        'switch',
                        parts,
                        cn('relative inline-flex h-8 w-12 shrink-0 rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', on ? 'bg-[var(--sel,var(--foreground))]' : 'bg-border-strong'),
                        on ? 'on' : 'off',
                      )}
                    >
                      <span className={cn('absolute top-1 size-6 rounded-full bg-card shadow transition-[inset-inline-start] duration-200', on ? 'start-5' : 'start-1')} />
                    </button>
                  </label>
                );
              })}
            </div>
          ) : null}
        </section>
      ))}
    </div>
  );
}

export function ElFilters({ page, sections, count, trigger, variant = 'dialog', studio, parts, className }: ElBase & { page: string; sections: Section[]; count?: ViewQuery; trigger?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const target = pathFor(page);
  const all = React.useMemo(() => sections.flatMap(paramsOf), [sections]);
  const fromUrl = React.useCallback(() => Object.fromEntries(all.map((k) => [k, search.get(k) ?? undefined])) as Values, [all, search]);
  // pending values start from the URL, and start again whenever the URL changes or the panel opens
  const urlKey = search.toString();
  const [state, setState] = React.useState<{ key: string; values: Values }>(() => ({ key: urlKey, values: fromUrl() }));
  if (state.key !== urlKey) setState({ key: urlKey, values: fromUrl() });
  const values = state.values;
  const setValues = (next: Values | ((s: Values) => Values)) => setState((st) => ({ ...st, values: typeof next === 'function' ? next(st.values) : next }));
  const [open, setOpenState] = React.useState(false);
  // the bar: which section's panel is open
  const [openAt, setOpenAt] = React.useState<number | null>(null);
  const setOpen = (o: boolean) => {
    if (o) setValues(fromUrl());
    setOpenState(o);
  };
  // the rail applies only what the person changed (never on its own first render, never from another page)
  const touched = React.useRef(false);
  const set = (k: string, v?: string) => {
    touched.current = true;
    setValues((s) => ({ ...s, [k]: v }));
  };
  const active = all.filter((k) => !!search.get(k)).length;
  // the live count: the list's own query with the pending filters
  const pending = useViewList(count ? { ...count, limit: 1, query: { ...(count.query ?? {}), ...Object.fromEntries(Object.entries(values).filter(([, v]) => !!v)) } } : null);
  const written = (vals: Values) => {
    const q = new URLSearchParams(target === pathname ? search.toString() : '');
    q.delete('page');
    for (const k of all) {
      q.delete(k);
      if (vals[k]) q.set(k, vals[k]!);
    }
    return q.toString() ? `${target}?${q}` : target;
  };
  const apply = () => {
    setOpen(false);
    setOpenAt(null);
    router.push(written(values));
  };
  // the rail applies each change a moment after it is made (the list follows as the filters move)
  const pendingKey = JSON.stringify(values);
  React.useEffect(() => {
    if (variant !== 'rail' || !touched.current) return;
    const url = written(values);
    if (url === (search.toString() ? `${pathname}?${search}` : pathname)) return;
    // on its own list page the list follows at once; elsewhere the change takes the person to the list
    const timer = setTimeout(() => (target === pathname ? router.replace(url, { scroll: false }) : router.push(url)), 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey, variant]);
  const clear = () => {
    touched.current = true;
    setValues(Object.fromEntries(all.map((k) => [k, undefined])));
  };
  const footer = (
    <div {...part('filters', 'footer', parts, 'flex items-center justify-between gap-4 border-t border-border bg-card px-6 py-4')}>
      <button type="button" onClick={clear} {...part('filters', 'clear', parts, 'rounded-lg px-2 py-2 text-sm font-semibold text-foreground underline underline-offset-4 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring')}>
        {t('el.filters.clear')}
      </button>
      <button
        type="button"
        onClick={apply}
        aria-live="polite"
        {...part('filters', 'apply', parts, 'inline-flex h-12 min-w-40 items-center justify-center rounded-xl bg-[var(--sel,var(--foreground))] px-6 text-sm font-semibold text-[var(--sel-fg,var(--background))] outline-none focus-visible:ring-2 focus-visible:ring-ring')}
      >
        {count ? (pending.loading ? t('el.filters.counting') : tn('el.filters.show', pending.total, { count: number(pending.total) })) : t('el.filters.apply')}
      </button>
    </div>
  );
  if (variant === 'bar') {
    return (
      <div data-variant="bar" {...part('filters', 'root', parts, className)} data-studio={studio}>
      <div role="toolbar" aria-label={t('el.filters.title')} {...part('filters', 'bar', parts, 'flex flex-wrap items-center gap-2')}>
        {sections.map((sec, i) => {
          const on = paramsOf(sec).filter((k) => !!search.get(k)).length;
          return (
            <Popover
              key={`${sec.title}-${i}`}
              open={openAt === i}
              onOpenChange={(o) => {
                if (o) setValues(fromUrl());
                setOpenAt(o ? i : null);
              }}
            >
              <PopoverTrigger
                {...part(
                  'filters',
                  'pill',
                  parts,
                  cn(
                    'inline-flex h-10 items-center gap-2 rounded-full ds-shape border px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                    on ? 'border-[var(--sel,var(--foreground))] bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'border-border bg-card text-foreground hover:border-foreground',
                  ),
                  on ? 'active' : undefined,
                )}
              >
                {sec.title}
                {on ? <span className="tabular-nums opacity-80">· {on}</span> : null}
                <ChevronDownIcon aria-hidden className="size-4 opacity-70" />
              </PopoverTrigger>
              <PopoverContent align="start" {...part('filters', 'panel', parts, 'flex w-[min(26rem,calc(100vw-2rem))] flex-col gap-0 overflow-hidden rounded-2xl p-0')}>
                <div className="max-h-[60vh] overflow-y-auto px-5">
                  <Body sections={[sec]} values={values} set={set} parts={parts} />
                </div>
                {footer}
              </PopoverContent>
            </Popover>
          );
        })}
        {active ? (
          <button type="button" onClick={() => router.push(written({}))} {...part('filters', 'clear', parts, 'inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-foreground underline underline-offset-4 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring')}>
            <XIcon aria-hidden className="size-3.5" />
            {t('el.filters.clear')}
          </button>
        ) : null}
      </div>
      </div>
    );
  }
  if (variant === 'rail') {
    return (
      <div data-variant="rail" {...part('filters', 'root', parts, cn('self-start lg:sticky lg:top-4', className))} data-studio={studio}>
      <aside aria-label={t('el.filters.title')} {...part('filters', 'panel', parts, 'grid content-start gap-1 rounded-2xl bg-muted/50 p-5')}>
        <div className="flex items-center justify-between gap-3">
          <h2 {...part('filters', 'title', parts, 'flex items-center gap-2 text-base font-semibold text-foreground')}>
            <SlidersHorizontalIcon aria-hidden className="size-4" />
            {t('el.filters.title')}
          </h2>
          {active ? (
            <button type="button" onClick={clear} {...part('filters', 'clear', parts, 'text-sm font-semibold text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
              {t('el.filters.clear')}
            </button>
          ) : null}
        </div>
        {count ? (
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {pending.loading ? t('el.filters.counting') : tn('el.filters.found', pending.total, { count: number(pending.total) })}
          </p>
        ) : null}
        <Body sections={sections} values={values} set={set} parts={parts} />
      </aside>
      </div>
    );
  }
  if (variant === 'inline') {
    return (
      <div data-variant="inline" {...part('filters', 'root', parts, className)} data-studio={studio}>
        <div {...part('filters', 'panel', parts, 'rounded-3xl border border-border bg-card')}>
          <div className="px-6">
            <Body sections={sections} values={values} set={set} parts={parts} />
          </div>
          {footer}
        </div>
      </div>
    );
  }
  const triggerEl = (
    <span className="inline-flex items-center gap-2">
      <SlidersHorizontalIcon aria-hidden className="size-4" />
      {trigger ?? t('el.filters.trigger')}
      {active ? (
        <span {...part('filters', 'badge', parts, 'inline-flex size-5 items-center justify-center rounded-full bg-[var(--sel,var(--foreground))] text-[11px] font-semibold text-[var(--sel-fg,var(--background))]')}>{active}</span>
      ) : null}
    </span>
  );
  const triggerClass = part(
    'filters',
    'trigger',
    parts,
    cn('inline-flex h-11 items-center rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground outline-none transition-colors hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring', active && 'border-foreground ring-1 ring-foreground', className),
  );
  const head = (Title: typeof DialogTitle, Desc: typeof DialogDescription) => (
    <div className="relative flex items-center justify-center border-b border-border px-14 py-4">
      <Title className="text-base font-semibold text-foreground">{t('el.filters.title')}</Title>
      <Desc className="sr-only">{t('el.filters.title')}</Desc>
      <button type="button" onClick={() => setOpen(false)} aria-label={t('common.close')} className="absolute start-4 inline-flex size-9 items-center justify-center rounded-full hover:bg-muted">
        <XIcon aria-hidden className="size-4" />
      </button>
    </div>
  );
  if (variant === 'sheet') {
    return (
      <div data-variant="sheet" {...part('filters', 'root', parts, 'inline-flex')} data-studio={studio}>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger {...triggerClass}>{triggerEl}</SheetTrigger>
        <SheetContent side="right" {...part('filters', 'panel', parts, 'flex w-full flex-col gap-0 p-0 sm:max-w-lg [&>button.absolute]:hidden')}>
          {head(SheetTitle as unknown as typeof DialogTitle, SheetDescription as unknown as typeof DialogDescription)}
          <div className="min-h-0 flex-1 overflow-y-auto px-6">
            <Body sections={sections} values={values} set={set} parts={parts} />
          </div>
          {footer}
        </SheetContent>
      </Sheet>
      </div>
    );
  }
  return (
    <div data-variant="dialog" {...part('filters', 'root', parts, 'inline-flex')} data-studio={studio}>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger {...triggerClass}>{triggerEl}</DialogTrigger>
      <DialogContent showCloseButton={false} {...part('filters', 'panel', parts, 'flex max-h-[90svh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl')}>
        {head(DialogTitle, DialogDescription)}
        <div className="min-h-0 flex-1 overflow-y-auto px-6">
          <Body sections={sections} values={values} set={set} parts={parts} />
        </div>
        {footer}
      </DialogContent>
    </Dialog>
    </div>
  );
}
