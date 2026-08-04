import { BadRequestException } from '@nestjs/common';
import type { AppointmentFlowCtx } from '../workflows/appointment-flow.machine';

/**
 * [owned] Guard/effect implementations for the "appointmentFlow" workflow
 * (module "clinic"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten, so it's yours to fill in and keep. The generated
 * appointment-flow.service.ts dispatches to these by name; see
 * ./appointment-flow.seams.contract.md for what each function must do.
 */

/** How early the front desk may check a patient in. */
const EARLY_CHECK_IN_MINUTES = 30;
/** How long after the slot a patient is still merely late, not a no-show. */
const NO_SHOW_GRACE_MINUTES = 15;

const MINUTE = 60_000;

/** Both time guards read the wall clock, so they format the boundary into the
 *  error — "not yet" is useless to a receptionist without a "try at". */
function hhmm(at: Date): string {
  return at.toISOString().slice(11, 16);
}

// Reject check-in more than 30 minutes before scheduledAt.
export async function guardCheckIn(ctx: AppointmentFlowCtx): Promise<void> {
  const opensAt = new Date(ctx.row.scheduledAt.getTime() - EARLY_CHECK_IN_MINUTES * MINUTE);
  if (Date.now() < opensAt.getTime()) {
    throw new BadRequestException(
      `Too early — check-in opens ${EARLY_CHECK_IN_MINUTES} minutes before the slot, at ${hhmm(opensAt)} UTC`,
    );
  }
}

// Leave a pointer note for any prescriptions issued during the visit: the
// same patient+doctor pair, dated the day of the appointment. Appended rather
// than overwritten so the clinician's own notes survive; COMPLETED is a final
// state, so this runs at most once per appointment.
export async function effectComplete(ctx: AppointmentFlowCtx): Promise<void> {
  const { row, tx } = ctx;
  const dayStart = new Date(
    Date.UTC(row.scheduledAt.getUTCFullYear(), row.scheduledAt.getUTCMonth(), row.scheduledAt.getUTCDate()),
  );
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * MINUTE);

  const issued = await tx.prescription.findMany({
    where: {
      patientId: row.patientId,
      doctorId: row.doctorId,
      issuedOn: { gte: dayStart, lt: dayEnd },
    },
    select: { medication: true, dosage: true },
  });
  if (issued.length === 0) return;

  const pointer = `Prescribed at this visit: ${issued.map((p) => `${p.medication} ${p.dosage}`).join('; ')}`;
  await tx.appointment.update({
    where: { id: row.id },
    data: { notes: row.notes ? `${row.notes}\n${pointer}` : pointer },
  });
}

// Require a note with the cancellation reason.
export async function guardCancel(ctx: AppointmentFlowCtx): Promise<void> {
  if (!ctx.note?.trim()) {
    throw new BadRequestException('A note with the cancellation reason is required');
  }
}

// Reject before scheduledAt plus a 15-minute grace period.
export async function guardMarkNoShow(ctx: AppointmentFlowCtx): Promise<void> {
  const dueAt = new Date(ctx.row.scheduledAt.getTime() + NO_SHOW_GRACE_MINUTES * MINUTE);
  if (Date.now() < dueAt.getTime()) {
    throw new BadRequestException(
      `Still within the ${NO_SHOW_GRACE_MINUTES}-minute grace period — a no-show can be marked from ${hhmm(dueAt)} UTC`,
    );
  }
}
