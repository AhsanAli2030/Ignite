import { BadRequestException } from '@nestjs/common';
import type { ClassScheduleCtx } from '../workflows/class-schedule.machine';

/**
 * [owned] Guard/effect implementations for the "classSchedule" workflow
 * (module "gym"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten. The generated class-schedule.service.ts dispatches to these by
 * name; see ./class-schedule.seams.contract.md for what each must do.
 *
 * Both effects settle the class's BOOKINGS, which have a workflow of their own
 * (bookingFlow). They write `state` directly rather than calling that
 * workflow's service — a nested apply() would open a second transaction and
 * re-check guards that do not apply to a bulk settle — but they still insert
 * the matching `BookingFlowTransition` rows by hand. Skipping that would leave
 * a booking whose state moved with nothing in its history explaining it, which
 * is exactly the audit hole the workflow exists to close.
 */

/** How early a class may be started. */
const EARLY_START_MINUTES = 15;
const MINUTE = 60_000;

// Refuse to start a class more than 15 minutes before startsAt.
export async function guardBegin(ctx: ClassScheduleCtx): Promise<void> {
  const opensAt = new Date(ctx.row.startsAt.getTime() - EARLY_START_MINUTES * MINUTE);
  if (Date.now() < opensAt.getTime()) {
    throw new BadRequestException(
      `Too early — "${ctx.row.name}" can be started from ${opensAt.toISOString().slice(11, 16)} UTC`,
    );
  }
}

// Every booking still sitting at BOOKED when the class ends is a no-show.
export async function effectComplete(ctx: ClassScheduleCtx): Promise<void> {
  const { tx, row, actor } = ctx;

  const stranded = await tx.booking.findMany({
    where: { gymClassId: row.id, state: 'BOOKED' },
    select: { id: true },
  });
  if (stranded.length === 0) return;

  await tx.booking.updateMany({
    where: { gymClassId: row.id, state: 'BOOKED' },
    data: { state: 'NO_SHOW' },
  });
  await tx.bookingFlowTransition.createMany({
    data: stranded.map((booking) => ({
      bookingId: booking.id,
      from: 'BOOKED' as const,
      to: 'NO_SHOW' as const,
      action: 'markNoShow',
      actorId: actor.id,
      note: `Auto-marked when "${row.name}" was completed.`,
    })),
  });
}

// Require a note with the reason the class is off.
export async function guardCancel(ctx: ClassScheduleCtx): Promise<void> {
  if (!ctx.note?.trim()) {
    throw new BadRequestException('A note with the reason the class is off is required');
  }
}

// Cancel every booking still attached to this class, carrying the reason
// through so a member reading their own booking history sees why it went.
export async function effectCancel(ctx: ClassScheduleCtx): Promise<void> {
  const { tx, row, actor, note } = ctx;

  const live = await tx.booking.findMany({
    where: { gymClassId: row.id, state: 'BOOKED' },
    select: { id: true },
  });
  if (live.length === 0) return;

  await tx.booking.updateMany({
    where: { gymClassId: row.id, state: 'BOOKED' },
    data: { state: 'CANCELLED' },
  });
  await tx.bookingFlowTransition.createMany({
    data: live.map((booking) => ({
      bookingId: booking.id,
      from: 'BOOKED' as const,
      to: 'CANCELLED' as const,
      action: 'cancel',
      actorId: actor.id,
      note: `Class cancelled: ${note?.trim() ?? 'no reason given'}`,
    })),
  });
}
