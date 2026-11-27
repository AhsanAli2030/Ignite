/**
 * A website's interview in plan mode, scripted (docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md §3): what the website interviewer
 * (studio/builder/src/site/interviewer.ts) writes, without a model, for the mock's runs (batch-runs.ts, a website's kind). Ask first, then plan:
 * - `siteOpening`: the description read once. A read-back of three lines, then only what Studio understood, in the film's order (`siteChunks`): the site (its
 *   one line in Studio's words, who it is for, the one thing a visitor should do, its field and kind), then the pages it proposes (their sections wait for the
 *   answers). Then round 1: two questions of Studio's own (how it should feel, how much it moves), its pick chosen on each, and the facts a site needs that
 *   nobody may invent (studio-shared `neededBatch`: the forms' email, prefilled with the account's; the address of a place people visit; a venue's opening
 *   hours) as typed tabs, four at most; a fact that does not fit is asked in the follow-up. An older interview (one question a turn) being wrapped up, or one
 *   that asked before, is written whole and ends.
 * - `siteAnswers`: a round's answers. The rest of the brief in the film's order: each page's sections; what visitors do (the forms, where their messages go:
 *   the typed facts written as code writes them, `applyNeeded`), how to reach the organisation and what it offers; then the voice, the look, the motion and
 *   the kit (settled from the person's words, as the API's `settleKit`). Then the end, or a follow-up round: the facts round 1 had no room for (always, as the
 *   real one asks them while a round is left) and, with `followUp`, two more questions (the voice, what convinces a visitor). The follow-up's answers always end it.
 * Marrow & Grain is read as its fixture says (site/fixtures.ts); any other website from its description, with the defaults most small sites use.
 */
import {
  MAX_QUESTIONS, NEED_IDS, answerUtterances, answerWords, answersText, applyNeeded, applySitePatch, batchQuestionSchema, emptySiteBrief, hearKit, kitFit, kitWhy, neededBatch,
  normaliseExperience, rawSiteOneLiner, sameStyles, settleKit, siteDecidedOf, STUDIO_DESIGNS, type BatchAnswer, type BatchQuestion, type BriefPatch, type MessageForm, type SiteBrief,
  type SiteForm, type SitePage,
} from 'studio-shared';
import type { Ended } from '../interviewer';
import { SITES } from './fixtures';
import { siteEditPatches } from './interviewer';

/** The account's email in the prototype: the Email tab is prefilled with it, as the API prefills the project owner's (the seeded admin, whom the harness signs in as). */
export const ACCOUNT_EMAIL = 'admin@codecraft.dev';

/** A read of the scripted website interviewer: what it thinks first, its read-back (`say`), what it writes (one `update_brief` a chunk, in the film's order) and how it ends. */
export type SiteRead = { thoughts: string[]; say: string; chunks: BriefPatch[][]; end: Ended };

const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const low = (s: string) => s.replace(/^./, (c) => c.toLowerCase());
const sentence = (s: string) => `${s.trim().replace(/[.!?…]+$/, '')}.`;
const joined = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const numberOf = (n: number) => NUMBERS[n] ?? String(n);
const camel = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+(.)/g, (_, c: string) => c.toUpperCase()).replace(/[^a-zA-Z0-9]/g, '').replace(/^[^a-z]+/, '') || 'page';
const kebab = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const blank = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);
const applied = (b: SiteBrief, ps: BriefPatch[]) => ps.reduce((x, p) => { try { return applySitePatch(x, p); } catch { return x; } }, b);
const parse = (q: unknown) => batchQuestionSchema.parse(q);

/* ---------------------------------------------------------------- reading a description */

type SiteType = SiteBrief['site']['type'];
/** The kind of site its words say, the first that fits; else a business. */
const TYPES: [SiteType, RegExp][] = [
  ['hospitality', /\b(bak(?:ery|eries)|caf(?:e|é)s?|coffee|roast(?:er|ery|eries)|restaurants?|bistros?|bars?|pubs?|delis?|tea ?rooms?|brewer(?:y|ies)|hotels?|inns?|guest ?houses?)\b/i],
  ['education', /\b(schools?|colleges?|universit(?:y|ies)|courses?|classes|tutor\w*|nurser(?:y|ies)|academ(?:y|ies))\b/i],
  ['portfolio', /\b(portfolio|photograph\w*|illustrat\w*|artists?|designers?|architect\w*)\b/i],
  ['event', /\b(weddings?|festivals?|conferences?|events?|gigs?|concerts?)\b/i],
  ['nonprofit', /\b(charit(?:y|ies)|non-?profits?|foundations?|causes?|volunteer\w*)\b/i],
  ['product', /\b(products?|launch|gadgets?|devices?)\b/i],
];

