import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// Monorepo root — next is hoisted to the workspace root by bun. Found by
// walking up to the package.json that declares "workspaces", so the same
// config works from apps/web AND from a generated project at any depth
// (gen-projects/<name>/web).
function findWorkspaceRoot(from: string): string {
  let dir = from;
  for (;;) {
    const pkg = path.join(dir, 'package.json');
    if (existsSync(pkg) && JSON.parse(readFileSync(pkg, 'utf8')).workspaces) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return from;
    dir = parent;
  }
}

const MOCK = process.env.NEXT_PUBLIC_STUDIO_MOCK === '1';

const workspaceRoot = findWorkspaceRoot(path.dirname(fileURLToPath(import.meta.url)));

const nextConfig: NextConfig = {
  // Where Next builds (default `.next`). A mock Studio beside the real one (:3200) needs its own: `next dev` locks `<distDir>/dev/lock`, so a second server on
  // the same folder refuses to start. The mock's live under `.next/` (git- and eslint-ignored already) with names that start `dev`, which a `next build` of
  // the default folder keeps: `.next/dev-mock` (the e2e and the motion audit's dev server), `.next/dev-mockprod` (its production build, for timing).
  distDir: process.env.STUDIO_DIST_DIR || '.next',
  // The Brief schema, coverage, lint and event types are shared TypeScript source (studio/shared).
  transpilePackages: ['studio-shared'],
  // The dev badge sits on the workspace composer (bottom left), where every screen is compared with the approved artifact: off in mock
  // mode (the e2e shots and the demo), on in real dev.
  devIndicators: MOCK ? false : undefined,
  // Dev forwards what the browser logs to the terminal. In mock mode (e2e and the demo) the tests make Studio's own pages fail on
  // purpose (a malformed picture, a plan that does not read), and each one printed a stack here. The server's own errors still print.
  logging: MOCK ? { browserToTerminal: false } : undefined,
  turbopack: {
    root: workspaceRoot,
  },
  // The fast path, not the gate: every route under /api/mock is a test double (fixtures, and a read of specs/tidemark from disk), and the
  // gate is `mockRoute` in src/app/api/mock/studio/_lib.ts, which wraps every handler and answers 404 outside mock mode. Outside mock mode this
  // also rewrites the plain /api/mock paths, before a route file is tried, to a path that is not there (a 404 like any other, without the
  // handler's module being reached). It matches the raw path only: Next also tries the percent-decoded one (`/api/%6Dock/…`), which is why the
  // handlers carry the gate. (A proxy.ts would see both spellings, but it runs in front of every mock request in mock mode too, and
  // buffering the body of an upload the page then aborts printed `ECONNRESET` stacks in the e2e log.)
  // `rewrites()` reads the flag inline, not through MOCK, so src/lib/mock/gate.test.ts can flip it.
  // STUDIO_API_PROXY (a Studio whose website and API are on two hosts with no shared domain, e.g. Vercel and Railway): this site passes
  // /apis on to the API, so the browser sees one address and the session cookies (SameSite=Lax) are sent. NEXT_PUBLIC_API_URL is then
  // this site's own address, and the API's STUDIO_WEB_URL and GOOGLE_REDIRECT_URI name it too.
  async rewrites() {
    const api = (process.env.STUDIO_API_PROXY ?? '').replace(/\/+$/, '');
    const proxy = api ? [{ source: '/apis/:path*', destination: `${api}/apis/:path*` }] : [];
    return process.env.NEXT_PUBLIC_STUDIO_MOCK === '1' ? proxy : { beforeFiles: [{ source: '/api/mock/:path*', destination: '/not-here' }, ...proxy], afterFiles: [], fallback: [] };
  },
  // The browser runtime (/run/[slug]: a generated app or website running in a WebContainer in this tab) needs the page
  // cross-origin isolated. `credentialless` rather than `require-corp`: pictures and fonts from other sites still load (without
  // cookies). Only this page: the rest of Studio frames server previews, which isolation would block.
  // STUDIO_ISOLATED (a Studio whose builds run in sandboxes): every page is isolated, so the App tab runs the app in the browser too (a
  // page reached by a link keeps the state the first page was loaded with, so it is every page or none). The previews it frames say they
  // may be framed (STUDIO_FRAMED), and its pictures from the API are asked for with the session cookie (lib/studio/api.ts `credentials`).
  async headers() {
    const isolated = [{ key: 'Cross-Origin-Embedder-Policy', value: 'credentialless' }, { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' }];
    return [{ source: process.env.STUDIO_ISOLATED === '1' ? '/:path*' : '/run/:path*', headers: isolated }];
  },
  // A project is one workspace now (/p/[slug]?view=, spec §11.2): the old stage pages land on their view. Next passes the
  // request's own query (?ask=, ?job=) through to the destination.
  async redirects() {
    return [
      { source: '/p/:slug/brief', destination: '/p/:slug?view=brief', permanent: true },
      { source: '/p/:slug/spec', destination: '/p/:slug?view=build', permanent: true },   // the Plan view's old page: the plan is made in the build
      { source: '/p/:slug/build', destination: '/p/:slug?view=build', permanent: true },
      { source: '/p/:slug/build/:job', destination: '/p/:slug?view=build&job=:job', permanent: true },
      { source: '/p/:slug/preview', destination: '/p/:slug?view=app', permanent: true },
      { source: '/p/:slug/usage', destination: '/p/:slug?sheet=usage', permanent: true },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
    ],
  },
};

export default nextConfig;
