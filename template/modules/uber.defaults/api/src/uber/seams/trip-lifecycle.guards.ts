import { BadRequestException, ConflictException } from '@nestjs/common';
import type { TripLifecycleCtx } from '../workflows/trip-lifecycle.machine';

/**
 * [owned] Guard/effect implementations for the "tripLifecycle" workflow
 * (module "uber"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten, so it's yours to fill in and keep. The generated
 * trip-lifecycle.service.ts dispatches to these by name; see
 * ./trip-lifecycle.seams.contract.md for what each function must do.
 */

// Require actualFareCents to be set — the metered fare, not the estimate.
// @intent: Require actualFareCents to be set.
export async function guardComplete(ctx: TripLifecycleCtx): Promise<void> {
  if (ctx.row.actualFareCents == null) {
    throw new BadRequestException('Record the actual fare before completing this trip');
  }
}

// Stamp completedAt and increment the driver's totalTrips. A trip whose
// driver row was deleted (onDelete: SetNull) still completes — there is just
// no counter to bump.
// @intent: Stamp completedAt and increment the driver's totalTrips.
export async function effectComplete(ctx: TripLifecycleCtx): Promise<void> {
  const { row, tx } = ctx;
  await tx.trip.update({ where: { id: row.id }, data: { completedAt: new Date() } });
  if (row.driverId) {
    await tx.driver.update({
      where: { id: row.driverId },
      data: { totalTrips: { increment: 1 } },
    });
  }
}