/** The one thing a visitor does, by the verb the description uses for it: its page's title, and what the button brings in. */
const ACTIONS: Record<string, { title: string; goal: string; form: string; fields: SiteForm['fields'] }> = {
  order: { title: 'Order', goal: 'An order, with the date and the details', form: 'Order', fields: [{ key: 'date', label: 'When you need it', type: 'date', required: true }, { key: 'details', label: 'What you would like', type: 'longText', required: true }] },
  book: { title: 'Book', goal: 'A booking request, with the day and the time', form: 'Booking request', fields: [{ key: 'date', label: 'Day', type: 'date', required: true }, { key: 'guests', label: 'How many people', type: 'number', required: false }] },
  reserve: { title: 'Book', goal: 'A booking request, with the day and the time', form: 'Booking request', fields: [{ key: 'date', label: 'Day', type: 'date', required: true }, { key: 'guests', label: 'How many people', type: 'number', required: false }] },
  enquire: { title: 'Contact', goal: 'An enquiry from the right person', form: 'Enquiry', fields: [{ key: 'message', label: 'Message', type: 'longText', required: true }] },
  apply: { title: 'Apply', goal: 'An application, with the details', form: 'Application', fields: [{ key: 'about', label: 'About you', type: 'longText', required: true }] },
  donate: { title: 'Donate', goal: 'A donation, or a way to help', form: 'Pledge', fields: [{ key: 'amount', label: 'Amount', type: 'text', required: false }] },
};
const ACTION = /\b(order|book|reserve|enquire|apply|donate)\s+((?:a|an|the|your|their|our)\s+)?([a-z][\w-]*(?:\s+[a-z][\w-]*){0,2})/i;
/** What a visitor does, when the description says nothing of it: the usual button for this kind of site. */
const DEFAULT_ACTION: Record<SiteType, [label: string, goal: string]> = {
  hospitality: ['Visit us', 'A visit, with the opening hours and the way there'], education: ['Book an open day', 'An open-day booking'], portfolio: ['Start a project', 'An enquiry about a project'],
  event: ['Get tickets', 'A ticket, or a place on the list'], nonprofit: ['Donate', 'A donation, or a way to help'], product: ['Buy now', 'An order, or a question before it'],
  personal: ['Get in touch', 'A message'], business: ['Get in touch', 'An enquiry from the right person'], other: ['Get in touch', 'A message'],
};
/** Who visits, for each kind of site (`place`: where it is, when the description says). */
const AUDIENCE: Record<SiteType, (place: string, first: string) => string> = {
  hospitality: (p, f) => `People in ${p || 'the area'} looking for ${f || 'somewhere good to go'}, and visitors planning a trip`,
  education: () => 'Prospective students and their parents', portfolio: () => 'People looking to hire or commission the work', event: () => 'Guests, and people deciding whether to come',
  nonprofit: () => 'Supporters, volunteers and the people it helps', product: () => 'People comparing it with what they use now', personal: () => 'People who want to know the person behind the name',
  business: (p) => `People ${p ? `in ${p} ` : ''}looking for exactly this, and those who were recommended it`, other: () => 'People who were told about it',
};
/** The pages a kind of site has when its description names none of its own (Home first). */
const DEFAULT_PAGES: Record<SiteType, string[]> = {
  hospitality: ['Menu'], education: ['Courses', 'Open days'], portfolio: ['Work', 'About'], event: ['Programme', 'Tickets'], nonprofit: ['Our work', 'Get involved'],
  product: ['How it works', 'Pricing'], personal: ['About'], business: ['Services', 'About'], other: ['About'],
};

/** What the description says, as far as the script reads it: the organisation, where it is, what it offers, the one thing a visitor should do. */
type Reading = { type: SiteType; what: string; place: string; industry: string; offers: string[]; action: { verb: string; label: string } | null };

function readingOf(description: string): Reading {
  const text = description.trim().replace(/\s+/g, ' ');
  const rest = text.replace(/^(?:i want |we need |make |build )?(?:an?|the|our|my)?\s*(?:new\s+)?(?:portfolio\s+)?(?:website|web ?site|site|landing page|homepage)\s+(?:for|about)\s+/i, '');
  const [head, ...tail] = rest.split(/\s*[:;—–]\s*|\.\s+/);
  const what = head.split(/,\s*/)[0].replace(/^(?:our|my)\s+/i, '').trim();
  const place = /\bin ([A-Z][\w'’-]+(?: [A-Z][\w'’-]+)?)/.exec(what)?.[1] ?? '';
  const industry = cap(what.replace(/^(?:an?|the)\s+/i, '').replace(/\s+in\s+.+$/i, '').replace(/^(?:small|little|local|independent|family-run|neighbourhood|new)\s+/i, '').trim());
  const offers = tail.join(', ').split(/,\s*|\s+and\s+/).map((x) => x.replace(/^(?:and|with|plus)\s+/i, '').trim())
    .filter((x) => x.length > 1 && x.length < 32 && !/\b(a way|ways? to|where|so that|people can|order|book|reserve|buy|apply|donate)\b/i.test(x));
  const m = ACTION.exec(text), verb = m?.[1].toLowerCase() ?? '';
  const action = m ? { verb, label: cap(`${verb} ${m[2] ?? ''}${m[3]}`.replace(/\s+/g, ' ').split(' ').slice(0, 5).join(' ')) } : null;
  const type = TYPES.find(([, re]) => re.test(text))?.[0] ?? 'business';
  return { type, what: what || 'The site', place, industry: industry || 'Small business', offers: [...new Set(offers.map(cap))].slice(0, 3), action };
}

