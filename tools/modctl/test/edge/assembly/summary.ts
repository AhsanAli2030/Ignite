/**
 * Assembly matrix summary — reads .out/assembly/pairs/*.json and writes
 * .out/assembly/matrix.{md,json}: singles, a module × module grid, and every
 * conflict with its cause.
 *
 *   bun tools/modctl/test/edge/assembly/summary.ts
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT } from '../lib/env';
import { CATALOG, type PairResult } from './pairs';

const DIR = join(OUT, 'assembly', 'pairs');
const load = (id: string): PairResult | undefined => {
  const f = join(DIR, `${id}.json`);
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as PairResult) : undefined;
};
const all = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(DIR, f), 'utf8')) as PairResult);

/** The line of a failing step that names the actual problem. */
function cause(r: PairResult): string {
  const step = r.steps.find((s) => !s.ok);
  const text = step?.out ?? r.error ?? '';
  const pick = [
    /The model "(\w+)" cannot be defined because a model with that name already exists/,
    /The enum "(\w+)" cannot be defined because a enum with that name already exists/,
    /cannot be defined because a (\w+) with that name already exists/,
    /pin target not found: [^\s)]+/,
    /Unknown argument `\w+`[^\n]*/,
    /error TS\d+: [^\n]*/,
    /P\d{4}[^\n]*/,
    /error:[^\n]*/i,
  ];
  for (const re of pick) {
    const m = text.match(re);
    if (m) return m[0].replace(/\s+/g, ' ').slice(0, 220);
  }
  return (r.error ?? '').split('\n')[0].slice(0, 220);
}

type Kind = 'name' | 'pagination' | 'dependency' | 'seed' | 'tsc' | 'other';
function kind(r: PairResult, c: string): Kind {
  if (/already exists/.test(c)) return 'name';
  if (r.overwrites.some((o) => o.includes('common/pagination.ts')) || r.genWarnings.some((w) => w.includes('common/pagination.ts')) || /paginated|periodSince|positiveOr|tally/.test(c)) return 'pagination';
  if (/pin target not found|Unknown argument `shiftId`/.test(c) || (r.stage ?? '').startsWith('install:workforce')) return 'dependency';
  if ((r.stage ?? '').startsWith('seed:')) return 'seed';
  if ((r.stage ?? '').startsWith('tsc')) return 'tsc';
  return 'other';
}

const singles = new Map(CATALOG.map((m) => [m, load(m)]));
const singleWarnings = new Map(CATALOG.map((m) => [m, new Set(singles.get(m)?.genWarnings ?? [])]));
const SYM: Record<Kind, string> = { name: 'N', pagination: 'P', dependency: 'D', seed: 'S', tsc: 'T', other: '?' };

interface Cell { a: string; b: string; status: string; sym: string; kind?: Kind; cause?: string; order: string[]; notes: string[] }
const cells: Cell[] = [];
for (let i = 0; i < CATALOG.length; i++) {
  for (let j = i + 1; j < CATALOG.length; j++) {
    const a = CATALOG[i];
    const b = CATALOG[j];
    for (const id of [`${a}+${b}`, `${b}+${a}`]) {
      const r = load(id);
      if (!r) continue;
      const notes: string[] = [];
      const newWarn = r.genWarnings.filter((w) => !singleWarnings.get(w.split(':')[0])?.has(w));
      if (newWarn.length) notes.push(...newWarn);
      if (r.overwrites.length) notes.push(...r.overwrites);
      if (r.duplicated.length) notes.push(...r.duplicated.map((d) => `${d.table}: ${d.before} → ${d.after} rows after the seed re-ran`));
      if (r.status === 'FAIL') {
        const c = cause(r);
        const k = kind(r, c);
        cells.push({ a, b, status: 'FAIL', sym: SYM[k], kind: k, cause: c, order: r.order, notes });
      } else if (r.status === 'HARNESS_ERROR') {
        cells.push({ a, b, status: 'HARNESS_ERROR', sym: 'h', cause: cause(r), order: r.order, notes });
      } else {
        cells.push({ a, b, status: notes.length ? 'WARN' : 'OK', sym: notes.length ? '!' : '✓', order: r.order, notes });
      }
    }
  }
}

// Grid: one symbol per unordered pair (worst of both orders).
const rank = (s: string) => ({ '✓': 0, '!': 1, h: 2, S: 3, T: 4, '?': 5, D: 6, P: 7, N: 8 } as Record<string, number>)[s] ?? 9;
const grid = new Map<string, string>();
for (const c of cells) {
  const k = [c.a, c.b].sort().join('+');
  const prev = grid.get(k);
  if (!prev || rank(c.sym) > rank(prev)) grid.set(k, c.sym);
}
const short = (m: string) => m.slice(0, 5);
const md: string[] = [];
md.push('# Assembly matrix', '');
md.push(`Runs: ${all.length} (${CATALOG.length} singles + pairs; both install orders for pairs with an authored module).`, '');
md.push('## Singles (each module alone)', '', '| module | status | seconds | tsc api/seed/web | rows seeded | note |', '|---|---|--:|---|--:|---|');
for (const m of CATALOG) {
  const r = singles.get(m);
  if (!r) { md.push(`| ${m} | not run | | | | |`); continue; }
  const rows = Object.entries(r.rows[m] ?? {}).filter(([t]) => t !== 'User' && t !== 'RefreshToken').reduce((s, [, n]) => s + n, 0);
  md.push(`| ${m} | ${r.status} | ${Math.round(r.ms / 1000)} | ${r.tsc.api}/${r.tsc.seed}/${r.tsc.web} | ${rows} | ${r.status === 'FAIL' ? cause(r) : ''} |`);
}
md.push('', '## Grid', '', '✓ compatible · ! installs and compiles but with a warning · N name collision (Prisma) · P shared `pagination.ts` clash (F-45) · D missing dependency · S seed failure · T TypeScript error · h harness error', '');
md.push(`| | ${CATALOG.map(short).join(' | ')} |`, `|---|${CATALOG.map(() => ':-:').join('|')}|`);
for (const a of CATALOG) {
  md.push(`| **${a}** | ${CATALOG.map((b) => (a === b ? '·' : grid.get([a, b].sort().join('+')) ?? ' ')).join(' | ')} |`);
}
const fails = cells.filter((c) => c.status !== 'OK');
md.push('', '## Every non-OK pair', '', '| installed in this order | status | cause | notes |', '|---|---|---|---|');
for (const c of fails.sort((x, y) => rank(y.sym) - rank(x.sym) || x.order.join().localeCompare(y.order.join()))) {
  md.push(`| ${c.order.join(' → ')} | ${c.status}${c.kind ? ` (${c.kind})` : ''} | ${(c.cause ?? '').replace(/\|/g, '\\|')} | ${c.notes.join('; ').replace(/\|/g, '\\|').slice(0, 300)} |`);
}
const counts: Record<string, number> = {};
for (const v of grid.values()) counts[v] = (counts[v] ?? 0) + 1;
md.push('', `Unordered pairs by worst outcome: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
writeFileSync(join(OUT, 'assembly', 'matrix.md'), md.join('\n'));
writeFileSync(join(OUT, 'assembly', 'matrix.json'), JSON.stringify({ counts, cells, grid: Object.fromEntries(grid) }, null, 2));
console.log(md.slice(-1)[0]);
