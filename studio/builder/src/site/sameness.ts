/**
 * How alike Studio's websites are, measured pair by pair. Each pair gets a 0–1 sameness score (1: the same site), the
 * weighted mean of up to four layers, so a high score can be traced to where the sameness comes from:
 *
 *   declared  what the design says it is: the 9-axis fingerprint (direction.json), the font pair, the palette (ΔE of
 *             canvas / ink / accent in look.json), the corner radius, and the same library design or family;
 *   planned   what was planned: the home page's section kinds in order (edit distance), every page's section kinds as
 *             a bag (cosine), the share of ready-made blocks;
 *   layout    the home page as drawn in a browser (site-e2e.ts layout/<case>.json): the header, every band and the
 *             footer as tokens (dark or light, where the picture sits, alignment, columns, height), in order;
 *   picture   the home page's first screen (shots/<case>/home-fold.png): a 32×20 grey thumbnail (where the masses
 *             are) and a colour histogram.
 *
 * Without a campaign it reads site-specs/ only (declared + planned: no browser, no model).
 *
 *   bun studio/builder/src/site/sameness.ts [--campaign=studio-data/campaign/<date>/sites] [--sites=a,b|--recent=N|--all]
 *     [--out=<dir>] [--judge=N] [--flag=0.7]
 *
 * --judge=N: the N most alike pairs that have pictures go, names hidden, to a vision model that says whether they look
 * like the same template. Writes <out>/sameness.json and <out>/sameness.md.
 */
process.env.STUDIO_EVENTS = 'off';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import sharp from 'sharp';
import { z } from 'zod';
import { def, reply, run, type Agent } from '../agent.ts';
import { model } from '../models.ts';
import { hexLab } from '../design-seed.ts';
import { AXES, different, isFingerprint, type Axis, type Fingerprint } from './axes.ts';

const AXIS_NAMES = Object.keys(AXES) as Axis[];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const flag = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const has = (k: string) => process.argv.includes(`--${k}`);
const SPECS = path.join(ROOT, 'site-specs');

/** How much each layer counts in a pair's score (a missing layer drops out and the rest are scaled up). */
export const WEIGHTS = { declared: 0.25, planned: 0.25, layout: 0.25, picture: 0.25 } as const;
type LayerName = keyof typeof WEIGHTS;

type Band = { role: string; h: number; dark: boolean; align: string; media: number; mediaAt: string; cols: number; headingPx: number };
type Layout = { bands: Band[]; fonts: string[]; radius: number };

export type Site = {
  name: string;
  slug: string;
  fingerprint: Fingerprint | null;
  fonts: { heading: string; body: string } | null;
  palette: { canvas?: string; ink?: string; accent?: string } | null;
  radius: number | null;
  design: string | null;
  home: string[];
  kinds: Map<string, number>;
  blockShare: number;
  ending: string | null;
  layout: Layout | null;
  picture: { grey: number[]; hist: number[] } | null;
  fold: string | null;
};

const readJson = (f: string) => { try { return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null; } catch { return null; } };

/** A site as its plan folder (and, from a campaign, its measured layout and pictures) describes it. */
async function load(name: string, slug: string, campaign?: string): Promise<Site | null> {
  const dir = path.join(SPECS, slug);
  const direction = readJson(path.join(dir, 'direction.json'));
  const look = readJson(path.join(dir, 'look.json'));
  const plan = readJson(path.join(dir, 'plan.json'));
  if (!plan && !look) return null;
  const pages = (plan?.pages ?? []) as { key: string; path: string; sections?: { kind: string; block?: unknown }[] }[];
  const home = pages.find((p) => p.path === '/') ?? pages[0];
  const kinds = new Map<string, number>();
  let sections = 0;
  let blocks = 0;
  for (const p of pages) for (const s of p.sections ?? []) { kinds.set(s.kind, (kinds.get(s.kind) ?? 0) + 1); sections++; if (s.block) blocks++; }
  const prepared = readJson(path.join(dir, 'brief.json'))?.prepared;
  const layout = campaign ? (readJson(path.join(campaign, 'layout', `${name}.json`)) as Layout | null) : null;
  const fold = campaign && existsSync(path.join(campaign, 'shots', name, 'home-fold.png')) ? path.join(campaign, 'shots', name, 'home-fold.png') : null;
  return {
    name,
    slug,
    fingerprint: isFingerprint(direction?.fingerprint) ? direction.fingerprint : null,
    fonts: look?.type?.heading ? { heading: String(look.type.heading), body: String(look.type.body ?? '') } : null,
    palette: look?.palette?.light ?? null,
    radius: typeof look?.shape?.radius === 'number' ? look.shape.radius : null,
    // the saved design it reuses, else the family it was drawn from (an invented one is its own)
    design: prepared?.library?.id ?? (direction?.family && !String(direction.family).startsWith('invented-') ? String(direction.family) : null),
    home: (home?.sections ?? []).map((s) => s.kind),
    kinds,
    blockShare: sections ? blocks / sections : 0,
    ending: home?.sections?.length ? home.sections[home.sections.length - 1].kind : null,
    layout,
    picture: fold ? await pictureOf(fold) : null,
    fold,
  };
}

