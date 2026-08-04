import { BadRequestException } from '@nestjs/common';
import type { VendorFulfilmentCtx } from '../workflows/vendor-fulfilment.machine';

/**
 * [owned] Guard/effect implementations for the "vendorFulfilment" workflow.
 * Scaffolded once by `module:gen` — never regenerated, so it's yours to keep.
 */

// Refuse unless the owning vendor is VERIFIED.
export async function guardAccept(ctx: VendorFulfilmentCtx): Promise<void> {
  const vendor = await ctx.tx.vendor.findUnique({ where: { id: ctx.row.vendorId } });
  if (vendor?.state !== 'VERIFIED') {
    throw new BadRequestException(`vendor is ${vendor?.state ?? 'missing'} — only a VERIFIED vendor may accept orders`);
  }
}

// Record commissionCents as totalCents times the vendor's basis points.
export async function effectSettle(ctx: VendorFulfilmentCtx): Promise<void> {
  const vendor = await ctx.tx.vendor.findUnique({ where: { id: ctx.row.vendorId } });
  const bps = vendor?.commissionBasisPoints ?? 0;
  await ctx.tx.vendorOrder.update({
    where: { id: ctx.row.id },
    data: { commissionCents: Math.round((ctx.row.totalCents * bps) / 10_000) },
  });
}

// Require a note with the cancellation reason.
export async function guardCancel(ctx: VendorFulfilmentCtx): Promise<void> {
  if (!ctx.note?.trim()) throw new BadRequestException('A note with the cancellation reason is required');
}
