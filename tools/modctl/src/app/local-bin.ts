/**
 * A tool of a generated project (prisma, tsx) run from its own `node_modules/.bin`: `npx` spends about 8 s just
 * starting each time (measured 8.75 s against 0.62 s for the same `prisma --version`), and a build makes several of
 * these calls. When the project has no local copy, it falls back to `npx`, exactly as before.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export function localBin(dir: string, tool: string, args: string[]): { cmd: string; args: string[] } {
  for (const root of [dir, join(dir, '..')]) {
    const bin = join(root, 'node_modules', '.bin', tool);
    if (existsSync(bin)) return { cmd: bin, args };
  }
  return { cmd: 'npx', args: [tool, ...args] };
}
