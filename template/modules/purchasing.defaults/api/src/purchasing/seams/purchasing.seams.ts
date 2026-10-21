/**
 * [owned] Bespoke API-side (server-only) seam functions for the
 * "purchasing" module. Scaffolded once by `module:gen`; never regenerated
 * or overwritten, so it's yours to fill in and keep.
 *
 * The generated services import the compute* functions below — one per
 * `computed` field. Each is called inside the entity's write transaction, so
 * whatever it returns is what gets stored.
 *
 * They also carry this module's write-time validation. A compute seam is the
 * only server hook the generator runs on every create AND update, so it is
 * where a required link left empty by the form (`''`, which would otherwise
 * surface as a foreign-key 500) becomes a readable 400, and where a purchase
 * order is locked once it has left DRAFT.
 *
 * Import paths: this file lives in `seams/`, so the shared helpers are two
 * levels up (`../../common/tx`) and the module schema one (`../purchasing.schema`).
 * The generator's own stub for this file still uses the pre-`seams/` paths.
 */
import { BadRequestException } from '@nestjs/common';
import type { TxClient } from '../../common/tx';
import type {
  PurchaseOrderCreateDto,
  PurchaseOrderLineCreateNestedDto,
  PurchaseOrderLineResolved,
  StockItemCreateDto,
} from '../purchasing.schema';

export type StockStatus = 'OK' | 'LOW' | 'OUT';

/**
 * The one definition of "low on stock": at or below the reorder level.
 * Used by the compute seam below and by `effectReceive` (which moves stock
 * without going through the StockItem service), so the two cannot disagree.
 */
export function deriveStockStatus(quantityOnHand: number, reorderLevel: number): StockStatus {
  if (quantityOnHand <= 0) return 'OUT';
  if (quantityOnHand <= reorderLevel) return 'LOW';
  return 'OK';
}

/**
 * On create `dto` is the payload (an omitted number falls back to its column
 * default, 0); on update the generated service passes the stored row merged
 * under the patch, so both numbers are always the values about to be stored.
 */
// @intent: Derive StockItem.stockStatus on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeStockItemStockStatus(dto: StockItemCreateDto, tx: TxClient): Promise<StockStatus> {
  const quantityOnHand = dto.quantityOnHand ?? 0;
  const reorderLevel = dto.reorderLevel ?? 0;
  if (quantityOnHand < 0) throw new BadRequestException('Quantity on hand cannot be negative');
  if (reorderLevel < 0) throw new BadRequestException('Reorder level cannot be negative');
  if ((dto.reorderQuantity ?? 0) < 0) throw new BadRequestException('Reorder quantity cannot be negative');

  const supplier = await tx.supplier.findUnique({ where: { id: dto.preferredSupplierId }, select: { id: true } });
  if (!supplier) throw new BadRequestException('Choose a preferred supplier for this item');

  return deriveStockStatus(quantityOnHand, reorderLevel);
}

/**
 * Quantity times the cost agreed with the supplier. Unlike a shop price, the
 * unit cost is typed by the buyer — it is the line total that must never come
 * from the client.
 */
// @intent: Derive PurchaseOrderLine.lineTotalCents on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computePurchaseOrderLineLineTotalCents(
  dto: PurchaseOrderLineCreateNestedDto,
  tx: TxClient,
): Promise<number> {
  const quantity = dto.quantity ?? 1; // the column default
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new BadRequestException('Every line needs a quantity of at least 1');
  }
  if (dto.unitCostCents < 0) throw new BadRequestException('A unit cost cannot be negative');

  const item = await tx.stockItem.findUnique({ where: { id: dto.stockItemId }, select: { id: true } });
  if (!item) throw new BadRequestException('Every line needs a stock item');

  return quantity * dto.unitCostCents;
}

/**
 * PO numbers are allocated, never typed: `PO-` + one more than the highest
 * number in use (starting at PO-1001). On update the stored row is merged
 * under the patch, so the existing number comes back unchanged — editing an
 * order never renumbers it.
 *
 * Scans every PO number rather than sorting the column, because a string sort
 * puts PO-10000 before PO-9999. Fine at small-warehouse volume; two creates in
 * the same instant can still pick the same number, and the column's unique
 * index then rejects the second rather than letting a duplicate through.
 */
// @intent: Derive PurchaseOrder.poNumber on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computePurchaseOrderPoNumber(
  dto: PurchaseOrderCreateDto,
  _lines: PurchaseOrderLineResolved[],
  tx: TxClient,
): Promise<string> {
  const existing = (dto as unknown as { poNumber?: unknown }).poNumber;
  if (typeof existing === 'string' && existing.length > 0) return existing;

  const rows = await tx.purchaseOrder.findMany({
    where: { poNumber: { startsWith: 'PO-' } },
    select: { poNumber: true },
  });
  const highest = rows.reduce((max, row) => {
    const n = Number.parseInt(row.poNumber.slice(3), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 1000);
  return `PO-${highest + 1}`;
}

/**
 * The order total is the sum of its resolved lines — never the client's figure.
 *
 * Also the edit lock. On update the generated service hands this function
 * `{ ...storedRow, ...patch }`, so the stored `state` is present; on create it
 * is absent (a new order always starts in DRAFT). Throwing here rolls back the
 * whole update, lines included. Workflow transitions write through their own
 * service and never reach this function, so the lock cannot block them.
 */
// @intent: Derive PurchaseOrder.totalCents on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computePurchaseOrderTotalCents(
  dto: PurchaseOrderCreateDto,
  lines: PurchaseOrderLineResolved[],
  tx: TxClient,
): Promise<number> {
  const state = (dto as unknown as { state?: unknown }).state;
  if (state !== undefined && state !== 'DRAFT') {
    throw new BadRequestException(
      `This purchase order is ${String(state)} and can no longer be edited — send it back to draft first`,
    );
  }

  const supplier = await tx.supplier.findUnique({ where: { id: dto.supplierId }, select: { id: true } });
  if (!supplier) throw new BadRequestException('Choose a supplier for this order');

  return lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
}
