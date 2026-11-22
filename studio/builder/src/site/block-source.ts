/**
 * A block in a Plan, as the file it becomes: an ordinary section under src/sections/, written the moment the site is set up, with
 * no writer. Every word comes from the section by reference, so a block costs almost nothing and can't change what the plan
 * says. It stays a normal file: the Preview's change agent can edit it like any other.
 */
import { BLOCKS, type PlanBlock, type PlanPage, type PlanSection, type SiteLook, type SitePlan } from 'studio-shared';
import { blockClasses, type BlockHead } from '../../../sitekit/src/kit/blocks/styles.ts';
import type { Fingerprint } from './axes.ts';
import { componentName } from './generate.ts';

/** Marks a section file as drawn by a block. */
export const BLOCK_MARK = '@studio-block';

/** How a design family draws these by default: what follows from its structure, so a composer needn't say. */
export function familyDefaults(f: Fingerprint): { head: BlockHead; frame: 'band' | 'panel'; lines: boolean; labels: Fingerprint['labels'] } {
  return {
    head: f.align === 'centred' ? 'center' : f.align === 'split-screen' ? 'side' : 'top',
    frame: f.build === 'inset-panels' || f.build === 'tiled-wall' ? 'panel' : 'band',
    lines: f.lists === 'spaced-rows' || f.lists === 'tables',
    labels: f.labels,
  };
}

type Item = Record<string, string>;
const itemsOf = (s: PlanSection): Item[] => (Array.isArray(s.copy.items) ? s.copy.items.map((i) => (typeof i === 'string' ? { title: i } : i)) : []);
const word = (s: PlanSection, k: string) => (typeof s.copy[k] === 'string' ? (s.copy[k] as string) : undefined);
const wordsOf = (s: PlanSection, k: string) => (Array.isArray(s.copy[k]) ? (s.copy[k] as unknown[]).map((v) => (typeof v === 'string' ? v : String(Object.values(v as object)[0] ?? ''))) : []);
const pictureOf = (s: PlanSection, i: number) => (s.media[i] ? { src: s.media[i], alt: wordsOf(s, 'alts')[i] ?? '' } : undefined);
const hrefOf = (plan: SitePlan, s: PlanSection) => (word(s, 'ctaPage') ? plan.pages.find((p) => p.key === word(s, 'ctaPage'))?.path ?? '/' : '/');

/** A row of a table, from an item keyed by its column names or simply written in order. */
function cellsOf(item: Item, columns: string[]): string[] {
  const values = Object.values(item);
  return columns.map((c, i) => item[c] ?? item[c.toLowerCase()] ?? values[i] ?? '');
}

/** What the block takes besides its frame: each block's own props, from the section's words. */
function ownProps(b: PlanBlock, s: PlanSection, variant: string): Record<string, unknown> {
  const items = itemsOf(s);
  const columns = wordsOf(s, 'columns');
  switch (b.el) {
    case 'FeatureList':
    case 'TeamGrid':
      return { items: items.map((it, i) => ({ ...it, ...(pictureOf(s, i) ? { photo: pictureOf(s, i) } : {}) })), ...(b.columns ? { columns: b.columns } : {}) };
    case 'StatsBand':
    case 'Testimonials':
      return { items, ...(b.columns ? { columns: b.columns } : {}) };
    case 'FaqList':
      return { items: items.map((it) => ({ title: it.title, text: it.text ?? '' })) };
    case 'LogoWall':
      return { items: items.map((it) => it.title) };
    case 'CtaBand':
      return pictureOf(s, 0) ? { photo: pictureOf(s, 0) } : {};
    case 'ContactBlock':
      return { form: word(s, 'form') };
    case 'MapBlock':
      return { address: word(s, 'address'), items };
    case 'Timeline':
      return { items: items.map((it, i) => ({ ...it, ...(s.media[i] ? { media: s.media[i] } : {}) })) };
    case 'PriceTable':
      return { items, ...(columns.length ? { columns } : {}), ...(b.highlight !== undefined ? { highlight: b.highlight } : {}) };
    case 'CompareTable':
      return { corner: columns[0] ?? '', columns: columns.slice(1), rows: items.map((it) => cellsOf(it, columns)), ...(b.highlight !== undefined ? { highlight: b.highlight } : {}) };
    case 'DataTable':
      return { columns, rows: items.map((it) => cellsOf(it, columns)), ...(b.meter !== undefined ? { meter: b.meter } : {}) };
    case 'GalleryGrid':
      return { photos: s.media.map((src, i) => ({ src, alt: wordsOf(s, 'alts')[i] ?? '', ...(items[i] ?? {}) })), ...(b.columns ? { columns: b.columns } : {}) };
    case 'ChartBlock':
      return { chart: b.chart, rows: s.copy.data, id: s.id };
    default:
      void variant;
      return {};
  }
}

