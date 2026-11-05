/**
 * The design library's commands (root package.json: `bun run designs:<command>`). cwd: the repo root.
 *
 *   list                              the designs in the library, and which are not committed yet
 *   match <slug>                      a dry run: which designs would be offered to that site, and how they rate (no writes)
 *   calibrate                         every interview site's brief against the library without its own design; the match rate
 *   seed [--force]                    saves the design of each finished interview site (a gap-free build, unless --force)
 *   import-brands --from <dir> [--limit n] [--max-cost usd]   brand design documents into `seed` designs, once
 *   publish                           validates, then commits only studio/design-library (never pushes)
 *   remove <id>                       deletes a design
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { siteBriefSchema } from 'studio-shared';
import { setMaxCost, spent } from '../agent.ts';
import { authProblem } from '../auth.ts';
import { ROOT, arg, readAssets, readBrief, specDir } from './common.ts';
import { candidates, loadLibrary, removeSystem, writeDir } from './library.ts';
import { eligible, matchBar, matchDesign } from './library-match.ts';
import { importBrand, readBrandIndex } from './library-import.ts';
import { commit, prepare } from './library-save.ts';

process.env.STUDIO_EVENTS = 'off';
const say = (...xs: unknown[]) => console.log(...xs);
const usd = () => `$${spent().toFixed(2)}`;
const pad = (t: unknown, n: number) => String(t).slice(0, n).padEnd(n);

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

/** Interview sites with a brief on disk: not the ones rebuilt from an existing site. */
function interviewSites(): string[] {
  const root = path.join(ROOT, 'site-specs');
  if (!existsSync(root)) return [];
  return readdirSync(root).filter((s) => {
    try { return !siteBriefSchema.parse(JSON.parse(readFileSync(path.join(root, s, 'brief.json'), 'utf8'))).source; } catch { return false; }
  });
}

