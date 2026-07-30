# todo — seam contract

One line per seam scaffolded in `todo.seams.ts`, describing the intent an
implementation (hand-written or AI-filled) must satisfy.

- statusLabel(todo) → { text, tone }: humanize the status enum (SCREAMING_SNAKE → "Title Case") and pick a Badge tone per value.
- dueDateLabel(...): no inferred use-site convention yet — describe intent + fix the signature by hand.
