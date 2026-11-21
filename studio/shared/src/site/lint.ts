/** Site lint: contradictions in a site Brief. Blocking items stop Approve; advisory items are shown beside them. */
import type { LintItem } from '../lint';
import type { SiteBrief } from './brief';
import { isEmail } from './needs';

export const SITE_PATH = /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/;

export function siteLint(b: SiteBrief): LintItem[] {
  const out: LintItem[] = [];
  const block = (section: string, message: string) => out.push({ level: 'blocking', section, message });
  const advise = (section: string, message: string) => out.push({ level: 'advisory', section, message });
  const dupes = (section: string, what: string, xs: string[]) => {
    const seen = new Set<string>();
    for (const x of xs) {
      if (seen.has(x)) block(section, `${what} "${x}" is used twice`);
      seen.add(x);
    }
  };

  dupes('Pages', 'The key', b.pages.map((p) => p.key));
  dupes('Pages', 'The address', b.pages.map((p) => p.path));
  dupes('Contact & forms', 'The form', b.contact.forms.map((f) => f.key));
  if (b.pages.length && !b.pages.some((p) => p.path === '/')) block('Pages', 'There is no home page (the address "/")');
  for (const p of b.pages) {
    if (!SITE_PATH.test(p.path)) block('Pages', `${p.title}: "${p.path}" isn't a web address like / or /our-work`);
    if (!p.sections.length) advise('Pages', `${p.title} has no sections yet`);
  }
  for (const f of b.contact.forms) {
    if (!f.fields.length) block('Contact & forms', `The ${f.title} form has no fields`);
    // never blocking: the interview asks for the address, and Approve sends what has none to the account's email
    if (!f.sendTo.trim()) advise('Contact & forms', `The ${f.title} form will send its messages to your account's email until you give an address`);
    else if (!isEmail(f.sendTo)) advise('Contact & forms', `The ${f.title} form's address "${f.sendTo.trim().slice(0, 60)}" isn't an email address: its messages will go to your account's email`);
  }
  const assets = new Set(b.assets.map((a) => a.key));
  if (b.assets.filter((a) => a.kind === 'logo').length > 1) advise('Images', 'More than one logo: the first one is used');
  for (const a of b.assets) if (a.kind === 'photo' && !a.alt.trim()) advise('Images', `${a.label || a.file} has no description for screen readers`);
  void assets;

  if (!b.site.primaryAction.label.trim()) advise('Overview', 'No main action for visitors (book, enquire, visit, buy…)');
  if (b.pages.length && !b.contact.forms.length && !b.contact.email.trim() && !b.contact.phone.trim()) advise('Contact & forms', 'Visitors have no way to get in touch');
  return out;
}
