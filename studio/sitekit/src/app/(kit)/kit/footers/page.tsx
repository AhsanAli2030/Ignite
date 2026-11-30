import type { Metadata } from 'next';
import { SiteFooter, type FooterForm } from '@/kit';

export const metadata: Metadata = { title: 'Kit footers', robots: { index: false } };

const FORMS: FooterForm[] = ['columns', 'one-line', 'giant-type', 'panels', 'colophon'];
const TONES = { columns: 'ink', 'one-line': 'canvas', 'giant-type': 'accent', panels: 'canvas', colophon: 'surface' } as const;

/** Each footer form, stacked for a look, from the template's own `site`. Not measured by kit-fit, whose pages are named. */
export default function KitFooters() {
  return FORMS.map((form) => (
    <div key={form} data-gallery-piece={`SiteFooter.${form}`} className="border-b border-rule">
      <p className="px-[var(--gutter)] pb-3 pt-10 text-xs text-muted">{form}</p>
      <SiteFooter form={form} tone={TONES[form]} />
    </div>
  ));
}
