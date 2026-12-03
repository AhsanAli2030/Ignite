/**
 * A site's folder: a copy of the kit (minus its gallery and samples), its packages linked rather than installed,
 * the files Studio generates, the uploads. Idempotent: what agents wrote stays, and kit-owned files are refreshed.
 */
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stylesOf, type PlanPage, type SiteAsset, type SiteBrief, type SiteLook, type SitePlan, type Style } from 'studio-shared';
import { KIT_DIR, ROOT, pageFile, readBrief, siteDir, specDir, writeAtomic } from './common.ts';
import { footerStubSource, generated, headerStubSource, pagePlaceholderSource, pageRouteSource, planRevision, sectionFile, sectionStubSource } from './generate.ts';
import { readModels, modelsDir } from './model-source.ts';
import { readVideos, videosDir } from './video-source.ts';
import { picturesDir, readPictures } from './picture-source.ts';

/** Copied from the kit every time: agents can't edit these, so a fix to the kit reaches the site. */
const KIT_ROOT = ['next.config.ts', 'tsconfig.json', 'postcss.config.mjs', 'next-env.d.ts', '.env.example', 'src/components/studio-bridge.tsx', 'src/components/studio-point.ts', 'src/kit'];
/** Everything in the kit's src/app except its gallery and sample pages. */
const kitOwned = () => [...KIT_ROOT, ...readdirSync(path.join(KIT_DIR, 'src', 'app')).filter((n) => n !== '(kit)' && n !== '(pages)').map((n) => `src/app/${n}`)];
/** A real node_modules whose entries point where the kit's point: no install, no lockfile change, no network. */
function linkPackages(dir: string) {
  const from = path.join(KIT_DIR, 'node_modules');
  const to = path.join(dir, 'node_modules');
  if (!existsSync(from)) throw new Error('studio/sitekit has no node_modules: run bun install at the repo root');
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  const link = (name: string, into: string) => {
    const source = path.join(from, name);
    const target = path.join(into, path.basename(name));
    symlinkSync(path.relative(path.dirname(target), realpathSync(source)), target);
  };
  for (const name of readdirSync(from)) {
    if (name.startsWith('@') || name === '.bin') {
      const sub = path.join(to, name);
      mkdirSync(sub, { recursive: true });
      for (const inner of readdirSync(path.join(from, name))) link(path.join(name, inner), sub);
    } else if (!name.startsWith('.')) {
      link(name, to);
    }
  }
}

/** A site set up before the kit gained a package has its kit refreshed here, so it needs that package linked too. */
function hasEveryPackage(nm: string): boolean {
  const from = path.join(KIT_DIR, 'node_modules');
  return readdirSync(from).every((name) => {
    if (name.startsWith('.')) return true;
    if (name.startsWith('@')) return readdirSync(path.join(from, name)).every((inner) => existsSync(path.join(nm, name, inner)));
    return existsSync(path.join(nm, name));
  });
}

function packageJson(slug: string, webPort: number) {
  const kit = JSON.parse(readFileSync(path.join(KIT_DIR, 'package.json'), 'utf8'));
  return JSON.stringify({
    name: `${slug}-site`, version: '0.1.0', private: true,
    scripts: { dev: `next dev -p ${webPort}`, build: 'next build', start: `next start -p ${webPort}` },
    dependencies: kit.dependencies, devDependencies: kit.devDependencies,
  }, null, 2);
}

/** The styles in the site's brief (none when it has no brief yet). */
function briefStyles(slug: string): Style[] {
  const file = path.join(specDir(slug), 'brief.json');
  try {
    return existsSync(file) ? stylesOf(readBrief(file)) : [];
  } catch {
    return [];
  }
}

/** Copies the uploads into public/media and rewrites the lookup: run again whenever new ones arrive. */
export function syncAssets(slug: string, assets: SiteAsset[]) {
  const dir = siteDir(slug);
  const media = path.join(dir, 'public', 'media');
  mkdirSync(media, { recursive: true });
  for (const a of assets) {
    const src = path.join(specDir(slug), 'assets', a.file);
    if (existsSync(src)) copyFileSync(src, path.join(media, a.file));
  }
  syncVideos(slug);
  syncModels(slug);
  syncPictures(slug);
}

