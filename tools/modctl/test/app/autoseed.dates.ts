/**
 * The demo data never breaks an entity's own tests on its dates (`$row.dueOn` at least `$row.startsOn`): the
 * generator draws dates one by one, and before it put compared pairs in order a third of the rows broke the app's
 * rules, so the app refused every edit to them. Runs the generator in memory for every spec (writes nothing).
 *
 *   bun tools/modctl/test/app/autoseed.dates.ts [slugs…]
 */
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { autoseed } from '../../src/app/autoseed';
import { loadApp } from '../../src/app/model';

const ROOT = path.resolve(import.meta.dir, '../../../..');
const mins = (v: unknown): number | null => {
  const m = typeof v === 'string' ? /^now([+-]\d+)d(?:@(\d\d):(\d\d))?$/.exec(v) : null;
  return m ? Number(m[1]) * 1440 + (m[2] ? Number(m[2]) * 60 + Number(m[3]) : 0) : null;
};
const HOLDS: Record<string, (a: number, b: number) => boolean> = { gte: (a, b) => a >= b, gt: (a, b) => a > b, lte: (a, b) => a <= b, lt: (a, b) => a < b };

const asked = process.argv.slice(2);
const slugs = asked.length ? asked : readdirSync(path.join(ROOT, 'specs')).filter((s) => existsSync(path.join(ROOT, 'specs', s, `${s}.manifest.json`)));
let apps = 0;
let pairs = 0;
let bad = 0;
for (const slug of slugs) {
  const { model } = loadApp(slug, { scope: 'data', seed: false });
  if (!model) continue;
  const tests = model.entities.flatMap((e) =>
    ((e.invariants ?? []) as { test?: Record<string, unknown> }[]).flatMap((inv) =>
      Object.entries(inv.test ?? {}).flatMap(([lhs, cond]) =>
        Object.entries((cond && typeof cond === 'object' ? cond : {}) as Record<string, unknown>)
          .filter(([op, rhs]) => HOLDS[op] && typeof rhs === 'string' && rhs.startsWith('$row.') && lhs.startsWith('$row.'))
          .map(([op, rhs]) => ({ e: e.name, a: lhs.slice(5), op, b: (rhs as string).slice(5) })),
      ),
    ),
  );
  if (!tests.length) continue;
  let out: ReturnType<typeof autoseed>;
  try {
    out = autoseed(model, {});
  } catch {
    continue; // a spec the generator can't seed is another test's business
  }
  apps++;
  for (const t of tests) {
    for (const row of (out.catalog[t.e] ?? []) as Record<string, unknown>[]) {
      const x = mins(row[t.a]);
      const y = mins(row[t.b]);
      if (x === null || y === null) continue;
      pairs++;
      if (!HOLDS[t.op](x, y)) {
        bad++;
        if (bad <= 10) console.log(`  ✗ ${slug} ${t.e}: ${t.a} ${row[t.a]} is not ${t.op} ${t.b} ${row[t.b]}`);
      }
    }
  }
}
console.log(bad ? `\n✗ demo dates: ${bad} of ${pairs} pairs break their entity's tests (${apps} apps)` : `\n✓ demo dates: ${pairs} pairs in ${apps} apps all keep their entity's tests`);
process.exit(bad ? 1 : 0);
