'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PageHeader, StatTile } from '@/components/common';
import { Gauge } from '@/components/charts/gauge';
import { ProgressBar } from '@/components/charts/progress-bar';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthStore } from '@/lib/stores';
import { useCalendar, useCalendarMutation } from './use-attendance';
import { formatMinutes } from '@/lib/time';
import { cn } from '@/lib/utils';
import type { CalendarDay } from '@/lib/attendance/schemas';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n: number) => String(n).padStart(2, '0');

function defaultDay(date: string, dow: number): CalendarDay {
  const weekend = dow === 0 || dow === 6;
  return { date, isWorkingDay: !weekend, expectedMinutes: weekend ? null : 480, holidayName: null };
}

export function CalendarContent() {
  const isAdmin = useAuthStore((s) => s.user?.roles?.includes('ADMIN')) ?? false;
  const [ym, setYm] = useState({ year: 2026, month: 7 }); // 1-based month

  const from = `${ym.year}-${pad(ym.month)}-01`;
  const lastDay = new Date(Date.UTC(ym.year, ym.month, 0)).getUTCDate();
  const to = `${ym.year}-${pad(ym.month)}-${pad(lastDay)}`;

  const { data: fetched, isLoading } = useCalendar(from, to);
  const upsert = useCalendarMutation();
  const [editing, setEditing] = useState<CalendarDay | null>(null);

  const byDate = useMemo(() => {
    const m = new Map<string, CalendarDay>();
    (fetched ?? []).forEach((d) => m.set(d.date, d));
    return m;
  }, [fetched]);

  const cells = useMemo(() => {
    const out: (CalendarDay & { dow: number })[] = [];
    for (let day = 1; day <= lastDay; day++) {
      const date = `${ym.year}-${pad(ym.month)}-${pad(day)}`;
      const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
      out.push({ ...(byDate.get(date) ?? defaultDay(date, dow)), dow });
    }
    return out;
  }, [byDate, lastDay, ym]);

  const leading = cells.length ? (cells[0].dow + 6) % 7 : 0; // Monday-first offset

  const summary = useMemo(() => {
    const working = cells.filter((c) => c.isWorkingDay);
    const holidays = cells.filter((c) => c.holidayName);
    const requiredMinutes = working.reduce((s, c) => s + (c.expectedMinutes ?? 480), 0);
    return { workingDays: working.length, holidays: holidays.length, requiredMinutes, totalDays: cells.length };
  }, [cells]);

  const shiftMonth = (delta: number) => {
    setYm((p) => {
      const m = p.month + delta;
      if (m < 1) return { year: p.year - 1, month: 12 };
      if (m > 12) return { year: p.year + 1, month: 1 };
      return { year: p.year, month: m };
    });
  };

  const save = async (patch: Partial<Omit<CalendarDay, 'date'>>) => {
    if (!editing) return;
    try {
      await upsert.mutateAsync({ date: editing.date, patch });
      toast.success('Calendar updated');
    } catch {
      toast.error('Could not update day');
    }
    setEditing(null);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Calendar"
        description="Required-hours and holiday calendar. All required-hours computations derive from this."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon-sm" onClick={() => shiftMonth(-1)}><ChevronLeft className="h-4 w-4" /></Button>
            <span className="min-w-[9rem] text-center text-[15px] font-bold">{MONTHS[ym.month - 1]} {ym.year}</span>
            <Button variant="outline" size="icon-sm" onClick={() => shiftMonth(1)}><ChevronRight className="h-4 w-4" /></Button>
          </div>
        }
      />

      <div className="space-y-6 p-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile
            label="Working days"
            value={summary.workingDays}
            tone="positive"
            hint={`of ${summary.totalDays} days`}
            viz={<ProgressBar value={summary.workingDays} max={summary.totalDays} color="var(--chart-2)" />}
          />
          <StatTile label="Holidays" value={summary.holidays} hint="this month" viz={<ProgressBar value={summary.holidays} max={summary.totalDays} color="var(--chart-4)" />} />
          <StatTile
            label="Required / employee"
            value={formatMinutes(summary.requiredMinutes)}
            hint="working days × committed"
            viz={<ProgressBar value={summary.requiredMinutes} max={summary.totalDays * 480} color="var(--chart-1)" />}
          />
          <div className="flex flex-col rounded-md border bg-card p-4">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-muted-foreground">Coverage</span>
            <div className="mt-auto flex items-end justify-center pt-2">
              <div className="w-full max-w-[150px]">
                <Gauge
                  value={summary.workingDays}
                  max={summary.totalDays}
                  centerValue={summary.workingDays}
                  centerLabel={`of ${summary.totalDays}`}
                  color="var(--chart-2)"
                />
              </div>
            </div>
          </div>
        </div>

        {isLoading ? (
          <Skeleton className="h-96 w-full" />
        ) : (
          <div className="rounded-md border">
            <div className="grid grid-cols-7 border-b bg-muted/40 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              {WEEKDAYS.map((d) => <div key={d} className="px-2 py-2 text-center">{d}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: leading }).map((_, i) => <div key={`b${i}`} className="min-h-[84px] border-b border-r bg-muted/20" />)}
              {cells.map((c) => (
                <DayCell key={c.date} day={c} editable={isAdmin} onClick={() => isAdmin && setEditing(c)} />
              ))}
            </div>
          </div>
        )}

        <Legend />
      </div>

      {editing && (
        <EditDayDialog key={editing.date} day={editing} open onOpenChange={(o) => !o && setEditing(null)} onSave={save} saving={upsert.isPending} />
      )}
    </div>
  );
}

