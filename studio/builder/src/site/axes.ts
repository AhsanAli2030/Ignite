/**
 * A website's structural fingerprint: the choices that change a page's skeleton, whatever its colours and type. Every
 * site declares one. A new site has to be clear of every earlier one (`tooClose`), and what it declares becomes rules on
 * the code written for it (`rulesFrom`), so the fingerprint describes what really gets built.
 *
 *   bun studio/builder/src/site/axes.ts --check
 */
import type { DesignPattern } from './families.ts';

export const AXES = {
  align: { label: 'Alignment', values: { centred: 'everything on one centre line', 'flush-left': 'one strong left edge', 'split-screen': 'two facing halves down the whole page', asymmetric: 'blocks placed off-centre, at unequal widths' } },
  build: { label: 'Page build', values: { bands: 'full-width bands of colour', 'inset-panels': 'rounded panels laid on one page colour', continuous: 'one unbroken page, no bands or panels', 'tiled-wall': 'a tight wall of tiles of unequal size', 'framed-page': 'the whole page inside a visible frame' } },
  lists: { label: 'Lists', values: { cards: 'separate cards', 'spaced-rows': 'rows, split by thin lines or space', tiles: 'solid tiles', tables: 'real tables with columns', timeline: 'a line or path that things hang from', 'big-type': 'one item at a time, in very large type' } },
  pictures: { label: 'Pictures', values: { 'full-bleed': 'as large as the screen, words over them', 'framed-shapes': 'inside a distinct shape or frame', tiled: 'filling tiles edge to edge', 'small-inset': 'few and small, beside the words', 'drawn-only': 'no photographs: shapes, diagrams or interfaces drawn in code', 'type-only': 'no images at all: type does the work' } },
  opening: { label: 'Home page opening', values: { 'type-only': 'words alone', 'picture-over': 'a large picture with words over it', 'product-drawing': 'the thing itself, drawn in code, as the main event', split: 'words on one side, something on the other', 'task-panels': 'panels that ask what the visitor came for', collage: 'several overlapping things' } },
  ending: { label: 'How a page ends', values: { 'inset-panel': 'one panel inside the page', 'full-band': 'a full-width band with a button', 'form-first': 'the form itself, ready to use', 'signature-line': 'one quiet line, like signing off', 'picture-scene': 'a final large picture' } },
  header: { label: 'Header', values: { bar: 'a plain bar, mark at one side and links at the other', 'centred-mark': 'mark in the middle, links either side', 'floating-pill': 'a floating pill over the page', 'menu-only': 'only the mark and a menu', 'utility-strip': 'a strip led by a phone number, hours or a task' } },
  footer: { label: 'Footer', values: { columns: 'useful columns of links', 'one-line': 'one line', 'giant-type': 'a giant line of type', panels: 'a few panels', colophon: 'a small centred block' } },
  labels: { label: 'Small labels', values: { none: 'none at all', 'sentence-case': 'quiet sentence case', pills: 'small pills', 'uppercase-tracked': 'tracked uppercase' } },
} as const;

export type Axis = keyof typeof AXES;
export type Fingerprint = { [K in Axis]: keyof (typeof AXES)[K]['values'] };
const AXIS_NAMES = Object.keys(AXES) as Axis[];

/** Must differ from every earlier site on at least this many axes. */
export const MIN_DIFFERENT = 4;
/** These can't repeat the last two sites': they are what a visitor notices first. */
const NOT_LIKE_LAST: Axis[] = ['align', 'pictures', 'opening'];
const LAST = 2;

const fp = (align: Fingerprint['align'], build: Fingerprint['build'], lists: Fingerprint['lists'], pictures: Fingerprint['pictures'], opening: Fingerprint['opening'], ending: Fingerprint['ending'], header: Fingerprint['header'], footer: Fingerprint['footer'], labels: Fingerprint['labels']): Fingerprint => ({ align, build, lists, pictures, opening, ending, header, footer, labels });

