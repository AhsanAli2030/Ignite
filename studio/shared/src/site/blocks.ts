/**
 * The ready-made sections a Plan can choose instead of asking a writer: what each is for, which section kinds it suits, its
 * variants and which of a design family's ways of showing lists each fits, what words it takes. The Plan's composers read
 * this as their catalog, the builder validates a choice against it, and the Plan page names a block with it. The sections
 * themselves are in studio/sitekit/src/kit/blocks, and nothing joins this list until `bun run kit:fit` passes.
 */
import { z } from 'zod';

export const LIST_STYLES = ['cards', 'spaced-rows', 'tiles', 'tables', 'timeline', 'big-type'] as const;
export type ListStyle = (typeof LIST_STYLES)[number];

const ANY = LIST_STYLES;

export const planBlockSchema = z.object({
  el: z.string().min(1),
  variant: z.string().optional(),
  /** Where the heading goes; left out, the design family decides. */
  head: z.enum(['top', 'side', 'center']).optional(),
  size: z.enum(['lede', 'title', 'display']).optional(),
  pad: z.enum(['sm', 'md', 'lg']).optional(),
  width: z.enum(['narrow', 'default', 'wide']).optional(),
  /** A band of its tone, or a rounded panel on the page; left out, the design family decides. */
  frame: z.enum(['band', 'panel']).optional(),
  columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
  /** The item or column to draw attention to. */
  highlight: z.number().int().min(0).optional(),
  /** Which chart, on a ChartBlock. */
  chart: z.string().optional(),
  /** A table column drawn with a small bar under each figure. */
  meter: z.number().int().min(0).optional(),
  /** A few token classes that carry the design language into its parts. */
  classes: z.object({ outer: z.string(), inner: z.string(), heading: z.string(), eyebrow: z.string(), body: z.string(), item: z.string(), title: z.string(), text: z.string(), figure: z.string() }).partial().optional(),
  /** One of the site's signature pieces in place of the plain heading or small label: its file, export, and the prop that takes the words. */
  pieces: z.object({ heading: z.object({ file: z.string(), name: z.string(), text: z.string() }), eyebrow: z.object({ file: z.string(), name: z.string(), text: z.string() }) }).partial().optional(),
}).strict();
export type PlanBlock = z.infer<typeof planBlockSchema>;

type Variant = { says: string; lists: readonly ListStyle[] };
/** What a section's copy has to hold for this block, and where its pictures go. */
type Words = {
  /** Copy keys it places on the page. A section with any other key needs a writer, so no words are ever dropped. */
  uses: string[];
  /** Keys an item in copy.items may have; null when items may be keyed by the table's columns. */
  itemKeys: string[] | null;
  /** copy.items must exist, with at least this many. */
  items?: number;
  need?: string[];
  /** 'items': one picture per item, or none. 'gallery': the pictures are the point. 'one': at most one. 'none': no pictures. */
  media: 'items' | 'gallery' | 'one' | 'none';
};
export type BlockDef = { label: string; says: string; kinds: string[]; variants: Record<string, Variant>; words: Words };

const HEAD = ['eyebrow', 'body', 'cta', 'ctaPage', 'conclusion', 'alts', 'columns'];

