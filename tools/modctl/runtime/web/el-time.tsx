'use client';

/**
 * Kit element `timeTracker`: time spent, kept as records of an entity with a day and a number of minutes (a time
 * entry). `bar` and `card` time one record (a task): Start, a clock that runs on the server's time, a note, Stop saves
 * the entry. One timer runs at a time in the whole app and survives a reload or another page (it is kept in the
 * browser, started at the server's moment). `timesheet` is the reader's week: a row per record, a column per day,
 * totals each way, the weeks around it, and Log time for an entry typed in.
 */
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Loader2, Play, Plus, Square, Timer } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { part, type ElBase } from './el-kit';
import { EntityForm } from './forms';
import { useLive } from './live';
import { hasAny, relatedLabel, SPEC } from './spec';
import { t } from './text';
import { useRoles } from './ui';

export interface TimeFields {
  date: string;
  minutes: string;
  /** what the field counts: minutes (an int) or seconds (a duration) */
  unit: 'minutes' | 'seconds';
  for?: string;
  forKey?: string;
  person?: string;
  personKey?: string;
  note?: string;
}

interface Running {
  app: string;
  entity: string;
  forId: string;
  forLabel: string;
  /** the server's moment it started (ms) */
  startedAt: number;
  note: string;
  href: string;
}

const KEY = `cc-timer:${SPEC.app.name}`;
const CHANGED = 'cc-timer-changed';

function readRunning(): Running | null {
  if (typeof window === 'undefined') return null;
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Running | null;
    return r && typeof r.startedAt === 'number' ? r : null;
  } catch {
    return null;
  }
}

function writeRunning(r: Running | null) {
  if (r) localStorage.setItem(KEY, JSON.stringify(r));
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(CHANGED));
}

