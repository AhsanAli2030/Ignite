'use client';

/**
 * Kit element `recurrence`: a record's repeat rule (a `recurrence` field), read as a sentence ("Every week on Mon and Wed,
 * until 30 Jun 2026"), with the next dates it falls on worked out from the rule (daily, weekly on chosen weekdays, monthly
 * on the start's day, yearly; every `interval`; from `start`, until a day or for a number of times; never on the skipped
 * days), and changed in place with the kit's repeat editor and a Save button. The record keeps it at once.
 *
 * Three looks (`variant`): `sentence` (the summary line with an Edit link that opens the editor under it), `panel` (the
 * editor always open beside a list of the next dates), `calendar` (a month grid with the repeat days marked, where a
 * marked day can be skipped or put back, and the editor below). Read-only: the sentence and the dates, nothing to change.
 */
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarClockIcon, CalendarRangeIcon, ChevronLeftIcon, ChevronRightIcon, Loader2Icon, PencilIcon, RepeatIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { KindControl, type KindInfo } from './controls';
import { addDays, addMonths, dayDate, formatDay, monthStart, part, today as localToday, toDay, weekStart, type Day, type ElBase } from './el-kit';
import { recurrenceText } from './kind-values';
import type { Recurrence } from './kinds';
import { t, tn } from './text';
import { locale } from './view-hooks';

export type RecurrenceLook = 'sentence' | 'panel' | 'calendar';
const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
const LIMIT = 5000;

/** A rule as the server keeps it, or null (it does not repeat). */
function ruleOf(v: unknown): Recurrence | null {
  if (!v || typeof v !== 'object' || !(v as Recurrence).freq) return null;
  return v as Recurrence;
}

/**
 * The days a rule falls on, in order, from its start: at most `max`, and only those on or after `after`. `count` counts
 * every time from the start (skipped days too, as a calendar does); `until` is the last day it may fall on.
 */
export function occurrences(r: Recurrence | null, first: Day, opts: { after?: Day; max?: number; before?: Day } = {}): Day[] {
  if (!r?.freq) return [];
  const start = r.start ?? first;
  const every = Math.max(1, r.interval ?? 1);
  const max = opts.max ?? 5;
  const skip = new Set(r.except ?? []);
  const out: Day[] = [];
  let made = 0;
  const take = (d: Day): boolean => {
    if (d < start) return true;
    if (r.until && d > r.until) return false;
    if (opts.before && d > opts.before) return false;
    made++;
    if (r.count && made > r.count) return false;
    if (!skip.has(d) && (!opts.after || d >= opts.after)) out.push(d);
    return out.length < max;
  };
  const s = dayDate(start);
  if (r.freq === 'DAILY') {
    for (let i = 0; i < LIMIT; i++) if (!take(addDays(start, i * every))) break;
  } else if (r.freq === 'WEEKLY') {
    const days = (r.byDay?.length ? r.byDay : [CODES[s.getUTCDay()]]).map((c) => (CODES.indexOf(c) + 6) % 7).sort((a, b) => a - b);
    // the week (Monday first, as the rule's weekdays are) that holds the start
    const monday = addDays(start, -((s.getUTCDay() + 6) % 7));
    outer: for (let w = 0; w < LIMIT; w++) {
      const base = addDays(monday, w * 7 * every);
      for (const i of days) if (!take(addDays(base, i))) break outer;
    }
  } else if (r.freq === 'MONTHLY') {
    const dom = s.getUTCDate();
    for (let i = 0; i < LIMIT; i++) {
      const m = addMonths(monthStart(start), i * every);
      const last = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
      if (dom > last) continue; // a month without that day is passed over
      if (!take(`${m.slice(0, 8)}${String(dom).padStart(2, '0')}`)) break;
    }
  } else {
    const md = start.slice(5);
    for (let i = 0; i < LIMIT; i++) {
      const y = s.getUTCFullYear() + i * every;
      const d = `${String(y).padStart(4, '0')}-${md}`;
      if (toDay(d) !== d || dayDate(d).getUTCDate() !== Number(md.slice(3))) continue; // 29 February in a common year
      if (!take(d)) break;
    }
  }
  return out;
}

