/**
 * A website's plan-mode interview (2026-11-26, docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md): what the
 * website interviewer (studio/builder/src/site/interviewer.ts) must have written before it may ask a round (`siteUnderstandingGaps`)
 * and before it may finish (`siteFinishGaps`), what Studio decided for the person (`siteDecidedOf`), when the Brief can be built
 * (`siteBriefReady`), and the plain lines the chat notes as the Brief is written (`describeSitePatch`). Pure, no I/O; the API, the
 * builder and the page share them, so the three agree.
 */
import { isEmail } from './needs';
import { PART_LABEL, partsSentence } from './kit-choice';
import { siteCoverage, SITE_APPROVE_AT } from './coverage';
import { siteLint } from './lint';
import { normaliseExperience, type SiteBrief } from './brief';
import { saysEnough } from './asks';

/** The one-liner still as the person typed it (the description's start): it is to be said again in Studio's words. */
export function rawSiteOneLiner(b: Pick<SiteBrief, 'site'>, description: string): boolean {
  const one = b.site.oneLiner.trim().toLowerCase().replace(/\s+/g, ' ');
  const said = description.trim().toLowerCase().replace(/\s+/g, ' ');
  return !one || one === said || (one.length > 40 && said.startsWith(one));
}

/** What must be written before a round is asked: the name, and the one-liner in Studio's own words (the film's first scene). */
export function siteUnderstandingGaps(b: SiteBrief, description: string): string[] {
  const gaps: string[] = [];
  if (!b.site.name.trim()) gaps.push('site.name: the organisation’s name (from the description, else a short, plain one)');
  if (rawSiteOneLiner(b, description)) gaps.push('site.oneLiner: what the site is for, in one plain sentence of at most 25 words, in your own words, not the request as typed');
  return gaps;
}

/** The default design direction when the person described none. */
export const STUDIO_DESIGNS = 'Studio designs an original look';

/**
 * What must be written before the interview may finish: the Brief whole enough to build (coverage at `SITE_APPROVE_AT`, nothing
 * blocking), a home page and every page with at least two sections, the visitor's main action, every form with fields, the voice and
 * a design direction (`STUDIO_DESIGNS` when the person described none), and, with `o.asks`, what the person asked for recorded (`asks`) when
 * their description says more than a few words. Empty when it may finish.
 */
export function siteFinishGaps(b: SiteBrief, description: string, o: { asks?: boolean } = {}): string[] {
  const gaps = siteUnderstandingGaps(b, description);
  // what the person asked for is recorded (`o.asks`: STUDIO_ASKS is on): only for a description that says more than a few words, and never for a site read from a URL
  if (o.asks && !b.source && saysEnough(description) && !b.asks?.length) gaps.push('asks: record each concrete thing the person asked for, in their own words, with the page that carries it (and the piece that does it, when one fits)');
  const cov = siteCoverage(b);
  if (cov.total < SITE_APPROVE_AT) {
    const weak = Object.entries(cov.byDimension).filter(([, v]) => v < 80).map(([k, v]) => `${k} ${v}%`);
    gaps.push(`coverage is ${cov.total}% and must reach ${SITE_APPROVE_AT}%: fill ${weak.join(', ') || 'what is thin'} with professional defaults (marked samples where a fact is unknown)`);
  }
  for (const l of siteLint(b)) if (l.level === 'blocking') gaps.push(`${l.section}: ${l.message}`);
  if (!b.pages.length) gaps.push('pages: the site’s pages, a home page ("/") first');
  for (const p of b.pages) if (p.sections.length < 2) gaps.push(`pages: “${p.title}” needs at least two sections (what each says, in a few words)`);
  if (!b.site.primaryAction.label.trim()) gaps.push('site.primaryAction: the one thing a visitor should do (its button’s words and its goal)');
  if (!b.voice.tone.trim()) gaps.push('voice.tone: how the site sounds, in a few words');
  if (!b.design.direction.trim()) gaps.push(`design.direction: the look in words, or “${STUDIO_DESIGNS}” when the person described none`);
  return gaps;
}

/** The Brief can be built: whole enough and nothing blocking (the interview's end is the API's other half of "ready"). */
export function siteBriefReady(b: SiteBrief): boolean {
  return siteCoverage(b).total >= SITE_APPROVE_AT && !siteLint(b).some((l) => l.level === 'blocking');
}

/**
 * What Studio decided that the person may want to check, as at most `max` short lines: where the forms' messages go, the look when
 * Studio designs it, and the kit's heavy parts with why. Used when the API ends an interview itself, and appended by the builder
 * when the model named none of these.
 */
