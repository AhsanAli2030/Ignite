# factory.workOrderFlow — workflow seam contract

One line per stub scaffolded in `work-order-flow.seams.ts`, describing the intent an
implementation (hand-written or AI-filled) must satisfy. Both guard and effect
run inside the transition's $transaction (use `ctx.tx`).

- guardRelease(ctx) — veto `release` by throwing: Require quantity > 0 and dueDate on or after plannedStart.
- guardHold(ctx) — veto `hold` by throwing: Require a note naming the blocker.
- guardComplete(ctx) — veto `complete` by throwing: Require completedQty + rejectedQty to equal quantity.
- guardCancel(ctx) — veto `cancel` by throwing: Require a note with the cancellation reason.
