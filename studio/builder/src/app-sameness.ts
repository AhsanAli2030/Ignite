/**
 * How alike Studio's apps are, pair by pair: a 0–1 score (1: the same app's look and layout), the weighted mean of three layers, so a
 * high score can be traced to where the sameness comes from (no browser, no model: what is on disk):
 *
 *   declared   what the look says it is: the same saved library look, the palette (ΔE of the primary, the background and the ink),
 *              the type (heading and body faces), the theme, the named styles (`design.styles`, as a set);
 *   structure  how it is laid out: the design seed's layout axes (look.json `seedIds`: the staff frame, the header, the footer, the
 *              account frame, the homes, the dashboard, the list, the record, the rhythm), each element's preset (`design.elements`),
 *              and the kit elements the pages use (every `el` in the views, as a set);
 *   picture    the app as drawn: its build's page shots (studio-data/jobs/<build>/shots/page-<id>.png) — the first page a person lands
 *              on, a list and a form — each as a 32×20 grey thumbnail (where the masses are) and a colour histogram.
 *
 *   bun studio/builder/src/app-sameness.ts [--apps=a,b|--recent=30] [--new=a,b] [--out=<dir>] [--flag=0.7]
 *
 * `--new=a,b`: score only the pairs between these apps and the others (a campaign's apps against the baseline). Writes <out>/app-sameness.json
 * and <out>/app-sameness.md.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { hexLab } from './design-seed.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const flag = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const SPECS = path.join(ROOT, 'specs');

/**
 * `body` (2026-11-28): what each kind of page is built from, read from the views. The salon review found apps whose seeds
 * differed scored "different" while every form, list and calendar was the same block: a person sees the pages, not the seed.
 */
export const WEIGHTS = { declared: 0.25, structure: 0.25, body: 0.35, picture: 0.15 } as const;
type LayerName = keyof typeof WEIGHTS;
/** The seed's axes that are layout (not colour or type). */
const LAYOUT_AXES = ['navigation', 'accountFrame', 'header', 'footer', 'account', 'home', 'workHome', 'dashboard', 'list', 'record', 'form', 'rhythm', 'signIn', 'density', 'shape'];
/** Chrome and plain building blocks every app uses: left out of "the elements it uses". */
const PLAIN = new Set(['accountSettings', 'sessions', 'notificationCenter', 'userAdmin', 'drawing', 'block', 'bell', 'members', 'workspaceSwitcher', 'div', 'section', 'p', 'span', 'a', 'h1', 'h2', 'h3', 'h4', 'ul', 'li', 'img', 'each', 'use', 'if', 'form', 'button', 'icon', 'text', 'grid', 'row', 'stack', 'main', 'header', 'footer', 'nav', 'article', 'aside', 'strong', 'em', 'small', 'br', 'hr', 'label', 'brand', 'navLinks', 'accountMenu', 'headerBar', 'sideBar', 'mobileNav', 'footerLinks', 'smallPrint', 'socialLinks', 'siteHeader', 'siteFooter', 'themeToggle', 'field', 'pageHeader', 'card', 'status', 'emptyState', 'facts', 'dataTable']);

export type App = {
  slug: string;
  at: number;
  library: string | null;
  palette: { primary?: string; background?: string; foreground?: string };
  fonts: [string, string];
  theme: string;
  styles: Set<string>;
  seed: Record<string, string>;
  presets: Record<string, string>;
  elements: Set<string>;
  shots: string[];
  pictures: { grey: number[]; hist: number[] }[];
  /** each kind of page (list, form, record, home, flow …) as the set of its skeleton's tokens */
  bodies: Map<string, Set<string>>;
};

const HTML = new Set(['div', 'section', 'p', 'span', 'a', 'h1', 'h2', 'h3', 'h4', 'h5', 'ul', 'ol', 'li', 'img', 'each', 'use', 'if', 'text', 'grid', 'row', 'stack', 'main', 'header', 'footer', 'nav', 'article', 'aside', 'strong', 'em', 'small', 'br', 'hr', 'label', 'icon', 'button', 'input', 'error', 'band', 'block']);
/** Chrome left out of a page's body: it is the frame, measured by the seed. */
const CHROME = new Set(['headerBar', 'sideBar', 'mobileNav', 'navLinks', 'accountMenu', 'brand', 'siteHeader', 'siteFooter', 'footerLinks', 'smallPrint', 'socialLinks', 'themeToggle', 'pageHeader']);
/**
 * A view's skeleton: every element as `depth:el` (and a block as its type and layout, a kit element with its variant), to
 * depth 5, words and classes left out — two pages built the same way give the same tokens whatever they say or wear.
 */
