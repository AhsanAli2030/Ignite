# factory — seam contract

One line per seam scaffolded in `factory.seams.ts`, describing the intent an
implementation (hand-written or AI-filled) must satisfy.

- completedQtyLabel(workOrder) → { text, tone }: band the completedQty number, e.g. <= 0 → destructive, a low threshold → secondary, else default.
- statusLabel(productionStep) → { text, tone }: humanize the status enum (SCREAMING_SNAKE → "Title Case") and pick a Badge tone per value.
- severityLabel(qualityCheck) → { text, tone }: humanize the severity enum (SCREAMING_SNAKE → "Title Case") and pick a Badge tone per value.