/** A page of the brief: its key, title, address and what it is for (its sections come with the plan). */
const pageOf = (title: string, purpose: string, home = false): SitePage => ({ key: home ? 'home' : camel(title), title, path: home ? '/' : `/${kebab(title)}`, purpose, sections: [] });

/* ---------------------------------------------------------------- what a first read understands */

const MARROW = 'marrowgrain';
/** Marrow & Grain's description, as the person would write it in plan mode (its fixture's facts: the arch, the cafés, what visitors do). */
export const MARROW_DESCRIPTION = 'A website for Marrow & Grain, our coffee roastery and café in Bristol. We roast single-origin beans in a railway arch in St Werburghs, sell them online to home brewers and supply 42 cafés across the South West. People should be able to buy coffee, ask about wholesale and find the café.';
const marrow = () => SITES.find((f) => f.slug === MARROW)!.brief;
/** The description a website's plan-mode interview starts from, by its fixture: Marrow & Grain's own, else the first words of its transcript. */
export const descriptionOf = (slug: string) => (slug === MARROW ? MARROW_DESCRIPTION : SITES.find((f) => f.slug === slug)?.transcript[0]?.[1] ?? '');

/**
 * What a first read writes before it asks, onto the brief as it is (`b`): the site (its one line in Studio's words, its kind, who it is for, the one thing a visitor
 * should do), its field, and the pages it proposes, without their sections. What the brief already says stays (an older interview's answers, a name).
 */
export function understandingOf(slug: string, b: SiteBrief, description: string): SiteBrief {
  const own = slug === MARROW ? marrow() : null, r = readingOf(description);
  const line = rawSiteOneLiner(b, description)
    ? own?.site.oneLiner ?? sentence(`${cap(r.what)}${r.offers.length ? `, with ${joined(r.offers.map(low))}` : ''}${r.action ? `, where you can ${low(r.action.label)}` : ''}`)
    : b.site.oneLiner;
  const type = own?.site.type ?? (b.site.type !== 'business' ? b.site.type : r.type);
  const [label, goal] = r.action ? [r.action.label, ACTIONS[r.action.verb]?.goal ?? DEFAULT_ACTION[type][1]] : DEFAULT_ACTION[type];
  const site = {
    ...b.site, name: b.site.name || own?.site.name || cap(r.what), oneLiner: line, type,
    audience: b.site.audience || own?.site.audience || AUDIENCE[type](r.place, low(r.offers[0] ?? '')),
    primaryAction: b.site.primaryAction.label ? b.site.primaryAction : own?.site.primaryAction ?? { label, goal },
  };
  const context = {
    ...b.context, persona: b.context.persona !== 'unknown' ? b.context.persona : own?.context.persona ?? 'owner', industry: b.context.industry || own?.context.industry || r.industry,
    goals: b.context.goals || own?.context.goals || `More ${r.action?.verb === 'order' ? 'orders' : r.action?.verb === 'book' || r.action?.verb === 'reserve' ? 'bookings' : 'of the right visitors'}, from a site that feels like the place`,
  };
  const pages = b.pages.length ? b.pages : own ? own.pages.map((p) => ({ ...p, sections: [] })) : proposedPages(r, type);
  return { ...b, site, context, pages };
}

/** The pages a description proposes: Home, a page for each thing it offers (or the usual ones for its kind), the one thing a visitor does, and a visit for a place people come to. */
function proposedPages(r: Reading, type: SiteType): SitePage[] {
  const out = [pageOf('Home', `The feeling of the place, and the way to ${low(r.action?.label ?? DEFAULT_ACTION[type][0])}`, true)];
  for (const o of r.offers.length ? r.offers : DEFAULT_PAGES[type]) out.push(pageOf(o, r.offers.length ? `${o}: what there is, with pictures and prices` : `${o}, in a few clear sections`));
  if (r.action && ACTIONS[r.action.verb]) out.push(pageOf(ACTIONS[r.action.verb].title, r.action.label));
  if (type === 'hospitality') out.push(pageOf('Visit', 'Opening hours, the address and a map'));
  else if (!r.action) out.push(pageOf('Contact', 'How to reach you, and a short form'));
  const keys = new Set<string>();
  return out.filter((p) => !keys.has(p.key) && !!keys.add(p.key)).slice(0, 5);
}

/* ---------------------------------------------------------------- the rounds */

