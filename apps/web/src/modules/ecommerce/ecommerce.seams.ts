/**
 * [owned] Bespoke web-side seam functions for the "ecommerce" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./ecommerce.seams.contract.md
 * for what each function below is expected to do.
 */

export function stockLabel(product: { stock: number }): 'in' | 'low' | 'out' {
  if (product.stock <= 0) return 'out';
  if (product.stock <= 5) return 'low';
  return 'in';
}
