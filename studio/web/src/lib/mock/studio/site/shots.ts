/**
 * The mock's screenshots of its websites: what the real API serves for a live site's tile is the crawl's picture of its home
 * page, and these are taken the same way (e2e/tools/site-shots.ts) from the Preview's own page. A shot is the site as the seed
 * has it; a site whose plan or look has changed in the mock since (a plan edit, Try another look) is no longer the one in the
 * file, and `shotOf` has none for it: the route draws its stand-in sketch of the site as it is now.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { SiteLook, SitePlan } from 'studio-shared';
import { SITES } from './fixtures';

/** Next serves from the web app's own folder: the shots are beside this file, in the source tree. */
const dir = () => path.join(process.cwd(), 'src', 'lib', 'mock', 'studio', 'site', 'shots');

/** The committed screenshot of this site's home page (WebP), or null when there is none or the site is no longer the seed's. */
export function shotOf(slug: string, plan: SitePlan | null, look: SiteLook | null): Buffer | null {
  const seed = SITES.find((f) => f.slug === slug);
  if (!seed?.plan || !seed.look || JSON.stringify([plan, look]) !== JSON.stringify([seed.plan, seed.look])) return null;
  try {
    return readFileSync(path.join(dir(), `${slug}.webp`));
  } catch {
    return null;   // a file that is missing: the drawn sketch
  }
}
