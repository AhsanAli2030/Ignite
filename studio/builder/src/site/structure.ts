/**
 * A website's home page shape, drawn by code before its page writer starts (no model): which of a dozen ways of making a home page this organisation's
 * gets — what it opens with, the jobs of the sections that follow, how it ends — chosen for what the business is and what its brief can fill, and away
 * from what the last sites this studio made did. Until 2026-11-27 every home page was the writer's own pick and 33 of 39 opened on a hero and ended on a
 * call to action; a saved design fixes a site's look but leaves its structure free, so with "saved looks only" this is where two sites differ most.
 *
 * The writer is told the shape up front (`shapeText`, the page writer's task), not refused after: its sections, their words and their order inside the shape
 * stay its own. Saved beside the plan (`structure.json`) and with the home opening (`opening.json`'s `archetype`, `ending`), which the next sites read.
 *
 *   bun studio/builder/src/site/structure.ts --check                 every archetype well formed
 *   bun studio/builder/src/site/structure.ts --simulate [--n=40]      the draw over the briefs on this machine, in order, and what it comes to
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { siteBriefSchema, type SiteBrief } from 'studio-shared';
import { allSpecRoots, specDir } from './common.ts';
import { recentOpenings, type Opening } from './seed.ts';

type Kind = 'hero' | 'intro' | 'features' | 'services' | 'gallery' | 'stats' | 'story' | 'timeline' | 'team' | 'testimonials' | 'logos' | 'pricing' | 'faq' | 'cta' | 'contact' | 'map' | 'events' | 'news' | 'custom';
/** What a brief can fill: a shape that needs what isn't there is never drawn. */
type Need = 'offerings' | 'prices' | 'people' | 'places' | 'proof' | 'faqs' | 'story' | 'pictures' | 'events';
type Slot = { job: string; kinds: Kind[]; optional?: boolean };
export type Archetype = {
  id: string; name: string;
  /** The first section: its job, the kinds it can be. */
  open: Slot;
  body: Slot[];
  /** How the page ends: its last section's job and kinds. */
  end: Slot;
  needs: Need[];
  /** The kinds of organisation it suits best (read in the brief's type and industry). */
  suits: RegExp;
};

