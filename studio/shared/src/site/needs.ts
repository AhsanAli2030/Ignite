/**
 * The facts a website can't work without and Studio may not invent (websites design §16): where visitors' messages go,
 * the address of a place people visit, and a venue's opening hours. The interview asks them in its form, as typed
 * answers (`input`), instead of leaving them for the person to find on the Brief; code writes the answers into the
 * Brief (`applyNeeded`), never a model. A blank answer leaves the fact out, and the site goes without it (the forms send
 * to the account's email, set at Approve).
 */
import type { InterviewAnswer, InterviewQuestion } from '../interview';
import type { BriefPatch } from '../patch';
import type { SiteBrief } from './brief';

export const NEED_IDS = { email: 'needEmail', address: 'needAddress', hours: 'needHours' } as const;

export function isEmail(s: string): boolean {
  return /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[A-Za-z]{2,}$/.test(s.trim());
}

const VISIT = /\b(visit|find us|location|directions|where we are|opening hours|our (?:space|venue|studio|shop|store|restaurant|clinic|school))\b/i;

/** A place people come to: a venue, a school, an event, or a site with a page about visiting. */
export function placeToVisit(b: SiteBrief): boolean {
  if (b.site.type === 'hospitality' || b.site.type === 'event' || b.site.type === 'education') return true;
  if (b.content.places.length) return true;
  return b.pages.some((p) => VISIT.test(`${p.path.replace(/[/-]/g, ' ')} ${p.title} ${p.purpose} ${p.sections.join(' ')}`));
}

const hasAddress = (b: SiteBrief) => !!b.contact.address.trim() || b.content.places.some((p) => p.address.trim());
const hasHours = (b: SiteBrief) => b.content.places.some((p) => !!p.hours?.trim());

/** The questions still open, most important first (at most three). `accountEmail` prefills the email. */
export function neededFacts(b: SiteBrief, opts: { accountEmail?: string } = {}): InterviewQuestion[] {
  const out: InterviewQuestion[] = [];
  const open = b.contact.forms.filter((f) => !isEmail(f.sendTo));
  if (!isEmail(b.contact.email) || open.length) {
    out.push({
      id: NEED_IDS.email, header: 'Email', dimension: 'contact', multiSelect: false, options: [],
      question: open.length === 1 ? `Which email address should messages from “${open[0].title}” go to?`
        : open.length ? 'Which email address should messages from the site\'s forms go to?' : 'Which email address should visitors write to?',
      input: { kind: 'email', placeholder: 'name@example.com', ...(opts.accountEmail && isEmail(opts.accountEmail) ? { value: opts.accountEmail } : {}) },
    });
  }
  if (placeToVisit(b) && !hasAddress(b)) {
    out.push({
      id: NEED_IDS.address, header: 'Address', dimension: 'contact', multiSelect: false, options: [],
      question: 'What address do visitors come to?', input: { kind: 'text', placeholder: 'Street, town and postcode' },
    });
  }
  if (b.site.type === 'hospitality' && !hasHours(b)) {
    out.push({
      id: NEED_IDS.hours, header: 'Opening hours', dimension: 'contact', multiSelect: false, options: [],
      question: 'When are you open?', input: { kind: 'text', placeholder: 'Mon–Fri 8–6, Sat 9–4' },
    });
  }
  return out;
}

/** The Brief patches for the typed answers (empty, or not an email, changes nothing). */
export function applyNeeded(b: SiteBrief, answers: InterviewAnswer[]): BriefPatch[] {
  const typed = (id: string) => (answers.find((a) => a.id === id)?.other ?? '').trim();
  const patches: BriefPatch[] = [];
  const email = typed(NEED_IDS.email);
  if (isEmail(email)) {
    if (!isEmail(b.contact.email)) patches.push({ path: 'contact.email', value: email });
    b.contact.forms.forEach((f, i) => { if (!isEmail(f.sendTo)) patches.push({ path: `contact.forms.${i}.sendTo`, value: email }); });
  }
  const address = typed(NEED_IDS.address).slice(0, 300);
  if (address && !hasAddress(b)) patches.push({ path: 'contact.address', value: address });
  const hours = typed(NEED_IDS.hours).slice(0, 300);
  if (hours && !hasHours(b)) {
    if (b.content.places.length) patches.push({ path: 'content.places.0.hours', value: hours });
    else patches.push({ path: 'content.places.-', value: { name: b.site.name.trim() || 'Visit us', address: address || b.contact.address, hours } });
  }
  return patches;
}

/** The Approve-time default: every form without a real address sends to the account's email. */
export function defaultSendTo(b: SiteBrief, accountEmail: string): BriefPatch[] {
  if (!isEmail(accountEmail)) return [];
  return b.contact.forms.flatMap((f, i) => (isEmail(f.sendTo) ? [] : [{ path: `contact.forms.${i}.sendTo`, value: accountEmail }]));
}
