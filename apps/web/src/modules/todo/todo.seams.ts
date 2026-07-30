/**
 * [owned] Bespoke web-side seam functions for the "todo" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./todo.seams.contract.md
 * for what each function below is expected to do.
 */

// TODO(seam): statusLabel(todo) → { text, tone }: humanize the status enum (SCREAMING_SNAKE → "Title Case") and pick a Badge tone per value.
export function statusLabel(todo: { status: string }): { text: string; tone: 'default' | 'secondary' | 'destructive' | 'outline' } {
  throw new Error('unimplemented: statusLabel');
}

// TODO(seam): dueDateLabel(...): no inferred use-site convention yet — describe intent + fix the signature by hand.
export function dueDateLabel(input: unknown): unknown {
  throw new Error('unimplemented: dueDateLabel');
}
