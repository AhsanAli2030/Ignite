/** What the website runners share: their arguments, where a site's files live, reading its plan and look. */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STYLES, isPremiumStyles, stylesOf, siteAssetSchema, siteBriefSchema, siteLookSchema, sitePlanSchema, siteReferenceSchema, type SiteAsset, type SiteBrief, type SiteLook, type SitePlan, type SiteReference } from 'studio-shared';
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

/** A site's own folder in site-specs/: its plan, look, design and uploads. */
export const realSpecDir = (slug: string) => path.join(ROOT, 'site-specs', slug);
/**
 * Where a runner reads and writes a site's plan, look and design: its folder in site-specs/, or, for a design made in
 * the background (a LOOK job, `STUDIO_SITE_SPEC_ROOT` = that job's prep folder), a folder of its own, so nothing it
 * writes reaches the project until a run applies it. Read on every call: a runner may set it before its first use.
 */
export const specDir = (slug: string) => (process.env.STUDIO_SITE_SPEC_ROOT ? path.join(process.env.STUDIO_SITE_SPEC_ROOT, slug) : realSpecDir(slug));
/** Whether `dir` is this site's own (its real folder, or its background design's): never "another site". */
export const ownSpecDir = (slug: string, dir: string) => dir === specDir(slug) || dir === realSpecDir(slug);
export const siteDir = (slug: string) => path.join(ROOT, 'gen-sites', slug);
export const KIT_DIR = path.join(ROOT, 'studio', 'sitekit');
/**
 * The kit's reference, and the pieces of each heavy part the site uses (film, depth, live 3D), only for sites that use
 * them. A Premium site (two or three parts) also gets KIT-PREMIUM.md, before the parts' own docs: how they share one site.
 */
export const kitDoc = (brief?: Pick<SiteBrief, 'experience'> | null) => {
  const styles = stylesOf(brief);
  const read = (f: string) => readFileSync(path.join(KIT_DIR, f), 'utf8');
  return `${read('KIT.md')}${isPremiumStyles(styles) ? read('KIT-PREMIUM.md') : ''}${styles.map((s) => read(STYLES[s].kitDoc)).join('')}`;
};
/**
 * The prompt addenda of the site's parts (`plan-content` → plan-content-depth.md), or nothing for a site with only the
 * ordinary moves. A Premium site gets the premium preface first (plan-content-premium.md), then each part's addendum.
 */
export const stylePrompt = (base: string, brief?: Pick<SiteBrief, 'experience'> | null) => {
  const styles = stylesOf(brief);
  return [...(isPremiumStyles(styles) ? [prompt(`${base}-premium.md`)] : []), ...styles.map((s) => prompt(`${base}-${s}.md`))].join('\n\n');
};

/**
 * STUDIO_HISTORY_IGNORE_BEFORE as a time (an ISO date-time, or epoch milliseconds), or null when it is unset or unreadable:
 * the moment a measurement round began. Names on the hide list are hidden only for entries older than it.
 */
