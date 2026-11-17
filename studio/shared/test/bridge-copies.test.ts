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
