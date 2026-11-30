/**
 * A site's variety card (2026-11-28): the choices that made ten unrelated sites read as one template, drawn here in code, once
 * per site, clear of the sites made before it on this machine, and then told to the agents and checked in code (plan-run.ts
 * `lookProblems`, `setDepthWorld`; build-run.ts file rules). No model, nothing after the writers.
 *
 * Axes (each value capped over the last sites; see AXIS_RULES):
 *   mark    where the design's drawn mark (IdeaMark) appears: no longer "at the head of every page"
 *   ground  how the page's ground reads: light, tinted, a colour, dark
 *   mood    the motion's personality: calm, editorial, kinetic
 *   lead    the one move the site leads with (not reveal), and whether sections fade in at all (`reveal`)
 *   worlds  for a depth site: the worlds it may be, and the landscape kinds it may not draw
 *   footer  the footer's form (kit `SiteFooter`), named as axes.ts names its footer axis; the card decides it, and the site's
 *           fingerprint is read with it (seed.ts `underCard`), so the two never disagree
 *
 * The person's own words win: a page colour they named leaves the ground to them (seed.ts `canvasAsked`), and their motion level bounds the mood.
 *
 *   bun studio/builder/src/site/variety.ts --check
 *   bun studio/builder/src/site/variety.ts --simulate [--n=40]   draws a card for the briefs on disk, one after another
 *   bun studio/builder/src/site/variety.ts --replay=slug1,slug2,… [--without=slugA,slugB]
 *       draws again, at no cost, for sites that exist in site-specs/, in the order given: each sees the real record (less
 *       the --without sites and the replayed sites' own earlier cards) plus the cards drawn before it in this replay. One
 *       line per site with every field of its card, then how many different values each field took. Nothing is written:
 *       not the record, not site-specs. Every site is drawn with all the motion moves and pictures taken as full-bleed
 *       (a real run takes both from the site's design), so an opening or a lead may differ from the real draw.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DEPTH_WORLDS, LANDSCAPE_KINDS, stylesOf, type SiteBrief } from 'studio-shared';
import { canvasTemperature } from '../design-seed.ts';
import { AXES } from './axes.ts';
import { hiddenFromHistory, specDir } from './common.ts';
import { recentDepthWorlds } from './depth-worlds.ts';
import { canvasAsked, fingerprintOf, readFullDirection } from './seed.ts';

export const MARKS = {
  none: 'no drawn mark at all: the type, the pictures and the colour carry the identity',
  logo: 'the mark lives only in the logo and the favicon, never in a section',
  closing: 'the mark appears once, large, in the home page\'s last section, like a seal at the end',
  dividers: 'the mark is small and repeated between sections as a divider, never above a heading',
  'opening-large': 'the mark is the home page\'s opening picture itself, drawn very large, with the headline beside or over it',
  margin: 'the mark sits in the page margin beside section headings, small, as a running device',
  'over-heading': 'the mark sits small above the home page\'s headline',
} as const;
export type Mark = keyof typeof MARKS;

export const GROUNDS = {
  light: 'a white or very light neutral page',
  tinted: 'a pale page washed with a clear hue of this organisation\'s world (not cream, not grey)',
  colour: 'a strong mid-tone colour as the page itself, with the text set to read on it',
  dark: 'a dark page, light text',
} as const;
export type Ground = keyof typeof GROUNDS;
/** The canvases (design-seed.ts `canvasTemperature`) each ground accepts. */
const GROUND_CANVAS: Record<Ground, string[]> = { light: ['white', 'cool', 'cream'], tinted: ['tinted'], colour: ['mid'], dark: ['dark'] };

export const MOODS = ['calm', 'editorial', 'kinetic'] as const;
export type Mood = (typeof MOODS)[number];

/** Moves that lead a site (reveal and stagger are the quiet defaults every site had). */
const LEADS = ['split-text', 'image-reveal', 'parallax', 'sticky-steps', 'marquee', 'count-up', 'tilt', 'magnetic', 'scroll-progress', 'highlight', 'word-rotate', 'stack-cards', 'text-path', 'pattern', 'rolling-number'] as const;

/** The home page's opening (kit `HomeOpening`, 2026-11-28 round 2): what each layout needs from the site. */
export const OPENINGS = {
  statement: 'one huge centred statement, little else',
  caption: 'a picture (or film) filling the screen, the words small at its foot like a caption',
  split: 'words in one half, the picture or film in the other, full height',
  overlap: 'a large picture with a panel of words laid over its corner',
  collage: 'three or four pictures scattered and overlapping around the heading',
  index: 'the site\'s own contents as the opening: a large numbered list of where to go',
  marquee: 'the heading running across the screen as a slow ticker, the rest below',
  form: 'the heading beside the main form itself, ready to use',
} as const;
export type OpeningLayout = keyof typeof OPENINGS;
const PICTURED: OpeningLayout[] = ['caption', 'split', 'overlap', 'collage'];

/** The header's form (kit `SiteHeader`). */
export const HEADERS = {
  bar: 'a plain bar, the mark at one side and the links at the other',
  centred: 'the mark in the middle, the links either side',
  pill: 'a floating pill over the page',
  strip: 'a thin strip (a phone, hours or a task) above a bar',
  overlay: 'only the mark and a Menu button at every width; the links open full screen',
  rail: 'a rail down the left of the page on wide screens (the page sits beside it), a bar on phones',
  bottom: 'a tab bar at the foot of the screen on phones, a slim bar on wide screens',
  stacked: 'a large mark on its own row, the links spread across a ruled row under it, the action as a text link with an arrow',
  ledger: 'the mark, then the links numbered (01, 02 …) between thin vertical rules, the action as a text link',
} as const;
export type HeaderForm = keyof typeof HEADERS;

