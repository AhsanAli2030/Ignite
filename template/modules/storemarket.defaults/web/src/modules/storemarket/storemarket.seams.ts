/**
 * [owned] Bespoke web-side seam functions for the "storemarket" module.
 * Scaffolded once by `module:gen`; never regenerated or overwritten.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';

// stockLabel(listing) → banded stock: out (<=0), low (<10), else the count.
export function stockLabel(listing: { stock: number }): { text: string; tone: Tone } {
  if (listing.stock <= 0) return { text: 'Out of stock', tone: 'destructive' };
  if (listing.stock < 10) return { text: `Low · ${listing.stock}`, tone: 'secondary' };
  return { text: `${listing.stock} in stock`, tone: 'default' };
}
