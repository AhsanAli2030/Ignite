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

const workspaceRoot = findWorkspaceRoot(path.dirname(fileURLToPath(import.meta.url)));

const nextConfig: NextConfig = {
  // APP_API_PROXY: the API answers on the web's own address (a preview in a sandbox, the app running in a browser), so its
  // session cookies are the page's own. Unset (development, a deployment), nothing is proxied.
  async rewrites() {
    return process.env.APP_API_PROXY ? [{ source: '/apis/:path*', destination: `${process.env.APP_API_PROXY}/apis/:path*` }] : [];
  },
  turbopack: {
    root: workspaceRoot,
  },
  // `next dev` serves its dev resources only to the hosts it knows (localhost, by default): opened by another name
  // (a LAN or tailnet host) the page would load and never come to life. DEV_ALLOWED_ORIGINS: those names, comma-separated.
  allowedDevOrigins: (process.env.DEV_ALLOWED_ORIGINS ?? '').split(',').map((h) => h.trim()).filter(Boolean),
  // An uploaded SVG is a document: opened on its own it would run in this app's origin, so /media is served sandboxed
  // (shown in an <img> it never runs anything either way).
  async headers() {
    return [{ source: '/media/:path*', headers: [{ key: 'Content-Security-Policy', value: 'sandbox' }] }];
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
