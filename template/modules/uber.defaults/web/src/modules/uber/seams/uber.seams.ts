/**
 * [owned] Bespoke web-side seam functions for the "uber" module.
 * Scaffolded once by `module:gen`; never regenerated or overwritten.
 *
 * `tone` is passed straight to `<Badge variant={tone}>`, so it must be one of
 * the four variants `components/ui/badge.tsx` defines.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';

// statusLabel(driver) → { text, tone }: humanize the driver status and answer
// "can this driver be dispatched right now?" — SUSPENDED is the only alarm.
export function statusLabel(driver: { status: string }): { text: string; tone: Tone } {
  switch (driver.status) {
    case 'ACTIVE':
      return { text: 'Active', tone: 'default' };
    case 'SUSPENDED':
      return { text: 'Suspended', tone: 'destructive' };
    default:
      return { text: 'Inactive', tone: 'secondary' };
  }
}
