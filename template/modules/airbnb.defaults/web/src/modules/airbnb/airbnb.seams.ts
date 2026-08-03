/**
 * [owned] Bespoke web-side seam functions for the "airbnb" module.
 * Scaffolded once by `module:gen`; never regenerated or overwritten.
 *
 * `tone` is passed straight to `<Badge variant={tone}>`, so it must be one of
 * the four variants `components/ui/badge.tsx` defines.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';
type Labelled = { text: string; tone: Tone };

const PROPERTY_TYPE_TEXT: Record<string, string> = {
  APARTMENT: 'Apartment',
  HOUSE: 'House',
  VILLA: 'Villa',
  CONDO: 'Condo',
  TOWNHOUSE: 'Townhouse',
  CABIN: 'Cabin',
};

/** Whole-property lets sit apart from the shared-building stock. */
const WHOLE_PROPERTY = ['HOUSE', 'VILLA', 'CABIN'];

// propertyTypeLabel(property) → humanized type, toned so whole-property lets
// stand out from apartments and condos in a mixed listing table.
export function propertyTypeLabel(property: { propertyType: string }): Labelled {
  const text = PROPERTY_TYPE_TEXT[property.propertyType] ?? property.propertyType;
  return WHOLE_PROPERTY.includes(property.propertyType)
    ? { text, tone: 'default' }
    : { text, tone: 'secondary' };
}

// pricePerNightCentsLabel(property) → the nightly rate in the property's own
// currency, abbreviated. The generated money column always renders dollars;
// this module stores a `currency` per property, so the raw column would quietly
// mislabel every non-USD listing.
export function pricePerNightCentsLabel(property: {
  pricePerNightCents: number;
  currency: string;
}): Labelled {
  const symbol = property.currency === 'GBP' ? '£' : property.currency === 'EUR' ? '€' : '$';
  const perNight = property.pricePerNightCents / 100;
  const text = `${symbol}${Math.round(perNight)}/night`;
  return perNight >= 400 ? { text, tone: 'default' } : { text, tone: 'outline' };
}

// checkOutDateLabel(booking) → the checkout date plus the length of the stay.
// The seam is called with the whole row, so the nights count that the old
// (unwired) `nightCount` seam wanted is available right here — on the column
// where it is actually useful.
export function checkOutDateLabel(booking: {
  checkOutDate?: string | Date | null;
  checkInDate?: string | Date | null;
}): Labelled {
  if (!booking.checkOutDate) return { text: '—', tone: 'outline' };

  const out = new Date(booking.checkOutDate);
  if (Number.isNaN(out.getTime())) return { text: '—', tone: 'outline' };
  const dateText = out.toLocaleDateString();

  if (!booking.checkInDate) return { text: dateText, tone: 'outline' };
  const inn = new Date(booking.checkInDate);
  if (Number.isNaN(inn.getTime())) return { text: dateText, tone: 'outline' };

  // Both are `@db.Date` (midnight UTC), so a plain day difference is exact.
  const nights = Math.round((out.getTime() - inn.getTime()) / 86_400_000);
  if (nights <= 0) return { text: `${dateText} · invalid`, tone: 'destructive' };

  return {
    text: `${dateText} · ${nights} night${nights === 1 ? '' : 's'}`,
    tone: nights >= 7 ? 'default' : 'secondary',
  };
}

// ratingLabel(review) → the score as stars. A bare integer column makes the
// reader do the conversion; five glyphs do not.
export function ratingLabel(review: { rating: number }): Labelled {
  const score = Math.max(0, Math.min(5, Math.round(review.rating)));
  const text = `${'★'.repeat(score)}${'☆'.repeat(5 - score)}`;
  if (score <= 2) return { text, tone: 'destructive' };
  if (score >= 5) return { text, tone: 'default' };
  return { text, tone: 'secondary' };
}
