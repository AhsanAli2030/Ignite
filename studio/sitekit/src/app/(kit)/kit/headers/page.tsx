import type { Metadata } from 'next';
import { SiteHeader, type HeaderForm } from '@/kit';

export const metadata: Metadata = { title: 'Kit headers', robots: { index: false } };

const FORMS: HeaderForm[] = ['bar', 'centred', 'pill', 'strip', 'overlay', 'bottom', 'stacked', 'ledger'];
const LINKS = [
  { label: 'Coffees', href: '/kit' },
  { label: 'Café', href: '/kit/blocks' },
  { label: 'Cuppings', href: '/kit/effects' },
  { label: 'Wholesale', href: '/kit/charts' },
];

/** Each header form (not the rail: it shifts the whole page), stacked for a look. Not measured by kit-fit, which hides headers. */
export default function KitHeaders() {
  return FORMS.map((form) => (
    <div key={form} data-gallery-piece={`SiteHeader.${form}`} className="relative isolate h-40 overflow-hidden border-b border-rule [transform:translateZ(0)]">
      <p className="absolute bottom-3 left-4 text-xs text-muted">{form}</p>
      <SiteHeader form={form} links={LINKS} cta={{ label: 'Book a cupping', href: '/kit' }} strip={<><span>Open today 7am to 6pm</span><a href="tel:+441130000000" className="underline">0113 000 0000</a></>} />
    </div>
  ));
}
