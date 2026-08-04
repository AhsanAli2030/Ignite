import { BadRequestException, ConflictException } from '@nestjs/common';
import type { LeaveApprovalCtx } from '../workflows/leave-approval.machine';

/**
 * [owned] Guard/effect implementations for the "leaveApproval" workflow
 * (module "workforce"). Scaffolded once by `module:gen` — never
 * regenerated or overwritten, so it's yours to fill in and keep. The
 * generated leave-approval.service.ts dispatches to these by name; see
 * ./leave-approval.seams.contract.md for what each function must do.
 */

// Reject when endDate is before startDate, or when the employee already has an
// APPROVED leave overlapping the requested range. Runs inside apply's
// $transaction — the overlap read is atomic with the transition.
export async function guardSubmit(ctx: LeaveApprovalCtx): Promise<void> {
  const { row, tx } = ctx;
  if (row.endDate < row.startDate) {
    throw new BadRequestException('endDate is before startDate');
  }
  const overlap = await tx.leaveRequest.findFirst({
    where: {
      id: { not: row.id },
      employeeId: row.employeeId,
      state: 'APPROVED',
      startDate: { lte: row.endDate },
      endDate: { gte: row.startDate },
    },
  });
  if (overlap) {
    throw new ConflictException('An APPROVED leave already overlaps this range');
  }
}

// Attendance's status engine counts APPROVED rows as leave by reading this
// table directly — nothing extra to do on approve yet (see attendance
// records.service for the consumer).
export async function effectApprove(_ctx: LeaveApprovalCtx): Promise<void> {}

// Require a non-empty note explaining the rejection.
export async function guardReject(ctx: LeaveApprovalCtx): Promise<void> {
  if (!ctx.note?.trim()) {
    throw new BadRequestException('A note explaining the rejection is required');
  }
}
