/**
 * The runtime kits — hand-written, reviewed TypeScript that every generated
 * app shares — copied verbatim into the project as `shared` [gen] files:
 *
 *   tools/modctl/runtime/api/platform/*.ts   → api/src/platform/*.ts
 *   tools/modctl/runtime/api/platform/*.prisma → api/prisma/schema/*.prisma
 *   tools/modctl/runtime/api/prisma/client.ts  → api/src/prisma/client.ts      (the app's own Prisma client)
 *   tools/modctl/runtime/api/prisma/schema.prisma → api/prisma/schema/schema.prisma (its generator block)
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

/** The repo path of the template a kit file in a generated project comes from (its banner names it). */
export function kitSourceFor(path: string): string {
  if (path === 'api/prisma/schema/schema.prisma') return 'tools/modctl/runtime/api/prisma/schema.prisma';
  if (path === 'api/src/prisma/client.ts') return 'tools/modctl/runtime/api/prisma/client.ts';
  if (path.startsWith('web/src/appkit/')) return `tools/modctl/runtime/web/${path.slice('web/src/appkit/'.length)}`;
  if (path.startsWith('api/src/platform/')) return `tools/modctl/runtime/api/platform/${path.slice('api/src/platform/'.length)}`;
  if (path.startsWith('api/prisma/schema/')) return `tools/modctl/runtime/api/platform/${path.slice('api/prisma/schema/'.length)}`;
  return path;
}

export function emitPlatform(): EmitFile[] {
  const files: EmitFile[] = [];
  const kit = (path: string, contents: string): EmitFile => ({ path, contents, shared: true, source: kitSourceFor(path) });
  const apiDir = join(RUNTIME, 'api', 'platform');
  for (const abs of walk(apiDir)) {
    const rel = relative(apiDir, abs).split(sep).join('/');
    const contents = readFileSync(abs, 'utf8');
    if (rel.endsWith('.prisma')) files.push(kit(`api/prisma/schema/${rel}`, contents));
    else if (rel.endsWith('.ts')) files.push(kit(`api/src/platform/${rel}`, contents));
  }
  const prismaDir = join(RUNTIME, 'api', 'prisma');
  files.push(kit('api/prisma/schema/schema.prisma', readFileSync(join(prismaDir, 'schema.prisma'), 'utf8')));
  files.push(kit('api/src/prisma/client.ts', readFileSync(join(prismaDir, 'client.ts'), 'utf8')));
  const webDir = join(RUNTIME, 'web');
  for (const abs of walk(webDir)) {
    const rel = relative(webDir, abs).split(sep).join('/');
    if (!/\.(ts|tsx|js|css)$/.test(rel)) continue;
    files.push(kit(`web/src/appkit/${rel}`, readFileSync(abs, 'utf8')));
  }
  return files;
}
