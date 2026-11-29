/**
 * The words and demo data Studio's products share: phrases, headlines, button labels and made-up people that come back
 * across products for different businesses. A person reading two sites notices "Crafted with care" twice long before they
 * notice a shared grid, so this is the other half of the blind judge (similarity-judge.ts).
 *
 *   bun studio/builder/src/similarity-words.ts --bundles=<dir>[,<dir>…] --roots=<repo>[,<repo>…] --out=<dir> [--min=3]
 *
 * Each bundle's meta.json names its kind and slug; its text is read from the first root that has it:
 *   site: gen-sites/<slug>/src/{sections,components,app} (JSX text and sentence-like strings)
 *   app:  specs/<slug>/<slug>.manifest.json (every sentence-like string) and specs/<slug>/seed/*.json (people, records)
 * Brand words (any word of 4+ letters inside the slug), numbers, emails and links are masked before comparing.
 * Writes <out>/words.json and <out>/words.md.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const flag = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
type Meta = { id: string; kind: 'site' | 'app'; set: string; trade?: string; slug?: string };

function walk(dir: string, ext: RegExp, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (ext.test(f)) out.push(p);
  }
  return out;
}

const looksLikeClasses = (s: string) => /(^|\s)(-?[a-z]+:)|\[|(^|\s)-?(p|m|px|py|pt|pb|mx|my|text|bg|flex|grid|w|h|gap|rounded|border|font|items|justify|col|row|inset|top|left|z|max|min|leading|tracking|shadow|ring|aspect|object|translate|opacity|duration|ease)-/.test(s) || (/^[a-z0-9_\s-]+$/.test(s) && /-/.test(s));
const sentenceLike = (s: string) => {
  const t = s.trim();
  if (t.length < 6 || t.length > 400) return false;
  if (!/\s/.test(t) || !/[A-Za-z]{2,}/.test(t)) return false;
  if (/^(https?:|\/|@|#|unsplash:|video:|pixabay:|mailto:|tel:)/.test(t)) return false;
  if (/[{}<>=;]|=>/.test(t)) return false;
  if (looksLikeClasses(t)) return false;
  return /[A-Z]/.test(t[0]) || /[.!?…:]$/.test(t) || t.split(/\s+/).length >= 3;
};

/** Visible-ish words of a generated site's own sections. */
function siteText(root: string): string[] {
  const out: string[] = [];
  for (const f of ['sections', 'components', 'app'].flatMap((d) => walk(path.join(root, 'src', d), /\.tsx?$/))) {
    if (/studio-|layout\.tsx|not-found|\/api\//.test(f)) continue;
    const src = readFileSync(f, 'utf8').replace(/className=("[^"]*"|\{`[^`]*`\})/g, '').replace(/^import .*$/gm, '');
    for (const m of src.matchAll(/>([^<>{}]+)</g)) if (sentenceLike(m[1].replace(/\s+/g, ' '))) out.push(m[1].replace(/\s+/g, ' ').trim());
    for (const m of src.matchAll(/'([^'\\\n]{6,400})'|"([^"\\\n]{6,400})"|`([^`\\]{6,400})`/g)) { const v = m[1] ?? m[2] ?? m[3]; if (v && !v.includes('${') && sentenceLike(v)) out.push(v.trim()); }
  }
  return out;
}

/** Sentence-like strings of an app's manifest, and its demo records. */
function appText(dir: string, slug: string): { text: string[]; people: string[]; records: string[] } {
  const text: string[] = [];
  const people: string[] = [];
  const records: string[] = [];
  const strings = (v: unknown, into: string[], key = '') => {
    if (typeof v === 'string') { if (sentenceLike(v) && !/^(id|key|path|icon|role|name|type|kind|class|style|use|model|field|ref|api|route|to|href|src|image|photo)$/i.test(key)) into.push(v.trim()); }
    else if (Array.isArray(v)) v.forEach((x) => strings(x, into, key));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) strings(x, into, k);
  };
  try { strings(JSON.parse(readFileSync(path.join(dir, `${slug}.manifest.json`), 'utf8')).frontend ?? {}, text); } catch { /* no manifest */ }
  for (const f of walk(path.join(dir, 'seed'), /\.json$/)) {
    let data: unknown;
    try { data = JSON.parse(readFileSync(f, 'utf8')); } catch { continue; }
    const visit = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v === 'object') {
        const o = v as Record<string, unknown>;
        if (typeof o.firstName === 'string' && typeof o.lastName === 'string') people.push(`${o.firstName} ${o.lastName}`);
        for (const [k, x] of Object.entries(o)) {
          if (typeof x === 'string' && /^(title|name|label|subject|headline|summary)$/i.test(k) && x.split(/\s+/).length >= 2) records.push(x);
          if (typeof x === 'string' && /^(fullName|customerName|clientName|patientName|memberName|contactName)$/.test(k)) people.push(x);
          if (typeof x === 'string' && /^(description|notes|note|message|body|bio|comment|details)$/i.test(k) && sentenceLike(x)) text.push(x);
          if (typeof x === 'object') visit(x);
        }
      }
    };
    visit(data);
  }
  return { text, people, records };
}

const STOP = new Set('a an the and or of to in on for with at by from is are be your you our we it this that as into'.split(' '));
const TRIVIAL = [/^(sign|log) (in|out|up)/, /^save( changes)?$/, /^(cancel|delete|edit|back|next|continue|search|submit)$/, /^forgot (your )?password/, /^(email|password)( address)?$/];

