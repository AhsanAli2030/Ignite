/**
 * [owned] Bespoke web-side seam functions for the "realty" module.
 * Scaffolded once by `module:gen`; never regenerated or overwritten.
 *
 * `tone` is passed straight to `<Badge variant={tone}>`, so it must be one of
 * the four variants `components/ui/badge.tsx` defines.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';

/** Thresholds are in cents, matching the `money` field type. */
const PREMIUM_CENTS = 1_500_000_00;
const MID_CENTS = 500_000_00;

// priceCentsLabel(property) → { text, tone }: the generated money column would
// render £1,500,000.00 — accurate and unreadable in a list. This abbreviates to
// the band an agent actually thinks in, and tones by segment so the premium
// stock is findable without sorting.
export function priceCentsLabel(property: { priceCents: number }): { text: string; tone: Tone } {
  const pounds = property.priceCents / 100;
  const text =
    pounds >= 1_000_000
      ? `£${(pounds / 1_000_000).toFixed(pounds >= 10_000_000 ? 0 : 2)}M`
      : `£${Math.round(pounds / 1000)}k`;

  if (property.priceCents >= PREMIUM_CENTS) return { text, tone: 'default' };
  if (property.priceCents >= MID_CENTS) return { text, tone: 'secondary' };
  return { text, tone: 'outline' };
}