export function siteDecidedOf(b: SiteBrief, max = 6): string[] {
  const out: string[] = [];
  const to = b.contact.forms.map((f) => f.sendTo.trim()).find(isEmail) || (isEmail(b.contact.email) ? b.contact.email.trim() : '');
  if (b.contact.forms.length) out.push(to ? `Form messages go to ${to}` : 'Form messages go to your account’s email');
  if (!b.design.fromPerson && (!b.design.direction.trim() || b.design.direction.startsWith('Studio designs'))) out.push('The look: an original design, made for this site');
  const parts = normaliseExperience(b.experience);
  if (parts.length) { const s = partsSentence(parts); out.push(`${s.charAt(0).toUpperCase()}${s.slice(1)}${b.kit.why ? `: ${b.kit.why}` : ''}`.slice(0, 200)); }
  else if (b.kit.plain) out.push('A plain site: no film, depth or 3D');
  return out.slice(0, max);
}

/** A website's Brief change in plain words, for the live feed of what Studio is noting as it reads. Null when not worth a line. */
export function describeSitePatch(path: string, value: unknown): string | null {
  const head = path.split('.');
  const label = (v: unknown) => (v && typeof v === 'object' ? String((v as { title?: unknown }).title ?? (v as { label?: unknown }).label ?? (v as { name?: unknown }).name ?? '') : '');
  const names = (xs: unknown) => (Array.isArray(xs) ? xs.map(label).filter(Boolean) : []);
  const many = (xs: string[]) => (xs.length > 6 ? `${xs.slice(0, 6).join(', ')} +${xs.length - 6}` : xs.join(', '));
  const one = head[head.length - 1] === '-' || /^\d+$/.test(head[head.length - 1] ?? '');
  switch (head[0]) {
    case 'site':
      if (head[1] === 'name' && typeof value === 'string' && value.trim()) return `Named it ${value.trim()}`;
      if (head[1] === 'oneLiner' && typeof value === 'string' && value.trim()) return `In short: ${value.trim()}`;
      if (head[1] === 'primaryAction') {
        const l = head[2] === 'label' ? String(value ?? '') : String((value as { label?: unknown })?.label ?? '');
        return l.trim() ? `Visitors’ first step: ${l.trim()}` : null;
      }
      if (!head[1] && value && typeof value === 'object' && (value as { name?: string }).name) return `Named it ${(value as { name: string }).name}`;
      return null;
    case 'context':
      if (head[1] === 'industry' && typeof value === 'string' && value.trim()) return `Field: ${value.trim()}`;
      return null;
    case 'pages': {
      if (head.length > 2) return null;
      const ps = one ? [label(value)].filter(Boolean) : names(value);
      return ps.length ? `Pages: ${many(ps)}` : null;
    }
    case 'contact':
      if (head[1] === 'forms') {
        if (head.length > 3) return null;
        const fs = head.length === 3 ? [label(value)].filter(Boolean) : names(value);
        return fs.length ? `Forms: ${many(fs)}` : null;
      }
      if (head[1] === 'phone' && typeof value === 'string' && value.trim()) return 'Phone noted';
      if (head[1] === 'address' && typeof value === 'string' && value.trim()) return 'Address noted';
      return null;
    case 'content':
      if (head[1] === 'offerings' && head.length <= 3) { const os = head.length === 3 ? [label(value)].filter(Boolean) : names(value); return os.length ? `Offers: ${many(os)}` : null; }
      if (head[1] === 'people' && head.length <= 3) { const ps = head.length === 3 ? [label(value)].filter(Boolean) : names(value); return ps.length ? `People: ${many(ps)}` : null; }
      return null;
    case 'voice':
      return head[1] === 'tone' && typeof value === 'string' && value.trim() ? `Voice: ${value.trim()}` : null;
    case 'design':
      if (head[1] === 'direction' && typeof value === 'string' && value.trim()) return value.startsWith('Studio designs') ? 'The look: an original design, made for this site' : `The look: ${value.trim()}`;
      return null;
    case 'motion':
      return head[1] === 'level' && typeof value === 'string' ? `Motion: ${value}` : null;
    case 'experience': {
      const parts = normaliseExperience(Array.isArray(value) ? value : []);
      return parts.length ? `The site will use ${parts.map((p) => PART_LABEL[p]).join(', ')}` : null;
    }
    default:
      return null;
  }
}
