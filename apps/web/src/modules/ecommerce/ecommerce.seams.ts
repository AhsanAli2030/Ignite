/**
 * [owned] Bespoke web-side seam functions for the "ecommerce" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./ecommerce.seams.contract.md
 * for what each function below is expected to do.
 */

// TODO(seam): stockLabel(product) → 'in' | 'low' | 'out': stock <= 0 → 'out', stock <= 5 → 'low', else 'in'.
export function stockLabel(product: { stock: number }): 'in' | 'low' | 'out' {
  throw new Error('unimplemented: stockLabel');
}
