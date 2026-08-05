import { BadRequestException } from '@nestjs/common';
import type { OrderFulfillmentCtx } from '../workflows/order-fulfillment.machine';

/**
 * [owned] Guard/effect implementations for the "orderFulfillment" workflow
 * (module "amazonstore"). Scaffolded once by `module:gen` — never
 * regenerated or overwritten, so it's yours to fill in and keep. The
 * generated order-fulfillment.service.ts dispatches to these by name; see
 * ./order-fulfillment.seams.contract.md for what each function must do.
 */

// Verify totalCents equals subtotalCents + shippingCents + taxCents.
// @intent: Verify totalCents equals subtotalCents + shippingCents + taxCents.
export async function guardMarkPaid(ctx: OrderFulfillmentCtx): Promise<void> {
  const { row } = ctx;
  const expected = row.subtotalCents + row.shippingCents + row.taxCents;
  if (row.totalCents !== expected) {
    throw new BadRequestException(`totalCents ${row.totalCents} != subtotal+shipping+tax (${expected})`);
  }
}

// Decrement InventoryLevel.quantityOnHand for each order item's variant.
// @intent: Decrement InventoryLevel.quantityOnHand for each order item's variant.
export async function effectPack(ctx: OrderFulfillmentCtx): Promise<void> {
  const items = await ctx.tx.orderItem.findMany({ where: { orderId: ctx.row.id } });
  for (const item of items) {
    await ctx.tx.inventoryLevel.updateMany({
      where: { variantId: item.variantId },
      data: { quantityOnHand: { decrement: item.quantity } },
    });
  }
}

// Require a Shipment row with a tracking number for this order.
// @intent: Require a Shipment row with a tracking number for this order.
export async function guardShip(ctx: OrderFulfillmentCtx): Promise<void> {
  const shipment = await ctx.tx.shipment.findFirst({
    where: { orderId: ctx.row.id, trackingNumber: { not: '' } },
  });
  if (!shipment) {
    throw new BadRequestException('A Shipment with a tracking number is required before shipping');
  }
}

// Restock returned items into their warehouse inventory.
// @intent: Restock returned items into their warehouse inventory.
export async function effectRefund(ctx: OrderFulfillmentCtx): Promise<void> {
  const items = await ctx.tx.orderItem.findMany({ where: { orderId: ctx.row.id } });
  for (const item of items) {
    await ctx.tx.inventoryLevel.updateMany({
      where: { variantId: item.variantId },
      data: { quantityOnHand: { increment: item.quantity } },
    });
  }
}
