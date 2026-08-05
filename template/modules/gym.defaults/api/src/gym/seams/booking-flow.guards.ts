import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { BookingFlowCtx } from '../workflows/booking-flow.machine';

/**
 * [owned] Guard/effect implementations for the "bookingFlow" workflow
 * (module "gym"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten. The generated booking-flow.service.ts dispatches to these by
 * name; see ./booking-flow.seams.contract.md for what each must do.
 *
 * Every guard here is really a question about the CLASS, not the booking, so
 * each loads it through `ctx.tx` — reading through the transaction rather than
 * a fresh client keeps the check consistent with a classSchedule transition
 * committing at the same moment.
 */

/** Inside this window the spot can no longer be resold, so it is not refundable. */
const CANCELLATION_CUTOFF_HOURS = 2;
const HOUR = 60 * 60_000;

async function classStartsAt(ctx: BookingFlowCtx): Promise<Date> {
  const gymClass = await ctx.tx.gymClass.findUnique({
    where: { id: ctx.row.gymClassId },
    select: { startsAt: true },
  });
  // The FK is required and cascades on delete, so this is unreachable in
  // practice — but a missing class must not read as "guard passed".
  if (!gymClass) throw new NotFoundException('The class for this booking no longer exists');
  return gymClass.startsAt;
}

// Refuse to mark attendance before the class has actually started.
// @intent: Refuse to mark attendance before the class has actually started.
export async function guardAttend(ctx: BookingFlowCtx): Promise<void> {
  const startsAt = await classStartsAt(ctx);
  if (Date.now() < startsAt.getTime()) {
    throw new BadRequestException('The class has not started yet — attendance is marked on the door');
  }
}

// Refuse before the class has started: until then a member is simply not here
// yet, which is not the same thing as a no-show.
// @intent: Refuse before the class has started — an early no-show is just an absent member.
export async function guardMarkNoShow(ctx: BookingFlowCtx): Promise<void> {
  const startsAt = await classStartsAt(ctx);
  if (Date.now() < startsAt.getTime()) {
    throw new BadRequestException('Too early to call a no-show — the class has not started');
  }
}

// Refuse a cancellation inside the 2-hour window before the class starts.
// @intent: Refuse a cancellation inside the 2-hour window before the class starts — that spot can no longer be resold.
export async function guardCancel(ctx: BookingFlowCtx): Promise<void> {
  const startsAt = await classStartsAt(ctx);
  const cutoff = startsAt.getTime() - CANCELLATION_CUTOFF_HOURS * HOUR;
  if (Date.now() >= cutoff) {
    throw new BadRequestException(
      `Inside the ${CANCELLATION_CUTOFF_HOURS}-hour cancellation window — the spot can no longer be resold`,
    );
  }
}
