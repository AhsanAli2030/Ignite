/**
 * [owned] Bespoke web-side seam functions for the "school" module.
 * Scaffolded once by `module:gen`; never regenerated or overwritten.
 *
 * `tone` is passed straight to `<Badge variant={tone}>`, so it must be one of
 * the four variants `components/ui/badge.tsx` defines.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';

// gradeLevelLabel(cls) → { text, tone }: a bare integer in a column reads as
// an id, not a year group. Rendering it as "Year 9" and banding it by key
// stage lets a registrar scan a class list by cohort instead of doing the
// arithmetic in their head.
export function gradeLevelLabel(cls: { gradeLevel: number }): { text: string; tone: Tone } {
  const text = `Year ${cls.gradeLevel}`;
  if (cls.gradeLevel >= 12) return { text, tone: 'default' }; // sixth form
  if (cls.gradeLevel >= 10) return { text, tone: 'secondary' }; // exam years
  return { text, tone: 'outline' };
}