export const ARCHETYPES: Archetype[] = [
  { id: 'front-door', name: 'The front door', suits: /./, needs: ['offerings'],
    open: { job: 'say what this is and who it is for, at once, with its strongest picture', kinds: ['hero'] },
    body: [{ job: 'what they offer, briefly', kinds: ['services', 'features'] }, { job: 'why them', kinds: ['story', 'intro'] }, { job: 'what others say', kinds: ['testimonials'], optional: true }],
    end: { job: 'ask for the main action', kinds: ['cta'] } },
  { id: 'the-thing-first', name: 'The thing itself first', suits: /product|shop|maker|craft|bak|brew|roast|studio|design|furniture|ceramic|jewel/i, needs: ['pictures'],
    open: { job: 'show the work or the product itself, large, with a line under it', kinds: ['gallery', 'custom'] },
    body: [{ job: 'what it is and how it is made', kinds: ['intro', 'story'] }, { job: 'the range', kinds: ['features', 'services'] }, { job: 'a word from someone who has it', kinds: ['testimonials'], optional: true }],
    end: { job: 'where to get it or see it', kinds: ['contact', 'map'] } },
  { id: 'menu-forward', name: 'The menu up front', suits: /restaurant|caf[eé]|coffee|bar|bistro|kitchen|food|bakery|pub|eatery|deli|pizza|tea/i, needs: ['offerings'],
    open: { job: 'one welcoming line and what is on today', kinds: ['intro', 'services'] },
    body: [{ job: 'the menu, with prices where there are any', kinds: ['pricing', 'services'] }, { job: 'the room and the plates', kinds: ['gallery'] }, { job: 'opening hours', kinds: ['map', 'faq'], optional: true }],
    end: { job: 'where it is and when it is open', kinds: ['map', 'contact'] } },
  { id: 'gallery-led', name: 'Led by the pictures', suits: /photo|wedding|architect|interior|art|gallery|film|design|landscape|garden|tattoo|florist/i, needs: ['pictures'],
    open: { job: 'a gallery of the best work, with the name and one line', kinds: ['gallery'] },
    body: [{ job: 'how they work', kinds: ['intro', 'services'] }, { job: 'a project told from start to end', kinds: ['story', 'timeline'], optional: true }, { job: 'clients in their words', kinds: ['testimonials'] }],
    end: { job: 'start a conversation', kinds: ['contact', 'cta'] } },
  { id: 'story-led', name: 'Told as a story', suits: /family|heritage|farm|winery|vineyard|distill|brew|bakery|charity|foundation|school|church|museum/i, needs: ['story'],
    open: { job: 'the story in one line: where this began', kinds: ['story', 'intro'] },
    body: [{ job: 'how it grew', kinds: ['timeline', 'story'] }, { job: 'the people behind it', kinds: ['team'], optional: true }, { job: 'what they make today', kinds: ['services', 'gallery'] }],
    end: { job: 'come and be part of it', kinds: ['cta', 'contact'] } },
  { id: 'proof-first', name: 'Proof first', suits: /law|legal|solicit|account|financ|consult|advis|agency|clinic|dental|medical|insur|tax|recruit/i, needs: ['proof'],
    open: { job: 'what they do in a sentence, and the figures that prove it', kinds: ['intro', 'stats'] },
    body: [{ job: 'clients and what they say', kinds: ['testimonials', 'logos'] }, { job: 'what they handle', kinds: ['services'] }, { job: 'the questions people ask first', kinds: ['faq'], optional: true }],
    end: { job: 'book a first conversation', kinds: ['cta', 'contact'] } },
  { id: 'whats-on', name: 'What’s on', suits: /venue|theat|club|music|festival|gallery|community|church|events?|cinema|bar|gym|studio|class/i, needs: ['events'],
    open: { job: 'what is on next, dated', kinds: ['events', 'news'] },
    body: [{ job: 'what the place is', kinds: ['intro', 'story'] }, { job: 'the room or the crowd', kinds: ['gallery'] }, { job: 'how to come', kinds: ['faq', 'services'], optional: true }],
    end: { job: 'where it is', kinds: ['map', 'contact'] } },
  { id: 'price-list', name: 'The price list', suits: /salon|barber|spa|beauty|nail|massage|clean|repair|garage|mechanic|plumb|electric|tutor|lesson|pet|groom|photograph|print/i, needs: ['prices'],
    open: { job: 'the services and their prices, plainly', kinds: ['services', 'pricing'] },
    body: [{ job: 'why people come back', kinds: ['intro', 'testimonials'] }, { job: 'the questions before booking', kinds: ['faq'] }, { job: 'the place or the team', kinds: ['gallery', 'team'], optional: true }],
    end: { job: 'book', kinds: ['contact', 'cta'] } },
  { id: 'people-first', name: 'The people first', suits: /practice|therap|coach|clinic|dental|vet|physio|counsel|tutor|architect|law|agency|team|doctor|nurse|care/i, needs: ['people'],
    open: { job: 'the people who will look after you, by name', kinds: ['team', 'intro'] },
    body: [{ job: 'what they do for you', kinds: ['services'] }, { job: 'how a first visit goes', kinds: ['story', 'faq'] }, { job: 'what others say', kinds: ['testimonials'], optional: true }],
    end: { job: 'meet them', kinds: ['contact'] } },
  { id: 'place', name: 'The place', suits: /hotel|inn|b&b|guest|cabin|camp|retreat|venue|shop|store|market|park|farm|spa|museum|gallery/i, needs: ['places'],
    open: { job: 'the place itself: where it is and what it is like to be there', kinds: ['gallery', 'map'] },
    body: [{ job: 'what there is to do or have', kinds: ['services', 'features'] }, { job: 'what is on, or the seasons', kinds: ['events', 'timeline'], optional: true }, { job: 'guests in their words', kinds: ['testimonials'] }],
    end: { job: 'how to get there', kinds: ['map', 'contact'] } },
  { id: 'questions', name: 'The answers first', suits: /insur|tax|legal|clinic|school|course|software|service|repair|install|move|storage|care|nurs/i, needs: ['faqs'],
    open: { job: 'the question everyone comes with, answered in a line', kinds: ['intro'] },
    body: [{ job: 'what they do, step by step', kinds: ['services', 'timeline'] }, { job: 'the other questions', kinds: ['faq'] }, { job: 'who says it worked', kinds: ['testimonials'], optional: true }],
    end: { job: 'ask yours', kinds: ['contact'] } },
  { id: 'figures', name: 'In figures', suits: /build|construct|engineer|manufactur|logistic|energy|solar|tech|software|lab|research|agency|charity|foundation/i, needs: ['proof'],
    open: { job: 'what they do, and the three figures that say how well', kinds: ['stats', 'intro'] },
    body: [{ job: 'what they offer', kinds: ['features', 'services'] }, { job: 'how they got here', kinds: ['timeline', 'story'], optional: true }, { job: 'who they work with', kinds: ['logos', 'testimonials'] }],
    end: { job: 'the next step', kinds: ['cta', 'contact'] } },
];

