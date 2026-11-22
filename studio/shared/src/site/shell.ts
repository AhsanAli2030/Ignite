/**
 * A website's shell, from its Brief alone, with no model: its pages (the Brief's, in order, as stubs for the page
 * writers to fill), the navigation, the footer and the forms, each form assigned to the page that will hold it. The
 * one run writes it the moment it starts, so every page can be written at once and the site can be set up before any
 * page has words (websites one-run design §4.3).
 */
import type { SiteBrief } from './brief';
import { sitePlanSchema, type PlanPage, type SitePlan } from './plan';

type Page = SiteBrief['pages'][number];
const SIGNIFICANT = /^[a-z]{4,}$/;
const STOP = new Set(['form', 'forms', 'page', 'with', 'your', 'their', 'from', 'that', 'this', 'about', 'send', 'sends', 'message', 'messages']);
const CONTACT = /\b(contact|enquir\w*|inquir\w*|book\w*|reserv\w*|appointment\w*|apply|get in touch|quote|visit\w*)\b/i;

const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => SIGNIFICANT.test(w) && !STOP.has(w));
const textOf = (p: Page) => `${p.key} ${p.path.replace(/[/-]/g, ' ')} ${p.title} ${p.purpose} ${p.sections.join(' ')}`.toLowerCase();

/**
 * Which page holds each form. The strongest sign is a section the Brief already planned as that form ("Booking form" on
 * /book), then a page named for it, then the contact page; home only when nothing else says so. With no sign at all,
 * the contact page, else the last page.
 */
export function assignForms(b: SiteBrief): Record<string, string> {
  const pages = b.pages;
  if (!pages.length) return {};
  const home = pages.find((p) => p.path === '/') ?? pages[0];
  const contact = pages.find((p) => p !== home && CONTACT.test(`${p.path} ${p.title}`)) ?? pages.find((p) => p !== home && CONTACT.test(textOf(p)));
  const out: Record<string, string> = {};
  for (const f of b.contact.forms) {
    const own = [...new Set(words(`${f.key.replace(/([A-Z])/g, ' $1')} ${f.title} ${f.purpose}`))];
    const hits = (t: string) => own.filter((w) => t.toLowerCase().includes(w)).length;
    let best: Page | undefined;
    let score = 0;
    for (const p of pages) {
      const formIntents = p.sections.filter((x) => /\bform\b/i.test(x));
      const s = 4 * formIntents.filter((x) => hits(x) > 0).length + (formIntents.length ? 2 : 0)
        + 3 * hits(`${p.key} ${p.path.replace(/[/-]/g, ' ')} ${p.title}`) + hits(`${p.purpose} ${p.sections.join(' ')}`)
        + (p === contact ? 2 : 0) - (p === home && pages.length > 1 ? 2 : 0);
      if (s > score) { score = s; best = p; }
    }
    out[f.key] = best?.key ?? contact?.key ?? pages[pages.length - 1].key;
  }
  return out;
}

const mapsHref = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

/** The plan as it starts: every page a stub, the navigation, the footer and the forms. */
export function shellFromBrief(b: SiteBrief): { plan: SitePlan; formPage: Record<string, string> } {
  const formPage = assignForms(b);
  const pages: PlanPage[] = b.pages.map((p) => ({ key: p.key, path: p.path, title: p.title, seo: { title: '', description: '' }, sections: [] }));
  const home = pages.find((p) => p.path === '/') ?? pages[0];
  const firstForm = b.contact.forms[0];
  const ctaPage = (firstForm && formPage[firstForm.key]) || pages.find((p) => p !== home && CONTACT.test(`${p.path} ${p.title}`))?.key;
  const ctaLabel = b.site.primaryAction.label.trim() || (ctaPage ? 'Get in touch' : '');
  const contact = [
    ...(b.contact.email.trim() ? [{ label: b.contact.email.trim(), href: `mailto:${b.contact.email.trim()}` }] : []),
    ...(b.contact.phone.trim() ? [{ label: b.contact.phone.trim(), href: `tel:${b.contact.phone.replace(/[^\d+]/g, '')}` }] : []),
    ...(b.contact.address.trim() ? [{ label: b.contact.address.trim(), href: mapsHref(b.contact.address.trim()) }] : []),
  ];
  const plan = sitePlanSchema.parse({
    nav: {
      links: pages.filter((p) => p !== home).map((p) => ({ label: p.title, page: p.key })),
      ...(ctaPage && ctaLabel ? { cta: { label: ctaLabel.slice(0, 40), page: ctaPage } } : {}),
    },
    footer: {
      columns: [
        { title: b.site.name.trim() || 'Pages', links: pages.map((p) => ({ label: p.title, page: p.key })) },
        ...(contact.length ? [{ title: 'Contact', links: contact }] : []),
        ...(b.contact.socials.length ? [{ title: 'Follow', links: b.contact.socials.map((s) => ({ label: s.network, href: s.url })) }] : []),
      ],
      note: b.site.oneLiner.trim(),
    },
    pages,
    forms: b.contact.forms,
  });
  return { plan, formPage };
}