/**
 * One media folder kept in step with its records, key by key, while the site may be running: a key is copied into a
 * temporary folder and renamed into place (a page never sees half of one), a key whose files haven't changed is left
 * alone, and only keys no record names any more are removed. Never the whole folder at once: that 404s a running
 * site's media. What was copied is remembered in `.studio/media.json`, outside public/.
 */
/**
 * What a media item's copy in the site stands for: its record and the size and time of each of its files, so an item
 * made again under the same key (a new grade, another model) is copied again though its file names are the same.
 */
function sigOf(from: string, names: string[], record: unknown): string {
  const st = (f: string) => { try { const s = statSync(path.join(from, f)); return `${s.size}:${Math.round(s.mtimeMs)}`; } catch { return '-'; } };
  return JSON.stringify([record, names.map((f) => `${f}:${st(f)}`)]);
}

/**
 * `keep`: items being made again right now (their files are gone for a moment): the site keeps the copy it has until
 * the new one is ready, so the running site never loses a picture, model or clip it shows.
 */
function syncKeyed(slug: string, kind: string, target: string, keys: { key: string; sig: string; copy: (into: string) => void }[], keep: string[] = []) {
  const dir = siteDir(slug);
  const stampFile = path.join(dir, '.studio', 'media.json');
  let stamps: Record<string, string> = {};
  try { stamps = JSON.parse(readFileSync(stampFile, 'utf8')); } catch { /* none yet */ }
  mkdirSync(target, { recursive: true });
  const want = new Set([...keys.map((k) => k.key), ...keep]);
  for (const name of readdirSync(target)) {
    if (want.has(name)) continue;
    rmSync(path.join(target, name), { recursive: true, force: true });
    delete stamps[`${kind}/${name}`];
  }
  for (const k of keys) {
    const dest = path.join(target, k.key);
    if (existsSync(dest) && stamps[`${kind}/${k.key}`] === k.sig) continue;
    const tmp = path.join(target, `.tmp-${k.key}-${process.pid}`);
    const old = path.join(target, `.old-${k.key}-${process.pid}`);
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    k.copy(tmp);
    if (existsSync(dest)) renameSync(dest, old);
    renameSync(tmp, dest);
    rmSync(old, { recursive: true, force: true });
    stamps[`${kind}/${k.key}`] = k.sig;
  }
  mkdirSync(path.dirname(stampFile), { recursive: true });
  writeFileSync(stampFile, JSON.stringify(stamps));
}

/**
 * A 3D parallax site's prepared photos into public/media/pictures/<key>/, and their lookup into src/site/pictures.ts.
 * Every site has the file, which the kit imports: on any other site it is empty.
 */
export function syncPictures(slug: string) {
  const dir = siteDir(slug);
  const target = path.join(dir, 'public', 'media', 'pictures');
  const entries: string[] = [];
  const keys: Parameters<typeof syncKeyed>[3] = [];
  const keep: string[] = [];
  for (const p of readPictures(slug)) {
    const from = path.join(picturesDir(slug), p.key);
    const files = [p.files.photo, p.files.back, p.files.subject, ...p.files.bands.map((b) => b.file)];
    if (!existsSync(path.join(from, p.files.photo))) {
      // being cut again: the site keeps the copy it has, if it has one
      if (!existsSync(path.join(target, p.key))) continue;
      keep.push(p.key);
    } else {
      // the planes and the cut-out; the depth map stays in the spec
      keys.push({ key: p.key, sig: sigOf(from, files, p.files), copy: (into) => {
        mkdirSync(path.join(into, 'bands'), { recursive: true });
        for (const f of files) if (existsSync(path.join(from, f))) copyFileSync(path.join(from, f), path.join(into, f));
      } });
    }
    const at = (f: string) => `/media/pictures/${p.key}/${f}`;
    const entry = { photo: at(p.files.photo), subject: at(p.files.subject), back: at(p.files.back), bands: p.files.bands.map((b) => ({ src: at(b.file), near: b.near })), width: p.width, height: p.height, alt: p.alt, cutout: p.cutout, box: p.box, focal: p.focal };
    entries.push(`  ${JSON.stringify(p.key)}: ${JSON.stringify(entry)},`);
  }
  syncKeyed(slug, 'pictures', target, keys, keep);
  writeAtomic(path.join(dir, 'src', 'site', 'pictures.ts'), `import type { SitePictures } from '@/kit';\n\nexport const pictures: SitePictures = {${entries.length ? `\n${entries.join('\n')}\n` : ''}};\n`);
}

