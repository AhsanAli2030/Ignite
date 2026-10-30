/**
 * Where the crawl (tools/modctl/test/app/crawl.ts) finds playwright-core: it reads EDGE_PLAYWRIGHT. The
 * Builder package depends on playwright-core so the API worker can set
 *   EDGE_PLAYWRIGHT=<this path>
 * when it runs the crawls. The crawl drives the system Chrome, so no browser download is needed.
 *
 *   import { PLAYWRIGHT_ENTRY } from 'studio-builder/src/playwright-path.ts'
 *   bun studio/builder/src/playwright-path.ts   # prints the path
 */
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

export const PLAYWRIGHT_ENTRY = path.join(path.dirname(require.resolve('playwright-core/package.json')), 'index.mjs');

if (process.argv[1]?.endsWith('playwright-path.ts')) console.log(PLAYWRIGHT_ENTRY);
