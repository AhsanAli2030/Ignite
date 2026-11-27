/**
 * Does what Studio built use the elements the business needs? A case names what its business needs (`expect`: capabilities such as
 * `booking`, `map`, `gallery`); each capability is met by any of a few kit elements (an app's view elements, `el` in its manifest) or
 * kit pieces (a website's imports from `@/kit`). The score of a case is the share of its capabilities met; no browser, no model.
 *
 *   bun studio/builder/src/fit-check.ts --kind=app|site --cases=<cases.json> (--results=<e2e out dir> | --map=caseId:slug,…) [--out=<file.md>]
 *
 * `--results`: a campaign's result files (<dir>/<case>.json, written by studio-e2e.ts or site-e2e.ts) say which project each case made.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const flag = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');

/** An app's capabilities, each met by any of these elements (tools/modctl/src/app/views/widgets.ts). */
export const APP_CAPS: Record<string, { label: string; els: string[] }> = {
  booking: { label: 'Book a time', els: ['calendar', 'slotPicker', 'schedule', 'availabilityGrid', 'recurrence'] },
  capacity: { label: 'Places and who is coming', els: ['meter', 'counter', 'avatars'] },
  attendance: { label: 'Attendance over time', els: ['chart', 'figures', 'leaderboard'] },
  handIn: { label: 'Hand work in', els: ['upload', 'fileInput', 'attachments'] },
  marking: { label: 'Mark and give feedback', els: ['rating', 'comments', 'formRenderer'] },
  rewards: { label: 'Rewards and stickers', els: ['reactions', 'leaderboard', 'rating', 'emojiPicker', 'gallery'] },   // a sticker book is a gallery
  approval: { label: 'Approvals in steps, with a trail', els: ['steps', 'activityLog', 'timeline', 'rowActions'] },
  money: { label: 'Amounts and totals', els: ['priceSummary', 'document', 'figures', 'chart'] },
  map: { label: 'Places on a map', els: ['map', 'locationReporter'] },
  tracking: { label: 'Where an order is', els: ['timeline', 'activityLog', 'steps', 'locationReporter'] },
  proof: { label: 'Proof of delivery', els: ['signaturePad', 'upload', 'fileInput', 'attachments', 'scanner'] },
  invoices: { label: 'Invoices', els: ['document', 'priceSummary', 'pdfViewer'] },
  notes: { label: 'Notes on a record', els: ['richText', 'prose', 'comments', 'attachments'] },
  board: { label: 'Work on a board', els: ['board', 'gantt', 'splitView'] },
  conversation: { label: 'Messages about a record', els: ['thread', 'comments', 'chat'] },
  photos: { label: 'Photos of the problem', els: ['attachments', 'upload', 'fileInput', 'gallery', 'sketch'] },
  visits: { label: 'Schedule a visit', els: ['schedule', 'calendar', 'slotPicker', 'availabilityGrid'] },
};

/** A website's capabilities, each met by any of these kit pieces (studio/sitekit/src/kit/index.ts). */
export const SITE_CAPS: Record<string, { label: string; kit: string[] }> = {
  menu: { label: 'A menu or price list', kit: ['PriceTable', 'DataTable', 'FeatureList', 'Tabs'] },
  events: { label: 'Upcoming dates', kit: ['Timeline', 'Countdown', 'DataTable', 'Tabs'] },
  map: { label: 'Where to find us', kit: ['MapEmbed', 'MapBlock'] },
  gallery: { label: 'A gallery', kit: ['GalleryGrid', 'Lightbox', 'Carousel', 'ReelGallery', 'VideoMosaic', 'Carousel3D'] },
  team: { label: 'The team', kit: ['TeamGrid'] },
  pricing: { label: 'Prices', kit: ['PriceTable', 'CompareTable', 'DataTable'] },
  testimonials: { label: 'What people say', kit: ['Testimonials'] },
  process: { label: 'How it works', kit: ['StickySteps', 'Timeline'] },
  beforeAfter: { label: 'Before and after', kit: ['ImageCompare'] },
  faq: { label: 'Questions answered', kit: ['Accordion', 'FaqList'] },
  timetable: { label: 'A timetable', kit: ['DataTable', 'Tabs', 'Timeline'] },
};

