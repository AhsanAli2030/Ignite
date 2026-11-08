import { defineConfig } from '@playwright/test';

/**
 * The real-API run (Task 16R): Studio's web in real mode (NEXT_PUBLIC_API_URL=<api>, no mock) against the Nest API and the
 * builder, with a seeded throwaway database. Nothing here starts a server:
 *
 *   API  (studio/api):  PORT=3011 DATABASE_URL=… JWT_* … nest start
 *   web  (studio/web):  NEXT_PUBLIC_API_URL=http://localhost:3011 next dev --port 3230
 *   run  (studio/web/e2e):  ./node_modules/.bin/playwright test -c real/playwright.config.ts [file]
 *
 * Specs here spend model money (an interview, a plan, a build): run one on purpose. They are outside `tests/`, so
 * the default config never picks them up. Screenshots land in `out/real-*.png`.
 */
export const REAL_URL = process.env.REAL_URL ?? 'http://localhost:3230';
export const REAL_API = process.env.REAL_API ?? 'http://localhost:3011';

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.real\.ts/,
  outputDir: '../test-results/real',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  timeout: 30 * 60_000,
  use: { baseURL: REAL_URL, viewport: { width: 1440, height: 900 } },
});
