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

// Require a note saying what the task is waiting on. A BLOCKED task with no
// reason is unactionable by anyone but its author, which defeats the point of
// a shared board.
export async function guardBlock(ctx: TodoLifecycleCtx): Promise<void> {
  if (!ctx.note?.trim()) {
    throw new BadRequestException('Say what this task is blocked on — someone else has to be able to clear it');
  }
}

// Require a note with the reason for dropping the task.
export async function guardCancel(ctx: TodoLifecycleCtx): Promise<void> {
  if (!ctx.note?.trim()) {
    throw new BadRequestException('A note with the reason for cancelling is required');
  }
}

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