async function pictureOf(file: string) {
  const grey = [...(await sharp(file).resize(32, 20, { fit: 'fill' }).greyscale().raw().toBuffer())];
  const rgb = await sharp(file).resize(64, 40, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const hist = new Array(64).fill(0);
  for (let i = 0; i < rgb.length; i += 3) hist[(rgb[i] >> 6) * 16 + (rgb[i + 1] >> 6) * 4 + (rgb[i + 2] >> 6)]++;
  const total = rgb.length / 3;
  return { grey, hist: hist.map((x) => x / total) };
}

/* ---------- the layers (each 0–1, 1 = the same) ---------- */

/** 1 − the edit distance between two sequences over the longer one's length. */
export function seqSimilar(a: string[], b: string[]): number {
  if (!a.length && !b.length) return 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[a.length][b.length] / Math.max(a.length, b.length);
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, v] of a) { dot += v * (b.get(k) ?? 0); na += v * v; }
  for (const v of b.values()) nb += v * v;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const deltaE = (x?: string, y?: string) => {
  const a = x ? hexLab(x) : null;
  const b = y ? hexLab(y) : null;
  return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : null;
};

/** A weighted mean of the parts that could be measured (null when none could). */
function mean(parts: [number | null, number][]): number | null {
  const got = parts.filter(([v]) => v !== null) as [number, number][];
  const w = got.reduce((s, [, x]) => s + x, 0);
  return w ? got.reduce((s, [v, x]) => s + v * x, 0) / w : null;
}

function declared(a: Site, b: Site) {
  const fp = a.fingerprint && b.fingerprint ? 1 - different(a.fingerprint, b.fingerprint) / AXIS_NAMES.length : null;
  const font = a.fonts && b.fonts ? (a.fonts.heading === b.fonts.heading ? 0.5 : 0) + (a.fonts.body === b.fonts.body ? 0.5 : 0) : null;
  const des = (['canvas', 'ink', 'accent'] as const).map((k) => deltaE(a.palette?.[k], b.palette?.[k])).filter((x): x is number => x !== null);
  const palette = des.length ? 1 - Math.min(1, des.reduce((s, x) => s + x, 0) / des.length / 60) : null;
  const radius = a.radius !== null && b.radius !== null ? 1 - Math.min(1, Math.abs(a.radius - b.radius) / 16) : null;
  const design = a.design && b.design ? (a.design === b.design ? 1 : 0) : null;
  return { score: mean([[fp, 0.45], [font, 0.15], [palette, 0.15], [radius, 0.05], [design, 0.2]]), fp, font, palette, radius, design };
}

function planned(a: Site, b: Site) {
  if (!a.home.length || !b.home.length) return { score: null, home: null, kinds: null, blocks: null };
  const home = seqSimilar(a.home, b.home);
  const kinds = cosine(a.kinds, b.kinds);
  const blocks = 1 - Math.abs(a.blockShare - b.blockShare);
  return { score: mean([[home, 0.5], [kinds, 0.35], [blocks, 0.15]]), home, kinds, blocks };
}

/** A band as a word: tone, where the picture sits, alignment, columns, and how tall (under a screen, a screen, more). */
const token = (x: Band) => `${x.role[0]}:${x.dark ? 'D' : 'L'}:${x.mediaAt}:${x.align}:${Math.min(4, x.cols)}:${x.h < 0.6 ? 's' : x.h < 1.2 ? 'm' : 'l'}`;

