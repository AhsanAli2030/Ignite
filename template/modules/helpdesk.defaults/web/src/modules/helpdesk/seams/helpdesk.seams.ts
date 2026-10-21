/**
 * [owned] Bespoke web-side seam functions for the "helpdesk" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep.
 *
 * `tone` goes straight to `<Badge variant={tone}>`, so it must be one of the
 * four variants `components/ui/badge.tsx` defines — there is no `warning`.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';
type Labelled = { text: string; tone: Tone };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Under this much time left, an open ticket reads as an alarm. */
const AT_RISK_MS = 2 * HOUR;

/** `45m`, `3h 20m`, `2d 4h` — compact enough for a table cell. */
function span(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / MINUTE));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    const rest = minutes % 60;
    return rest ? `${hours}h ${rest}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours ? `${days}d ${restHours}h` : `${days}d`;
}

function toTime(value: string | Date | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

/**
 * The SLA cell: a live countdown while the ticket is open, and a verdict once
 * it has been resolved.
 *
 *  - open, past due            -> "Breached 1h 5m ago"  (destructive)
 *  - open, under 2h left       -> "Due in 45m"          (destructive)
 *  - open, otherwise           -> "Due in 6h"           (secondary)
 *  - resolved/closed in time   -> "Met"                 (outline)
 *  - resolved/closed too late  -> "Missed by 2h"        (destructive)
 *  - cancelled                 -> "—"                   (outline)
 *
 * Called with the whole row by the generated column, so it reads `state` and
 * `resolvedAt` as well as `slaDueAt`. Dates may arrive as ISO strings (raw
 * JSON) or Dates (parsed DTO) — both are accepted. Never throws: an
 * unfinished or failing label would take the whole list page down.
 */
export function slaDueAtLabel(ticket: {
  slaDueAt?: string | Date | null;
  state?: string | null;
  resolvedAt?: string | Date | null;
}): Labelled {
  const due = toTime(ticket.slaDueAt);
  if (due === null) return { text: '—', tone: 'outline' };
  if (ticket.state === 'CANCELLED') return { text: '—', tone: 'outline' };

  const resolved = toTime(ticket.resolvedAt);
  if (resolved !== null && (ticket.state === 'RESOLVED' || ticket.state === 'CLOSED')) {
    return resolved <= due ? { text: 'Met', tone: 'outline' } : { text: `Missed by ${span(resolved - due)}`, tone: 'destructive' };
  }

  const left = due - Date.now();
  if (left < 0) return { text: `Breached ${span(-left)} ago`, tone: 'destructive' };
  if (left < AT_RISK_MS) return { text: `Due in ${span(left)}`, tone: 'destructive' };
  return { text: `Due in ${span(left)}`, tone: 'secondary' };
}
