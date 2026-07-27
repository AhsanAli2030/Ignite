# delivery — seam contract

One line per seam scaffolded in `delivery.seams.ts`, describing the intent an
implementation (hand-written or AI-filled) must satisfy.

- ratingTenthsLabel(vendor) → { text, tone }: band the ratingTenths number, e.g. <= 0 → destructive, a low threshold → secondary, else default.
- statusLabel(vendor) → { text, tone }: humanize the status enum (SCREAMING_SNAKE → "Title Case") and pick a Badge tone per value.
- priceCentsLabel(dish) → { text, tone }: band the priceCents number, e.g. <= 0 → destructive, a low threshold → secondary, else default.
