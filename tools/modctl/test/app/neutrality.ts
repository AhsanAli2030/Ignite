/**
 * Template neutrality: the reused templates (tools/modctl/runtime/**) are shared by every generated
 * app, so they must not know any of them. Fails if a runtime file mentions a spec's app name, title
 * or brand, or a specs/<app> path — anything app-specific has to come from the manifest.
 *
 *   bun test/app/neutrality.ts
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { REPO } from '../../src/manifests';

const RUNTIME = join(REPO, 'tools', 'modctl', 'runtime');
const SPECS = join(REPO, 'specs');

const terms = new Set<string>();
for (const app of readdirSync(SPECS)) {
  const file = join(SPECS, app, `${app}.manifest.json`);
  if (!existsSync(file)) continue;
  const m = JSON.parse(readFileSync(file, 'utf8'));
  for (const t of [m.app?.name, m.app?.title, m.frontend?.brand?.name]) if (typeof t === 'string' && t.length > 2) terms.add(t);
}

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const abs = join(dir, n);
    return statSync(abs).isDirectory() ? walk(abs) : [abs];
  });
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * App names that are also ordinary words the runtime needs ("a booking", "haven't", "kit elements"): their brand spellings
 * (title / brand, e.g. "HAVEN", "Booking") are still caught, case-sensitively, but the lowercase word is not a leak.
 */
const ORDINARY_WORDS = new Set(['booking', 'haven', 'elements']);
const patterns = [...terms].map((t) => ({ t, re: ORDINARY_WORDS.has(t.toLowerCase()) ? (t === t.toLowerCase() ? null : new RegExp(`\\b${escape(t)}\\b`)) : new RegExp(`\\b${escape(t)}\\b`, 'i') }));

let hits = 0;
for (const abs of walk(RUNTIME)) {
  // copied from Studio's kit by app:kit-sync: not written for these apps, and its comments name its own sources
  if (abs.includes('/runtime/web/site/')) continue;
  const rel = relative(REPO, abs);
  readFileSync(abs, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      for (const { t, re } of patterns) {
        if (re?.test(line)) {
          hits++;
          console.log(`  ✗ ${rel}:${i + 1} mentions "${t}": ${line.trim().slice(0, 100)}`);
        }
      }
      if (/specs\/[a-z]/.test(line)) {
        hits++;
        console.log(`  ✗ ${rel}:${i + 1} names a spec folder: ${line.trim().slice(0, 100)}`);
      }
    });
}
console.log(`\n${hits ? '✗' : '✓'} template neutrality: ${walk(RUNTIME).length} runtime files, ${terms.size} app names/brands checked (${[...terms].join(', ')}), ${hits} mention(s)`);
process.exit(hits ? 1 : 0);