/** The gaps the site's last Build left, or null when no build of it is on record. */
function lastGaps(slug: string): string[] | null {
  const jobs = path.join(ROOT, 'studio-data', 'jobs');
  if (!existsSync(jobs)) return null;
  const dirs = readdirSync(jobs).map((d) => path.join(jobs, d)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  for (const d of dirs) {
    try {
      if (JSON.parse(readFileSync(path.join(d, 'brief.json'), 'utf8'))?.site?.slug !== slug) continue;
      return (JSON.parse(readFileSync(path.join(d, 'result.json'), 'utf8')) as { gaps?: string[] }).gaps ?? [];
    } catch { /* not a finished build */ }
  }
  return null;
}

const unpublished = (): Set<string> => {
  const out = new Set<string>();
  try {
    for (const line of git(['status', '--porcelain', '--untracked-files=all', '--', 'studio/design-library']).split('\n').filter(Boolean)) {
      const m = /design-library\/systems\/([^/]+)\//.exec(line);
      if (m) out.add(m[1]);
    }
  } catch { /* not a git checkout */ }
  return out;
};

async function list() {
  const { systems, skipped } = loadLibrary();
  const fresh = unpublished();
  say(`${systems.length} designs in ${path.relative(ROOT, writeDir())}${skipped.length ? `, ${skipped.length} skipped` : ''}\n`);
  for (const s of systems) say(`${pad(s.id, 34)} ${pad(s.status, 7)} ${pad(`${s.pieces.length} pieces`, 10)} ${fresh.has(s.id) ? 'NOT COMMITTED ' : '              '}${s.card.suits.slice(0, 70)}`);
  for (const k of skipped) say(`skipped ${path.relative(ROOT, k.dir)}: ${k.problems.join('; ')}`);
  const built = candidates().all.filter((c) => c.kind === 'builtin').length;
  say(`\n+ ${built} built-in families, always available`);
}

async function match(slug: string) {
  const file = path.join(specDir(slug), 'brief.json');
  if (!existsSync(file)) throw new Error(`no site-specs/${slug}/brief.json`);
  const brief = readBrief(file);
  const assets = readAssets(slug);
  const { list: open } = eligible(slug, brief, assets, { skipRecent: true });
  say(`${slug}: ${open.length} designs pass the filters. Rating the shortlist (bar ${matchBar()}/10, seeds ${matchBar() + 1})…`);
  const m = await matchDesign(slug, brief, assets, { skipRecent: true });
  for (const r of [...m.rated].sort((a, b) => b.score - a.score)) say(`${String(r.score).padStart(2)}  ${pad(r.id, 30)} ${r.why}`);
  say(m.chosen ? `\n→ would reuse ${m.chosen.candidate.name} (${m.chosen.score}/10)` : `\n→ no match: a new design would be invented (best ${m.closest}/10)`);
  say(`cost ${usd()}`);
}

async function calibrate() {
  const slugs = interviewSites();
  say(`${slugs.length} interview briefs, each against the library without its own design (bar ${matchBar()}/10)\n`);
  let hits = 0;
  const rows: string[] = [];
  for (const slug of slugs) {
    const brief = readBrief(path.join(specDir(slug), 'brief.json'));
    const m = await matchDesign(slug, brief, readAssets(slug), { skipRecent: true });
    const top = [...m.rated].sort((a, b) => b.score - a.score)[0];
    if (m.chosen) hits++;
    rows.push(`${pad(slug, 30)} ${pad(brief.site.type, 12)} ${m.chosen ? `MATCH ${m.chosen.score}/10 ${pad(m.chosen.candidate.name, 22)}` : `none  ${m.closest < 0 ? 'n/a' : `${m.closest}/10`}`.padEnd(36)} ${top ? `best: ${top.name} — ${top.why}` : ''}`);
  }
  rows.forEach((r) => say(r));
  say(`\nmatch rate ${hits}/${slugs.length}. A rate near 100% means the judge is too generous; near 0% means the library is too thin or too strict. Cost ${usd()}.`);
}

async function seed(force: boolean) {
  const added: string[] = [];
  for (const slug of interviewSites()) {
    const gaps = lastGaps(slug);
    if (!force && (gaps === null || gaps.length)) { say(`skip ${slug}: ${gaps === null ? 'no finished build on record' : `${gaps.length} thing(s) left over`}`); continue; }
    const brief = readBrief(path.join(specDir(slug), 'brief.json'));
    const prepared = await prepare(slug, brief, readAssets(slug));
    const result = commit(slug, brief, prepared);
    say(`${slug}: ${result}`);
    if (prepared && result.startsWith('saved')) added.push(prepared.system.id);
  }
  say(`\n${added.length} designs saved (not committed). Review each before publishing: ${added.join(', ') || 'none'}. Cost ${usd()}.`);
}

async function importBrands() {
  const from = arg('from');
  if (!from) throw new Error('import-brands needs --from <the design-systems folder with index.json>');
  const dir = path.resolve(ROOT, from);
  const limit = Number(arg('limit') ?? 1000);
  setMaxCost(Number(arg('max-cost') ?? 6));
  const entries = readBrandIndex(dir);
  let saved = 0;
  let tried = 0;
  const why = new Map<string, number>();
  for (const e of entries) {
    if (tried >= limit) break;
    const r = await importBrand(e, dir);
    if (r.why !== 'already imported') tried++;
    if (r.saved) saved++;
    else why.set(r.why ?? '?', (why.get(r.why ?? '?') ?? 0) + 1);
    say(`${pad(e.id, 14)} ${r.saved ? 'saved' : `— ${r.why}`}   ${usd()}`);
  }
  say(`\n${saved} designs saved of ${tried} tried (${entries.length} in the index). Not saved: ${[...why].map(([k, n]) => `${n} ${k}`).join('; ') || 'none'}. Cost ${usd()}.`);
}

function publish() {
  const { systems, skipped } = loadLibrary();
  if (skipped.length) throw new Error(`fix or remove these first:\n${skipped.map((k) => `  ${path.relative(ROOT, k.dir)}: ${k.problems.join('; ')}`).join('\n')}`);
  const fresh = [...unpublished()];
  if (!fresh.length) return say('Nothing to publish: every design is already committed.');
  git(['add', '--', 'studio/design-library']);
  git(['commit', '-m', `Add ${fresh.length} design${fresh.length === 1 ? '' : 's'} to the Studio design library`, '--only', '--', 'studio/design-library']);
  say(`Committed ${fresh.length} of ${systems.length} designs (${fresh.join(', ')}), touching only studio/design-library.\nNothing was pushed: push this branch and merge it so other machines can pull the designs.`);
}

async function main() {
  const [cmd, a] = process.argv.slice(2);
  const needsClaude = ['match', 'calibrate', 'seed', 'import-brands'].includes(cmd ?? '');
  if (needsClaude) {
    const problem = authProblem();
    if (problem) throw new Error(problem);
    setMaxCost(Number(arg('max-cost') ?? 6));
  }
  if (cmd === 'list') return list();
  if (cmd === 'match' && a) return match(a);
  if (cmd === 'calibrate') return calibrate();
  if (cmd === 'seed') return seed(process.argv.includes('--force'));
  if (cmd === 'import-brands') return importBrands();
  if (cmd === 'publish') return publish();
  if (cmd === 'remove' && a) { removeSystem(a); return say(`removed ${a} (from the main checkout's library)`); }
  throw new Error('usage: library-cli.ts list | match <slug> | calibrate | seed [--force] | import-brands --from <dir> [--limit n] | publish | remove <id>');
}

main().then(() => process.exit(0), (e) => { console.error((e as Error).message); process.exit(1); });
