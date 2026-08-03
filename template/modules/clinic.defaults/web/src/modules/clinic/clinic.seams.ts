/**
 * [owned] Bespoke web-side seam functions for the "clinic" module.
 * Scaffolded once by `module:gen`; never regenerated or overwritten.
 *
 * `tone` is passed straight to `<Badge variant={tone}>`, so it must be one of
 * the four variants `components/ui/badge.tsx` defines.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';

// appointmentTypeLabel(appointment) → { text, tone }: humanize the type and
// carry the front desk's triage order — an EMERGENCY should be visible from
// across the waiting room, routine follow-ups should not compete with it.
export function appointmentTypeLabel(appointment: {
  appointmentType: string;
}): { text: string; tone: Tone } {
  switch (appointment.appointmentType) {
    case 'EMERGENCY':
      return { text: 'Emergency', tone: 'destructive' };
    case 'PROCEDURE':
      return { text: 'Procedure', tone: 'default' };
    case 'CONSULTATION':
      return { text: 'Consultation', tone: 'secondary' };
    case 'FOLLOW_UP':
      return { text: 'Follow-up', tone: 'outline' };
    default:
      return { text: 'Screening', tone: 'outline' };
  }
}
