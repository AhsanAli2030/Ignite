/**
 * [owned] Bespoke web-side seam functions for the "cloud" module.
 * Scaffolded once by `module:gen`; never regenerated or overwritten.
 *
 * `tone` is passed straight to `<Badge variant={tone}>`, so it must be one of
 * the four variants `components/ui/badge.tsx` defines.
 */

type Tone = 'default' | 'secondary' | 'destructive' | 'outline';
type Labelled = { text: string; tone: Tone };

/** Families whose instances carry a cost worth noticing in a list. */
const EXPENSIVE_FAMILIES = ['C5', 'R5', 'G4DN'];

// typeLabel(instance) → { text, tone }: render the enum in the notation
// operators actually use (`T3_MICRO` → `t3.micro`) and tone by family, so the
// costly compute in a long fleet list is visible without opening a bill.
export function typeLabel(instance: { type: string }): Labelled {
  const [family = '', size = ''] = instance.type.split('_');
  const text = `${family.toLowerCase()}.${size.toLowerCase()}`;

  if (EXPENSIVE_FAMILIES.includes(family)) return { text, tone: 'default' };
  if (size === 'LARGE' || size === 'XLARGE' || size === '2XLARGE') return { text, tone: 'secondary' };
  return { text, tone: 'outline' };
}

// publicAccessLabel(bucket) → { text, tone }: a bare "true" in a column is the
// easiest thing in this whole module to skim past, and it is the one field
// where skimming past it is a security incident. Public reads destructive.
export function publicAccessLabel(bucket: { publicAccess: boolean }): Labelled {
  return bucket.publicAccess
    ? { text: 'Public', tone: 'destructive' }
    : { text: 'Private', tone: 'outline' };
}
