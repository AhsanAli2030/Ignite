/** The worlds the studio's recent 3D parallax sites were made of, newest first: what a new one keeps clear of. */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { cinemaLookSchema, depthWorldSchema, type SiteCinemaLook, type SiteDepthWorld } from 'studio-shared';
import { allSpecRoots, ownSpecDir } from './common.ts';

export function recentDepthWorlds(slug: string, count = 4): (SiteDepthWorld & { slug: string })[] {
  const rows: (SiteDepthWorld & { slug: string; at: number })[] = [];
  for (const root of allSpecRoots()) {
    for (const s of readdirSync(root)) {
      const dir = path.join(root, s);
      const f = path.join(dir, 'plan.json');
      if (ownSpecDir(slug, dir) || !existsSync(f)) continue;
      try {
        const w = depthWorldSchema.safeParse(JSON.parse(readFileSync(f, 'utf8')).depth);
        if (w.success) rows.push({ ...w.data, slug: s, at: statSync(f).mtimeMs });
      } catch { /* a broken file */ }
    }
  }
  return rows.sort((a, b) => b.at - a.at).slice(0, count).map(({ at: _at, ...w }) => w);
}

/** The looks the studio's recent cinematic sites were graded in, newest first. */
export function recentCinemaLooks(slug: string, count = 4): (SiteCinemaLook & { slug: string })[] {
  const rows: (SiteCinemaLook & { slug: string; at: number })[] = [];
  for (const root of allSpecRoots()) {
    for (const s of readdirSync(root)) {
      const dir = path.join(root, s);
      const f = path.join(dir, 'plan.json');
      if (ownSpecDir(slug, dir) || !existsSync(f)) continue;
      try {
        const w = cinemaLookSchema.safeParse(JSON.parse(readFileSync(f, 'utf8')).cinema);
        if (w.success) rows.push({ ...w.data, slug: s, at: statSync(f).mtimeMs });
      } catch { /* a broken file */ }
    }
  }
  return rows.sort((a, b) => b.at - a.at).slice(0, count).map(({ at: _at, ...w }) => w);
}
