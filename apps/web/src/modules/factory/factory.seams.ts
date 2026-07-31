/**
 * [owned] Bespoke web-side seam functions for the "factory" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./factory.seams.contract.md
 * for what each function below is expected to do.
 *
 * Seams are **module-scoped, not entity-scoped**: `statusLabel` is imported by
 * both `work-order.columns.tsx` and `production-step.columns.tsx`, so the one
 * implementation below handles both status vocabularies.
 *
 * `tone` is passed straight to `<Badge variant={tone}>`, so it must be one of
 * the four variants `components/ui/badge.tsx` defines. There is no `warning`
 * or `success` variant.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';
type Labelled = { text: string; tone: Tone };

/** `IN_PROGRESS` → `In Progress`. */
function humanize(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Work-order progress: `312 / 500 · 62%`.
 *
 * Reads three fields off the row, which is why the column is possible at all —
 * the generated cell calls this with `row.original`, not just the field value.
 * `completedQty` is maintained by the report endpoint
 * (`api/src/factory-ops/`), not by anything generated.
 *
 * Tone answers "should someone look at this?": an order past its due date with
 * units outstanding is the only real alarm.
 */
export function completedQtyLabel(workOrder: {
  completedQty: number;
  quantity: number;
  dueDate: string | Date;
  // The workOrderFlow workflow's generated state column (was the authored
  // `status` enum before factory.workflow.json took the lifecycle over).
  state: string;
}): Labelled {
  const { completedQty, quantity } = workOrder;
  const pct = quantity > 0 ? Math.round((completedQty / quantity) * 100) : 0;
  const text = `${completedQty} / ${quantity} · ${pct}%`;

  if (workOrder.state === 'CANCELLED') return { text, tone: 'outline' };

  // A closed order is never an alarm. It can legitimately finish under its
  // target quantity — the shortfall is rejected units, not lateness — so
  // COMPLETED must be checked before the ratio and before the due date.
  if (workOrder.state === 'COMPLETED') return { text, tone: 'default' };
  if (completedQty >= quantity && quantity > 0) return { text, tone: 'default' };

  const due = new Date(workOrder.dueDate);
  const overdue = !Number.isNaN(due.getTime()) && due.getTime() < Date.now();
  return { text, tone: overdue ? 'destructive' : 'secondary' };
}

/**
 * Shared by WorkOrder and ProductionStep — see the file header. Handles the
 * union of both vocabularies:
 *   WorkOrder      PLANNED RELEASED IN_PROGRESS ON_HOLD COMPLETED CANCELLED
 *   ProductionStep PENDING IN_PROGRESS COMPLETED BLOCKED
 */
export function statusLabel(row: { status: string }): Labelled {
  const text = humanize(row.status);
  switch (row.status) {
    case 'ON_HOLD':
    case 'CANCELLED':
    case 'BLOCKED':
      return { text, tone: 'destructive' };
    case 'COMPLETED':
      return { text, tone: 'default' };
    default:
      // PLANNED, RELEASED, PENDING, IN_PROGRESS
      return { text, tone: 'secondary' };
  }
}

/** AQL severity. CRITICAL means the garment cannot ship. */
export function severityLabel(qualityCheck: { severity: string }): Labelled {
  const text = humanize(qualityCheck.severity);
  switch (qualityCheck.severity) {
    case 'CRITICAL':
      return { text, tone: 'destructive' };
    case 'MAJOR':
      return { text, tone: 'default' };
    default:
      return { text, tone: 'secondary' };
  }
}