/** How the site should feel: three answers, by the kind of site; Studio's pick the first. */
function feelOf(slug: string, b: SiteBrief): BatchQuestion {
  const answers = slug === MARROW
    ? [['Warm and a bit loud', 'Oat paper, espresso ink and one bottle-green accent'], ['Calm and crafted', 'Plenty of white, quiet type and close photographs'], ['Dark and moody', 'Deep roast colours, light type and low light']]
    : b.site.type === 'hospitality'
      ? [['Warm and welcoming', 'Soft paper, deep ink and close, warm photographs'], ['Bright and fresh', 'White space, one bright colour and light type'], ['Dark and cosy', 'Deep colours, warm light and evening photographs']]
      : [['Calm and clear', 'Plenty of white, one accent colour and quiet type'], ['Warm and friendly', 'Soft colours, rounder corners and warm photographs'], ['Bold and modern', 'Big type, one strong colour and sharp edges']];
  return parse({
    id: 'feel', header: 'The look', question: `How should ${b.site.name || 'the site'} feel when someone lands on it?`, lead: 'It sets the colours, the type and the pictures.',
    dimension: 'look', control: { kind: 'choice' }, pick: 0, suggestions: answers.map(([label, detail]) => ({ label, detail })),
  });
}
/** The usual moves for each level of motion, when the person named none. */
const MOVE_IDEAS: Record<SiteBrief['motion']['level'], string[]> = {
  calm: ['Things settle gently into place as you scroll'], lively: ['Sections glide in as you scroll', 'Pictures drift a little slower than the page'],
  bold: ['Big headlines that slide in', 'Pictures that tilt when you hover them'],
};
const MOVES: [label: string, detail: string, level: SiteBrief['motion']['level']][] = [
  ['Calm', 'Things settle gently into place as you scroll', 'calm'], ['Lively', 'Sections glide in and pictures drift', 'lively'], ['Bold', 'Big moves that catch the eye', 'bold'],
];
/** How much it moves: a scale from calm to bold, Studio's pick lively (Marrow & Grain's bold: its people asked for loud and fun). */
const movementOf = (slug: string): BatchQuestion => parse({
  id: 'movement', header: 'Movement', question: 'How much should the site move as people scroll?', lead: 'Movement is part of how it feels.', dimension: 'motion',
  control: { kind: 'scale', at: slug === MARROW ? 2 : 1 }, suggestions: MOVES.map(([label, detail]) => ({ label, detail })),
});

/**
 * Round 1: Studio's own questions, then as many of the facts the site needs as fit beside them in the four (`neededBatch`: the email first, prefilled with
 * the account's), as the real interviewer makes the round; what does not fit is asked in the follow-up.
 */
function roundOne(slug: string, b: SiteBrief, accountEmail: string): BatchQuestion[] {
  const own = [feelOf(slug, b), movementOf(slug)], facts = neededBatch(b, { accountEmail });
  return [...own, ...facts.slice(0, Math.max(0, MAX_QUESTIONS - own.length))];
}

/** The follow-up `followUp` asks (two short questions on what the first answers opened: the voice, and what convinces a visitor), each with Studio's pick. */
function followUpOf(slug: string, b: SiteBrief): BatchQuestion[] {
  const cafe = slug === MARROW;
  return [
    parse({ id: 'voice', header: 'The voice', question: 'How should the site sound when it talks to people?', lead: 'The words are most of the site.', dimension: 'voice', control: { kind: 'choice' }, pick: 0,
      suggestions: [{ label: cafe ? 'Friendly and a bit cheeky' : 'Warm and plain', detail: 'Like the person behind the counter' }, { label: 'Calm and precise', detail: 'Short sentences, no jokes' }, { label: 'Expert and detailed', detail: 'The detail a regular wants' }] }),
    parse({ id: 'proof', header: 'Proof', question: `What should convince a visitor to ${low(b.site.primaryAction.label || 'get in touch')}?`, dimension: 'content', control: { kind: 'multi', on: [0, 1] },
      suggestions: [{ label: cafe ? 'How many cafés you supply' : 'A number that matters', detail: 'A big figure where people decide' }, { label: 'A word from a customer', detail: 'A short quote, with their name' }, { label: 'Who is behind it', detail: 'The people, with a line each' }] }),
  ];
}

/** How a fact Studio asks itself is said in a sentence. */
const FACT_WORDS: Record<string, string> = { [NEED_IDS.email]: 'where messages go', [NEED_IDS.address]: 'the address', [NEED_IDS.hours]: 'the opening hours' };

/* ---------------------------------------------------------------- the whole brief */

/** Each page's sections, as the plan writes them: Marrow & Grain's own, else the usual sections for the page's job. */
function sectionsOf(slug: string, b: SiteBrief, p: SitePage): string[] {
  const own = slug === MARROW ? marrow().pages.find((x) => x.key === p.key) : undefined;
  if (own) return own.sections;
  const t = `${p.key} ${p.title}`.toLowerCase(), form = b.contact.forms[0]?.title ?? 'enquiry';
  if (p.path === '/') return [`A hero with ${b.site.name}’s line and the main button`, 'What there is, in pictures', 'A word from a customer', 'The way to visit or get in touch'];
  if (/visit|find|location/.test(t)) return ['Opening hours and the address', 'A map', 'Getting here'];
  if (/order|book|apply|donate|contact|enquir/.test(t)) return [`How it works, in three steps`, `The ${low(form)} form`, 'What happens next'];
  if (/about|story|people|team/.test(t)) return ['The story', 'The people', 'A next step'];
  return [`${p.title}, with pictures and prices`, `How it is made`, `A next step: ${low(b.site.primaryAction.label || 'get in touch')}`];
}

