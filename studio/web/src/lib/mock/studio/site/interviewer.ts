/**
 * A scripted stand-in for the site Interviewer (the real one is an Agent SDK run with update_brief and ask).
 * It records the answer against the dimension that was asked, then asks about the weakest one in the current
 * stage, so the prototype behaves like the real loop.
 */
import { applySitePatch, siteCoverage, siteStageOf, type AnswerEffects, type AskControl, type BriefPatch, type SetPatch, type SiteBrief, type SiteDimensionKey } from 'studio-shared';
import { siteThings } from '@/lib/studio/brief/site-sentences';
import { linker } from '@/lib/studio/brief/sentences';
import { asksQuestion, openQuestionPatch, removalOf, takeOut } from '../interviewer';
import { effectsOf } from '../previews';

/** `label` and `about`: what the map says of the question and what it is about (a mention ref), as the interviewer's `ask` tool gives them; `control` and `focus`: how it is answered and the words of it that it is about. */
type Turn = { patches: SetPatch[]; question: string; dimension: SiteDimensionKey; suggestions: string[]; label: string; about: string; control?: AskControl; focus?: string };
const auto = (a: string) => /decide for me|you choose|propose|skip/i.test(a);
const camel = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+(.)/g, (_, c: string) => c.toUpperCase()).replace(/[^a-zA-Z0-9]/g, '').replace(/^[^a-z]+/, '') || 'page';
const kebab = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const list = (s: string) => s.split(/,|\band\b|\+|;|\n/i).map((x) => x.trim()).filter((x) => x.length > 1 && x.length < 40);

function patchesFor(b: SiteBrief, dim: SiteDimensionKey, a: string): SetPatch[] {
  const d = auto(a);
  switch (dim) {
    case 'purpose':
      return [
        { path: 'site.primaryAction', value: { label: d ? 'Get in touch' : a.slice(0, 40), goal: d ? 'An enquiry' : a } },
        ...(b.context.industry ? [] : [{ path: 'context.industry', value: b.site.oneLiner.slice(0, 80) }]),
      ];
    case 'audience':
      return [{ path: 'site.audience', value: d ? 'People nearby looking for exactly this, and those who were recommended it' : a }, { path: 'context.goals', value: 'More of the right enquiries' }];
    case 'pages': {
      const names = d ? ['Home', 'About', 'Services', 'Contact'] : ['Home', ...list(a)];
      const have = new Set(b.pages.map((p) => p.key));
      return names.filter((n) => !have.has(camel(n))).map((n) => ({ path: 'pages.-', value: { key: camel(n), title: n.replace(/^./, (c) => c.toUpperCase()), path: n.toLowerCase() === 'home' ? '/' : `/${kebab(n)}`, purpose: `${n}, from the interview`, sections: ['An opening line', 'The details', 'A next step'] } }));
    }
    case 'content':
      return d || !b.content.story
        ? [{ path: 'content.story', value: d ? `${b.site.name} began with a simple idea and a lot of care.` : a }, { path: 'content.offerings', value: [{ title: 'What we do best', text: '' }, { title: 'For first-timers', text: '' }, { title: 'For regulars', text: '' }] }, { path: 'content.faqs', value: [{ q: 'Where are you?', a: '' }, { q: 'How do I book?', a: '' }, { q: 'What does it cost?', a: '' }] }]
        : [{ path: 'content.offerings', value: list(a).map((t) => ({ title: t, text: '' })) }];
    case 'voice':
      return [{ path: 'voice.tone', value: d ? 'Warm, plain and confident' : a }];
    case 'contact':
      return [
        ...(a.includes('@') ? [{ path: 'contact.email', value: a.match(/\S+@\S+/)![0] }] : [{ path: 'contact.email', value: `hello@${b.site.slug || 'example'}.com` }]),
        { path: 'contact.forms', value: [{ key: 'enquiry', title: 'Get in touch', purpose: 'A first enquiry', fields: [{ key: 'name', label: 'Your name', type: 'text', required: true }, { key: 'email', label: 'Email', type: 'email', required: true }, { key: 'message', label: 'Message', type: 'longText', required: true }], sendTo: a.match(/\S+@\S+/)?.[0] ?? `hello@${b.site.slug || 'example'}.com`, success: 'Thank you — we’ll reply within two working days.' }] },
      ];
    case 'look':
      return [{ path: 'design', value: { ...b.design, direction: d ? 'Studio designs an original look' : a, fromPerson: !d } }];
    case 'motion':
      return [{ path: 'motion', value: { level: /calm|still|quiet|subtle/i.test(a) ? 'calm' : /bold|loud|fun|lively/i.test(a) ? 'bold' : 'lively', ideas: d ? ['Sections fade up as you scroll'] : [a] } }];
  }
}

