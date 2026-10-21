/**
 * [owned] edgeb compute seams — what an author writes after `modctl fill`.
 * NOTE the import paths: the scaffold emits '../common/tx' and
 * './edgeb.schema', which do not resolve from seams/ (see the report).
 */
import type { TxClient } from '../../common/tx';
import type { PurchaseLineResolved, PurchaseOrderCreateDto } from '../edgeb.schema';

// @intent: Derive PurchaseOrder.totalCents on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computePurchaseOrderTotalCents(
  _dto: PurchaseOrderCreateDto,
  lines: PurchaseLineResolved[],
  _tx: TxClient,
): Promise<number> {
  return lines.reduce((sum, l) => sum + l.quantity * l.unitPriceCents, 0);
}