/** What a brief can fill, read from its content, pages and uploads. */
function needsMet(b: SiteBrief): Set<Need> {
  const c = b.content;
  const met = new Set<Need>();
  if (c.offerings.length) met.add('offerings');
  if (c.offerings.filter((o) => o.price?.trim()).length >= 2) met.add('prices');
  if (c.people.length) met.add('people');
  if (c.places.length || b.contact.address.trim()) met.add('places');
  if (c.proof.length) met.add('proof');
  if (c.faqs.length >= 2) met.add('faqs');
  if (c.story.trim().length > 60) met.add('story');
  // pictures: the person's own, or a business whose work is seen (stock photographs serve every site)
  if (b.assets.filter((a) => a.kind !== 'logo').length >= 3 || b.design.imagery === 'photography') met.add('pictures');
  if (/\b(events?|gigs?|classes|workshops?|what'?s on|programme|schedule|concerts?|exhibitions?)\b/i.test(`${b.context.industry} ${b.pages.map((p) => `${p.title} ${p.purpose}`).join(' ')}`)) met.add('events');
  return met;
}

/** The person's own words ask for a banner of an opening (a hero then stands). */
const ASKED_BANNER = /\b(hero|banner|splash|full[- ]?(?:screen|width|bleed)|big (?:photo|picture|image|video))\b/i;

export type Structure = { archetype: string; name: string; open: Slot; body: Slot[]; end: Slot; why: string };

/**
 * The home page's shape for this brief: of the archetypes whose needs it can fill, the ones that suit this business best (its words), then the one drawn
 * longest ago, never the last two sites' shape nor the one the same saved design wore last. A hero opening and a call-to-action ending each at most three
 * of the last six sites: past that, the shape opens or ends another of its ways (unless the person asked for a banner). `seed`: breaks ties, the same for one site.
 */
export function drawStructure(b: SiteBrief, recent: Opening[], o: { seed: string; design?: string | null }): Structure {
  const met = needsMet(b);
  const words = `${b.site.type} ${b.context.industry} ${b.site.oneLiner}`;
  const fits = ARCHETYPES.filter((a) => a.needs.every((n) => met.has(n)));
  const pool = fits.length ? fits : ARCHETYPES.filter((a) => a.id === 'front-door');
  const last2 = new Set(recent.slice(0, 2).map((r) => r.archetype).filter(Boolean));
  const sameDesign = o.design ? recent.find((r) => r.design === o.design)?.archetype : undefined;
  const lastUse = (id: string) => { const i = recent.findIndex((r) => r.archetype === id); return i === -1 ? Number.POSITIVE_INFINITY : i; };
  const score = (a: Archetype) => (a.id !== 'front-door' && a.suits.test(words) ? 2 : 0) + a.needs.length * 0.5;
  const allowed = pool.filter((a) => !last2.has(a.id) && a.id !== sameDesign);
  const choices = allowed.length ? allowed : pool;
  const best = Math.max(...choices.map(score));
  const near = choices.filter((a) => score(a) >= best - 1);
  const h = [...o.seed].reduce((x, c) => (x * 31 + c.charCodeAt(0)) | 0, 7);
  const pick = [...near].sort((a, b2) => lastUse(b2.id) - lastUse(a.id) || ((h ^ a.id.length) & 1) - ((h ^ b2.id.length) & 1))[0];

  const six = recent.slice(0, 6);
  const banner = ASKED_BANNER.test(`${b.design.fromPerson ? b.design.direction : ''} ${b.kit.said.map((x) => x.text).join(' ')}`);
  const heroes = six.filter((r) => r.kind === 'hero').length, ctas = six.filter((r) => r.ending === 'cta').length;
  const open = { ...pick.open, kinds: pick.open.kinds.filter((k) => k !== 'hero' || banner || heroes < 3) };
  if (!open.kinds.length) open.kinds = ['intro', 'gallery'];
  const end = { ...pick.end, kinds: pick.end.kinds.filter((k) => k !== 'cta' || ctas < 3) };
  if (!end.kinds.length) end.kinds = ['contact'];
  const why = [score(pick) >= 2 ? `suits ${b.context.industry || b.site.type || 'this business'}` : 'fits what the brief holds', last2.size ? `the last sites were ${[...last2].join(' and ')}` : ''].filter(Boolean).join('; ');
  return { archetype: pick.id, name: pick.name, open, body: pick.body, end, why };
}

/** The home page's shape as its writer is told it: the jobs in order, the kinds each may be. */
export function shapeText(s: Structure): string {
  const line = (x: Slot) => `${x.job} (${x.kinds.map((k) => `"${k}"`).join(' or ')})${x.optional ? ', if the brief has it' : ''}`;
  return [
    `<page_shape name="${s.name}">`,
    'This home page is made this way, drawn for this business and clear of the sites made before it. Follow its order; the words, the headings, how many sections and what each says are yours.',
    `1. It opens: ${line(s.open)}.`,
    ...s.body.map((x, i) => `${i + 2}. ${line(x)}.`),
    `${s.body.length + 2}. It ends: ${line(s.end)}. This is checked: the last section must be that kind, whatever the design family's closing says.`,
    'One more section of your own between them where the page needs it is fine; a section that repeats one already there is not.',
    '</page_shape>',
  ].join('\n');
}

/** Beside the plan: the shape this site was drawn (the Plan reads it again on a retry, so the same brief keeps its shape). */
const structureFile = (slug: string) => path.join(specDir(slug), 'structure.json');
export function readStructure(slug: string): Structure | null {
  try { return JSON.parse(readFileSync(structureFile(slug), 'utf8')) as Structure; } catch { return null; }
}
export function writeStructure(slug: string, s: Structure) {
  writeFileSync(structureFile(slug), JSON.stringify(s, null, 2));
}

/** The shape of this site's home page: the one it was drawn (same brief), else drawn now against the last sites. */
export function structureFor(slug: string, b: SiteBrief, design?: string | null): Structure {
  const had = readStructure(slug);
  if (had && ARCHETYPES.some((a) => a.id === had.archetype)) return had;
  const s = drawStructure(b, recentOpenings(slug, 8), { seed: slug, design });
  writeStructure(slug, s);
  return s;
}

/* ---------- checks ---------- */

if (import.meta.main) {
  if (process.argv.includes('--check')) {
    const ids = new Set<string>();
    for (const a of ARCHETYPES) {
      if (ids.has(a.id)) throw new Error(`two archetypes are ${a.id}`);
      ids.add(a.id);
      if (!a.open.kinds.length || !a.end.kinds.length || a.body.length < 2) throw new Error(`${a.id}: an opening, an ending and at least two sections between`);
    }
    const opens = new Map<string, number>();
    for (const a of ARCHETYPES) for (const k of a.open.kinds) opens.set(k, (opens.get(k) ?? 0) + 1);
    console.log(`${ARCHETYPES.length} archetypes; openings: ${[...opens].map(([k, n]) => `${k} ${n}`).join(', ')}; endings with a cta: ${ARCHETYPES.filter((a) => a.end.kinds.includes('cta')).length}`);
  }
  if (process.argv.includes('--simulate')) {
    // every brief on this machine, oldest first, drawn as if each followed the ones before it
    const n = Number(process.argv.find((x) => x.startsWith('--n='))?.slice(4) ?? 40);
    const briefs: { slug: string; at: number; b: SiteBrief }[] = [];
    for (const root of allSpecRoots()) for (const slug of readdirSync(root)) {
      const f = path.join(root, slug, 'brief.json');
      if (!existsSync(f)) continue;
      const r = siteBriefSchema.safeParse((() => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } })());
      if (r.success && !r.data.source) briefs.push({ slug, at: statSync(f).mtimeMs, b: r.data });
    }
    const list = briefs.sort((a, b) => a.at - b.at).slice(-n);
    const recent: Opening[] = [];
    const tally = (xs: string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ');
    const drawn: Structure[] = [];
    for (const x of list) {
      const s = drawStructure(x.b, recent, { seed: x.slug });
      drawn.push(s);
      recent.unshift({ slug: x.slug, kind: s.open.kinds[0], family: '', archetype: s.archetype, ending: s.end.kinds[0], at: Date.now() });
    }
    console.log(`${list.length} briefs`);
    console.log(`archetypes: ${tally(drawn.map((s) => s.archetype))}`);
    console.log(`openings (first kind): ${tally(drawn.map((s) => s.open.kinds[0]))}  hero ${Math.round((100 * drawn.filter((s) => s.open.kinds[0] === 'hero').length) / Math.max(1, drawn.length))}%`);
    console.log(`endings (first kind): ${tally(drawn.map((s) => s.end.kinds[0]))}  cta ${Math.round((100 * drawn.filter((s) => s.end.kinds[0] === 'cta').length) / Math.max(1, drawn.length))}%`);
  }
}
