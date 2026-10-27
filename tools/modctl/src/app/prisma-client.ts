/**
 * Point an app project's own base files at the app's Prisma client.
 *
 * The base project (apps/) imports '@prisma/client', the workspace's shared generated client. An app
 * project generates its own client into api/src/generated/prisma (runtime/api/prisma/schema.prisma)
 * and reaches it through the facade api/src/prisma/client.ts. Its copies of the base files (auth,
 * guards, the Prisma service, the seed script) must import the facade too: otherwise they type-check
 * and run against whichever project last ran `prisma generate`, and two apps with different data
 * models can't run side by side. Run by app:create and app:gen; idempotent.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, posix, sep } from 'node:path';

const FACADE = 'api/src/prisma/client';
/** `from '@prisma/client'`, `import('@prisma/client')`, `require('@prisma/client')` — not '@prisma/client/runtime/…'. */
const SHARED = /(\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*)(['"])@prisma\/client\2/g;

function walk(root: string, dir: string): string[] {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  return (readdirSync(abs, { recursive: true }) as string[])
    .map((p) => `${dir}/${p.split(sep).join('/')}`)
    .filter((rel) => /\.(ts|mts|cts)$/.test(rel) && !/\/(node_modules|dist|generated)\//.test(rel) && statSync(join(root, rel)).isFile())
    .sort();
}

export interface PrismaClientResult {
  /** Files that now import the facade (or would, under `check`). */
  rewritten: string[];
  /** Files still importing the shared client after the rewrite (a generator bug: fail). */
  left: string[];
}

export function pointAtOwnClient(root: string, o: { check?: boolean } = {}): PrismaClientResult {
  const res: PrismaClientResult = { rewritten: [], left: [] };
  for (const rel of [...walk(root, 'api/src'), ...walk(root, 'api/prisma')]) {
    if (rel === `${FACADE}.ts`) continue;
    const text = readFileSync(join(root, rel), 'utf8');
    if (!text.includes('@prisma/client')) continue;
    const to = posix.relative(posix.dirname(rel), FACADE);
    const next = text.replace(SHARED, (_, pre: string, q: string) => `${pre}${q}${to.startsWith('.') ? to : `./${to}`}${q}`);
    if (next === text) continue;
    res.rewritten.push(rel);
    if (o.check) continue;
    writeFileSync(join(root, rel), next);
    if (new RegExp(SHARED.source).test(readFileSync(join(root, rel), 'utf8'))) res.left.push(rel);
  }
  return res;
}
