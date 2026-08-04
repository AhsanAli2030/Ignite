import { BadRequestException } from '@nestjs/common';
import type { EventLifecycleCtx } from '../workflows/event-lifecycle.machine';

/**
 * [owned] Guard/effect implementations for the "eventLifecycle" workflow
 * (module "events"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten, so it's yours to fill in and keep. The generated
 * event-lifecycle.service.ts dispatches to these by name; see
 * ./event-lifecycle.seams.contract.md for what each function must do.
 */

/**
 * `startsOn` is a `date` in the def, so Prisma stores it as `@db.Date` —
 * midnight UTC of the event's day, with no time-of-day at all. Every
 * comparison here is therefore day-granular against today's UTC midnight, not
 * `Date.now()`: an event starting *later today* must still be publishable,
 * and one that ran this morning must still be completable.
 */
function todayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function day(at: Date): string {
  return at.toISOString().slice(0, 10);
}

// Refuse to publish an event with no capacity, or one whose startsOn day has
// already passed. Both are "you would be selling something that cannot
// happen" — an empty room, or a date in the past.
export async function guardPublish(ctx: EventLifecycleCtx): Promise<void> {
  const { row } = ctx;
  if (row.capacity <= 0) {
    throw new BadRequestException('Set a capacity above zero before publishing — there is nothing to book');
  }
  if (row.startsOn.getTime() < todayUtc().getTime()) {
    throw new BadRequestException(
      `Cannot publish an event dated ${day(row.startsOn)} — move the date forward first`,
    );
  }
}

// Refuse to complete an event whose startsOn day has not arrived yet.
// Completing early would hide a live event from the programme.
export async function guardComplete(ctx: EventLifecycleCtx): Promise<void> {
  const { row } = ctx;
  if (row.startsOn.getTime() > todayUtc().getTime()) {
    throw new BadRequestException(
      `${day(row.startsOn)} has not arrived yet — cancel it instead if it is not going ahead`,
    );
  }
}

// Require a note with the cancellation reason. Attendees are owed one, and
// CANCELLED is final — this is the last chance to record why.
export async function guardCancel(ctx: EventLifecycleCtx): Promise<void> {
  if (!ctx.note?.trim()) {
    throw new BadRequestException('A note with the cancellation reason is required');
  }
}
