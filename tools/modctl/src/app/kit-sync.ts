/**
 * Brings the chosen pieces of Studio's website kit (studio/sitekit) into the app runtime (runtime/web/site), which every generated
 * app copies. The website kit stays the one source: nothing under runtime/web/site is edited by hand.
 *
 *   bun run app:kit-sync            copy them
 *   bun run app:kit-sync --check    say what has drifted, change nothing
 *
 * The two kits name their colours differently: to the website kit `muted` is secondary words and `accent` the one strong colour, to an
 * app (as to shadcn) they are quiet surfaces. Classes and variables are rewritten to the app's names here, once, so old
 * and new projects both work without new theme names.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, relative, sep } from 'node:path';
import { RUNTIME } from './emit/platform';

const REPO = join(RUNTIME, '..', '..', '..');
const KIT = join(REPO, 'studio', 'sitekit', 'src', 'kit');
const GLOBALS = join(REPO, 'studio', 'sitekit', 'src', 'app', 'globals.css');
const OUT = join(RUNTIME, 'web', 'site');

const CHART_TYPES = ['001-bars', '003-stacked-bars', '010-line', '011-area', '017-donut', '020-progress-ring', '021-gauge', '023-radar', '025-calendar-heatmap', '030-treemap', '031-sankey', '032-funnel', '042-waterfall', '044-slope', '079-milestone-track', '093-star-ratings'];

/** What is taken; everything these import comes with them. */
const ENTRIES = [
  'charts/adapters.ts',
  'charts/chart.css',
  'charts/chartory/chart-view.tsx',
  'charts/chartory/core/render.tsx',
  ...CHART_TYPES.map((t) => `charts/chartory/types/${t}/layout.ts`),
  'Section.tsx',
  'Reveal.tsx',
  'Stagger.tsx',
  'SplitText.tsx',
  'Marquee.tsx',
  'CountUp.tsx',
  'ImageReveal.tsx',
  'Grain.tsx',
  'GradientField.tsx',
  'ImageCompare.tsx',
  'effects/Pattern.tsx',
  'effects/ShaderField.tsx',
  'blocks/FeatureList.tsx',
  'blocks/CtaBand.tsx',
  'blocks/PriceTable.tsx',
  'blocks/CompareTable.tsx',
  'blocks/Testimonials.tsx',
  'blocks/TeamGrid.tsx',
  'blocks/LogoWall.tsx',
  'blocks/Timeline.tsx',
];

/** Pieces an app has its own of. */
const REPLACED: Record<string, string> = {
  'cn.ts': `export { cn } from '@/lib/utils';\n`,
};

const RELATIVE = /(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g;

function resolve(from: string, spec: string): string | null {
  const base = normalize(join(dirname(from), spec));
  for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.css`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    const abs = join(KIT, c);
    if (existsSync(abs) && statSync(abs).isFile()) return c;
  }
  return null;
}

/** Every file the entries need, from the kit's root. */
function crawl(): string[] {
  const seen = new Set<string>();
  const queue = [...ENTRIES];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    if (!existsSync(join(KIT, file))) throw new Error(`Not in the kit: ${file}`);
    seen.add(file);
    if (file in REPLACED || /\.css$/.test(file)) continue;
    for (const m of readFileSync(join(KIT, file), 'utf8').matchAll(RELATIVE)) {
      const dep = resolve(file, m[1]);
      // a vendored bundle mentions paths of its own origin in its comments
      if (!dep && /\.js$/.test(file)) continue;
      if (!dep) throw new Error(`${file} imports ${m[1]}, which isn't there`);
      queue.push(dep);
    }
  }
  return [...seen].sort();
}

const UTILITY = '((?<![\\w-])(?:[a-z0-9-]+:|\\[[^\\]\\s]+\\]:)*(?:!)?)';

