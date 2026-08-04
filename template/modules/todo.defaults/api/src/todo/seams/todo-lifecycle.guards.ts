import { BadRequestException } from '@nestjs/common';
import type { TodoLifecycleCtx } from '../workflows/todo-lifecycle.machine';

/**
 * [owned] Guard/effect implementations for the "todoLifecycle" workflow
 * (module "todo"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten, so it's yours to fill in and keep. The generated
 * todo-lifecycle.service.ts dispatches to these by name; see
 * ./todo-lifecycle.seams.contract.md for what each function must do.
 *
 * Both effects write `completedAt` on the subject row itself. That is safe
 * inside apply's `$transaction`: the generated service re-reads the row after
 * any effect runs, so the caller receives the stamped value rather than the
 * pre-effect snapshot.
 */

// Stamp completedAt with the moment the task was finished. The workflow's
// history row records *who* and *when* for the audit trail; completedAt is the
// denormalised copy the list column and any "finished this week" filter read.
export async function effectComplete(ctx: TodoLifecycleCtx): Promise<void> {
  await ctx.tx.todo.update({
    where: { id: ctx.row.id },
    data: { completedAt: new Date() },
  });
}

// Clear completedAt — the task is live again and must not read as finished.
// Without this a reopened task keeps a completion date in the past, which is
// worse than no date at all.
export async function effectReopen(ctx: TodoLifecycleCtx): Promise<void> {
  await ctx.tx.todo.update({
    where: { id: ctx.row.id },
    data: { completedAt: null },
  });
}
