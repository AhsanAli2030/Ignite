/**
 * `--throwaway` for the browser journeys: the app's own web dev server keeps serving the pages, while every call
 * to its API goes to a copy of the API running on a fresh proof database (`<app>_proof_<id>`: schema pushed,
 * seed loaded, scenarios replayed), which is dropped when the journey ends. Without the flag nothing changes:
 * the journey talks to the app's dev API and its own database, as before.
 *
 *   const env = await journeyEnv('shopcart', API_ORIGIN);
 *   const ctx = await browser.newContext(…); await env.route(ctx);
 *   …
 *   await env.close();
 */
import { join } from 'node:path';
import { REPO } from '../../src/manifests';
import { loadApp } from '../../src/app/model';
import { routeApi, throwawayApi } from '../../src/app/proof-db';

export interface JourneyEnv {
  /** true when the journey runs on a proof database */
  throwaway: boolean;
  /** the proof database's name, when there is one */
  database?: string;
  /** send this browser context's API calls to the proof API (no-op without --throwaway) */
  route: (ctx: { route: (url: string, handler: (route: any) => unknown) => Promise<void> }) => Promise<void>;
  /** the app's API origin, as its web app calls it (the browser's calls to it are rerouted) */
  apiOrigin: string;
  /** where the journey's own calls from this process should go: the app's API, or the proof one */
  direct: string;
  close: () => Promise<void>;
}

export async function journeyEnv(app: string, apiOrigin: string, opts: { env?: Record<string, string>; argv?: string[] } = {}): Promise<JourneyEnv> {
  const argv = opts.argv ?? process.argv.slice(2);
  if (!argv.includes('--throwaway')) {
    return { throwaway: false, route: async () => {}, apiOrigin, direct: apiOrigin, close: async () => {} };
  }
  const { model, diagnostics } = loadApp(app);
  if (!model) throw new Error(`--throwaway: ${app} does not load:\n${diagnostics.format()}`);
  // the app's own API port when the dev API isn't running: the web server's server-side reads then reach the proof API
  // as well (a page rendered on the server and in the browser shows the same data); otherwise a free port and the
  // browser's calls rerouted (server-rendered data would then come from nowhere: run with the dev API stopped)
  const run = await throwawayApi(model, join(REPO, 'gen-projects', app), { scenarios: true, env: opts.env, port: Number(new URL(apiOrigin).port) || undefined });
  const same = run.origin === apiOrigin.replace(/\/$/, '');
  console.log(`  journey: on the proof database ${run.database} (API ${run.origin}${same ? ', the app\'s own port' : `; ${apiOrigin} is rerouted there`})`);
  return {
    throwaway: true,
    database: run.database,
    route: (ctx) => (same ? Promise.resolve() : routeApi(ctx, apiOrigin, run.origin)),
    // the browser keeps calling the app's own origin (rerouted); calls from this process go straight to the proof API
    apiOrigin,
    direct: run.origin,
    close: run.close,
  };
}