/**
 * A WebGL (or 3D parallax) site's 3D models into public/media/models/<key>/, their lookup into src/site/models.ts, and the credits its
 * footer shows into src/site/credits.ts. Every site has both files, which the kit imports: on any other site, empty.
 */
export function syncModels(slug: string) {
  const dir = siteDir(slug);
  const live = briefStyles(slug).includes('webgl');
  const target = path.join(dir, 'public', 'media', 'models');
  const models = readModels(slug);
  const entries: string[] = [];
  const keys: Parameters<typeof syncKeyed>[3] = [];
  const keep: string[] = [];
  for (const m of models) {
    const from = path.join(modelsDir(slug), m.key);
    // the site needs the model and its still; Studio's other renders stay in the spec. A model rendered for a parallax
    // site (taken apart, turned) is shown only as those pictures: it needs its GLB only when the site is 3D WebGL too.
    const flat = !!(m.cut?.length || m.turn) && !live;
    if (!existsSync(path.join(from, m.files.glb))) {
      // being made again: the site keeps the copy it has, if it has one
      if (!existsSync(path.join(target, m.key))) continue;
      keep.push(m.key);
    } else {
      keys.push({ key: m.key, sig: sigOf(from, [m.files.glb, m.files.poster, 'cut', 'turn'], [m.files, m.cut?.length ?? 0, m.turn?.frames ?? 0, flat]), copy: (into) => {
        for (const f of flat ? [m.files.poster] : [m.files.glb, m.files.poster]) copyFileSync(path.join(from, f), path.join(into, f));
        if (m.cut?.length && existsSync(path.join(from, 'cut'))) cpSync(path.join(from, 'cut'), path.join(into, 'cut'), { recursive: true });
        if (m.turn && existsSync(path.join(from, 'turn'))) cpSync(path.join(from, 'turn'), path.join(into, 'turn'), { recursive: true });
      } });
    }
    const entry = {
      glb: `/media/models/${m.key}/${m.files.glb}`, poster: `/media/models/${m.key}/${m.files.poster}`, alt: m.alt, name: m.name,
      ...(m.materials.some((x) => x.area) ? { parts: m.materials.filter((x) => x.area).map((x) => ({ material: x.name, area: x.area })) } : {}),
      ...(m.variants.length ? { variants: m.variants } : {}),
      ...(m.looks.length ? { looks: m.looks } : {}),
      ...(m.hotspots.length ? { hotspots: m.hotspots.map(({ id, title, text, point, normal }) => ({ id, title, text, point, normal })) } : {}),
      ...(m.meshes ? { meshes: m.meshes } : {}),
      ...(m.cut?.length ? { cut: { whole: `/media/models/${m.key}/cut/whole.webp`, parts: m.cut.map((x) => ({ src: `/media/models/${m.key}/cut/${x.file}`, box: x.box, anchor: x.anchor, out: x.out })) } } : {}),
      ...(m.turn ? { turn: { base: `/media/models/${m.key}/turn/`, frames: m.turn.frames, size: m.turn.size } } : {}),
    };
    entries.push(`  ${JSON.stringify(m.key)}: ${JSON.stringify(entry)},`);
  }
  syncKeyed(slug, 'models', target, keys, keep);
  // the finishes' detail maps, for looks that paint a part: only a site with models has them (copied once)
  const finishes = path.join(dir, 'public', 'media', 'finishes');
  if (entries.length && !existsSync(finishes)) cpSync(path.join(KIT_DIR, 'public', 'media', 'finishes'), finishes, { recursive: true });
  writeAtomic(path.join(dir, 'src', 'site', 'models.ts'), `import type { SiteModels } from '@/kit';\n\nexport const models: SiteModels = {${entries.length ? `\n${entries.join('\n')}\n` : ''}};\n`);
  const credits = [...new Set(entries.length ? models.map((m) => m.credit).filter(Boolean) : [])];
  writeAtomic(path.join(dir, 'src', 'site', 'credits.ts'), `// Who made what this site shows, as its licences ask: the footer lists these.\nexport const credits: string[] = ${JSON.stringify(credits)};\n`);
}

