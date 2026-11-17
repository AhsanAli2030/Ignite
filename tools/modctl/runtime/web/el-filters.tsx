'use client';

/**
 * Kit element `filters`: the filters of a list page, written to its query — a price range over a histogram,
 * segmented choices, counters, chips and switches — with a live result count ("Show 312 places"), the number of
 * filters on the trigger, and Clear all. A dialog, a side sheet, or inline on the page.
 */
import * as React from 'react';
import { SlidersHorizontalIcon, XIcon } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { CounterRows, type CountStore } from './el-counter';
import { number, numOf, part, type ElBase, type IconComp } from './el-kit';
import { RangeSlider, useHistogram } from './el-range';
import { enumLabel } from './format';
import { entity, pathFor } from './spec';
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
  const options = entity(en)?.fields[fn]?.values ?? [];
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
        <button type="button" role="radio" aria-checked={!cur.length} onClick={() => pick(undefined)} className={cn(seg, !cur.length ? 'bg-foreground text-background' : 'text-foreground hover:bg-muted')}>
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
            className={cn(seg, on ? 'bg-foreground text-background' : 'text-foreground hover:bg-muted')}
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
        <section key={i} {...part('filters', 'section', parts, 'grid gap-4 py-7 first:pt-2')}>
          <div>
            <h3 {...part('filters', 'title', parts, 'ds-display text-lg font-semibold text-foreground')}>{s.title}</h3>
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
                        cn('relative inline-flex h-8 w-12 shrink-0 rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', on ? 'bg-foreground' : 'bg-border-strong'),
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

export function ElFilters({ page, sections, count, trigger, variant = 'dialog', mark, parts, className }: ElBase & { page: string; sections: Section[]; count?: ViewQuery; trigger?: string }) {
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
  const setOpen = (o: boolean) => {
    if (o) setValues(fromUrl());
    setOpenState(o);
  };
  const set = (k: string, v?: string) => setValues((s) => ({ ...s, [k]: v }));
  const active = all.filter((k) => !!search.get(k)).length;
  // the live count: the list's own query with the pending filters
  const pending = useViewList(count ? { ...count, limit: 1, query: { ...(count.query ?? {}), ...Object.fromEntries(Object.entries(values).filter(([, v]) => !!v)) } } : null);
  const apply = () => {
    const q = new URLSearchParams(target === pathname ? search.toString() : '');
    q.delete('page');
    for (const k of all) {
      q.delete(k);
      if (values[k]) q.set(k, values[k]!);
    }
    setOpen(false);
    router.push(q.toString() ? `${target}?${q}` : target);
  };
  const clear = () => setValues(Object.fromEntries(all.map((k) => [k, undefined])));
  const footer = (
    <div {...part('filters', 'footer', parts, 'flex items-center justify-between gap-4 border-t border-border bg-card px-6 py-4')}>
      <button type="button" onClick={clear} {...part('filters', 'clear', parts, 'rounded-lg px-2 py-2 text-sm font-semibold text-foreground underline underline-offset-4 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring')}>
        {t('el.filters.clear')}
      </button>
      <button
        type="button"
        onClick={apply}
        aria-live="polite"
        {...part('filters', 'apply', parts, 'inline-flex h-12 min-w-40 items-center justify-center rounded-xl bg-foreground px-6 text-sm font-semibold text-background outline-none focus-visible:ring-2 focus-visible:ring-ring')}
      >
        {count ? (pending.loading ? t('el.filters.counting') : tn('el.filters.show', pending.total, { count: number(pending.total) })) : t('el.filters.apply')}
      </button>
    </div>
  );
  if (variant === 'inline') {
    return (
      <div {...part('filters', 'panel', parts, cn('rounded-3xl border border-border bg-card', className))} data-studio={mark}>
        <div className="px-6">
          <Body sections={sections} values={values} set={set} parts={parts} />
        </div>
        {footer}
      </div>
    );
  }
  const triggerEl = (
    <span className="inline-flex items-center gap-2">
      <SlidersHorizontalIcon aria-hidden className="size-4" />
      {trigger ?? t('el.filters.trigger')}
      {active ? (
        <span {...part('filters', 'badge', parts, 'inline-flex size-5 items-center justify-center rounded-full bg-foreground text-[11px] font-semibold text-background')}>{active}</span>
      ) : null}
    </span>
  );
  // the panel is drawn outside the page, so the trigger is the filters' own element
  const triggerClass = {
    ...part(
      'filters',
      'trigger',
      parts,
      cn('inline-flex h-11 items-center rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground outline-none transition-colors hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring', active && 'border-foreground ring-1 ring-foreground', className),
    ),
    'data-studio': mark,
  };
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
    );
  }
  return (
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
  );
}
