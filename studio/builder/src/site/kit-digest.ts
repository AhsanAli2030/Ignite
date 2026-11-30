/**
 * What the kit can draw, for the agents that decide what a section is and how it is laid out (2026-11-27): the composers, who name each
 * section's `kit` (the pieces its writer builds it with), and the page writers and the content agent, who plan its words in the shape a
 * piece needs. Built by code from the kit's own exports (studio/sitekit/src/kit/index.ts), KIT.md and the ready-made sections' catalog
 * (studio-shared blocks.ts), for the site's styles only, then what this kind of business usually shows (industry-needs.json `kit`) and
 * what its brief holds. A section's `kit` is checked here (names, the site's styles, what its words hold), and its writer is told here
 * how to use what it names.
 *
 *   bun studio/builder/src/site/kit-digest.ts --check
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLOCKS, MOTION_EFFECTS, STYLES, variantsFor, type ListStyle, type PlanSection, type SiteAsset, type SiteBrief, type Style } from 'studio-shared';
import { CHART_ADAPTERS } from '../../../sitekit/src/kit/charts/adapters.ts';
import type { Fingerprint } from './axes.ts';
import { familyDefaults } from './block-source.ts';
import { STYLE_KIT } from './checker.ts';
import { KIT_DIR } from './common.ts';
import { industryKit, type KitHint } from './industry.ts';

/** At most this many pieces name one section (the plan's schema says the same). */
export const KIT_MAX = 4;

/** The kit's motion pieces, by the move that names them: a section's `motion` chooses these, never its `kit`. */
export const MOTION_KIT: Record<string, string[]> = {
  reveal: ['Reveal'], stagger: ['Stagger', 'StaggerItem'], 'split-text': ['SplitText'], 'image-reveal': ['ImageReveal'], parallax: ['Parallax'],
  'sticky-steps': ['StickySteps'], marquee: ['Marquee'], 'count-up': ['CountUp'], tilt: ['TiltCard'], magnetic: ['Magnetic'], 'scroll-progress': ['ScrollProgress'],
  highlight: ['Highlight'], 'word-rotate': ['WordRotate'], 'stack-cards': ['StackCards'], 'text-path': ['TextPath'], pattern: ['Pattern'], globe: ['Globe'],
  'rolling-number': ['RollingNumber'], shader: ['ShaderField'],
};
const MOVE_OF = new Map(Object.entries(MOTION_KIT).flatMap(([move, names]) => names.map((n) => [n, move] as const)));

/** In every section already, or the header's: naming them says nothing about what a section does. */
const NOT_NAMED: Record<string, string> = {
  Section: 'is in every section', Container: 'is in every section', Button: 'is in every section that has a button', LinkButton: 'is in every section that has a link', cn: 'is a helper',
  Photo: 'draws every picture already', Logo: 'belongs to the header', ScrollHeader: 'belongs to the header', MobileMenu: 'belongs to the header', ActiveLink: 'belongs to the header', SiteHeader: 'belongs to the header', SiteFooter: 'belongs to the footer',
};

/** Each piece's job, where KIT.md's first sentence says how it works rather than what it is for. Ready-made sections take theirs from BLOCKS. */
const JOB: Record<string, string> = {
  Lightbox: 'a grid of pictures that open full screen',
  Carousel: 'slides to swipe through: pictures, products, quotes',
  ImageCompare: 'a real before and after: two pictures of the same thing, a divide dragged between them',
  DeviceFrame: 'a screen in a browser window or a phone, a picture or something drawn inside',
  Accordion: 'questions and answers that open one at a time',
  Tabs: 'one panel at a time, up to five short labels: a menu by course, a timetable by day',
  Countdown: 'the days to a date the brief gives, never an invented one',
  MapEmbed: 'a map of an address',
  SiteForm: 'one of the plan\'s forms, ready to use',
  Chart: `a chart of real figures from the plan (${Object.keys(CHART_ADAPTERS).join(', ')})`,
  Grain: 'film grain over a section',
  GradientField: 'a slow drift of the accent and surface behind a section',
  HomeOpening: 'the home page\'s opening, in the layout its variety card gives (statement, caption, split, overlap, collage, index, marquee, form)',
};

