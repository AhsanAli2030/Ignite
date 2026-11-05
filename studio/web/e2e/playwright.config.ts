import { defineConfig } from '@playwright/test';

export const BASE_URL = 'http://localhost:3220';
const viewport = { width: 1440, height: 900 };

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  fullyParallel: true,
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
    command: 'NEXT_PUBLIC_STUDIO_MOCK=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:3299 ./node_modules/.bin/next dev --port 3220',
    cwd: '..',
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