const QUESTIONS: Record<SiteDimensionKey, [question: string, suggestions: string[], label: string, control: AskControl, focus: string]> = {
  purpose: ['What is the one thing a visitor should do before they leave — get in touch, book, visit or buy?', ['Get in touch', 'Book a visit', 'Decide for me'], 'The one thing to do?', { kind: 'choice' }, 'one thing'],
  audience: ['Who arrives on the site, and what are they hoping to find in the first ten seconds?', ['Locals looking for us', 'People who were recommended us', 'Decide for me'], 'Who arrives?', { kind: 'words' }, 'first ten seconds'],
  pages: ['Besides the home page, which pages do people need — about, services, work, prices, contact?', ['About', 'Services', 'Work', 'Contact'], 'Which other pages?', { kind: 'multi', on: [0, 1, 3] }, 'which pages'],
  content: ['What do you offer, in your own words — the three things people come to you for?', ['I’ll list them', 'Decide for me'], 'What do you offer?', { kind: 'words' }, 'your own words'],
  voice: ['How should it sound when it talks to people: warm and plain, formal and precise, or playful?', ['Warm and plain', 'Formal and precise', 'Playful'], 'How should it sound?', { kind: 'choice' }, 'sound'],
  contact: ['When someone fills in the form, which email address should it go to?', ['Decide for me'], 'Where do forms go?', { kind: 'words' }, 'email address'],
  look: ['Do you have a logo or photographs to upload, or a look in mind — colours, a site you admire, a mood?', ['I’ll upload my logo', 'Studio designs an original look'], 'A look in mind?', { kind: 'choice' }, 'a look in mind'],
  motion: ['How should the site move: calm and still like a book, gently lively, or bold and playful when you touch it?', ['Calm, slow reveals', 'Gently lively', 'Bold and playful'], 'How should it move?', { kind: 'choice' }, 'the site move'],
};

/** The page a topic's question is about: the one that carries it (contact: the page that says so), the home page for the rest that name no page. */
const pageOf = (b: SiteBrief, dim: SiteDimensionKey) => {
  const page = dim === 'contact' ? b.pages.find((p) => /contact|enquir/i.test(`${p.key} ${p.title}`)) : dim === 'purpose' || dim === 'pages' ? b.pages.find((p) => p.path === '/') : undefined;
  return page ? `page:${page.key}` : '';
};

/**
 * What the scripted interviewer makes of words the person wrote into a website's brief (an edit, not an answer): "Take out: X" removes
 * the list item that says X (nothing, when none does); words that end in "?" are an open question (it decides nothing); any other
 * words are a motion idea.
 */
export function siteEditPatches(b: SiteBrief, text: string): BriefPatch[] {
  const gone = takeOut(text);
  if (gone !== null) return [removalOf(b, gone)].filter((p) => p !== null);
  const words = text.trim();
  return [asksQuestion(words) ? openQuestionPatch(linker(siteThings(b)), words) : { path: 'motion.ideas.-', value: words }];
}

/**
 * What each suggestion of the question about `dim` would do to the brief (the interviewer's `preview_answers`). The pages question is a multi: each page's patches stand alone,
 * so the home page, which any answer to it adds when the brief has none, is not one of them (a pick of two pages would add it twice).
 */
export const siteEffectsFor = (b: SiteBrief, dim: SiteDimensionKey, suggestions: string[]): AnswerEffects =>
  effectsOf(b, suggestions, (s) => patchesFor(b, dim, s).filter((p) => dim !== 'pages' || (p.value as { key?: string } | null)?.key !== 'home'), applySitePatch);

/** `forced`: the patches are these and not what the answer makes (a picked suggestion's effects are already in `b`, so `[]`). */
export function siteInterviewTurn(b: SiteBrief, asked: SiteDimensionKey | null, answer: string, apply: (b: SiteBrief, p: SetPatch) => SiteBrief, forced?: SetPatch[]): Turn {
  const dim = asked ?? 'purpose';
  // a picked suggestion's effects are in `b` already; the pages' do not carry the home page (each stands alone), so the interviewer writes it itself
  const home = forced?.length === 0 && dim === 'pages' && b.pages.length > 0 && !b.pages.some((p) => p.path === '/');
  const patches = home ? patchesFor(b, dim, '') : forced ?? patchesFor(b, dim, answer);
  let next = b;
  for (const p of patches) { try { next = apply(next, p); } catch { /* the mock keeps going */ } }
  const cov = siteCoverage(next);
  const stage = siteStageOf(next, cov);
  if (!stage.focus) {
    return { patches, label: '', about: '', dimension: 'pages', question: `That covers it: ${next.pages.length} pages, ${next.contact.forms.length} form${next.contact.forms.length === 1 ? '' : 's'}, and the look comes next. Anything missing before you review the brief?`, suggestions: ['Review the brief', 'Add a page'] };
  }
  const [question, suggestions, label, control, focus] = QUESTIONS[stage.focus];
  return { patches, dimension: stage.focus, question, suggestions, label, about: pageOf(next, stage.focus), control, focus };
}