/**
 * A cinematic site's clips into public/media/video/<key>/, and their lookup into src/site/videos.ts. Every site has the
 * file, which the kit imports: on any other site it is empty.
 */
export function syncVideos(slug: string) {
  const dir = siteDir(slug);
  const target = path.join(dir, 'public', 'media', 'video');
  const videos = readVideos(slug);
  const entries: string[] = [];
  const keys: Parameters<typeof syncKeyed>[3] = [];
  const keep: string[] = [];
  for (const v of videos) {
    const from = path.join(videosDir(slug), v.key);
    if (!existsSync(path.join(from, v.files.mp4))) {
      // being encoded again: the site keeps the clip it has, if it has one
      if (!existsSync(path.join(target, v.key))) continue;
      keep.push(v.key);
    } else {
      const files = [...Object.values(v.files).filter((x): x is string => typeof x === 'string'), 'frames'];
      keys.push({ key: v.key, sig: sigOf(from, files, v.files), copy: (into) => cpSync(from, into, { recursive: true }) });
    }
    const at = (f?: string) => (f ? `/media/video/${v.key}/${f}` : undefined);
    const entry = {
      mp4: at(v.files.mp4), webm: at(v.files.webm), mobile: at(v.files.mobile), scrub: at(v.files.scrub), poster: at(v.files.poster),
      av1: at(v.files.av1), mobileAv1: at(v.files.mobileAv1), posterMobile: at(v.files.posterMobile), sprite: at(v.files.sprite),
      ...(v.files.frames ? { frames: { base: `/media/video/${v.key}/frames/`, count: v.files.frames } } : {}),
      width: v.width, height: v.height, duration: v.duration, alt: v.alt,
      ...(v.focal ? { focal: v.focal } : {}), ...(v.lqip ? { lqip: v.lqip } : {}), ...(v.loop ? { loop: true } : {}),
    };
    entries.push(`  ${JSON.stringify(v.key)}: ${JSON.stringify(entry)},`);
  }
  syncKeyed(slug, 'video', target, keys, keep);
  writeAtomic(path.join(dir, 'src', 'site', 'videos.ts'), `import type { SiteVideos } from '@/kit';\n\nexport const videos: SiteVideos = {${entries.length ? `\n${entries.join('\n')}\n` : ''}};\n`);
}

/**
 * Every page's route from the plan, and a stub for anything not written yet, so the whole site runs from the first
 * second. What a writer already wrote stays; pages and sections the plan no longer has go. `keepSections` (the one
 * run's first set-up, when the pages have no words yet): every page gets a placeholder route and nothing under
 * src/sections is touched, so a run started again keeps what was written; each page then arrives through
 * `addPageRoutes`.
 */
export function writeRoutes(slug: string, plan: SitePlan, opts: { keepSections?: boolean } = {}) {
  const dir = siteDir(slug);
  rmSync(path.join(dir, 'src', 'app', '(pages)'), { recursive: true, force: true });
  const write = (rel: string, text: string) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
  if (opts.keepSections) {
    for (const p of plan.pages) write(pageFile(p.path), p.sections.length ? pageRouteSource(p) : pagePlaceholderSource(p));
  } else {
    const keep = new Set(plan.pages.map((p) => p.key));
    const sections = path.join(dir, 'src', 'sections');
    if (existsSync(sections)) for (const n of readdirSync(sections)) if (!keep.has(n)) rmSync(path.join(sections, n), { recursive: true, force: true });
    for (const p of plan.pages) writePage(slug, p);
  }
  // the footer's form, when the site's variety card names one (variety.ts): then even the stub is the kit's footer in that form
  let foot: string | undefined;
  try { const f = JSON.parse(readFileSync(path.join(specDir(slug), 'variety.json'), 'utf8')).footer; if (typeof f === 'string' && /^[a-z-]+$/.test(f)) foot = f; } catch { /* no card: a plain stub */ }
  for (const [rel, source] of [['src/site/chrome/header.tsx', headerStubSource()], ['src/site/chrome/footer.tsx', footerStubSource(foot)]] as const) {
    if (!existsSync(path.join(dir, rel))) write(rel, source);
  }
}

