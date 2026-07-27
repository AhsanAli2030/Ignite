/**
 * [owned] Bespoke web-side seam functions for the "aliastore" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./aliastore.seams.contract.md
 * for what each function below is expected to do.
 */

// TODO(seam): statusLabel(...): no inferred use-site convention yet — describe intent + fix the signature by hand.
export function statusLabel(input: unknown): unknown {
  throw new Error('unimplemented: statusLabel');
}

// TODO(seam): priceCentsLabel(productVariant) → 'in' | 'low' | 'out': priceCents <= 0 → 'out', priceCents <= 5 → 'low', else 'in'.
export function priceCentsLabel(productVariant: { priceCents: number }): 'in' | 'low' | 'out' {
  throw new Error('unimplemented: priceCentsLabel');
}

// TODO(seam): stockLabel(productVariant) → 'in' | 'low' | 'out': stock <= 0 → 'out', stock <= 5 → 'low', else 'in'.
export function stockLabel(productVariant: { stock: number }): 'in' | 'low' | 'out' {
  throw new Error('unimplemented: stockLabel');
}
