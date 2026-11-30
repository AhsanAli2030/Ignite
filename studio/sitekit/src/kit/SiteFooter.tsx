import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { site } from '@/site/config';
import { credits } from '@/site/credits';
import { LinkButton } from './Button';
import { cn } from './cn';
import { Logo } from './Logo';
import { Container, Section, type SectionProps } from './Section';
import type { SiteLink } from './types';

/**
 * The footer's form (2026-11-30: every site's footer was the same two columns with the right side empty, so a site's
 * variety card picks one of these). Five arrangements, not five restyles:
 *   columns     the mark and the note, then a column for each group of links, the contact details and hours, small print under a rule
 *   one-line    a single row: the mark, a few links, one way to reach them, the year
 *   giant-type  a short row of links and the contact details, then the name set as wide as the page
 *   panels      two or three tinted panels: how to visit or reach them, the pages, the main action
 *   colophon    a quiet centred block: the mark, a line about them, the links inline, the details, small print
 * Everything comes from `site` (footer, contact, nav): each contact detail is shown once, and nothing is made up.
 */
export type FooterForm = 'columns' | 'one-line' | 'giant-type' | 'panels' | 'colophon';

export interface SiteFooterProps {
  form: FooterForm;
  /** The footer's colours, as a Section's. */
  tone?: SectionProps['tone'];
  /** The footer's own surface: a background, a rule, its type. */
  className?: string;
  /** The small titles over a group of links or details. */
  headingClassName?: string;
  /** Each link. */
  linkClassName?: string;
  /** The name where it is set in type (giant-type): its face, weight and case. */
  nameClassName?: string;
  /** How large the giant name runs against the page's width: 1 fills it, 0.8 leaves air (a wide or uppercase face needs less). */
  nameSize?: number;
  /** Each panel (panels). */
  panelClassName?: string;
  /** The words the kit adds when the site's own columns don't name them. */
  labels?: { contact?: string; hours?: string; follow?: string; pages?: string };
  logoHeight?: number;
  /** One more quiet line above the small print: a registration, a licence, something the site holds. */
  children?: ReactNode;
}

type Detail = { key: string; label: string; href?: string };

const CONTACT_HREF = /^(?:mailto:|tel:)|google\.[a-z.]+\/maps|maps\.google\.|maps\.apple\.|goo\.gl\/maps/i;
const flat = (s: string) => s.toLowerCase().replace(/\s+/g, '');
const digits = (s: string) => s.replace(/[^\d+]/g, '');

/** What the footer has to arrange, each thing once: link groups without the contact details, the details, hours, socials, the action. */
function parts(labels: NonNullable<SiteFooterProps['labels']>) {
  const { footer, contact, nav } = site;
  const socialUrls = new Set(contact.socials.map((s) => s.url));
  const inColumns = footer.columns.flatMap((c) => c.links.filter((l) => CONTACT_HREF.test(l.href)).map((l) => ({ ...l, title: c.title })));
  const groups = footer.columns
    .map((c) => ({ title: c.title, links: c.links.filter((l) => !CONTACT_HREF.test(l.href) && !socialUrls.has(l.href)) }))
    .filter((c) => c.links.length);

  const details: Detail[] = [];
  const address = contact.address.trim();
  const phone = contact.phone.trim();
  const email = contact.email.trim();
  if (address) details.push({ key: 'address', label: address, href: inColumns.find((l) => flat(l.label) === flat(address))?.href });
  if (phone) details.push({ key: 'phone', label: phone, href: `tel:${digits(phone)}` });
  if (email) details.push({ key: 'email', label: email, href: `mailto:${email}` });
  // a detail only the columns hold (a second number, a press address) is kept; one the site's contact already gave is not repeated
  const seen = new Set(details.flatMap((d) => [flat(d.label), d.href ?? '']));
  for (const l of inColumns) {
    const same = seen.has(flat(l.label)) || seen.has(l.href) || (l.href.startsWith('tel:') && !!phone && digits(l.href.slice(4)) === digits(phone));
    if (!same) { details.push({ key: l.href, label: l.label, href: l.href }); seen.add(flat(l.label)); seen.add(l.href); }
  }

  const pages: SiteLink[] = [];
  for (const l of groups.flatMap((g) => g.links)) if (!pages.some((p) => p.href === l.href)) pages.push(l);
  const socialTitle = footer.columns.find((c) => c.links.some((l) => socialUrls.has(l.href)))?.title;
  return {
    groups,
    pages,
    details,
    hours: (footer.hours ?? []).map((h) => h.trim()).filter(Boolean),
    socials: contact.socials,
    action: footer.action ?? nav.cta ?? null,
    note: footer.note.trim(),
    titles: {
      contact: inColumns[0]?.title || labels.contact || 'Contact',
      hours: labels.hours || 'Hours',
      follow: socialTitle || labels.follow || 'Follow',
      pages: labels.pages || groups[0]?.title || 'Pages',
    },
  };
}

const LINK = 'underline-offset-4 transition-colors duration-200 hover:underline';

