/** What the website runners share: their arguments, where a site's files live, reading its plan and look. */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteAssetSchema, siteBriefSchema, siteLookSchema, sitePlanSchema, type SiteAsset, type SiteBrief, type SiteLook, type SitePlan } from 'studio-shared';
import { z } from 'zod';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = process.cwd();
export const prompt = (name: string) => readFileSync(path.join(HERE, '..', '..', 'prompt', 'site', name), 'utf8').replace(/^<!--.*?-->\n/, '');

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

export function need(name: string): string {
  const v = arg(name);
  if (!v) { process.stderr.write(`missing --${name}\n`); process.exit(1); }
  return v;
}

export const specDir = (slug: string) => path.join(ROOT, 'site-specs', slug);
export const siteDir = (slug: string) => path.join(ROOT, 'gen-sites', slug);
export const KIT_DIR = path.join(ROOT, 'studio', 'sitekit');

/**
 * Every Studio's site-specs on this machine: this checkout's, the main one's and each replica's. What a site keeps
 * clear of has to count them all, or two Studios go on drawing the same design without knowing it.
 */
export function allSpecRoots(): string[] {
  const main = ROOT.split(`${path.sep}.claude${path.sep}worktrees${path.sep}`)[0];
  const replicas = path.join(main, '.claude', 'worktrees');
  const others = existsSync(replicas) ? readdirSync(replicas, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(replicas, d.name, 'site-specs')) : [];
  return [...new Set([path.join(ROOT, 'site-specs'), path.join(main, 'site-specs'), ...others])].filter((d) => existsSync(d));
}

export function writeAtomic(file: string, text: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, text);
  renameSync(`${file}.tmp`, file);
}

function readSchema<T>(file: string, schema: z.ZodType<T>): T | null {
  try {
    return schema.parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}

export const readPlan = (slug: string) => readSchema(path.join(specDir(slug), 'plan.json'), sitePlanSchema) as SitePlan | null;
export const readLook = (slug: string) => readSchema(path.join(specDir(slug), 'look.json'), siteLookSchema) as SiteLook | null;
export const writePlan = (slug: string, plan: SitePlan) => writeAtomic(path.join(specDir(slug), 'plan.json'), JSON.stringify(plan, null, 2));
export const writeLook = (slug: string, look: SiteLook) => writeAtomic(path.join(specDir(slug), 'look.json'), JSON.stringify(look, null, 2));
export const readAssets = (slug: string) => (readSchema(path.join(specDir(slug), 'assets.json'), z.array(siteAssetSchema)) as SiteAsset[] | null) ?? [];
export const readBrief = (file: string) => siteBriefSchema.parse(JSON.parse(readFileSync(file, 'utf8'))) as SiteBrief;
export const readDirection = (slug: string): { summary: string; lines: string[] } | null => {
  const f = path.join(specDir(slug), 'direction.json');
  try { return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null; } catch { return null; }
};

/** The brief as a prompt reads it: what the person said, without the empty parts. */
export function briefText(b: SiteBrief): string {
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) { const a = v.map(strip).filter((x) => x !== undefined); return a.length ? a : undefined; }
    if (v && typeof v === 'object') {
      const e = Object.entries(v).map(([k, x]) => [k, strip(x)] as const).filter(([, x]) => x !== undefined);
      return e.length ? Object.fromEntries(e) : undefined;
    }
    return v === '' || v === null ? undefined : v;
  };
  return JSON.stringify(strip({ ...b, site: { ...b.site, slug: undefined }, context: { ...b.context, depth: undefined, depthLocked: undefined, persona: undefined } }), null, 1);
}

/** The route file of a plan page: "/" is the home page, "/our-work" a folder of its own. */
export const pageFile = (p: string) => (p === '/' ? 'src/app/(pages)/page.tsx' : `src/app/(pages)${p}/page.tsx`);

/** For checkFile: the section ids the plan gives the page whose route file is `rel`, read from the plan as it is when asked (a change adds pages). */
export const sectionIdsOf = (plan: () => SitePlan) => (rel: string) => plan().pages.find((p) => pageFile(p.path) === rel)?.sections.map((s) => s.id);