export function historyCutoff(): number | null {
  const v = process.env.STUDIO_HISTORY_IGNORE_BEFORE?.trim();
  if (!v) return null;
  const t = /^\d+$/.test(v) ? Number(v) : Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

/**
 * Sites a measurement run hides from history (STUDIO_HISTORY_IGNORE: comma-separated slugs, or a file of one slug per line),
 * so an "after" round is drawn against the same past as its "before" round. Unset in normal use.
 *
 * A round that rebuilds the same requests gets the same names, and a name alone would hide the round's new sites from each
 * other. With STUDIO_HISTORY_IGNORE_BEFORE set, a listed name is hidden only for an entry older than that time: `at` is when
 * the entry was made (epoch ms, or a function that finds it, called only for a listed name), and an entry at or after the
 * cutoff counts. An entry whose time is unknown stays hidden. Without the cutoff, a listed name is always hidden.
 */
export function hiddenFromHistory(slug: string, at?: number | (() => number | undefined)): boolean {
  const v = process.env.STUDIO_HISTORY_IGNORE;
  if (!v) return false;
  let list: string[];
  try { list = existsSync(v) ? readFileSync(v, 'utf8').split(/\s+/) : v.split(','); } catch { list = v.split(','); }
  if (!list.map((s) => s.trim()).filter(Boolean).includes(slug)) return false;
  const cutoff = historyCutoff();
  if (cutoff === null) return true;
  const when = typeof at === 'function' ? at() : at;
  return !(typeof when === 'number' && Number.isFinite(when) && when >= cutoff);
}

/** When a history entry kept in files was made: the first file's `drawnAt` (ISO, as an app's look.json has), else the newest change to any of the files. */
export function entryTime(...files: string[]): number | undefined {
  try {
    const drawn = Date.parse((JSON.parse(readFileSync(files[0], 'utf8')) as { drawnAt?: string } | null)?.drawnAt ?? '');
    if (Number.isFinite(drawn)) return drawn;
  } catch { /* not there, or not JSON: its date on disk */ }
  const times = files.flatMap((f) => { try { return [statSync(f).mtimeMs]; } catch { return []; } });
  return times.length ? Math.max(...times) : undefined;
}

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

/** Written whole or not at all; the temporary name is this write's own, so two processes never share one. */
export function writeAtomic(file: string, text: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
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
/** What an Explore job brought in, and which images it was (the rest are the person's own). */
export const readReference = (slug: string) => readSchema(path.join(specDir(slug), 'reference', 'reference.json'), siteReferenceSchema) as SiteReference | null;
export const readIngested = (slug: string) => new Set(readSchema(path.join(specDir(slug), 'ingested.json'), z.array(z.string())) ?? []);

/** A block of data in a prompt: scraped or stored text can't close its tag and start talking. */
export const dataBlock = (tag: string, text: string) => `<${tag}>\n${text.replace(/</g, '‹')}\n</${tag}>`;

/** The recipients a form may name: only what the person gave. */
export function recipients(b: SiteBrief): Set<string> {
  return new Set([b.contact.email, ...b.contact.forms.map((f) => f.sendTo)].map((x) => x.trim().toLowerCase()).filter(Boolean));
}

export const readBrief = (file: string) => siteBriefSchema.parse(JSON.parse(readFileSync(file, 'utf8'))) as SiteBrief;
export const readDirection = (slug: string): { summary: string; lines: string[] } | null => {
  const f = path.join(specDir(slug), 'direction.json');
  try { return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null; } catch { return null; }
};

/** The brief as a prompt reads it: what the person said (their description as typed and each thing they asked for, when the Brief has them), without the empty parts. */
export function briefText(b: SiteBrief): string {
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) { const a = v.map(strip).filter((x) => x !== undefined); return a.length ? a : undefined; }
    if (v && typeof v === 'object') {
      const e = Object.entries(v).map(([k, x]) => [k, strip(x)] as const).filter(([, x]) => x !== undefined);
      return e.length ? Object.fromEntries(e) : undefined;
    }
    return v === '' || v === null ? undefined : v;
  };
  // of the kit's record, what it is for and the person's own words about it: the rest is bookkeeping
  const kit = { why: b.kit.why, inThePersonsWords: b.kit.said.map((x) => x.text) };
  // what the person said and asked for (`said`, `asks`) is read by every planner, unless STUDIO_ASKS is off
  const asked = process.env.STUDIO_ASKS === 'off' ? { said: undefined, asks: undefined } : {};
  return JSON.stringify(strip({ ...b, ...asked, kit, source: b.source ? { changes: b.source.changes } : undefined, site: { ...b.site, slug: undefined }, context: { ...b.context, depth: undefined, depthLocked: undefined, persona: undefined } }), null, 1);
}

/** The route file of a plan page: "/" is the home page, "/our-work" a folder of its own. */
export const pageFile = (p: string) => (p === '/' ? 'src/app/(pages)/page.tsx' : `src/app/(pages)${p}/page.tsx`);

/** For checkFile: the section ids the plan gives the page whose route file is `rel`, read from the plan as it is when asked (a change adds pages). */
export const sectionIdsOf = (plan: () => SitePlan) => (rel: string) => plan().pages.find((p) => pageFile(p.path) === rel)?.sections.map((s) => s.id);