export const BLOCKS: Record<string, BlockDef> = {
  FeatureList: {
    label: 'Feature list', says: 'What is offered, the reasons to choose it, the things on a list.', kinds: ['features', 'services', 'events', 'news', 'custom'],
    variants: {
      columns: { says: 'plain columns of a title and words', lists: ['cards', 'spaced-rows', 'tiles', 'big-type', 'timeline'] },
      numbered: { says: 'columns led by huge numbers: for real steps', lists: ['spaced-rows', 'big-type', 'timeline', 'cards'] },
      rows: { says: 'one row each, title beside the words', lists: ['spaced-rows', 'tables'] },
      cards: { says: 'separate cards on the surface colour', lists: ['cards'] },
      tiles: { says: 'solid tiles of unequal widths, the first in the accent', lists: ['tiles'] },
      big: { says: 'one at a time, each title in display type', lists: ['big-type'] },
      line: { says: 'hanging from one vertical line', lists: ['timeline'] },
      stack: { says: 'cards pinning over each other on scrolling: only with the stack-cards move, for 3 to 6 real steps', lists: ['cards', 'tiles', 'big-type'] },
    },
    words: { uses: [...HEAD, 'items'], itemKeys: ['title', 'text', 'price'], items: 2, media: 'items' },
  },
  StatsBand: {
    label: 'Figures', says: 'Figures at a glance, or plain facts such as hours and a phone number.', kinds: ['stats', 'custom'],
    variants: {
      figures: { says: 'large figures in a row, each with its label: only when every title is a figure', lists: ANY },
      tiles: { says: 'each figure on its own tile', lists: ['tiles', 'cards'] },
      big: { says: 'one figure at a time in display type', lists: ['big-type', 'spaced-rows'] },
      facts: { says: 'a name and its value: for hours, addresses and other words', lists: ANY },
    },
    words: { uses: [...HEAD, 'items'], itemKeys: ['title', 'text'], items: 2, media: 'none' },
  },
  FaqList: {
    label: 'Questions', says: 'Questions and answers.', kinds: ['faq'],
    variants: {
      accordion: { says: 'rows that open, split by thin lines', lists: ['spaced-rows', 'tables'] },
      pairs: { says: 'always open: the question beside its answer', lists: ANY },
      cards: { says: 'a card for each', lists: ['cards', 'tiles'] },
    },
    words: { uses: [...HEAD, 'items'], itemKeys: ['title', 'text'], items: 2, media: 'none' },
  },
  CtaBand: {
    label: 'Call to action', says: 'A page asking for something, in a heading and one button.', kinds: ['cta'],
    variants: {
      stack: { says: 'heading, words and button, one above the other', lists: ANY },
      split: { says: 'heading on one side, words and button on the other', lists: ANY },
      big: { says: 'the heading in display type, then the button', lists: ANY },
      line: { says: 'one quiet line and a link: a page signing off', lists: ANY },
      picture: { says: 'words beside its one picture', lists: ANY },
    },
    words: { uses: ['eyebrow', 'body', 'cta', 'ctaPage', 'alts'], itemKeys: [], need: ['cta'], media: 'one' },
  },
  ContactBlock: {
    label: 'Contact form', says: 'A form, ready to use, with the phone, email and address beside it.', kinds: ['contact'],
    variants: {
      split: { says: 'words and contact details beside the form', lists: ANY },
      stack: { says: 'words above the form, in a narrower column', lists: ANY },
    },
    words: { uses: ['eyebrow', 'body', 'form', 'cta', 'ctaPage'], itemKeys: [], need: ['form'], media: 'none' },
  },
  MapBlock: {
    label: 'Map', says: 'Where to find the place: a map, the address and any hours.', kinds: ['map'],
    variants: {
      split: { says: 'address and hours beside the map', lists: ANY },
      full: { says: 'a wide map, then the address', lists: ANY },
    },
    words: { uses: [...HEAD, 'address', 'items'], itemKeys: ['title', 'text'], need: ['address'], media: 'none' },
  },
  Timeline: {
    label: 'Timeline', says: 'A real sequence: a history, a job from start to finish.', kinds: ['timeline', 'custom'],
    variants: {
      line: { says: 'hanging from one vertical line', lists: ['timeline', 'spaced-rows'] },
      steps: { says: 'side by side, joined by a line', lists: ANY },
      rows: { says: 'one row each, title beside the words', lists: ['spaced-rows', 'tables'] },
      sticky: { says: 'a pinned number or picture beside passing steps: only with the sticky-steps move', lists: ANY },
    },
    words: { uses: [...HEAD, 'items'], itemKeys: ['title', 'text'], items: 2, media: 'items' },
  },
  PriceTable: {
    label: 'Prices', says: 'What things cost.', kinds: ['pricing', 'services'],
    variants: {
      table: { says: 'a real table: name, details, price', lists: ['tables', 'spaced-rows'] },
      cards: { says: 'a card for each, the price large', lists: ['cards', 'tiles'] },
      rows: { says: 'one row each, price at the end', lists: ['spaced-rows', 'tables'] },
    },
    words: { uses: [...HEAD, 'items'], itemKeys: ['title', 'text', 'price'], items: 2, media: 'none' },
  },
  CompareTable: {
    label: 'Compare table', says: 'One thing against another, feature by feature, with ticks.', kinds: ['pricing', 'features', 'services', 'custom'],
    variants: { table: { says: 'things compared as columns, features as rows; "yes" and "no" draw a tick and a dash', lists: ['tables', 'spaced-rows', 'cards'] } },
    words: { uses: [...HEAD, 'items'], itemKeys: null, items: 2, need: ['columns'], media: 'none' },
  },
  DataTable: {
    label: 'Table', says: 'Facts that are honestly rows and columns: a stock list, a schedule.', kinds: ['features', 'services', 'events', 'news', 'custom', 'stats'],
    variants: { table: { says: 'a real table, stacked rows on a phone, rows arriving one after another', lists: ['tables', 'spaced-rows', 'cards', 'timeline'] } },
    words: { uses: [...HEAD, 'items'], itemKeys: null, items: 2, need: ['columns'], media: 'none' },
  },
  GalleryGrid: {
    label: 'Gallery', says: 'Pictures: of the work, the place, the things for sale.', kinds: ['gallery'],
    variants: {
      cards: { says: 'pictures with a title and words under each', lists: ANY },
      lightbox: { says: 'a grid that opens full screen', lists: ANY },
      mosaic: { says: 'pictures at unequal sizes, close together', lists: ['tiles', 'cards', 'big-type'] },
      carousel: { says: 'a strip to swipe through', lists: ANY },
    },
    words: { uses: [...HEAD, 'items'], itemKeys: ['title', 'text', 'price'], need: ['alts'], media: 'gallery' },
  },
  LogoWall: {
    label: 'Names', says: 'Real names of people who work with this organisation, in type.', kinds: ['logos'],
    variants: {
      row: { says: 'names in a row', lists: ANY },
      marquee: { says: 'names running past: only with the marquee move', lists: ANY },
    },
    words: { uses: [...HEAD, 'items'], itemKeys: ['title'], items: 2, media: 'none' },
  },
  TeamGrid: {
    label: 'People', says: 'The people, with a picture of each if there are any.', kinds: ['team'],
    variants: {
      cards: { says: 'a column for each person', lists: ANY },
      list: { says: 'names and roles close together', lists: ANY },
    },
    words: { uses: [...HEAD, 'items'], itemKeys: ['title', 'text'], items: 1, media: 'items' },
  },
  Testimonials: {
    label: 'Quotes', says: 'What people say: items hold the quote as title and who said it as text.', kinds: ['testimonials'],
    variants: {
      big: { says: 'one large quote at a time', lists: ['big-type', 'spaced-rows'] },
      columns: { says: 'quotes side by side', lists: ANY },
      cards: { says: 'a card for each quote', lists: ['cards', 'tiles'] },
    },
    words: { uses: [...HEAD, 'items'], itemKeys: ['title', 'text'], items: 1, media: 'none' },
  },
  ChartBlock: {
    label: 'Chart', says: 'A chart drawn from the section\'s copy.data: real figures only, or marked as a sample.', kinds: ['stats', 'custom', 'features'],
    variants: { chart: { says: 'heading and words, with one chart', lists: ANY } },
    words: { uses: [...HEAD, 'data'], itemKeys: [], need: ['data'], media: 'none' },
  },
};

