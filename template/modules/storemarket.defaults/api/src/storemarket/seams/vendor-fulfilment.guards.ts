import { BadRequestException } from '@nestjs/common';
import type { VendorFulfilmentCtx } from '../workflows/vendor-fulfilment.machine';

/**
 * [owned] Guard/effect implementations for the "vendorFulfilment" workflow.
 * Scaffolded once by `module:gen` — never regenerated, so it's yours to keep.
 */

// Record commissionCents as totalCents times the vendor's basis points.
// @intent: Record commissionCents as totalCents times the vendor's commission basis points.
export async function effectSettle(ctx: VendorFulfilmentCtx): Promise<void> {
  const vendor = await ctx.tx.vendor.findUnique({ where: { id: ctx.row.vendorId } });
  const bps = vendor?.commissionBasisPoints ?? 0;
  await ctx.tx.vendorOrder.update({
    where: { id: ctx.row.id },
    data: { commissionCents: Math.round((ctx.row.totalCents * bps) / 10_000) },
  });
}

