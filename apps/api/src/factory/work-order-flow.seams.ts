import type { WorkOrderFlowCtx } from './work-order-flow.machine';

/**
 * [owned] Guard/effect implementations for the "workOrderFlow" workflow
 * (module "factory"). Scaffolded once by `module:gen` — never
 * regenerated or overwritten, so it's yours to fill in and keep. The
 * generated work-order-flow.service.ts dispatches to these by name; see
 * ./work-order-flow.seams.contract.md for what each function must do.
 */

// TODO(seam): Require quantity > 0 and dueDate on or after plannedStart.
// Veto "release" by throwing (e.g. BadRequestException); runs inside
// apply's $transaction — reads through ctx.tx are atomic with the transition.
export async function guardRelease(ctx: WorkOrderFlowCtx): Promise<void> {
  throw new Error('unimplemented: guardRelease');
}

// TODO(seam): Require a note naming the blocker.
// Veto "hold" by throwing (e.g. BadRequestException); runs inside
// apply's $transaction — reads through ctx.tx are atomic with the transition.
export async function guardHold(ctx: WorkOrderFlowCtx): Promise<void> {
  throw new Error('unimplemented: guardHold');
}

// TODO(seam): Require completedQty + rejectedQty to equal quantity.
// Veto "complete" by throwing (e.g. BadRequestException); runs inside
// apply's $transaction — reads through ctx.tx are atomic with the transition.
export async function guardComplete(ctx: WorkOrderFlowCtx): Promise<void> {
  throw new Error('unimplemented: guardComplete');
}

// TODO(seam): Require a note with the cancellation reason.
// Veto "cancel" by throwing (e.g. BadRequestException); runs inside
// apply's $transaction — reads through ctx.tx are atomic with the transition.
export async function guardCancel(ctx: WorkOrderFlowCtx): Promise<void> {
  throw new Error('unimplemented: guardCancel');
}
