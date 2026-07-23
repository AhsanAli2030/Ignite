/**
 * Calendar — interactive template module (mock seam).
 * Month grid with event chips, per-day popovers, and add-event dialog.
 * Data via /api/mock/calendar.
 */

import { CalendarView } from './calendar-view';

export default function CalendarPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">Apps · Schedule</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Calendar</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Click any day to see its events or add one. Navigate months with the arrows.
        </p>
      </div>
      <CalendarView />
    </div>
  );
}