/** What a piece needs in its section's words and pictures: the page writers plan these, the composer can't add them. */
const NEEDS: Record<string, string> = {
  Lightbox: 'its pictures in media', Carousel: 'several pictures or items', ImageCompare: 'two pictures of the same thing in media',
  Accordion: 'items: the question as title, the answer as text', Tabs: 'items, up to five, a short label as title', Countdown: 'the date in its words',
  MapEmbed: 'an address', SiteForm: 'copy.form', Chart: 'copy.data, real figures only', DeviceFrame: 'a picture or something to draw',
};

/** How the digest groups the pieces. A piece of the kit's that is in none of them is listed under "Other", so nothing new goes unseen. */
const GROUPS: [string, string[]][] = [
  ['Pictures', ['GalleryGrid', 'Lightbox', 'Carousel', 'ImageCompare', 'DeviceFrame']],
  ['Finding and asking', ['Accordion', 'Tabs', 'Countdown', 'MapEmbed', 'SiteForm']],
  ['Lists and facts', ['PriceTable', 'DataTable', 'Timeline', 'TeamGrid', 'Testimonials', 'FaqList', 'StatsBand', 'FeatureList', 'CompareTable', 'LogoWall', 'MapBlock', 'ContactBlock', 'CtaBand']],
  ['Openings', ['HomeOpening']],
  ['Charts', ['Chart', 'ChartBlock']],
  ['Texture', ['Grain', 'GradientField']],
];

/** Left out of a page writer's digest: they need no words of their own. */
const CONTENT_SKIPS = new Set(['Grain', 'GradientField', 'SiteForm', 'ChartBlock']);

/** What a name that isn't the kit's usually meant. */
const SYNONYMS: [RegExp, string][] = [
  [/^(?:photo)?gallery|^photos?$|^pictures?$|^portfolio/, 'GalleryGrid'], [/before.?after|^compare(?:image)?$|^slider$/, 'ImageCompare'], [/carousel|^swiper?$|^slides?$/, 'Carousel'],
  [/^faqs?$|questions/, 'Accordion'], [/^map$|^location$|^googlemap/, 'MapEmbed'], [/menu|prices?$|pricing|^fees$|^rates$/, 'PriceTable'],
  [/^team$|^people$|^staff$|^bios?$/, 'TeamGrid'], [/quotes?$|reviews?$|testimonial/, 'Testimonials'], [/schedule|timetable|^table$|^grid$|^list$/, 'DataTable'],
  [/^steps$|^process$|^history$|^journey$/, 'Timeline'], [/timer|^count(?:down)?$/, 'Countdown'], [/^form$|^contact$|^enquiry$/, 'SiteForm'],
  [/^stats$|^figures$|^numbers$/, 'StatsBand'], [/^logos?$|^clients$/, 'LogoWall'], [/^chart|^graph/, 'Chart'], [/^tab/, 'Tabs'], [/^browser|^phone|^device|^mockup/, 'DeviceFrame'],
];

/** The kit's files: the repo's (the runners' cwd is its root), else the kit beside this file (the interviewer's catalog is read wherever it is run from, a test's folder too). */
const KIT_HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'sitekit');
const read = (rel: string) => readFileSync(path.join(existsSync(KIT_DIR) ? KIT_DIR : KIT_HERE, rel), 'utf8');

let valueCache: Set<string> | null = null;
/** The kit's value exports (no types), from its one public index. */
export function kitValueExports(): Set<string> {
  if (valueCache) return valueCache;
  const names = new Set<string>();
  for (const m of read('src/kit/index.ts').matchAll(/export\s+\{([^}]+)\}\s+from/g)) for (const n of m[1].split(',')) { const name = n.trim().split(/\s+as\s+/).pop()!.trim(); if (name) names.add(name); }
  return (valueCache = names);
}

/** The ready-made sections: whole bands drawn from props (studio-shared's catalog, as the kit exports them). */
export const isReadyMade = (name: string) => !!BLOCKS[name];

/** The style a style piece belongs to, or null. */
const styleOf = (name: string) => (Object.entries(STYLE_KIT) as [Style, string[]][]).find(([, names]) => names.includes(name))?.[0] ?? null;

