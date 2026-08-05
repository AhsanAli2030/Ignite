import { BadRequestException } from '@nestjs/common';
import type { QuoteFlowCtx } from '../workflows/quote-flow.machine';

/** [owned] Guards/effects for the "quoteFlow" workflow. Scaffolded once. */

// Refuse unless the request is OPEN, the quote is still valid, and the price
// is above zero.
// @intent: Refuse unless the request is OPEN, the quote is still valid, and unitPriceCents is above zero.
export async function guardSubmit(ctx: QuoteFlowCtx): Promise<void> {
  const rfq = await ctx.tx.rfq.findUnique({ where: { id: ctx.row.rfqId } });
  if (rfq?.state !== 'OPEN') {
    throw new BadRequestException(`request is ${rfq?.state ?? 'missing'} — only an OPEN request accepts quotes`);
  }
  if (new Date(ctx.row.validUntil).getTime() < Date.now()) {
    throw new BadRequestException('this quote has already expired');
  }
  if (ctx.row.unitPriceCents <= 0) throw new BadRequestException('unitPriceCents must be greater than zero');
}

// Refuse unless the quote's request has been AWARDED.
// @intent: Refuse unless the quote's request has been AWARDED.
export async function guardAccept(ctx: QuoteFlowCtx): Promise<void> {
  const rfq = await ctx.tx.rfq.findUnique({ where: { id: ctx.row.rfqId } });
  if (rfq?.state !== 'AWARDED') {
    throw new BadRequestException('award the request before accepting a quote against it');
  }
}

// (guardWithdraw retired: its note check is now `pre.requireNote`, and its
// "refuse once accepted" branch was unreachable — ACCEPTED is not in the
// withdraw transition's `from`, so the machine's own from-state check rejects
// it with a 409 before any guard runs.)
