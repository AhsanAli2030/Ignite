/**
 * [owned] Bespoke web-side seam functions for the "restaurant" module.
 * Scaffolded once by `module:gen`; never regenerated or overwritten.
 *
 * `tone` is passed straight to `<Badge variant={tone}>`, so it must be one of
 * the four variants `components/ui/badge.tsx` defines.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';

// categoryLabel(item) → { text, tone }: a menu is read by course, so the
// category badge carries the running order of a service — starters and mains
// lead, drinks and sides sit back.
export function categoryLabel(item: { category: string }): { text: string; tone: Tone } {
  switch (item.category) {
    case 'MAIN':
      return { text: 'Main', tone: 'default' };
    case 'STARTER':
      return { text: 'Starter', tone: 'secondary' };
    case 'DESSERT':
      return { text: 'Dessert', tone: 'secondary' };
    case 'SIDE':
      return { text: 'Side', tone: 'outline' };
    default:
      return { text: 'Drink', tone: 'outline' };
  }
}