/** The timer running in this app (any page, any tab), kept in step everywhere. */
function useRunning(): Running | null {
  const [r, setR] = React.useState<Running | null>(null);
  React.useEffect(() => {
    const sync = () => setR(readRunning());
    sync();
    window.addEventListener(CHANGED, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CHANGED, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return r;
}

/** How far the server's clock is ahead of this device's (ms): a timer never trusts the device's own clock. */
function useServerOffset(): number | undefined {
  const q = useQuery({
    queryKey: ['server-time'],
    queryFn: async () => {
      const sent = Date.now();
      const { now } = await api.serverTime();
      const back = Date.now();
      return new Date(now).getTime() - (sent + back) / 2;
    },
    staleTime: 10 * 60_000,
    retry: 1,
  });
  return q.data ?? (q.isError ? 0 : undefined);
}

function useTick(on: boolean): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return now;
}

/** The day (yyyy-MM-dd) a moment falls on in the app's time zone. */
function dayOf(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SPEC.app.timezone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/** Minutes as people say them: "45 min", "2 h", "1 h 05". */
export function minutesText(min: number): string {
  const m = Math.round(min);
  if (m < 60) return t('el.time.min', { n: String(m) });
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? t('el.time.hm', { h: String(h), m: String(r).padStart(2, '0') }) : t('el.time.h', { h: String(h) });
}

const asMinutes = (v: unknown, unit: TimeFields['unit']) => (typeof v === 'number' ? (unit === 'seconds' ? v / 60 : v) : Number(v) || 0);

export function ElTimeTracker({ v, variant = 'bar', studio, parts, className, entity, record, title, fields }: ElBase & { entity: string; record?: { id?: unknown } | null; title?: string; fields: TimeFields }) {
  if (variant === 'timesheet') return <Timesheet v={v} studio={studio} parts={parts} className={className} entity={entity} title={title} fields={fields} />;
  return <TimerFor v={v} variant={variant} studio={studio} parts={parts} className={className} entity={entity} record={record} title={title} fields={fields} />;
}

function TimerFor({ v, variant, studio, parts, className, entity, record, title, fields }: ElBase & { entity: string; record?: { id?: unknown } | null; title?: string; fields: TimeFields }) {
  const qc = useQueryClient();
  const roles = useRoles();
  const running = useRunning();
  const offset = useServerOffset();
  const now = useTick(!!running) + (offset ?? 0);
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState('');
  const id = record?.id ? String(record.id) : undefined;
  const spec = SPEC.entities[entity];
  const forSpec = fields.for ? SPEC.entities[spec?.fields[fields.for]?.target ?? ''] : undefined;
  const label = forSpec && record ? (forSpec.labelFields.map((f) => (record as Record<string, unknown>)[f]).filter(Boolean).join(' · ') || forSpec.label) : '';
  const mine = running && running.entity === entity && running.forId === id;
  React.useEffect(() => {
    if (mine) setNote(running!.note);
  }, [mine, running]);
  // today's time on this record (the reader's), and everyone's in all
  const today = offset === undefined ? undefined : dayOf(Date.now() + offset);
  const q = useQuery({
    queryKey: ['time', entity, id, today, v.user?.id],
    queryFn: () => api.list(entity, { [fields.forKey!]: id, ...(fields.personKey ? { [fields.personKey]: v.user!.id } : {}), from: today, to: today, rangeBy: fields.date, limit: 200 }),
    enabled: !!id && !!fields.forKey && !!today && (!fields.personKey || !!v.user?.id),
  });
  const all = useQuery({ queryKey: ['time-sum', entity, id], queryFn: () => api.summary(entity, { [fields.forKey!]: id }), enabled: !!id && !!fields.forKey, retry: false });
  useLive(id ? `entity:${entity}` : null, () => {
    void q.refetch();
    void all.refetch();
  });
  if (!id || !spec) return null;
  const may = hasAny(roles, spec.access.create);
  const myToday = (q.data?.data ?? []).filter((r) => !fields.personKey || r[fields.personKey] === v.user?.id).reduce((s, r) => s + asMinutes(r[fields.minutes], fields.unit), 0);
  const total = asMinutes(all.data?.sum?.[fields.minutes], fields.unit);
  const elapsed = mine ? now - running!.startedAt : 0;

  const start = () => {
    if (offset === undefined) return;
    if (running && !mine) {
      toast.warning(t('el.time.otherRunning', { what: running.forLabel }));
      return;
    }
    writeRunning({ app: SPEC.app.name, entity, forId: id, forLabel: label, startedAt: Date.now() + offset, note, href: window.location.pathname });
  };
  const stop = async () => {
    if (!running || offset === undefined) return;
    setBusy(true);
    const end = Date.now() + offset;
    const ms = end - running.startedAt;
    const amount = fields.unit === 'seconds' ? Math.max(60, Math.round(ms / 1000)) : Math.max(1, Math.round(ms / 60_000));
    try {
      await api.create(entity, {
        [fields.date]: dayOf(running.startedAt),
        [fields.minutes]: amount,
        ...(fields.forKey ? { [fields.forKey]: running.forId } : {}),
        ...(fields.note && note.trim() ? { [fields.note]: note.trim() } : {}),
      });
      writeRunning(null);
      setNote('');
      toast.success(t('el.time.logged', { time: minutesText(fields.unit === 'seconds' ? amount / 60 : amount), what: running.forLabel || spec.label }));
      await qc.invalidateQueries({ queryKey: ['time'] });
      await qc.invalidateQueries({ queryKey: ['time-sum'] });
      await qc.invalidateQueries({ queryKey: ['view'] });
      await qc.invalidateQueries({ queryKey: ['load'] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const keepNote = (x: string) => {
    setNote(x);
    if (mine) writeRunning({ ...running!, note: x });
  };

  const startBtn = (
    <button
      type="button"
      onClick={start}
      disabled={!may || offset === undefined}
      aria-label={t('el.time.startFor', { what: label || spec.label })}
      {...part('timeTracker', 'start', parts, 'inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50')}
    >
      <Play className="h-4 w-4" aria-hidden /> {t('el.time.start')}
    </button>
  );
  const stopBtn = (
    <button
      type="button"
      onClick={() => void stop()}
      disabled={busy}
      aria-label={t('el.time.stopFor', { what: label || spec.label })}
      {...part('timeTracker', 'stop', parts, 'inline-flex h-9 items-center gap-2 rounded-lg bg-danger px-3 text-sm font-medium text-white outline-none hover:bg-danger/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60')}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Square className="h-3.5 w-3.5 fill-current" aria-hidden />} {t('el.time.stop')}
    </button>
  );
  const clockEl = (
    <span
      role="timer"
      aria-label={t('el.time.running')}
      {...part('timeTracker', 'clock', parts, cn('font-mono tabular-nums', variant === 'card' ? 'text-4xl font-semibold tracking-tight' : 'text-lg font-semibold', mine ? 'text-foreground' : 'text-muted-foreground'))}
    >
      {clock(elapsed)}
      {/* a screen reader hears each new minute, not each second */}
      <span className="sr-only" aria-live="polite">
        {mine ? minutesText(Math.floor(elapsed / 60_000)) : ''}
      </span>
    </span>
  );
  const noteEl = fields.note ? (
    <input
      value={note}
      onChange={(e) => keepNote(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && mine) void stop();
      }}
      placeholder={t('el.time.notePlaceholder')}
      aria-label={t('el.time.note')}
      {...part('timeTracker', 'note', parts, 'h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring')}
    />
  ) : null;
  const totals = (
    <span {...part('timeTracker', 'totals', parts, 'flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground')}>
      <span>
        {t('el.time.youToday')} <strong className="font-semibold tabular-nums text-foreground">{minutesText(myToday)}</strong>
      </span>
      <span>
        {t('el.time.allTime')} <strong className="font-semibold tabular-nums text-foreground">{minutesText(total)}</strong>
      </span>
    </span>
  );
  const elsewhere = running && !mine ? (
    <p className="text-xs text-muted-foreground">
      {t('el.time.otherRunning', { what: running.forLabel })}{' '}
      <a href={running.href} className="font-medium text-foreground underline underline-offset-4">
        {t('el.time.goThere')}
      </a>
    </p>
  ) : null;

  if (variant === 'card') {
    return (
      <section aria-label={title ?? t('el.time.title')} data-variant="card" {...part('timeTracker', 'root', parts, cn('grid gap-4 rounded-2xl border border-border bg-card p-5', className))} data-studio={studio}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Timer className="h-4 w-4 text-muted-foreground" aria-hidden /> {title ?? t('el.time.title')}
          </h2>
          {totals}
        </div>
        <div className="grid justify-items-center gap-3 rounded-xl bg-muted/50 px-4 py-6">
          {clockEl}
          {mine ? stopBtn : startBtn}
        </div>
        {noteEl && <div className="flex">{noteEl}</div>}
        {elsewhere}
      </section>
    );
  }
  return (
    <section aria-label={title ?? t('el.time.title')} data-variant="bar" {...part('timeTracker', 'root', parts, cn('grid gap-2', className))} data-studio={studio}>
      <div className={cn('flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2', mine ? 'border-primary/40 bg-primary-soft' : 'border-border bg-card')}>
        {mine ? stopBtn : startBtn}
        {clockEl}
        {noteEl}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {totals}
        {elsewhere}
      </div>
    </section>
  );
}

/** Monday of the week a day is in (yyyy-MM-dd, read as a calendar day). */
function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function Timesheet({ v, studio, parts, className, entity, title, fields }: ElBase & { entity: string; title?: string; fields: TimeFields }) {
  const roles = useRoles();
  const offset = useServerOffset();
  const today = dayOf(Date.now() + (offset ?? 0));
  const [week, setWeek] = React.useState(() => mondayOf(today));
  const [logging, setLogging] = React.useState(false);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const spec = SPEC.entities[entity];
  const q = useQuery({
    queryKey: ['time', entity, 'week', week, v.user?.id],
    queryFn: () => api.list(entity, { ...(fields.personKey ? { [fields.personKey]: v.user!.id } : {}), from: week, to: days[6], rangeBy: fields.date, limit: 500 }),
    enabled: !fields.personKey || !!v.user?.id,
  });
  useLive(`entity:${entity}`, () => void q.refetch());
  if (!spec) return null;
  const rows = (q.data?.data ?? []).filter((r) => !fields.personKey || r[fields.personKey] === v.user?.id);
  // one row per record the time was for
  const groups = new Map<string, { label: string; byDay: Record<string, number> }>();
  for (const r of rows) {
    const key = fields.forKey ? String(r[fields.forKey] ?? '') : '';
    const label = fields.for ? relatedLabel(spec, fields.for, r[fields.for]) || t('el.time.other') : spec.plural;
    const g = groups.get(key) ?? { label, byDay: {} };
    const day = String(r[fields.date] ?? '').slice(0, 10);
    g.byDay[day] = (g.byDay[day] ?? 0) + asMinutes(r[fields.minutes], fields.unit);
    groups.set(key, g);
  }
  const list = [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
  const dayTotal = (d: string) => list.reduce((s, g) => s + (g.byDay[d] ?? 0), 0);
  const weekTotal = days.reduce((s, d) => s + dayTotal(d), 0);
  const fmtDay = new Intl.DateTimeFormat(SPEC.app.locale, { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
  const fmtRange = new Intl.DateTimeFormat(SPEC.app.locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const range = `${fmtRange.format(new Date(`${week}T00:00:00Z`))} – ${fmtRange.format(new Date(`${days[6]}T00:00:00Z`))}`;
  const cell = (m: number) => (m ? minutesText(m) : <span className="text-muted-foreground/60">—</span>);
  const arrow = 'flex h-8 w-8 items-center justify-center rounded-md border border-input bg-background outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <section aria-label={title ?? t('el.time.sheet')} data-variant="timesheet" {...part('timeTracker', 'root', parts, cn('grid min-w-0 gap-3', className))} data-studio={studio}>
      <div {...part('timeTracker', 'week', parts, 'flex flex-wrap items-center gap-2')}>
        <h2 className="mr-auto text-sm font-semibold">{title ?? t('el.time.sheet')}</h2>
        <button type="button" onClick={() => setWeek(addDays(week, -7))} aria-label={t('el.time.prevWeek')} className={arrow}>
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        <span className="min-w-[9rem] text-center text-sm tabular-nums" aria-live="polite">
          {range}
        </span>
        <button type="button" onClick={() => setWeek(addDays(week, 7))} aria-label={t('el.time.nextWeek')} className={arrow}>
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
        {week !== mondayOf(today) && (
          <button type="button" onClick={() => setWeek(mondayOf(today))} className="h-8 rounded-md px-2 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            {t('el.time.thisWeek')}
          </button>
        )}
        {hasAny(roles, spec.access.create) && (
          <button type="button" onClick={() => setLogging(true)} {...part('timeTracker', 'log', parts, 'inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring')}>
            <Plus className="h-4 w-4" aria-hidden /> {t('el.time.log')}
          </button>
        )}
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table {...part('timeTracker', 'grid', parts, 'w-full min-w-[40rem] text-sm')}>
          <caption className="sr-only">{t('el.time.caption', { range })}</caption>
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {fields.for ? (spec.fields[fields.for]?.label ?? '') : ''}
              </th>
              {days.map((d) => (
                <th key={d} scope="col" className={cn('px-2 py-2 text-right font-medium', d === today && 'text-foreground')} aria-current={d === today ? 'date' : undefined}>
                  {fmtDay.format(new Date(`${d}T00:00:00Z`))}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('el.time.total')}
              </th>
            </tr>
          </thead>
          <tbody>
            {q.isLoading ? (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-4 w-4 animate-spin" aria-label={t('common.loading')} />
                </td>
              </tr>
            ) : list.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">
                  {t('el.time.empty')}
                </td>
              </tr>
            ) : (
              list.map((g) => (
                <tr key={g.label} className="border-b border-border/60 last:border-0">
                  <th scope="row" className="max-w-[16rem] truncate px-3 py-2 text-left font-medium">
                    {g.label}
                  </th>
                  {days.map((d) => (
                    <td key={d} className={cn('px-2 py-2 text-right tabular-nums', d === today && 'bg-muted/40')}>
                      {cell(g.byDay[d] ?? 0)}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{minutesText(days.reduce((s, d) => s + (g.byDay[d] ?? 0), 0))}</td>
                </tr>
              ))
            )}
          </tbody>
          {list.length > 0 && (
            <tfoot>
              <tr className="border-t border-border bg-muted/40 font-semibold">
                <th scope="row" className="px-3 py-2 text-left">
                  {t('el.time.total')}
                </th>
                {days.map((d) => (
                  <td key={d} className="px-2 py-2 text-right tabular-nums">
                    {cell(dayTotal(d))}
                  </td>
                ))}
                <td className="px-3 py-2 text-right tabular-nums">{minutesText(weekTotal)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Dialog open={logging} onOpenChange={setLogging}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('el.time.log')}</DialogTitle>
            <DialogDescription>{t('el.time.logHint')}</DialogDescription>
          </DialogHeader>
          {logging && <EntityForm entity={spec} given={{ [fields.date]: today }} onCancel={() => setLogging(false)} onSaved={() => setLogging(false)} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}