/** The forms a site needs: Marrow & Grain's own; else one for the visitor's main action (or a plain enquiry), its messages going where the person says (none yet). */
function formsOf(slug: string, b: SiteBrief, r: Reading): SiteForm[] {
  if (b.contact.forms.length) return b.contact.forms;
  if (slug === MARROW) return marrow().contact.forms.map((f) => ({ ...f, sendTo: '' }));
  const a = r.action ? ACTIONS[r.action.verb] : undefined;
  // an order is named by what is ordered ("Celebration cake order"); any other action by its kind ("Booking request"); with none, a plain enquiry
  const what = r.action?.label.split(' ').slice(1).join(' ').replace(/^(?:a|an|the|your|their|our)\s+/i, '') ?? '';
  const title = !a ? 'Get in touch' : r.action!.verb === 'order' && what ? cap(`${what} order`) : a.form;
  const base: SiteForm['fields'] = [{ key: 'name', label: 'Your name', type: 'text', required: true }, { key: 'email', label: 'Email', type: 'email', required: true }];
  return [{
    key: camel(title), title, purpose: a ? r.action!.label : 'A first enquiry',
    fields: [...base, ...(a?.fields ?? [{ key: 'message', label: 'Message', type: 'longText', required: true }])], sendTo: '', success: 'Thank you: we’ll reply within a day.',
  }];
}

/**
 * The plan the answers are written into: the brief as it is with every part Studio decides by itself when nobody said (each page's sections, the forms, what the
 * site offers, the voice, its words for search engines). Marrow & Grain's are its fixture's (without the facts the person types); any other site's the usual ones.
 */
function wholeOf(slug: string, b: SiteBrief, description: string): SiteBrief {
  const own = slug === MARROW ? marrow() : null, r = readingOf(description);
  const forms = formsOf(slug, b, r);
  const offers = b.content.offerings.length ? b.content.offerings : own ? own.content.offerings : r.offers.map((title) => ({ title, text: '' }));
  const content = {
    ...b.content, story: b.content.story || own?.content.story || '', offerings: offers,
    proof: b.content.proof.length ? b.content.proof : own ? own.content.proof.filter((x) => x.kind === 'stat') : [],
    faqs: b.content.faqs.length ? b.content.faqs : own?.content.faqs ?? [{ q: `How do I ${low(b.site.primaryAction.label || 'get in touch')}?`, a: '' }, { q: 'Where are you?', a: '' }],
  };
  const withForms = { ...b, contact: { ...b.contact, forms } };
  const pages = b.pages.map((p) => (p.sections.length >= 2 ? p : { ...p, sections: sectionsOf(slug, withForms, p) }));
  return {
    ...withForms, pages, content,
    voice: b.voice.tone ? b.voice : own?.voice ?? { tone: b.site.type === 'hospitality' ? 'Warm, plain and a little playful' : 'Warm, plain and confident', avoid: '' },
    // the look's direction when nobody described one (the answers to round 1 set it from its feel), and the usual moves for the motion it has
    design: { ...b.design, direction: b.design.direction || STUDIO_DESIGNS, corners: own?.design.corners ?? b.design.corners },
    motion: b.motion.ideas.length ? b.motion : { ...b.motion, ideas: MOVE_IDEAS[b.motion.level] },
    seo: b.seo.title ? b.seo : own?.seo ?? { title: `${b.site.name}${r.place ? ` — ${r.place}` : ''}`, description: b.site.oneLiner },
  };
}

/** What a question's answer writes into the brief: the look's direction, the motion, the voice, the proof; the person's own words on any of them as they said them. */
function withAnswers(slug: string, b: SiteBrief, questions: BatchQuestion[], answers: BatchAnswer[], note: string): SiteBrief {
  let out = b;
  const set = (p: BriefPatch) => { out = applied(out, [p]); };
  for (const q of questions) {
    const a = answers.find((x) => x.id === q.id), w = answerWords(q, a);
    const pick = q.suggestions.find((s) => s.label === w.words);
    if (q.id === 'feel') set({ path: 'design', value: { ...out.design, direction: pick ? `${pick.label}: ${low(pick.detail)}` : w.words, fromPerson: !w.studio } });
    else if (q.id === 'movement') {
      const at = MOVES.findIndex(([label]) => label === w.words);
      const level = at >= 0 ? MOVES[at][2] : /calm|still|quiet|gentle|slow/i.test(w.words) ? 'calm' : /bold|loud|fun|playful|big/i.test(w.words) ? 'bold' : 'lively';
      const ideas = slug === MARROW && level === 'bold' ? marrow().motion.ideas : MOVE_IDEAS[level];
      set({ path: 'motion', value: { level, ideas: pick || at >= 0 ? ideas : [w.words, ...ideas].slice(0, 3) } });
    } else if (q.id === 'voice') set({ path: 'voice.tone', value: w.words });
    else if (q.id === 'proof') {
      const own = slug === MARROW ? marrow().content : null;
      const proof = [
        ...(w.words.includes(q.suggestions[0].label) ? [own?.proof.find((x) => x.kind === 'stat') ?? { kind: 'stat' as const, text: 'A number that says how much people trust it' }] : []),
        ...(w.words.includes(q.suggestions[1].label) ? [own?.proof.find((x) => x.kind === 'testimonial') ?? { kind: 'testimonial' as const, text: 'A short line from a happy customer', by: 'A customer' }] : []),
      ];
      if (proof.length) set({ path: 'content.proof', value: proof });
      if (w.words.includes(q.suggestions[2].label)) set({ path: 'content.people', value: [{ name: 'The owner', role: 'Founder', bio: 'A line on who they are' }] });
    }
  }
  // the facts the person typed (or kept as Studio prefilled them), written as code writes them, once the forms they go to are in
  out = applied(out, applyNeeded(out, answers, questions));
  // words that answer no one question are read as an edit is (a motion idea, an open question)
  for (const t of [note.trim()].filter(Boolean)) out = applied(out, siteEditPatches(out, t));
  return out;
}

