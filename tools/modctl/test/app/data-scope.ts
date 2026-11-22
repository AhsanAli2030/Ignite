/**
 * The Spec stage checks an app before it has a frontend (planApp with scope "data"). Every spec, with its frontend
 * stripped, must go through that check without the generator crashing — a crash there stops a new project at its
 * Spec stage with "undefined is not an object" (2026-11-03, a `model.frontend.pages` read in the API emitter).
 *
 *   bun test/app/data-scope.ts
 */
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO } from '../../src/manifests';
import { planApp } from '../../src/app/pipeline';

const root = mkdtempSync(join(tmpdir(), 'data-scope-'));
let failed = 0;
let n = 0;
try {
  for (const slug of readdirSync(join(REPO, 'specs'))) {
    const src = join(REPO, 'specs', slug);
    const manifest = join(src, `${slug}.manifest.json`);
    if (!existsSync(manifest)) continue;
    const dir = join(root, slug);
    cpSync(src, dir, { recursive: true });
    const m = JSON.parse(readFileSync(join(dir, `${slug}.manifest.json`), 'utf8'));
    // with no frontend at all, and with only a look: what a Studio app has while its Spec stage runs
    for (const frontend of [undefined, { theme: m.frontend?.theme ?? { preset: 'graphite' }, brand: m.frontend?.brand ?? { name: 'App' } }]) {
      if (frontend) m.frontend = frontend;
      else delete m.frontend;
      writeFileSync(join(dir, `${slug}.manifest.json`), JSON.stringify(m));
      n++;
      try {
        planApp(slug, { specDir: dir, scope: 'data' });
      } catch (e) {
        failed++;
        console.log(`  ✗ ${slug}: the generator crashed: ${(e as Error).message.split('\n')[0]}`);
      }
    }
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
console.log(`\n${failed ? '✗' : '✓'} data scope: ${n - failed}/${n} specs check without a crash`);
process.exit(failed ? 1 : 0);
