/**
 * [owned] Bespoke API-side (server-only) seam functions for the
 * "amazonstore" module. Scaffolded once by `module:gen`; never regenerated
 * or overwritten, so it's yours to fill in and keep.
 *
 * The generated services import the compute* functions below — one per
 * `computed` field. Each is called inside the entity's write
 * transaction, so whatever it returns is what gets stored.
 */
import type { OrderCreateDto, OrderItemCreateNestedDto, OrderItemResolved } from './amazonstore.schema';

/**
 * A line's own money. Quantity times unit price, in cents — no rounding
 * question arises because both operands are already integers.
 */
export function computeOrderItemLineTotalCents(dto: OrderItemCreateNestedDto): number {
  return dto.unitPriceCents * dto.quantity;
}

/**
 * What the customer is charged: the lines, plus shipping and tax.
 *
 * Deliberately derived from `items` rather than from `dto.subtotalCents` — the
 * caller's subtotal is an input like any other and carries no authority over
 * the total. If the two disagree, the lines win, because the lines are what
 * was actually ordered.
 */
export function computeOrderTotalCents(dto: OrderCreateDto, items: OrderItemResolved[]): number {
  const lines = items.reduce((sum, item) => sum + item.lineTotalCents, 0);
  return lines + dto.shippingCents + dto.taxCents;
}
