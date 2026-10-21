/**
 * [owned] Bespoke web-side seam functions for the "purchasing" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep.
 *
 * `tone` goes straight to `<Badge variant={tone}>`, so it must be one of the
 * four variants `components/ui/badge.tsx` defines — there is no `warning`.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';

/** Singular / plural display word per `StockItem.unit` value. */
const UNIT_WORDS: Record<string, [string, string]> = {
  EACH: ['pc', 'pcs'],
  BOX: ['box', 'boxes'],
  CASE: ['case', 'cases'],
  PALLET: ['pallet', 'pallets'],
  KG: ['kg', 'kg'],
  LITRE: ['litre', 'litres'],
};

function unitWord(unit: string, quantity: number): string {
  const words = UNIT_WORDS[unit];
  if (!words) return unit.toLowerCase();
  return quantity === 1 ? words[0] : words[1];
}

/**
 * The quantity-on-hand cell: "340 boxes", "60 boxes · low", "None left".
 *
 * Called with the whole row, which is what lets it compare against
 * `reorderLevel` — a cross-field test no `bands` rule can express (bands only
 * take literal thresholds). "Low" is AT OR BELOW the reorder level, matching
 * the server's `deriveStockStatus`, so the cell and the Stock Status badge
 * always agree.
 */
// @intent: Show the quantity with its unit; highlight it when it is at or below reorderLevel (destructive when nothing is left), so low items stand out in every table.
export function quantityOnHandLabel(stockItem: {
  quantityOnHand: number;
  reorderLevel: number;
  unit: string;
}): { text: string; tone: Tone } {
  const { quantityOnHand: qty, reorderLevel, unit } = stockItem;
  if (qty <= 0) return { text: 'None left', tone: 'destructive' };
  const text = `${qty} ${unitWord(unit, qty)}`;
  if (qty <= reorderLevel) return { text: `${text} · low`, tone: 'destructive' };
  return { text, tone: 'outline' };
}
