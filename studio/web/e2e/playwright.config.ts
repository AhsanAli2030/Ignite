import { defineConfig } from '@playwright/test';

// E2E_PORT lets a second checkout run its own server beside this one (reuseExistingServer would otherwise test the other checkout's code)
const PORT = process.env.E2E_PORT ?? '3220';
export const BASE_URL = `http://localhost:${PORT}`;
const viewport = { width: 1440, height: 900 };

export default defineConfig({
  testDir: './tests',
  // every route the specs use is compiled once before any test (global-setup.ts): `next dev` compiles on first use
  globalSetup: './global-setup.ts',
  outputDir: './test-results',
  // the mock store is one copy per server and specs set it with _scenario: one worker, one test at a time
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: BASE_URL, viewport },
  projects: [
    // The checks: every spec outside tests/shots.
    { name: 'desktop', testIgnore: /shots\// },
    // Screenshot passes (app next to its artifact): `bun run shots`, specs under tests/shots.
    { name: 'shots', testMatch: /shots\/.*\.spec\.ts/ },
  ],
  webServer: {
    // An unreachable API makes AuthProvider keep the user fixtures.ts persists, so no backend is needed.
    command: `NEXT_PUBLIC_STUDIO_MOCK=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:3299 ./node_modules/.bin/next dev --port ${PORT}`,
    cwd: '..',
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
