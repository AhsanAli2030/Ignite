import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { z } from 'zod';
import { SITE_SPECS } from '../paths';
import { siteLookSchema, sitePlanSchema, type SiteLook, type SitePlan } from '../shared';

/** A website's folder on disk (site-specs/<slug>): its plan, look, uploads and the list of uploads. */
export const siteSpecDir = (slug: string, root = SITE_SPECS) => path.join(root, slug);

/** A file of the site's folder, parsed against its schema; null when it is missing or does not fit. Plain reads, no Nest: SiteService and ProjectsService both call them. */
export function readSiteFile<T>(slug: string, file: string, schema: z.ZodType<T>, root = SITE_SPECS): T | null {
  try {
    return schema.parse(JSON.parse(readFileSync(path.join(siteSpecDir(slug, root), file), 'utf8')));
  } catch {
    return null;
  }
}

export const readSitePlan = (slug: string, root = SITE_SPECS) => readSiteFile(slug, 'plan.json', sitePlanSchema, root) as SitePlan | null;
export const readSiteLook = (slug: string, root = SITE_SPECS) => readSiteFile(slug, 'look.json', siteLookSchema, root) as SiteLook | null;
