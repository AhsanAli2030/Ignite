import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { OrderFlowCtx } from '../workflows/order-flow.machine';

/**
 * [owned] Guard/effect implementations for the "orderFlow" workflow
 * (module "delivery"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten. See ./order-flow.seams.contract.md.
 */

/** One loyalty point per whole pound spent. */
const PENCE_PER_POINT = 100;

// Refuse when the vendor is not OPEN, and refuse when the subtotal is below
// that vendor's minimum order value.
// @intent: Refuse when the vendor is not OPEN, and refuse when the order's subtotal is below that vendor's minimum order value.
export async function guardAccept(ctx: OrderFlowCtx): Promise<void> {
  const { tx, row } = ctx;

  const vendor = await tx.vendor.findUnique({
    where: { id: row.vendorId },
    select: { name: true, status: true, minimumOrderCents: true },
  });
  if (!vendor) throw new NotFoundException('The vendor for this order no longer exists');

  if (vendor.status !== 'OPEN') {
    throw new BadRequestException(
      `${vendor.name} is ${vendor.status.toLowerCase().replace(/_/g, ' ')} — the order cannot be accepted`,
    );
  }
  if (row.subtotalCents < vendor.minimumOrderCents) {
    throw new BadRequestException(
      `Below ${vendor.name}'s £${(vendor.minimumOrderCents / 100).toFixed(2)} minimum order`,
    );
  }
}

// Refuse unless a courier run exists for this order and it has not failed.
//
// Dispatch is the moment the food leaves the kitchen, so this is the one place
// the two workflows have to agree: an order cannot be ON_THE_WAY if nobody is
// carrying it. The check is on the courierRun's own state, not on a flag.
// @intent: Refuse unless a courier run exists for this order and it has not failed — food must not leave the kitchen with nobody carrying it.
export async function guardDispatch(ctx: OrderFlowCtx): Promise<void> {
  const run = await ctx.tx.delivery.findFirst({
    where: { orderId: ctx.row.id, state: { not: 'FAILED' } },
    select: { id: true },
  });
  if (!run) {
    throw new BadRequestException('No courier is assigned to this order — assign a rider before dispatching');
  }
}

// Award the diner loyalty points, one per whole pound of the order total.
// @intent: Award the diner loyalty points, one per whole pound of the order total.
export async function effectDeliver(ctx: OrderFlowCtx): Promise<void> {
  const points = Math.floor(ctx.row.totalCents / PENCE_PER_POINT);
  if (points <= 0) return;

  await ctx.tx.diner.update({
    where: { id: ctx.row.dinerId },
    data: { loyaltyPoints: { increment: points } },
  });
}