/** The kit (film, depth, live 3D), settled from the person's words as the API's `settleKit` does: the usual parts for this kind of organisation, unless they said otherwise. */
function withKit(b: SiteBrief, words: { text: string }[]): SiteBrief {
  const heard = hearKit(b.kit, words);
  const fit = kitFit(b, words[0]?.text ?? '');
  const fromFit = !b.kit.decided && !b.experience.length;
  const parts = settleKit(fromFit ? normaliseExperience([...fit.parts, ...b.experience]) : b.experience, heard);
  const why = !fromFit && b.kit.why.trim() && sameStyles(parts, b.experience) ? b.kit.why.trim()
    : fromFit && sameStyles(parts, fit.parts) && !heard.said.length ? `${cap(fit.why)}.` : kitWhy(parts, heard);
  return { ...b, experience: parts, kit: { ...heard, why, decided: true, heard: b.kit.heard } };
}

/** What Studio will build, in two sentences: the site in its own line, then its pages and its forms. */
function summaryOf(b: SiteBrief): string {
  const forms = b.contact.forms.map((f) => low(f.title));
  const with_ = forms.length === 1 ? `, with ${/^[aeiou]/i.test(forms[0]) ? 'an' : 'a'} ${forms[0]} form` : forms.length ? `, with ${numberOf(forms.length)} forms: ${joined(forms)}` : '';
  return `${sentence(b.site.oneLiner || b.site.name)} ${cap(numberOf(b.pages.length))} page${b.pages.length === 1 ? '' : 's'}: ${joined(b.pages.map((p) => p.title))}${with_}.`.slice(0, 600);
}

/* ---------------------------------------------------------------- what a read writes, in the film's order */

/**
 * The patches that make `cur` say what `target` says, one `update_brief` each, in the order the person watches the site appear on the canvas: the site and its
 * visitors (its fields, its field); the pages (a new page whole, a page's title, address or purpose); each page's sections; what visitors do (the forms, how to
 * reach the organisation, what it offers); how it feels (the voice, the look, the motion, the kit), its words for search engines and what is left open. A read
 * writes what is missing and never takes anything out (nothing said is blanked); a patch that does not apply is left out.
 */
export function siteChunks(cur: SiteBrief, target: SiteBrief): BriefPatch[][] {
  let run = cur;
  const push = (out: BriefPatch[], p: BriefPatch) => { try { run = applySitePatch(run, p); out.push(p); } catch { /* left out */ } };
  const set = (out: BriefPatch[], path: string, now: unknown, to: unknown) => { if (!same(now, to) && !blank(to)) push(out, { path, value: to }); };
  const head: BriefPatch[] = [];
  for (const k of ['name', 'oneLiner', 'type', 'audience', 'primaryAction'] as const) set(head, `site.${k}`, run.site[k], target.site[k]);
  for (const k of ['persona', 'industry', 'today', 'goals'] as const) set(head, `context.${k}`, run.context[k], target.context[k]);
  const pages: BriefPatch[] = [];
  for (const p of target.pages) {
    const i = run.pages.findIndex((x) => x.key === p.key);
    if (i < 0) push(pages, { path: 'pages.-', value: p });
    else for (const k of ['title', 'path', 'purpose'] as const) set(pages, `pages.${i}.${k}`, run.pages[i][k], p[k]);
  }
  const sections: BriefPatch[] = [];
  for (const p of target.pages) {
    const i = run.pages.findIndex((x) => x.key === p.key);
    if (i >= 0) set(sections, `pages.${i}.sections`, run.pages[i].sections, p.sections);
  }
  const visitors: BriefPatch[] = [];
  for (const f of target.contact.forms) {
    const i = run.contact.forms.findIndex((x) => x.key === f.key);
    if (i < 0) push(visitors, { path: 'contact.forms.-', value: f });
    else set(visitors, `contact.forms.${i}`, run.contact.forms[i], f);
  }
  for (const k of ['email', 'phone', 'address', 'socials'] as const) set(visitors, `contact.${k}`, run.contact[k], target.contact[k]);
  for (const k of ['story', 'offerings', 'people', 'places', 'proof', 'faqs'] as const) set(visitors, `content.${k}`, run.content[k], target.content[k]);
  const feel: BriefPatch[] = [];
  for (const k of ['tone', 'avoid'] as const) set(feel, `voice.${k}`, run.voice[k], target.voice[k]);
  for (const k of ['direction', 'imagery', 'corners', 'darkMode', 'fromPerson', 'avoid'] as const) set(feel, `design.${k}`, run.design[k], target.design[k]);
  set(feel, 'motion.level', run.motion.level, target.motion.level);
  set(feel, 'motion.ideas', run.motion.ideas, target.motion.ideas);
  set(feel, 'experience', run.experience, target.experience);
  set(feel, 'kit', run.kit, target.kit);
  for (const k of ['title', 'description'] as const) set(feel, `seo.${k}`, run.seo[k], target.seo[k]);
  set(feel, 'openQuestions', run.openQuestions, target.openQuestions);
  return [head, pages, sections, visitors, feel].filter((c) => c.length);
}

