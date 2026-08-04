/**
 * [owned] Bespoke web-side seam functions for the "delivery" module.
 * Scaffolded once by `module:gen`; never regenerated or overwritten.
 *
 * `tone` is passed straight to `<Badge variant={tone}>`, so it must be one of
 * the four variants `components/ui/badge.tsx` defines.
 *
 * There is ONE seams file per module, so `statusLabel` is shared by every
 * entity that declares it — Vendor, Diner, Courier, Voucher and VendorReview,
 * five different enums. It therefore switches on the value rather than the
 * entity, which works because those enums use distinct member names. Two
 * entities using the same member for opposite meanings would need separate
 * `<field>Label` seams on differently-named columns.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';
type Labelled = { text: string; tone: Tone };

/** `ON_DELIVERY` → `On Delivery`. */
function humanize(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Live and healthy. */
const GOOD = ['OPEN', 'ACTIVE', 'ONLINE', 'PUBLISHED'];
/** Working, or waiting on someone. */
const BUSY = ['BUSY', 'ON_DELIVERY', 'PENDING', 'PENDING_APPROVAL', 'SCHEDULED'];
/** Something is wrong and a human should look. */
const BAD = ['SUSPENDED', 'REJECTED'];

export function statusLabel(row: { status: string }): Labelled {
  const text = humanize(row.status);
  if (GOOD.includes(row.status)) return { text, tone: 'default' };
  if (BUSY.includes(row.status)) return { text, tone: 'secondary' };
  if (BAD.includes(row.status)) return { text, tone: 'destructive' };
  // CLOSED, OFFLINE, PAUSED, EXPIRED — deliberately quiet: dormant, not broken.
  return { text, tone: 'outline' };
}

// ratingTenthsLabel(row) → Vendor and Courier both store a rating in tenths so
// the schema needs no decimal type. A raw `47` in a column is meaningless; this
// renders the 4.7 it stands for, and says so plainly when there is no score.
export function ratingTenthsLabel(row: { ratingTenths?: number | null }): Labelled {
  if (row.ratingTenths == null) return { text: 'Unrated', tone: 'outline' };

  const score = row.ratingTenths / 10;
  const text = `${score.toFixed(1)} ★`;
  if (score >= 4.5) return { text, tone: 'default' };
  if (score >= 3.5) return { text, tone: 'secondary' };
  return { text, tone: 'destructive' };
}

// priceCentsLabel(dish) → the generated money column is correct but noisy in a
// long menu; a dish list reads better at whole-penny precision with the
// unavailable items called out rather than silently priced.
export function priceCentsLabel(dish: { priceCents: number; isAvailable?: boolean }): Labelled {
  const text = `£${(dish.priceCents / 100).toFixed(2)}`;
  return dish.isAvailable === false ? { text: `${text} · off menu`, tone: 'outline' } : { text, tone: 'secondary' };
}