function skeleton(node: unknown, out: Set<string>, depth = 0, presets: Record<string, string> = {}) {
  if (depth > 5) return;
  if (Array.isArray(node)) { for (const n of node) skeleton(n, out, depth, presets); return; }
  if (!node || typeof node !== 'object') return;
  const o = node as Record<string, unknown>;
  const el = typeof o.el === 'string' ? o.el : undefined;
  if (el && CHROME.has(el)) return;
  if (el) {
    const b = el === 'block' ? (o.block as Record<string, unknown> | undefined) : undefined;
    const variant = String(o.variant ?? presets[el] ?? '');
    // the building blocks only: plain HTML scaffolding (div, section, p …) changes with every writer and draws nothing a person tells apart
    if (b || !HTML.has(el)) out.add(b ? `block:${String(b.type)}${b.layout ? `:${String(b.layout)}` : ''}` : `${el}${variant && variant !== '?' ? `:${variant}` : ''}`);
  }
  for (const [k, v] of Object.entries(o)) if (k !== 'block' && v && typeof v === 'object') skeleton(v, out, el ? depth + 1 : depth, presets);
}
/** The kind of each page (screens.json), an area's first page as `home`; pages the plan doesn't name by their id's shape. */
function kindsOf(slug: string, pages: { id: string; path?: string }[]): Map<string, string> {
  const plan = read<any>(path.join(SPECS, slug, 'screens.json'));
  const pl = plan?.pages ? plan : plan?.plan;
  const homes = new Set(Object.values((pl?.surfaces ?? {}) as Record<string, { home?: string }>).map((s) => s.home).filter(Boolean) as string[]);
  const out = new Map<string, string>();
  for (const p of pages) {
    const sp = (pl?.pages ?? []).find((x: { id: string }) => x.id === p.id) as { kind?: string; custom?: boolean } | undefined;
    const kind = homes.has(p.id) ? 'home' : sp?.kind ?? (/-new$|edit$/.test(p.id) ? 'form' : /\[/.test(p.path ?? '') ? 'record' : 'other');
    out.set(p.id, sp?.custom && kind !== 'home' ? `custom-${kind}` : kind);
  }
  return out;
}

const read = <T>(file: string): T | null => { try { return JSON.parse(readFileSync(file, 'utf8')) as T; } catch { return null; } };

/** Every `el` in a view tree. */
function elsOf(node: unknown, out: Set<string>) {
  if (Array.isArray(node)) { for (const n of node) elsOf(n, out); return; }
  if (!node || typeof node !== 'object') return;
  const o = node as Record<string, unknown>;
  if (typeof o.el === 'string') out.add(o.el);
  for (const v of Object.values(o)) if (v && typeof v === 'object') elsOf(v, out);
}

/** The build's shots of an app (the latest passed BUILD's folder), found through Studio's database. */
function buildOf(slug: string): string | null {
  try {
    const url = readFileSync(path.join(ROOT, 'studio', 'api', '.env'), 'utf8').match(/^DATABASE_URL="?mysql:\/\/([^:]+):([^@]+)@[^/]+\/([^"?\s]+)/m);
    if (!url) return null;
    const out = execFileSync('docker', ['exec', 'mysql-db', 'mysql', `-u${url[1]}`, `-p${url[2]}`, url[3], '-N', '-e',
      `select j.id from BuildJob j join Project p on p.id=j.projectId where p.slug='${slug.replace(/[^a-z0-9-]/g, '')}' and j.kind='BUILD' and j.status='PASSED' order by j.createdAt desc limit 1`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return out || null;
  } catch { return null; }
}

async function pictureOf(file: string) {
  const img = sharp(file).resize(1280, 800, { fit: 'cover', position: 'top' });
  const grey = [...(await img.clone().greyscale().resize(32, 20, { fit: 'fill' }).raw().toBuffer())].map((v) => v / 255);
  const rgb = await img.clone().resize(64, 40, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const hist = new Array(64).fill(0);
  for (let i = 0; i < rgb.length; i += 3) hist[(rgb[i] >> 6) * 16 + (rgb[i + 1] >> 6) * 4 + (rgb[i + 2] >> 6)]++;
  // (the page's ground, its most common colour, is left out: two white pages are not alike for being white)
  hist[hist.indexOf(Math.max(...hist))] = 0;
  const n = hist.reduce((s, h) => s + h, 0) || 1;
  return { grey, hist: hist.map((h) => h / n) };
}

export async function loadApp(slug: string): Promise<App | null> {
  const m = read<any>(path.join(SPECS, slug, `${slug}.manifest.json`));
  if (!m?.frontend) return null;
  const look = read<any>(path.join(SPECS, slug, 'look.json'));
  const d = m.frontend.design ?? {};
  const colors = d.colors ?? {};
  const typo = d.typography ?? {};
  const elements = new Set<string>();
  for (const p of m.frontend.pages ?? []) elsOf(p.view, elements);
  elsOf(m.frontend.views, elements);
  for (const e of [...elements]) if (PLAIN.has(e)) elements.delete(e);
  const presets: Record<string, string> = {};
  // an element's preset as its shape: its variant (`standard`, `split`…), else its preset's name (the exact classes differ in every look)
  for (const [k, v] of Object.entries(d.elements ?? {})) { const o = v as any; presets[k] = typeof v === 'string' ? v : String(o?.variant ?? o?.preset?.variant ?? o?.preset ?? o?.layout ?? '?'); }
  // the shots: the page a person lands on first, a list and a form (by their ids), else the first three
  const job = buildOf(slug);
  const dir = job ? path.join(ROOT, 'studio-data', 'jobs', job, 'shots') : null;
  const files = dir && existsSync(dir) ? readdirSync(dir).filter((f) => f.startsWith('page-') && f.endsWith('.png') && !f.includes('sign-in')) : [];
  const pages = (m.frontend.pages ?? []) as { id: string; layout?: string; path?: string }[];
  const landing = String(m.frontend.auth?.landing ?? '').replace(/^\//, '');
  const pick = [
    files.find((f) => landing && f === `page-${landing}.png`) ?? files.find((f) => /overview|today|home|dashboard/.test(f)),
    files.find((f) => { const p = pages.find((x) => `page-${x.id}.png` === f); return !!p && !/new|edit/.test(p.id) && /s$/.test(p.id); }),
    files.find((f) => /-new\.png$/.test(f)),
  ].filter((f, i, a): f is string => !!f && a.indexOf(f) === i);
  const shots = (pick.length ? pick : files.slice(0, 3)).map((f) => path.join(dir!, f));
  const pictures = [];
  for (const s of shots) { try { pictures.push(await pictureOf(s)); } catch { /* a broken shot is left out */ } }
  const at = Date.parse(look?.drawnAt ?? '') || statSync(path.join(SPECS, slug)).mtimeMs;
  const kinds = kindsOf(slug, pages);
  const bodies = new Map<string, Set<string>>();
  for (const p of (m.frontend.pages ?? []) as { id: string; view?: unknown }[]) {
    const k = kinds.get(p.id) ?? 'other';
    if (k === 'other') continue;
    skeleton(p.view, bodies.get(k) ?? bodies.set(k, new Set()).get(k)!, 0, presets);
  }
  return {
    slug, at, library: look?.library?.id ?? null,
    palette: { primary: colors.primary, background: colors.background, foreground: colors.foreground },
    fonts: [String(typo.headingFamily ?? typo.heading ?? ''), String(typo.bodyFamily ?? typo.body ?? '')],
    theme: String(m.frontend.theme?.mode ?? m.frontend.theme ?? ''),
    styles: new Set(Object.keys(d.styles ?? {})),
    seed: Object.fromEntries(Object.entries(look?.seedIds ?? {}).map(([k, v]) => [k, String(v)])),
    presets, elements, shots, pictures, bodies,
  };
}

const jaccard = (a: Set<string>, b: Set<string>) => { if (!a.size && !b.size) return null; let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n); };
function deltaE(a?: string, b?: string): number | null {
  const x = hexLab(a), y = hexLab(b);
  if (!x || !y) return null;
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
/** ΔE as a likeness: 0 apart is 1, 40 or more apart is 0. */
const near = (d: number | null) => (d === null ? null : Math.max(0, 1 - d / 40));
const mean = (parts: [number | null, number][]): number | null => {
  const got = parts.filter(([v]) => v !== null) as [number, number][];
  const w = got.reduce((s, [, x]) => s + x, 0);
  return w ? got.reduce((s, [v, x]) => s + v * x, 0) / w : null;
};
const corr = (a: number[], b: number[]) => {
  const n = Math.min(a.length, b.length); if (!n) return 0;
  const ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
  let sab = 0, sa = 0, sb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; }
  return sa && sb ? sab / Math.sqrt(sa * sb) : 0;
};

function declared(a: App, b: App) {
  const lib = a.library && b.library ? (a.library === b.library ? 1 : 0) : null;
  const pal = mean([[near(deltaE(a.palette.primary, b.palette.primary)), 0.5], [near(deltaE(a.palette.background, b.palette.background)), 0.3], [near(deltaE(a.palette.foreground, b.palette.foreground)), 0.2]]);
  const fonts = a.fonts[0] || b.fonts[0] ? ((a.fonts[0] === b.fonts[0] ? 0.6 : 0) + (a.fonts[1] === b.fonts[1] ? 0.4 : 0)) : null;
  const theme = a.theme && b.theme ? (a.theme === b.theme ? 1 : 0) : null;
  return { score: mean([[lib, 0.3], [pal, 0.3], [fonts, 0.2], [theme, 0.05], [jaccard(a.styles, b.styles), 0.15]]), lib, pal, fonts, styles: jaccard(a.styles, b.styles) };
}
function structure(a: App, b: App) {
  const axes = LAYOUT_AXES.filter((k) => a.seed[k] && b.seed[k]);
  const seed = axes.length ? axes.filter((k) => a.seed[k] === b.seed[k]).length / axes.length : null;
  const keys = Object.keys(a.presets).filter((k) => k in b.presets);
  const presets = keys.length ? keys.filter((k) => a.presets[k] === b.presets[k]).length / keys.length : null;
  const els = jaccard(a.elements, b.elements);
  return { score: mean([[seed, 0.45], [presets, 0.25], [els, 0.3]]), seed, presets, els };
}
function picture(a: App, b: App) {
  if (!a.pictures.length || !b.pictures.length) return { score: null };
  const n = Math.min(a.pictures.length, b.pictures.length);
  let s = 0;
  for (let i = 0; i < n; i++) {
    // where the masses are (the grey thumbnails' correlation, 0 or less is unlike) and what colours carry them
    const g = Math.max(0, corr(a.pictures[i].grey, b.pictures[i].grey));
    const h = a.pictures[i].hist.reduce((acc, v, j) => acc + Math.min(v, b.pictures[i].hist[j]), 0);
    s += 0.6 * g + 0.4 * h;
  }
  return { score: s / n };
}
/** Each kind of page both apps have, its skeletons' likeness (Jaccard); the kinds weighed alike. `kinds`: per kind. */
function body(a: App, b: App) {
  const kinds: Record<string, number> = {};
  for (const [k, sa] of a.bodies) {
    const sb = b.bodies.get(k);
    if (!sb) continue;
    const j = jaccard(sa, sb);
    if (j !== null) kinds[k] = j;
  }
  const v = Object.values(kinds);
  return { score: v.length ? v.reduce((x, y) => x + y, 0) / v.length : null, kinds };
}
export function compare(a: App, b: App) {
  const d = declared(a, b), s = structure(a, b), bd = body(a, b), p = picture(a, b);
  const score = mean([[d.score, WEIGHTS.declared], [s.score, WEIGHTS.structure], [bd.score, WEIGHTS.body], [p.score, WEIGHTS.picture]]) ?? 0;
  return { a: a.slug, b: b.slug, score, declared: d, structure: s, body: bd, picture: p };
}

function recentApps(n: number): string[] {
  return readdirSync(SPECS).filter((s) => existsSync(path.join(SPECS, s, `${s}.manifest.json`)) && existsSync(path.join(SPECS, s, 'look.json')))
    .map((s) => ({ s, at: Date.parse(read<any>(path.join(SPECS, s, 'look.json'))?.drawnAt ?? '') || 0 }))
    .sort((x, y) => y.at - x.at).slice(0, n).map((x) => x.s);
}

const f2 = (v: number | null | undefined) => (v === null || v === undefined ? '–' : v.toFixed(2));

async function main() {
  const named = flag('apps')?.split(',').filter(Boolean);
  const fresh = flag('new')?.split(',').filter(Boolean) ?? [];
  const slugs = [...new Set([...(named ?? recentApps(Number(flag('recent') ?? 30))), ...fresh])];
  const out = flag('out') ?? path.join(ROOT, 'studio-data', 'campaign', 'app-sameness');
  const bar = Number(flag('flag') ?? 0.7);
  mkdirSync(out, { recursive: true });
  const apps = (await Promise.all(slugs.map(loadApp))).filter((a): a is App => !!a);
  const pairs = [];
  for (let i = 0; i < apps.length; i++) for (let j = i + 1; j < apps.length; j++) {
    if (fresh.length && !fresh.includes(apps[i].slug) && !fresh.includes(apps[j].slug)) continue;
    pairs.push(compare(apps[i], apps[j]));
  }
  pairs.sort((x, y) => y.score - x.score);
  const scores = pairs.map((p) => p.score).sort((x, y) => x - y);
  const q = (k: number) => (scores.length ? scores[Math.min(scores.length - 1, Math.floor(k * scores.length))] : 0);
  const avg = scores.length ? scores.reduce((s, v) => s + v, 0) / scores.length : 0;
  // what most apps share
  const share = (pick: (a: App) => string[]) => {
    const c = new Map<string, number>();
    for (const a of apps) for (const v of new Set(pick(a))) c.set(v, (c.get(v) ?? 0) + 1);
    return [...c].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([v, n]) => `${v} (${n})`).join(', ');
  };
  const lines = [
    `# App sameness — ${apps.length} apps, ${pairs.length} pairs${fresh.length ? ` (new: ${fresh.join(', ')})` : ''}`,
    '',
    `Weights: declared ${WEIGHTS.declared}, structure ${WEIGHTS.structure}, body ${WEIGHTS.body}, picture ${WEIGHTS.picture} (a missing layer drops out). With pictures: ${apps.filter((a) => a.pictures.length).length}/${apps.length}.`,
    `Mean ${avg.toFixed(3)}, median ${q(0.5).toFixed(2)}, 90th percentile ${q(0.9).toFixed(2)}, most alike ${f2(scores.at(-1))}; ${pairs.filter((p) => p.score >= bar).length} pair(s) at ${bar} or more.`,
    '',
    '## Most alike pairs',
    '',
    '| Pair | Score | Declared (library · palette · fonts · styles) | Structure (seed · presets · elements) | Body (per kind of page) | Picture |',
    '|---|---|---|---|---|---|',
    ...pairs.slice(0, 20).map((p) => `| ${p.a} × ${p.b} | **${p.score.toFixed(2)}** | ${f2(p.declared.score)} (${f2(p.declared.lib)} · ${f2(p.declared.pal)} · ${f2(p.declared.fonts)} · ${f2(p.declared.styles)}) | ${f2(p.structure.score)} (${f2(p.structure.seed)} · ${f2(p.structure.presets)} · ${f2(p.structure.els)}) | ${f2(p.body.score)} (${Object.entries(p.body.kinds).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · ')}) | ${f2(p.picture.score)} |`),
    '',
    '## What most apps share',
    '',
    `- library look: ${share((a) => (a.library ? [a.library] : []))}`,
    `- heading face: ${share((a) => [a.fonts[0]])}`,
    `- named styles: ${share((a) => [...a.styles])}`,
    `- staff frame (navigation): ${share((a) => [a.seed.navigation ?? ''])}`,
    `- home: ${share((a) => [a.seed.workHome ?? a.seed.home ?? ''])}`,
    `- page header preset: ${share((a) => [a.presets.pageHeader ?? ''])}`,
    `- elements used: ${share((a) => [...a.elements])}`,
  ];
  writeFileSync(path.join(out, 'app-sameness.md'), `${lines.join('\n')}\n`);
  writeFileSync(path.join(out, 'app-sameness.json'), JSON.stringify({ apps: apps.map((a) => ({ slug: a.slug, library: a.library, fonts: a.fonts, elements: [...a.elements], seed: a.seed, shots: a.shots })), mean: avg, median: q(0.5), p90: q(0.9), pairs }, null, 2));
  console.log(`${apps.length} apps, ${pairs.length} pairs — mean ${avg.toFixed(3)}, median ${q(0.5).toFixed(2)}, p90 ${q(0.9).toFixed(2)}, max ${f2(scores.at(-1))} → ${path.join(out, 'app-sameness.md')}`);
}

if (import.meta.main) await main();
