/**
 * [owned] Bespoke web-side seam functions for the "gym" module.
 * Scaffolded once by `module:gen`; never regenerated or overwritten.
 *
 * `tone` is passed straight to `<Badge variant={tone}>`, so it must be one of
 * the four variants `components/ui/badge.tsx` defines.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';

// categoryLabel(gymClass) → { text, tone }: humanize the class category and
// group it by intensity, so a timetable scans by effort rather than by
// alphabet — the high-intensity sessions are the ones front desk gets asked
// about, and they should not look like a gentle stretch class.
export function categoryLabel(gymClass: { category: string }): { text: string; tone: Tone } {
  switch (gymClass.category) {
    case 'HIIT':
      return { text: 'HIIT', tone: 'destructive' };
    case 'BOXING':
      return { text: 'Boxing', tone: 'destructive' };
    case 'SPIN':
      return { text: 'Spin', tone: 'default' };
    case 'STRENGTH':
      return { text: 'Strength', tone: 'default' };
    case 'PILATES':
      return { text: 'Pilates', tone: 'secondary' };
    default:
      return { text: 'Yoga', tone: 'secondary' };
  }
}
