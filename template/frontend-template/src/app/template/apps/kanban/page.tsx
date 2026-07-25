/**
 * Kanban board — interactive template module (mock seam).
 * Drag cards between columns; add cards inline. Data via /api/mock/kanban.
 */

import { KanbanBoard } from './board';

export default function KanbanPage() {
  return (
    <div className="px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">Apps · Board</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Kanban</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Drag cards between columns to update their status. Add cards inline.
        </p>
      </div>
      <KanbanBoard />
    </div>
  );
}