/** What Studio is about to write, said on the thought line between two of its writes. */
export function sitePartOf(chunk: BriefPatch[]): string | null {
  const at = (re: RegExp) => chunk.some((p) => re.test(p.path));
  if (at(/^pages\.(-|\d+\.(title|path|purpose))$/)) return 'Proposing the pages';
  if (at(/^pages\.\d+\.sections$/)) return 'Writing each page’s sections';
  if (at(/^(contact|content)\./)) return 'Writing what visitors do, and where their messages go';
  if (at(/^(voice|design|motion)\.|^experience$|^kit$/)) return 'Writing how it feels';
  return null;
}

/* ---------------------------------------------------------------- the reads */

/**
 * The scripted read of a website's description (with what the person added while it was stalled): it says what it understood and asks before it plans (see the
 * header). `asked`: an earlier round was asked; `legacy`: an older interview (one question a turn) is being wrapped up: either is written whole, and ends.
 */
export function siteOpening(o: { slug: string; brief: SiteBrief; description: string; asked: boolean; legacy: boolean; accountEmail: string; askedIds?: string[] }): SiteRead {
  const thoughts = ['Reading what the site is for', 'Working out its pages and who visits'];
  const understood = understandingOf(o.slug, o.brief, o.description);
  const titles = understood.pages.map((p) => p.title);
  const pages = `I’d give it ${numberOf(titles.length)} page${titles.length === 1 ? '' : 's'}: ${joined(titles)}.`;
  const read = o.slug === MARROW
    ? 'Marrow & Grain roasts single-origin coffee in a Bristol railway arch, sells it online to home brewers and supplies 42 cafés, and has a café people visit.'
    : sentence(understood.site.oneLiner);
  if (o.asked || o.legacy) {
    // written whole; the facts a site needs that are still open are asked before the end, while a round is left (the delivery ends it when none is)
    const full = withKit(wholeOf(o.slug, understood, o.description), [{ text: o.description }]);
    const facts = neededBatch(full, { accountEmail: o.accountEmail, asked: o.askedIds });
    const more = facts.length ? `\nBefore I finish, ${facts.length === 1 ? 'one thing' : 'a few things'} only you know: ${joined(facts.map((q) => FACT_WORDS[q.id] ?? low(q.header)))}.` : '';
    const say = `${read}\n${pages}\nThat says enough to build it, so I’ve written the plan with the defaults most small sites use.${more}`;
    const end: Ended = facts.length ? { kind: 'questions', recap: say, questions: facts.slice(0, MAX_QUESTIONS) } : { kind: 'done', summary: summaryOf(full), decided: siteDecidedOf(full) };
    return { thoughts, say, chunks: siteChunks(o.brief, full), end };
  }
  const say = `${read}\n${pages}\nBefore I write the plan, a few things change what I build. Each has my pick ready.`;
  return { thoughts, say, chunks: siteChunks(o.brief, understood), end: { kind: 'questions', recap: say, questions: roundOne(o.slug, understood, o.accountEmail) } };
}

/**
 * The scripted read of a round's answers (`batch`: which round; `asked`: every question asked so far, this round's too). The first round's: the whole plan in the
 * film's order with the answers in, then the end, or a follow-up round (the facts round 1 had no room for, and with `followUp` two more questions). The
 * follow-up's: what its answers settle, then always the end. Words that answer no one question (the note) are read as an edit is.
 */
