/**
 * 3D models for WebGL sites (a brief whose experience is `webgl`): CC0 models from Poly Haven, looked at by the Plan
 * agent like photographs, then made into one small GLB the site serves itself (meshopt geometry, WebP textures).
 *
 *   searchModels(query)            → candidates the Plan agent looks at (their renders), ids like "polyhaven:ArmChair_01"
 *   prepareModel(slug, key, found) → site-specs/<slug>/models/<key>/{model.glb, poster.png} and site-specs/<slug>/models.json
 *
 * Poly Haven's catalogue is cached for a day, and each model's files for good, in studio-data/model-cache/. Its API asks
 * for a unique User-Agent and a visible credit: every WebGL site's footer carries "3D models from Poly Haven".
 *
 *   bun studio/builder/src/site/model-source.ts --search "armchair"
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { siteModelSchema, type SiteModel } from 'studio-shared';
import { z } from 'zod';
import { ROOT, specDir, writeAtomic } from './common.ts';

const run = promisify(execFile);
const API = 'https://api.polyhaven.com';
const UA = 'CodeCraftStudio-SiteBuilder/1.0 (+website generator)';
const DAY = 24 * 3600_000;
/** A model heavier than this is made again with smaller textures. */
const MODEL_BUDGET = 2.5 * 1024 * 1024;
const GLTF_TRANSFORM = '@gltf-transform/cli@4.5.1';
export const POLY_HAVEN_CREDIT = '3D models from Poly Haven (CC0)';

const cacheDir = () => path.join(ROOT, 'studio-data', 'model-cache');
export const modelsDir = (slug: string) => path.join(specDir(slug), 'models');
const modelsFile = (slug: string) => path.join(specDir(slug), 'models.json');

export type ModelCandidate = { id: string; name: string; tags: string[]; categories: string[]; polycount: number; thumb: string; render: string };

async function get(url: string, timeout = 30_000): Promise<Response> {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`Poly Haven said ${r.status} for ${url.replace(API, '')}`);
  return r;
}

const entry = z.object({
  name: z.string(), categories: z.array(z.string()).default([]), tags: z.array(z.string()).default([]),
  polycount: z.number().optional(), download_count: z.number().optional(),
}).passthrough();

/** Every model's name, tags and categories: one request, kept a day. */
async function catalogue(): Promise<Record<string, z.infer<typeof entry>>> {
  const file = path.join(cacheDir(), 'catalogue.json');
  try {
    if (Date.now() - statSync(file).mtimeMs < DAY) return JSON.parse(readFileSync(file, 'utf8'));
  } catch { /* not cached */ }
  const raw = (await (await get(`${API}/assets?t=models`)).json()) as Record<string, unknown>;
  const out: Record<string, z.infer<typeof entry>> = {};
  for (const [id, v] of Object.entries(raw)) { const p = entry.safeParse(v); if (p.success) out[id] = p.data; }
  writeAtomic(file, JSON.stringify(out));
  return out;
}

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
const stem = (w: string) => w.replace(/(ies|es|s)$/, '');

/** The models that best match the words, most relevant first (a name match counts most, then tags, then categories). */
export async function searchModels(query: string, count = 8): Promise<ModelCandidate[]> {
  const all = await catalogue();
  const want = [...new Set(words(query).map(stem))];
  const scored = Object.entries(all).map(([id, m]) => {
    const name = words(m.name).map(stem);
    const tags = m.tags.flatMap(words).map(stem);
    const cats = m.categories.flatMap(words).map(stem);
    // "armchair" is "Arm Chair 01": the joined name and tags count too
    const joined = `${m.name} ${id}`.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const score = want.reduce((n, w) => n + (name.includes(w) ? 5 : w.length >= 4 && joined.includes(w) ? 4 : 0) + (tags.includes(w) ? 3 : 0) + (cats.includes(w) ? 2 : 0), 0);
    return { id, m, score: score + Math.min(1, (m.download_count ?? 0) / 50_000) };
  }).filter((x) => x.score >= 2).sort((a, b) => b.score - a.score).slice(0, count);
  return scored.map(({ id, m }) => ({
    id: `polyhaven:${id}`, name: m.name, tags: m.tags.slice(0, 8), categories: m.categories, polycount: m.polycount ?? 0,
    thumb: `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=320&height=320`,
    render: `https://cdn.polyhaven.com/asset_img/primary/${id}.png?height=900`,
  }));
}

