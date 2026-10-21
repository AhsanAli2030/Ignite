import { BadRequestException } from '@nestjs/common';
import type { CampaignLifecycleCtx } from '../workflows/campaign-lifecycle.machine';

/**
 * [owned] Guard/effect implementations for the "campaignLifecycle" workflow
 * (module "charity"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten, so it's yours to fill in and keep. The generated
 * campaign-lifecycle.service.ts dispatches to these by name; only what the
 * rule vocabulary cannot express belongs here.
 */

/**
 * `startsOn`/`endsOn` are `date` fields, so Prisma stores them as `@db.Date` —
 * midnight UTC of the day. Comparisons are therefore day-granular against
 * today's UTC midnight: a campaign ending today can still be launched.
 */
function todayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function day(at: Date): string {
  return at.toISOString().slice(0, 10);
}

// Refuse to launch a campaign whose endsOn day has already passed, or whose
// endsOn is before its startsOn. (The goal minimum is the compiled `range`
// rule in ../workflows/campaign-lifecycle.rules.ts — not re-checked here.)
// @intent: Refuse to launch a campaign whose endsOn day has already passed, or whose endsOn is before its startsOn.
export async function guardLaunch(ctx: CampaignLifecycleCtx): Promise<void> {
  const { row } = ctx;
  if (row.endsOn.getTime() < row.startsOn.getTime()) {
    throw new BadRequestException(
      `The campaign ends (${day(row.endsOn)}) before it starts (${day(row.startsOn)}) — fix the dates first`,
    );
  }
  if (row.endsOn.getTime() < todayUtc().getTime()) {
    throw new BadRequestException(
      `The campaign ended on ${day(row.endsOn)} — move the end date forward before launching`,
    );
  }
}
