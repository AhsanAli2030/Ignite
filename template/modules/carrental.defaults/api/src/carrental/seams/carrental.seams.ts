/**
 * [owned] Bespoke API-side (server-only) seam functions for the
 * "carrental" module. Scaffolded once by `module:gen`; never regenerated
 * or overwritten, so it's yours to fill in and keep.
 *
 * The generated Rental service imports the compute* functions below — one per
 * `computed` field — and calls them inside its write transaction, in the
 * order the def lists them (reference, days, dailyRateCents, totalCents).
 * Whatever they return is what gets stored; a client can never post one.
 *
 * They are also the ONLY server hook a create/update passes through, so
 * `computeRentalDays` (the first one that needs the dates) is where a booking
 * is refused: no customer/car picked, return before pickup, or the car
 * already booked for those days.
 */
import { BadRequestException, ConflictException } from '@nestjs/common';
import type { TxClient } from '../../common/tx';
import type { RentalCreateDto } from '../carrental.schema';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The delegates these helpers read — satisfied by the compute seams'
 *  `TxClient` and by a workflow ctx's `Prisma.TransactionClient` alike. */
type Db = Pick<TxClient, 'car' | 'rental'>;

/**
 * What a compute seam actually receives. On create it is the validated
 * payload (dates as "YYYY-MM-DD" strings). On update the generated service
 * passes `{ ...storedRow, ...dto }` cast to the create type, so the stored
 * id/state/reference ride along and an untouched date is still a `Date`.
 */
type RentalInput = Omit<RentalCreateDto, 'pickupDate' | 'returnDate'> & {
  id?: string;
  state?: string;
  reference?: string;
  pickupDate: string | Date;
  returnDate: string | Date;
};

/** A `date` column as its UTC calendar day (epoch ms at 00:00Z). Accepts the
 *  wire's "YYYY-MM-DD" and a stored `Date` alike. */
export function utcDay(value: string | Date): number {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`"${String(value)}" is not a valid date`);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** Today's UTC calendar day — what "the day of pickup/return" means here. */
export function todayUtc(): number {
  return utcDay(new Date());
}

/** "2026-10-21" — for messages. */
export function isoDay(value: string | Date | number): string {
  return new Date(typeof value === 'number' ? value : utcDay(value)).toISOString().slice(0, 10);
}

/**
 * Billable days: whole calendar days from pickup to return, minimum one — a
 * same-day rental is still a day. A return before the pickup is refused.
 */
export function billableDays(pickup: string | Date, ret: string | Date): number {
  const from = utcDay(pickup);
  const to = utcDay(ret);
  if (to < from) throw new BadRequestException('The return date is before the pickup date');
  return Math.max(1, Math.round((to - from) / DAY_MS));
}

/**
 * The daily rate a rental is billed at. A new booking — or one moved to a
 * different car — takes the car's CURRENT rate, read inside the write
 * transaction. An existing booking on the same car keeps the rate it was
 * booked at, so a fleet price change never re-prices it behind the
 * customer's back.
 */
export async function bookedDailyRate(input: RentalInput, db: Db): Promise<number> {
  if (input.id) {
    const stored = await db.rental.findUnique({
      where: { id: input.id },
      select: { carId: true, dailyRateCents: true },
    });
    if (stored && stored.carId === input.carId) return stored.dailyRateCents;
  }
  const car = input.carId
    ? await db.car.findUnique({ where: { id: input.carId }, select: { dailyRateCents: true } })
    : null;
  if (!car) throw new BadRequestException('Choose a car for this rental');
  return car.dailyRateCents;
}

/**
 * Refuses a booking that cannot exist: nothing picked, impossible dates, or
 * the car already RESERVED/PICKED_UP for an overlapping range. Ranges are
 * half-open — a car returned on the 5th can go out again on the 5th — and a
 * same-day rental occupies its one day.
 *
 * A RETURNED or CANCELLED rental is history, not a booking: editing its
 * notes must not trip over whoever has the car now.
 */
async function assertBookable(input: RentalInput, db: Db): Promise<void> {
  if (!input.customerId) throw new BadRequestException('Choose a customer for this rental');
  if (!input.carId) throw new BadRequestException('Choose a car for this rental');
  billableDays(input.pickupDate, input.returnDate); // throws on a return before pickup

  if (input.state === 'RETURNED' || input.state === 'CANCELLED') return;

  // A retired car takes no new bookings. (MAINTENANCE does: it is temporary,
  // and rentalFlow's pickUp still refuses to hand it over until AVAILABLE.)
  const car = await db.car.findUnique({ where: { id: input.carId }, select: { name: true, status: true } });
  if (!car) throw new BadRequestException('Choose a car for this rental');
  if (!input.id && car.status === 'RETIRED') {
    throw new BadRequestException(`${car.name} is retired from the fleet and takes no new bookings`);
  }

  const from = new Date(utcDay(input.pickupDate));
  const to = utcDay(input.returnDate);
  const end = new Date(Math.max(to, from.getTime() + DAY_MS));
  const clash = await db.rental.findFirst({
    where: {
      carId: input.carId,
      state: { in: ['RESERVED', 'PICKED_UP'] },
      pickupDate: { lt: end },
      // An overlapping range, or a same-day rental sitting on our first day.
      OR: [{ returnDate: { gt: from } }, { pickupDate: from, returnDate: from }],
      ...(input.id ? { id: { not: input.id } } : {}),
    },
    select: { reference: true, pickupDate: true, returnDate: true },
  });
  if (clash) {
    throw new ConflictException(
      `This car is already booked from ${isoDay(clash.pickupDate)} to ${isoDay(clash.returnDate)} (${clash.reference})`,
    );
  }
}

/** Booking reference quoted to the customer. Kept on update — the stored
 *  value arrives on the merged row; a client can never supply one. */
// @intent: Derive Rental.reference on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeRentalReference(dto: RentalCreateDto, _tx: TxClient): Promise<string> {
  const input = dto as RentalInput;
  if (input.reference) return input.reference;
  const stamp = Date.now().toString(36).toUpperCase();
  const salt = Math.floor(Math.random() * 36 ** 3).toString(36).toUpperCase().padStart(3, '0');
  return `RNT-${stamp}${salt}`;
}

/** Days x rate needs the days; this is also where an impossible or
 *  double-booked rental is refused (see `assertBookable`). */
// @intent: Derive Rental.days on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeRentalDays(dto: RentalCreateDto, tx: TxClient): Promise<number> {
  const input = dto as RentalInput;
  await assertBookable(input, tx);
  return billableDays(input.pickupDate, input.returnDate);
}

/** The rate snapshot shown on the rental — see `bookedDailyRate`. */
// @intent: Derive Rental.dailyRateCents on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeRentalDailyRateCents(dto: RentalCreateDto, tx: TxClient): Promise<number> {
  return bookedDailyRate(dto as RentalInput, tx);
}

/** The rental total: number of days x the daily rate. */
// @intent: Derive Rental.totalCents on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeRentalTotalCents(dto: RentalCreateDto, tx: TxClient): Promise<number> {
  const input = dto as RentalInput;
  return billableDays(input.pickupDate, input.returnDate) * (await bookedDailyRate(input, tx));
}
