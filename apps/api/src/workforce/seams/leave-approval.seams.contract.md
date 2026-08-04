# workforce.leaveApproval — workflow seam contract

One line per stub scaffolded in `leave-approval.seams.ts`, describing the intent an
implementation (hand-written or AI-filled) must satisfy. Both guard and effect
run inside the transition's $transaction (use `ctx.tx`).

- guardSubmit(ctx) — veto `submit` by throwing: Reject when endDate is before startDate, or when the employee already has an APPROVED leave overlapping the requested range.
- effectApprove(ctx) — after `approve`: Nothing else yet — attendance's status engine should count only APPROVED rows as leave; see attendance records.service.
- guardReject(ctx) — veto `reject` by throwing: Require a non-empty note explaining the rejection.