/** How the old fixed families and the old house style measure. */
export const KNOWN: Record<string, Fingerprint> = {
  'front-desk': fp('centred', 'inset-panels', 'cards', 'small-inset', 'task-panels', 'inset-panel', 'utility-strip', 'panels', 'none'),
  'product-stage': fp('centred', 'bands', 'cards', 'drawn-only', 'product-drawing', 'inset-panel', 'floating-pill', 'columns', 'none'),
  cinema: fp('centred', 'continuous', 'big-type', 'full-bleed', 'picture-over', 'picture-scene', 'menu-only', 'colophon', 'none'),
  toybox: fp('centred', 'bands', 'cards', 'drawn-only', 'collage', 'inset-panel', 'bar', 'panels', 'pills'),
  'public-record': fp('flush-left', 'continuous', 'tables', 'small-inset', 'split', 'form-first', 'bar', 'columns', 'uppercase-tracked'),
  bento: fp('asymmetric', 'tiled-wall', 'tiles', 'tiled', 'collage', 'inset-panel', 'floating-pill', 'panels', 'none'),
  'menu-card': fp('centred', 'framed-page', 'spaced-rows', 'framed-shapes', 'type-only', 'inset-panel', 'centred-mark', 'colophon', 'sentence-case'),
  'long-letter': fp('flush-left', 'continuous', 'spaced-rows', 'type-only', 'type-only', 'signature-line', 'bar', 'one-line', 'none'),
  billboard: fp('flush-left', 'bands', 'big-type', 'full-bleed', 'type-only', 'full-band', 'bar', 'giant-type', 'none'),
  diptych: fp('split-screen', 'continuous', 'spaced-rows', 'full-bleed', 'split', 'form-first', 'bar', 'columns', 'none'),
};
export const HOUSE_FINGERPRINT = fp('flush-left', 'bands', 'spaced-rows', 'framed-shapes', 'type-only', 'full-band', 'bar', 'giant-type', 'uppercase-tracked');

export const isFingerprint = (v: unknown): v is Fingerprint => !!v && typeof v === 'object' && AXIS_NAMES.every((a) => Object.keys(AXES[a].values).includes(String((v as Record<string, unknown>)[a])));
export const different = (a: Fingerprint, b: Fingerprint) => AXIS_NAMES.filter((x) => a[x] !== b[x]).length;
export const closest = (f: Fingerprint, past: Fingerprint[]) => (past.length ? Math.min(...past.map((p) => different(f, p))) : AXIS_NAMES.length);

/** What's wrong with this fingerprint, given earlier sites, newest first. The person's own words outrank the last sites' first impression. */
export function tooClose(f: Fingerprint, past: Fingerprint[], personDescribedIt = false): string[] {
  const out: string[] = [];
  if (!personDescribedIt) {
    for (const axis of NOT_LIKE_LAST) {
      const used = new Set(past.slice(0, LAST).map((p) => p[axis]));
      if (used.has(f[axis] as never)) out.push(`${AXES[axis].label.toLowerCase()} "${f[axis]}" was used by one of the last ${LAST} sites: choose another`);
    }
  }
  const near = past.map((p) => ({ p, n: different(f, p) })).sort((a, b) => a.n - b.n)[0];
  if (near && near.n < MIN_DIFFERENT) {
    const same = AXIS_NAMES.filter((a) => near.p[a] === f[a]).map((a) => AXES[a].label.toLowerCase());
    out.push(`it differs from an earlier site on only ${near.n} of ${AXIS_NAMES.length} axes, and must differ on ${MIN_DIFFERENT}: it shares ${same.join(', ')}`);
  }
  return out;
}

const ARROW: DesignPattern = { regex: String.raw`<LinkButton\b[^>]*\barrow\b|\b(?:ArrowRight|ArrowUpRight|MoveRight)\b|→|&rarr;`, why: "This site doesn't put arrows on buttons or links: the words are enough." };

/** The code rules a fingerprint brings: the patterns are ours, never written by a model. */
export function rulesFrom(f: Fingerprint): { never: DesignPattern[]; must: DesignPattern[] } {
  const never: DesignPattern[] = [ARROW];
  const must: DesignPattern[] = [];
  if (f.align === 'flush-left' || f.align === 'asymmetric') never.push({ regex: String.raw`\btext-center\b`, why: `This site's alignment is ${f.align}: nothing is centred.` });
  if (f.align === 'centred') {
    must.push({ regex: String.raw`\btext-center\b`, why: "This site is centred: centre the section's words with text-center." });
    never.push({ regex: String.raw`\bgrid-cols-12\b|\bcol-start-\d`, why: "This site is centred: it doesn't place things in offset columns." });
  }
  if (f.align === 'split-screen') must.push({ regex: String.raw`\b(?:md|lg):(?:grid-cols-2|sticky|w-1\/2|basis-1\/2|flex-row)\b`, why: 'This site is two facing halves: lay the section out as two halves from md up, for example md:grid-cols-2.' });
  if (f.lists !== 'spaced-rows' && f.lists !== 'tables') never.push({ regex: String.raw`\bborder-[tby](?![-\w])|\bdivide-[xy](?![-\w])`, why: "This site has no thin dividing lines: separate things with space, a surface or the site's own way of showing lists." });
  if (f.labels !== 'uppercase-tracked') never.push({ regex: String.raw`\b(?:text-xs|text-sm)\b[^"'\x60]*\buppercase\b|\buppercase\b[^"'\x60]*\b(?:text-xs|text-sm)\b|\btracking-(?:\[0\.|widest)`, why: 'This site has no tracked uppercase labels.' });
  if (f.footer !== 'giant-type') never.push({ regex: String.raw`\btext-display\b|\btext-\[[^\]]*vw|\btext-[6-9]xl\b`, files: 'chrome/footer', why: "This site's footer has no giant type." });
  return { never, must };
}