/** How the site's forms are drawn (kit `SiteForm` look), 2026-11-29: every site's form was the same boxed two columns. */
export const FORM_LOOKS = {
  boxed: 'two columns of boxed fields',
  underline: 'two columns of fields drawn as a single rule under the words, a smaller button',
  ledger: 'one field a row, its label in a column on the left, ruled like a filled-in sheet',
  single: 'one wide column of large fields, the button the full width',
} as const;
export type FormLook = keyof typeof FORM_LOOKS;

/**
 * The footer's form (kit `SiteFooter`), 2026-11-30: every site's footer was the same two columns with the right side empty. Named as
 * axes.ts names its footer axis, so a card and a fingerprint say the same thing in the same word.
 */
export const FOOTERS = {
  columns: 'the mark and a line about them, then a column for each group of links and one for the contact details and hours, small print under a rule',
  'one-line': 'a single slim row: the mark, a few links, one way to reach them, the year',
  'giant-type': 'a short row of links and the contact details, then the name set enormous, as wide as the page',
  panels: 'two or three tinted panels side by side: how to visit or reach them, the pages, the main action',
  colophon: 'a quiet centred block: the mark, a line about them, the links inline, the details, small print',
} as const;
export type FooterForm = keyof typeof FOOTERS;
/** Giant type in the footer file (axes.ts `rulesFrom` has the same pattern for its footer axis): only a giant-type footer has it. */
const GIANT_TYPE = String.raw`\btext-display\b|\btext-\[[^\]]*vw|\btext-[6-9]xl\b`;
const FOOTER_FILE = String.raw`^src/site/chrome/footer\.tsx$`;

export type VarietyCard = {
  v: 1;
  slug: string;
  at: number;
  mark: Mark;
  ground: Ground | null;
  mood: Mood | null;
  lead: string | null;
  reveal: boolean;
  worlds: string[] | null;
  notKinds: string[];
  /** Round 2 (absent on older cards). */
  opening?: OpeningLayout;
  header?: HeaderForm;
  /** 2026-11-29 (absent on older cards). */
  form?: FormLook;
  /** 2026-11-30 (absent on older cards, and with STUDIO_VARIETY2=off: the footer is then the writer's own, as before). */
  footer?: FooterForm;
};

/* ---------- the record: every card drawn on this machine, newest last (main checkout and replicas share it) ---------- */

const mainRoot = () => process.cwd().split(`${path.sep}.claude${path.sep}worktrees${path.sep}`)[0];
const ledgerFile = () => path.join(mainRoot(), 'studio-data', 'variety-cards.jsonl');

/** The last cards drawn for other sites, newest first, one per site. */
export function recentCards(slug: string, n = 20): VarietyCard[] {
  let lines: string[] = [];
  try { lines = readFileSync(ledgerFile(), 'utf8').split('\n'); } catch { return []; }
  const seen = new Set<string>([slug]);
  const out: VarietyCard[] = [];
  for (let i = lines.length - 1; i >= 0 && out.length < n; i--) {
    try {
      const c = JSON.parse(lines[i]) as VarietyCard;
      if (!c?.slug || seen.has(c.slug) || hiddenFromHistory(c.slug, c.at)) continue;
      seen.add(c.slug);
      out.push(c);
    } catch { /* a blank or broken line */ }
  }
  return out;
}

const cardFile = (slug: string) => path.join(specDir(slug), 'variety.json');
export function readCard(slug: string, dir?: string): VarietyCard | null {
  try { return JSON.parse(readFileSync(dir ? path.join(dir, 'variety.json') : cardFile(slug), 'utf8')) as VarietyCard; } catch { return null; }
}
export function saveCard(card: VarietyCard, record = true) {
  try { mkdirSync(specDir(card.slug), { recursive: true }); writeFileSync(cardFile(card.slug), `${JSON.stringify(card, null, 2)}\n`); } catch { /* the record still holds it */ }
  if (!record) return;
  try { mkdirSync(path.dirname(ledgerFile()), { recursive: true }); appendFileSync(ledgerFile(), `${JSON.stringify(card)}\n`); } catch { /* best effort */ }
}

/* ---------- the draw ---------- */

