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
  // A project is one workspace now (/p/[slug]?view=, spec §11.2): the old stage pages land on their view. Next passes the
  // request's own query (?ask=, ?job=) through to the destination.
  // Every route under /api/mock is a test double (fixtures, and a read of specs/tidemark from disk): it answers only in mock mode. In any
  // other build the whole folder is rewritten, before a route file is tried, to a path that is not there: a 404 like any other path that
  // is not there, and a route added under /api/mock later is covered without a check of its own. (A proxy.ts would do the same, but it
  // runs in front of every mock request in mock mode too, and buffering the body of an upload that the page then aborts printed
  // `ECONNRESET` stacks in the e2e log; the rewrite adds nothing to the request path of mock mode.)
  async rewrites() {
    return process.env.NEXT_PUBLIC_STUDIO_MOCK === '1' ? [] : { beforeFiles: [{ source: '/api/mock/:path*', destination: '/not-here' }], afterFiles: [], fallback: [] };
  },
  async redirects() {
    return [
      { source: '/p/:slug/brief', destination: '/p/:slug?view=brief', permanent: true },
      { source: '/p/:slug/spec', destination: '/p/:slug?view=plan', permanent: true },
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
