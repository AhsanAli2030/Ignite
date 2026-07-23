'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { AddEventInput, CalEvent, EventCategory } from '@/lib/mock/calendar/schema';
import { AddEventDialog } from './add-event-dialog';

const KEY = ['calendar'] as const;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const categoryChip: Record<EventCategory, string> = {
  work: 'bg-primary-soft text-primary',
  meeting: 'bg-blue-500/15 text-blue-600 dark:bg-blue-400/15 dark:text-blue-300',
  personal: 'bg-emerald-500/15 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300',
  reminder: 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
};

const categoryDot: Record<EventCategory, string> = {
  work: 'bg-primary',
  meeting: 'bg-blue-500 dark:bg-blue-400',
  personal: 'bg-emerald-500 dark:bg-emerald-400',
  reminder: 'bg-amber-500 dark:bg-amber-400',
};

async function fetchEvents(): Promise<CalEvent[]> {
  const res = await fetch('/api/mock/calendar');
  if (!res.ok) throw new Error('Failed to load events');
  return res.json();
}

export function CalendarView() {
  const queryClient = useQueryClient();
  const { data: events = [] } = useQuery({ queryKey: KEY, queryFn: fetchEvents });

  const [viewDate, setViewDate] = React.useState<Date>(() => new Date());
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [dialogDate, setDialogDate] = React.useState<string>(() => format(new Date(), 'yyyy-MM-dd'));

  const add = useMutation({
    mutationFn: async (input: AddEventInput): Promise<CalEvent[]> => {
      const res = await fetch('/api/mock/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      return res.json();
    },
    onSuccess: (server) => queryClient.setQueryData(KEY, server),
  });

  const monthStart = startOfMonth(viewDate);
  const days = eachDayOfInterval({
    start: startOfWeek(monthStart, { weekStartsOn: 0 }),
    end: endOfWeek(endOfMonth(viewDate), { weekStartsOn: 0 }),
  });

  const eventsByDay = React.useMemo(() => {
    const map = new Map<string, CalEvent[]>();
    for (const e of events) {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }
    return map;
  }, [events]);

  const openAdd = (date: string) => {
    setDialogDate(date);
    setDialogOpen(true);
  };

  return (
    <div className="rounded-xl border border-border bg-card shadow-[var(--shadow-sm)]">
      {/* toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="min-w-44 text-lg font-semibold tracking-tight">{format(viewDate, 'MMMM yyyy')}</h2>
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => setViewDate((d) => addMonths(d, -1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => setViewDate((d) => addMonths(d, 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setViewDate(new Date())}>
            Today
          </Button>
        </div>
        <Button size="sm" className="gap-1.5" onClick={() => openAdd(format(new Date(), 'yyyy-MM-dd'))}>
          <Plus className="h-4 w-4" />
          Add event
        </Button>
      </div>

      {/* weekday header */}
      <div className="grid grid-cols-7 border-b border-border">
        {WEEKDAYS.map((d) => (
          <div key={d} className="px-2 py-2 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
            {d}
          </div>
        ))}
      </div>

      {/* day grid */}
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const key = format(day, 'yyyy-MM-dd');
          const dayEvents = eventsByDay.get(key) ?? [];
          const inMonth = isSameMonth(day, viewDate);
          const today = isToday(day);
          return (
            <Popover key={key}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    'flex min-h-24 flex-col gap-1 border-b border-r border-border p-1.5 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary',
                    !inMonth && 'bg-card-raised/30 text-faint'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs',
                      today && 'bg-primary font-semibold text-primary-foreground',
                      !today && inMonth && 'text-foreground',
                    )}
                  >
                    {format(day, 'd')}
                  </span>
                  <span className="flex flex-col gap-0.5">
                    {dayEvents.slice(0, 2).map((e) => (
                      <span
                        key={e.id}
                        className={cn('truncate rounded px-1 py-0.5 text-[10px] font-medium', categoryChip[e.category])}
                      >
                        {e.time ? `${e.time} ` : ''}
                        {e.title}
                      </span>
                    ))}
                    {dayEvents.length > 2 && (
                      <span className="px-1 text-[10px] text-muted-foreground">+{dayEvents.length - 2} more</span>
                    )}
                  </span>
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-64 p-0">
                <div className="flex items-center justify-between border-b border-border px-3 py-2">
                  <p className="text-sm font-semibold">{format(day, 'EEEE, MMM d')}</p>
                </div>
                <div className="max-h-64 space-y-1 overflow-y-auto p-2">
                  {dayEvents.length === 0 ? (
                    <p className="px-1 py-3 text-center text-xs text-muted-foreground">No events</p>
                  ) : (
                    dayEvents.map((e) => (
                      <div key={e.id} className="flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-accent">
                        <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', categoryDot[e.category])} />
                        <div className="min-w-0">
                          <p className="truncate text-sm">{e.title}</p>
                          <p className="font-mono text-[11px] capitalize text-muted-foreground">
                            {e.time ? `${e.time} · ` : ''}
                            {e.category}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="border-t border-border p-2">
                  <Button variant="ghost" size="sm" className="w-full justify-start gap-1.5" onClick={() => openAdd(key)}>
                    <Plus className="h-4 w-4" />
                    Add event
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          );
        })}
      </div>

      <AddEventDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        initialDate={dialogDate}
        onAdd={(input) => add.mutate(input)}
      />
    </div>
  );
}