function layout(a: Site, b: Site) {
  if (!a.layout?.bands.length || !b.layout?.bands.length) return { score: null, bands: null, header: null, footer: null, first: null };
  const ta = a.layout.bands.map(token);
  const tb = b.layout.bands.map(token);
  const bands = seqSimilar(ta, tb);
  const headerOf = (s: Site) => s.layout!.bands.find((x) => x.role === 'header');
  const footerOf = (s: Site) => [...s.layout!.bands].reverse().find((x) => x.role === 'footer');
  const same = (x?: Band, y?: Band) => (x && y ? (token(x) === token(y) ? 1 : x.dark === y.dark && x.cols === y.cols ? 0.5 : 0) : null);
  // the first screen weighs most: what a visitor compares
  const firstOf = (s: Site) => s.layout!.bands.find((x) => x.role === 'band');
  const first = same(firstOf(a), firstOf(b));
  return { score: mean([[bands, 0.5], [first, 0.3], [same(headerOf(a), headerOf(b)), 0.1], [same(footerOf(a), footerOf(b)), 0.1]]), bands, header: same(headerOf(a), headerOf(b)), footer: same(footerOf(a), footerOf(b)), first };
}

function picture(a: Site, b: Site) {
  if (!a.picture || !b.picture) return { score: null, masses: null, colours: null };
  // where the light and dark masses are: correlation of the two grey thumbnails, mapped to 0–1
  const norm = (v: number[]) => { const m = v.reduce((s, x) => s + x, 0) / v.length; const sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length) || 1; return v.map((x) => (x - m) / sd); };
  const ga = norm(a.picture.grey);
  const gb = norm(b.picture.grey);
  const r = ga.reduce((s, x, i) => s + x * gb[i], 0) / ga.length;
  const masses = (r + 1) / 2;
  const colours = a.picture.hist.reduce((s, x, i) => s + Math.min(x, b.picture!.hist[i]), 0);
  return { score: 0.6 * masses + 0.4 * colours, masses, colours };
}

export function compare(a: Site, b: Site) {
  const layers = { declared: declared(a, b), planned: planned(a, b), layout: layout(a, b), picture: picture(a, b) };
  const score = mean((Object.keys(WEIGHTS) as LayerName[]).map((k) => [layers[k].score, WEIGHTS[k]]));
  return { a: a.name, b: b.name, score, layers };
}

/* ---------- the blind judge ---------- */

type Judgement = { verdict: string; score: number; shared: string[] };
async function judge(a: Site, b: Site): Promise<Judgement | null> {
  let got = null as Judgement | null;
  const t = tool('judge', 'Record your judgement (call once).', {
    verdict: z.enum(['same template', 'same designer', 'related', 'unrelated']),
    score: z.number().min(0).max(10).describe('10: the same template with other words and photos; 0: nothing in common'),
    shared: z.array(z.string()).describe('the visible layout and style traits both share'),
  }, async (r) => { got = r as Judgement; return reply('ok'); });
  const img = async (f: string) => ({ mediaType: 'image/jpeg' as const, data: (await sharp(f).resize({ width: 900, fit: 'inside' }).jpeg({ quality: 72 }).toBuffer()).toString('base64') });
  const agent: Agent = {
    name: 'sameness-judge',
    model: model('PLAN'),
    system: 'You are a senior web designer. You see the first screen of two websites for two different businesses. Ignore the words, the photos\' subjects and the brand names. Judge only the design: would a visitor think these come from the same template or the same designer? Name the layout and style traits both share. Then call the judge tool once.',
    tools: [def(t)],
    maxTurns: 4,
    endAfter: (n) => n === 'judge',
    images: [await img(a.fold!), await img(b.fold!)],
  };
  try { await run(agent, 'Site 1 is the first picture, site 2 the second. Judge them now with the judge tool.', `sameness-${a.name}-${b.name}`); } catch { /* left unjudged */ }
  return got;
}

/* ---------- the report ---------- */

const pct = (v: number | null | undefined) => (typeof v === 'number' ? v.toFixed(2) : '–');

