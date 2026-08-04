import { BadRequestException } from '@nestjs/common';
import type { ReviewModerationCtx } from '../workflows/review-moderation.machine';

/**
 * [owned] Guard/effect implementations for the "reviewModeration" workflow
 * (module "amazonstore"). Scaffolded once by `module:gen` — never
 * regenerated or overwritten, so it's yours to fill in and keep. The
 * generated review-moderation.service.ts dispatches to these by name; see
 * ./review-moderation.seams.contract.md for what each function must do.
 */

// Require rating between 1 and 5.
export async function guardPublish(ctx: ReviewModerationCtx): Promise<void> {
  if (ctx.row.rating < 1 || ctx.row.rating > 5) {
    throw new BadRequestException(`rating ${ctx.row.rating} is outside 1–5 — fix the review before publishing`);
  }
}

// Require a note explaining the rejection.
export async function guardReject(ctx: ReviewModerationCtx): Promise<void> {
  if (!ctx.note?.trim()) {
    throw new BadRequestException('A note explaining the rejection is required');
  }
}
