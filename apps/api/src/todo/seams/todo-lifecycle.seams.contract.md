# todo.todoLifecycle — workflow seam contract

One line per stub scaffolded in `todo-lifecycle.seams.ts`, describing the intent an
implementation (hand-written or AI-filled) must satisfy. Both guard and effect
run inside the transition's $transaction (use `ctx.tx`).

- guardBlock(ctx) — veto `block` by throwing: Require a note saying what the task is waiting on — a blocked task with no reason cannot be unblocked by anyone else.
- effectComplete(ctx) — after `complete`: Stamp completedAt with the moment the task was finished.
- guardCancel(ctx) — veto `cancel` by throwing: Require a note with the reason for dropping the task.
- effectReopen(ctx) — after `reopen`: Clear completedAt — the task is live again and must not read as finished.