export function ElRecurrence({
  record,
  entity,
  info,
  label,
  from,
  count = 5,
  readOnly,
  variant,
  studio,
  parts,
  className,
}: Omit<ElBase, 'variant'> & {
  record?: Record<string, unknown> | null;
  entity?: string;
  field?: string;
  info?: KindInfo;
  label?: string;
  /** when it first happens (a date or a date-time); default the rule's start, else today */
  from?: unknown;
  count?: number;
  readOnly?: boolean;
  variant?: RecurrenceLook;
}) {
  const look: RecurrenceLook = variant === 'panel' || variant === 'calendar' ? variant : 'sentence';
  const qc = useQueryClient();
  const id = React.useId();
  const saved = ruleOf(record?.[info?.name ?? '']);
  const [kept, setKept] = React.useState<Recurrence | null>(saved);
  const [draft, setDraft] = React.useState<Recurrence | null>(saved);
  const [editing, setEditing] = React.useState(false);
  const [state, setState] = React.useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = React.useState<string | null>(null);
  const [say, setSay] = React.useState('');
  const savedKey = JSON.stringify(saved);
  React.useEffect(() => {
    const r = ruleOf(JSON.parse(savedKey));
    setKept(r);
    setDraft(r);
  }, [savedKey]);

  const todayDay = localToday();
  const fromDay = toDay(from) ?? todayDay;
  const time = React.useMemo(() => {
    if (!from || typeof from !== 'string' || !/T\d{2}:\d{2}/.test(from)) return undefined;
    const d = new Date(from);
    return Number.isNaN(d.getTime()) ? undefined : d.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
  }, [from]);
  // what the preview shows: the rule being edited (so the dates follow each change), else the kept one
  const shown = editing || look !== 'sentence' ? draft : kept;
  const n = Math.max(1, Math.min(20, Math.round(count)));
  const next = React.useMemo(() => occurrences(shown, fromDay, { after: todayDay, max: n }), [shown, fromDay, todayDay, n]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(kept);
  const may = !readOnly && !!record?.id && !!entity && !!info;

  if (!info || !entity) return null;
  const heading = label ?? info.label;
  const sentence = (r: Recurrence | null) => (r ? recurrenceText(r) : t('kind.recurrence.never'));
  const dayText = (d: Day) => formatDay(d, { weekday: 'short', day: 'numeric', month: 'short', year: d.slice(0, 4) !== todayDay.slice(0, 4) ? 'numeric' : undefined });
  const longDay = (d: Day) => formatDay(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const save = async () => {
    if (!may || !record?.id) return;
    const prev = kept;
    // a weekly rule with no weekdays falls on the start's weekday: say so in the rule, as the server keeps it
    const body = draft ? { ...draft, start: draft.start ?? fromDay } : null;
    setKept(body);
    setState('saving');
    setError(null);
    try {
      const res = await api.update(entity, String(record.id), { [info.name]: body });
      const back = ruleOf(res?.[info.name]) ?? body;
      setKept(back);
      setDraft(back);
      setState('saved');
      setEditing(false);
      setSay(t('el.recurrence.saved'));
      void qc.invalidateQueries();
    } catch (err) {
      const why = errorMessage(err);
      setKept(prev);
      setState('error');
      setError(why);
      setSay(why);
      toast.error(why);
    }
  };
  const cancel = () => {
    setDraft(kept);
    setEditing(false);
    setError(null);
    setState('idle');
    requestAnimationFrame(() => document.getElementById(`${id}-edit`)?.focus());
  };

  const editor = (
    <div {...part('recurrence', 'editor', parts, 'grid gap-3')} aria-busy={state === 'saving' || undefined}>
      <span id={`${id}-label`} className="sr-only">
        {heading}
      </span>
      <KindControl info={{ ...info, kind: 'recurrence', type: 'json', entity }} value={draft} onChange={(x) => setDraft(ruleOf(x))} id={id} disabled={state === 'saving'} invalid={state === 'error'} describedBy={error ? `${id}-error` : undefined} />
      {draft ? (
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t('el.recurrence.starts')}</span>
          <input
            type="date"
            value={draft.start ?? fromDay}
            disabled={state === 'saving'}
            onChange={(e) => setDraft({ ...draft, start: e.target.value || undefined })}
            className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
        </label>
      ) : null}
      <div {...part('recurrence', 'actions', parts, 'flex flex-wrap items-center gap-2')}>
        <button
          type="button"
          onClick={save}
          disabled={!dirty || state === 'saving'}
          {...part('recurrence', 'save', parts, 'inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50')}
        >
          {state === 'saving' ? <Loader2Icon aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> : null}
          {state === 'saving' ? t('el.recurrence.saving') : t('el.recurrence.save')}
        </button>
        {look === 'sentence' || dirty ? (
          <button type="button" onClick={cancel} disabled={state === 'saving'} {...part('recurrence', 'cancel', parts, 'inline-flex h-9 items-center rounded-lg border border-border px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50')}>
            {look === 'sentence' ? t('el.recurrence.cancel') : t('el.recurrence.revert')}
          </button>
        ) : null}
        {dirty && state !== 'saving' ? <span className="text-xs text-muted-foreground">{t('el.recurrence.unsaved')}</span> : null}
        {state === 'saved' && !dirty ? <span className="text-xs text-success">{t('el.recurrence.saved')}</span> : null}
      </div>
      {state === 'error' && error ? (
        <p id={`${id}-error`} role="alert" {...part('recurrence', 'error', parts, 'text-xs text-danger')}>
          {error}
        </p>
      ) : null}
    </div>
  );

  /** The next dates, as a list: one per row, its weekday and date (and the time, when known). */
  const dateList = (dense: boolean) =>
    next.length ? (
      <ol aria-label={t('el.recurrence.next')} {...part('recurrence', 'dates', parts, cn('grid', dense ? 'gap-1' : 'gap-0 divide-y divide-border'))}>
        {next.map((d, i) => (
          <li key={d} {...part('recurrence', 'date', parts, cn('flex items-center gap-3', dense ? 'text-sm' : 'min-h-[var(--ds-row,3rem)] py-1.5'), d === todayDay ? 'today' : undefined)}>
            <span aria-hidden className={cn('flex size-10 shrink-0 flex-col items-center justify-center rounded-lg leading-none', i === 0 ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground', dense && 'size-8')}>
              <span className="text-[10px] font-medium uppercase">{formatDay(d, { weekday: 'short' })}</span>
              <span className={cn('font-semibold tabular-nums', dense ? 'text-xs' : 'text-sm')}>{Number(d.slice(8))}</span>
            </span>
            <span className="grid min-w-0">
              <span className="truncate text-sm font-medium text-foreground">{longDay(d)}</span>
              {time || d === todayDay ? <span className="text-xs text-muted-foreground">{[d === todayDay ? t('el.recurrence.today') : '', time ?? ''].filter(Boolean).join(' · ')}</span> : null}
            </span>
          </li>
        ))}
      </ol>
    ) : (
      <p {...part('recurrence', 'empty', parts, 'text-sm text-muted-foreground')}>{shown ? t('el.recurrence.ended') : t('el.recurrence.once')}</p>
    );

  const summary = (
    <p {...part('recurrence', 'summary', parts, 'flex min-w-0 items-start gap-2 text-sm font-medium text-foreground')}>
      <RepeatIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 break-words">{sentence(shown)}</span>
    </p>
  );

  let body: React.ReactNode;
  if (look === 'sentence') {
    body = (
      <>
        <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
          {summary}
          {may && !editing ? (
            <button
              id={`${id}-edit`}
              type="button"
              aria-expanded={false}
              aria-controls={`${id}-panel`}
              onClick={() => setEditing(true)}
              {...part('recurrence', 'edit', parts, 'inline-flex items-center gap-1 rounded text-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring')}
            >
              <PencilIcon aria-hidden className="size-3.5" />
              {kept ? t('el.recurrence.edit') : t('el.recurrence.set')}
            </button>
          ) : null}
        </div>
        {!editing && next.length ? (
          <p {...part('recurrence', 'dates', parts, 'ps-6 text-xs text-muted-foreground')}>
            {t('el.recurrence.nextShort', { dates: new Intl.ListFormat(locale(), { style: 'short', type: 'unit' }).format(next.map(dayText)) })}
          </p>
        ) : null}
        {editing ? (
          <div id={`${id}-panel`} {...part('recurrence', 'panel', parts, 'grid gap-3 rounded-lg border border-border bg-muted/30 p-[var(--ds-pad,1rem)]')}>
            {editor}
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground ds-label">{t('el.recurrence.next')}</span>
              {dateList(true)}
            </div>
          </div>
        ) : null}
      </>
    );
  } else if (look === 'panel') {
    body = (
      <div {...part('recurrence', 'panel', parts, 'grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(14rem,1fr)]')}>
        <div className="grid content-start gap-3">
          {summary}
          {may ? editor : null}
        </div>
        <section aria-labelledby={`${id}-next`} {...part('recurrence', 'preview', parts, 'grid content-start gap-2 rounded-lg bg-muted/40 p-[var(--ds-pad,1rem)]')}>
          <h3 id={`${id}-next`} className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground ds-label">
            <CalendarClockIcon aria-hidden className="size-3.5" />
            {t('el.recurrence.next')}
          </h3>
          {dateList(false)}
        </section>
      </div>
    );
  } else {
    body = (
      <>
        {summary}
        <MonthGrid rule={shown} first={fromDay} parts={parts} editable={may && !!shown} onSkip={(d, skip) => {
          if (!draft) return;
          const except = skip ? [...new Set([...(draft.except ?? []), d])].sort() : (draft.except ?? []).filter((x) => x !== d);
          setDraft({ ...draft, except: except.length ? except : undefined });
          setSay(skip ? t('el.recurrence.skippedDay', { day: longDay(d) }) : t('el.recurrence.restoredDay', { day: longDay(d) }));
        }} />
        {may ? editor : null}
      </>
    );
  }

  return (
    <div role="group" aria-labelledby={`${id}-title`} data-variant={look} {...part('recurrence', 'root', parts, cn('grid min-w-0 gap-3', className), readOnly ? 'readonly' : state === 'saving' ? 'saving' : state === 'error' ? 'error' : undefined)} data-studio={studio}>
      <span id={`${id}-title`} {...part('recurrence', 'label', parts, 'inline-flex items-center gap-1.5 text-sm font-medium text-foreground')}>
        <CalendarRangeIcon aria-hidden className="size-4 text-muted-foreground" />
        {heading}
      </span>
      {body}
      {!record?.id && !readOnly ? <p className="text-xs text-muted-foreground">{t('el.recurrence.noRecord')}</p> : null}
      <p aria-live="polite" {...part('recurrence', 'live', parts, 'sr-only')}>
        {say}
      </p>
    </div>
  );
}

/** A month with the rule's days marked; a marked (or skipped) day can be skipped or put back when editable. */
function MonthGrid({ rule, first, parts, editable, onSkip }: { rule: Recurrence | null; first: Day; parts?: Record<string, string>; editable: boolean; onSkip: (d: Day, skip: boolean) => void }) {
  const todayDay = localToday();
  const [month, setMonth] = React.useState<Day>(() => monthStart(rule?.start && rule.start > todayDay ? rule.start : todayDay));
  const [focus, setFocus] = React.useState<Day>(() => (todayDay.slice(0, 7) === month.slice(0, 7) ? todayDay : month));
  const gridRef = React.useRef<HTMLTableElement>(null);
  const back = (dayDate(month).getUTCDay() - weekStart() + 7) % 7;
  const gridStart = addDays(month, -back);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const end = cells[cells.length - 1];
  // every day the rule falls on in view, skipped ones too (to put them back)
  const plain = React.useMemo(() => (rule ? new Set(occurrences({ ...rule, except: undefined }, first, { after: gridStart, before: end, max: 60 })) : new Set<Day>()), [rule, first, gridStart, end]);
  const skipped = new Set(rule?.except ?? []);
  const weekdays = Array.from({ length: 7 }, (_, i) => addDays(gridStart, i));
  const moveTo = (d: Day) => {
    if (d.slice(0, 7) !== month.slice(0, 7)) setMonth(monthStart(d));
    setFocus(d);
    requestAnimationFrame(() => gridRef.current?.querySelector<HTMLElement>(`[data-day="${d}"]`)?.focus());
  };
  const onKeys = (e: React.KeyboardEvent) => {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in step) {
      e.preventDefault();
      moveTo(addDays(focus, step[e.key]));
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      const m = addMonths(month, e.key === 'PageDown' ? 1 : -1);
      setMonth(m);
      moveTo(m);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const wd = (dayDate(focus).getUTCDay() - weekStart() + 7) % 7;
      moveTo(addDays(focus, e.key === 'Home' ? -wd : 6 - wd));
    }
  };
  const title = dayDate(month).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const marked = cells.filter((d) => d.slice(0, 7) === month.slice(0, 7) && plain.has(d) && !skipped.has(d)).length;
  return (
    <div {...part('recurrence', 'calendar', parts, 'grid w-full max-w-sm gap-2 rounded-lg border border-border bg-card p-3')}>
      <div {...part('recurrence', 'nav', parts, 'flex items-center gap-1')}>
        <button type="button" onClick={() => setMonth((m) => addMonths(m, -1))} aria-label={t('el.recurrence.prevMonth')} className="inline-flex size-8 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
        </button>
        <h3 aria-live="polite" className="min-w-0 flex-1 text-center text-sm font-semibold">
          {title}
          <span className="sr-only">{`, ${tn('el.recurrence.inMonth', marked)}`}</span>
        </h3>
        <button type="button" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label={t('el.recurrence.nextMonth')} className="inline-flex size-8 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" />
        </button>
      </div>
      <table ref={gridRef} role="grid" aria-label={title} onKeyDown={onKeys} className="w-full table-fixed border-collapse text-center text-sm">
        <thead>
          <tr>
            {weekdays.map((d) => (
              <th key={d} scope="col" abbr={formatDay(d, { weekday: 'long' })} className="pb-1 text-[11px] font-medium text-muted-foreground">
                {formatDay(d, { weekday: 'narrow' })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 6 }, (_, w) => (
            <tr key={w}>
              {cells.slice(w * 7, w * 7 + 7).map((d) => {
                const inMonth = d.slice(0, 7) === month.slice(0, 7);
                const hit = plain.has(d);
                const off = hit && skipped.has(d);
                const on = hit && !off;
                const past = d < todayDay;
                const name = `${formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}${on ? `, ${t('el.recurrence.repeats')}` : off ? `, ${t('el.recurrence.skipped')}` : ''}`;
                return (
                  <td key={d} role="gridcell" aria-selected={on} className="p-0.5">
                    <button
                      type="button"
                      data-day={d}
                      tabIndex={d === focus ? 0 : -1}
                      aria-label={name}
                      aria-disabled={!editable || !hit || undefined}
                      title={editable && hit ? (off ? t('el.recurrence.restore') : t('el.recurrence.skip')) : undefined}
                      onFocus={() => setFocus(d)}
                      onClick={() => editable && hit && onSkip(d, !off)}
                      {...part(
                        'recurrence',
                        'day',
                        parts,
                        cn(
                          'mx-auto flex size-9 items-center justify-center rounded-full text-sm tabular-nums outline-none transition focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
                          !inMonth && 'text-muted-foreground/50',
                          on && 'bg-primary font-semibold text-primary-foreground',
                          on && past && 'opacity-60',
                          off && 'text-muted-foreground line-through decoration-2 ring-1 ring-inset ring-border',
                          !hit && d === todayDay && 'ring-1 ring-inset ring-primary',
                          editable && hit ? 'cursor-pointer hover:opacity-80' : 'cursor-default',
                        ),
                        on ? 'repeat' : off ? 'skipped' : d === todayDay ? 'today' : undefined,
                      )}
                    >
                      {Number(d.slice(8))}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div {...part('recurrence', 'legend', parts, 'flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground')}>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-full bg-primary" />
          {t('el.recurrence.repeats')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-full ring-1 ring-inset ring-border" />
          {t('el.recurrence.skipped')}
        </span>
        {editable ? <span>{t('el.recurrence.skipHint')}</span> : null}
      </div>
    </div>
  );
}
