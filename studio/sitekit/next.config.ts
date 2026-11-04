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