/** One candidate by its id, from the catalogue (for an id the agent saw in an earlier search). */
export async function modelById(id: string): Promise<ModelCandidate | null> {
  const bare = id.replace(/^polyhaven:/, '');
  const m = (await catalogue())[bare];
  return m ? { id: `polyhaven:${bare}`, name: m.name, tags: m.tags.slice(0, 8), categories: m.categories, polycount: m.polycount ?? 0, thumb: `https://cdn.polyhaven.com/asset_img/thumbs/${bare}.png?width=320&height=320`, render: `https://cdn.polyhaven.com/asset_img/primary/${bare}.png?height=900` } : null;
}

const fileRef = z.object({ url: z.string(), md5: z.string().optional(), size: z.number().optional() });
const gltfFiles = z.object({ url: z.string(), md5: z.string().optional(), include: z.record(z.string(), fileRef).default({}) });

async function download(url: string, to: string, md5?: string) {
  if (existsSync(to) && (!md5 || createHash('md5').update(readFileSync(to)).digest('hex') === md5)) return;
  mkdirSync(path.dirname(to), { recursive: true });
  const data = Buffer.from(await (await get(url, 120_000)).arrayBuffer());
  if (md5 && createHash('md5').update(data).digest('hex') !== md5) throw new Error(`${path.basename(to)} arrived damaged`);
  writeFileSync(to, data);
}

/** A model's 1k glTF and every file it names, downloaded once (with their checksums). */
async function source(id: string): Promise<string> {
  const dir = path.join(cacheDir(), id, 'gltf');
  const main = path.join(dir, 'model.gltf');
  const files = (await (await get(`${API}/files/${id}`)).json()) as { gltf?: Record<string, { gltf?: unknown }> };
  const res = files.gltf?.['1k']?.gltf ?? files.gltf?.['2k']?.gltf;
  const g = gltfFiles.parse(res);
  await download(g.url, main, g.md5);
  for (const [rel, f] of Object.entries(g.include)) {
    if (rel.includes('..') || path.isAbsolute(rel)) throw new Error(`${id} names a file outside itself`);
    await download(f.url, path.join(dir, rel), f.md5);
  }
  return main;
}

/** One GLB: meshopt geometry, WebP textures at `size` px, simplified where it can be. */
async function optimise(input: string, output: string, size: number) {
  await run('bunx', [GLTF_TRANSFORM, 'optimize', input, output, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', String(size)], { timeout: 300_000, maxBuffer: 8 * 1024 * 1024 });
}

export function readModels(slug: string): SiteModel[] {
  try {
    return z.array(siteModelSchema).parse(JSON.parse(readFileSync(modelsFile(slug), 'utf8')));
  } catch {
    return [];
  }
}

export function dropModel(slug: string, key: string) {
  writeAtomic(modelsFile(slug), JSON.stringify(readModels(slug).filter((m) => m.key !== key), null, 2));
  rmSync(path.join(modelsDir(slug), key), { recursive: true, force: true });
}

/** A model chosen for this site, made ready under `key`. */
export async function prepareModel(slug: string, key: string, found: ModelCandidate, opts: { alt?: string } = {}): Promise<SiteModel> {
  const id = found.id.replace(/^polyhaven:/, '');
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error(`"${found.id}" isn't a Poly Haven model id`);
  const gltf = await source(id);
  const out = path.join(modelsDir(slug), key);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const glb = path.join(out, 'model.glb');
  // made once per size in the cache: a second site choosing it costs nothing
  const cached = (size: number) => path.join(cacheDir(), id, `model-${size}.glb`);
  for (const size of [1024, 512]) {
    if (!existsSync(cached(size))) await optimise(gltf, cached(size), size);
    copyFileSync(cached(size), glb);
    if (statSync(glb).size <= MODEL_BUDGET) break;
  }
  await download(found.render, path.join(out, 'poster.png'));
  const model = siteModelSchema.parse({
    key, source: found.id, name: found.name, alt: opts.alt || found.name, credit: POLY_HAVEN_CREDIT,
    triangles: found.polycount, bytes: statSync(glb).size, files: { glb: 'model.glb', poster: 'poster.png' },
  });
  writeAtomic(modelsFile(slug), JSON.stringify([...readModels(slug).filter((m) => m.key !== key), model], null, 2));
  return model;
}

if (import.meta.main) {
  const q = process.argv.indexOf('--search');
  if (q > -1) for (const c of await searchModels(process.argv[q + 1])) console.log(`${c.id}  ${c.name}  ${c.polycount} tris  [${c.tags.join(', ')}]`);
  const p = process.argv.indexOf('--prepare');
  if (p > -1) {
    const found = await modelById(process.argv[p + 1]);
    if (!found) throw new Error('no such model');
    console.log(JSON.stringify(await prepareModel(process.argv[p + 2] ?? 'model-test', 'test', found)));
  }
}