/** The revision of the plan file on disk now: write plan.json first, then call this. */
export const revisionOf = (slug: string) => planRevision(readFileSync(path.join(specDir(slug), 'plan.json'), 'utf8'));
/** One page: its route, a stub for each section not written yet, and its section files the page no longer has removed. */
function writePage(slug: string, p: PlanPage) {
  const dir = siteDir(slug);
  const write = (rel: string, text: string) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeAtomic(path.join(dir, rel), text); };
  const wanted = new Set(p.sections.map((s) => `${s.id}.tsx`));
  const folder = path.join(dir, 'src', 'sections', p.key);
  // the stubs first, so the route never imports a file that isn't there yet
  for (const s of p.sections) if (!existsSync(path.join(dir, sectionFile(p.key, s.id)))) write(sectionFile(p.key, s.id), sectionStubSource(s));
  write(pageFile(p.path), p.sections.length ? pageRouteSource(p) : pagePlaceholderSource(p));
  if (existsSync(folder)) for (const n of readdirSync(folder)) if (n.endsWith('.tsx') && !wanted.has(n)) rmSync(path.join(folder, n), { force: true });
}

/** A page whose words and layout just arrived (the one run): its route and stubs, while the site runs. */
export function addPageRoutes(slug: string, page: PlanPage) {
  writePage(slug, page);
}

export function writeGenerated(slug: string, plan: SitePlan, look: SiteLook, brief: SiteBrief, assets: SiteAsset[]) {
  const dir = siteDir(slug);
  for (const [rel, text] of Object.entries(generated(plan, look, brief, assets, revisionOf(slug), dir))) writeAtomic(path.join(dir, rel), text);
}

export function scaffold(slug: string, webPort: number, parts: { plan: SitePlan; look: SiteLook; brief: SiteBrief; assets: SiteAsset[] }, opts: { keepSections?: boolean } = {}) {
  const dir = siteDir(slug);
  const root = path.join(ROOT, 'gen-sites');
  mkdirSync(root, { recursive: true });
  const ignore = path.join(root, '.gitignore');
  if (!existsSync(ignore)) writeFileSync(ignore, '# Generated websites: rebuilt from site-specs/. Nothing here is tracked.\n/*\n!/.gitignore\n');
  mkdirSync(dir, { recursive: true });
  for (const rel of kitOwned()) {
    const src = path.join(KIT_DIR, rel);
    const dest = path.join(dir, rel);
    if (!existsSync(src)) throw new Error(`The kit has no ${rel}`);
    rmSync(dest, { recursive: true, force: true });
    mkdirSync(path.dirname(dest), { recursive: true });
    cpSync(src, dest, { recursive: true });
  }
  writeRoutes(slug, parts.plan, opts);
  // the signature pieces the Plan wrote: a newer set replaces an older one; a plan without any leaves what is there
  const pieces = path.join(specDir(slug), 'pieces');
  if (existsSync(pieces)) {
    const components = path.join(dir, 'src', 'components');
    mkdirSync(components, { recursive: true });
    for (const n of readdirSync(components)) if (n !== 'studio-bridge.tsx' && n !== 'studio-point.ts') rmSync(path.join(components, n), { force: true });
    for (const n of readdirSync(pieces)) copyFileSync(path.join(pieces, n), path.join(components, n));
  }
  writeFileSync(path.join(dir, '.gitignore'), '.next/\n.outbox/\nnode_modules/\n.env\n.studio/\n');
  writeFileSync(path.join(dir, 'package.json'), packageJson(slug, webPort));
  const nm = path.join(dir, 'node_modules');
  if (!existsSync(nm) || !lstatSync(nm).isDirectory() || !hasEveryPackage(nm)) linkPackages(dir);
  writeGenerated(slug, parts.plan, parts.look, parts.brief, parts.assets);
  syncAssets(slug, parts.assets);
  return dir;
}
