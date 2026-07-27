/**
 * [owned] Bespoke web-side seam functions for the "delivery" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./delivery.seams.contract.md
 * for what each function below is expected to do.
 *
 * Each returns `{ text, tone }`; the generated column renders
 * `<Badge variant={tone}>{text}</Badge>`.
 */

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
 * Statuses worth pulling the eye, across every model in the module.
 * `destructive` marks a dead end or something needing intervention;
 * `secondary` marks the idle or not-yet-live; default means proceeding.
 */
const ATTENTION: Record<string, SeamBadge['tone']> = {
  CANCELLED: 'destructive',
  FAILED: 'destructive',
  SUSPENDED: 'destructive',
  REJECTED: 'destructive',
  EXPIRED: 'destructive',
  AWAITING_COURIER: 'destructive', // an order nobody has picked up is the queue to watch
  PENDING_APPROVAL: 'secondary',
  PENDING: 'secondary',
  SCHEDULED: 'secondary',
  PAUSED: 'secondary',
  CLOSED: 'secondary',
  OFFLINE: 'secondary',
  BUSY: 'secondary',
  PLACED: 'secondary',
};

/** Vendor / Diner / Courier / Voucher / DeliveryOrder / Delivery / VendorReview
 *  status. Structurally typed, so one function serves all seven call sites. */
export function statusLabel(row: { status: string }): SeamBadge {
  return { text: humanize(row.status), tone: ATTENTION[row.status] ?? 'default' };
}

/** Vendor / Courier rating, stored as tenths so it stays an integer
 *  (`47` → 4.7★). Null means unrated, not terrible — a vendor with no reviews
 *  yet shouldn't wear a red badge, so it reads as "New". */
export function ratingTenthsLabel(row: { ratingTenths?: number | null }): SeamBadge {
  if (!row.ratingTenths || row.ratingTenths <= 0) return { text: 'New', tone: 'outline' };
  const stars = (row.ratingTenths / 10).toFixed(1);
  if (row.ratingTenths < 35) return { text: `${stars}★`, tone: 'destructive' };
  if (row.ratingTenths < 42) return { text: `${stars}★`, tone: 'secondary' };
  return { text: `${stars}★`, tone: 'default' };
}

/** Dish price — cents to a display price. Never coloured: every dish has one,
 *  so a tone here would be decoration rather than signal. */
export function priceCentsLabel(dish: { priceCents: number }): SeamBadge {
  return { text: `$${(dish.priceCents / 100).toFixed(2)}`, tone: 'default' };
}
