/**
 * [owned] Bespoke web-side seam functions for the "amazonstore" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./amazonstore.seams.contract.md
 * for what each function below is expected to do.
 *
 * Note on the generated call site: each seam's return value is BOTH the badge
 * text and the badge's colour selector — the emitted column renders
 * `<Badge variant={s === 'out' ? 'destructive' : s === 'low' ? 'secondary' : 'default'}>{s}</Badge>`.
 * The scaffold's `'in' | 'low' | 'out'` vocabulary is overfitted to stock, so
 * these return plain readable strings and take the neutral badge everywhere.
 * Legibility in a dense table beats a colour only three of the labels could use.
 */

/** Product.status / Order.status — humanize the SCREAMING_SNAKE enum.
 *  Shared by both call sites, so the parameter is structural, not per-model. */
export function statusLabel(row: { status: string }): string {
  return row.status
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** ProductVariant.priceCents — cents to a display price, with the discount
 *  percentage appended when the variant is marked down. */
export function priceCentsLabel(variant: {
  priceCents: number;
  compareAtPriceCents?: number | null;
}): string {
  const price = `$${(variant.priceCents / 100).toFixed(2)}`;
  if (variant.compareAtPriceCents && variant.compareAtPriceCents > variant.priceCents) {
    const off = Math.round((1 - variant.priceCents / variant.compareAtPriceCents) * 100);
    return `${price} (${off}% off)`;
  }
  return price;
}

/** ProductVariant.stock — the operator cares about the band, not the integer. */
export function stockLabel(variant: { stock: number }): string {
  if (variant.stock <= 0) return 'Out of stock';
  if (variant.stock < 10) return `Low — ${variant.stock} left`;
  return `In stock (${variant.stock})`;
}