export function siteAnswers(o: { slug: string; brief: SiteBrief; description: string; batch: number; followUp: boolean; questions: BatchQuestion[]; answers: BatchAnswer[]; note: string; asked: BatchQuestion[]; accountEmail: string }): SiteRead {
  const mine = o.questions.filter((q) => { const a = o.answers.find((x) => x.id === q.id); return !!a && !answerWords(q, a).studio; });
  const words = [{ text: o.description }, ...answerUtterances(o.questions, o.answers, o.note)];
  const kept = mine.length < o.questions.length ? ', and kept my picks for the rest' : '';
  const headers = joined(mine.map((q) => low(q.header)));
  if (o.batch >= 2) {
    const target = withKit(withAnswers(o.slug, o.brief, o.questions, o.answers, o.note), words);
    const say = mine.length ? `Thanks. I’ve written in what you chose for ${headers}${kept}, and finished the plan.` : 'You left those to me, so the plan keeps my picks. It’s finished.';
    return { thoughts: ['Reading your answers'], say, chunks: siteChunks(o.brief, target), end: { kind: 'done', summary: summaryOf(target), decided: siteDecidedOf(target) } };
  }
  const target = withKit(withAnswers(o.slug, wholeOf(o.slug, o.brief, o.description), o.questions, o.answers, o.note), words);
  const say = mine.length ? `Thanks. I’m writing the plan with what you chose for ${headers}${kept}.` : 'You left every answer to me, so I’m writing the plan with my picks.';
  const chunks = siteChunks(o.brief, target);
  // a follow-up: the facts the first round had no room for (never one asked before), and with `followUp` two more questions; four at most
  const facts = neededBatch(target, { accountEmail: o.accountEmail, asked: o.asked.map((q) => q.id) });
  const extra = o.followUp ? followUpOf(o.slug, target) : [];
  if (facts.length || extra.length) {
    const questions = [...extra, ...facts].slice(0, MAX_QUESTIONS);
    const more = facts.length ? `${facts.length === 1 ? 'one more thing' : 'a few more things'} only you know: ${joined(facts.map((q) => FACT_WORDS[q.id] ?? low(q.header)))}` : '';
    const recap = extra.length
      ? `I’ve written the plan with your answers. They opened two more things that change what I build${more ? `, and there is ${more}` : ''}. Each has my pick ready.`
      : `I’ve written the plan with your answers. Before I finish, ${more}.`;
    return { thoughts: ['Reading your answers'], say, chunks, end: { kind: 'questions', recap, questions } };
  }
  return { thoughts: ['Reading your answers'], say, chunks, end: { kind: 'done', summary: summaryOf(target), decided: siteDecidedOf(target) } };
}

/** What Studio says once it has made a change the person asked for: "Done." and what changed, or that nothing needed to. */
export const siteReplyOf = (lines: string[], patches: number) => (lines.length ? ['Done.', ...lines.slice(0, 3)].join('\n') : patches ? 'Done: the brief is updated.' : 'Nothing in the brief needed to change for that.');

/* ---------------------------------------------------------------- a scenario's moments */

/** A line of a scenario's conversation: who said it, its words, and its form (an answers form names its round by place: the store gives it the round's id). */
export type TalkLine = { role: 'PERSON' | 'STUDIO'; text: string; form?: MessageForm };

/**
 * A website's brief and conversation at a point of its plan-mode interview, for `_scenario` (site/store.ts `setSiteScenario`): its name and description before
 * Studio has read it (`reading`); what Studio understood, with its round waiting (`asking`; a read that stopped had written the same, with no round: `stalled`);
 * the round answered (the person typed their own email and address where the fixture knows them, and kept Studio's picks for the rest) and the interview done
 * (`done`). `name`: the site's.
 */
export function siteInterviewAt(slug: string, name: string, at: 'reading' | 'asking' | 'done' | 'stalled'): { brief: SiteBrief; talk: TalkLine[] } {
  const description = descriptionOf(slug);
  const idea = emptySiteBrief();
  idea.site.name = name; idea.site.slug = slug; idea.site.oneLiner = description;
  const talk: TalkLine[] = [{ role: 'PERSON', text: description }];
  if (at === 'reading') return { brief: idea, talk };
  const read = siteOpening({ slug, brief: idea, description, asked: false, legacy: false, accountEmail: ACCOUNT_EMAIL });
  const understood = applied(idea, read.chunks.flat());
  const round = read.end.kind === 'questions' ? read.end : null;
  if (at === 'stalled' || !round) return { brief: understood, talk };
  talk.push({ role: 'STUDIO', text: [round.recap, ...round.questions.map((q) => `${q.header}: ${q.question}`)].join('\n'), form: { kind: 'questions', batch: 1, recap: round.recap, questions: round.questions } });
  if (at === 'asking') return { brief: understood, talk };
  const own = slug === MARROW ? marrow().contact : null;
  const typed = (id: string, value: string | undefined) => (value && round.questions.some((q) => q.id === id) ? [{ id, selected: [], other: value }] : []);
  const answers: BatchAnswer[] = [...typed(NEED_IDS.email, own?.email), ...typed(NEED_IDS.address, own?.address)];
  const done = siteAnswers({ slug, brief: understood, description, batch: 1, followUp: false, questions: round.questions, answers, note: '', asked: round.questions, accountEmail: ACCOUNT_EMAIL });
  const brief = applied(understood, done.chunks.flat());
  talk.push({ role: 'PERSON', text: answersText(round.questions, answers), form: { kind: 'answers', batch: 1, questionsId: '', answers, note: '' } });
  const end = done.end.kind === 'done' ? done.end : { summary: summaryOf(brief), decided: siteDecidedOf(brief) };
  talk.push({ role: 'STUDIO', text: [end.summary, ...(end.decided.length ? ['Studio decided:', ...end.decided.map((d) => `- ${d}`)] : [])].join('\n'), form: { kind: 'done', summary: end.summary, decided: end.decided, ready: true } });
  return { brief, talk };
}
