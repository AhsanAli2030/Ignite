import { BadRequestException } from '@nestjs/common';
import type { RfqFlowCtx } from '../workflows/rfq-flow.machine';

/** [owned] Guards/effects for the "rfqFlow" workflow. Scaffolded once. */

// Require quantity above zero and a neededBy date in the future.
// @intent: Require quantity above zero and a neededBy date in the future.
export async function guardPublish(ctx: RfqFlowCtx): Promise<void> {
  if (ctx.row.quantity <= 0) throw new BadRequestException('quantity must be greater than zero');
  if (new Date(ctx.row.neededBy).getTime() < Date.now()) {
    throw new BadRequestException('neededBy is in the past — suppliers cannot bid on it');
  }
}

// Require at least one SUBMITTED quote against this request.
// @intent: Require at least one SUBMITTED quote against this request.
export async function guardAward(ctx: RfqFlowCtx): Promise<void> {
  const submitted = await ctx.tx.quote.count({ where: { rfqId: ctx.row.id, state: 'SUBMITTED' } });
  if (submitted === 0) throw new BadRequestException('no submitted quotes to award');
}

// The winning quote is accepted separately through the quote workflow, which
// re-checks that this request is AWARDED — nothing to do here but say so.
// @intent: Leave a pointer note: the winning quote is accepted separately through the quote workflow.
export async function effectAward(_ctx: RfqFlowCtx): Promise<void> {}

