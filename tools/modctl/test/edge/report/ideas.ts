/**
 * Idea modules — what the full-depth runs of the modules authored from an idea
 * found, split into known generator findings, the module's own rules refusing
 * the smoke's generic data, and whatever is left for a person to read.
 *
 *   bun tools/modctl/test/edge/report/ideas.ts [charity,helpdesk,...]  →  .out/ideas/summary.{md,json}
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, TEMPLATE_MODULES } from '../lib/env';
import { findingOf } from './classify';

const IDEAS = (process.argv[2] ?? 'charity,helpdesk,purchasing,carrental,petsalon').split(',');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** Everything the author wrote: guard/compute messages live in these files. */
function authoredText(m: string): string {
  const files = [join(TEMPLATE_MODULES, `${m}.def.ts`), join(TEMPLATE_MODULES, `${m}.workflow.json`)];
  const defaults = join(TEMPLATE_MODULES, `${m}.defaults`);
  if (existsSync(defaults)) files.push(...walk(defaults));
  return files.filter(existsSync).map((f) => readFileSync(f, 'utf8')).join('\n');
}

/** A 4xx whose message the module's own code wrote — its rules at work. */
function moduleRule(c: { detail?: string; actual?: string }, text: string): string | undefined {
  const msg = `${c.detail ?? ''} ${c.actual ?? ''}`.match(/"message":"((?:[^"\\]|\\.)*)"/)?.[1];
  if (!msg) return undefined;
  // Messages interpolate values (names, states, dates, generated test tokens),
  // so drop every word that carries a digit and look for any run of four
  // remaining words — or three, if one is a real word — in the author's source.
  const runs = msg.replace(/\\"/g, '"').split(/\s+/).reduce<string[][]>((acc, w) => {
    if (/\d/.test(w)) acc.push([]);
    else acc[acc.length - 1].push(w.replace(/^["(]+|[")]+$/g, ''));
    return acc;
  }, [[]]);
  const windows = runs.flatMap((words) => {
    const out: string[] = [];
    for (let i = 0; i + 4 <= words.length; i++) out.push(words.slice(i, i + 4).join(' '));
    for (let i = 0; i + 3 <= words.length; i++) if (words.slice(i, i + 3).some((w) => w.length >= 6)) out.push(words.slice(i, i + 3).join(' '));
    return out;
  });
  return windows.some((w) => text.includes(w)) ? msg.replace(/\\"/g, '"').slice(0, 140) : undefined;
}

const md: string[] = ['# Idea modules — full-depth results', ''];
const json: Record<string, unknown> = {};
md.push('| module | quick check | create · tsc api/seed/web · boot | checks failed | known findings | module rules | test artifacts | to review |', '|---|---|---|--:|---|--:|--:|--:|');
const reviews: string[] = [];
for (const m of IDEAS) {
  const gate = join(OUT, 'assembly', 'pairs', `${m}.json`);
  const dir = join(OUT, 'tier2', `idea-${m}`);
  if (!existsSync(join(dir, 'checks.json'))) {
    md.push(`| ${m} | | not run | | | | | |`);
    continue;
  }
  const g = existsSync(gate) ? JSON.parse(readFileSync(gate, 'utf8')) : undefined;
  const r = existsSync(join(dir, 'result.json')) ? JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')) : {};
  const checks = JSON.parse(readFileSync(join(dir, 'checks.json'), 'utf8')) as Record<string, string | boolean | string[] | undefined>[];
  const failed = checks.filter((c) => !c.ok);
  const text = authoredText(m);
  const known: Record<string, number> = {};
  const rules: string[] = [];
  const other: typeof failed = [];
  const artifacts: string[] = [];
  for (const [i, c] of checks.entries()) {
    if (c.ok) continue;
    const ruleArea = ['create', 'access', 'workflow', 'scope'].includes(String(c.area)) || (c.area === 'negative' && /^4\d\d/.test(String(c.actual)));
    const rule = ruleArea ? moduleRule(c as never, text) : undefined;
    if (rule) { rules.push(`${c.name}: ${rule}`); continue; }
    // The smoke's role matrix shares one row when a fresh create was refused;
    // ADMIN's delete check then removes it before later roles read it.
    if (String(c.actual) === '404' && c.method === 'GET' && checks.slice(0, i).some((p) => p.method === 'DELETE' && p.path === c.path && p.ok && /^20/.test(String(p.actual)))) {
      artifacts.push(`${c.entity} ${c.name}: row already deleted by an earlier check`);
      continue;
    }
    // …and a workflow walk reused a row an earlier check had already moved on.
    if (/(^| )409\b/.test(String(c.actual)) && /Cannot \w+ an? [A-Z_]+ /.test(`${c.detail ?? ''} ${c.actual}`)) {
      artifacts.push(`${c.entity} ${c.name}: reused a row another check had moved to another state`);
      continue;
    }
    // A constraint error the hyp tags did not name is still a raw 500 (F-09).
    const tagged = findingOf(c);
    const id = !/^F-/.test(tagged) && String(c.actual).startsWith('500') && /P20\d\d/.test(String(c.cls ?? '')) ? 'F-09' : tagged;
    if (/^F-\d+/.test(id)) known[id] = (known[id] ?? 0) + 1;
    else other.push(c);
  }
  const tsc = r.tsc ? `${r.tsc.api?.count ?? '?'}/${r.tsc.seed?.count ?? '?'}/${r.tsc.web?.count ?? '?'}` : '?';
  const ms = r.finishedAt && r.startedAt ? Math.round((Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 1000) : undefined;
  md.push(
    `| ${m} | ${g ? `${g.status} (${Math.round(g.ms / 1000)}s)` : '—'} | exit ${r.create?.code ?? '?'} · ${tsc} · ${r.boot?.api && r.boot?.web ? 'up' : 'DOWN'}${ms ? ` · ${ms}s run` : ''} | ${failed.length} / ${checks.length} | ${Object.entries(known).sort().map(([k, v]) => `${k}×${v}`).join(' ')} | ${rules.length} | ${artifacts.length} | ${other.length} |`,
  );
  json[m] = { gate: g?.status, failed: failed.length, total: checks.length, known, rules, artifacts, other };
  if (rules.length) reviews.push(`### ${m} — module rules refusing generic test data`, '', ...[...new Set(rules)].map((x) => `- ${x}`), '');
  if (artifacts.length) reviews.push(`### ${m} — test artifacts`, '', ...artifacts.map((x) => `- ${x}`), '');
  if (other.length) {
    reviews.push(`### ${m} — to review`, '');
    for (const c of other) reviews.push(`- [${c.area}${c.cls ? ` ${c.cls}` : ''}] ${c.entity ?? ''} ${c.role ?? ''} ${c.name} → ${String(c.actual).replace(/\s+/g, ' ').slice(0, 200)}${c.detail ? ` — ${String(c.detail).replace(/\s+/g, ' ').slice(0, 220)}` : ''}`);
    reviews.push('');
  }
}
md.push('', ...reviews);
mkdirSync(join(OUT, 'ideas'), { recursive: true });
writeFileSync(join(OUT, 'ideas', 'summary.md'), md.join('\n'));
writeFileSync(join(OUT, 'ideas', 'summary.json'), JSON.stringify(json, null, 2));
console.log(md.join('\n'));
