/**
 * Collect every run's raw results into appendix tables for the report.
 *   bun tools/modctl/test/edge/report/build.ts  →  .out/report-appendix.md
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT } from '../lib/env';

const esc = (s: unknown) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').replace(/</g, '&lt;');
const lines: string[] = [];

// ---- Tier 1 -------------------------------------------------------------------------
const t1 = join(OUT, 'tier1', 'summary.json');
if (existsSync(t1)) {
  const s = JSON.parse(readFileSync(t1, 'utf8'));
  lines.push('## Appendix A — Tier 1: every probe', '');
  lines.push(Object.entries(s.counts).map(([k, v]) => `**${k}** ${v}`).join(' · '), '');
  const byCat = new Map<string, any[]>();
  for (const r of s.results) byCat.set(r.cat, [...(byCat.get(r.cat) ?? []), r]);
  for (const [cat, rows] of byCat) {
    lines.push(`<details><summary><b>${cat}</b> — ${rows.length} probes, ${rows.filter((r) => r.status === 'BROKEN' || r.status === 'CRASH').length} broken</summary>`, '');
    lines.push('| probe | input | result | stage | first error |', '|---|---|---|---|---|');
    for (const r of rows) {
      const err = (r.error ?? '').split('\n').find((l: string) => /error|Error|TS\d|duplicate|collid|shadow/i.test(l)) ?? (r.error ?? '').split('\n')[0];
      lines.push(`| \`${r.id}\` | ${esc(r.note)} | **${r.status}** | ${r.stage ?? ''} | ${esc(err).slice(0, 220)} |`);
    }
    lines.push('', '</details>', '');
  }
}

// ---- Tier 2 / Tier 3 ------------------------------------------------------------------
// A catalog module re-run in a later group (g1 → g1b → g1c …) is reported from
// its latest run only; earlier runs keep their run-level rows and say so.
const t2dir = join(OUT, 'tier2');
if (existsSync(t2dir)) {
  lines.push('## Appendix B — Tier 2 / Tier 3: full-depth runs', '');
  // a run stopped by hand has checks.json (saved per module) but no result.json
  const runs = readdirSync(t2dir).sort().filter((n) => existsSync(join(t2dir, n, 'checks.json')));
  const all = new Map(runs.map((n) => [n, JSON.parse(readFileSync(join(t2dir, n, 'checks.json'), 'utf8')) as any[]]));
  const single = (c: any) => !String(c.module).includes(',');
  const latest = new Map<string, string>();
  for (const n of runs) if (/^g\d/.test(n)) for (const c of all.get(n)!) if (single(c)) latest.set(String(c.module), n);
  for (const name of runs) {
    const rp = join(t2dir, name, 'result.json');
    const r = existsSync(rp) ? JSON.parse(readFileSync(rp, 'utf8')) : { stopped: true };
    const used = all.get(name)!.filter((c) => !/^g\d/.test(name) || !single(c) || latest.get(String(c.module)) === name);
    const mods = [...new Set(all.get(name)!.filter(single).map((c) => String(c.module)))];
    const superseded = mods.filter((m) => /^g\d/.test(name) && latest.get(m) !== name);
    const failed = used.filter((c) => !c.ok);
    const tsc = r.tsc ? Object.entries(r.tsc).map(([k, v]: [string, any]) => `${k} ${v.count}`).join(', ') : 'n/a';
    if (r.stopped) lines.push(`### ${name}`, '', '_Stopped by hand after the browser driver hung; the rows below are what it saved per module._', '');
    else lines.push(`### ${name}`, '', `create exit ${r.create?.code ?? 'reused'} · tsc errors: ${tsc} · boot: api ${r.boot?.api} / web ${r.boot?.web} · **${failed.length} of ${used.length} checks failed**`, '');
    if (superseded.length) lines.push(`Superseded here by a later run (rows omitted): ${superseded.map((m) => `${m} → ${latest.get(m)}`).join(', ')}.`, '');
    const perMod = new Map<string, [number, number]>();
    for (const c of used) { const k = String(c.module); const v = perMod.get(k) ?? [0, 0]; v[0]++; if (!c.ok) v[1]++; perMod.set(k, v); }
    if (perMod.size > 1) lines.push(`By module: ${[...perMod].map(([m, [n, f]]) => `${m} ${f}/${n}`).join(' · ')}`, '');
    const areas = new Map<string, number>();
    for (const c of used) areas.set(c.area, (areas.get(c.area) ?? 0) + 1);
    lines.push(`Checks by area: ${[...areas].map(([a, n]) => `${a} ${n}`).join(' · ')}`, '');
    if (failed.length) {
      lines.push(`<details><summary>${failed.length} failed checks</summary>`, '');
      lines.push('| area | module/entity | role | check | expected | actual | class |', '|---|---|---|---|---|---|---|');
      for (const c of failed) lines.push(`| ${c.area} | ${esc(c.module)}${c.entity ? `/${esc(c.entity)}` : ''} | ${esc(c.role ?? '')} | ${esc(c.name).slice(0, 120)} | ${esc(c.expected).slice(0, 40)} | ${esc(c.actual).slice(0, 160)} | ${esc(c.cls ?? '')} |`);
      lines.push('', '</details>', '');
    }
  }
}

// ---- Lifecycle ------------------------------------------------------------------------
const lp = join(OUT, 'lifecycle', 'lifecycle.json');
if (existsSync(lp)) {
  lines.push('## Appendix C — Lifecycle (changing a module that already has data)', '');
  lines.push('| step | module:gen | prisma db push (no data-loss flags) | api tsc errors |', '|---|---|---|---|');
  for (const st of JSON.parse(readFileSync(lp, 'utf8'))) {
    const r = st.result;
    if (r && !Array.isArray(r) && typeof r === 'object' && 'gen' in r) {
      lines.push(`| ${esc(st.name)} | exit ${r.gen.code}: ${esc(r.gen.summary.find((l: string) => l.includes('✓')) ?? r.gen.summary[0] ?? '').slice(0, 90)} | exit ${r.push.code}: ${esc(r.push.out.find((l: string) => /•|sync|Error/.test(l)) ?? '').slice(0, 160)} | ${r.tscErrors} |`);
    } else lines.push(`| ${esc(st.name)} | ${esc(JSON.stringify(r)).slice(0, 300)} | | |`);
  }
  lines.push('');
}

writeFileSync(join(OUT, 'report-appendix.md'), lines.join('\n'));
console.log(`appendix → ${join(OUT, 'report-appendix.md')} (${lines.length} lines)`);