const attr = (k: string, v: unknown) => (typeof v === 'string' ? `${k}=${JSON.stringify(v)}` : `${k}={${JSON.stringify(v)}}`);

/** The props a block is drawn with, on this site. `first`: the first section of its page, whose heading is the page's h1. */
export function blockProps(b: PlanBlock, s: PlanSection, plan: SitePlan, look: SiteLook | null, f: Fingerprint, first: boolean): Record<string, unknown> {
  const d = familyDefaults(f);
  const variant = b.variant ?? Object.keys(BLOCKS[b.el]?.variants ?? {})[0];
  const v = look?.voice;
  const classes = { heading: v?.heading || 'font-semibold', title: v?.title || 'font-semibold', ...(v?.figure ? { figure: v.figure } : {}), ...(b.classes ?? {}) };
  return Object.fromEntries(Object.entries({
    ...(variant && Object.keys(BLOCKS[b.el]?.variants ?? {}).length > 1 ? { variant } : {}),
    tone: s.tone,
    as: first ? 'h1' : 'h2',
    head: b.head ?? d.head,
    frame: b.frame ?? d.frame,
    lines: d.lines,
    labels: d.labels,
    ...(b.size ? { size: b.size } : {}),
    ...(b.pad ? { pad: b.pad } : {}),
    ...(b.width ? { width: b.width } : {}),
    eyebrow: word(s, 'eyebrow'),
    heading: s.heading || undefined,
    body: word(s, 'body'),
    note: word(s, 'conclusion'),
    cta: word(s, 'cta') ? { label: word(s, 'cta'), href: hrefOf(plan, s) } : undefined,
    motion: s.motion,
    classes,
    ...ownProps(b, s, variant),
  }).filter(([, val]) => val !== undefined));
}

export function blockSectionSource(b: PlanBlock, s: PlanSection, plan: SitePlan, look: SiteLook | null, f: Fingerprint, first: boolean): string {
  const props = blockProps(b, s, plan, look, f, first);
  const lines = [
    ...Object.entries(props).map(([k, v]) => `      ${attr(k, v)}`),
    // the site's own heading or small label, drawn by its signature piece with the plan's words
    ...(b.pieces?.heading ? [`      headingNode={<${b.pieces.heading.name} ${attr(b.pieces.heading.text, s.heading)} />}`] : []),
    ...(b.pieces?.eyebrow && word(s, 'eyebrow') ? [`      eyebrowNode={<${b.pieces.eyebrow.name} ${attr(b.pieces.eyebrow.text, word(s, 'eyebrow'))} />}`] : []),
  ].join('\n');
  const imports = [...new Set(Object.values(b.pieces ?? {}).map((x) => `import { ${x!.name} } from '@/components/${x!.file}';`))].join('\n');
  // what it draws is written out, so the site's design rules read this file as they read one a writer wrote
  return `// ${BLOCK_MARK} ${b.el}: drawn from the plan's words with no writer. A normal section: edit it like any other.\nimport { ${b.el} } from '@/kit';\n${imports ? `${imports}\n` : ''}\nexport const drawn = ${JSON.stringify(blockDrawn(b, s, look, f))};\n\nexport function ${componentName(s.id)}() {\n  return (\n    <${b.el}\n${lines}\n    />\n  );\n}\n`;
}

/** Everything this block will draw on the page, as a string a design family's rules can be read against. */
export function blockDrawn(b: PlanBlock, s: PlanSection, look: SiteLook | null, f: Fingerprint): string {
  const d = familyDefaults(f);
  const variant = b.variant ?? Object.keys(BLOCKS[b.el]?.variants ?? {})[0] ?? '';
  const v = look?.voice;
  const head = b.head ?? d.head;
  return blockClasses(b.el, variant, { head, frame: b.frame ?? d.frame, size: b.size, lines: d.lines, labels: d.labels, center: head === 'center', extra: [v?.heading, v?.title, v?.figure, ...Object.values(b.classes ?? {})].filter(Boolean).join(' ') });
}

/** A section's block, in words, for the writer who takes over if it doesn't fit. */
export function blockAsComposition(b: PlanBlock, s: PlanSection): string {
  const def = BLOCKS[b.el];
  const variant = b.variant ?? Object.keys(def?.variants ?? {})[0] ?? '';
  return `Laid out like this: ${def?.label ?? b.el}, ${def?.variants[variant]?.says ?? variant}${b.head ? `, heading ${b.head}` : ''}${b.chart ? `, a ${b.chart} chart from copy.data using <Chart type="${b.chart}" rows={...} />` : ''}. Keep to the design language. Tone ${s.tone}.`;
}

