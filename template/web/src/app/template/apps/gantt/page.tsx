/**
 * Gantt — interactive project timeline template module (mock seam).
 * Sprint groups + backlog, drag-to-schedule bars, dependency arrows, zoom.
 * Data via /api/mock/gantt. Ported from the Workplace Central projects view.
 */

import { GanttView } from './gantt-view';

export default function GanttPage() {
  return (
    <div className="px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">Apps · Planning</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Gantt</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          CodeCraft UI v2.4 — sprints, dependencies, and schedule at a glance.
        </p>
      </div>
      <GanttView />
    </div>
  );
}
