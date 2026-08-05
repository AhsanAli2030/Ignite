import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { StayFlowCtx } from '../workflows/stay-flow.machine';

/**
 * [owned] Guard/effect implementations for the "stayFlow" workflow
 * (module "airbnb"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten. See ./stay-flow.seams.contract.md.
 *
 * `checkInDate`/`checkOutDate` are `date` fields → `@db.Date`, i.e. midnight
 * UTC with no time component, so every comparison here is day-granular. That
 * is the right granularity for a stay: a booking is for nights, not instants.
 */

const DAY = 24 * 60 * 60_000;

function todayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

// Refuse when the dates are not a real stay, when the party is too large, or
// when the property is already committed for those nights.
// @intent: Refuse when checkOutDate is not after checkInDate, when the party is larger than the property's maxGuests, or when the property already holds a confirmed or checked-in booking overlapping those nights.
export async function guardConfirm(ctx: StayFlowCtx): Promise<void> {
  const { tx, row } = ctx;

  const nights = Math.round((row.checkOutDate.getTime() - row.checkInDate.getTime()) / DAY);
  if (nights <= 0) {
    throw new BadRequestException('Check-out must be at least one night after check-in');
  }

  const property = await tx.property.findUnique({
    where: { id: row.propertyId },
    select: { title: true, maxGuests: true },
  });
  if (!property) throw new NotFoundException('The property for this booking no longer exists');

  if (row.numberOfGuests > property.maxGuests) {
    throw new BadRequestException(
      `${property.title} sleeps ${property.maxGuests} — this booking is for ${row.numberOfGuests}`,
    );
  }

  // Half-open overlap: a booking that checks out on the day another checks in
  // does NOT clash, because the night itself is not shared.
  const clash = await tx.booking.findFirst({
    where: {
      id: { not: row.id },
      propertyId: row.propertyId,
      state: { in: ['CONFIRMED', 'CHECKED_IN'] },
      checkInDate: { lt: row.checkOutDate },
      checkOutDate: { gt: row.checkInDate },
    },
    select: { confirmationCode: true, checkInDate: true, checkOutDate: true },
  });
  if (clash) {
    throw new ConflictException(
      `Those nights are already held by ${clash.confirmationCode} ` +
        `(${clash.checkInDate.toISOString().slice(0, 10)} → ${clash.checkOutDate.toISOString().slice(0, 10)})`,
    );
  }
}

// Recompute totalPriceCents from the number of nights and the nightly rate.
//
// Derived at confirm time rather than trusted from the column: the dates can be
// edited while the request sits PENDING, and a stale total would either
// undercharge the guest or invoice them for nights they are not staying.
// @intent: Recompute totalPriceCents from the number of nights and the property's nightly rate, so the confirmed price always matches the dates that were actually confirmed.
export async function effectConfirm(ctx: StayFlowCtx): Promise<void> {
  const { tx, row } = ctx;
  const property = await tx.property.findUnique({
    where: { id: row.propertyId },
    select: { pricePerNightCents: true },
  });
  if (!property) return;

  const nights = Math.round((row.checkOutDate.getTime() - row.checkInDate.getTime()) / DAY);
  await tx.booking.update({
    where: { id: row.id },
    data: { totalPriceCents: nights * property.pricePerNightCents },
  });
}

// Refuse to check a guest in before their checkInDate.
// @intent: Refuse to check a guest in before their checkInDate.
export async function guardCheckIn(ctx: StayFlowCtx): Promise<void> {
  if (todayUtc().getTime() < ctx.row.checkInDate.getTime()) {
    throw new BadRequestException(
      `This stay starts on ${ctx.row.checkInDate.toISOString().slice(0, 10)} — too early to check in`,
    );
  }
}

// Increment the property's totalBookings — a stay counts once it is complete.
// @intent: Increment the property's totalBookings — a stay only counts once the guest has actually been and gone.
export async function effectCheckOut(ctx: StayFlowCtx): Promise<void> {
  await ctx.tx.property.update({
    where: { id: ctx.row.propertyId },
    data: { totalBookings: { increment: 1 } },
  });
}