/** How the axes read in a prompt. */
export const axesText = () => AXIS_NAMES.map((a) => `- \`${a}\` (${AXES[a].label}): ${Object.entries(AXES[a].values).map(([k, v]) => `\`${k}\` = ${v}`).join('; ')}`).join('\n');
export const fingerprintText = (f: Fingerprint) => AXIS_NAMES.map((a) => `${AXES[a].label.toLowerCase()} ${f[a]}`).join('; ');

if (import.meta.main && process.argv.includes('--check')) {
  const fresh = fp('asymmetric', 'tiled-wall', 'tiles', 'tiled', 'collage', 'form-first', 'menu-only', 'one-line', 'pills');
  const cases: [string, boolean][] = [
    ['a clear fingerprint passes', tooClose(fp('split-screen', 'framed-page', 'timeline', 'tiled', 'split', 'signature-line', 'menu-only', 'one-line', 'pills'), [HOUSE_FINGERPRINT, KNOWN.toybox]).length === 0],
    ['a copy is refused', tooClose(KNOWN.toybox, [KNOWN.bento, KNOWN.toybox]).length > 0],
    ['3 axes different is refused', tooClose({ ...KNOWN.bento, footer: 'one-line', labels: 'pills', header: 'menu-only' }, [KNOWN.toybox, KNOWN.diptych, KNOWN.bento]).some((x) => x.includes('only 3 of'))],
    ['4 axes different passes the distance rule', !tooClose({ ...KNOWN.bento, footer: 'one-line', labels: 'pills', header: 'menu-only', ending: 'form-first' }, [KNOWN.toybox, KNOWN.diptych, KNOWN.bento]).some((x) => x.includes('only'))],
    ['the last sites\' alignment is refused', tooClose({ ...fresh, align: 'centred' }, [KNOWN.toybox, KNOWN.diptych]).some((x) => x.includes('alignment'))],
    ['a person\'s words win over that', !tooClose({ ...fresh, align: 'centred' }, [KNOWN.toybox, KNOWN.diptych], true).some((x) => x.includes('alignment'))],
    ['the third site back is allowed', !tooClose({ ...fresh, align: 'centred' }, [KNOWN.diptych, KNOWN.bento, KNOWN.toybox]).some((x) => x.includes('alignment'))],
    ['flush left refuses centring', rulesFrom(HOUSE_FINGERPRINT).never.some((r) => new RegExp(r.regex).test('text-center'))],
    ['centred requires centring', rulesFrom(KNOWN.toybox).must.some((r) => new RegExp(r.regex).test('text-center'))],
    ['cards refuse dividing lines', rulesFrom(KNOWN.toybox).never.some((r) => new RegExp(r.regex).test('border-t'))],
    ['rows allow them', !rulesFrom(KNOWN['long-letter']).never.some((r) => new RegExp(r.regex).test('border-t'))],
    ['a giant footer is allowed only on giant-type', rulesFrom(KNOWN.billboard).never.every((r) => r.files !== 'chrome/footer') && rulesFrom(KNOWN.toybox).never.some((r) => r.files === 'chrome/footer')],
    ['big uppercase headings aren\'t small labels', !rulesFrom(KNOWN.billboard).never.some((r) => new RegExp(r.regex).test('className="text-display uppercase"'))],
    ['small uppercase labels are', rulesFrom(KNOWN.billboard).never.some((r) => new RegExp(r.regex).test('className="text-xs uppercase"'))],
    ['every known fingerprint is valid', [...Object.values(KNOWN), HOUSE_FINGERPRINT].every(isFingerprint)],
  ];
  const failed = cases.filter(([, ok]) => !ok);
  for (const [name] of failed) console.log(`FAIL ${name}`);
  console.log(failed.length ? `${failed.length} of ${cases.length} failed` : `all ${cases.length} passed`);
  process.exit(failed.length ? 1 : 0);
}
