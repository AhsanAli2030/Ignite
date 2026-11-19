import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (rel: string) => readFileSync(join(import.meta.dir, '../../..', rel), 'utf8');

test('the pointing code is one file in the three places that run it', () => {
  const [app, ...others] = ['tools/modctl/runtime/web', 'studio/sitekit/src/components', 'studio/web/src/lib/mock/studio'].map((d) => read(`${d}/studio-point.ts`));
  for (const o of others) expect(o).toBe(app);
});

test('the two real bridges are the same file', () => {
  expect(read('studio/sitekit/src/components/studio-bridge.tsx')).toBe(read('tools/modctl/runtime/web/studio-bridge.tsx'));
});

test('studioPoint stands alone: it is sent to a page as its own source, so nothing it calls may sit outside it', () => {
  // The file is the function and its comments: an import or a helper at the left edge (the function itself opens and closes there) is a name the page does not have.
  const outside = read('studio/web/src/lib/mock/studio/studio-point.ts').split('\n').filter((l) => /^[^\s/*}]/.test(l));
  expect(outside).toHaveLength(1);
  expect(outside[0]).toStartWith('export function studioPoint(');
});
