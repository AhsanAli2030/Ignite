import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { CheckCtx } from '../src/site/checker';
import { SiteFiles } from '../src/site/files';

test('list() names only files an agent may write: the pages’ layout and the kit’s bridge files, which Studio writes, and any other path the checker refuses, are left out', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'site-files-'));
  try {
    for (const rel of ['src/app/(pages)/layout.tsx', 'src/app/(pages)/page.tsx', 'src/app/(pages)/about/page.tsx', 'src/sections/home/hero.tsx', 'src/components/card.tsx', 'src/components/nested/deep.tsx', 'src/components/studio-bridge.tsx', 'src/components/studio-point.ts', 'src/site/chrome/header.tsx']) {
      mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      writeFileSync(path.join(dir, rel), '');
    }
    const files = new SiteFiles('x', {} as CheckCtx);
    (files as { dir: string }).dir = dir;
    expect(files.list()).toEqual(['src/app/(pages)/about/page.tsx', 'src/app/(pages)/page.tsx', 'src/components/card.tsx', 'src/sections/home/hero.tsx', 'src/site/chrome/header.tsx']);
    for (const rel of files.list()) expect(files.remove(rel).ok).toBe(true);   // none is refused for its path
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
