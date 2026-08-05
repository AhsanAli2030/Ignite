import { BadRequestException } from '@nestjs/common';
import type { OrderFlowCtx } from '../workflows/order-flow.machine';

/**
 * [owned] Guard/effect implementations for the "orderFlow" workflow
 * (module "restaurant"). Scaffolded once by `module:gen` — never regenerated
 * or overwritten. See ./order-flow.seams.contract.md.
 *
 * `OrderLine.status` is a plain enum, not a workflow of its own, so the ticket
 * drives its lines directly here. That is the honest model: a line has no
 * independent lifecycle — it goes where the ticket goes.
 */

// Refuse to fire an order with no lines on it.
// @intent: Refuse to fire an order with no lines on it.
export async function guardSendToKitchen(ctx: OrderFlowCtx): Promise<void> {
  const lines = await ctx.tx.orderLine.count({ where: { foodOrderId: ctx.row.id } });
  if (lines === 0) {
    throw new BadRequestException('This order has no lines — add something before sending it to the kitchen');
  }
}

// Move every ORDERED line to PREPARING.
// @intent: Move every ORDERED line to PREPARING.
export async function effectSendToKitchen(ctx: OrderFlowCtx): Promise<void> {
  await ctx.tx.orderLine.updateMany({
    where: { foodOrderId: ctx.row.id, status: 'ORDERED' },
    data: { status: 'PREPARING' },
  });
}

// Mark every line that is not cancelled as SERVED.
// @intent: Mark every line that is not cancelled as SERVED.
export async function effectServe(ctx: OrderFlowCtx): Promise<void> {
  await ctx.tx.orderLine.updateMany({
    where: { foodOrderId: ctx.row.id, status: { not: 'CANCELLED' } },
    data: { status: 'SERVED' },
  });
}

// Recompute totalCents from the order's own non-cancelled lines.
//
// The bill is derived at settle time rather than trusted from the column: lines
// get voided mid-service, and a total captured when the order was opened would
// charge the guest for food that never arrived.
// @intent: Recompute totalCents from the order's own non-cancelled lines, so the bill matches what actually left the kitchen.
export async function effectSettle(ctx: OrderFlowCtx): Promise<void> {
  const { tx, row } = ctx;
  const billed = await tx.orderLine.aggregate({
    where: { foodOrderId: row.id, status: { not: 'CANCELLED' } },
    _sum: { lineTotalCents: true },
  });
  await tx.foodOrder.update({
    where: { id: row.id },
    data: { totalCents: billed._sum.lineTotalCents ?? 0 },
  });
}

// Cancel every line on the order.
// @intent: Cancel every line on the order.
export async function effectCancel(ctx: OrderFlowCtx): Promise<void> {
  await ctx.tx.orderLine.updateMany({
    where: { foodOrderId: ctx.row.id, status: { not: 'CANCELLED' } },
    data: { status: 'CANCELLED' },
  });
}