function traits(sites: Site[]) {
  const count = (f: (s: Site) => string | null) => {
    const m = new Map<string, number>();
    for (const s of sites) { const k = f(s); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m.entries()].sort((x, y) => y[1] - x[1]);
  };
  const rows: [string, [string, number][]][] = [
    ...AXIS_NAMES.map((ax) => [`fingerprint · ${ax}`, count((s) => s.fingerprint?.[ax] ?? null)] as [string, [string, number][]]),
    ['heading font', count((s) => s.fonts?.heading ?? null)],
    ['font pair', count((s) => (s.fonts ? `${s.fonts.heading} + ${s.fonts.body}` : null))],
    ['home opens with', count((s) => s.home[0] ?? null)],
    ['home ends with', count((s) => s.ending)],
    ['library design / family', count((s) => s.design)],
    ['first band (drawn)', count((s) => { const f = s.layout?.bands.find((x) => x.role === 'band'); return f ? token(f) : null; })],
    ['header (drawn)', count((s) => { const f = s.layout?.bands.find((x) => x.role === 'header'); return f ? token(f) : null; })],
    ['footer (drawn)', count((s) => { const f = [...(s.layout?.bands ?? [])].reverse().find((x) => x.role === 'footer'); return f ? token(f) : null; })],
  ];
  return rows.filter(([, c]) => c.length).map(([name, c]) => ({ name, top: c.slice(0, 3).map(([k, n]) => ({ value: k, n, share: n / sites.length })) }));
}

