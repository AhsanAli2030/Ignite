import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// The packages are linked in from the monorepo's root, so Turbopack has to treat that root as the project's.
// Found by walking up to the package.json that declares "workspaces", so the same file works from
// studio/sitekit and from a site at any depth.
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

const nextConfig: NextConfig = {
  devIndicators: false,
  turbopack: {
    root: findWorkspaceRoot(path.dirname(fileURLToPath(import.meta.url))),
  },
  // `next dev` serves its dev resources only to the hosts it knows (localhost, by default): opened by another name
  // (a LAN or tailnet host) the page would load and never come to life. DEV_ALLOWED_ORIGINS: those names, comma-separated.
  allowedDevOrigins: (process.env.DEV_ALLOWED_ORIGINS ?? '').split(',').map((h) => h.trim()).filter(Boolean),
  // An uploaded SVG is a document: opened on its own it would run in this app's origin, so /media is served sandboxed
  // (shown in an <img> it never runs anything either way).
  // STUDIO_FRAMED (a preview Studio frames): it may be framed by a cross-origin isolated page (Studio's App tab, where the app
  // also runs in the browser), which only frames pages that say so.
  async headers() {
    return [
      { source: '/media/:path*', headers: [{ key: 'Content-Security-Policy', value: 'sandbox' }] },
      ...(process.env.STUDIO_FRAMED ? [{ source: '/:path*', headers: [{ key: 'Cross-Origin-Embedder-Policy', value: 'credentialless' }, { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' }] }] : []),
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
