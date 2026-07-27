# amazonstore — seam contract

One line per seam scaffolded in `amazonstore.seams.ts`, describing the intent an
implementation (hand-written or AI-filled) must satisfy.

- statusLabel(...): no inferred use-site convention yet — describe intent + fix the signature by hand.
- priceCentsLabel(productVariant) → 'in' | 'low' | 'out': priceCents <= 0 → 'out', priceCents <= 5 → 'low', else 'in'.
- stockLabel(productVariant) → 'in' | 'low' | 'out': stock <= 0 → 'out', stock <= 5 → 'low', else 'in'.
