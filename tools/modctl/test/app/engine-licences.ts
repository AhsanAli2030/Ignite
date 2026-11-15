/**
 * The open-source engines' licences (src/app/engines.ts): every package an engine adds to an app, and everything those
 * depend on in turn, must be MIT or Apache-2.0; ISC and BSD are listed for a person to review; anything else fails
 * (GPL, EPL, a missing licence). Read from the installed packages of the apps that use each engine.
 *
 *   bun test/app/engine-licences.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPO } from '../../src/manifests';
import { ENGINES } from '../../src/app/engines';

const OK = /^(MIT|Apache-2\.0|0BSD)$/i;
const REVIEW = /^(ISC|BSD-2-Clause|BSD-3-Clause|BlueOak-1\.0\.0|CC0-1\.0|Unlicense)$/i;
/** Where each side's packages are installed: an app that uses the engines (the gallery and capprobe use them all). */
const FROM = { web: join(REPO, 'gen-projects', 'elements', 'web'), api: join(REPO, 'gen-projects', 'capprobe', 'api') };

function pkgDir(name: string, from: string): string | undefined {
  try {
    return dirname(Bun.resolveSync(`${name}/package.json`, from));
  } catch {
    // a package that exports no package.json: walk up from its entry
    try {
      let d = dirname(Bun.resolveSync(name, from));
      while (d !== '/' && !existsSync(join(d, 'package.json'))) d = dirname(d);
      return d;
    } catch {
      return undefined;
    }
  }
}

const licence = (pj: { license?: unknown; licenses?: unknown }): string => {
  const l = pj.license ?? pj.licenses;
  if (typeof l === 'string') return l;
  if (Array.isArray(l)) return l.map((x) => (typeof x === 'string' ? x : (x as { type?: string }).type)).join(' OR ');
  if (l && typeof l === 'object') return String((l as { type?: string }).type ?? '');
  return '';
};

let failed = 0;
const review: string[] = [];
for (const [engine, e] of Object.entries(ENGINES)) {
  for (const [side, deps] of [['web', e.web], ['api', e.api], ['api', e.apiTypes]] as const) {
    if (!deps) continue;
    const seen = new Map<string, string>();
    const queue: [string, string][] = Object.keys(deps).map((n) => [n, FROM[side]]);
    while (queue.length) {
      const [name, from] = queue.shift()!;
      const dir = pkgDir(name, from);
      if (!dir) {
        console.log(`  ✗ ${engine} (${side}): ${name} is not installed where the apps use it (run app:gen)`);
        failed++;
        continue;
      }
      if (seen.has(dir)) continue;
      const pj = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      const lic = licence(pj);
      seen.set(dir, lic);
      // "MIT OR Apache-2.0": any one allowed choice is enough
      const choices = lic.replace(/[()]/g, '').split(/\s+OR\s+/i).map((x) => x.trim());
      if (choices.some((c) => OK.test(c))) {
        /* fine */
      } else if (choices.some((c) => REVIEW.test(c))) review.push(`${engine}: ${pj.name}@${pj.version} — ${lic}`);
      else {
        console.log(`  ✗ ${engine} (${side}): ${pj.name}@${pj.version} is licensed "${lic || 'nothing stated'}"`);
        failed++;
      }
      for (const dep of [...Object.keys(pj.dependencies ?? {}), ...Object.keys(pj.peerDependencies ?? {}).filter((d) => !['react', 'react-dom', '@types/react', '@types/react-dom'].includes(d))]) queue.push([dep, dir]);
    }
    console.log(`  ✓ ${engine} (${side}): ${seen.size} package(s) checked`);
  }
}
if (review.length) console.log(`\n  for review (allowed, but not MIT/Apache):\n${review.map((r) => `    ${r}`).join('\n')}`);
console.log(`\n${failed ? '✗' : '✓'} engine licences: ${failed} problem(s)`);
process.exit(failed ? 1 : 0);
