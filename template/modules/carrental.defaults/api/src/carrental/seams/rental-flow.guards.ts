import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { RentalFlowCtx } from '../workflows/rental-flow.machine';
import { billableDays, isoDay, todayUtc, utcDay } from './carrental.seams';

/**
 * [owned] Guard/effect implementations for the "rentalFlow" workflow
 * (module "carrental"). Scaffolded once by `module:gen` — never regenerated
 * or overwritten. The generated rental-flow.service.ts dispatches to these by
 * name, after the compiled rules in ../workflows/rental-flow.rules.ts (which
 * already refuse a pickup unless the car is AVAILABLE, and stamp
 * pickedUpAt/returnedAt).
 *
 * The car's fleet `status` is the module's availability signal: the public
 * /cars page lists AVAILABLE cars only. These effects keep it true.
 */

// @intent: Refuse to hand the car over before the rental's pickupDate, or when the customer's driving licence expires before the planned returnDate.
export async function guardPickUp(ctx: RentalFlowCtx): Promise<void> {
  // Early pickup is refused rather than silently allowed: the price is days x
  // rate, so the counter moves the pickup date first and the total follows.
  if (todayUtc() < utcDay(ctx.row.pickupDate)) {
    throw new BadRequestException(
      `This rental starts on ${isoDay(ctx.row.pickupDate)} — if the customer is early, move the pickup date first so the price follows`,
    );
  }

  const customer = await ctx.tx.customer.findUnique({
    where: { id: ctx.row.customerId },
    select: { firstName: true, lastName: true, licenseExpiresOn: true },
  });
  // The FK is required and Restrict-protected, so this is unreachable in
  // practice — but a missing customer must never read as "guard passed".
  if (!customer) throw new NotFoundException('The customer on this rental no longer exists');
  if (utcDay(customer.licenseExpiresOn) < utcDay(ctx.row.returnDate)) {
    throw new BadRequestException(
      `${customer.firstName} ${customer.lastName}'s driving licence expires on ${isoDay(customer.licenseExpiresOn)}, ` +
        `before the return date (${isoDay(ctx.row.returnDate)})`,
    );
  }
}

// @intent: Mark the car RENTED, so it drops off the public availability page and cannot be handed to anyone else until it comes back.
export async function effectPickUp(ctx: RentalFlowCtx): Promise<void> {
  // Conditional on AVAILABLE, not a blind write: two counters handing out the
  // same car at the same moment both pass the pre-rule read, and only one of
  // them may win. The loser's whole transition rolls back.
  const { count } = await ctx.tx.car.updateMany({
    where: { id: ctx.row.carId, status: 'AVAILABLE' },
    data: { status: 'RENTED' },
  });
  if (count === 0) throw new ConflictException('This car was just handed out on another rental');
}

// @intent: Mark the car AVAILABLE again. If it came back after the planned returnDate, bill the extra days: move returnDate to the actual return day and recompute days and totalCents at the rental's daily rate.
export async function effectReturnCar(ctx: RentalFlowCtx): Promise<void> {
  // Only RENTED flips back. If staff marked the car MAINTENANCE or RETIRED
  // while it was out (an accident report, say), that decision stands.
  await ctx.tx.car.updateMany({
    where: { id: ctx.row.carId, status: 'RENTED' },
    data: { status: 'AVAILABLE' },
  });

  // Late return: bill the days the car was actually out, at the rate the
  // rental was booked at. An early return keeps the booked price.
  // (ctx.row predates the returnedAt stamp, so "today" is the return day.)
  const today = todayUtc();
  if (today > utcDay(ctx.row.returnDate)) {
    const returnDate = new Date(today);
    const days = billableDays(ctx.row.pickupDate, returnDate);
    await ctx.tx.rental.update({
      where: { id: ctx.row.id },
      data: { returnDate, days, totalCents: days * ctx.row.dailyRateCents },
    });
  }
}
