/**
 * A fingerprint of the code that runs in sandboxes (the builders, the generator, the website kit). The template
 * (scripts/e2b-template.ts) writes it into the sandbox at CODE_FILE; a paused sandbox whose fingerprint differs from
 * this checkout's was made from older code, and is replaced by a new one from the current template.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

export const CODE_FILE = '/home/user/.studio-code';
const PARTS = ['tools/modctl', 'studio/builder', 'studio/sitekit', 'studio/shared', 'studio/api/scripts/e2b-template.ts',
  // the base project every app is copied from, the modules the generator strips from it, and what runs an app's preview
  'apps', 'template/modules', 'template/shared', 'studio/api/src/studio/preview-api.ts', 'studio/api/src/studio/preview-preload.ts'];
let cached: string | null = null;

export function codeVersion(repo: string): string {
  if (cached) return cached;
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', ...PARTS], { cwd: repo, maxBuffer: 64 * 1048576 })
    .toString()
    .split('\n')
    .filter(Boolean)
    .sort();
  const h = createHash('sha256');
  for (const f of files) {
    h.update(f);
    try {
      h.update(readFileSync(path.join(repo, f)));
    } catch {
      /* listed but gone */
    }
  }
  cached = h.digest('hex').slice(0, 16);
  return cached;
}
