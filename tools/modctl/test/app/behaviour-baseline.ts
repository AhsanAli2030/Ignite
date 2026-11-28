/**
 * The behaviour lints (src/app/behaviour-lint.ts) over every spec: how many of each finding, Studio's builds against the
 * hand-built reference apps. It is the measure of whether Studio's output is getting better, and it fails if a reference
 * app that is known to work starts being flagged.
 *
 *   bun test/app/behaviour-baseline.ts [--json] [--details]
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { planApp } from '../../src/app/pipeline';
import { REPO } from '../../src/manifests';

/** Worked through by hand and proven by their own suites: a finding here means the lint is wrong, not the app. */
const PROVEN = ['haven', 'volt', 'shopcart', 'norde', 'ember', 'afterglow', 'foundry', 'fluff', 'atlas', 'booking'];

const json = process.argv.includes('--json');
const details = process.argv.includes('--details');
const specs = readdirSync(join(REPO, 'specs')).filter((d) => existsSync(join(REPO, 'specs', d, `${d}.manifest.json`))).sort();

interface Row {
  app: string;
  studio: boolean;
  crashed?: string;
  rules: Record<string, number>;
  findings: { rule: string; where: string; message: string }[];
}

const rows: Row[] = [];
const log = console.log;
for (const app of specs) {
  const studio = existsSync(join(REPO, 'specs', app, 'screens.json'));
  const row: Row = { app, studio, rules: {}, findings: [] };
  try {
    // an unfinished spec (no pages yet) is read as data only
    console.log = () => undefined;
    const plan = planApp(app, {});
    console.log = log;
    for (const f of plan.diagnostics.items) {
      if (!f.rule) continue;
      row.rules[f.rule] = (row.rules[f.rule] ?? 0) + 1;
      row.findings.push({ rule: f.rule, where: f.where, message: f.message });
    }
  } catch (err) {
    console.log = log;
    row.crashed = (err as Error).message;
  }
  rows.push(row);
}

const rules = [...new Set(rows.flatMap((r) => Object.keys(r.rules)))].sort();
const summary = (group: Row[]) => Object.fromEntries(rules.map((r) => [r, { apps: group.filter((x) => x.rules[r]).length, findings: group.reduce((n, x) => n + (x.rules[r] ?? 0), 0) }]));
const studio = rows.filter((r) => r.studio);
const hand = rows.filter((r) => !r.studio);
const proven = rows.filter((r) => PROVEN.includes(r.app));
// advisory rules (diagnostics.ts ADVISORY_RULES) never block, so a proven app may carry them
const wrong = proven.filter((r) => Object.keys(r.rules).some((k) => k !== 'dead-stamp' && k !== 'time-order'));

if (json) {
  log(JSON.stringify({ apps: rows.length, studio: { apps: studio.length, rules: summary(studio) }, hand: { apps: hand.length, rules: summary(hand) }, rows }, null, 2));
} else {
  const s = summary(studio);
  const h = summary(hand);
  log(`${'finding'.padEnd(24)} ${`Studio apps of ${studio.length}`.padEnd(20)} ${`hand-built of ${hand.length}`.padEnd(20)}`);
  for (const r of rules) log(`${r.padEnd(24)} ${`${s[r].apps} (${s[r].findings})`.padEnd(20)} ${`${h[r].apps} (${h[r].findings})`.padEnd(20)}`);
  const clean = studio.filter((r) => !Object.keys(r.rules).some((k) => k !== 'dead-stamp')).length;
  log(`\nStudio apps with no blocking finding: ${clean} of ${studio.length}`);
  for (const r of rows.filter((x) => x.crashed)) log(`  ✗ ${r.app} crashed the check: ${r.crashed}`);
  if (details) for (const r of rows) for (const f of r.findings.filter((x) => x.rule !== 'dead-stamp')) log(`  ${r.app}: [${f.rule}] ${f.where}: ${f.message}`);
  for (const r of wrong) log(`  ✗ proven app ${r.app} is flagged: ${r.findings.filter((f) => f.rule !== 'dead-stamp').map((f) => `[${f.rule}] ${f.where}: ${f.message}`).join('\n      ')}`);
  log(wrong.length ? `\n✗ ${wrong.length} proven app(s) flagged` : `\n✓ none of the ${proven.length} proven apps is flagged`);
}
process.exit(wrong.length || rows.some((x) => x.crashed) ? 1 : 0);
