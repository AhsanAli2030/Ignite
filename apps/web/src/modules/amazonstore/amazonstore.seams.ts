/**
 * [owned] Bespoke web-side seam functions for the "amazonstore" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./amazonstore.seams.contract.md
 * for what each function below is expected to do.
 *
 * Each seam returns `{ text, tone }`: the generated column renders
 * `<Badge variant={tone}>{text}</Badge>`, so the label and its colour are
 * independent choices. Tone is used sparingly and only where it carries
 * information an operator would otherwise have to read for — money never gets
 * a colour, a status only does when it needs attention.
 */

/** A cell's rendered label plus the `Badge` variant it should carry. */
type SeamBadge = { text: string; tone: 'default' | 'secondary' | 'destructive' | 'outline' };

/** SCREAMING_SNAKE → "Title Case". */
function humanize(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Status values that should pull the eye, across every model in the module.
 * `destructive` is reserved for a dead end — money lost, an order that failed,
 * a review rejected. `secondary` marks the merely inactive or in-progress, so
 * the default tone is left to mean "proceeding normally".
 */
const ATTENTION: Record<string, SeamBadge['tone']> = {
  CANCELLED: 'destructive',
  REFUNDED: 'destructive',
  RETURNED: 'destructive',
  REJECTED: 'destructive',
  EXCEPTION: 'destructive',
  SUSPENDED: 'destructive',
  CLOSED: 'secondary',
  ARCHIVED: 'secondary',
  DRAFT: 'secondary',
  PENDING: 'secondary',
  LABEL_CREATED: 'secondary',
};

/** Product / Order / OrderItem / ProductReview / Customer / Shipment status.
 *  Shared by every call site, so the parameter is structural, not per-model. */
export function statusLabel(row: { status: string }): SeamBadge {
  return { text: humanize(row.status), tone: ATTENTION[row.status] ?? 'default' };
}

/** ProductVariant.priceCents — cents to a display price, with the discount
 *  percentage appended when the variant is marked down. Never coloured: every
 *  row has a price, so a tone here would be decoration rather than signal. */
export function priceCentsLabel(variant: {
  priceCents: number;
  compareAtPriceCents?: number | null;
}): SeamBadge {
  const price = `$${(variant.priceCents / 100).toFixed(2)}`;
  if (variant.compareAtPriceCents && variant.compareAtPriceCents > variant.priceCents) {
    const off = Math.round((1 - variant.priceCents / variant.compareAtPriceCents) * 100);
    return { text: `${price} (${off}% off)`, tone: 'outline' };
  }
  return { text: price, tone: 'default' };
}

/** ProductVariant.stock — the operator cares about the band, not the integer,
 *  and about restocking before it hits zero. */
export function stockLabel(variant: { stock: number }): SeamBadge {
  if (variant.stock <= 0) return { text: 'Out of stock', tone: 'destructive' };
  if (variant.stock < 10) return { text: `Low — ${variant.stock} left`, tone: 'secondary' };
  return { text: `In stock (${variant.stock})`, tone: 'default' };
}