/** What a section's `kit` may name on a site with these styles: the kit's own pieces, its style pieces, never a move, a helper or the header's. */
export function pickableKit(styles: readonly Style[]): Set<string> {
  const out = new Set<string>();
  for (const n of kitValueExports()) {
    if (MOVE_OF.has(n) || NOT_NAMED[n]) continue;
    const st = styleOf(n);
    if (st && !styles.includes(st)) continue;
    out.add(n);
  }
  return out;
}

let docCache: Map<string, string> | null = null;
/** Each piece's first sentence in KIT.md, the fallback for a job this file doesn't word itself. */
function docJobs(): Map<string, string> {
  if (docCache) return docCache;
  const out = new Map<string, string>();
  for (const line of read('KIT.md').split('\n')) {
    for (const m of line.matchAll(/`([A-Z]\w*)\([^`]*\)`(?:\s*\+\s*`([A-Z]\w*)\([^`]*\)`)?:\s*(.+?)(?=\s`[A-Z]\w*\([^`]*\)`:|$)/g)) {
      const text = m[3].replace(/`/g, '').split(/(?<=\.)\s/)[0].replace(/\.$/, '').trim().slice(0, 140);
      for (const n of [m[1], m[2]]) if (n && !out.has(n)) out.set(n, text);
    }
  }
  return (docCache = out);
}

/** A piece's job in a few words: ours, the catalog's for a ready-made section, else KIT.md's. */
export function jobOf(name: string): string | null {
  const says = BLOCKS[name]?.says.replace(/\.$/, '');
  return JOB[name] ?? (says ? says[0].toLowerCase() + says.slice(1) : null) ?? docJobs().get(name) ?? null;
}

/** What a ready-made section needs in its section's words, from its catalog entry. */
function blockNeeds(name: string): string {
  const w = BLOCKS[name].words;
  const keys = w.itemKeys?.length ? ` (${w.itemKeys.join(', ')})` : '';
  const parts = [
    w.items ? `${w.items === 1 ? 'items' : `${w.items}+ items`}${keys}` : '',
    ...(w.need ?? []).map((k) => (k === 'alts' ? '' : `copy.${k}`)),
    w.media === 'gallery' ? 'its pictures in media' : w.media === 'items' ? 'a picture per item, or none' : '',
    name === 'PriceTable' ? 'a price on every item' : '',
  ].filter(Boolean);
  return parts.join('; ');
}

/** The variants of a ready-made section this family's way of showing lists allows: none means it can't be used on this site. */
const variantsHere = (name: string, lists?: ListStyle) => (lists ? variantsFor(name, lists).map(([v]) => v) : Object.keys(BLOCKS[name]?.variants ?? {}));

export type DigestFor = 'compose' | 'content';