/** A link to a page of the site, or out of it. */
function A({ link, className, children }: { link: { href?: string; label: string }; className?: string; children?: ReactNode }) {
  const body = children ?? link.label;
  if (!link.href) return <span className={className}>{body}</span>;
  if (link.href.startsWith('/') || link.href.startsWith('#')) return <Link href={link.href} className={className}>{body}</Link>;
  const out = /^https?:\/\//.test(link.href);
  return <a href={link.href} className={className} {...(out ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{body}</a>;
}

/** The site's footer in one of five forms; style it with tone, className, linkClassName and the design's own type. */
export function SiteFooter(p: SiteFooterProps) {
  const { form, tone = 'canvas', className, headingClassName, linkClassName, nameClassName, nameSize = 1, panelClassName, labels = {}, logoHeight = 36, children } = p;
  const d = parts(labels);
  const link = cn(LINK, linkClassName);
  const heading = cn('font-body text-sm text-muted', headingClassName);
  const row = 'inline-block py-1 [overflow-wrap:anywhere]';
  const year = new Date().getFullYear();
  const logo = (h = logoHeight) => (
    <Link href="/" aria-label={`${site.name}, home`} className="inline-block max-w-full">
      <Logo height={h} className="whitespace-normal" />
    </Link>
  );
  const extra = children || credits.length ? (
    <div className="space-y-1 text-sm text-muted">
      {children}
      {credits.map((c) => <p key={c}>{c}</p>)}
    </div>
  ) : null;
  const socials = (cls?: string) => d.socials.length ? (
    <ul aria-label={d.titles.follow} className={cn('flex flex-wrap gap-x-5 gap-y-1', cls)}>
      {d.socials.map((s) => <li key={s.url}><A link={{ label: s.network, href: s.url }} className={cn(row, link)} /></li>)}
    </ul>
  ) : null;
  const detailList = (cls?: string) => (
    <ul className={cn('space-y-1', cls)}>
      {d.details.map((x) => <li key={x.key}><A link={x} className={cn(row, x.href && link)} /></li>)}
    </ul>
  );
  const hoursList = (cls?: string) => d.hours.length ? (
    <ul className={cn('space-y-1 text-muted', cls)}>{d.hours.map((h) => <li key={h}>{h}</li>)}</ul>
  ) : null;

  if (form === 'one-line') {
    const reach = d.details.find((x) => x.key === 'phone') ?? d.details.find((x) => x.key === 'email');
    return (
      <Section as="footer" tone={tone} pad="none" data-footer-form={form} className={cn('border-t border-rule', className)}>
        <Container width="wide" className="flex flex-col gap-x-10 gap-y-3 py-6 text-sm md:flex-row md:items-center md:justify-between">
          <div className="shrink-0">{logo(Math.min(logoHeight, 28))}</div>
          <nav aria-label="Footer" className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-1">
            {d.pages.slice(0, 5).map((l) => <A key={l.href} link={l} className={cn(row, link)} />)}
            {reach ? <A link={reach} className={cn(row, link)} /> : null}
          </nav>
          <p className="shrink-0 text-muted">© {year}</p>
        </Container>
        {extra ? <Container width="wide" className="pb-6">{extra}</Container> : null}
      </Section>
    );
  }

  if (form === 'giant-type') {
    // the name as wide as the page: one line, or two when it is long, sized from its longest line (container width units, so it fits any screen)
    const name = site.name.trim();
    const words = name.split(/\s+/);
    let lines = [name];
    if (name.length > 16 && words.length > 1) {
      let best = 1;
      for (let i = 1; i < words.length; i++) {
        const longest = (k: number) => Math.max(words.slice(0, k).join(' ').length, words.slice(k).join(' ').length);
        if (longest(i) < longest(best)) best = i;
      }
      lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')];
    }
    const longest = Math.max(4, ...lines.map((l) => l.length));
    const size = (100 / (longest * 0.62)) * Math.min(Math.max(nameSize, 0.3), 1.2);
    return (
      <Section as="footer" tone={tone} pad="none" data-footer-form={form} className={cn('overflow-hidden pt-[clamp(3rem,6vw,5rem)]', className)}>
        <Container width="wide">
          <div className="flex flex-col gap-x-12 gap-y-6 md:flex-row md:items-start md:justify-between">
            <nav aria-label="Footer" className="flex min-w-0 flex-wrap gap-x-7 gap-y-1">
              {d.pages.slice(0, 8).map((l) => <A key={l.href} link={l} className={cn(row, link)} />)}
            </nav>
            {d.details.length || d.hours.length ? (
              <address className="shrink not-italic md:max-w-[22rem] md:text-right">
                {detailList()}
                {hoursList('mt-1')}
              </address>
            ) : null}
          </div>
          <div className="mt-[clamp(2rem,5vw,4rem)] [container-type:inline-size]">
            <p className={cn('font-heading text-[11vw] font-semibold leading-[0.86] tracking-tight', nameClassName)} style={{ fontSize: `${size.toFixed(2)}cqw` } as CSSProperties}>
              {lines.map((l) => <span key={l} className="block whitespace-nowrap">{l}</span>)}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-6 text-sm text-muted">
            <p>© {year} {site.name}</p>
            {socials()}
          </div>
          {extra ? <div className="pb-6">{extra}</div> : null}
        </Container>
      </Section>
    );
  }

  if (form === 'panels') {
    const panel = cn('flex flex-col gap-4 rounded-site bg-surface p-6 md:p-8', panelClassName);
    const visit = d.details.length || d.hours.length;
    const act = d.action || d.note;
    const count = [visit, d.pages.length, act].filter(Boolean).length;
    return (
      <Section as="footer" tone={tone} pad="sm" data-footer-form={form} className={className}>
        <Container width="wide">
          <div className={cn('grid gap-4', count >= 2 && 'md:grid-cols-2', count >= 3 && 'lg:grid-cols-3')}>
            {visit ? (
              <address className={cn(panel, 'not-italic')}>
                <h2 className={heading}>{d.titles.contact}</h2>
                {d.details.length ? detailList('text-lg') : null}
                {d.hours.length ? <div><h3 className={heading}>{d.titles.hours}</h3>{hoursList('mt-1')}</div> : null}
              </address>
            ) : null}
            {d.pages.length ? (
              <nav aria-label="Footer" className={panel}>
                <h2 className={heading}>{d.titles.pages}</h2>
                <ul className="grid grid-cols-2 gap-x-6 gap-y-1">
                  {d.pages.map((l) => <li key={l.href}><A link={l} className={cn(row, link)} /></li>)}
                </ul>
              </nav>
            ) : null}
            {act ? (
              <div data-tone={tone === 'ink' ? 'canvas' : 'ink'} className={cn(panel, 'justify-between bg-canvas text-ink', count >= 3 && 'md:col-span-2 lg:col-span-1')}>
                {d.note ? <p className="text-lg leading-snug">{d.note}</p> : <span />}
                {d.action ? <div><LinkButton href={d.action.href}>{d.action.label}</LinkButton></div> : null}
              </div>
            ) : null}
          </div>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 text-sm text-muted">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">{logo(Math.min(logoHeight, 28))}<p>© {year}</p></div>
            {socials()}
          </div>
          {extra ? <div className="mt-4">{extra}</div> : null}
        </Container>
      </Section>
    );
  }

  if (form === 'colophon') {
    return (
      <Section as="footer" tone={tone} pad="md" data-footer-form={form} className={cn('text-center', className)}>
        <Container width="narrow" className="flex flex-col items-center gap-6">
          {logo(Math.round(logoHeight * 1.1))}
          {d.note ? <p className="max-w-[34rem] text-muted">{d.note}</p> : null}
          {d.pages.length ? (
            <nav aria-label="Footer" className="flex flex-wrap justify-center gap-x-6 gap-y-1">
              {d.pages.map((l) => <A key={l.href} link={l} className={cn(row, link)} />)}
            </nav>
          ) : null}
          {d.details.length || d.hours.length ? (
            <address className="not-italic text-sm">
              {d.details.length ? (
                <ul className="flex flex-col items-center gap-x-6 sm:flex-row sm:flex-wrap sm:justify-center">
                  {d.details.map((x) => <li key={x.key}><A link={x} className={cn(row, x.href && link)} /></li>)}
                </ul>
              ) : null}
              {hoursList('mt-1')}
            </address>
          ) : null}
          {socials('justify-center text-sm')}
          {extra}
          <p className="text-sm text-muted">© {year} {site.name}</p>
        </Container>
      </Section>
    );
  }

  // columns
  const reach = d.details.length || d.hours.length;
  const cols = d.groups.length + (reach ? 1 : 0);
  return (
    <Section as="footer" tone={tone} pad="md" data-footer-form="columns" className={className}>
      <Container width="wide">
        <div
          style={{ '--footer-cols': Math.max(cols, 1) } as CSSProperties}
          className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.7fr)_repeat(var(--footer-cols),minmax(0,1fr))]"
        >
          <div className="sm:col-span-2 lg:col-span-1">
            {logo(Math.round(logoHeight * 1.3))}
            {d.note ? <p className="mt-5 max-w-[30rem] text-muted">{d.note}</p> : null}
          </div>
          {d.groups.map((g) => (
            <nav key={g.title} aria-label={g.title}>
              <h2 className={heading}>{g.title}</h2>
              <ul className="mt-3 space-y-1">
                {g.links.map((l) => <li key={l.href}><A link={l} className={cn(row, link)} /></li>)}
              </ul>
            </nav>
          ))}
          {reach ? (
            <address className="not-italic">
              <h2 className={heading}>{d.titles.contact}</h2>
              {d.details.length ? detailList('mt-3') : null}
              {hoursList(d.details.length ? 'mt-3' : 'mt-3')}
            </address>
          ) : null}
        </div>
        <div className="mt-14 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t border-rule pt-6 text-sm text-muted">
          <p>© {year} {site.name}</p>
          {socials()}
        </div>
        {extra ? <div className="mt-4">{extra}</div> : null}
      </Container>
    </Section>
  );
}