async function main() {
  const campaign = flag('campaign') ? path.resolve(flag('campaign')!) : undefined;
  const out = path.resolve(flag('out') ?? campaign ?? path.join(ROOT, 'studio-data', 'sameness', new Date().toISOString().slice(0, 10)));
  const at = Number(flag('flag') ?? 0.7);
  mkdirSync(out, { recursive: true });

  // which sites: a campaign's cases (name = case id), or named plan folders, or the latest N, or every one
  let named: { name: string; slug: string }[];
  if (campaign) {
    named = readdirSync(campaign).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(campaign, f))).filter((r) => r?.id && r?.slug).map((r) => ({ name: r.id as string, slug: r.slug as string }));
  } else if (flag('sites')) {
    named = flag('sites')!.split(',').map((s) => ({ name: s, slug: s }));
  } else {
    const all = readdirSync(SPECS).filter((s) => existsSync(path.join(SPECS, s, 'plan.json'))).sort((x, y) => statSync(path.join(SPECS, y, 'plan.json')).mtimeMs - statSync(path.join(SPECS, x, 'plan.json')).mtimeMs);
    named = (has('all') ? all : all.slice(0, Number(flag('recent') ?? 20))).map((s) => ({ name: s, slug: s }));
  }
  let sites = (await Promise.all(named.map((n) => load(n.name, n.slug, campaign)))).filter((s): s is Site => !!s);
  if (sites.length < 2) throw new Error(`need two or more sites, found ${sites.length}`);

  // a site against itself must score 1: the measure's own check (on a site with something to measure)
  const empty = sites.filter((s) => compare(s, s).score === null);
  if (empty.length) console.log(`nothing to measure in ${empty.length} site(s), left out: ${empty.map((s) => s.name).join(', ')}`);
  sites = sites.filter((s) => !empty.includes(s));
  if (sites.length < 2) throw new Error(`need two or more measurable sites, found ${sites.length}`);
  const self = compare(sites[0], sites[0]).score ?? 0;
  if (self < 0.99) throw new Error(`a site against itself scores ${self.toFixed(3)}, not 1: the measure is broken`);

  const pairs: ReturnType<typeof compare>[] = [];
  for (let i = 0; i < sites.length; i++) for (let j = i + 1; j < sites.length; j++) pairs.push(compare(sites[i], sites[j]));
  pairs.sort((x, y) => (y.score ?? 0) - (x.score ?? 0));
  const scores = pairs.map((p) => p.score ?? 0).sort((x, y) => x - y);
  const q = (f: number) => scores[Math.min(scores.length - 1, Math.floor(f * scores.length))];
  const nearest = sites.map((s) => {
    const mine = pairs.filter((p) => p.a === s.name || p.b === s.name);
    const top = mine[0];
    return { site: s.name, nearest: top ? (top.a === s.name ? top.b : top.a) : null, score: top?.score ?? null };
  });
  const flagged = pairs.filter((p) => (p.score ?? 0) >= at);

  // the blind judge, on the most alike pairs that have pictures
  const judged: Record<string, unknown>[] = [];
  const nJudge = Number(flag('judge') ?? 0);
  if (nJudge > 0) {
    const byName = new Map(sites.map((s) => [s.name, s]));
    for (const p of pairs.filter((x) => byName.get(x.a)?.fold && byName.get(x.b)?.fold).slice(0, nJudge)) {
      const j = await judge(byName.get(p.a)!, byName.get(p.b)!);
      judged.push({ a: p.a, b: p.b, score: p.score, judge: j });
      console.log(`judged ${p.a} × ${p.b}: ${j ? `${j.verdict} ${j.score}/10` : 'no answer'}`);
    }
  }

  const shared = traits(sites);
  const summary = { sites: sites.length, pairs: pairs.length, layers: Object.fromEntries((Object.keys(WEIGHTS) as LayerName[]).map((k) => [k, sites.filter((s) => (k === 'declared' ? s.fingerprint || s.fonts : k === 'planned' ? s.home.length : k === 'layout' ? s.layout : s.picture)).length])), median: q(0.5), p90: q(0.9), max: scores[scores.length - 1], flagAt: at, flagged: flagged.length, weights: WEIGHTS };
  writeFileSync(path.join(out, 'sameness.json'), `${JSON.stringify({ summary, nearest, pairs, traits: shared, judged }, null, 2)}\n`);

  const names = sites.map((s) => s.name);
  const cell = (a: string, b: string) => (a === b ? '·' : pct(pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a))?.score));
  const md = [
    `# Website sameness — ${sites.length} sites, ${pairs.length} pairs`,
    '',
    `Score 0–1 (1 = the same site): ${Object.entries(WEIGHTS).map(([k, v]) => `${k} ${v}`).join(', ')}; a missing layer drops out. Layers measured: ${Object.entries(summary.layers).map(([k, v]) => `${k} ${v}/${sites.length}`).join(', ')}.`,
    `Median pair ${pct(summary.median)}, 90th percentile ${pct(summary.p90)}, most alike ${pct(summary.max)}; ${flagged.length} pair(s) at ${at} or more.`,
    '',
    '## Most alike pairs',
    '',
    '| Pair | Score | Declared (fingerprint · fonts · palette · same design) | Planned (home order · section kinds) | Layout (bands · first screen) | Picture (masses · colours) |',
    '|---|---|---|---|---|---|',
    ...pairs.slice(0, 20).map((p) => `| ${p.a} × ${p.b} | **${pct(p.score)}** | ${pct(p.layers.declared.score)} (${pct(p.layers.declared.fp)} · ${pct(p.layers.declared.font)} · ${pct(p.layers.declared.palette)} · ${pct(p.layers.declared.design)}) | ${pct(p.layers.planned.score)} (${pct(p.layers.planned.home)} · ${pct(p.layers.planned.kinds)}) | ${pct(p.layers.layout.score)} (${pct(p.layers.layout.bands)} · ${pct(p.layers.layout.first)}) | ${pct(p.layers.picture.score)} (${pct(p.layers.picture.masses)} · ${pct(p.layers.picture.colours)}) |`),
    '',
    ...(judged.length ? ['## Blind judge (first screens, names hidden)', '', '| Pair | Score | Verdict | Shared |', '|---|---|---|---|', ...judged.map((j: any) => `| ${j.a} × ${j.b} | ${pct(j.score)} | ${j.judge ? `${j.judge.verdict} (${j.judge.score}/10)` : '–'} | ${(j.judge?.shared ?? []).join(' · ')} |`), ''] : []),
    '## What most sites share',
    '',
    '| Trait | Most common | Share |',
    '|---|---|---|',
    ...shared.map((t) => `| ${t.name} | ${t.top.map((x) => `${x.value} (${x.n})`).join(', ')} | ${Math.round(t.top[0].share * 100)}% |`),
    '',
    '## Nearest neighbour of each site',
    '',
    ...nearest.map((n) => `- ${n.site} → ${n.nearest ?? '–'} (${pct(n.score)})`),
    '',
    ...(sites.length <= 16 ? ['## Matrix', '', `| | ${names.join(' | ')} |`, `|---|${names.map(() => '---').join('|')}|`, ...names.map((a) => `| ${a} | ${names.map((b) => cell(a, b)).join(' | ')} |`), ''] : []),
  ];
  writeFileSync(path.join(out, 'sameness.md'), `${md.join('\n')}\n`);
  console.log(`${sites.length} sites, ${pairs.length} pairs — median ${pct(summary.median)}, p90 ${pct(summary.p90)}, max ${pct(summary.max)}, ${flagged.length} flagged → ${path.join(out, 'sameness.md')}`);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
