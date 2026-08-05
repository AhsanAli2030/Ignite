import { BadRequestException } from '@nestjs/common';
import type { WorkOrderFlowCtx } from '../workflows/work-order-flow.machine';

/**
 * [owned] Guard/effect implementations for the "workOrderFlow" workflow
 * (module "factory"). Scaffolded once by `module:gen` — never
 * regenerated or overwritten, so it's yours to fill in and keep. The
 * generated work-order-flow.service.ts dispatches to these by name; see
 * ./work-order-flow.seams.contract.md for what each function must do.
 */

// Require quantity > 0 and dueDate on or after plannedStart.
// @intent: Require quantity > 0 and dueDate on or after plannedStart.
export async function guardRelease(ctx: WorkOrderFlowCtx): Promise<void> {
  const { row } = ctx;
  if (row.quantity <= 0) throw new BadRequestException('quantity must be > 0 to release');
  if (row.dueDate < row.plannedStart) {
    throw new BadRequestException('dueDate is before plannedStart — fix the schedule before releasing');
  }
}

// Require completedQty + rejectedQty to equal quantity.
// @intent: Require completedQty + rejectedQty to equal quantity.
export async function guardComplete(ctx: WorkOrderFlowCtx): Promise<void> {
  const { row } = ctx;
  const accounted = row.completedQty + row.rejectedQty;
  if (accounted !== row.quantity) {
    throw new BadRequestException(
      `completedQty + rejectedQty (${accounted}) must equal quantity (${row.quantity}) before completing`,
    );
  }
}

