/**
 * Which apps put more links in a header row than a header holds (the rule in views/chrome-lint.ts: a staff or customer area with
 * more than HEADER_LINKS_MAX links for any one role is a side menu). Measures every spec, and fails if an app that is proven by its
 * own suite breaks the rule.
 *
 *   bun tools/modctl/test/app/nav-baseline.ts [--details]
 */
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { planApp } from '../../src/app/pipeline';
import { HEADER_LINKS_MAX } from '../../src/app/views/chrome-lint';

const ROOT = join(import.meta.dir, '..', '..', '..', '..');
const PROVEN = ['haven', 'volt', 'shopcart', 'norde', 'ember', 'afterglow', 'foundry', 'fluff', 'atlas', 'solace', 'meridian', 'tidemark', 'ridehail', 'hailtrack', 'driveslot', 'elements'];
const details = process.argv.includes('--details');

const broken: { app: string; errors: string[]; warnings: string[] }[] = [];
let planned = 0;
for (const app of readdirSync(join(ROOT, 'specs')).sort()) {
  if (!existsSync(join(ROOT, 'specs', app, `${app}.manifest.json`))) continue;
  let plan: ReturnType<typeof planApp>;
  try {
    plan = planApp(app);
  } catch {
    continue;
  }
  planned++;
  const hit = (level: 'errors' | 'warnings') => plan.diagnostics[level].filter((d) => /in this header row, and a header holds at most/.test(d.message)).map((d) => d.message);
  const errors = hit('errors');
  const warnings = hit('warnings');
  if (errors.length || warnings.length) broken.push({ app, errors, warnings });
}
console.log(`Header rows over ${HEADER_LINKS_MAX} links: ${broken.filter((b) => b.errors.length).length} of ${planned} specs break the rule (${broken.filter((b) => b.warnings.length && !b.errors.length).length} more only warn, on a public area)`);
for (const b of broken) {
  console.log(`  ${b.errors.length ? '✗' : '!'} ${b.app}: ${b.errors.length} error(s), ${b.warnings.length} warning(s)`);
  if (details) for (const m of [...b.errors, ...b.warnings]) console.log(`      ${m.slice(0, 200)}`);
}
const proven = broken.filter((b) => b.errors.length && PROVEN.includes(b.app));
console.log(proven.length ? `\n✗ ${proven.map((b) => b.app).join(', ')} are proven by their own suites and break the rule` : '\n✓ none of the proven apps breaks the rule');
process.exit(proven.length ? 1 : 0);