function DayCell({ day, editable, onClick }: { day: CalendarDay; editable: boolean; onClick: () => void }) {
  const dayNum = Number(day.date.slice(8));
  const state = day.holidayName ? 'holiday' : day.isWorkingDay ? 'working' : 'off';
  const accent = state === 'holiday' ? 'border-l-attention' : state === 'working' ? 'border-l-success' : 'border-l-transparent';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!editable}
      className={cn(
        'min-h-[84px] border-b border-r border-l-2 p-2 text-left transition-colors',
        accent,
        state === 'off' && 'bg-muted/20',
        editable && 'hover:bg-accent',
        !editable && 'cursor-default',
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold tabular-nums">{dayNum}</span>
      </div>
      {state === 'working' && (
        <span className="mt-1 inline-block text-[12px] tabular-nums text-muted-foreground">{formatMinutes(day.expectedMinutes ?? 480)}</span>
      )}
      {state === 'holiday' && (
        <span className="mt-1 line-clamp-2 text-[12px] font-medium text-attention">{day.holidayName}</span>
      )}
      {state === 'off' && <span className="mt-1 inline-block text-[12px] text-muted-foreground">Off</span>}
    </button>
  );
}

function EditDayDialog({
  day, open, onOpenChange, onSave, saving,
}: {
  day: CalendarDay;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSave: (patch: Partial<Omit<CalendarDay, 'date'>>) => void;
  saving: boolean;
}) {
  // Remounted per day via `key` at the call site, so initial state = the day's values.
  const [isWorkingDay, setWorking] = useState(day.isWorkingDay);
  const [hours, setHours] = useState(day.expectedMinutes ? String(day.expectedMinutes / 60) : '8');
  const [holidayName, setHolidayName] = useState(day.holidayName ?? '');

  const submit = () => {
    const name = holidayName.trim();
    onSave({
      isWorkingDay: name ? false : isWorkingDay,
      expectedMinutes: name || !isWorkingDay ? null : Math.round(Number(hours || '0') * 60),
      holidayName: name || null,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{day.date}</DialogTitle>
          <DialogDescription>Set the working status and required hours for this day.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-md border p-3">
            <Label>Working day</Label>
            <Switch checked={isWorkingDay} onCheckedChange={setWorking} disabled={!!holidayName.trim()} />
          </div>
          <div className="space-y-1.5">
            <Label>Expected hours</Label>
            <Input type="number" step="0.5" min="0" value={hours} disabled={!isWorkingDay || !!holidayName.trim()} onChange={(e) => setHours(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Holiday name</Label>
            <Input placeholder="e.g. Founder's Day" value={holidayName} onChange={(e) => setHolidayName(e.target.value)} />
            <p className="text-[12px] text-muted-foreground">Naming a holiday marks the day non-working.</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Legend() {
  const items = [
    { color: '#27a644', label: 'Working day' },
    { color: '#f2994a', label: 'Holiday' },
    { color: '#4a4d55', label: 'Non-working' },
  ];
  return (
    <div className="flex flex-wrap gap-4 text-[13px] text-muted-foreground">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}