function mask(s: string, brand: string[]): string {
  let t = s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  t = t.replace(/\S+@\S+/g, ' ⟨email⟩ ').replace(/https?:\S+/g, ' ⟨link⟩ ').replace(/[£$€]?\d[\d,.:]*\s*(%|am|pm|k|m)?/g, ' ⟨n⟩ ');
  for (const b of brand) t = t.replace(new RegExp(`\\b${b}\\w*\\b`, 'g'), '⟨brand⟩');
  return t.replace(/[^a-z⟨⟩' -]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function grams(s: string, min = 3, max = 6): string[] {
  const w = s.split(' ').filter(Boolean);
  const out: string[] = [];
  for (let n = min; n <= max; n++) for (let i = 0; i + n <= w.length; i++) {
    const g = w.slice(i, i + n);
    if (g.filter((x) => !STOP.has(x) && !x.startsWith('⟨')).length < 2) continue;
    out.push(g.join(' '));
  }
  return out;
}

function main() {
  const roots = flag('roots')!.split(',').map((r) => path.resolve(r));
  const out = path.resolve(flag('out')!);
  const min = Number(flag('min') ?? 3);
  mkdirSync(out, { recursive: true });
  const metas: Meta[] = [];
  for (const d of flag('bundles')!.split(',')) for (const b of readdirSync(d)) { try { metas.push(JSON.parse(readFileSync(path.join(d, b, 'meta.json'), 'utf8'))); } catch { /* not a bundle */ } }

  type Prod = Meta & { text: string[]; people: string[]; records: string[]; grams: Set<string>; lines: Set<string> };
  const prods: Prod[] = [];
  for (const m of metas) {
    if (!m.slug) { console.log(`${m.id}: no slug, words skipped`); continue; }
    const brand = m.slug.toLowerCase().replace(/studio\d*$/, '').match(/[a-z]{4,}/g) ?? [];
    // brand words: long dictionary-ish chunks of the slug (a slug is the brand run together)
    const brandWords = [m.slug.replace(/studio\d*$/, ''), ...brand].filter((x) => x.length >= 4);
    let got: { text: string[]; people: string[]; records: string[] } | null = null;
    for (const r of roots) {
      if (m.kind === 'site' && existsSync(path.join(r, 'gen-sites', m.slug, 'src'))) { got = { text: siteText(path.join(r, 'gen-sites', m.slug)), people: [], records: [] }; break; }
      if (m.kind === 'app' && existsSync(path.join(r, 'specs', m.slug))) { got = appText(path.join(r, 'specs', m.slug), m.slug); break; }
    }
    if (!got) { console.log(`${m.id}: source for ${m.slug} not found`); continue; }
    if (m.kind === 'site') got.people = got.text.flatMap((t) => [...t.matchAll(/\b([A-Z][a-z]{2,}) ([A-Z][a-z]{2,})\b/g)].map((x) => `${x[1]} ${x[2]}`));
    const masked = got.text.map((t) => mask(t, brandWords)).filter((t) => !TRIVIAL.some((r) => r.test(t)));
    prods.push({ ...m, ...got, grams: new Set(masked.flatMap((t) => grams(t))), lines: new Set(masked.filter((t) => t.split(' ').length >= 2 && t.split(' ').length <= 8)) });
    console.log(`${m.id}: ${got.text.length} strings, ${got.people.length} people, ${got.records.length} records`);
  }

  const share = (pick: (p: Prod) => Iterable<string>, minN: number) => {
    const m = new Map<string, Set<string>>();
    for (const p of prods) for (const g of new Set(pick(p))) { if (!m.has(g)) m.set(g, new Set()); m.get(g)!.add(p.id); }
    return [...m.entries()].filter(([, s]) => s.size >= minN).map(([g, s]) => ({ text: g, n: s.size, trades: new Set([...s].map((id) => prods.find((p) => p.id === id)?.trade ?? id)).size, products: [...s] })).sort((a, b) => b.n - a.n || b.text.length - a.text.length);
  };
  // phrases: drop a phrase when a longer one containing it is shared by as many products
  const phrases = share((p) => p.grams, min).slice(0, 600).filter((x, _, all) => !all.some((y) => y !== x && y.text.length > x.text.length && y.text.includes(x.text) && y.n >= x.n));
  const lines = share((p) => p.lines, Math.max(2, min - 1));
  const people = share((p) => p.people, 2);
  const records = share((p) => p.records.map((r) => r.toLowerCase()), 2);
  const byKind = (k: string) => prods.filter((p) => p.kind === k).length;
  const res = { products: prods.map((p) => ({ id: p.id, kind: p.kind, trade: p.trade, strings: p.text.length })), counts: { site: byKind('site'), app: byKind('app') }, phrases: phrases.slice(0, 120), lines: lines.slice(0, 80), people: people.slice(0, 60), records: records.slice(0, 60) };
  writeFileSync(path.join(out, 'words.json'), `${JSON.stringify(res, null, 2)}\n`);
  const tbl = (rows: { text: string; n: number; trades: number }[], k = 40) => ['| shared by | trades | text |', '|---|---|---|', ...rows.slice(0, k).map((r) => `| ${r.n} | ${r.trades} | ${r.text.replace(/\|/g, '/')} |`)].join('\n');
  writeFileSync(path.join(out, 'words.md'), [
    `# Shared words and demo data`, '', `${prods.length} products (${res.counts.site} sites, ${res.counts.app} apps). Brand words, numbers, emails, links masked.`, '',
    `## Whole lines (headings, buttons, labels) shared by ${Math.max(2, min - 1)}+`, '', tbl(lines), '',
    `## Phrases shared by ${min}+`, '', tbl(phrases), '',
    '## Made-up people in 2+ products', '', tbl(people, 30), '',
    '## Demo record titles in 2+ products', '', tbl(records, 30), '',
  ].join('\n'));
  console.log(`wrote ${path.join(out, 'words.md')}`);
}

main();
