/**
 * [owned] Bespoke API-side (server-only) seam functions for the
 * "petsalon" module. Scaffolded once by `module:gen`; never regenerated
 * or overwritten, so it's yours to fill in and keep.
 *
 * The generated services import the compute* functions below — one per
 * `computed` field. Each is called inside the entity's write transaction, so
 * whatever it returns is what gets stored.
 *
 * Both seams receive the create DTO on create, and on UPDATE the generated
 * service hands them `{ ...storedRow, ...dto }` cast to the create DTO — so the
 * stored `id`, `state`, `endsAt` and `priceCents` ride along on an update and
 * are absent on a create. `Stored` below names that, rather than pretending
 * the cast type is the whole story.
 *
 * The compute seam is also the only server hook that runs inside the
 * appointment's create/update transaction, so `computeGroomingAppointmentEndsAt`
 * doubles as the booking validator: it turns what would otherwise be Prisma
 * foreign-key 500s into clear 400s, and rejects double-booking a groomer or a
 * pet with a 409.
 */
import { BadRequestException, ConflictException } from '@nestjs/common';
import type { TxClient } from '../../common/tx';
import type { GroomingAppointmentCreateDto } from '../petsalon.schema';

const MINUTE = 60_000;

/** States in which an appointment still holds its groomer's (and pet's) time. */
const LIVE_STATES = ['SCHEDULED', 'CHECKED_IN'] as const;

/** A settled visit is history: its price and slot no longer follow the menu. */
const SETTLED_STATES = new Set<string>(['COMPLETED', 'NO_SHOW', 'CANCELLED']);

/** What an UPDATE call carries beyond the create DTO (see the file header). */
interface Stored {
  id?: string;
  state?: string;
  endsAt?: Date | string;
  priceCents?: number;
}

function stored(dto: GroomingAppointmentCreateDto): Stored {
  return dto as unknown as Stored;
}

function hhmm(at: Date): string {
  return at.toISOString().slice(11, 16);
}

/**
 * The appointment's start. A string on the wire (create, or an update that sent
 * it), a Date when it came from the stored row.
 *
 * A bare `YYYY-MM-DD` is refused rather than stored as midnight: the generated
 * edit form pre-fills its datetime-local input with only the date part, which
 * the browser shows as blank — saving without re-entering the time would
 * otherwise silently move the appointment to 00:00 UTC.
 */
function startOf(dto: GroomingAppointmentCreateDto): Date {
  const raw = dto.scheduledAt as unknown as string | Date | undefined;
  if (raw === undefined || raw === null || raw === '') {
    throw new BadRequestException('Pick a date and time for the appointment');
  }
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new BadRequestException('Scheduled At needs a time as well as a date — re-enter it');
  }
  const at = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(at.getTime())) throw new BadRequestException(`invalid scheduledAt: ${String(raw)}`);
  return at;
}

async function serviceOf(dto: GroomingAppointmentCreateDto, tx: TxClient) {
  if (!dto.serviceId) throw new BadRequestException('Pick a grooming service');
  const service = await tx.groomingService.findUnique({
    where: { id: dto.serviceId },
    select: { name: true, priceCents: true, durationMinutes: true, isActive: true },
  });
  if (!service) throw new BadRequestException(`unknown grooming service: ${dto.serviceId}`);
  return service;
}

/**
 * The slot's end: `scheduledAt` plus the service's duration — and the booking
 * rules, because this is where the slot is known:
 *  - the pet, service and groomer must exist (a new booking may not use a
 *    retired service or an inactive groomer; an edit of an existing one may,
 *    so tidying up an old appointment never fails on a later menu change);
 *  - a groomer works one pet at a time, and a pet is in one appointment at a
 *    time: any overlap with another SCHEDULED/CHECKED_IN appointment is a 409.
 * A settled appointment (completed / no-show / cancelled) keeps its stored
 * slot and is not checked for overlaps — it no longer holds anyone's time.
 */
// @intent: Derive GroomingAppointment.endsAt on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeGroomingAppointmentEndsAt(
  dto: GroomingAppointmentCreateDto,
  tx: TxClient,
): Promise<Date> {
  const s = stored(dto);
  const isCreate = s.id === undefined;
  const startsAt = startOf(dto);

  if (!isCreate && s.state && SETTLED_STATES.has(s.state) && s.endsAt) {
    return new Date(s.endsAt);
  }

  if (!dto.petId) throw new BadRequestException('Pick the pet being groomed');
  const pet = await tx.pet.findUnique({ where: { id: dto.petId }, select: { name: true } });
  if (!pet) throw new BadRequestException(`unknown pet: ${dto.petId}`);

  if (!dto.groomerId) throw new BadRequestException('Pick a groomer for this appointment');
  const groomer = await tx.groomer.findUnique({
    where: { id: dto.groomerId },
    select: { firstName: true, lastName: true, isActive: true },
  });
  if (!groomer) throw new BadRequestException(`unknown groomer: ${dto.groomerId}`);

  const service = await serviceOf(dto, tx);
  if (isCreate && !service.isActive) {
    throw new BadRequestException(`"${service.name}" is no longer on the menu`);
  }
  if (isCreate && !groomer.isActive) {
    throw new BadRequestException(`${groomer.firstName} ${groomer.lastName} is not taking bookings`);
  }

  const endsAt = new Date(startsAt.getTime() + service.durationMinutes * MINUTE);

  // Half-open intervals: one appointment may start the minute another ends.
  const overlapping = {
    state: { in: [...LIVE_STATES] },
    scheduledAt: { lt: endsAt },
    endsAt: { gt: startsAt },
    ...(isCreate ? {} : { id: { not: s.id } }),
  };

  const groomerClash = await tx.groomingAppointment.findFirst({
    where: { ...overlapping, groomerId: dto.groomerId },
    select: { scheduledAt: true, endsAt: true, pet: { select: { name: true } } },
  });
  if (groomerClash) {
    throw new ConflictException(
      `${groomer.firstName} ${groomer.lastName} is already booked ` +
        `${hhmm(groomerClash.scheduledAt)}–${hhmm(groomerClash.endsAt)} UTC (${groomerClash.pet.name})`,
    );
  }

  const petClash = await tx.groomingAppointment.findFirst({
    where: { ...overlapping, petId: dto.petId },
    select: { scheduledAt: true, endsAt: true },
  });
  if (petClash) {
    throw new ConflictException(
      `${pet.name} already has an appointment ${hhmm(petClash.scheduledAt)}–${hhmm(petClash.endsAt)} UTC`,
    );
  }

  return endsAt;
}

/**
 * The menu price, read from the service inside the write transaction — the
 * caller never says what a groom costs. While the appointment is live it
 * follows the service (re-pick the service, the price follows); once settled
 * it is frozen, so a later price change never rewrites what a visit cost.
 */
// @intent: Derive GroomingAppointment.priceCents on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeGroomingAppointmentPriceCents(
  dto: GroomingAppointmentCreateDto,
  tx: TxClient,
): Promise<number> {
  const s = stored(dto);
  if (s.id !== undefined && s.state && SETTLED_STATES.has(s.state) && typeof s.priceCents === 'number') {
    return s.priceCents;
  }
  return (await serviceOf(dto, tx)).priceCents;
}
