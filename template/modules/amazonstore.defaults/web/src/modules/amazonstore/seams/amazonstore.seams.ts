/**
 * [owned] Bespoke web-side seam functions for the "amazonstore" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./amazonstore.seams.contract.md
 * for what each function below is expected to do.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

// priceCentsLabel(productVariant) → formatted price; free/zero prices flagged.
export function priceCentsLabel(productVariant: { priceCents: number }): { text: string; tone: Tone } {
  const text = `$${(productVariant.priceCents / 100).toFixed(2)}`;
  return { text, tone: productVariant.priceCents <= 0 ? 'destructive' : 'default' };
}