/** What a chart states as fact: each figure has to come from the brief, or the section has to say it is a sample. */
export function chartFactProblems(s: PlanSection, briefText: string): string[] {
  if (!Array.isArray(s.copy.data) || s.samples.includes('data')) return [];
  const digits = (v: string) => v.replace(/[^\d.]/g, '').replace(/\.$/, '');
  const known = briefText.replace(/,(?=\d{3})/g, '');
  const invented = (s.copy.data as Item[]).flatMap((r) => Object.entries(r).filter(([k, v]) => k !== 'label' && k !== 'from' && k !== 'to' && k !== 'group' && k !== 'when' && /\d/.test(v)).map(([, v]) => v)).filter((v) => !known.includes(digits(v)));
  return invented.length ? [`"${s.id}": ${[...new Set(invented)].slice(0, 4).join(', ')} isn't in the brief. A chart states numbers as true: use the brief's figures, or list "data" in samples`] : [];
}

/** Blocks on this page, with their sections. */
export const blocksOf = (p: PlanPage) => p.sections.filter((s) => s.block);

/* ---------- the catalog against the kit: bun studio/builder/src/site/block-source.ts --check ---------- */

if (import.meta.main && process.argv.includes('--check')) {
  const { execFileSync } = await import('node:child_process');
  const { mkdirSync, rmSync, writeFileSync } = await import('node:fs');
  const path = await import('node:path');
  const { blockProblems, planSectionSchema, sitePlanSchema } = await import('studio-shared');
  const { CHART_ADAPTERS, chartProblem } = await import('../../../sitekit/src/kit/charts/adapters.ts');
  const { KNOWN } = await import('./axes.ts');
  const { KIT_DIR } = await import('./common.ts');

  const list = [{ title: 'One', text: 'The first thing', price: '£10' }, { title: 'Two', text: 'The second thing', price: '£20' }, { title: 'Three', text: 'The third', price: '£30' }];
  const media = ['unsplash:1495474472287-4d71bcdd2085', 'unsplash:1509042239860-f550ce710b93', 'unsplash:1447933601403-0c6688de566e'];
  const alts = ['A picture', 'Another', 'A third'];
  const base = { id: 'sample', intent: '', heading: 'A heading', media: [], motion: ['reveal', 'stagger'], samples: [], composition: '', tone: 'canvas' };
  const WORDS: Record<string, Record<string, unknown>> = {
    FeatureList: { kind: 'features', copy: { body: 'Words.', items: list } },
    StatsBand: { kind: 'stats', copy: { items: list.map(({ title, text }) => ({ title, text })) } },
    FaqList: { kind: 'faq', copy: { items: list.map(({ title, text }) => ({ title, text })) } },
    CtaBand: { kind: 'cta', copy: { body: 'Words.', cta: 'Go', ctaPage: 'home' } },
    ContactBlock: { kind: 'contact', copy: { body: 'Words.', form: 'cupping' } },
    MapBlock: { kind: 'map', copy: { address: '12 Market Road, Lahore', items: list.map(({ title, text }) => ({ title, text })) } },
    Timeline: { kind: 'timeline', copy: { items: list.map(({ title, text }) => ({ title, text })) } },
    PriceTable: { kind: 'pricing', copy: { items: list, columns: ['Plan', 'For', 'Price'] } },
    CompareTable: { kind: 'pricing', copy: { columns: ['Feature', 'Basic', 'Plus'], items: [{ title: 'Delivery', Basic: 'yes', Plus: 'no' }, { title: 'A vase', Basic: 'no', Plus: 'yes' }] } },
    DataTable: { kind: 'custom', copy: { columns: ['Stock', 'Sold by'], items: [{ title: 'Cut flowers', text: 'The bunch' }, { title: 'Foliage', text: 'The box' }] } },
    GalleryGrid: { kind: 'gallery', copy: { alts, items: list }, media },
    LogoWall: { kind: 'logos', copy: { items: [{ title: 'A name' }, { title: 'Another' }] }, motion: ['marquee'] },
    TeamGrid: { kind: 'team', copy: { items: list.map(({ title, text }) => ({ title, text })) } },
    Testimonials: { kind: 'testimonials', copy: { items: list.map(({ title, text }) => ({ title, text })) } },
    ChartBlock: { kind: 'stats', copy: { data: [{ label: 'Jan', value: '48' }, { label: 'Feb', value: '52' }, { label: 'Mar', value: '61' }] }, samples: ['data'] },
  };
  const VARIANT_WORDS: Record<string, Record<string, unknown>> = {
    'CtaBand.picture': { media: media.slice(0, 1), copy: { body: 'Words.', cta: 'Go', ctaPage: 'home', alts: alts.slice(0, 1) } },
    'Timeline.sticky': { motion: ['sticky-steps'] },
    'FeatureList.stack': { motion: ['stack-cards'] },
  };
  const plan = sitePlanSchema.parse({ pages: [{ key: 'home', path: '/', title: 'Home' }] });
  const dir = path.join(KIT_DIR, 'src', 'sections', '__check');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const failed: string[] = [];
  let n = 0;
  for (const [el, def] of Object.entries(BLOCKS)) {
    for (const [variant, v] of Object.entries(def.variants)) {
      const s = planSectionSchema.parse({ ...base, ...WORDS[el], ...(VARIANT_WORDS[`${el}.${variant}`] ?? {}), id: `s${n}` });
      const block = { el, variant, ...(el === 'ChartBlock' ? { chart: 'bars' } : {}) };
      const wrong = blockProblems(block, s, v.lists[0]);
      if (wrong.length) failed.push(`${el}.${variant}: ${wrong.join('; ')}`);
      writeFileSync(path.join(dir, `s${n}.tsx`), blockSectionSource(block, s, plan, null, { ...KNOWN.bento, lists: v.lists[0] }, false));
      n++;
    }
  }
  for (const [type, a] of Object.entries(CHART_ADAPTERS)) if (!a.shape.rows) failed.push(`${type} says nothing of its rows`);
  // what must be refused
  const sample = (over: Record<string, unknown>) => planSectionSchema.parse({ ...base, ...WORDS.FeatureList, ...over });
  const refuse: [string, unknown[], string][] = [
    ['a variant another family\'s lists', blockProblems({ el: 'FeatureList', variant: 'rows' }, sample({}), 'cards'), 'shows lists'],
    ['words it has no place for', blockProblems({ el: 'FeatureList', variant: 'cards' }, sample({ copy: { items: list, form: 'x' } }), 'cards'), 'no place'],
    ['item keys it has no place for', blockProblems({ el: 'FeatureList', variant: 'cards' }, sample({ copy: { items: [{ title: 'A', year: '1999' }, { title: 'B' }] } }), 'cards'), 'no place'],
    ['pictures it can\'t show', blockProblems({ el: 'FaqList', variant: 'pairs' }, planSectionSchema.parse({ ...base, ...WORDS.FaqList, media: media.slice(0, 1) }), 'cards'), 'pictures'],
    ['the wrong kind of section', blockProblems({ el: 'FaqList', variant: 'pairs' }, sample({}), 'cards'), 'is for'],
    ['a heading background that is the words\' own colour', blockProblems({ el: 'FeatureList', variant: 'cards', classes: { heading: 'bg-accent px-4' } }, sample({}), 'cards'), 'bg-accent'],
    ['a block that doesn\'t exist', blockProblems({ el: 'Nope' }, sample({}), 'cards'), 'no block'],
    ['a chart with too few rows', [chartProblem('bars', [{ label: 'A', value: '1' }])], 'at least'],
    ['a chart with words for figures', [chartProblem('bars', [{ label: 'A', value: 'many' }, { label: 'B', value: 'few' }])], 'isn\'t a figure'],
    ['a chart of figures the brief doesn\'t have', chartFactProblems(planSectionSchema.parse({ ...base, kind: 'stats', copy: { data: [{ label: 'A', value: '48' }, { label: 'B', value: '52' }] } }), 'a brief with the figure 48 only'), 'isn\'t in the brief'],
  ];
  for (const [what, got, needle] of refuse) if (!got.join(' ').includes(needle)) failed.push(`should refuse ${what}: ${got.join(' ') || 'nothing said'}`);
  const pass: [string, unknown[]][] = [
    ['a chart of the brief\'s figures', chartFactProblems(planSectionSchema.parse({ ...base, kind: 'stats', copy: { data: [{ label: 'A', value: '£1,200' }, { label: 'B', value: '52' }] } }), 'we made £1,200 then 52 of them')],
    ['a chart marked as a sample', chartFactProblems(planSectionSchema.parse({ ...base, kind: 'stats', samples: ['data'], copy: { data: [{ label: 'A', value: '48' }] } }), 'no figures')],
  ];
  for (const [what, got] of pass) if (got.length) failed.push(`should pass ${what}: ${got.join(' ')}`);
  // every section compiled from the catalog has to typecheck against the kit
  try {
    execFileSync(path.join(KIT_DIR, 'node_modules', '.bin', 'tsc'), ['--noEmit', '-p', '.'], { cwd: KIT_DIR, encoding: 'utf8', stdio: 'pipe' });
  } catch (e) {
    failed.push(`the compiled sections don't typecheck:\n${String((e as { stdout?: string }).stdout ?? e).split('\n').slice(0, 12).join('\n')}`);
  }
  rmSync(dir, { recursive: true, force: true });
  for (const f of failed) console.log(`FAIL ${f}`);
  console.log(failed.length ? `${failed.length} failed` : `all fine: ${n} variants compile and typecheck, ${refuse.length} refusals, ${pass.length} passes`);
  process.exit(failed.length ? 1 : 0);
}
