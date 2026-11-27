import { defineConfig } from '@playwright/test';
import { powerNow, powerProblem } from './power';

// E2E_PORT lets a second checkout run its own server beside this one (reuseExistingServer would otherwise test the other checkout's code)
const PORT = process.env.E2E_PORT ?? '3220';
export const BASE_URL = `http://localhost:${PORT}`;
// the `motion` project's production server: the next port up
const MOTION_PORT = String(Number(PORT) + 1);
export const MOTION_URL = `http://localhost:${MOTION_PORT}`;
const viewport = { width: 1440, height: 900 };

/** The specs that hold the product to absolute frame times: the `motion` project's, and no other's. */
const MOTION_SPECS = /\/(motion|cinder)\.spec\.ts$/;

/**
 * Which projects this run is for (`--project desktop`, `--project=motion`; none: all). A server is started only for a project that runs: a run of the checks does not
 * build the product, and a run of the timing gates does not start `next dev`.
 */
const asked = process.argv.flatMap((a, i, all) => (a.startsWith('--project=') ? [a.slice('--project='.length)] : a === '--project' || a === '-p' ? [all[i + 1] ?? ''] : []));
const runs = (...projects: string[]) => !asked.length || asked.some((a) => projects.includes(a));
// the app under test: an unreachable API makes AuthProvider keep the user fixtures.ts persists, so no backend is needed. Each server builds into its own
// folder (next.config.ts `distDir`), so it starts beside a real Studio running from the same checkout (its `next dev` holds `.next/dev/lock`)
const MOCK_BASE = 'NEXT_PUBLIC_STUDIO_MOCK=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:3299';
const MOCK_ENV = `${MOCK_BASE} STUDIO_DIST_DIR=.next/dev-mock`;
const MOCK_PROD_ENV = `${MOCK_BASE} STUDIO_DIST_DIR=.next/dev-mockprod`;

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
    // The checks: every spec outside tests/shots, except the timing gates and the creature's (its own project, below). They are deterministic: nothing in them depends on how fast this machine draws a frame.
    { name: 'desktop', testIgnore: [/shots\//, MOTION_SPECS, /creature\.spec\.ts$/] },
    // The creature's swap (creature.spec.ts): the 3D body, drawn in software where no GPU is, so a run of it is the same on every machine.
    { name: 'creature', testMatch: /creature\.spec\.ts$/, use: { launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } } },
    // Screenshot passes (app next to its artifact): `bun run shots`, specs under tests/shots.
    { name: 'shots', testMatch: /shots\/.*\.spec\.ts/ },
    // The timing gates (motion.spec.ts, cinder.spec.ts): frame by frame, against a production build, on a machine on AC power in the `performance` profile (`bun run motion`).
    // `motion-power` runs first and fails with the reason when the machine is not: the gates then do not run, and their failures are never read as the code's.
    { name: 'motion-power', testMatch: /motion-power\.setup\.ts$/ },
    { name: 'motion', testMatch: MOTION_SPECS, dependencies: ['motion-power'], use: { baseURL: MOTION_URL } },
  ],
  webServer: [
    // `next dev`, for the checks.
    ...(runs('desktop', 'shots', 'creature')
      ? [{
          command: `${MOCK_ENV} ./node_modules/.bin/next dev --port ${PORT}`,
          cwd: '..',
          url: BASE_URL,
          reuseExistingServer: true,
          timeout: 120_000,
        }]
      : []),
    // `next build && next start`, for the gates: `next dev` compiles on demand and hot-reloads, and either is long tasks and dropped frames that are not the product's.
    // (A server already up on this port is taken as it is, so a change to the code needs it stopped first.) Not built when `motion-power` is about to refuse the run: it says why at once.
    ...(runs('motion') && !powerProblem(powerNow())
      ? [{
          command: `${MOCK_PROD_ENV} ./node_modules/.bin/next build && ${MOCK_PROD_ENV} ./node_modules/.bin/next start --port ${MOTION_PORT}`,
          cwd: '..',
          url: MOTION_URL,
          reuseExistingServer: true,
          timeout: 600_000,
        }]
      : []),
  ],
});
