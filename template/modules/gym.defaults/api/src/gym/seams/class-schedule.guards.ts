import { BadRequestException } from '@nestjs/common';
import type { ClassScheduleCtx } from '../workflows/class-schedule.machine';

/**
 * [owned] Guard/effect implementations for the "classSchedule" workflow
 * (module "gym"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten.
 *
 * Only what the rule vocabulary cannot express lives here. The note
 * requirement on `cancel`, and both booking cascades (BOOKED -> NO_SHOW on
 * complete, BOOKED -> CANCELLED on cancel, each with its matching
 * bookingFlow history rows), are declared in gym.workflow.json and compiled
 * into ../workflows/class-schedule.rules.ts.
 */

/** How early a class may be started. */
const EARLY_START_MINUTES = 15;
const MINUTE = 60_000;

// Refuse to start a class more than 15 minutes before startsAt. A window
// against the wall clock — no zero-expression key covers this.
// @intent: Refuse to start a class more than 15 minutes before startsAt.
export async function guardBegin(ctx: ClassScheduleCtx): Promise<void> {
  const opensAt = new Date(ctx.row.startsAt.getTime() - EARLY_START_MINUTES * MINUTE);
  if (Date.now() < opensAt.getTime()) {
    throw new BadRequestException(
      `Too early — "${ctx.row.name}" can be started from ${opensAt.toISOString().slice(11, 16)} UTC`,
    );
  }
}