/** The website kit's names, as an app's. Order matters: the longer name first. */
export function toAppNames(source: string): string {
  let s = source;
  const colour = (from: string, to: string, kinds = 'text|bg|border|ring|fill|stroke|from|via|to|decoration|outline|shadow|divide|caret|placeholder') => {
    s = s.replace(new RegExp(`${UTILITY}(${kinds})-${from}(?![\\w-])`, 'g'), `$1$2-${to}`);
  };
  colour('muted', 'muted-foreground', 'text|fill|stroke|border|decoration|bg');
  colour('accent-ink', 'primary-foreground');
  colour('accent', 'primary');
  colour('canvas', 'background');
  colour('surface', 'card');
  colour('ink', 'foreground');
  colour('rule', 'border');
  // the accent sure to read: no theme name, so old projects work too
  s = s.replace(new RegExp(`${UTILITY}(text|border|ring|outline|decoration|shadow)-mark-text(?![\\w-])`, 'g'), '$1$2-[color:var(--mark-text)]');
  s = s.replace(new RegExp(`${UTILITY}(bg|fill|stroke|from|via|to)-mark-text(?![\\w-])`, 'g'), '$1$2-[var(--mark-text)]');
  s = s.replace(new RegExp(`${UTILITY}(text|border|ring|outline|decoration|shadow)-mark(?![\\w-])`, 'g'), '$1$2-[color:var(--mark)]');
  s = s.replace(new RegExp(`${UTILITY}(bg|fill|stroke|from|via|to)-mark(?![\\w-])`, 'g'), '$1$2-[var(--mark)]');
  const size = (name: string, lead: string, track: string) => {
    s = s.replace(new RegExp(`${UTILITY}text-${name}(?![\\w-])`, 'g'), (_m, p: string) => [`${p}text-[length:var(--type-${name})]`, `${p}leading-[${lead}]`, ...(track ? [`${p}tracking-[${track}]`] : [])].join(' '));
  };
  size('display', '1.02', '-0.025em');
  size('title', '1.12', '-0.015em');
  size('lede', '1.45', '');
  s = s.replace(new RegExp(`${UTILITY}font-heading(?![\\w-])`, 'g'), '$1font-[family-name:var(--font-heading,var(--font-primary))]');
  s = s.replace(new RegExp(`${UTILITY}font-body(?![\\w-])`, 'g'), '$1font-[family-name:var(--font-primary)]');
  s = s.replace(new RegExp(`${UTILITY}rounded-site(?![\\w-])`, 'g'), '$1rounded-[var(--radius-site-value)]');
  s = s.replace(new RegExp(`${UTILITY}rounded-button(?![\\w-])`, 'g'), '$1rounded-[var(--radius-button-value)]');
  // variables, in CSS and inline styles. A declaration of one of these isn't taken: the kit's tone rules aren't copied
  const variable = (from: string, to: string) => { s = s.replace(new RegExp(`var\\(--${from}(?=[\\s,)])`, 'g'), `var(--${to}`); };
  variable('muted', 'muted-foreground');
  variable('accent-ink', 'primary-foreground');
  variable('accent', 'primary');
  variable('canvas', 'background');
  variable('surface', 'card');
  variable('ink', 'foreground');
  variable('rule', 'border');
  variable('font-body-face', 'font-primary');
  variable('font-heading-face', 'font-heading,var(--font-primary)');
  // what reads these back by name, from the page's computed colours
  s = s.replace(/read\('muted'\)/g, "read('muted-foreground')").replace(/read\('accent-ink'\)/g, "read('primary-foreground')").replace(/read\('accent'\)/g, "read('primary')").replace(/read\('canvas'\)/g, "read('background')").replace(/read\('ink'\)/g, "read('foreground')");
  return s;
}

function transform(file: string, source: string): string {
  if (file in REPLACED) return REPLACED[file];
  const s = toAppNames(source).replace(/['"]@\/site\/config['"]/g, "'@/appkit/site-config'").replace(/['"]@\/site\/assets['"]/g, "'@/appkit/site-config'");
  return s;
}

/** The kit's own classes (marquee, reveals, grain, ...): the components layer of its stylesheet, and the rules after it. */
function kitClasses(): string {
  const css = readFileSync(GLOBALS, 'utf8');
  const at = css.indexOf('@layer components {');
  if (at < 0) throw new Error('No @layer components in the website kit');
  return toAppNames(css.slice(at));
}

const NOTICE = 'Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.';
const stamped = (file: string, body: string) => (/\.css$/.test(file) ? `/* ${NOTICE} */\n${body}` : `// ${NOTICE}\n${body}`);

function listed(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => { const a = join(dir, n); return statSync(a).isDirectory() ? listed(a) : [a]; });
}

export function kitSync(check: boolean): number {
  const wanted = new Map<string, string>();
  for (const file of crawl()) wanted.set(file, stamped(file, transform(file, readFileSync(join(KIT, file), 'utf8'))));
  wanted.set('kit-classes.css', stamped('kit-classes.css', kitClasses()));
  const stale = listed(OUT).map((a) => relative(OUT, a).split(sep).join('/')).filter((f) => !wanted.has(f));
  const differs = [...wanted].filter(([f, body]) => !existsSync(join(OUT, f)) || readFileSync(join(OUT, f), 'utf8') !== body).map(([f]) => f);
  if (check) {
    for (const f of differs) console.log(`differs: runtime/web/site/${f}`);
    for (const f of stale) console.log(`no longer in the kit: runtime/web/site/${f}`);
    console.log(differs.length || stale.length ? 'Out of step: run bun run app:kit-sync' : `In step: ${wanted.size} files`);
    return differs.length || stale.length ? 1 : 0;
  }
  for (const f of differs) {
    mkdirSync(dirname(join(OUT, f)), { recursive: true });
    writeFileSync(join(OUT, f), wanted.get(f)!);
  }
  console.log(`${differs.length} of ${wanted.size} files written to runtime/web/site`);
  if (stale.length) console.log(`Left in place, no longer in the kit (remove them by name):\n${stale.map((f) => `  runtime/web/site/${f}`).join('\n')}`);
  return 0;
}
