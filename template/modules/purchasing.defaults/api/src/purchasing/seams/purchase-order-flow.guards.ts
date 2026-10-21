import { BadRequestException } from '@nestjs/common';
import type { PurchaseOrderFlowCtx } from '../workflows/purchase-order-flow.machine';
import { deriveStockStatus } from './purchasing.seams';

/**
 * [owned] Guard/effect implementations for the "purchaseOrderFlow" workflow
 * (module "purchasing"). Scaffolded once by `module:gen` — never
 * regenerated or overwritten, so it's yours to fill in and keep. The
 * generated purchase-order-flow.service.ts dispatches to these by name;
 * only what the rule vocabulary cannot express belongs here.
 *
 * Both run inside the transition's $transaction, so a failure part-way
 * through receiving leaves neither the state change nor any stock movement.
 */

// An empty order would sail through approval and then receive nothing.
// The supplier's ACTIVE check is a compiled relatedState rule, not repeated here.
// @intent: The order must have at least one line before it can be submitted.
export async function guardSubmit(ctx: PurchaseOrderFlowCtx): Promise<void> {
  const lines = await ctx.tx.purchaseOrderLine.count({ where: { purchaseOrderId: ctx.row.id } });
  if (lines === 0) {
    throw new BadRequestException('Add at least one line before submitting this order');
  }
}

// Booking a delivery in is what moves stock. The state machine already makes
// this run once per order (APPROVED -> RECEIVED is the only way in), so there
// is no double-count to guard against here.
//
// Lines are summed per item first: two lines for the same item are one stock
// movement. The increment is atomic in the database (no read-modify-write
// race with a concurrent edit of the item), and the status is re-derived from
// the value the increment returned.
// @intent: Add each line's quantity to its stock item's quantityOnHand, and re-derive that item's stockStatus.
export async function effectReceive(ctx: PurchaseOrderFlowCtx): Promise<void> {
  const lines = await ctx.tx.purchaseOrderLine.findMany({
    where: { purchaseOrderId: ctx.row.id },
    select: { stockItemId: true, quantity: true },
  });

  const byItem = new Map<string, number>();
  for (const line of lines) {
    byItem.set(line.stockItemId, (byItem.get(line.stockItemId) ?? 0) + line.quantity);
  }

  for (const [stockItemId, quantity] of byItem) {
    const item = await ctx.tx.stockItem.update({
      where: { id: stockItemId },
      data: { quantityOnHand: { increment: quantity } },
      select: { quantityOnHand: true, reorderLevel: true },
    });
    await ctx.tx.stockItem.update({
      where: { id: stockItemId },
      data: { stockStatus: deriveStockStatus(item.quantityOnHand, item.reorderLevel) },
    });
  }
}
