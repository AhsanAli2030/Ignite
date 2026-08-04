/**
 * [owned] Bespoke web-side seam functions for the "todo" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./todo.seams.contract.md
 * for what each function below is expected to do.
 *
 * `tone` goes straight to `<Badge variant={tone}>`, so it must be one of the
 * four variants `components/ui/badge.tsx` defines — there is no `warning`.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';
type Labelled = { text: string; tone: Tone };

/** `IN_PROGRESS` → `In Progress`. */
function humanize(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function statusLabel(todo: { status: string }): Labelled {
  const text = humanize(todo.status);
  switch (todo.status) {
    case 'BLOCKED':
      return { text, tone: 'destructive' };
    case 'DONE':
      return { text, tone: 'default' };
    case 'CANCELLED':
      return { text, tone: 'outline' };
    default:
      // TODO, IN_PROGRESS
      return { text, tone: 'secondary' };
  }
}

/**
 * Relative due date — `Overdue by 3d`, `Today`, `Tomorrow`, `in 5d`.
 *
 * Reads `status` as well as `dueDate`, which the generated cell allows because
 * it calls this with the whole row. That matters: a finished task is never
 * overdue, so a DONE item past its date must not read as an alarm.
 *
 * `dueDate` is `date?` in the def, so the generated DTO types it with zod's
 * `.nullish()` — an OPTIONAL property that also admits `null`. Under this
 * app's `exactOptionalPropertyTypes`, a required `| undefined` param is not
 * the same thing, so the `?` here is load-bearing: without it this file does
 * not typecheck against its own generated call site.
 */
export function dueDateLabel(todo: { dueDate?: string | Date | null; status: string }): Labelled {
  if (!todo.dueDate) return { text: '—', tone: 'outline' };

  const due = new Date(todo.dueDate);
  if (Number.isNaN(due.getTime())) return { text: '—', tone: 'outline' };

  const closed = todo.status === 'DONE' || todo.status === 'CANCELLED';
  const dateText = due.toLocaleDateString();
  if (closed) return { text: dateText, tone: 'outline' };

  // Compare whole days in local time so "today" is not sensitive to the hour.
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(due) - startOfDay(new Date())) / 86_400_000);

  if (days < 0) return { text: `Overdue by ${Math.abs(days)}d`, tone: 'destructive' };
  if (days === 0) return { text: 'Today', tone: 'destructive' };
  if (days === 1) return { text: 'Tomorrow', tone: 'secondary' };
  return { text: `in ${days}d`, tone: 'secondary' };
}
