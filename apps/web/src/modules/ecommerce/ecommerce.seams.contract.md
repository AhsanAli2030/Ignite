# ecommerce — seam contract

One line per seam scaffolded in `ecommerce.seams.ts`, describing the intent an
implementation (hand-written or AI-filled) must satisfy.

- stockLabel(product) → 'in' | 'low' | 'out': stock <= 0 → 'out', stock <= 5 → 'low', else 'in'.
