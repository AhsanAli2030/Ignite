/**
 * The runtime kits — hand-written, reviewed TypeScript that every generated
 * app shares — copied verbatim into the project as `shared` [gen] files:
 *
 *   tools/modctl/runtime/api/platform/*.ts   → api/src/platform/*.ts
 *   tools/modctl/runtime/api/platform/*.prisma → api/prisma/schema/*.prisma
 *   tools/modctl/runtime/web/**              → web/src/appkit/**
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EmitFile } from '../../gen/def';

const HERE = dirname(fileURLToPath(import.meta.url)); // tools/modctl/src/app/emit
export const RUNTIME = join(HERE, '..', '..', '..', 'runtime');

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...walk(abs));
    else out.push(abs);
  }
  return out;
}

export function emitPlatform(): EmitFile[] {
  const files: EmitFile[] = [];
  const apiDir = join(RUNTIME, 'api', 'platform');
  for (const abs of walk(apiDir)) {
    const rel = relative(apiDir, abs).split(sep).join('/');
    const contents = readFileSync(abs, 'utf8');
    if (rel.endsWith('.prisma')) files.push({ path: `api/prisma/schema/${rel}`, contents, shared: true });
    else if (rel.endsWith('.ts')) files.push({ path: `api/src/platform/${rel}`, contents, shared: true });
  }
  const webDir = join(RUNTIME, 'web');
  for (const abs of walk(webDir)) {
    const rel = relative(webDir, abs).split(sep).join('/');
    if (!/\.(ts|tsx)$/.test(rel)) continue;
    files.push({ path: `web/src/appkit/${rel}`, contents: readFileSync(abs, 'utf8'), shared: true });
  }
  return files;
}
