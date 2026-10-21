import { BadRequestException } from '@nestjs/common';
import type { GroomingFlowCtx } from '../workflows/grooming-flow.machine';

/**
 * [owned] Guard/effect implementations for the "groomingFlow" workflow
 * (module "petsalon"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten, so it's yours to fill in and keep. The generated
 * grooming-flow.service.ts dispatches to these by name; only what the rule
 * vocabulary cannot express belongs here (the checkedInAt/completedAt stamps
 * and the cancel note are compiled rules in ../workflows/grooming-flow.rules.ts).
 */

/** How early a pet may be dropped off and checked in. */
const EARLY_CHECK_IN_MINUTES = 60;
/** How late an owner may still turn up before the slot counts as a no-show. */
const NO_SHOW_GRACE_MINUTES = 15;

const MINUTE = 60_000;

/** Both time guards read the wall clock, so they put the boundary in the
 *  error — "not yet" is useless at the front desk without a "from when". */
function hhmm(at: Date): string {
  return at.toISOString().slice(11, 16);
}

// @intent: Reject check-in more than 60 minutes before scheduledAt.
export async function guardCheckIn(ctx: GroomingFlowCtx): Promise<void> {
  const opensAt = new Date(ctx.row.scheduledAt.getTime() - EARLY_CHECK_IN_MINUTES * MINUTE);
  if (Date.now() < opensAt.getTime()) {
    throw new BadRequestException(
      `Too early — check-in opens ${EARLY_CHECK_IN_MINUTES} minutes before the appointment, at ${hhmm(opensAt)} UTC`,
    );
  }
}

// The `stamp` post-rule writes completedAt AFTER the row snapshot handed to
// effects was read, so ctx.row.completedAt is still null here — fall back to
// now (the same instant, give or take the transaction). Only ever moves the
// date forward: completing an older visit late must not make a pet look less
// recently groomed than it is.
// @intent: Record the visit on the pet: set the pet's lastGroomedOn to the day the appointment was completed.
export async function effectComplete(ctx: GroomingFlowCtx): Promise<void> {
  const { row, tx } = ctx;
  const doneAt = row.completedAt ?? new Date();
  const day = new Date(Date.UTC(doneAt.getUTCFullYear(), doneAt.getUTCMonth(), doneAt.getUTCDate()));
  await tx.pet.updateMany({
    where: { id: row.petId, OR: [{ lastGroomedOn: null }, { lastGroomedOn: { lt: day } }] },
    data: { lastGroomedOn: day },
  });
}

// @intent: Reject until 15 minutes after scheduledAt (the late-arrival grace period).
export async function guardMarkNoShow(ctx: GroomingFlowCtx): Promise<void> {
  const dueAt = new Date(ctx.row.scheduledAt.getTime() + NO_SHOW_GRACE_MINUTES * MINUTE);
  if (Date.now() < dueAt.getTime()) {
    throw new BadRequestException(
      `Still within the ${NO_SHOW_GRACE_MINUTES}-minute grace period — a no-show can be marked from ${hhmm(dueAt)} UTC`,
    );
  }
}
