import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { ReservationFlowCtx } from '../workflows/reservation-flow.machine';

/**
 * [owned] Guard/effect implementations for the "reservationFlow" workflow
 * (module "restaurant"). Scaffolded once by `module:gen` — never regenerated
 * or overwritten. See ./reservation-flow.seams.contract.md.
 *
 * The table's own `status` column is a plain enum, not a workflow, so the
 * effects here own it outright: SEATED occupies it and COMPLETED releases it.
 * Keeping that in the workflow rather than in the table's CRUD is deliberate —
 * a floor plan that disagrees with the booking sheet is the one bug a host
 * cannot work around.
 */

/** Two bookings on one table inside this window are a double-booking. */
const TURNAROUND_HOURS = 2;
/** How early a party may be seated. */
const EARLY_SEATING_MINUTES = 30;
/** After this, a no-show is a no-show. */
const NO_SHOW_GRACE_MINUTES = 20;
const MINUTE = 60_000;

// Refuse when the party is larger than the table seats, and refuse when that
// table already has another confirmed or seated booking within two hours.
// @intent: Refuse when the party is larger than the assigned table seats, and refuse when that table already has another confirmed or seated reservation within two hours of this one.
export async function guardConfirm(ctx: ReservationFlowCtx): Promise<void> {
  const { tx, row } = ctx;

  const table = await tx.diningTable.findUnique({
    where: { id: row.diningTableId },
    select: { tableNumber: true, seats: true },
  });
  if (!table) throw new NotFoundException('The table for this reservation no longer exists');

  if (row.partySize > table.seats) {
    throw new BadRequestException(
      `Party of ${row.partySize} does not fit table ${table.tableNumber} (${table.seats} seats) — move them to a bigger table first`,
    );
  }

  const window = TURNAROUND_HOURS * 60 * MINUTE;
  const clash = await tx.reservation.findFirst({
    where: {
      id: { not: row.id },
      diningTableId: row.diningTableId,
      state: { in: ['CONFIRMED', 'SEATED'] },
      reservedFor: {
        gt: new Date(row.reservedFor.getTime() - window),
        lt: new Date(row.reservedFor.getTime() + window),
      },
    },
    select: { guestName: true, reservedFor: true },
  });
  if (clash) {
    throw new ConflictException(
      `Table ${table.tableNumber} is already held for ${clash.guestName} at ${clash.reservedFor.toISOString().slice(11, 16)} UTC`,
    );
  }
}

// Refuse to seat more than 30 minutes before reservedFor.
// @intent: Refuse to seat more than 30 minutes before reservedFor.
export async function guardSeat(ctx: ReservationFlowCtx): Promise<void> {
  const opensAt = new Date(ctx.row.reservedFor.getTime() - EARLY_SEATING_MINUTES * MINUTE);
  if (Date.now() < opensAt.getTime()) {
    throw new BadRequestException(
      `Too early — this table opens at ${opensAt.toISOString().slice(11, 16)} UTC`,
    );
  }
}

// Mark the assigned table OCCUPIED.
// @intent: Mark the assigned table OCCUPIED.
export async function effectSeat(ctx: ReservationFlowCtx): Promise<void> {
  await ctx.tx.diningTable.update({
    where: { id: ctx.row.diningTableId },
    data: { status: 'OCCUPIED' },
  });
}

// Release the table back to AVAILABLE.
// @intent: Release the table back to AVAILABLE.
export async function effectComplete(ctx: ReservationFlowCtx): Promise<void> {
  await ctx.tx.diningTable.update({
    where: { id: ctx.row.diningTableId },
    data: { status: 'AVAILABLE' },
  });
}

// Refuse before reservedFor plus a 20-minute grace period.
// @intent: Refuse before reservedFor plus a 20-minute grace period.
export async function guardMarkNoShow(ctx: ReservationFlowCtx): Promise<void> {
  const dueAt = new Date(ctx.row.reservedFor.getTime() + NO_SHOW_GRACE_MINUTES * MINUTE);
  if (Date.now() < dueAt.getTime()) {
    throw new BadRequestException(
      `Still inside the ${NO_SHOW_GRACE_MINUTES}-minute grace period — a no-show can be marked from ${dueAt
        .toISOString()
        .slice(11, 16)} UTC`,
    );
  }
}
