/** [owned] Web-side seam functions for the "storeb2b" module. */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';

// unitPriceCentsLabel(quote) → the price with its minimum order quantity,
// which is what a buyer actually compares.
export function unitPriceCentsLabel(quote: { unitPriceCents: number; minQuantity: number }): {
  text: string;
  tone: Tone;
} {
  const price = `$${(quote.unitPriceCents / 100).toFixed(2)}`;
  if (quote.unitPriceCents <= 0) return { text: 'No price', tone: 'destructive' };
  return { text: `${price} · MOQ ${quote.minQuantity}`, tone: 'default' };
}