/** The business's own pieces: its kind's hints, then what its brief holds. Only names this site has; a move is said as a move. */
export function businessKit(brief: SiteBrief, assets: SiteAsset[], styles: readonly Style[]): KitHint[] {
  const here = pickableKit(styles);
  const keep = (h: KitHint): KitHint | null => {
    const use = h.use.filter((u) => here.has(u) || (MOTION_KIT[u] && (MOTION_EFFECTS as readonly string[]).includes(u)));
    return use.length ? { ...h, use } : null;
  };
  const c = brief.content;
  const priced = c.offerings.filter((o) => o.price?.trim()).length;
  const quotes = c.proof.filter((p) => p.kind === 'testimonial').length;
  const figures = c.proof.filter((p) => p.kind === 'stat').length;
  const photos = assets.filter((a) => a.kind === 'photo').length;
  const address = !!(brief.contact.address.trim() || c.places.some((p) => p.address?.trim()));
  const hours = c.places.some((p) => p.hours?.trim());
  const fromBrief: KitHint[] = [
    ...(priced >= 2 ? [{ job: `the ${priced} prices the brief gives`, use: ['PriceTable'] }] : []),
    ...(c.faqs.length >= 2 ? [{ job: `the brief's ${c.faqs.length} questions`, use: ['Accordion', 'FaqList'] }] : []),
    ...(c.people.length ? [{ job: `its ${c.people.length === 1 ? 'person' : `${c.people.length} people`}`, use: ['TeamGrid'] }] : []),
    ...(quotes ? [{ job: `the ${quotes === 1 ? 'quote' : `${quotes} quotes`} the brief gives`, use: ['Testimonials'] }] : []),
    ...(figures >= 2 ? [{ job: 'its real figures', use: ['StatsBand', 'Chart'] }] : []),
    ...(address ? [{ job: hours ? 'where to find it, and when it is open' : 'where to find it', use: ['MapEmbed', 'MapBlock'] }] : []),
    ...(photos >= 4 ? [{ job: `the person's ${photos} photographs`, use: ['GalleryGrid', 'Lightbox', 'Carousel'] }] : []),
  ];
  const seen = new Set<string>();
  return [...industryKit(brief), ...fromBrief].map(keep).filter((h): h is KitHint => {
    if (!h) return false;
    const key = h.use.join('+');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 9);
}

const said = (u: string) => (MOTION_KIT[u] ? `the ${u} move` : `\`${u}\``);
const orList = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`);

/**
 * The kit, as one block of a prompt (about 3 KB): its pieces by the job they do, for this site's styles (and, given the family's way
 * of showing lists, only the ready-made sections it can use), then this business's own. `for`: a composer, who names the pieces, or a
 * page writer / the content agent, who plans the words they need.
 */
export function kitDigest(brief: SiteBrief, o: { for: DigestFor; styles: readonly Style[]; assets?: SiteAsset[]; lists?: ListStyle }): string {
  const here = pickableKit(o.styles);
  const placed = new Set<string>();
  const line = (n: string) => {
    placed.add(n);
    const job = jobOf(n) ?? '';
    if (o.for === 'content') {
      const needs = isReadyMade(n) ? blockNeeds(n) : NEEDS[n] ?? '';
      return `- ${n}: ${job}${needs ? `. Its words: ${needs}` : ''}`;
    }
    const vs = isReadyMade(n) ? variantsHere(n, o.lists) : [];
    return `- ${n}${vs.length ? ` (${vs.join(', ')})` : ''}: ${job}`;
  };
  const usable = (n: string) => here.has(n) && (!isReadyMade(n) || variantsHere(n, o.lists).length > 0);
  // a page writer plans words: what needs none of its own (a texture, a form it places anyway, the chart's ready-made twin) is the composer's
  const shown = (n: string) => usable(n) && (o.for === 'compose' || !CONTENT_SKIPS.has(n));
  const groups = GROUPS.map(([title, names]) => {
    const rows = names.filter(shown).map(line);
    return rows.length ? `${title}${title === 'Lists and facts' ? ' (ready-made sections)' : ''}:\n${rows.join('\n')}` : '';
  });
  const style = o.styles.map((s) => STYLES[s].label);
  const other = [...here].filter((n) => !placed.has(n) && !styleOf(n) && shown(n) && jobOf(n)).map(line);
  const hints = businessKit(brief, o.assets ?? [], o.styles).map((h) => `- ${h.job}: ${orList(h.use.map(said))}`);
  const head = o.for === 'compose'
    ? 'What the kit draws, by the job it does. Name a section\'s pieces from these, by their export names, in its `kit`; its writer imports and builds with them. A ready-made section (`PriceTable`, `GalleryGrid` …) draws the whole band from the section\'s words; the others sit inside your composition. Moves (reveal, stagger, sticky-steps, marquee …) are the section\'s `motion`, never its kit.'
    : 'What the kit can draw, by the job it does. Plan each section\'s words and pictures in the shape its piece needs (two pictures of the same thing for a before and after, a price on every item of a price list, the date for a countdown, questions as items): the composer chooses the pieces from these, and can\'t add words or pictures you didn\'t plan.';
  return [
    `<kit_pieces>\n${head}`,
    ...groups.filter(Boolean),
    ...(other.length ? [`Other:\n${other.join('\n')}`] : []),
    ...(style.length ? [`This site's own parts (${style.join(', ')}) bring their pieces through a section's \`motion\`, which names them${o.for === 'compose' ? ': they need no kit' : ''}.`] : []),
    ...(hints.length ? [`What this business usually shows, and the pieces for it:\n${hints.join('\n')}`] : []),
    '</kit_pieces>',
  ].join('\n');
}

/* ---------- a section's kit, as its composer names it ---------- */

const editDistance = (a: string, b: string) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};

