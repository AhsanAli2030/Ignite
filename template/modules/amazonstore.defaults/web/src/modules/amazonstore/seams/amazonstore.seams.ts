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

// statusLabel(product) → humanized status + a tone per value.
export function statusLabel(product: { status: string }): { text: string; tone: Tone } {
  const tone: Tone = product.status === 'ACTIVE' ? 'default' : product.status === 'DRAFT' ? 'secondary' : 'outline';
  return { text: titleCase(product.status), tone };
}

// priceCentsLabel(productVariant) → formatted price; free/zero prices flagged.
export function priceCentsLabel(productVariant: { priceCents: number }): { text: string; tone: Tone } {
  const text = `$${(productVariant.priceCents / 100).toFixed(2)}`;
  return { text, tone: productVariant.priceCents <= 0 ? 'destructive' : 'default' };
}

// stockLabel(productVariant) → banded stock: out (<=0), low (<10), else count.
export function stockLabel(productVariant: { stock: number }): { text: string; tone: Tone } {
  if (productVariant.stock <= 0) return { text: 'Out of stock', tone: 'destructive' };
  if (productVariant.stock < 10) return { text: `Low · ${productVariant.stock}`, tone: 'secondary' };
  return { text: `${productVariant.stock} in stock`, tone: 'default' };
}
