/**
 * One row per kit element (all of WIDGET_ELS), from the `elements` pass ledgers of any number of test runs:
 *
 *   bun test/app/elements-ledger.ts <dir-with-ledger.jsonl> [<dir> …] [--out=file.json]
 *
 * Each row: the element, its module, whether the catalog says a person uses it, the apps and pages it was worked on,
 * what was done (writes, read-backs, reload), its findings, and a status:
 *   pass      worked on at least once and never failed
 *   fail      at least one run failed it (the findings say why)
 *   untested  in no tested app (the reason says so)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WIDGETS } from '../../src/app/views/widgets';
import { interactive } from './exercise/elements';

const dirs = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const out = process.argv.find((a) => a.startsWith('--out='))?.slice(6);
type Row = { el: string; module: string; interactive: boolean; apps: Set<string>; pages: Set<string>; runs: number; writes: number; readOk: number; readWrong: number; kept: number; findings: string[]; status: 'pass' | 'fail' | 'untested'; reason: string };
const rows = new Map<string, Row>();
for (const [el, w] of Object.entries(WIDGETS as Record<string, any>)) rows.set(el, { el, module: w.module, interactive: interactive(el), apps: new Set(), pages: new Set(), runs: 0, writes: 0, readOk: 0, readWrong: 0, kept: 0, findings: [], status: 'untested', reason: 'in no tested app' });

const read = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
for (const d of dirs) {
  for (const l of read(join(d, 'ledger.jsonl'))) {
    if (l.kind !== 'element') continue;
    const r = rows.get(l.target);
    if (!r) continue;
    r.apps.add(l.app); r.pages.add(`${l.app}:${l.page}`);
    if (l.status === 'untested') { if (r.status === 'untested') r.reason = l.reason; continue; }
    if (/seen again/.test(l.reason)) { if (r.status === 'untested') { r.status = 'pass'; r.reason = 'rendered'; } continue; }
    r.runs++;
    r.writes += (l.reason.match(/ (POST|PATCH|PUT|DELETE) /g) ?? []).length + (/^(POST|PATCH|PUT|DELETE) /.test(l.reason) ? 1 : 0);
    if (/read back \d+ ok/.test(l.reason)) r.readOk += Number(/read back (\d+)/.exec(l.reason)![1]);
    if (/\((\d+) wrong\)/.test(l.reason)) r.readWrong += Number(/\((\d+) wrong\)/.exec(l.reason)![1]);
    if (/kept after reload/.test(l.reason)) r.kept++;
    if (l.status === 'fail') r.status = 'fail';
    else if (r.status === 'untested') r.status = 'pass';
    r.reason = '';
  }
  for (const f of read(join(d, 'findings.jsonl'))) {
    if (f.pass !== 'elements') continue;
    const r = rows.get(f.target);
    if (r) r.findings.push(`[${f.app} ${f.page}] ${f.severity} ${f.category}: ${f.what}`.slice(0, 260));
  }
}
const list = [...rows.values()].map((r) => ({ ...r, apps: [...r.apps], pages: [...r.pages] }));
const count = (s: string) => list.filter((r) => r.status === s).length;
console.log(`${list.length} elements: ${count('pass')} pass, ${count('fail')} fail, ${count('untested')} untested`);
for (const r of list.filter((x) => x.status !== 'pass')) console.log(`  ${r.status.padEnd(8)} ${r.el.padEnd(20)} ${r.status === 'fail' ? r.findings[0] ?? '' : r.reason}`);
if (out) writeFileSync(out, JSON.stringify(list, null, 1));