/** The piece a name that isn't one most likely meant, or null. */
export function nearestKit(name: string, here: Set<string>): string | null {
  const low = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [re, to] of SYNONYMS) if (re.test(low) && here.has(to)) return to;
  const list = [...here];
  const within = list.find((n) => { const l = n.toLowerCase(); return l.includes(low) || (low.length >= 5 && low.includes(l)); });
  if (within) return within;
  const best = list.map((n) => ({ n, d: editDistance(low, n.toLowerCase()) })).sort((a, b) => a.d - b.d)[0];
  return best && best.d <= Math.max(2, Math.floor(low.length / 3)) ? best.n : null;
}

const PICTURE = /^(?:unsplash|asset|scene):/;
const DATE = /\b20\d\d-\d\d-\d\d\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b/i;

/** What this section's words and pictures can't give a piece it names: the composer can't add any, so it names another, or none. */
function fitProblem(name: string, s: PlanSection, brief: SiteBrief): string | null {
  const pics = s.media.filter((m) => PICTURE.test(m)).length;
  const items = Array.isArray(s.copy.items) ? s.copy.items : [];
  const priced = items.filter((i) => typeof i === 'object' && typeof (i as Record<string, string>).price === 'string' && (i as Record<string, string>).price.trim()).length;
  const words = `${s.heading} ${JSON.stringify(s.copy)}`;
  const address = typeof s.copy.address === 'string' || !!brief.contact.address.trim() || brief.content.places.some((p) => p.address?.trim());
  const few = (what: string, have: number) => `${name} needs ${what}, and this section has ${have}`;
  switch (name) {
    case 'ImageCompare': return pics >= 2 ? null : few('two pictures of the same thing in its media', pics);
    case 'GalleryGrid': case 'Lightbox': return pics >= 2 ? null : few('its pictures in media (two or more)', pics);
    case 'Carousel': return pics + items.length >= 2 ? null : few('two or more slides (pictures or items)', pics + items.length);
    case 'Countdown': return DATE.test(words) ? null : 'Countdown counts to a date the section\'s words give, and they give none';
    case 'MapEmbed': case 'MapBlock': return address ? null : `${name} needs an address, and neither this section nor the brief has one`;
    case 'PriceTable': return priced >= 2 ? null : `PriceTable needs a price on every item, and ${priced} of this section's ${items.length} items have one`;
    case 'Tabs': case 'Accordion': case 'FaqList': case 'DataTable': case 'CompareTable': case 'Timeline': case 'StatsBand': case 'FeatureList': case 'LogoWall':
      return items.length >= 2 ? null : few('two or more items in copy.items', items.length);
    case 'TeamGrid': case 'Testimonials': return items.length ? null : few('its items in copy.items', 0);
    case 'Chart': case 'ChartBlock': return Array.isArray(s.copy.data) ? null : `${name} draws copy.data, and this section has none`;
    case 'SiteForm': case 'ContactBlock': return typeof s.copy.form === 'string' ? null : `${name} needs the section's form (copy.form), and it has none`;
    case 'CtaBand': return typeof s.copy.cta === 'string' ? null : 'CtaBand needs a button\'s words (copy.cta)';
    default: return null;
  }
}

/**
 * A section's `kit` as its composer named it, checked: kit names only (a name of another case is repaired), this site's styles, never a
 * move, a helper or the header's, at most four, one ready-made section, and nothing its words and pictures can't give. Refusals say what
 * to name instead. `lists`: the family's way of showing lists, which decides the ready-made sections it can use.
 */