type Case = { id: string; expect?: string[] };
const read = <T>(f: string): T | null => { try { return JSON.parse(readFileSync(f, 'utf8')) as T; } catch { return null; } };

function elsOf(node: unknown, out: Set<string>) {
  if (Array.isArray(node)) { for (const n of node) elsOf(n, out); return; }
  if (!node || typeof node !== 'object') return;
  const o = node as Record<string, unknown>;
  if (typeof o.el === 'string') out.add(o.el);
  for (const v of Object.values(o)) if (v && typeof v === 'object') elsOf(v, out);
}

/** The kit elements an app's pages use (every `el` of its views). */
export function appElements(slug: string): Set<string> | null {
  const m = read<any>(path.join(ROOT, 'specs', slug, `${slug}.manifest.json`));
  if (!m?.frontend) return null;
  const out = new Set<string>();
  for (const p of m.frontend.pages ?? []) elsOf(p.view, out);
  elsOf(m.frontend.views, out);
  return out;
}

/** The kit pieces a website's code imports from `@/kit`. */
export function siteKit(slug: string): Set<string> | null {
  const src = path.join(ROOT, 'gen-sites', slug, 'src');
  if (!existsSync(src)) return null;
  const out = new Set<string>();
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = path.join(d, f);
      if (f === 'kit' && d === src) continue;
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx?|jsx?)$/.test(f)) for (const m of readFileSync(p, 'utf8').matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]@\/kit[^'"]*['"]/g)) for (const n of m[1].split(',')) out.add(n.trim().split(/\s+as\s+/)[0].trim());
    }
  };
  walk(src);
  out.delete('');
  return out;
}

export function fit(kind: 'app' | 'site', c: Case, slug: string) {
  const used = kind === 'app' ? appElements(slug) : siteKit(slug);
  if (!used) return null;
  const caps = (c.expect ?? []).map((k) => {
    const cap = kind === 'app' ? APP_CAPS[k] : SITE_CAPS[k];
    if (!cap) return { k, label: k, by: [] as string[], unknown: true };
    const by = (kind === 'app' ? (cap as { els: string[] }).els : (cap as { kit: string[] }).kit).filter((e) => used.has(e));
    return { k, label: cap.label, by };
  });
  const met = caps.filter((x) => x.by.length).length;
  return { id: c.id, slug, score: caps.length ? met / caps.length : 1, caps, used: [...used].sort() };
}

if (import.meta.main) {
  const kind = (flag('kind') ?? 'app') as 'app' | 'site';
  const cases = read<Case[]>(path.resolve(flag('cases') ?? '')) ?? [];
  const slugs = new Map<string, string>();
  for (const x of (flag('map') ?? '').split(',').filter(Boolean)) { const [id, slug] = x.split(':'); slugs.set(id, slug); }
  const results = flag('results');
  if (results) for (const c of cases) { const r = read<{ slug?: string }>(path.join(path.resolve(results), `${c.id}.json`)); if (r?.slug && !slugs.has(c.id)) slugs.set(c.id, r.slug); }
  const rows = cases.flatMap((c) => { const s = slugs.get(c.id); const f = s ? fit(kind, c, s) : null; return f ? [f] : []; });
  const mean = rows.length ? rows.reduce((s, r) => s + r.score, 0) / rows.length : 0;
  const lines = [
    `# ${kind === 'app' ? 'App' : 'Website'} element fit — ${rows.length} case(s), mean ${(mean * 100).toFixed(0)}%`,
    '',
    '| Case | Project | Fit | Needed → met by |',
    '|---|---|---|---|',
    ...rows.map((r) => `| ${r.id} | ${r.slug} | ${(r.score * 100).toFixed(0)}% | ${r.caps.map((x) => `${x.label}: ${x.by.length ? x.by.join(', ') : '**missing**'}`).join(' · ')} |`),
  ];
  const out = flag('out');
  if (out) writeFileSync(path.resolve(out), `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
}