export const blockLabel = (el: string) => BLOCKS[el]?.label ?? el;

/** A variant this block has, for this site's way of showing lists. */
export const variantsFor = (el: string, lists: ListStyle) => Object.entries(BLOCKS[el]?.variants ?? {}).filter(([, v]) => v.lists.includes(lists));

/** The catalog as a composer reads it: only what suits this site. */
export function blockCatalogText(lists: ListStyle): string {
  return Object.entries(BLOCKS).map(([el, b]) => {
    const vs = variantsFor(el, lists);
    if (!vs.length) return '';
    return `- \`${el}\` (for ${b.kinds.join(', ')}). ${b.says} Variants: ${vs.map(([name, v]) => `\`${name}\`: ${v.says}`).join('; ')}.`;
  }).filter(Boolean).join('\n');
}

type SectionWords = { kind: string; copy: Record<string, unknown>; media: string[]; heading: string; motion: string[] };

/** What stops this section being this block, in sentences a composer can act on. None of them can be repaired by the block. */
export function blockProblems(block: PlanBlock, s: SectionWords, lists: ListStyle): string[] {
  const def = BLOCKS[block.el];
  if (!def) return [`there is no block "${block.el}" (${Object.keys(BLOCKS).join(', ')})`];
  const out: string[] = [];
  if (!def.kinds.includes(s.kind)) out.push(`${block.el} is for ${def.kinds.join(', ')}, and this section is ${s.kind}`);
  const variant = block.variant ?? Object.keys(def.variants)[0];
  const v = def.variants[variant];
  if (!v) out.push(`${block.el} has no variant "${variant}" (${Object.keys(def.variants).join(', ')})`);
  else if (!v.lists.includes(lists)) out.push(`this design family shows lists as ${lists}, and ${block.el}'s "${variant}" doesn't: use ${variantsFor(block.el, lists).map(([n]) => n).join(', ') || 'a written section'}`);
  if (variant === 'sticky' && !s.motion.includes('sticky-steps')) out.push('"sticky" needs the sticky-steps move in the section\'s motion');
  if (variant === 'marquee' && !s.motion.includes('marquee')) out.push('"marquee" needs the marquee move in the section\'s motion');
  if (block.el === 'FeatureList' && variant === 'stack' && !s.motion.includes('stack-cards')) out.push('"stack" needs the stack-cards move in the section\'s motion');
  const w = def.words;
  // no words are ever dropped: a section holding anything this block has no place for needs a writer
  const extra = Object.keys(s.copy).filter((k) => !w.uses.includes(k));
  if (extra.length) out.push(`${block.el} has no place for its ${extra.join(', ')}: this section needs a composition`);
  for (const k of w.need ?? []) if (!s.copy[k]) out.push(`${block.el} needs copy.${k}, which this section doesn't have`);
  const items = Array.isArray(s.copy.items) ? s.copy.items : null;
  if (w.items && (!items || items.length < w.items)) out.push(`${block.el} needs at least ${w.items} items in copy.items`);
  if (items && w.itemKeys) {
    const keys = new Set(items.flatMap((i) => (typeof i === 'string' ? [] : Object.keys(i as object))));
    const odd = [...keys].filter((k) => !w.itemKeys!.includes(k));
    if (odd.length) out.push(`${block.el} has no place for its items' ${odd.join(', ')}: this section needs a composition`);
    if (items.some((i) => typeof i === 'string') && !w.itemKeys.includes('title')) out.push(`${block.el}'s items have a title and words, not plain strings`);
  }
  if (block.el === 'PriceTable' && items?.some((i) => typeof i === 'string' || !(i as Record<string, string>).price)) out.push('PriceTable needs a price on every item');
  if (s.media.length) {
    if (w.media === 'none') out.push(`${block.el} has no place for pictures, and this section has ${s.media.length}: it needs a composition`);
    if (w.media === 'one' && (s.media.length > 1 || variant !== 'picture')) out.push(`only CtaBand's "picture" shows a picture, and only one: this section has ${s.media.length}`);
    if (w.media === 'items' && s.media.length !== (items?.length ?? 0)) out.push(`${block.el} shows one picture per item, and this section has ${s.media.length} pictures for ${items?.length ?? 0} items: it needs a composition`);
    if (w.media === 'items' && block.el === 'Timeline' && variant !== 'sticky') out.push('only Timeline\'s "sticky" shows pictures');
  } else if (w.media === 'gallery') out.push(`${block.el} needs pictures, and this section has none`);
  if (block.el === 'CtaBand' && variant === 'picture' && !s.media.length) out.push('"picture" needs a picture, and this section has none');
  if (!s.heading.trim() && block.el !== 'LogoWall') out.push(`${block.el} needs a heading`);
  // a background behind words must be the one they stand on: any other can be the colour of the words themselves (bg-accent on an accent band)
  for (const [slot, classes] of Object.entries(block.classes ?? {})) {
    const bad = /\bbg-(?!canvas\b|surface\b|transparent\b|none\b|rule\b)\S+/.exec(classes ?? '');
    if (bad && slot !== 'outer' && slot !== 'inner') out.push(`classes.${slot} "${bad[0]}": a background behind words can only be bg-canvas or bg-surface (to knock a line out behind them, bg-canvas)`);
  }
  return out;
}
