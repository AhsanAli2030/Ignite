/**
 * Viewer-timezone rendering (platform rule TZ-3).
 * Stored timestamps are UTC; every view renders in the viewer's own timezone,
 * with the origin timezone shown where it differs. Native Intl — no dependency.
 */

/** The viewer's IANA timezone, e.g. "Europe/Berlin". */
export function viewerTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Short zone label for the current locale, e.g. "GMT+1". */
export function zoneLabel(timeZone: string = viewerTimeZone(), at: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat(undefined, { timeZone, timeZoneName: 'short' }).formatToParts(at);
  return parts.find((p) => p.type === 'timeZoneName')?.value ?? timeZone;
}

export function formatTime(at: Date, timeZone: string = viewerTimeZone()): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(at);
}

export function formatDate(at: Date, timeZone: string = viewerTimeZone()): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(at);
}

/** Integer minutes → "8h 30m" / "45m" / "0m". */
export function formatMinutes(total: number): string {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h && rem) return `${h}h ${rem}m`;
  if (h) return `${h}h`;
  return `${rem}m`;
}

/**
 * The stored wall-clock time (HH:MM) of an attendance timestamp.
 * Mock records encode origin-local wall-clock into the UTC string, so reading it
 * back in UTC returns the time the user entered.
 */
export function wallClock(isoUtc: string): string {
  return isoUtc.slice(11, 16);
}