/** A number in [0, 1) from a string: the same site draws the same card. */
function seeded(s: string): () => number {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

type Rule = { notLast: number; cap: [number, number] };
/** How often a value may come back: never in the last `notLast` sites, at most `cap[0]` times in the last `cap[1]`. */
export const AXIS_RULES: Record<'mark' | 'ground' | 'mood' | 'lead' | 'opening' | 'header' | 'footer', Rule> = {
  // round 2 (2026-11-28): a repeated opening or a repeated rail read as the same template to the blind judge even with all else different
  opening: { notLast: 6, cap: [1, 8] },
  header: { notLast: 3, cap: [2, 10] },
  // five forms: "twice in ten" would leave nothing to draw once each had come up twice, so the window is eight (at most two in any nine sites)
  footer: { notLast: 3, cap: [2, 8] },
  mark: { notLast: 2, cap: [2, 10] },
  ground: { notLast: 1, cap: [3, 8] },
  mood: { notLast: 0, cap: [3, 6] },
  lead: { notLast: 3, cap: [2, 10] },
};
/** Extra caps for the values every site used to get. */
const TIGHT: Partial<Record<string, [number, number]>> = { 'over-heading': [1, 10], light: [3, 8], rail: [1, 8], bottom: [1, 8], overlay: [1, 8] };

/** Of `values`, those the rule allows after `past` (newest first), weighted by how long ago each was used; one is drawn. */
export function drawAxis<T extends string>(values: readonly T[], past: (T | null | undefined)[], rule: Rule, rand: () => number, weights: Partial<Record<T, number>> = {}): T {
  const allowed = (r: Rule) => values.filter((v) => {
    if (past.slice(0, r.notLast).includes(v)) return false;
    const cap = TIGHT[v] ?? r.cap;
    return past.slice(0, cap[1]).filter((p) => p === v).length < cap[0];
  });
  let pool = allowed(rule);
  // nothing the rule allows (a short list of values, each used lately): the one used longest ago, never just "any but the last"
  // (2026-11-30: two sites seven apart drew the same opening that way, and the judge called them one product)
  if (!pool.length && values.length) {
    const last = (v: T) => { const i = past.indexOf(v); return i === -1 ? Infinity : i; };
    const oldest = Math.max(...values.map(last));
    pool = values.filter((v) => last(v) === oldest);
  }
  if (!pool.length) pool = [...values];
  const age = (v: T) => { const i = past.indexOf(v); return i === -1 ? past.length + 2 : i + 1; };
  const w = pool.map((v) => (weights[v] ?? 1) * Math.min(age(v), 8));
  let x = rand() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { x -= w[i]; if (x < 0) return pool[i]; }
  return pool[pool.length - 1];
}

/** The moods a brief's motion level leaves open. */
const moodsFor = (level: string): Mood[] => (level === 'calm' ? ['calm', 'editorial'] : level === 'bold' ? ['editorial', 'kinetic'] : [...MOODS]);

/**
 * Draws this site's card. `moves`: the design family's moves (the lead is one of them). A page colour the person named leaves the ground
 * to them (the interviewer marks nearly every look as theirs, so `fromPerson` alone says too little); their motion level bounds the mood.
 * `worldsPast`: the depth worlds the last sites really drew, newest first. `align`: the design's alignment (axes.ts), when it is known:
 * a site where nothing is centred gets no centred footer.
 */
export function drawCard(slug: string, brief: SiteBrief, moves: readonly string[], past: VarietyCard[] = recentCards(slug), worldsPast: { world: string; landscape?: string }[] = safeWorlds(slug), pictures = 'full-bleed', align: string | null = safeAlign(slug)): VarietyCard {
  const rand = seeded(`${slug}:${past.length}`);
  const own = !!(brief.design.fromPerson && canvasAsked(brief.design.direction ?? ''));
  const mark = drawAxis(Object.keys(MARKS) as Mark[], past.map((c) => c.mark), AXIS_RULES.mark, rand);
  const ground = own ? null : drawAxis(Object.keys(GROUNDS) as Ground[], past.map((c) => c.ground), AXIS_RULES.ground, rand, { light: 1.4, tinted: 1, colour: 0.7, dark: 1 });
  const moods = moodsFor(brief.motion.level);
  const mood = drawAxis(moods, past.map((c) => c.mood), AXIS_RULES.mood, rand);
  const leads = LEADS.filter((m) => moves.includes(m));
  const lead = leads.length ? drawAxis(leads, past.map((c) => c.lead as (typeof LEADS)[number] | null), AXIS_RULES.lead, rand) : null;
  // sections that fade in as they scroll: at most half of the last eight sites, and never when the site leads with nothing else
  const revealed = past.slice(0, 8).filter((c) => c.reveal).length;
  const reveal = !lead || (revealed < 4 && rand() < 0.85);
  let worlds: string[] | null = null;
  let notKinds: string[] = [];
  if (stylesOf(brief).includes('depth')) {
    // two worlds to choose from, none of the last three depth sites' worlds; and no landscape kind the last six drew
    const recentWorlds = worldsPast.slice(0, 3).map((w) => w.world);
    const open = DEPTH_WORLDS.filter((w) => !recentWorlds.includes(w));
    worlds = (open.length >= 2 ? open : [...DEPTH_WORLDS]).map((w) => ({ w, r: rand() })).sort((a, b) => a.r - b.r).slice(0, 2).map((x) => x.w);
    notKinds = [...new Set(worldsPast.slice(0, 6).flatMap((w) => (w.landscape ? [w.landscape] : [])))];
  }
  // the opening: a pictured layout only where the design shows pictures; a form only when the site has one; an index only with pages to list
  const drawn = pictures === 'drawn-only' || pictures === 'type-only';
  const forms = (brief.contact as { forms?: unknown[] } | undefined)?.forms?.length ?? 0;
  const openings = (Object.keys(OPENINGS) as OpeningLayout[]).filter((o) => (!drawn || !PICTURED.includes(o)) && (o !== 'form' || forms > 0) && (o !== 'index' || (brief.pages ?? []).length >= 4));
  const opening = drawAxis(openings, past.map((c) => c.opening), AXIS_RULES.opening, rand);
  const v2 = process.env.STUDIO_VARIETY2 !== 'off';
  const headers = (Object.keys(HEADERS) as HeaderForm[]).filter((h) => (h !== 'rail' || (brief.pages ?? []).length >= 3) && (v2 || (h !== 'stacked' && h !== 'ledger')));
  // bar, strip and bottom all read "mark left, links, button right" on a desktop (2026-11-29): drawn less often
  // never the header a recent site wore with this same opening: the pair is what reads as one product (2026-11-30)
  const worn = v2 ? new Set(past.filter((c) => c.opening === opening).map((c) => c.header)) : new Set<HeaderForm | undefined>();
  const fresh = headers.filter((h) => !worn.has(h));
  const header = drawAxis(fresh.length ? fresh : headers, past.map((c) => c.header), AXIS_RULES.header, rand, v2 ? { bar: 0.4, strip: 0.5, bottom: 0.6 } : { bar: 0.6, strip: 0.8 });
  const form = v2 ? drawAxis(Object.keys(FORM_LOOKS) as FormLook[], past.map((c) => c.form), { notLast: 1, cap: [3, 10] }, rand, { boxed: 0.6 }) : undefined;
  // the footer's form (drawn last, so the fields before it come out as they did): no centred block where the design centres nothing, and no
  // name as wide as the page when the name is a sentence
  const footers = (Object.keys(FOOTERS) as FooterForm[]).filter((f) => (f !== 'colophon' || (align !== 'flush-left' && align !== 'asymmetric')) && (f !== 'giant-type' || (brief.site?.name ?? '').trim().length <= 30));
  const footer = v2 ? drawAxis(footers, past.map((c) => c.footer), AXIS_RULES.footer, rand, { columns: 0.7 }) : undefined;
  return { v: 1, slug, at: Date.now(), mark, ground, mood, lead, reveal, worlds, notKinds, opening, header, ...(form ? { form } : {}), ...(footer ? { footer } : {}) };
}

/** The alignment of the design already drawn for this site, if one is on disk. */
function safeAlign(slug: string): string | null { try { const d = readFullDirection(slug); return d && d.from !== 'site' ? String(fingerprintOf(d).align) : null; } catch { return null; } }

function safeWorlds(slug: string) { try { return recentDepthWorlds(slug, 6); } catch { return []; } }

/** The card as the agents read it. */
export function cardText(c: VarietyCard): string {
  return [
    '<variety_card>',
    'Drawn for this site so it is unlike the sites made before it. It outranks the design template where they differ; the person\'s own words outrank it.',
    `- The drawn mark (IdeaMark): ${MARKS[c.mark]}.${c.mark === 'none' ? ' Write no idea piece and use none.' : ''} The design language\'s first sentence says exactly this.`,
    c.ground ? `- The page\'s ground: ${GROUNDS[c.ground]}.` : '',
    c.mood ? `- Motion personality: ${c.mood}.` : '',
    c.lead ? `- The move this site leads with: ${c.lead} (in motion.signature, and where it shows the content best).` : '',
    c.reveal ? '- Sections may fade in as they scroll (reveal), sparingly.' : '- Sections do not fade in as they scroll: no reveal and no stagger. Things are simply there; motion lives in the lead move and in the pieces.',
    c.worlds ? `- The depth world is one of: ${c.worlds.join(' or ')}.${c.notKinds.length ? ` A landscape draws none of: ${c.notKinds.join(', ')}.` : ''}` : '',
    c.opening ? `- The home page opens with the kit's \`HomeOpening\` in layout="${c.opening}": ${OPENINGS[c.opening]}. Its first section's kit names HomeOpening (a section component named Opening must not clash with it: call yours something else); a film, depth or 3D opening goes in as its \`media\` (BackgroundVideo, a depth scene, a model), or stands as the section itself where the plan makes the opening that style's own moment.` : '',
    c.header ? `- The header is the kit's \`SiteHeader\` with form="${c.header}": ${HEADERS[c.header]}. The design's header direction styles it (className, linkClassName, the type); it does not change its form.` : '',
    c.form ? `- Every form is the kit's \`SiteForm\` with look="${c.form}": ${FORM_LOOKS[c.form]}. Beside or after it, never a band of "what happens after you send it" steps; one plain sentence is enough.` : '',
    c.footer ? `- The footer is the kit's \`SiteFooter\` with form="${c.footer}": ${FOOTERS[c.footer]}. The form is fixed; the design's footer direction gives only its mood (its tone, its type, what it makes most of), never another arrangement${c.footer === 'giant-type' ? '' : ', and no giant type in it'}.` : '',
    '</variety_card>',
  ].filter(Boolean).join('\n');
}

/**
 * A saved design's language with its first sentence no longer placing the mark: every saved design said "one recurring drawn mark,
 * IdeaMark, set at the head of every page" (75 of 75), so every site put it above its headline. Read-time, so the shared library is untouched.
 */
export function neutralMark(language: string): string {
  const [first, ...rest] = language.trim().split(/(?<=[.!?])\s/);
  if (!first || !/head of every page/i.test(first)) return language;
  return ['The site has one drawn mark, `IdeaMark`, drawn from the organisation\'s idea; where it appears is set for each site by its variety card, and it is never put above every heading by habit.', ...rest].join(' ');
}

/* ---------- checks ---------- */

/** What a look gets wrong against the card. */
export function cardLookProblems(c: VarietyCard, look: { palette: { light: { canvas: string } }; motion: { personality: string; signature: string[] }; language: string }): string[] {
  const out: string[] = [];
  if (c.ground) {
    const got = canvasTemperature(look.palette.light.canvas);
    if (got && !GROUND_CANVAS[c.ground].includes(got)) out.push(`the variety card gives this site ${GROUNDS[c.ground]}, but canvas ${look.palette.light.canvas} reads as ${got}: change the canvas (and ink to read on it)`);
  }
  if (c.mood && look.motion.personality !== c.mood) out.push(`the variety card gives motion.personality "${c.mood}", not "${look.motion.personality}"`);
  if (c.lead && !look.motion.signature.includes(c.lead)) out.push(`the variety card's lead move "${c.lead}" belongs in motion.signature`);
  if (!c.reveal && look.motion.signature.some((m) => m === 'reveal' || m === 'stagger')) out.push('the variety card says sections don\'t fade in: take reveal and stagger out of motion.signature');
  return out;
}

/** What a depth world gets wrong against the card. */
export function cardWorldProblems(c: VarietyCard, w: { world: string; landscape?: string }): string[] {
  if (!c.worlds) return [];
  const out: string[] = [];
  if (!c.worlds.includes(w.world)) out.push(`the variety card gives this site the world ${c.worlds.join(' or ')}, not ${w.world}`);
  if (w.landscape && c.notKinds.includes(w.landscape)) out.push(`the last sites drew ${w.landscape}: draw another kind (${LANDSCAPE_KINDS.filter((k) => !c.notKinds.includes(k)).join(', ')})`);
  return out;
}

/** File rules for the writers (checker.ts design patterns): where the mark may appear, and no fade-ins when the card says so. */
/** A file rule: `at` names the one file it applies to when that is only known later (the home page's first section, once planned). */
export type CardRule = { regex: string; why: string; files?: string; must?: boolean; at?: () => string | null };
/** The style pieces that may open a home page as that style's own moment, in place of `HomeOpening`. */
const STYLE_OPENINGS = ['Showreel', 'VideoBand', 'TitleKnockout', 'Landscape', 'DepthScene', 'SubjectTitle', 'ParallaxLayers', 'DepthDolly', 'ProductHero', 'Scene3D', 'SceneSection'];

export function cardFileRules(c: VarietyCard, firstSections: string[], homeFirst?: () => string | null): CardRule[] {
  const out: CardRule[] = [];
  if (c.header) out.push({ regex: String.raw`<SiteHeader\b[^]*?\bform=\{?["']${c.header}["']`, files: String.raw`^src/site/chrome/header\.tsx$`, must: true, why: `This site's header is the kit's SiteHeader with form="${c.header}" (${HEADERS[c.header]}): style it with className and linkClassName, keep the form.` });
  if (c.footer) {
    out.push({ regex: String.raw`<SiteFooter\b[^]*?\bform=\{?["']${c.footer}["']`, files: FOOTER_FILE, must: true, why: `This site's footer is the kit's SiteFooter with form="${c.footer}" (${FOOTERS[c.footer]}): style it with tone, className and linkClassName, keep the form.` });
    if (c.footer !== 'giant-type') out.push({ regex: GIANT_TYPE, files: FOOTER_FILE, why: `This site's footer is ${c.footer}: no giant type in it.` });
  }
  if (c.opening && homeFirst) out.push({ regex: String.raw`<HomeOpening\b[^]*?\blayout=\{?["']${c.opening}["']|<(?:${STYLE_OPENINGS.join('|')})\b`, at: homeFirst, must: true, why: `This home page opens with the kit's HomeOpening in layout="${c.opening}" (${OPENINGS[c.opening]}); a film, depth or 3D opening piece may stand in its place.` });
  const firsts = firstSections.map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  if (c.mark === 'none' || c.mark === 'logo') out.push({ regex: String.raw`<IdeaMark\b`, files: 'src/sections/', why: `This site's drawn mark ${c.mark === 'none' ? 'is not used' : 'lives only in the logo'}: no IdeaMark in sections.` });
  else if (c.mark !== 'over-heading' && c.mark !== 'opening-large' && firsts) out.push({ regex: String.raw`<IdeaMark\b`, files: `src/sections/(?:${firsts})\\.tsx`, why: `On this site the drawn mark doesn't open a page (${MARKS[c.mark]}): take IdeaMark out of this first section.` });
  if (c.form) out.push({ regex: String.raw`<SiteForm\b(?:(?!\blook=["']${c.form}["'])(?!/>)[^])*/>`, files: 'src/sections/', why: `This site's forms are the kit's SiteForm with look="${c.form}" (${FORM_LOOKS[c.form]}): add look="${c.form}".` });
  if (!c.reveal) out.push({ regex: String.raw`<(?:Reveal|Stagger|StaggerItem)\b`, files: 'src/sections/', why: 'This site\'s sections don\'t fade in as they scroll: no Reveal or Stagger. Let the content simply be there; use the site\'s lead move where motion helps.' });
  return out;
}

/**
 * The design family's rules under the card. A family bans giant type in its footer unless its own footer axis is giant-type (axes.ts
 * `rulesFrom`, families.ts); once the card names the footer's form that ban is the card's to give (`cardFileRules`), so a giant-type card
 * on a tidy family may set its name large, and a columns card on a giant family may not.
 */
export function familyRulesUnderCard<R extends { re: RegExp; files?: RegExp; must?: boolean }>(c: VarietyCard | null, rules: R[]): R[] {
  if (!c?.footer) return rules;
  return rules.filter((r) => !(!r.must && r.files?.test('src/site/chrome/footer.tsx') && !r.files.test('src/sections/home/opening.tsx') && r.re.test('text-display')));
}

/* ---------- self-check and simulation ---------- */

if (import.meta.main && process.argv.includes('--check')) {
  let bad = 0;
  const ok = (name: string, pass: boolean, detail = '') => { if (!pass) { bad++; console.log(`BAD ${name}${detail ? `: ${detail}` : ''}`); } };
  const rand = seeded('x');
  ok('never the last value', Array.from({ length: 50 }, () => drawAxis(['a', 'b', 'c'] as const, ['a'], { notLast: 1, cap: [9, 9] }, rand)).every((v) => v !== 'a'));
  ok('the cap holds', Array.from({ length: 50 }, () => drawAxis(['a', 'b'] as const, ['b', 'a', 'a'], { notLast: 0, cap: [2, 5] }, rand)).every((v) => v === 'b'));
  ok('a full pool still draws', ['a'].includes(drawAxis(['a'] as const, ['a', 'a'], { notLast: 1, cap: [1, 2] }, rand)));
  ok('over-heading at most once in ten', Array.from({ length: 30 }, () => drawAxis(['over-heading', 'none'] as const, [null, 'over-heading'] as ('over-heading' | 'none' | null)[], { notLast: 0, cap: [9, 9] }, rand)).every((v) => v === 'none'));
  const brief = { design: { fromPerson: false }, motion: { level: 'lively' }, experience: [], kit: {} } as unknown as SiteBrief;
  const past: VarietyCard[] = [];
  for (let i = 0; i < 30; i++) past.unshift(drawCard(`s${i}`, brief, ['reveal', 'stagger', 'split-text', 'image-reveal', 'parallax', 'marquee'], [...past], []));
  const tally = (k: keyof VarietyCard, n: number) => past.slice(0, n).reduce<Record<string, number>>((m, c) => { const v = String(c[k]); m[v] = (m[v] ?? 0) + 1; return m; }, {});
  ok('no mark more than twice in ten', Object.values(tally('mark', 10)).every((n) => n <= 2), JSON.stringify(tally('mark', 10)));
  ok('over-heading at most once in ten sites', (tally('mark', 10)['over-heading'] ?? 0) <= 1);
  ok('a light ground at most three times in eight', (tally('ground', 8).light ?? 0) <= 3, JSON.stringify(tally('ground', 8)));
  ok('no mood more than three in six', Object.values(tally('mood', 6)).every((n) => n <= 3), JSON.stringify(tally('mood', 6)));
  ok('fade-ins on at most half of eight', past.slice(0, 8).filter((c) => c.reveal).length <= 4, String(past.slice(0, 8).filter((c) => c.reveal).length));
  ok('a page colour the person named leaves the ground', drawCard('p', { ...brief, design: { fromPerson: true, direction: 'neon on pure black' } } as SiteBrief, ['reveal'], [], []).ground === null);
  ok('a look the person described without a page colour still gets a ground', drawCard('p', { ...brief, design: { fromPerson: true, direction: 'warm and friendly' } } as SiteBrief, ['reveal'], [], []).ground !== null);
  ok('a depth site keeps clear of the last worlds and kinds', (() => { const c = drawCard('d', { ...brief, experience: ['depth'] } as SiteBrief, ['reveal'], [], [{ world: 'landscape', landscape: 'hills' }, { world: 'diorama' }, { world: 'product' }]); return !!c.worlds && c.worlds.every((w) => !['landscape', 'diorama', 'product'].includes(w)) && c.notKinds.includes('hills'); })());
  const card = { ...past[0], ground: 'dark' as Ground, mood: 'calm' as Mood, lead: 'marquee', reveal: false };
  ok('a light canvas on a dark card is refused', cardLookProblems(card, { palette: { light: { canvas: '#f4f4f4' } }, motion: { personality: 'calm', signature: ['marquee'] }, language: '' }).some((p) => p.includes('reads as')));
  ok('a matching look passes', cardLookProblems(card, { palette: { light: { canvas: '#101418' } }, motion: { personality: 'calm', signature: ['marquee', 'parallax'] }, language: '' }).length === 0);
  ok('reveal on a still card is refused', cardLookProblems(card, { palette: { light: { canvas: '#101418' } }, motion: { personality: 'calm', signature: ['marquee', 'reveal'] }, language: '' }).length === 1);
  const rules = cardFileRules({ ...card, mark: 'closing' }, ['home/opening', 'about/intro']);
  const re = (r: { regex: string; files?: string }, file: string, code: string) => (!r.files || new RegExp(r.files).test(file)) && new RegExp(r.regex).test(code);
  ok('the mark is refused in a first section', rules.some((r) => re(r, 'src/sections/home/opening.tsx', '<IdeaMark />')));
  ok('the mark is fine further down', !rules.some((r) => r.regex.includes('IdeaMark') && re(r, 'src/sections/home/closing.tsx', '<IdeaMark />')));
  ok('Reveal is refused on a still card', rules.some((r) => re(r, 'src/sections/home/closing.tsx', '<Reveal>')));
  const two = cardFileRules({ ...card, mark: 'closing', opening: 'caption', header: 'rail' }, [], () => 'src/sections/home/opening.tsx');
  const must = (file: string, code: string) => two.filter((r) => r.must && (r.at ? r.at() === file : !r.files || new RegExp(r.files).test(file))).every((r) => new RegExp(r.regex).test(code));
  ok('the header must take its form', !must('src/site/chrome/header.tsx', '<SiteHeader form="bar" links={l} />') && must('src/site/chrome/header.tsx', '<SiteHeader form="rail" links={l} />'));
  ok('the opening must take its layout', !must('src/sections/home/opening.tsx', '<HomeOpening layout="statement" />') && must('src/sections/home/opening.tsx', '<HomeOpening\n  layout="caption"'));
  ok('a layout after JSX props still counts', must('src/sections/home/opening.tsx', '<HomeOpening aside={<SiteForm form="book" />} layout="caption" />') && must('src/sections/home/opening.tsx', "<HomeOpening layout={'caption'} />"));
  ok('the old name is not the piece', !must('src/sections/home/opening.tsx', '<Opening layout="caption" />'));
  ok('a film opening may stand in', must('src/sections/home/opening.tsx', '<VideoBand clip="video:hero" />'));
  ok('other sections are free', must('src/sections/home/menu.tsx', '<PriceTable />'));
  // the footer's form
  const foot = (footer: FooterForm) => cardFileRules({ ...card, mark: 'closing', footer }, []);
  const footOk = (footer: FooterForm, code: string) => foot(footer).filter((r) => r.files && new RegExp(r.files).test('src/site/chrome/footer.tsx')).every((r) => (r.must ? new RegExp(r.regex).test(code) : !new RegExp(r.regex).test(code)));
  ok('the footer must take its form', !footOk('panels', '<SiteFooter form="columns" />') && footOk('panels', '<SiteFooter tone="ink" form="panels" />') && footOk('one-line', "<SiteFooter\n  form={'one-line'}\n/>"));
  ok('a hand-made footer is not the piece', !footOk('columns', '<footer><Container>columns</Container></footer>'));
  ok('giant type only in a giant-type footer', !footOk('columns', '<SiteFooter form="columns" nameClassName="text-[14vw]" />') && footOk('giant-type', '<SiteFooter form="giant-type" nameClassName="text-[14vw] uppercase" />'));
  ok('the footer rules stay in the footer file', foot('panels').filter((r) => /SiteFooter|vw/.test(r.regex)).every((r) => !!r.files && !new RegExp(r.files).test('src/sections/home/closing.tsx') && !new RegExp(r.files).test('src/site/chrome/header.tsx')));
  ok('a card without a footer asks nothing of the footer file', !cardFileRules({ ...card, mark: 'closing', footer: undefined }, []).some((r) => r.files === FOOTER_FILE));
  const familyBan = [{ re: new RegExp(GIANT_TYPE), files: /chrome\/footer/, must: false }, { re: /text-center/, must: false }];
  ok('the family\'s footer ban gives way to the card', familyRulesUnderCard({ ...card, footer: 'giant-type' }, familyBan).length === 1 && familyRulesUnderCard({ ...card, footer: 'columns' }, familyBan).length === 1 && familyRulesUnderCard({ ...card, footer: undefined }, familyBan).length === 2 && familyRulesUnderCard(null, familyBan).length === 2);
  ok('every footer form is a value of the footer axis', Object.keys(FOOTERS).sort().join() === Object.keys(AXES.footer.values).sort().join());
  ok('the footer is told to the agents', cardText({ ...card, footer: 'panels' }).includes('SiteFooter` with form="panels"') && !cardText({ ...card, footer: undefined }).includes('SiteFooter'));
  ok('every drawn card has a footer form', past.every((c) => !!c.footer && c.footer in FOOTERS));
  ok('no footer form more than twice in nine', past.every((c, i) => past.slice(i, i + 9).filter((o) => o.footer === c.footer).length <= 2));
  ok('no footer form within three sites of itself', past.every((c, i) => !past.slice(i + 1, i + 4).some((o) => o.footer === c.footer)));
  ok('all five footer forms come up', new Set(past.map((c) => c.footer)).size === 5);
  ok('a design that centres nothing gets no centred footer', Array.from({ length: 12 }, (_, i) => drawCard(`fl${i}`, brief, ['reveal'], [], [], 'full-bleed', 'flush-left').footer).every((f) => f !== 'colophon'));
  ok('a long name is not set giant', Array.from({ length: 12 }, (_, i) => drawCard(`ln${i}`, { ...brief, site: { name: 'The Worshipful Company of Example Makers' } } as SiteBrief, ['reveal'], [], []).footer).every((f) => f !== 'giant-type'));
  const v2was = process.env.STUDIO_VARIETY2;
  process.env.STUDIO_VARIETY2 = 'off';
  ok('with variety 2 off the card has no footer', drawCard('off', brief, ['reveal'], [], []).footer === undefined);
  if (v2was === undefined) delete process.env.STUDIO_VARIETY2; else process.env.STUDIO_VARIETY2 = v2was;
  const many: VarietyCard[] = [];
  const b2 = { ...brief, pages: [1, 2, 3, 4, 5].map((i) => ({ key: `p${i}` })), contact: { forms: [{}] } } as unknown as SiteBrief;
  for (let i = 0; i < 20; i++) many.unshift(drawCard(`o${i}`, b2, ['reveal', 'marquee'], [...many], []));
  const t10 = (k: 'opening' | 'header') => many.slice(0, 10).reduce<Record<string, number>>((m, x) => { m[String(x[k])] = (m[String(x[k])] ?? 0) + 1; return m; }, {});
  const t8 = many.slice(0, 8).reduce<Record<string, number>>((m, x) => { m[String(x.opening)] = (m[String(x.opening)] ?? 0) + 1; return m; }, {});
  ok('no opening twice in eight', Object.values(t8).every((n) => n <= 1), JSON.stringify(t8));
  const h8 = many.slice(0, 8).reduce<Record<string, number>>((m, x) => { m[String(x.header)] = (m[String(x.header)] ?? 0) + 1; return m; }, {});
  ok('a rail, a bottom bar or an overlay at most once in eight', ['rail', 'bottom', 'overlay'].every((h) => (h8[h] ?? 0) <= 1), JSON.stringify(h8));
  ok('no header form more than three times in ten', Object.values(t10('header')).every((n) => n <= 3), JSON.stringify(t10('header')));
  ok('a drawn design gets no pictured opening', Array.from({ length: 10 }, (_, i) => drawCard(`d${i}`, b2, ['reveal'], [], [], 'drawn-only').opening).every((o) => !PICTURED.includes(o!)));
  ok('the mark sentence is neutralised', !/head of every page/.test(neutralMark('The site has one recurring drawn mark, IdeaMark, set at the head of every page. Pictures are full.')) && neutralMark('A. B.') === 'A. B.');
  console.log(bad ? `${bad} failed` : 'all passed');
  process.exit(bad ? 1 : 0);
}

if (import.meta.main && process.argv.includes('--simulate')) {
  const n = Number(process.argv.find((a) => a.startsWith('--n='))?.slice(4) ?? 40);
  const root = path.join(process.cwd(), 'site-specs');
  const briefs = (existsSync(root) ? readdirSync(root) : []).flatMap((s) => { try { return [{ s, b: JSON.parse(readFileSync(path.join(root, s, 'brief.json'), 'utf8')) as SiteBrief }]; } catch { return []; } }).slice(0, n);
  const past: VarietyCard[] = [];
  for (const { s, b } of briefs) past.unshift(drawCard(s, { ...b, motion: b.motion ?? { level: 'lively' }, design: b.design ?? { fromPerson: false } } as SiteBrief, ['reveal', 'stagger', 'split-text', 'image-reveal', 'parallax', 'marquee', 'count-up', 'scroll-progress'], [...past]));
  const tally = (k: keyof VarietyCard) => Object.entries(past.reduce<Record<string, number>>((m, c) => { const v = String(c[k]); m[v] = (m[v] ?? 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).map(([v, c]) => `${v} ${c}`).join(', ');
  console.log(`${past.length} briefs`);
  for (const k of ['mark', 'ground', 'mood', 'lead', 'reveal', 'header', 'footer'] as const) console.log(`${k}: ${tally(k)}`);
  // the footer's rules over the whole run, oldest first: never within three sites of itself, at most twice in any nine (a site whose
  // design or name rules a form out draws from fewer, and may have to repeat)
  const feet = [...past].reverse().map((c) => c.footer);
  const near = feet.filter((f, i) => f && feet.slice(Math.max(0, i - 3), i).includes(f)).length;
  const crowded = feet.filter((f, i) => f && feet.slice(Math.max(0, i - 8), i + 1).filter((x) => x === f).length > 2).length;
  console.log(`footer rules: ${near} repeats within three sites, ${crowded} over two in nine`);
  console.log(`depth worlds: ${past.flatMap((c) => c.worlds ?? []).join(', ') || 'none'}`);
}

if (import.meta.main && process.argv.some((a) => a.startsWith('--replay'))) {
  const list = (name: string) => (process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const slugs = list('replay');
  if (!slugs.length) { console.error('usage: --replay=slug1,slug2,… [--without=slugA,slugB]'); process.exit(1); }
  const { MOTION_EFFECTS } = await import('studio-shared');
  const left = new Set([...slugs, ...list('without')]);
  // 'x' is no site's name: the record as any new site would see it
  const history = recentCards('x', 40).filter((c) => !left.has(c.slug));
  const drawn: VarietyCard[] = [];
  const show = (v: unknown) => (v === null || v === undefined ? '-' : Array.isArray(v) ? v.join('+') || '-' : String(v));
  const fields = (c: VarietyCard) => Object.entries(c).filter(([k]) => !['v', 'slug', 'at'].includes(k));
  console.log(`${history.length} cards of history, ${slugs.length} to draw`);
  for (const slug of slugs) {
    let brief: SiteBrief;
    try { brief = JSON.parse(readFileSync(path.join(process.cwd(), 'site-specs', slug, 'brief.json'), 'utf8')) as SiteBrief; } catch { console.log(`${slug}: no brief.json in site-specs/${slug}, skipped`); continue; }
    const card = drawCard(slug, { ...brief, motion: brief.motion ?? { level: 'lively' }, design: brief.design ?? { fromPerson: false } } as SiteBrief, [...MOTION_EFFECTS], [...drawn, ...history]);
    drawn.unshift(card);
    console.log(`${slug}: ${fields(card).map(([k, v]) => `${k}=${show(v)}`).join(' ')}`);
  }
  const keys = [...new Set(drawn.flatMap((c) => fields(c).map(([k]) => k)))];
  console.log(`distinct over ${drawn.length}: ${keys.map((k) => `${k} ${new Set(drawn.map((c) => show((c as Record<string, unknown>)[k]))).size}`).join(', ')}`);
}
