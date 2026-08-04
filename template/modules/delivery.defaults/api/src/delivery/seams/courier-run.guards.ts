import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { CourierRunCtx } from '../workflows/courier-run.machine';

/**
 * [owned] Guard/effect implementations for the "courierRun" workflow
 * (module "delivery"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten. See ./courier-run.seams.contract.md.
 *
 * Every terminal transition returns the courier to ONLINE. That is the point
 * of putting it here rather than in the Courier CRUD: a rider left
 * ON_DELIVERY after a run ends is invisible to dispatch forever, and it is
 * exactly the state that gets forgotten when a delivery fails rather than
 * succeeds.
 */

/** A rider may only be sent out from one of these. */
const DISPATCHABLE = ['ONLINE', 'ON_DELIVERY'];

// Refuse unless the courier is ONLINE or already ON_DELIVERY.
export async function guardHeadToVendor(ctx: CourierRunCtx): Promise<void> {
  const courier = await ctx.tx.courier.findUnique({
    where: { id: ctx.row.courierId },
    select: { firstName: true, lastName: true, status: true },
  });
  if (!courier) throw new NotFoundException('The courier for this run no longer exists');

  if (!DISPATCHABLE.includes(courier.status)) {
    throw new BadRequestException(
      `${courier.firstName} ${courier.lastName} is ${courier.status.toLowerCase()} — reassign this run to an available rider`,
    );
  }
}

// Mark the courier ON_DELIVERY.
export async function effectHeadToVendor(ctx: CourierRunCtx): Promise<void> {
  await ctx.tx.courier.update({
    where: { id: ctx.row.courierId },
    data: { status: 'ON_DELIVERY' },
  });
}

// Stamp pickedUpAt with the collection time.
export async function effectCollect(ctx: CourierRunCtx): Promise<void> {
  await ctx.tx.delivery.update({
    where: { id: ctx.row.id },
    data: { pickedUpAt: new Date() },
  });
}

// Stamp deliveredAt and put the courier back ONLINE for the next run.
export async function effectComplete(ctx: CourierRunCtx): Promise<void> {
  const { tx, row } = ctx;
  await tx.delivery.update({
    where: { id: row.id },
    data: { deliveredAt: new Date() },
  });
  await tx.courier.update({
    where: { id: row.courierId },
    data: { status: 'ONLINE' },
  });
}

// Require a note explaining what went wrong.
export async function guardFail(ctx: CourierRunCtx): Promise<void> {
  if (!ctx.note?.trim()) {
    throw new BadRequestException('A note explaining the failure is required');
  }
}

// Record the note as the failureReason and put the courier back ONLINE.
export async function effectFail(ctx: CourierRunCtx): Promise<void> {
  const { tx, row, note } = ctx;
  await tx.delivery.update({
    where: { id: row.id },
    // `failureReason` is `string?` — a plain column, not text — so the note is
    // trimmed to something that fits a list cell. The full note survives
    // verbatim on the transition history row regardless.
    data: { failureReason: (note ?? '').trim().slice(0, 190) },
  });
  await tx.courier.update({
    where: { id: row.courierId },
    data: { status: 'ONLINE' },
  });
}