export function checkKit(raw: unknown, s: PlanSection, o: { styles: readonly Style[]; brief: SiteBrief; lists?: ListStyle; signatures?: readonly string[] }): { kit: string[]; problems: string[]; fixed: string[] } {
  if (raw === undefined || raw === null) return { kit: [], problems: [], fixed: [] };
  if (!Array.isArray(raw) || raw.some((x) => typeof x !== 'string')) return { kit: [], problems: ['kit is a list of the kit\'s export names: ["GalleryGrid", "Lightbox"]'], fixed: [] };
  const here = pickableKit(o.styles);
  const all = kitValueExports();
  const byLower = new Map([...here].map((n) => [n.toLowerCase(), n] as const));
  const kit: string[] = [];
  const problems: string[] = [];
  const fixed: string[] = [];
  for (const given of raw as string[]) {
    const name = given.trim().replace(/^<\s*|\s*\/?>$|\(\)$/g, '').replace(/^@\/kit\//, '').trim();
    if (!name) continue;
    if (here.has(name)) { if (!kit.includes(name)) kit.push(name); continue; }
    const cased = byLower.get(name.toLowerCase());
    if (cased) { if (!kit.includes(cased)) kit.push(cased); fixed.push(`${given} → ${cased}`); continue; }
    const move = MOVE_OF.get(name) ?? (MOTION_KIT[name] ? name : undefined);
    if (move) { problems.push(`${name} is the ${move} move, which the section's motion names${s.motion.includes(move as never) ? ' (it has it)' : ` (it hasn't${move === 'sticky-steps' && here.has('Timeline') ? ': Timeline draws steps without it' : ''})`}: leave it out of kit`); continue; }
    const st = styleOf(name);
    if (st && all.has(name)) { problems.push(`${name} belongs to ${STYLES[st].label}, which this site doesn't have`); continue; }
    if (NOT_NAMED[name]) { problems.push(`${name} ${NOT_NAMED[name]}: name the pieces that do this section's job, or none`); continue; }
    // the design's own signature piece (StepLines, IdeaWindow …): its composition draws it, so it leaves kit without a refusal. Refused, a composer
    // read "the kit has no StepLines" as "leave kit empty" and dropped the real pieces of the page with it (fairmeadow, 2026-11-27)
    if (o.signatures?.includes(name)) { fixed.push(`${given} → the composition (a signature piece of this design, drawn by its writer; kit names the kit's pieces)`); continue; }
    const near = nearestKit(name, here);
    problems.push(`the kit has no ${name}${near ? `: did you mean ${near}?` : ''}`);
  }
  if (kit.length > KIT_MAX) problems.push(`${kit.length} pieces: ${KIT_MAX} at most, the ones that do its job`);
  const made = kit.filter(isReadyMade);
  if (made.length > 1) problems.push(`${made.join(' and ')} are each a whole ready-made section: one a section`);
  for (const n of made) if (o.lists && !variantsHere(n, o.lists).length) problems.push(`${n} has no variant for this family's way of showing lists (${o.lists}): compose it by hand`);
  for (const n of kit) { const why = fitProblem(n, s, o.brief); if (why) problems.push(why); }
  return { kit: kit.slice(0, KIT_MAX), problems, fixed };
}

/* ---------- what the section's writer is told ---------- */

let propsCache: Map<string, string> | null = null;
/** A ready-made section's own props, from its file in the kit (its interface, with the item types it uses written out). */
export function blockPropsText(name: string): string {
  propsCache ??= new Map();
  const hit = propsCache.get(name);
  if (hit !== undefined) return hit;
  const file = path.join(KIT_DIR, 'src', 'kit', 'blocks', `${name}.tsx`);
  let out = '';
  if (existsSync(file)) {
    const src = readFileSync(file, 'utf8').replace(/\/\*\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const body = new RegExp(`export\\s+interface\\s+${name}Props\\s+extends\\s+BlockBase\\s*\\{([\\s\\S]*?)\\n\\}`).exec(src)?.[1];
    if (body) {
      let text = body.replace(/\s+/g, ' ').trim().replace(/;$/, '');
      // the item types it names, written out: `export type PriceItem = { … }` (they may nest a brace or two), the shared link too
      const frame = path.join(KIT_DIR, 'src', 'kit', 'blocks', 'Frame.tsx');
      const types = `${src}\n${existsSync(frame) ? readFileSync(frame, 'utf8') : ''}`;
      for (const m of types.matchAll(/export\s+type\s+(\w+)\s*=\s*\{/g)) {
        let depth = 0;
        let end = -1;
        for (let i = m.index! + m[0].length - 1; i < types.length; i++) {
          if (types[i] === '{') depth++;
          else if (types[i] === '}' && --depth === 0) { end = i; break; }
        }
        if (end !== -1) text = text.replace(new RegExp(`\\b${m[1]}\\b`, 'g'), types.slice(m.index! + m[0].length - 1, end + 1).replace(/\s+/g, ' '));
      }
      out = `{ ${text} }`;
    }
  }
  propsCache.set(name, out);
  return out;
}

const listOf = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * The line a section's writer reads about its `kit`: import and build with these, and for a ready-made section, how this site draws
 * it (the family's defaults, as a block drawn from the plan would be). Empty when the section names none, or is a ready-made block.
 */
export function kitAsk(s: PlanSection, o: { first: boolean; fingerprint: Fingerprint | null; must?: string[] }): string {
  const names = (s.kit ?? []).filter(Boolean);
  if (!names.length || s.block) return '';
  const them = names.length === 1 ? 'it' : 'them';
  const lines = [`Build it with ${listOf(names.map((n) => `\`${n}\``))} from @/kit (its \`kit\`): import ${them} and give ${them} the part of the composition ${names.length === 1 ? 'it does' : 'they do'}.`];
  for (const n of names.filter(isReadyMade)) {
    const d = o.fingerprint ? familyDefaults(o.fingerprint) : null;
    const vs = variantsHere(n, o.fingerprint?.lists as ListStyle | undefined);
    const props = blockPropsText(n);
    lines.push([
      `\`${n}\` is a ready-made section: it draws the whole band itself, so it is your component's root, with no Section around it.`,
      `Give it tone="${s.tone}" as="${o.first ? 'h1' : 'h2'}", the section's eyebrow, heading, body, cta ({ label, href }) and motion as its props${d ? `, and this site's way of drawing it: head="${d.head}" frame="${d.frame}" lines={${d.lines}} labels="${d.labels}"` : ''}${vs.length ? `; variant one of ${vs.map((v) => `"${v}"`).join(', ')}` : ''}.`,
      props ? `Its own props: ${props}.` : '',
      'To carry the design language into it, pass classes ({ outer, inner, heading, title, text, figure }): type, colour and spacing only. It lays out its own heading and items, so never grid or column classes (grid-cols-*, col-span-*, col-start-*) in them: they squeeze it into one narrow column. Its layout is head ("top" or "side"), width and variant.',
      // the family's checks read this file, not the block's own markup: what they require goes in through classes
      o.must?.length ? `The family's checks read your file as written, so give what they require through classes: ${o.must.join(' ')}` : '',
    ].filter(Boolean).join(' '));
  }
  return lines.join('\n');
}

/* ---------- self-check ---------- */

if (import.meta.main && process.argv.includes('--check')) {
  const { siteBriefSchema, planSectionSchema } = await import('studio-shared');
  let bad = 0;
  const ok = (name: string, pass: boolean, detail = '') => { if (!pass) { bad++; console.log(`BAD ${name}${detail ? `: ${detail}` : ''}`); } };
  const values = kitValueExports();
  for (const [move, names] of Object.entries(MOTION_KIT)) for (const n of names) ok(`the ${move} move's piece ${n} is in the kit`, values.has(n));
  for (const m of MOTION_EFFECTS) ok(`the move ${m} has its pieces`, !!MOTION_KIT[m]);
  for (const n of Object.keys(JOB)) ok(`${n} (worded here) is in the kit`, values.has(n));
  for (const [, names] of GROUPS) for (const n of names) ok(`${n} (grouped here) is in the kit`, values.has(n));
  for (const n of pickableKit(['cinematic', 'depth', 'webgl'])) ok(`${n} has a job (worded here, in the catalog or in KIT.md)`, !!jobOf(n) || !!styleOf(n));
  for (const n of Object.keys(BLOCKS)) ok(`the ready-made ${n} has props in the kit`, blockPropsText(n).length > 10, blockPropsText(n));
  const brief = siteBriefSchema.parse({
    site: { name: 'Crumb', oneLiner: 'Cakes and brunch in Bath', type: 'hospitality' }, context: { industry: 'independent bakery café' },
    contact: { address: '7 Little Orchard Lane, Bath' }, content: { faqs: [{ q: 'Dogs?', a: 'Yes' }, { q: 'Kids?', a: 'Yes' }] },
  });
  const sec = (over: Record<string, unknown>) => planSectionSchema.parse({ id: 'cakes', kind: 'gallery', heading: 'Cakes', ...over });
  const two = sec({ media: ['unsplash:1495474472287-4d71bcdd2085', 'unsplash:1509042239860-f550ce710b93'], copy: { alts: ['a', 'b'] } });
  const cases: [string, unknown, PlanSection, Style[], string[], string | null][] = [
    ['good names', ['GalleryGrid'], two, [], ['GalleryGrid'], null],
    ['a piece inside a composition', ['Lightbox', 'Carousel'], two, [], ['Lightbox', 'Carousel'], null],
    ['a case repaired', ['lightbox'], two, [], ['Lightbox'], null],
    ['a near miss', ['Gallery'], two, [], [], 'did you mean GalleryGrid'],
    ['a before and after, named loosely', ['BeforeAfter'], two, [], [], 'did you mean ImageCompare'],
    ['a move', ['StickySteps'], two, [], [], 'sticky-steps move'],
    ['another style\'s piece', ['VideoBand'], two, [], [], 'which this site doesn\'t have'],
    ['its own style\'s piece', ['ReelGallery'], two, ['cinematic'], ['ReelGallery'], null],
    ['a helper', ['Section'], two, [], [], 'is in every section'],
    ['two ready-made sections', ['GalleryGrid', 'PriceTable'], two, [], [], 'one a section'],
    ['five pieces', ['GalleryGrid', 'Lightbox', 'Carousel', 'ImageCompare', 'Accordion'], two, [], [], 'at most'],
    ['a before and after with one picture', ['ImageCompare'], sec({ media: ['unsplash:1495474472287-4d71bcdd2085'], copy: { alts: ['a'] } }), [], [], 'two pictures'],
    ['prices with no prices', ['PriceTable'], sec({ kind: 'pricing', copy: { items: [{ title: 'Tea', text: 'Pot' }, { title: 'Cake', text: 'Slice' }] } }), [], [], 'a price on every item'],
    ['prices with prices', ['PriceTable'], sec({ kind: 'pricing', copy: { items: [{ title: 'Tea', price: '£3' }, { title: 'Cake', price: '£4' }] } }), [], ['PriceTable'], null],
    ['a countdown with no date', ['Countdown'], sec({ kind: 'events', copy: { body: 'Soon.' } }), [], [], 'give none'],
    ['a countdown with a date', ['Countdown'], sec({ kind: 'events', copy: { body: 'Opening night, 14 March 2027.' } }), [], ['Countdown'], null],
    ['a map with the brief\'s address', ['MapEmbed'], sec({ kind: 'map' }), [], ['MapEmbed'], null],
    ['not a list', 'GalleryGrid', two, [], [], 'is a list'],
  ];
  for (const [name, raw, s, styles, want, needle] of cases) {
    const r = checkKit(raw, s, { styles, brief });
    const pass = needle === null ? !r.problems.length && JSON.stringify(r.kit) === JSON.stringify(want) : r.problems.some((p) => p.includes(needle));
    ok(name, pass, `${JSON.stringify(r)}`);
  }
  ok('a family with no table lists can\'t use the table-only CompareTable', checkKit(['CompareTable'], sec({ kind: 'pricing', copy: { items: [{ a: '1' }, { a: '2' }] } }), { styles: [], brief, lists: 'big-type' }).problems.some((p) => p.includes('no variant')));
  for (const styles of [[], ['cinematic'], ['depth'], ['webgl'], ['cinematic', 'depth', 'webgl']] as Style[][]) {
    const compose = kitDigest(brief, { for: 'compose', styles, lists: 'cards' });
    const content = kitDigest(brief, { for: 'content', styles });
    console.log(`digest [${styles.join('+') || 'standard'}]: compose ${Buffer.byteLength(compose)} B, content ${Buffer.byteLength(content)} B`);
    ok('the compose digest stays small', Buffer.byteLength(compose) < 4500, String(Buffer.byteLength(compose)));
    ok('a café is told its menu and map', /PriceTable/.test(compose) && /MapEmbed/.test(compose));
    if (!styles.includes('cinematic')) ok('a site without film is never offered its pieces', !/ReelGallery|VideoBand/.test(compose));
  }
  const withBlock = { ...two, kit: ['GalleryGrid'], tone: 'surface' as const };
  ok('the writer is told how to draw a ready-made section', /whole band/.test(kitAsk(withBlock, { first: false, fingerprint: null })) && /photos/.test(kitAsk(withBlock, { first: false, fingerprint: null })));
  ok('no line for a section without kit', kitAsk(two, { first: false, fingerprint: null }) === '');
  console.log(bad ? `${bad} failed` : 'all passed');
  process.exit(bad ? 1 : 0);
}
