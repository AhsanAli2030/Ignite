import { BadRequestException, ConflictException } from '@nestjs/common';
import type { TripLifecycleCtx } from '../workflows/trip-lifecycle.machine';

/**
 * [owned] Guard/effect implementations for the "tripLifecycle" workflow
 * (module "uber"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten, so it's yours to fill in and keep. The generated
 * trip-lifecycle.service.ts dispatches to these by name; see
 * ./trip-lifecycle.seams.contract.md for what each function must do.
 */

// Require an assigned driver whose status is ACTIVE. The read runs through
// ctx.tx, so a driver suspended in a concurrent transaction can't slip
// through between the check and the transition.
export async function guardAccept(ctx: TripLifecycleCtx): Promise<void> {
  const { row, tx } = ctx;
  if (!row.driverId) {
    throw new BadRequestException('Assign a driver before accepting this trip');
  }
  const driver = await tx.driver.findUnique({
    where: { id: row.driverId },
    select: { name: true, status: true },
  });
  if (!driver) {
    throw new BadRequestException('The assigned driver no longer exists');
  }
  if (driver.status !== 'ACTIVE') {
    throw new ConflictException(
      `${driver.name} is ${driver.status} — only an ACTIVE driver can take a trip`,
    );
  }
}

// Stamp startedAt with the current time.
export async function effectStart(ctx: TripLifecycleCtx): Promise<void> {
  await ctx.tx.trip.update({ where: { id: ctx.row.id }, data: { startedAt: new Date() } });
}

// Require actualFareCents to be set — the metered fare, not the estimate.
export async function guardComplete(ctx: TripLifecycleCtx): Promise<void> {
  if (ctx.row.actualFareCents == null) {
    throw new BadRequestException('Record the actual fare before completing this trip');
  }
}

// Stamp completedAt and increment the driver's totalTrips. A trip whose
// driver row was deleted (onDelete: SetNull) still completes — there is just
// no counter to bump.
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

// Require a note with the cancellation reason.
export async function guardCancel(ctx: TripLifecycleCtx): Promise<void> {
  if (!ctx.note?.trim()) {
    throw new BadRequestException('A note with the cancellation reason is required');
  }
}
